import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getAdminSession, hasAdminRole } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications } from "../../../next-lib/notifications";
import { recordAuditLog } from "../../../next-lib/audit";
import { validateOptionalHttpUrl } from "../../../next-lib/sanitize";
import {
  listGoogleDriveFolderFiles,
  listInterviewMetaMap,
} from "../../../next-lib/google-drive";
import {
  listAllSharedRecordings,
  upsertSharedMeetingRecording,
} from "../../../next-lib/recordings-store";
import { getLiveMeetingPlatformLabel } from "../../../next-lib/interview-policy";

async function requireRecruitAdmin() {
  const session = await getAdminSession();
  if (!session) return null;
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, role: true, isActive: true },
  });
  if (!admin || !admin.isActive) return null;
  if (!hasAdminRole({ ...session, role: admin.role }, ["SUPER_ADMIN", "RECRUITER"])) {
    return null;
  }
  return admin;
}

function validateRecordingLocation(rawUrl: unknown): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return { valid: false, error: "Recording link is required." };
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return { valid: true, normalized: trimmed };
  }
  const checked = validateOptionalHttpUrl(trimmed, "Recording URL");
  if (!checked.valid || !checked.normalized) {
    return {
      valid: false,
      error: checked.error || "Please enter a valid http:// or https:// recording URL.",
    };
  }
  return { valid: true, normalized: checked.normalized };
}

export async function GET() {
  const admin = await requireRecruitAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [interviews, driveFolder, sharedRows, clients] = await Promise.all([
    prisma.aiInterviewSession.findMany({
      include: {
        pipelineRequest: {
          include: {
            client: { select: { id: true, companyName: true, name: true, email: true } },
            talent: { select: { id: true, profileCode: true, roleTitle: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    }),
    listGoogleDriveFolderFiles(60),
    listAllSharedRecordings(),
    prisma.clientUser.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        companyName: true,
        verificationStatus: true,
      },
      orderBy: { companyName: "asc" },
    }),
  ]);

  const metaMap = await listInterviewMetaMap(interviews.map((iv) => iv.id));

  const sharedBySourceKey = new Map<string, typeof sharedRows>();
  const matchedDriveUrls = new Set<string>();
  const matchedSharedIds = new Set<string>();

  for (const s of sharedRows) {
    if (s.sourceId) {
      const list = sharedBySourceKey.get(s.sourceId) || [];
      list.push(s);
      sharedBySourceKey.set(s.sourceId, list);
    }
  }

  const recordings: Array<{
    id: string;
    sourceType: string;
    sourceId: string;
    interviewToken?: string | null;
    title: string;
    recordingUrl: string;
    driveFileUrl: string | null;
    driveUploadStatus?: string | null;
    driveUploadError?: string | null;
    targetDriveFolderId?: string | null;
    platformLabel: string;
    profileCode: string | null;
    pipelineRequestId: string | null;
    defaultClientId: string | null;
    defaultClientName: string | null;
    createdAt: string;
    sizeBytes: number | null;
    sharedWith: Array<{
      id: string;
      clientId: string;
      clientCompanyName: string | null;
      sharedByEmail: string;
      sharedAt: string;
      notes: string | null;
    }>;
  }> = [];

  for (const iv of interviews) {
    const meta = metaMap.get(iv.id);
    const driveUrl = meta?.driveFileUrl || null;
    const primaryUrl = driveUrl || iv.recordingUrl || null;
    if (!primaryUrl) continue;

    if (driveUrl) matchedDriveUrls.add(driveUrl);
    const sharedList = sharedBySourceKey.get(iv.id) || [];
    for (const s of sharedList) matchedSharedIds.add(s.id);

    const mode = meta?.interviewMode === "LIVE" ? "LIVE" : meta?.interviewMode === "AGENT" ? "AGENT" : "AI";
    const platformLabel =
      mode === "LIVE"
        ? getLiveMeetingPlatformLabel(meta?.meetingPlatform, meta?.externalMeetingUrl)
        : mode === "AGENT"
          ? "Via Codos Agent Interview"
          : "AI Voice/Video Interview";

    const roleTitle = iv.pipelineRequest.talent.roleTitle;
    const profileCode = iv.pipelineRequest.talent.profileCode;

    recordings.push({
      id: `iv:${iv.id}`,
      sourceType: mode === "LIVE" ? "LIVE_MEETING" : "AI_INTERVIEW",
      sourceId: iv.id,
      interviewToken: iv.token,
      title: `${mode === "LIVE" ? "Live Interview" : mode === "AGENT" ? "Agent Interview" : "AI Interview"} — ${profileCode} (${roleTitle})`,
      recordingUrl: primaryUrl,
      driveFileUrl: driveUrl,
      driveUploadStatus: meta?.driveUploadStatus || (driveUrl ? "UPLOADED" : "NOT_STARTED"),
      driveUploadError: meta?.driveUploadError || null,
      targetDriveFolderId: meta?.targetDriveFolderId || null,
      platformLabel,
      profileCode,
      pipelineRequestId: iv.pipelineRequestId,
      defaultClientId: iv.pipelineRequest.client.id,
      defaultClientName: iv.pipelineRequest.client.companyName,
      createdAt: (iv.completedAt || iv.createdAt).toISOString(),
      sizeBytes: null,
      sharedWith: sharedList.map((s) => ({
        id: s.id,
        clientId: s.clientId,
        clientCompanyName: s.clientCompanyName,
        sharedByEmail: s.sharedByEmail,
        sharedAt: s.sharedAt,
        notes: s.notes,
      })),
    });
  }

  for (const f of driveFolder.files) {
    if (matchedDriveUrls.has(f.webViewLink)) continue;
    const sharedList = sharedBySourceKey.get(f.fileId) || [];
    for (const s of sharedList) matchedSharedIds.add(s.id);

    recordings.push({
      id: `drive:${f.fileId}`,
      sourceType: "GOOGLE_DRIVE",
      sourceId: f.fileId,
      title: f.name,
      recordingUrl: f.webViewLink,
      driveFileUrl: f.webViewLink,
      platformLabel: "Google Drive Folder",
      profileCode: null,
      pipelineRequestId: null,
      defaultClientId: sharedList[0]?.clientId || null,
      defaultClientName: sharedList[0]?.clientCompanyName || null,
      createdAt: f.createdTime || new Date().toISOString(),
      sizeBytes: f.sizeBytes,
      sharedWith: sharedList.map((s) => ({
        id: s.id,
        clientId: s.clientId,
        clientCompanyName: s.clientCompanyName,
        sharedByEmail: s.sharedByEmail,
        sharedAt: s.sharedAt,
        notes: s.notes,
      })),
    });
  }

  for (const s of sharedRows) {
    if (matchedSharedIds.has(s.id)) continue;
    recordings.push({
      id: `shared:${s.id}`,
      sourceType: s.sourceType || "EXTERNAL",
      sourceId: s.sourceId || s.id,
      title: s.title,
      recordingUrl: s.recordingUrl,
      driveFileUrl: s.driveFileUrl,
      platformLabel: s.platformLabel || "External Recording",
      profileCode: s.profileCode,
      pipelineRequestId: s.pipelineRequestId,
      defaultClientId: s.clientId,
      defaultClientName: s.clientCompanyName,
      createdAt: s.sharedAt || s.createdAt,
      sizeBytes: null,
      sharedWith: [
        {
          id: s.id,
          clientId: s.clientId,
          clientCompanyName: s.clientCompanyName,
          sharedByEmail: s.sharedByEmail,
          sharedAt: s.sharedAt,
          notes: s.notes,
        },
      ],
    });
  }

  recordings.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return NextResponse.json({
    recordings,
    clients,
    driveStatus: {
      configured: driveFolder.configured,
      folderId: driveFolder.folderId,
      folderUrl: driveFolder.folderUrl,
      fileCount: driveFolder.files.length,
      error: driveFolder.error || null,
    },
  });
}

export async function POST(req: NextRequest) {
  const admin = await requireRecruitAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "SHARE_WITH_CLIENT").toUpperCase();

    if (action !== "SHARE_WITH_CLIENT" && action !== "ADD_AND_SHARE_RECORDING") {
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }

    const clientId = String(body.clientId || "").trim();
    if (!clientId) {
      return NextResponse.json({ error: "Please select a client to share with." }, { status: 400 });
    }

    const client = await prisma.clientUser.findUnique({
      where: { id: clientId },
      select: { id: true, name: true, email: true, companyName: true },
    });
    if (!client) {
      return NextResponse.json({ error: "Selected client not found." }, { status: 404 });
    }

    const urlCheck = validateRecordingLocation(body.recordingUrl);
    if (!urlCheck.valid || !urlCheck.normalized) {
      return NextResponse.json({ error: urlCheck.error }, { status: 400 });
    }

    const driveCheck = validateOptionalHttpUrl(body.driveFileUrl, "Google Drive URL");
    if (!driveCheck.valid) {
      return NextResponse.json({ error: driveCheck.error }, { status: 400 });
    }

    const title = String(body.title || "Meeting Recording").trim().slice(0, 200);
    if (!title) {
      return NextResponse.json({ error: "Recording title is required." }, { status: 400 });
    }

    const sourceType = String(body.sourceType || "EXTERNAL").trim().slice(0, 40);
    const sourceId = body.sourceId ? String(body.sourceId).trim().slice(0, 120) : null;
    const platformLabel = body.platformLabel
      ? String(body.platformLabel).trim().slice(0, 80)
      : "Meeting Recording";
    const profileCode = body.profileCode ? String(body.profileCode).trim().slice(0, 40) : null;
    const pipelineRequestId = body.pipelineRequestId
      ? String(body.pipelineRequestId).trim().slice(0, 80)
      : null;
    const notes = body.notes ? String(body.notes).trim().slice(0, 500) : null;

    const shared = await upsertSharedMeetingRecording({
      sourceType,
      sourceId,
      title,
      recordingUrl: urlCheck.normalized,
      driveFileUrl: driveCheck.normalized || null,
      platformLabel,
      profileCode,
      clientId: client.id,
      clientCompanyName: client.companyName,
      pipelineRequestId,
      notes,
      sharedByEmail: admin.email,
    });

    const resolvedUrl = shared.driveFileUrl || shared.recordingUrl;

    await dispatchEmail({
      toEmail: client.email,
      subject: `Meeting Recording Shared: ${title}`,
      bodyText: `Dear ${client.name},\n\nVia Codos Management has shared a meeting recording with ${client.companyName}.\n\nRecording Title: ${title}${profileCode ? `\nCandidate: ${profileCode}` : ""}${platformLabel ? `\nSource: ${platformLabel}` : ""}\nRecording Link: ${resolvedUrl}${notes ? `\nNotes: ${notes}` : ""}\n\nYou can also access all shared recordings inside your Via Codos Client Portal.`,
      relatedEntity: `SharedMeetingRecording:${shared.id}`,
    });

    await createPortalNotifications([
      {
        recipientRole: "CLIENT",
        recipientId: client.id,
        category: "SYSTEM",
        title: `Recording Shared: ${title}`,
        message: `Admin shared the meeting recording "${title}" with ${client.companyName}.${notes ? ` Note: ${notes}` : ""}`,
        linkUrl: resolvedUrl.startsWith("http") || resolvedUrl.startsWith("/") ? resolvedUrl : "/portal",
      },
    ]);

    await recordAuditLog({
      actorEmail: admin.email,
      actorRole: admin.role,
      action: "SHARE_MEETING_RECORDING",
      entityType: "SharedMeetingRecording",
      entityId: shared.id,
      entityLabel: title,
      summary: `Shared recording "${title}" (${resolvedUrl}) with client ${client.companyName} (${client.email}).`,
    });

    return NextResponse.json({ ok: true, shared });
  } catch (err) {
    console.error("Admin recordings API error:", err);
    return NextResponse.json({ error: "Failed to share meeting recording." }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { getAdminSession, hasAdminRole } from "../../../../next-lib/auth";
import { dispatchEmail } from "../../../../next-lib/email";
import { createPortalNotifications } from "../../../../next-lib/notifications";
import { recordAuditLog } from "../../../../next-lib/audit";
import { validateAndScanUploadBuffer } from "../../../../next-lib/security";
import { storeFileBytes } from "../../../../next-lib/storage";
import {
  DEFAULT_GOOGLE_DRIVE_FOLDER_ID,
  buildInterviewRecordingFilename,
  extractGoogleDriveFolderId,
  uploadRecordingToGoogleDrive,
} from "../../../../next-lib/google-drive";
import { upsertSharedMeetingRecording } from "../../../../next-lib/recordings-store";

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

export async function POST(req: NextRequest) {
  const admin = await requireRecruitAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const fd = await req.formData();
    const rawFile = fd.get("video");
    if (!rawFile || typeof rawFile !== "object" || !("arrayBuffer" in rawFile)) {
      return NextResponse.json({ error: "Video file is required." }, { status: 400 });
    }
    const file = rawFile as File;
    if (file.size <= 0) {
      return NextResponse.json({ error: "Uploaded video file is empty." }, { status: 400 });
    }

    const folderUrlOrId = String(fd.get("folderUrlOrId") || "").trim();
    const extractedFolderId = folderUrlOrId
      ? extractGoogleDriveFolderId(folderUrlOrId)
      : DEFAULT_GOOGLE_DRIVE_FOLDER_ID;
    if (folderUrlOrId && !extractedFolderId) {
      return NextResponse.json(
        {
          error:
            "Invalid Google Drive folder URL or ID. Paste a link like https://drive.google.com/drive/folders/...",
        },
        { status: 400 }
      );
    }

    const title = String(fd.get("title") || file.name || "Meeting Video Recording")
      .trim()
      .slice(0, 200);
    const profileCode = String(fd.get("profileCode") || "").trim().slice(0, 40) || null;
    const clientId = String(fd.get("clientId") || "").trim();
    const notes = String(fd.get("notes") || "").trim().slice(0, 500) || null;
    const shareWithClient = String(fd.get("shareWithClient") || "false") === "true";

    const buffer = Buffer.from(await file.arrayBuffer());
    const scan = await validateAndScanUploadBuffer(
      file.name || "meeting-recording.mp4",
      file.type || "video/mp4",
      buffer,
      "recording"
    );
    if (!scan.ok) {
      return NextResponse.json({ error: scan.error }, { status: 400 });
    }

    const client = clientId
      ? await prisma.clientUser.findUnique({
          where: { id: clientId },
          select: { id: true, name: true, email: true, companyName: true },
        })
      : null;

    const now = new Date();
    const { driveName, diskBaseName } = buildInterviewRecordingFilename({
      profileCode: profileCode || "MEETING",
      companyName: client?.companyName || title,
      clientName: client?.name || admin.email,
      recordedAt: now,
    });
    const finalDriveName = driveName.replace(/\.webm$/i, scan.ext || ".mp4");
    const diskFileName = `${diskBaseName}${scan.ext}`;

    await storeFileBytes("interviews", diskFileName, buffer, scan.mimeType || "video/webm");
    const localRecordingUrl = `/api/interview/recording/${diskFileName}`;

    const driveUpload = await uploadRecordingToGoogleDrive({
      buffer,
      mimeType: scan.mimeType || "video/webm",
      fileName: finalDriveName,
      targetFolderId: extractedFolderId,
    });

    if (!driveUpload.ok) {
      return NextResponse.json(
        {
          ok: false,
          error:
            driveUpload.error ||
            "Video saved locally on platform, but Google Drive upload requires Google OAuth connection first.",
          driveUpload,
          localRecordingUrl,
          needsCredentials: driveUpload.status === "NEEDS_DRIVE_CREDENTIALS",
        },
        { status: 400 }
      );
    }

    const driveUrl = driveUpload.webViewLink || localRecordingUrl;
    let shared = null;

    if (shareWithClient && client) {
      shared = await upsertSharedMeetingRecording({
        sourceType: "GOOGLE_DRIVE",
        sourceId: driveUpload.fileId || diskFileName,
        title,
        recordingUrl: driveUrl,
        driveFileUrl: driveUpload.webViewLink || null,
        platformLabel: "Google Drive Folder Video",
        profileCode,
        clientId: client.id,
        clientCompanyName: client.companyName,
        notes,
        sharedByEmail: admin.email,
      });

      await dispatchEmail({
        toEmail: client.email,
        subject: `Meeting Recording Shared: ${title}`,
        bodyText: `Dear ${client.name},\n\nVia Codos Management saved and shared a meeting recording video with ${client.companyName}.\n\nTitle: ${title}${profileCode ? `\nCandidate: ${profileCode}` : ""}\nGoogle Drive Link: ${driveUrl}${notes ? `\nNotes: ${notes}` : ""}`,
        relatedEntity: `SharedMeetingRecording:${shared.id}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: client.id,
          category: "SYSTEM",
          title: `Recording Shared: ${title}`,
          message: `Admin uploaded and shared "${title}" via Google Drive.${notes ? ` Note: ${notes}` : ""}`,
          linkUrl: driveUrl,
        },
      ]);
    }

    await recordAuditLog({
      actorEmail: admin.email,
      actorRole: admin.role,
      action: "UPLOAD_RECORDING_TO_DRIVE",
      entityType: "GoogleDriveFile",
      entityId: driveUpload.fileId || diskFileName,
      entityLabel: finalDriveName,
      summary: `Uploaded meeting video "${finalDriveName}" directly to Google Drive folder ${driveUpload.folderId}${shared && client ? ` and shared with ${client.companyName}` : ""}.`,
    });

    return NextResponse.json({
      ok: true,
      driveUpload,
      localRecordingUrl,
      shared,
    });
  } catch (err) {
    console.error("Upload recording to Drive error:", err);
    return NextResponse.json({ error: "Failed to upload video to Google Drive." }, { status: 500 });
  }
}

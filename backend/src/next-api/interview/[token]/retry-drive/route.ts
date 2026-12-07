import path from "node:path";
import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { getAdminSession, getClientSession } from "../../../../next-lib/auth";
import { readFileBytes } from "../../../../next-lib/storage";
import { dispatchEmail } from "../../../../next-lib/email";
import { createPortalNotifications } from "../../../../next-lib/notifications";
import {
  DEFAULT_GOOGLE_DRIVE_FOLDER_ID,
  buildInterviewRecordingFilename,
  extractGoogleDriveFolderId,
  getInterviewMetaById,
  uploadRecordingToGoogleDrive,
  upsertInterviewMeta,
} from "../../../../next-lib/google-drive";

function inferVideoMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".mkv") return "video/x-matroska";
  return "video/webm";
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const [adminSession, clientSession] = await Promise.all([
    getAdminSession(),
    getClientSession(),
  ]);

  if (!adminSession && !clientSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const session = await prisma.aiInterviewSession.findUnique({
    where: { token },
    include: {
      pipelineRequest: {
        include: {
          talent: { select: { profileCode: true } },
          client: { select: { id: true, name: true, companyName: true } },
        },
      },
    },
  });

  if (!session) {
    return NextResponse.json({ error: "Interview session not found." }, { status: 404 });
  }

  if (
    !adminSession &&
    clientSession &&
    session.pipelineRequest.clientId !== clientSession.clientId
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!session.recordingUrl) {
    return NextResponse.json(
      { error: "No archived local video recording exists on this interview yet." },
      { status: 400 }
    );
  }

  let requestedFolderId: string | null = null;
  try {
    const body = await req.json().catch(() => null);
    if (body && typeof body.folderUrlOrId === "string" && body.folderUrlOrId.trim()) {
      const parsedId = extractGoogleDriveFolderId(body.folderUrlOrId.trim());
      if (!parsedId) {
        return NextResponse.json(
          { error: "Invalid Google Drive folder URL or ID provided." },
          { status: 400 }
        );
      }
      requestedFolderId = parsedId;
    }
  } catch {
    // Allow empty POST body cleanly
  }

  const safeName = path.basename(session.recordingUrl);
  let buf: Buffer;
  try {
    buf = await readFileBytes("interviews", safeName);
  } catch {
    return NextResponse.json(
      { error: "Local video file could not be read from server storage." },
      { status: 404 }
    );
  }

  const existingMeta = await getInterviewMetaById(session.id);
  const { driveName } = buildInterviewRecordingFilename({
    profileCode: session.pipelineRequest.talent.profileCode,
    companyName: session.pipelineRequest.client.companyName,
    clientName: session.pipelineRequest.client.name,
    recordedAt: session.completedAt || new Date(),
  });
  const ext = path.extname(safeName) || ".webm";
  const fileName = existingMeta?.driveFileName || driveName.replace(/\.webm$/i, ext);
  const targetFolderId =
    requestedFolderId || existingMeta?.targetDriveFolderId || DEFAULT_GOOGLE_DRIVE_FOLDER_ID;

  const upload = await uploadRecordingToGoogleDrive({
    buffer: buf,
    mimeType: inferVideoMimeType(safeName),
    fileName,
    targetFolderId,
  });

  const meta = await upsertInterviewMeta({
    interviewId: session.id,
    token: session.token,
    targetDriveFolderId: targetFolderId,
    driveFileId: upload.fileId ?? null,
    driveFileUrl: upload.webViewLink ?? null,
    driveFileName: upload.fileName,
    driveUploadStatus: upload.status,
    driveUploadError: upload.error ?? null,
  });

  if (!upload.ok) {
    return NextResponse.json(
      { error: upload.error || "Google Drive upload failed.", meta },
      { status: 400 }
    );
  }

  try {
    const profileCode = session.pipelineRequest.talent.profileCode;
    const client = session.pipelineRequest.client;
    const clientEmail = (
      await prisma.clientUser.findUnique({ where: { id: client.id }, select: { email: true } })
    )?.email;
    await Promise.all([
      ...(clientEmail
        ? [
            dispatchEmail({
              toEmail: clientEmail,
              subject: `Interview Video Uploaded to Drive: ${profileCode}`,
              bodyText: `Hello ${client.name},\n\nYour interview recording for ${profileCode} is ready.\n\nGoogle Drive Link: ${upload.webViewLink || "Available in portal"}\nPortal Link: /interview/${session.token}`,
              relatedEntity: `AiInterviewSession:${session.id}`,
            }),
          ]
        : []),
      createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: client.id,
          category: "INTERVIEW",
          title: `Interview Recording Ready: ${profileCode}`,
          message: `Recording synced to Google Drive and ready to view for ${profileCode}.`,
          linkUrl: `/interview/${session.token}`,
        },
      ]),
    ]);
  } catch (notifyErr) {
    console.error("Retry Drive notify warning:", notifyErr);
  }

  return NextResponse.json({ ok: true, meta });
}


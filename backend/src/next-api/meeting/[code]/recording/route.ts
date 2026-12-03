import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { authorizeMeetingRoomParticipant } from "../../../../next-lib/meeting-auth";
import { validateAndScanUploadBuffer } from "../../../../next-lib/security";
import {
  assembleAndClearRecordingChunksDb,
  storeFileBytes,
  storeRecordingChunkDb,
} from "../../../../next-lib/storage";
import {
  buildInterviewRecordingFilename,
  getInterviewMetaByMeetingCode,
  uploadRecordingToGoogleDrive,
  upsertInterviewMeta,
} from "../../../../next-lib/google-drive";
import { dispatchEmail } from "../../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../../next-lib/notifications";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;
  const portalContext = new URL(req.url).searchParams.get("context");
  const roomTicket = req.headers.get("x-vc-meeting-ticket");

  const authResult = await authorizeMeetingRoomParticipant(
    code,
    portalContext === "management"
      ? { requireRole: "manager", roomTicket }
      : portalContext === "engineer"
        ? { requireRole: "engineer", roomTicket }
        : { preferParticipantOverAdmin: true, roomTicket }
  );

  if (authResult.status === "UNAUTHENTICATED") {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (authResult.status === "NOT_FOUND") {
    return NextResponse.json({ error: "Meeting room not found." }, { status: 404 });
  }
  if (authResult.status === "FORBIDDEN") {
    return NextResponse.json({ error: authResult.reason }, { status: 403 });
  }

  const auth = authResult.participant;
  if (auth.role === "engineer") {
    return NextResponse.json(
      { error: "Only the hiring client or Via Codos Management can archive meeting recordings." },
      { status: 403 }
    );
  }

  try {
    const fd = await req.formData();
    const rawFile = fd.get("recording");
    const uploadId = String(fd.get("uploadId") || "").trim();
    const chunkIndex = Math.max(0, Number(fd.get("chunkIndex") || "0") || 0);
    const totalChunks = Math.max(1, Number(fd.get("totalChunks") || "1") || 1);

    if (!rawFile || typeof rawFile !== "object" || !("arrayBuffer" in rawFile)) {
      return NextResponse.json({ error: "Recording file is required." }, { status: 400 });
    }
    const file = rawFile as File;
    if (file.size <= 0) {
      return NextResponse.json({ error: "Empty recording." }, { status: 400 });
    }

    const partBuf = Buffer.from(await file.arrayBuffer());
    if (totalChunks > 1) {
      if (!uploadId) {
        return NextResponse.json({ error: "uploadId required for chunked upload." }, { status: 400 });
      }
      await storeRecordingChunkDb(uploadId, chunkIndex, partBuf);
      if (chunkIndex < totalChunks - 1) {
        return NextResponse.json({ ok: true, partial: true, chunkIndex, totalChunks });
      }
    }

    const buffer =
      totalChunks > 1
        ? await assembleAndClearRecordingChunksDb(uploadId, totalChunks)
        : partBuf;

    const scan = await validateAndScanUploadBuffer(
      file.name || `meeting-${code}.webm`,
      file.type || "video/webm",
      buffer,
      "recording"
    );
    if (!scan.ok) {
      return NextResponse.json({ error: scan.error }, { status: 400 });
    }

    const linkedInterviewMeta = await getInterviewMetaByMeetingCode(code);
    const now = new Date();

    if (linkedInterviewMeta) {
      const ivSession = await prisma.aiInterviewSession.findUnique({
        where: { id: linkedInterviewMeta.interviewId },
        include: {
          pipelineRequest: {
            include: {
              talent: { select: { profileCode: true } },
              client: { select: { id: true, name: true, companyName: true, email: true } },
            },
          },
        },
      });
      if (ivSession) {
        const { driveName, diskBaseName } = buildInterviewRecordingFilename({
          profileCode: ivSession.pipelineRequest.talent.profileCode,
          companyName: ivSession.pipelineRequest.client.companyName,
          clientName: ivSession.pipelineRequest.client.name,
          recordedAt: now,
        });
        const fileName = `${diskBaseName}${scan.ext}`;
        await storeFileBytes("interviews", fileName, buffer, scan.mimeType || "video/webm");
        const recordingUrl = `/api/interview/recording/${fileName}`;

        await prisma.aiInterviewSession.update({
          where: { id: ivSession.id },
          data: { recordingUrl },
        });

        const driveUpload = await uploadRecordingToGoogleDrive({
          buffer,
          mimeType: scan.mimeType || "video/webm",
          fileName: driveName,
          targetFolderId: linkedInterviewMeta.targetDriveFolderId,
        });

        const meta = await upsertInterviewMeta({
          interviewId: ivSession.id,
          token: ivSession.token,
          interviewMode: "LIVE",
          meetingCode: code,
          targetDriveFolderId: linkedInterviewMeta.targetDriveFolderId,
          driveFileId: driveUpload.fileId ?? null,
          driveFileUrl: driveUpload.webViewLink ?? null,
          driveFileName: driveUpload.fileName,
          driveUploadStatus: driveUpload.status,
          driveUploadError: driveUpload.error ?? null,
          recordedAt: now.toISOString(),
        });

        const adminEmail = await lookupAdminNotifyEmail();
        const profileCode = ivSession.pipelineRequest.talent.profileCode;
        const client = ivSession.pipelineRequest.client;
        try {
          await dispatchEmail({
            toEmail: client.email,
            ccEmail: adminEmail,
            subject: `Live Interview Recording Saved: ${profileCode}`,
            bodyText: `Dear ${client.name},\n\nYour Live Interview video recording for ${profileCode} (${client.companyName}) is saved and ready.\n\nWatch in Portal: /interview/${ivSession.token}\nDirect Video: ${recordingUrl}${driveUpload.webViewLink ? `\nGoogle Drive Video: ${driveUpload.webViewLink}` : ""}`,
            relatedEntity: `AiInterviewSession:${ivSession.id}`,
          });
          await createPortalNotifications([
            {
              recipientRole: "CLIENT",
              recipientId: client.id,
              category: "INTERVIEW",
              title: `Meeting Recording Ready: ${profileCode}`,
              message: `Live interview video for ${profileCode} has been archived.${driveUpload.webViewLink ? " Saved to Google Drive." : ""}`,
              linkUrl: `/interview/${ivSession.token}`,
            },
            {
              recipientRole: "ADMIN",
              recipientId: "ALL_ADMINS",
              category: "INTERVIEW",
              title: `Live Recording Saved: ${profileCode}`,
              message: `Room ${code} video saved (${driveUpload.status}).`,
              linkUrl: "/admin",
            },
          ]);
        } catch (notifyErr) {
          console.error("Live recording notification warning:", notifyErr);
        }

        return NextResponse.json({ ok: true, recordingUrl, meta });
      }
    }

    // 3-Way Management Meeting or Standalone Meeting Room Recording
    const { driveName, diskBaseName } = buildInterviewRecordingFilename({
      profileCode: auth.meta.profileCode || code,
      companyName: auth.title,
      clientName: auth.name,
      recordedAt: now,
    });
    const fileName = `${diskBaseName}${scan.ext}`;
    await storeFileBytes("interviews", fileName, buffer, scan.mimeType || "video/webm");
    const recordingUrl = `/api/interview/recording/${fileName}`;

    const driveUpload = await uploadRecordingToGoogleDrive({
      buffer,
      mimeType: scan.mimeType || "video/webm",
      fileName: driveName,
    });

    if (auth.clientId) {
      const client = await prisma.clientUser.findUnique({
        where: { id: auth.clientId },
        select: { id: true, name: true, email: true, companyName: true },
      });
      const adminEmail = await lookupAdminNotifyEmail();
      if (client) {
        try {
          await dispatchEmail({
            toEmail: client.email,
            ccEmail: adminEmail,
            subject: `Meeting Recording Saved: ${auth.title}`,
            bodyText: `Dear ${client.name},\n\nYour Via Codos online meeting recording ("${auth.title}", room ${code}) is saved.${driveUpload.webViewLink ? `\nGoogle Drive Video: ${driveUpload.webViewLink}` : ""}\nCheck your Client Portal (/portal) or Management Hub for meeting records.`,
            relatedEntity: `MeetingRoom:${code}`,
          });
          await createPortalNotifications([
            {
              recipientRole: "CLIENT",
              recipientId: client.id,
              category: "MEETING",
              title: `Meeting Recording Ready: ${auth.meta.profileCode || code}`,
              message: `Recording for "${auth.title}" has been saved.${driveUpload.webViewLink ? " Uploaded to Google Drive." : ""}`,
              linkUrl: "/portal",
            },
            {
              recipientRole: "ADMIN",
              recipientId: "ALL_ADMINS",
              category: "MEETING",
              title: `Meeting Recording Archived: ${code}`,
              message: `Video recording for "${auth.title}" saved (${driveUpload.status}).`,
              linkUrl: "/admin",
            },
          ]);
        } catch (notifyErr) {
          console.error("Meeting recording notification warning:", notifyErr);
        }
      }
    }

    return NextResponse.json({
      ok: true,
      recordingUrl,
      driveFileUrl: driveUpload.webViewLink ?? null,
      driveUploadStatus: driveUpload.status,
      driveUploadError: driveUpload.error ?? null,
    });
  } catch (err) {
    console.error("Save meeting recording error:", err);
    return NextResponse.json({ error: "Failed to archive meeting recording." }, { status: 500 });
  }
}

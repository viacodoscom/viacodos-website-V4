import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession, getEngineerSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import {
  createPortalNotifications,
  lookupAdminNotifyEmail,
  lookupEngineerNotificationContact,
} from "../../../next-lib/notifications";
import { evaluateInterviewTranscript } from "../../../next-lib/interview-scoring";
import {
  buildInterviewRecordingFilename,
  getInterviewMetaById,
  uploadRecordingToGoogleDrive,
  upsertInterviewMeta,
} from "../../../next-lib/google-drive";
import { validateAndScanUploadBuffer } from "../../../next-lib/security";
import {
  assembleAndClearRecordingChunksDb,
  storeFileBytes,
  storeRecordingChunkDb,
} from "../../../next-lib/storage";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const [clientSession, engineerSession] = await Promise.all([
    getClientSession(),
    getEngineerSession(),
  ]);

  const session = await prisma.aiInterviewSession.findUnique({
    where: { token },
    include: {
      pipelineRequest: {
        include: {
          talent: {
            select: {
              id: true,
              profileCode: true,
              roleTitle: true,
              domainName: true,
            },
          },
          client: {
            select: {
              id: true,
              name: true,
              companyName: true,
            },
          },
        },
      },
    },
  });
  if (!session) {
    return NextResponse.json({ error: "Interview room not found." }, { status: 404 });
  }
  const authorized =
    (clientSession && clientSession.clientId === session.pipelineRequest.clientId) ||
    (engineerSession && engineerSession.talentId === session.pipelineRequest.talentId);
  if (!authorized) {
    return NextResponse.json(
      { error: "Restricted to the hiring client and assigned engineer." },
      { status: 403 }
    );
  }
  const meta = await getInterviewMetaById(session.id);
  const isOwningClient = Boolean(
    clientSession && clientSession.clientId === session.pipelineRequest.clientId
  );
  if (!isOwningClient && session.status === "SCHEDULED") {
    return NextResponse.json({
      interview: { ...session, questionsJson: "[]" },
      meta,
    });
  }
  return NextResponse.json({ interview: session, meta });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const [clientSession, engineerSession] = await Promise.all([
      getClientSession(),
      getEngineerSession(),
    ]);

    const session = await prisma.aiInterviewSession.findUnique({
      where: { token },
      include: {
        pipelineRequest: {
          include: {
            talent: { select: { id: true, profileCode: true } },
            client: { select: { id: true, name: true, companyName: true, email: true } },
          },
        },
      },
    });
    if (!session) {
      return NextResponse.json({ error: "Interview room not found." }, { status: 404 });
    }

    const isOwningClient = Boolean(
      clientSession && clientSession.clientId === session.pipelineRequest.clientId
    );
    const isAssignedEngineer = Boolean(
      engineerSession && engineerSession.talentId === session.pipelineRequest.talentId
    );
    if (!isOwningClient && !isAssignedEngineer) {
      return NextResponse.json(
        { error: "Restricted to the hiring client and assigned engineer." },
        { status: 403 }
      );
    }

    const existingMeta = await getInterviewMetaById(session.id);
    const interviewMode = existingMeta?.interviewMode ?? "AI";

    const contentType = String(req.headers.get("content-type") || "").toLowerCase();
    let recordingOnly = false;
    let completeAiInterview = false;
    let transcriptStr = "[]";
    let recordingFile: File | null = null;
    let chunkUploadId = "";
    let chunkIndex = 0;
    let totalChunks = 1;

    if (contentType.includes("application/json")) {
      const jsonBody = (await req.json().catch(() => ({}))) as {
        recordingOnly?: boolean | string;
        completeAiInterview?: boolean | string;
        transcriptJson?: string | unknown[];
      };
      recordingOnly =
        jsonBody.recordingOnly === true || String(jsonBody.recordingOnly || "") === "1";
      completeAiInterview =
        jsonBody.completeAiInterview === true ||
        String(jsonBody.completeAiInterview || "") === "1";
      transcriptStr =
        typeof jsonBody.transcriptJson === "string"
          ? jsonBody.transcriptJson
          : JSON.stringify(Array.isArray(jsonBody.transcriptJson) ? jsonBody.transcriptJson : []);
    } else {
      let formData: FormData;
      try {
        formData = await req.formData();
      } catch (fdErr) {
        console.error("Interview FormData parse error:", fdErr);
        return NextResponse.json(
          {
            error:
              "Recording upload exceeded buffer or was interrupted. Retrying transcript save automatically...",
            code: "FORMDATA_PARSE_FAILED",
          },
          { status: 400 }
        );
      }
      recordingOnly = String(formData.get("recordingOnly") || "") === "1";
      completeAiInterview = String(formData.get("completeAiInterview") || "") === "1";
      transcriptStr = String(formData.get("transcriptJson") || "[]");
      chunkUploadId = String(formData.get("uploadId") || "").trim();
      chunkIndex = Math.max(0, Number(formData.get("chunkIndex") || "0") || 0);
      totalChunks = Math.max(1, Number(formData.get("totalChunks") || "1") || 1);
      const rawFile = formData.get("recording");
      recordingFile =
        rawFile && typeof rawFile === "object" && "arrayBuffer" in rawFile
          ? (rawFile as File)
          : null;
    }

    if (!recordingOnly && !isOwningClient && !(completeAiInterview && interviewMode === "AI")) {
      return NextResponse.json(
        { error: "Only the hiring client can finalize a live call session." },
        { status: 403 }
      );
    }
    if (!recordingOnly && session.status === "COMPLETED") {
      return NextResponse.json(
        { error: "This interview is already marked Done and cannot be resubmitted." },
        { status: 409 }
      );
    }

    let recordingUrl: string | null = session.recordingUrl;
    let updatedMeta = existingMeta;

    if (recordingFile && recordingFile.size > 0) {
      const partBuffer = Buffer.from(await recordingFile.arrayBuffer());
      if (totalChunks > 1) {
        if (!chunkUploadId) {
          return NextResponse.json(
            { error: "uploadId is required for chunked recording upload." },
            { status: 400 }
          );
        }
        await storeRecordingChunkDb(chunkUploadId, chunkIndex, partBuffer);
        if (chunkIndex < totalChunks - 1) {
          return NextResponse.json({
            ok: true,
            partial: true,
            chunkIndex,
            totalChunks,
          });
        }
      }

      const buffer =
        totalChunks > 1
          ? await assembleAndClearRecordingChunksDb(chunkUploadId, totalChunks)
          : partBuffer;

      const scan = await validateAndScanUploadBuffer(
        recordingFile.name || "recording.webm",
        recordingFile.type || "video/webm",
        buffer,
        "recording"
      );
      if (!scan.ok) {
        return NextResponse.json({ error: scan.error }, { status: 400 });
      }

      const now = new Date();
      const { driveName, diskBaseName } = buildInterviewRecordingFilename({
        profileCode: session.pipelineRequest.talent.profileCode,
        companyName: session.pipelineRequest.client.companyName,
        clientName: session.pipelineRequest.client.name,
        recordedAt: now,
      });

      const fileName = `${diskBaseName}${scan.ext}`;
      await storeFileBytes("interviews", fileName, buffer, scan.mimeType || "video/webm");
      recordingUrl = `/api/interview/recording/${fileName}`;

      try {
        const driveUpload = await uploadRecordingToGoogleDrive({
          buffer,
          mimeType: scan.mimeType || "video/webm",
          fileName: driveName,
          targetFolderId: existingMeta?.targetDriveFolderId,
        });

        updatedMeta = await upsertInterviewMeta({
          interviewId: session.id,
          token: session.token,
          interviewMode,
          meetingCode: existingMeta?.meetingCode ?? null,
          targetDriveFolderId:
            existingMeta?.targetDriveFolderId ?? driveUpload.folderId ?? null,
          driveFileId: driveUpload.fileId ?? null,
          driveFileUrl: driveUpload.webViewLink ?? null,
          driveFileName: driveUpload.fileName,
          driveUploadStatus: driveUpload.status,
          driveUploadError: driveUpload.error ?? null,
          recordedAt: now.toISOString(),
        });
      } catch (driveErr) {
        console.error("Google Drive metadata/upload warning:", driveErr);
      }
    }

    if (recordingOnly) {
      const updated = await prisma.aiInterviewSession.update({
        where: { id: session.id },
        data: { recordingUrl },
      });
      if (recordingUrl) {
        const profileCode = session.pipelineRequest.talent.profileCode;
        const companyName = session.pipelineRequest.client.companyName;
        const clientEmail = session.pipelineRequest.client.email;
        const clientId = session.pipelineRequest.client.id;
        const adminEmail = await lookupAdminNotifyEmail();
        const driveLine = updatedMeta?.driveFileUrl
          ? `\nGoogle Drive Video: ${updatedMeta.driveFileUrl}`
          : "";
        try {
          await dispatchEmail({
            toEmail: clientEmail,
            ccEmail: adminEmail,
            subject: `Meeting / Interview Recording Saved: ${profileCode}`,
            bodyText: `Hello ${session.pipelineRequest.client.name},\n\nThe video recording for your ${interviewMode === "LIVE" ? "Live Interview" : "AI Interview"} with ${profileCode} (${companyName}) has been archived and is ready to watch or download.\n\nWatch in Portal: /interview/${session.token}\nDirect Recording: ${recordingUrl}${driveLine}\n\nRegards,\nVia Codos Delivery Team`,
            relatedEntity: `AiInterviewSession:${session.id}`,
          });
          await createPortalNotifications([
            {
              recipientRole: "CLIENT",
              recipientId: clientId,
              category: "INTERVIEW",
              title: `Recording Ready: ${profileCode}`,
              message: `Video recording for ${profileCode} is saved.${updatedMeta?.driveFileUrl ? " Uploaded to Google Drive." : " Ready in Client Portal."}`,
              linkUrl: `/interview/${session.token}`,
            },
            {
              recipientRole: "ADMIN",
              recipientId: "ALL_ADMINS",
              category: "INTERVIEW",
              title: `Recording Archived: ${profileCode}`,
              message: `${interviewMode} interview recording for ${companyName} -> ${profileCode} saved.${updatedMeta?.driveUploadStatus ? ` Drive: ${updatedMeta.driveUploadStatus}` : ""}`,
              linkUrl: "/admin",
            },
          ]);
        } catch (recNotifyErr) {
          console.error("Recording notification warning:", recNotifyErr);
        }
      }
      return NextResponse.json({ interview: updated, meta: updatedMeta });
    }

    const entries = JSON.parse(transcriptStr) as Array<{
      question: string;
      answer: string;
      timestamp: string;
    }>;

    const { enriched, overallScore, aiSummary } = evaluateInterviewTranscript(entries);

    const updated = await prisma.aiInterviewSession.update({
      where: { id: session.id },
      data: {
        status: "COMPLETED",
        recordingUrl,
        transcriptJson: JSON.stringify(enriched),
        aiSummary,
        overallScore,
        completedAt: new Date(),
      },
    });

    await prisma.profileRequest.updateMany({
      where: { id: session.pipelineRequestId, stage: "APPROVED" },
      data: { stage: "INTERVIEW" },
    });

    const profileCode = session.pipelineRequest.talent.profileCode;
    const companyName = session.pipelineRequest.client.companyName;
    const clientEmail = session.pipelineRequest.client.email;
    const talentId = session.pipelineRequest.talent.id;
    const clientId = session.pipelineRequest.client.id;
    const [adminEmail, engContact] = await Promise.all([
      lookupAdminNotifyEmail(),
      lookupEngineerNotificationContact(talentId),
    ]);

    try {
      await dispatchEmail({
        toEmail: clientEmail,
        ccEmail: adminEmail,
        subject: `AI Interview Completed & Recording Ready: ${profileCode} (Score: ${overallScore}/100)`,
        bodyText: `Candidate ${profileCode} completed their AI Timed Interview for ${companyName}.\n\nOverall Score: ${overallScore}/100\nSummary: ${aiSummary}\n\nReview the transcript & recording in your Client Portal (/portal) or /interview/${session.token}.${recordingUrl ? `\nDirect Video Recording: ${recordingUrl}` : ""}${updatedMeta?.driveFileUrl ? `\nGoogle Drive Video: ${updatedMeta.driveFileUrl}` : ""}`,
        relatedEntity: `AiInterviewSession:${session.id}`,
      });
      if (engContact?.email) {
        await dispatchEmail({
          toEmail: engContact.email,
          subject: `Interview Submission Received (${profileCode})`,
          bodyText: `Hello ${engContact.name},\n\nThank you for completing your AI Interview with ${companyName}. Your submission is now with the client and Via Codos Management for Step 4 review.\n\nVia Codos Delivery Team`,
          relatedEntity: `AiInterviewSession:${session.id}`,
        });
      }
    } catch (emailErr) {
      console.error("AI interview completion email warning:", emailErr);
    }

    await createPortalNotifications([
      {
        recipientRole: "CLIENT",
        recipientId: clientId,
        category: "INTERVIEW",
        title: `AI Interview Completed: ${profileCode}`,
        message: `${profileCode} completed the AI interview (Score: ${overallScore}/100). Transcript and recording are ready to review.`,
        linkUrl: `/interview/${session.token}`,
      },
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "INTERVIEW",
        title: `AI Interview Completed: ${profileCode}`,
        message: `${profileCode} finished the AI interview for ${companyName} (Score: ${overallScore}/100).`,
        linkUrl: "/admin",
      },
      {
        recipientRole: "ENGINEER",
        recipientId: talentId,
        category: "INTERVIEW",
        title: "AI Interview Submitted",
        message: `Your AI interview for ${companyName} has been recorded and delivered for review.`,
        linkUrl: "/engineer",
      },
    ]);

    return NextResponse.json({
      interview: updated,
      meta: updatedMeta,
    });
  } catch (err) {
    console.error("Save AI interview error:", err);
    return NextResponse.json(
      {
        error:
          process.env.NODE_ENV !== "production" && err instanceof Error
            ? `Failed to save interview: ${err.message}`
            : "Failed to save interview.",
      },
      { status: 500 }
    );
  }
}

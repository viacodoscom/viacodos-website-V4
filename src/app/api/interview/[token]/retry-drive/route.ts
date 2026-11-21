import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientSession } from "@/lib/auth";
import { resolveUploadStorageDir } from "@/lib/security";
import {
  buildInterviewRecordingFilename,
  getInterviewMetaById,
  uploadRecordingToGoogleDrive,
  upsertInterviewMeta,
} from "@/lib/google-drive";

export async function POST(
  _req: NextRequest,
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

  const safeName = path.basename(session.recordingUrl);
  const absPath = path.join(resolveUploadStorageDir("interviews"), safeName);
  let buf: Buffer;
  try {
    buf = await fs.readFile(absPath);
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
  const fileName = existingMeta?.driveFileName || driveName;

  const upload = await uploadRecordingToGoogleDrive({
    buffer: buf,
    mimeType: "video/webm",
    fileName,
    targetFolderId: existingMeta?.targetDriveFolderId,
  });

  const meta = await upsertInterviewMeta({
    interviewId: session.id,
    token: session.token,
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

  return NextResponse.json({ ok: true, meta });
}


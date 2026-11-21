import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientSession, getEngineerSession } from "@/lib/auth";
import { evaluateInterviewTranscript } from "@/lib/interview-scoring";
import { resolveUploadStorageDir, validateAndScanUploadBuffer } from "@/lib/security";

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
  const isOwningClient = Boolean(
    clientSession && clientSession.clientId === session.pipelineRequest.clientId
  );
  if (!isOwningClient && session.status === "SCHEDULED") {
    return NextResponse.json({
      interview: { ...session, questionsJson: "[]" },
    });
  }
  return NextResponse.json({ interview: session });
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
          select: { clientId: true, talentId: true },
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

    const formData = await req.formData();
    const recordingOnly = String(formData.get("recordingOnly") || "") === "1";
    if (!recordingOnly && !isOwningClient) {
      return NextResponse.json(
        { error: "Only the hiring client can end and complete the interview call." },
        { status: 403 }
      );
    }

    const transcriptStr = String(formData.get("transcriptJson") || "[]");
    const recordingFile = formData.get("recording") as File | null;

    let recordingUrl: string | null = session.recordingUrl;
    if (recordingFile && recordingFile.size > 0) {
      const buffer = Buffer.from(await recordingFile.arrayBuffer());
      const scan = await validateAndScanUploadBuffer(
        recordingFile.name || "recording.webm",
        recordingFile.type || "video/webm",
        buffer,
        "recording"
      );
      if (!scan.ok) {
        return NextResponse.json({ error: scan.error }, { status: 400 });
      }
      const dir = resolveUploadStorageDir("interviews");
      await fs.mkdir(dir, { recursive: true });
      const fileName = scan.safeFilename;
      const absPath = path.join(dir, fileName);
      await fs.writeFile(absPath, buffer, { mode: 0o644 });
      recordingUrl = `/api/interview/recording/${fileName}`;
    }

    if (recordingOnly) {
      const updated = await prisma.aiInterviewSession.update({
        where: { id: session.id },
        data: { recordingUrl },
      });
      return NextResponse.json({ interview: updated });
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

    return NextResponse.json({ interview: updated });
  } catch (err) {
    console.error("Save AI interview error:", err);
    return NextResponse.json({ error: "Failed to save interview." }, { status: 500 });
  }
}


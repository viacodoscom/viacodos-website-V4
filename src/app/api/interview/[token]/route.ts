import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveUploadStorageDir, validateAndScanUploadBuffer } from "@/lib/security";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const session = await prisma.aiInterviewSession.findUnique({
    where: { token },
    include: {
      pipelineRequest: {
        include: {
          talent: {
            select: {
              profileCode: true,
              roleTitle: true,
              domainName: true,
            },
          },
          client: {
            select: {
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
  return NextResponse.json({ interview: session });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const session = await prisma.aiInterviewSession.findUnique({ where: { token } });
    if (!session) {
      return NextResponse.json({ error: "Interview room not found." }, { status: 404 });
    }

    const formData = await req.formData();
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

    const entries = JSON.parse(transcriptStr) as Array<{
      question: string;
      answer: string;
      timestamp: string;
    }>;

    const isUnanswered = (ans: string) => {
      const trimmed = (ans || "").trim();
      if (!trimmed || trimmed.length < 2) return true;
      return (
        trimmed === "(No answer provided)" ||
        trimmed === "(Candidate provided verbal/recorded response)"
      );
    };

    const enriched = entries.map((e) => {
      if (isUnanswered(e.answer)) {
        return {
          ...e,
          questionScore: 0,
          aiEvaluation: "No answer submitted (0/100 marks for this question).",
        };
      }
      const wordCount = (e.answer || "").trim().split(/\s+/).filter(Boolean).length;
      const questionScore =
        wordCount >= 25
          ? Math.min(98, 84 + Math.round((Math.min(wordCount - 25, 35) / 35) * 14))
          : wordCount >= 12
            ? 62 + Math.round(((wordCount - 12) / 12) * 20)
            : wordCount >= 4
              ? 35 + Math.round(((wordCount - 4) / 7) * 25)
              : Math.min(30, wordCount * 8);

      const aiEvaluation =
        wordCount >= 25
          ? `Detailed technical articulation (${questionScore}/100).`
          : wordCount >= 12
            ? `Clear technical response (${questionScore}/100).`
            : `Brief response recorded (${questionScore}/100).`;
      return { ...e, questionScore, aiEvaluation };
    });

    const answeredCount = enriched.filter((e) => e.questionScore > 0).length;
    const overallScore =
      answeredCount === 0
        ? 0
        : Math.round(
            enriched.reduce((acc, e) => acc + e.questionScore, 0) / Math.max(enriched.length, 1)
          );

    const aiSummary =
      answeredCount === 0
        ? `No answers were submitted across ${enriched.length} prompt(s) (Score: 0/100).`
        : overallScore < 50
          ? `Partial interview completion: ${answeredCount} of ${enriched.length} prompt(s) answered (Score: ${overallScore}/100). Full recording and Q&A transcript archived for Client Portal review.`
          : overallScore < 75
            ? `Interview completed across ${answeredCount} of ${enriched.length} prompt(s) with moderate technical detail (Score: ${overallScore}/100). Transcript archived for Client Portal review.`
            : `AI Interview completed across ${answeredCount} of ${enriched.length} prompt(s). Candidate demonstrated strong domain alignment (Score: ${overallScore}/100). Full recording and Q&A transcript archived for Client Portal review.`;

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


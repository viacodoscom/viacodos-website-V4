import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientSession } from "@/lib/auth";
import { dispatchEmail } from "@/lib/email";
import { formatInstantInTimezone, isValidIanaTimezone, localSlotToUtcIso } from "@/lib/timezone";

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pipelineRequestId, scheduledSlot, timezone, questions } = await req.json();
  if (!pipelineRequestId || !scheduledSlot || !Array.isArray(questions) || questions.length === 0) {
    return NextResponse.json(
      { error: "Pipeline request, time slot, and at least one interview question are required." },
      { status: 400 }
    );
  }

  const pipe = await prisma.profileRequest.findUnique({
    where: { id: String(pipelineRequestId) },
    include: { talent: true },
  });
  if (!pipe || pipe.clientId !== session.clientId) {
    return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
  }
  if (pipe.stage === "REQUESTED" || pipe.stage === "REJECTED") {
    return NextResponse.json(
      { error: "Admin must approve the profile release before scheduling an AI interview." },
      { status: 400 }
    );
  }

  const safeTz = isValidIanaTimezone(String(timezone || "")) ? String(timezone).trim() : "UTC";
  const slotIso = localSlotToUtcIso(String(scheduledSlot), safeTz);
  const token = `ai-${crypto.randomBytes(8).toString("hex")}`;
  const interview = await prisma.aiInterviewSession.create({
    data: {
      pipelineRequestId: pipe.id,
      token,
      scheduledSlot: new Date(slotIso),
      timezone: safeTz,
      candidateInviteSentAt: new Date(),
      questionsJson: JSON.stringify(questions.map((q: string) => String(q).trim()).filter(Boolean)),
      status: "SCHEDULED",
    },
  });

  if (pipe.stage === "APPROVED") {
    await prisma.profileRequest.update({
      where: { id: pipe.id },
      data: { stage: "INTERVIEW" },
    });
  }

  let engineerEmail: string | null = null;
  try {
    const accRows = await prisma.$queryRaw<Array<{ email: string }>>`
      SELECT "email" FROM "EngineerAccount" WHERE "talentId" = ${pipe.talentId} LIMIT 1
    `;
    engineerEmail = accRows[0]?.email ?? null;
  } catch {
    // Ignore if EngineerAccount table uninitialized
  }

  await dispatchEmail({
    toEmail: engineerEmail || process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
    ccEmail: [process.env.ADMIN_NOTIFY_EMAIL, session.email].filter(Boolean).join(", "),
    subject: `New Client Interview Scheduled: ${pipe.talent.profileCode} with ${session.companyName}`,
    bodyText: `${session.companyName} scheduled an AI & Live Interview for ${formatInstantInTimezone(slotIso, safeTz)} (${safeTz} · UTC: ${formatInstantInTimezone(slotIso, "UTC")}).\nOpen your Employer / Engineer Portal (/engineer) → AI & Live Interviews tab or join directly at:\n/interview/${token}`,
    relatedEntity: `AiInterviewSession:${interview.id}`,
  });

  return NextResponse.json({ interview });
}


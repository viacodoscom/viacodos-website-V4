import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientSession } from "@/lib/auth";
import { dispatchEmail } from "@/lib/email";
import { createManagementPortalRoom } from "@/lib/management-store";
import { extractGoogleDriveFolderId, upsertInterviewMeta } from "@/lib/google-drive";
import { formatInstantInTimezone, isValidIanaTimezone, localSlotToUtcIso } from "@/lib/timezone";

export async function POST(req: NextRequest) {
  try {
    const session = await getClientSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
  const pipelineRequestId = String(body.pipelineRequestId || "").trim();
  const interviewMode = body.interviewMode === "LIVE" ? "LIVE" : "AI";
  const startNow = Boolean(body.startNow);
  const rawSlot = body.scheduledSlot ? String(body.scheduledSlot) : "";
  const timezone = body.timezone ? String(body.timezone) : "UTC";
  const liveAgenda = body.notes ? String(body.notes).trim() : "";
  const questions = Array.isArray(body.questions)
    ? body.questions.map((q: unknown) => String(q || "").trim()).filter(Boolean)
    : [];
  const driveFolderUrlRaw = body.driveFolderUrl ? String(body.driveFolderUrl).trim() : "";

  if (!pipelineRequestId) {
    return NextResponse.json({ error: "Pipeline request is required." }, { status: 400 });
  }

  if (interviewMode === "AI") {
    if (!rawSlot || questions.length === 0) {
      return NextResponse.json(
        {
          error:
            "AI Interview requires a scheduled time slot and at least one interview question.",
        },
        { status: 400 }
      );
    }
  } else if (!startNow && !rawSlot) {
    return NextResponse.json(
      { error: "Pick a time slot or choose Start Meeting Now for a Live Interview." },
      { status: 400 }
    );
  }

  let extractedDriveFolderId: string | null = null;
  if (driveFolderUrlRaw) {
    extractedDriveFolderId = extractGoogleDriveFolderId(driveFolderUrlRaw);
    if (!extractedDriveFolderId) {
      return NextResponse.json(
        {
          error:
            "Invalid Google Drive folder URL or ID. Paste a link like https://drive.google.com/drive/folders/...",
        },
        { status: 400 }
      );
    }
  }

  const pipe = await prisma.profileRequest.findUnique({
    where: { id: pipelineRequestId },
    include: { talent: true },
  });
  if (!pipe || pipe.clientId !== session.clientId) {
    return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
  }
  if (pipe.stage === "REQUESTED" || pipe.stage === "REJECTED") {
    return NextResponse.json(
      { error: "Admin must approve the profile release before scheduling an interview." },
      { status: 400 }
    );
  }

  const safeTz = isValidIanaTimezone(timezone) ? timezone.trim() : "UTC";
  const slotIso = startNow ? new Date().toISOString() : localSlotToUtcIso(rawSlot, safeTz);
  const token = `${interviewMode === "LIVE" ? "live" : "ai"}-${crypto.randomBytes(8).toString("hex")}`;

  let meetingCode: string | null = null;
  if (interviewMode === "LIVE") {
    const room = await createManagementPortalRoom({
      title: `Live Technical Interview — ${pipe.talent.profileCode} (${session.companyName})`,
      targetRole: "CLIENT",
      clientId: session.clientId,
      allowedClientIds: [session.clientId],
      talentId: pipe.talentId,
      pipelineRequestId: pipe.id,
      profileCode: pipe.talent.profileCode,
      scheduledSlot: slotIso,
      timezone: safeTz,
      createdBy: `client:${session.email}`,
    });
    meetingCode = room.roomCode;
  }

  const finalQuestions =
    interviewMode === "LIVE"
      ? [
          liveAgenda ||
            questions[0] ||
            "Real-time Live Client Interview conducted inside Via Codos Meeting Room.",
        ]
      : questions;

  const interview = await prisma.aiInterviewSession.create({
    data: {
      pipelineRequestId: pipe.id,
      token,
      scheduledSlot: new Date(slotIso),
      timezone: safeTz,
      candidateInviteSentAt: new Date(),
      questionsJson: JSON.stringify(finalQuestions),
      status: interviewMode === "LIVE" && startNow ? "IN_PROGRESS" : "SCHEDULED",
    },
  });

  const meta = await upsertInterviewMeta({
    interviewId: interview.id,
    token: interview.token,
    interviewMode,
    meetingCode,
    targetDriveFolderId: extractedDriveFolderId,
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

  const joinPath = meetingCode ? `/meeting/${meetingCode}` : `/interview/${token}`;
  const modeLabel =
    interviewMode === "LIVE"
      ? "Live Real-Time Interview (Via Codos Meeting)"
      : "AI Timed Voice & Video Interview (1 min per question)";

    try {
      await dispatchEmail({
        toEmail: engineerEmail || process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
        ccEmail: [process.env.ADMIN_NOTIFY_EMAIL, session.email].filter(Boolean).join(", "),
        subject: `New ${interviewMode === "LIVE" ? "Live Meeting" : "AI"} Interview Scheduled: ${pipe.talent.profileCode} with ${session.companyName}`,
        bodyText: `${session.companyName} scheduled a ${modeLabel} for ${formatInstantInTimezone(slotIso, safeTz)} (${safeTz} · UTC: ${formatInstantInTimezone(slotIso, "UTC")}).\nOpen your Employer / Engineer Portal (/engineer) → AI & Live Interviews tab or join directly at:\n${joinPath}`,
        relatedEntity: `AiInterviewSession:${interview.id}`,
      });
    } catch (emailErr) {
      console.error("Interview invite email dispatch warning:", emailErr);
    }

    return NextResponse.json({
      interview: {
        ...interview,
        interviewMode: meta.interviewMode,
        meetingCode: meta.meetingCode,
        meetingUrl: meta.meetingCode ? `/meeting/${meta.meetingCode}` : null,
        targetDriveFolderId: meta.targetDriveFolderId,
      },
      meetingCode,
      meetingUrl: meetingCode ? `/meeting/${meetingCode}` : null,
    });
  } catch (err) {
    console.error("Schedule interview error:", err);
    return NextResponse.json(
      {
        error:
          process.env.NODE_ENV !== "production" && err instanceof Error
            ? `Failed to schedule interview: ${err.message}`
            : "Failed to schedule interview.",
      },
      { status: 500 }
    );
  }
}

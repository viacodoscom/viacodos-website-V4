import crypto from "node:crypto";
import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail, lookupEngineerNotificationContact } from "../../../next-lib/notifications";
import {
  createManagementPortalRoom,
  updateManagementPortalRoomSchedule,
} from "../../../next-lib/management-store";
import {
  extractGoogleDriveFolderId,
  listInterviewMetaMap,
  upsertInterviewMeta,
} from "../../../next-lib/google-drive";
import { formatInstantInTimezone, isValidIanaTimezone, localSlotToUtcIso } from "../../../next-lib/timezone";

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
    include: { talent: true, interviews: { select: { id: true, status: true } } },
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
  if (pipe.stage !== "HIRED" && pipe.interviews.length > 0) {
    return NextResponse.json(
      {
        error:
          "Only one Step 3 meeting or interview can be assigned per pipeline. Click Edit to update date/time or switch between Live & AI before it is Done.",
      },
      { status: 409 }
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
  const engineerJoinPath = meetingCode ? `/engineer/meeting/${meetingCode}` : `/interview/${token}`;
  const modeLabel =
    interviewMode === "LIVE"
      ? "Live Real-Time Interview (Via Codos Meeting)"
      : "AI Timed Voice & Video Interview (1 min per question)";

    try {
      await dispatchEmail({
        toEmail: engineerEmail || (await lookupAdminNotifyEmail()),
        ccEmail: [await lookupAdminNotifyEmail(), session.email].filter(Boolean).join(", "),
        subject: `New ${interviewMode === "LIVE" ? "Live Meeting" : "AI"} Interview Scheduled: ${pipe.talent.profileCode} with ${session.companyName}`,
        bodyText: `${session.companyName} scheduled a ${modeLabel} for ${formatInstantInTimezone(slotIso, safeTz)} (${safeTz} · UTC: ${formatInstantInTimezone(slotIso, "UTC")}).\nOpen your Employer / Engineer Portal (/engineer) → AI & Live Interviews tab or join directly at:\n${engineerJoinPath}`,
        relatedEntity: `AiInterviewSession:${interview.id}`,
      });
    } catch (emailErr) {
      console.error("Interview invite email dispatch warning:", emailErr);
    }

    const slotSummary = `${formatInstantInTimezone(slotIso, safeTz)} (${safeTz})`;
    await createPortalNotifications([
      {
        recipientRole: "ENGINEER",
        recipientId: pipe.talentId,
        category: "INTERVIEW",
        title: `${interviewMode === "LIVE" ? "Live Interview" : "AI Interview"} Scheduled`,
        message: `${session.companyName} scheduled a ${interviewMode === "LIVE" ? "Live Video Interview" : "Timed AI Interview"} for ${slotSummary}.`,
        linkUrl: engineerJoinPath,
      },
      {
        recipientRole: "CLIENT",
        recipientId: session.clientId,
        category: "INTERVIEW",
        title: `${interviewMode === "LIVE" ? "Live Interview" : "AI Interview"} Confirmed (${pipe.talent.profileCode})`,
        message: `Scheduled ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) for ${slotSummary}.`,
        linkUrl: joinPath,
      },
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "INTERVIEW",
        title: `Client Scheduled ${interviewMode} Interview (${pipe.talent.profileCode})`,
        message: `${session.companyName} scheduled ${pipe.talent.profileCode} for ${slotSummary}.`,
        linkUrl: "/admin",
      },
    ]);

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

export async function PATCH(req: NextRequest) {
  try {
    const session = await getClientSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const interviewId = String(body.interviewId || "").trim();
    const interviewMode = body.interviewMode === "LIVE" ? "LIVE" : "AI";
    const startNow = Boolean(body.startNow);
    const rawSlot = body.scheduledSlot ? String(body.scheduledSlot) : "";
    const timezone = body.timezone ? String(body.timezone) : "UTC";
    const liveAgenda = body.notes ? String(body.notes).trim() : "";
    const questions = Array.isArray(body.questions)
      ? body.questions.map((q: unknown) => String(q || "").trim()).filter(Boolean)
      : [];
    const driveFolderUrlRaw = body.driveFolderUrl ? String(body.driveFolderUrl).trim() : "";

    if (!interviewId) {
      return NextResponse.json({ error: "Interview ID is required." }, { status: 400 });
    }

    const existing = await prisma.aiInterviewSession.findUnique({
      where: { id: interviewId },
      include: {
        pipelineRequest: {
          include: { talent: true },
        },
      },
    });
    if (!existing || existing.pipelineRequest.clientId !== session.clientId) {
      return NextResponse.json({ error: "Scheduled interview not found." }, { status: 404 });
    }

    if (
      existing.status === "COMPLETED" ||
      (existing.pipelineRequest.stage !== "HIRED" &&
        ["CONTRACT", "PAYMENT"].includes(existing.pipelineRequest.stage))
    ) {
      return NextResponse.json(
        {
          error:
            "This interview/meeting is already Completed (Done) and can no longer be edited.",
        },
        { status: 403 }
      );
    }

    if (interviewMode === "AI" && (!rawSlot || questions.length === 0)) {
      return NextResponse.json(
        {
          error: "AI Interview requires a scheduled date/time and at least one question.",
        },
        { status: 400 }
      );
    }
    if (interviewMode === "LIVE" && !startNow && !rawSlot) {
      return NextResponse.json(
        { error: "Pick a date/time or choose Start Meeting Now." },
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

    const safeTz = isValidIanaTimezone(timezone) ? timezone.trim() : "UTC";
    const slotIso = startNow ? new Date().toISOString() : localSlotToUtcIso(rawSlot, safeTz);
    const metaMap = await listInterviewMetaMap([existing.id]);
    const prevMeta = metaMap.get(existing.id);

    let meetingCode: string | null = prevMeta?.meetingCode ?? null;
    if (interviewMode === "LIVE") {
      if (meetingCode) {
        await updateManagementPortalRoomSchedule(meetingCode, slotIso, safeTz);
      } else {
        const room = await createManagementPortalRoom({
          title: `Live Technical Interview — ${existing.pipelineRequest.talent.profileCode} (${session.companyName})`,
          targetRole: "CLIENT",
          clientId: session.clientId,
          allowedClientIds: [session.clientId],
          talentId: existing.pipelineRequest.talentId,
          pipelineRequestId: existing.pipelineRequestId,
          profileCode: existing.pipelineRequest.talent.profileCode,
          scheduledSlot: slotIso,
          timezone: safeTz,
          createdBy: `client:${session.email}`,
        });
        meetingCode = room.roomCode;
      }
    } else {
      meetingCode = null;
    }

    const finalQuestions =
      interviewMode === "LIVE"
        ? [
            liveAgenda ||
              "Real-time Live Client Interview conducted inside Via Codos Meeting Room.",
          ]
        : questions;

    const nextStatus =
      interviewMode === "LIVE" && startNow
        ? "IN_PROGRESS"
        : existing.status === "IN_PROGRESS" && interviewMode === "LIVE"
          ? "IN_PROGRESS"
          : "SCHEDULED";

    const updated = await prisma.aiInterviewSession.update({
      where: { id: existing.id },
      data: {
        scheduledSlot: new Date(slotIso),
        timezone: safeTz,
        questionsJson: JSON.stringify(finalQuestions),
        status: nextStatus,
      },
    });

    const meta = await upsertInterviewMeta({
      interviewId: updated.id,
      token: updated.token,
      interviewMode,
      meetingCode,
      targetDriveFolderId: driveFolderUrlRaw
        ? extractedDriveFolderId
        : prevMeta?.targetDriveFolderId ?? null,
    });

    let engineerEmail: string | null = null;
    try {
      const accRows = await prisma.$queryRaw<Array<{ email: string }>>`
        SELECT "email" FROM "EngineerAccount" WHERE "talentId" = ${existing.pipelineRequest.talentId} LIMIT 1
      `;
      engineerEmail = accRows[0]?.email ?? null;
    } catch {
      // Ignore if EngineerAccount table uninitialized
    }

    const joinPath = meetingCode ? `/meeting/${meetingCode}` : `/interview/${updated.token}`;
    const engineerJoinPath = meetingCode ? `/engineer/meeting/${meetingCode}` : `/interview/${updated.token}`;
    const adminNotify = await lookupAdminNotifyEmail();
    try {
      await dispatchEmail({
        toEmail: engineerEmail || adminNotify,
        ccEmail: [adminNotify, session.email].filter(Boolean).join(", "),
        subject: `Interview Updated [${interviewMode}]: ${existing.pipelineRequest.talent.profileCode} with ${session.companyName}`,
        bodyText: `${session.companyName} updated your Step 3 session to ${interviewMode === "LIVE" ? "Live Real-Time Meeting" : "AI Interview"} for ${formatInstantInTimezone(slotIso, safeTz)} (${safeTz} · UTC: ${formatInstantInTimezone(slotIso, "UTC")}).\nOpen /engineer or join at: ${engineerJoinPath}`,
        relatedEntity: `AiInterviewSession:${updated.id}`,
      });
    } catch (emailErr) {
      console.error("Interview update email dispatch warning:", emailErr);
    }

    const updatedSlotSummary = `${formatInstantInTimezone(slotIso, safeTz)} (${safeTz})`;
    await createPortalNotifications([
      {
        recipientRole: "ENGINEER",
        recipientId: existing.pipelineRequest.talentId,
        category: "INTERVIEW",
        title: `Interview Schedule Updated (${interviewMode})`,
        message: `${session.companyName} updated your Step 3 session to ${updatedSlotSummary}.`,
        linkUrl: engineerJoinPath,
      },
      {
        recipientRole: "CLIENT",
        recipientId: session.clientId,
        category: "INTERVIEW",
        title: `Interview Updated (${existing.pipelineRequest.talent.profileCode})`,
        message: `Updated ${interviewMode} session for ${existing.pipelineRequest.talent.profileCode} to ${updatedSlotSummary}.`,
        linkUrl: joinPath,
      },
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "INTERVIEW",
        title: `Interview Rescheduled (${existing.pipelineRequest.talent.profileCode})`,
        message: `${session.companyName} updated Step 3 (${interviewMode}) to ${updatedSlotSummary}.`,
        linkUrl: "/admin",
      },
    ]);

    return NextResponse.json({
      interview: {
        ...updated,
        interviewMode: meta.interviewMode,
        meetingCode: meta.meetingCode,
        meetingUrl: meta.meetingCode ? `/meeting/${meta.meetingCode}` : null,
        targetDriveFolderId: meta.targetDriveFolderId,
      },
      meetingUrl: meta.meetingCode ? `/meeting/${meta.meetingCode}` : null,
    });
  } catch (err) {
    console.error("Update interview error:", err);
    return NextResponse.json(
      {
        error:
          process.env.NODE_ENV !== "production" && err instanceof Error
            ? `Failed to update interview: ${err.message}`
            : "Failed to update interview.",
      },
      { status: 500 }
    );
  }
}

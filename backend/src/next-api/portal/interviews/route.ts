import crypto from "node:crypto";
import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import {
  createManagementPortalRoom,
  updateManagementPortalRoomSchedule,
} from "../../../next-lib/management-store";
import {
  deleteExternalInterviewMeeting,
  listInterviewMetaMap,
  upsertExternalInterviewMeeting,
  upsertInterviewMeta,
} from "../../../next-lib/google-drive";
import {
  canCompleteLiveMeeting,
  formatRemainingDuration,
  getLiveMeetingPlatformLabel,
  normalizeLiveMeetingPlatform,
} from "../../../next-lib/interview-policy";
import { validateOptionalHttpUrl } from "../../../next-lib/sanitize";
import {
  formatMeetingScheduleSummary,
  isValidIanaTimezone,
  localSlotToUtcIso,
} from "../../../next-lib/timezone";

export async function POST(req: NextRequest) {
  try {
    const session = await getClientSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const pipelineRequestId = String(body.pipelineRequestId || "").trim();
    const interviewMode: "LIVE" | "AGENT" = body.interviewMode === "LIVE" ? "LIVE" : "AGENT";
    const startNow = Boolean(body.startNow);
    const rawSlot = body.scheduledSlot ? String(body.scheduledSlot) : "";
    const timezone = body.timezone ? String(body.timezone) : "UTC";
    const liveAgenda = body.notes ? String(body.notes).trim() : "";
    const questions = Array.isArray(body.questions)
      ? body.questions.map((q: unknown) => String(q || "").trim()).filter(Boolean)
      : [];
    const meetingPlatform =
      interviewMode === "LIVE"
        ? normalizeLiveMeetingPlatform(body.meetingPlatform)
        : "VIACODOS";
    const externalUrlCheck = validateOptionalHttpUrl(body.externalMeetingUrl);
    if (!externalUrlCheck.valid) {
      return NextResponse.json(
        { error: externalUrlCheck.error || "Invalid third-party meeting link." },
        { status: 400 }
      );
    }
    const externalMeetingUrl = externalUrlCheck.normalized;
    const externalMeetingId = body.externalMeetingId
      ? String(body.externalMeetingId).trim().slice(0, 120)
      : "";
    const externalMeetingPassword = body.externalMeetingPassword
      ? String(body.externalMeetingPassword).trim().slice(0, 120)
      : "";
    const isExternalLive = interviewMode === "LIVE" && meetingPlatform !== "VIACODOS";

    if (!pipelineRequestId) {
      return NextResponse.json({ error: "Pipeline request is required." }, { status: 400 });
    }

    if (interviewMode === "AGENT") {
      if (!rawSlot) {
        return NextResponse.json(
          {
            error: "Please select a preferred date and time for the Via Codos Agent Interview.",
          },
          { status: 400 }
        );
      }
    } else if (isExternalLive) {
      if (!rawSlot) {
        return NextResponse.json(
          { error: "Please select a date and time for the live meeting." },
          { status: 400 }
        );
      }
      if (!externalMeetingUrl) {
        return NextResponse.json(
          { error: "Please provide the Zoom / Teams / Google Classroom / third-party meeting link." },
          { status: 400 }
        );
      }
    } else if (!startNow && !rawSlot) {
      return NextResponse.json(
        { error: "Pick a time slot or choose Start Meeting Now for a Live Interview." },
        { status: 400 }
      );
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
          "Only one Step 3 meeting or interview can be assigned per pipeline. Click Edit to update date/time or switch between Live Meeting & Via Codos Agent Interview before it is Done.",
      },
      { status: 409 }
    );
  }

  const safeTz = isValidIanaTimezone(timezone) ? timezone.trim() : "UTC";
  const effectiveStartNow = startNow && interviewMode === "LIVE" && !isExternalLive;
  const slotIso = effectiveStartNow ? new Date().toISOString() : localSlotToUtcIso(rawSlot, safeTz);
  const token = `${interviewMode === "LIVE" ? "live" : "agent"}-${crypto.randomBytes(8).toString("hex")}`;

  let meetingCode: string | null = null;
  if (interviewMode === "LIVE" && !isExternalLive) {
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
            (isExternalLive
              ? `Live Client Meeting via ${getLiveMeetingPlatformLabel(meetingPlatform, externalMeetingUrl)}.`
              : "Real-time Live Client Interview conducted inside Via Codos Meeting Room."),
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
      status: interviewMode === "LIVE" && effectiveStartNow ? "IN_PROGRESS" : "SCHEDULED",
    },
  });

  const meta = await upsertInterviewMeta({
    interviewId: interview.id,
    token: interview.token,
    interviewMode,
    meetingCode,
    targetDriveFolderId: null,
  });

  if (isExternalLive && externalMeetingUrl) {
    await upsertExternalInterviewMeeting({
      interviewId: interview.id,
      platform: meetingPlatform,
      meetingUrl: externalMeetingUrl,
      meetingCodeId: externalMeetingId || null,
      passcode: externalMeetingPassword || null,
    });
  }

  if (pipe.stage === "APPROVED") {
    await prisma.profileRequest.update({
      where: { id: pipe.id },
      data: { stage: "INTERVIEW" },
    });
  }

  const platformLabel =
    interviewMode === "LIVE"
      ? getLiveMeetingPlatformLabel(meetingPlatform, externalMeetingUrl)
      : "Via Codos Agent Interview";
  const joinPath = isExternalLive
    ? externalMeetingUrl!
    : meetingCode
      ? `/meeting/${meetingCode}`
      : `/interview/${token}`;
  const engineerJoinPath = isExternalLive
    ? "/engineer?tab=meetings"
    : meetingCode
      ? `/engineer/meeting/${meetingCode}`
      : "/engineer?tab=meetings";
  const modeLabel =
    interviewMode === "LIVE"
      ? `Live Real-Time Interview (${platformLabel})`
      : "Via Codos Agent Interview (Conducted & Recorded by Admin)";

    const times = formatMeetingScheduleSummary(slotIso, safeTz);
    try {
      if (interviewMode === "AGENT") {
        const questionsBlock =
          questions.length > 0
            ? `\n\nOptional Client Interview Questions:\n${questions.map((q: string, idx: number) => `${idx + 1}. ${q}`).join("\n")}`
            : "\n\nOptional Client Interview Questions: None provided (conduct standard screening).";
        await Promise.all([
          dispatchEmail({
            toEmail: await lookupAdminNotifyEmail(),
            subject: `New Via Codos Agent Interview Request [${pipe.talent.profileCode}] — ${session.companyName}`,
            bodyText: `${session.companyName} (${session.name}) requested a Via Codos Agent Interview for ${pipe.talent.profileCode} (${pipe.talent.roleTitle}).\n\nRequested Sri Lanka (LK) Time: ${times.lkTimeLabel}\nClient Time (${times.clientTimezone}): ${times.clientTimeLabel}\nUTC: ${times.utcTimeLabel}${questionsBlock}\n\nOpen /admin?tab=AGENT_INTERVIEWS to send the meeting link, ID, and password to the engineer, and paste the recording link when Done.`,
            relatedEntity: `AiInterviewSession:${interview.id}`,
          }),
          dispatchEmail({
            toEmail: session.email,
            subject: `Via Codos Agent Interview Requested: ${pipe.talent.profileCode} (${times.clientTimeLabel})`,
            bodyText: `Dear ${session.name},\n\nWe received your Via Codos Agent Interview request for ${pipe.talent.profileCode} (${pipe.talent.roleTitle}).\n\nPreferred Time (${times.clientTimezone}): ${times.clientTimeLabel}\nSri Lanka (LK) Time: ${times.lkTimeLabel}${questionsBlock}\n\nOur Via Codos interviewer will conduct the session and share the meeting recording link in Step 3 of your Client Portal (/portal).\n\nRegards,\nVia Codos Delivery Team`,
            relatedEntity: `AiInterviewSession:${interview.id}`,
          }),
        ]);
      } else {
        await dispatchEmail({
          toEmail: session.email,
          subject: `${platformLabel} Scheduled: ${pipe.talent.profileCode} (${times.clientTimeLabel})`,
          bodyText: `Dear ${session.name},\n\nYour ${modeLabel} with ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) is confirmed.\n\nScheduled Time (${times.clientTimezone}): ${times.clientTimeLabel}\nSri Lanka (LK) Time: ${times.lkTimeLabel}\nJoin Link: ${joinPath}${isExternalLive && externalMeetingId ? `\nMeeting ID: ${externalMeetingId}` : ""}${isExternalLive && externalMeetingPassword ? `\nPasscode: ${externalMeetingPassword}` : ""}`,
          relatedEntity: `AiInterviewSession:${interview.id}`,
        });
      }
    } catch (emailErr) {
      console.error("Interview invite email dispatch warning:", emailErr);
    }

    const engNotifDetails = isExternalLive
      ? ` via ${platformLabel} at ${times.lkTimeLabel} (Client: ${times.clientTimeLabel}). Link: ${externalMeetingUrl}${externalMeetingId ? ` | ID: ${externalMeetingId}` : ""}${externalMeetingPassword ? ` | Passcode: ${externalMeetingPassword}` : ""}`
      : ` for ${times.lkTimeLabel} (Client: ${times.clientTimeLabel}).`;

    await createPortalNotifications([
      ...(interviewMode === "LIVE"
        ? [
            {
              recipientRole: "ENGINEER" as const,
              recipientId: pipe.talentId,
              category: "INTERVIEW" as const,
              title: `${platformLabel} Scheduled`,
              message: `${session.companyName} scheduled a Live Interview${engNotifDetails}`,
              linkUrl: engineerJoinPath,
            },
          ]
        : []),
      {
        recipientRole: "CLIENT",
        recipientId: session.clientId,
        category: "INTERVIEW",
        title: `${platformLabel} ${interviewMode === "AGENT" ? "Requested" : "Confirmed"} (${pipe.talent.profileCode})`,
        message:
          interviewMode === "AGENT"
            ? `Sent date/time (${times.clientTimeLabel}) to Via Codos Admin for ${pipe.talent.profileCode}. Recording link will appear in Step 3 once complete.`
            : `Scheduled ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) for ${times.clientTimeLabel}.`,
        linkUrl: "/portal",
      },
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "INTERVIEW",
        title: `Client Requested ${platformLabel} (${pipe.talent.profileCode})`,
        message: `${session.companyName} scheduled ${pipe.talent.profileCode} (${platformLabel}) for ${times.lkTimeLabel} (Client: ${times.clientTimeLabel})${interviewMode === "AGENT" && questions.length > 0 ? ` with ${questions.length} optional question(s)` : ""}.`,
        linkUrl: interviewMode === "AGENT" ? "/admin?tab=AGENT_INTERVIEWS" : "/admin?tab=PIPELINE",
      },
    ]);

    return NextResponse.json({
      interview: {
        ...interview,
        interviewMode: meta.interviewMode,
        meetingCode: meta.meetingCode,
        meetingUrl: meta.meetingCode ? `/meeting/${meta.meetingCode}` : null,
        targetDriveFolderId: meta.targetDriveFolderId,
        meetingPlatform: isExternalLive ? meetingPlatform : meta.interviewMode === "LIVE" ? "VIACODOS" : null,
        externalMeetingUrl: isExternalLive ? externalMeetingUrl : null,
        externalMeetingId: isExternalLive ? externalMeetingId || null : null,
        externalMeetingPassword: isExternalLive ? externalMeetingPassword || null : null,
      },
      meetingCode,
      meetingUrl: isExternalLive ? externalMeetingUrl : meetingCode ? `/meeting/${meetingCode}` : null,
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
    const action = String(body.action || "").trim().toUpperCase();
    const interviewId = String(body.interviewId || "").trim();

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

    if (action === "COMPLETE_LIVE_MEETING") {
      const metaMap = await listInterviewMetaMap([existing.id]);
      const prevMeta = metaMap.get(existing.id);
      if (prevMeta?.interviewMode !== "LIVE") {
        return NextResponse.json(
          { error: "Only Step 3 Live Meetings can be marked Done with this action." },
          { status: 400 }
        );
      }

      if (existing.status !== "COMPLETED") {
        const gate = canCompleteLiveMeeting(existing.scheduledSlot);
        if (!gate.allowed) {
          return NextResponse.json(
            {
              error: `You cannot mark this meeting Done until 30 minutes after the scheduled start time (${formatRemainingDuration(gate.remainingMs)} remaining).`,
              unlockAt: new Date(gate.unlockAtMs).toISOString(),
              remainingMs: gate.remainingMs,
            },
            { status: 400 }
          );
        }

        await prisma.aiInterviewSession.update({
          where: { id: existing.id },
          data: {
            status: "COMPLETED",
            completedAt: new Date(),
          },
        });
      }

      if (["APPROVED", "INTERVIEW"].includes(existing.pipelineRequest.stage)) {
        await prisma.profileRequest.update({
          where: { id: existing.pipelineRequestId },
          data: { stage: "MEETING" },
        });
      }

      try {
        await createPortalNotifications([
          {
            recipientRole: "ENGINEER",
            recipientId: existing.pipelineRequest.talentId,
            category: "INTERVIEW",
            title: "Step 3 Live Meeting Completed",
            message: `${session.companyName} marked your Live Meeting as Done and proceeded to Step 4.`,
            linkUrl: "/engineer",
          },
          {
            recipientRole: "CLIENT",
            recipientId: session.clientId,
            category: "INTERVIEW",
            title: `Step 3 Meeting Done (${existing.pipelineRequest.talent.profileCode})`,
            message: `Step 3 Live Meeting completed. Step 4 (Meet via Codos Management) is now unlocked.`,
            linkUrl: "/portal",
          },
          {
            recipientRole: "ADMIN",
            recipientId: "ALL_ADMINS",
            category: "INTERVIEW",
            title: `Step 3 Done -> Step 4 (${existing.pipelineRequest.talent.profileCode})`,
            message: `${session.companyName} completed Step 3 Live Meeting and advanced to Step 4.`,
            linkUrl: "/admin",
          },
        ]);
      } catch (notifyErr) {
        console.error("Complete live meeting notification warning:", notifyErr);
      }

      return NextResponse.json({
        ok: true,
        status: "COMPLETED",
        nextStage: ["APPROVED", "INTERVIEW"].includes(existing.pipelineRequest.stage)
          ? "MEETING"
          : existing.pipelineRequest.stage,
      });
    }

    const interviewMode: "LIVE" | "AGENT" = body.interviewMode === "LIVE" ? "LIVE" : "AGENT";
    const startNow = Boolean(body.startNow);
    const rawSlot = body.scheduledSlot ? String(body.scheduledSlot) : "";
    const timezone = body.timezone ? String(body.timezone) : "UTC";
    const liveAgenda = body.notes ? String(body.notes).trim() : "";
    const questions = Array.isArray(body.questions)
      ? body.questions.map((q: unknown) => String(q || "").trim()).filter(Boolean)
      : [];
    const meetingPlatform =
      interviewMode === "LIVE"
        ? normalizeLiveMeetingPlatform(body.meetingPlatform)
        : "VIACODOS";
    const externalUrlCheck = validateOptionalHttpUrl(body.externalMeetingUrl);
    if (!externalUrlCheck.valid) {
      return NextResponse.json(
        { error: externalUrlCheck.error || "Invalid third-party meeting link." },
        { status: 400 }
      );
    }
    const externalMeetingUrl = externalUrlCheck.normalized;
    const externalMeetingId = body.externalMeetingId
      ? String(body.externalMeetingId).trim().slice(0, 120)
      : "";
    const externalMeetingPassword = body.externalMeetingPassword
      ? String(body.externalMeetingPassword).trim().slice(0, 120)
      : "";
    const isExternalLive = interviewMode === "LIVE" && meetingPlatform !== "VIACODOS";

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

    if (interviewMode === "AGENT" && !rawSlot) {
      return NextResponse.json(
        {
          error: "Please select a preferred date and time for the Via Codos Agent Interview.",
        },
        { status: 400 }
      );
    }
    if (interviewMode === "LIVE" && isExternalLive) {
      if (!rawSlot) {
        return NextResponse.json(
          { error: "Please keep a scheduled date and time for the live meeting." },
          { status: 400 }
        );
      }
      if (!externalMeetingUrl) {
        return NextResponse.json(
          { error: "Please provide the Zoom / Teams / Google Classroom / third-party meeting link." },
          { status: 400 }
        );
      }
    } else if (interviewMode === "LIVE" && !startNow && !rawSlot) {
      return NextResponse.json(
        { error: "Pick a date/time or choose Start Meeting Now." },
        { status: 400 }
      );
    }

    const safeTz = isValidIanaTimezone(timezone) ? timezone.trim() : "UTC";
    const effectiveStartNow = startNow && !isExternalLive;
    const slotIso = effectiveStartNow ? new Date().toISOString() : localSlotToUtcIso(rawSlot, safeTz);
    const metaMap = await listInterviewMetaMap([existing.id]);
    const prevMeta = metaMap.get(existing.id);

    let meetingCode: string | null = prevMeta?.meetingCode ?? null;
    if (interviewMode === "LIVE" && !isExternalLive) {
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
              (isExternalLive
                ? `Live Client Meeting via ${getLiveMeetingPlatformLabel(meetingPlatform, externalMeetingUrl)}.`
                : "Real-time Live Client Interview conducted inside Via Codos Meeting Room."),
          ]
        : questions;

    const nextStatus =
      interviewMode === "LIVE" && effectiveStartNow
        ? "IN_PROGRESS"
        : existing.status === "IN_PROGRESS" && interviewMode === "LIVE" && !isExternalLive && !rawSlot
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
      targetDriveFolderId: prevMeta?.targetDriveFolderId ?? null,
    });

    if (isExternalLive && externalMeetingUrl) {
      await upsertExternalInterviewMeeting({
        interviewId: updated.id,
        platform: meetingPlatform,
        meetingUrl: externalMeetingUrl,
        meetingCodeId: externalMeetingId || null,
        passcode: externalMeetingPassword || null,
      });
    } else if (interviewMode === "LIVE") {
      await deleteExternalInterviewMeeting(updated.id);
    }

    const platformLabel =
      interviewMode === "LIVE"
        ? getLiveMeetingPlatformLabel(meetingPlatform, externalMeetingUrl)
        : "Via Codos Agent Interview";
    const joinPath = isExternalLive
      ? externalMeetingUrl!
      : meetingCode
        ? `/meeting/${meetingCode}`
        : `/interview/${updated.token}`;
    const engineerJoinPath = isExternalLive
      ? "/engineer?tab=meetings"
      : meetingCode
        ? `/engineer/meeting/${meetingCode}`
        : "/engineer?tab=meetings";
    const updatedTimes = formatMeetingScheduleSummary(slotIso, safeTz);

    try {
      if (interviewMode === "AGENT") {
        const questionsBlock =
          questions.length > 0
            ? `\n\nOptional Client Interview Questions:\n${questions.map((q: string, idx: number) => `${idx + 1}. ${q}`).join("\n")}`
            : "\n\nOptional Client Interview Questions: None provided.";
        await Promise.all([
          dispatchEmail({
            toEmail: await lookupAdminNotifyEmail(),
            subject: `Updated Via Codos Agent Interview Request [${existing.pipelineRequest.talent.profileCode}] — ${session.companyName}`,
            bodyText: `${session.companyName} (${session.name}) updated their Via Codos Agent Interview request for ${existing.pipelineRequest.talent.profileCode}.\n\nRequested Sri Lanka (LK) Time: ${updatedTimes.lkTimeLabel}\nClient Time (${updatedTimes.clientTimezone}): ${updatedTimes.clientTimeLabel}${questionsBlock}`,
            relatedEntity: `AiInterviewSession:${updated.id}`,
          }),
          dispatchEmail({
            toEmail: session.email,
            subject: `Via Codos Agent Interview Request Updated: ${existing.pipelineRequest.talent.profileCode} (${updatedTimes.clientTimeLabel})`,
            bodyText: `Dear ${session.name},\n\nYour Step 3 Via Codos Agent Interview request for ${existing.pipelineRequest.talent.profileCode} has been updated.\n\nPreferred Time (${updatedTimes.clientTimezone}): ${updatedTimes.clientTimeLabel}\nSri Lanka (LK) Time: ${updatedTimes.lkTimeLabel}${questionsBlock}`,
            relatedEntity: `AiInterviewSession:${updated.id}`,
          }),
        ]);
      } else {
        await dispatchEmail({
          toEmail: session.email,
          subject: `Interview Schedule Updated [${platformLabel}]: ${existing.pipelineRequest.talent.profileCode} (${updatedTimes.clientTimeLabel})`,
          bodyText: `Dear ${session.name},\n\nYour Step 3 session with ${existing.pipelineRequest.talent.profileCode} has been updated.\n\nClient Time (${updatedTimes.clientTimezone}): ${updatedTimes.clientTimeLabel}\nSri Lanka (LK) Time: ${updatedTimes.lkTimeLabel}\nJoin Link: ${joinPath}${isExternalLive && externalMeetingId ? `\nMeeting ID: ${externalMeetingId}` : ""}${isExternalLive && externalMeetingPassword ? `\nPasscode: ${externalMeetingPassword}` : ""}`,
          relatedEntity: `AiInterviewSession:${updated.id}`,
        });
      }
    } catch (emailErr) {
      console.error("Interview update email dispatch warning:", emailErr);
    }

    const engUpdateMsg = isExternalLive
      ? ` via ${platformLabel} to ${updatedTimes.lkTimeLabel} (Client: ${updatedTimes.clientTimeLabel}). Link: ${externalMeetingUrl}${externalMeetingId ? ` | ID: ${externalMeetingId}` : ""}${externalMeetingPassword ? ` | Passcode: ${externalMeetingPassword}` : ""}`
      : ` to ${updatedTimes.lkTimeLabel} (Client: ${updatedTimes.clientTimeLabel}).`;

    await createPortalNotifications([
      ...(interviewMode === "LIVE"
        ? [
            {
              recipientRole: "ENGINEER" as const,
              recipientId: existing.pipelineRequest.talentId,
              category: "INTERVIEW" as const,
              title: `Interview Schedule Updated (${platformLabel})`,
              message: `${session.companyName} updated your Step 3 session${engUpdateMsg}`,
              linkUrl: engineerJoinPath,
            },
          ]
        : []),
      {
        recipientRole: "CLIENT",
        recipientId: session.clientId,
        category: "INTERVIEW",
        title: `Interview Updated (${existing.pipelineRequest.talent.profileCode})`,
        message: `Updated ${platformLabel} session for ${existing.pipelineRequest.talent.profileCode} to ${updatedTimes.clientTimeLabel}.`,
        linkUrl: "/portal",
      },
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "INTERVIEW",
        title: `Interview Rescheduled (${existing.pipelineRequest.talent.profileCode})`,
        message: `${session.companyName} updated Step 3 (${platformLabel}) to ${updatedTimes.lkTimeLabel} (Client: ${updatedTimes.clientTimeLabel}).`,
        linkUrl: interviewMode === "AGENT" ? "/admin?tab=AGENT_INTERVIEWS" : "/admin?tab=PIPELINE",
      },
    ]);

    return NextResponse.json({
      interview: {
        ...updated,
        interviewMode: meta.interviewMode,
        meetingCode: meta.meetingCode,
        meetingUrl: meta.meetingCode ? `/meeting/${meta.meetingCode}` : null,
        targetDriveFolderId: meta.targetDriveFolderId,
        meetingPlatform: isExternalLive
          ? meetingPlatform
          : meta.interviewMode === "LIVE"
            ? "VIACODOS"
            : prevMeta?.meetingPlatform ?? null,
        externalMeetingUrl: isExternalLive
          ? externalMeetingUrl
          : meta.interviewMode === "AGENT"
            ? prevMeta?.externalMeetingUrl ?? null
            : null,
        externalMeetingId: isExternalLive
          ? externalMeetingId || null
          : meta.interviewMode === "AGENT"
            ? prevMeta?.externalMeetingId ?? null
            : null,
        externalMeetingPassword: isExternalLive
          ? externalMeetingPassword || null
          : meta.interviewMode === "AGENT"
            ? prevMeta?.externalMeetingPassword ?? null
            : null,
      },
      meetingUrl: isExternalLive
        ? externalMeetingUrl
        : meta.meetingCode
          ? `/meeting/${meta.meetingCode}`
          : null,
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

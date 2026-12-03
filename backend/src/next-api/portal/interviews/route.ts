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
  DEFAULT_GOOGLE_DRIVE_FOLDER_ID,
  deleteExternalInterviewMeeting,
  extractGoogleDriveFolderId,
  getEffectiveGoogleDriveConfig,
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
    const interviewMode = body.interviewMode === "LIVE" ? "LIVE" : "AI";
    const startNow = Boolean(body.startNow);
    const rawSlot = body.scheduledSlot ? String(body.scheduledSlot) : "";
    const timezone = body.timezone ? String(body.timezone) : "UTC";
    const liveAgenda = body.notes ? String(body.notes).trim() : "";
    const questions = Array.isArray(body.questions)
      ? body.questions.map((q: unknown) => String(q || "").trim()).filter(Boolean)
      : [];
    const driveFolderUrlRaw = body.driveFolderUrl ? String(body.driveFolderUrl).trim() : "";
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
  const effectiveStartNow = startNow && !isExternalLive;
  const slotIso = effectiveStartNow ? new Date().toISOString() : localSlotToUtcIso(rawSlot, safeTz);
  const token = `${interviewMode === "LIVE" ? "live" : "ai"}-${crypto.randomBytes(8).toString("hex")}`;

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

  const defaultDriveFolderId =
    interviewMode === "AI" && !extractedDriveFolderId
      ? (await getEffectiveGoogleDriveConfig()).folderId || DEFAULT_GOOGLE_DRIVE_FOLDER_ID
      : null;

  const meta = await upsertInterviewMeta({
    interviewId: interview.id,
    token: interview.token,
    interviewMode,
    meetingCode,
    targetDriveFolderId: extractedDriveFolderId || defaultDriveFolderId,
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

  let engineerEmail: string | null = null;
  try {
    const accRows = await prisma.$queryRaw<Array<{ email: string }>>`
      SELECT "email" FROM "EngineerAccount" WHERE "talentId" = ${pipe.talentId} LIMIT 1
    `;
    engineerEmail = accRows[0]?.email ?? null;
  } catch {
    // Ignore if EngineerAccount table uninitialized
  }

  const platformLabel =
    interviewMode === "LIVE"
      ? getLiveMeetingPlatformLabel(meetingPlatform, externalMeetingUrl)
      : "AI Timed Voice & Video Interview";
  const joinPath = isExternalLive
    ? externalMeetingUrl!
    : meetingCode
      ? `/meeting/${meetingCode}`
      : `/interview/${token}`;
  const engineerJoinPath = isExternalLive
    ? "/engineer?tab=meetings"
    : meetingCode
      ? `/engineer/meeting/${meetingCode}`
      : `/interview/${token}`;
  const modeLabel =
    interviewMode === "LIVE"
      ? `Live Real-Time Interview (${platformLabel})`
      : "AI Timed Voice & Video Interview (1 min per question)";
  const externalCredsBlock = isExternalLive
    ? `\nPlatform: ${platformLabel}\nMeeting Link: ${externalMeetingUrl}${externalMeetingId ? `\nMeeting ID: ${externalMeetingId}` : ""}${externalMeetingPassword ? `\nPassword / Passcode: ${externalMeetingPassword}` : ""}`
    : `\nJoin Link: ${engineerJoinPath}`;

    const times = formatMeetingScheduleSummary(slotIso, safeTz);
    const adminNotify = await lookupAdminNotifyEmail();
    try {
      await Promise.all([
        dispatchEmail({
          toEmail: engineerEmail || adminNotify,
          subject: `New ${interviewMode === "LIVE" ? platformLabel : "AI Interview"} Scheduled: ${pipe.talent.profileCode} with ${session.companyName}`,
          bodyText: `${session.companyName} scheduled a ${modeLabel}.\n\nSri Lanka Time (LK): ${times.lkTimeLabel}\nClient Time (${times.clientTimezone}): ${times.clientTimeLabel}\nUTC: ${times.utcTimeLabel}${externalCredsBlock}\n\nOpen your Employer / Engineer Portal (/engineer → Meetings tab) for full details.`,
          relatedEntity: `AiInterviewSession:${interview.id}`,
        }),
        dispatchEmail({
          toEmail: session.email,
          subject: `${interviewMode === "LIVE" ? platformLabel : "AI Interview"} Scheduled: ${pipe.talent.profileCode} (${times.clientTimeLabel})`,
          bodyText: `Dear ${session.name},\n\nYour ${modeLabel} with ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) is confirmed.\n\nScheduled Time (${times.clientTimezone}): ${times.clientTimeLabel}\nSri Lanka (LK) Time: ${times.lkTimeLabel}\nJoin Link: ${joinPath}${isExternalLive && externalMeetingId ? `\nMeeting ID: ${externalMeetingId}` : ""}${isExternalLive && externalMeetingPassword ? `\nPasscode: ${externalMeetingPassword}` : ""}`,
          relatedEntity: `AiInterviewSession:${interview.id}`,
        }),
        dispatchEmail({
          toEmail: adminNotify,
          subject: `Client Scheduled ${interviewMode} (${platformLabel}) [${pipe.talent.profileCode}] (${times.lkTimeLabel})`,
          bodyText: `${session.companyName} (${session.name}) scheduled ${pipe.talent.profileCode} for a ${modeLabel}.\n\nVia Codos (LK Time): ${times.lkTimeLabel}\nClient Time Zone (${times.clientTimezone}): ${times.clientTimeLabel}\nJoin Link: ${joinPath}${isExternalLive && externalMeetingId ? `\nMeeting ID: ${externalMeetingId}` : ""}${isExternalLive && externalMeetingPassword ? `\nPasscode: ${externalMeetingPassword}` : ""}`,
          relatedEntity: `AiInterviewSession:${interview.id}`,
        }),
      ]);
    } catch (emailErr) {
      console.error("Interview invite email dispatch warning:", emailErr);
    }

    const engNotifDetails = isExternalLive
      ? ` via ${platformLabel} at ${times.lkTimeLabel} (Client: ${times.clientTimeLabel}). Link: ${externalMeetingUrl}${externalMeetingId ? ` | ID: ${externalMeetingId}` : ""}${externalMeetingPassword ? ` | Passcode: ${externalMeetingPassword}` : ""}`
      : ` for ${times.lkTimeLabel} (Client: ${times.clientTimeLabel}).`;

    await createPortalNotifications([
      {
        recipientRole: "ENGINEER",
        recipientId: pipe.talentId,
        category: "INTERVIEW",
        title: `${interviewMode === "LIVE" ? platformLabel : "AI Interview"} Scheduled`,
        message: `${session.companyName} scheduled a ${interviewMode === "LIVE" ? "Live Interview" : "Timed AI Interview"}${engNotifDetails}`,
        linkUrl: engineerJoinPath,
      },
      {
        recipientRole: "CLIENT",
        recipientId: session.clientId,
        category: "INTERVIEW",
        title: `${interviewMode === "LIVE" ? platformLabel : "AI Interview"} Confirmed (${pipe.talent.profileCode})`,
        message: `Scheduled ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) for ${times.clientTimeLabel}.`,
        linkUrl: "/portal",
      },
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "INTERVIEW",
        title: `Client Scheduled ${interviewMode} Interview (${pipe.talent.profileCode})`,
        message: `${session.companyName} scheduled ${pipe.talent.profileCode} (${platformLabel}) for ${times.lkTimeLabel} (Client: ${times.clientTimeLabel}).`,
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
        const [engContact, adminNotify] = await Promise.all([
          lookupEngineerNotificationContact(existing.pipelineRequest.talentId),
          lookupAdminNotifyEmail(),
        ]);
        const platformLabel = prevMeta?.externalMeetingUrl
          ? getLiveMeetingPlatformLabel(prevMeta.meetingPlatform, prevMeta.externalMeetingUrl)
          : "Via Codos Live Meeting";
        await Promise.all([
          dispatchEmail({
            toEmail: engContact?.email || adminNotify,
            subject: `Step 3 Live Meeting Done: ${existing.pipelineRequest.talent.profileCode} with ${session.companyName}`,
            bodyText: `${session.companyName} marked the Step 3 ${platformLabel} session for ${existing.pipelineRequest.talent.profileCode} as Done.\n\nThe pipeline has now moved to Step 4 (Meet via Codos Management).`,
            relatedEntity: `AiInterviewSession:${existing.id}`,
          }),
          dispatchEmail({
            toEmail: adminNotify,
            subject: `Client Completed Step 3 Live Meeting [${existing.pipelineRequest.talent.profileCode}]`,
            bodyText: `${session.companyName} marked Step 3 Live Meeting (${platformLabel}) as Done for ${existing.pipelineRequest.talent.profileCode} and advanced to Step 4.`,
            relatedEntity: `AiInterviewSession:${existing.id}`,
          }),
        ]);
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

    const interviewMode = body.interviewMode === "LIVE" ? "LIVE" : "AI";
    const startNow = Boolean(body.startNow);
    const rawSlot = body.scheduledSlot ? String(body.scheduledSlot) : "";
    const timezone = body.timezone ? String(body.timezone) : "UTC";
    const liveAgenda = body.notes ? String(body.notes).trim() : "";
    const questions = Array.isArray(body.questions)
      ? body.questions.map((q: unknown) => String(q || "").trim()).filter(Boolean)
      : [];
    const driveFolderUrlRaw = body.driveFolderUrl ? String(body.driveFolderUrl).trim() : "";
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

    if (interviewMode === "AI" && (!rawSlot || questions.length === 0)) {
      return NextResponse.json(
        {
          error: "AI Interview requires a scheduled date/time and at least one question.",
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

    const defaultEditDriveFolderId =
      interviewMode === "AI" && !extractedDriveFolderId && !prevMeta?.targetDriveFolderId
        ? (await getEffectiveGoogleDriveConfig()).folderId || DEFAULT_GOOGLE_DRIVE_FOLDER_ID
        : null;

    const meta = await upsertInterviewMeta({
      interviewId: updated.id,
      token: updated.token,
      interviewMode,
      meetingCode,
      targetDriveFolderId: driveFolderUrlRaw
        ? extractedDriveFolderId
        : prevMeta?.targetDriveFolderId ?? defaultEditDriveFolderId,
    });

    if (isExternalLive && externalMeetingUrl) {
      await upsertExternalInterviewMeeting({
        interviewId: updated.id,
        platform: meetingPlatform,
        meetingUrl: externalMeetingUrl,
        meetingCodeId: externalMeetingId || null,
        passcode: externalMeetingPassword || null,
      });
    } else {
      await deleteExternalInterviewMeeting(updated.id);
    }

    let engineerEmail: string | null = null;
    try {
      const accRows = await prisma.$queryRaw<Array<{ email: string }>>`
        SELECT "email" FROM "EngineerAccount" WHERE "talentId" = ${existing.pipelineRequest.talentId} LIMIT 1
      `;
      engineerEmail = accRows[0]?.email ?? null;
    } catch {
      // Ignore if EngineerAccount table uninitialized
    }

    const platformLabel =
      interviewMode === "LIVE"
        ? getLiveMeetingPlatformLabel(meetingPlatform, externalMeetingUrl)
        : "AI Timed Voice & Video Interview";
    const joinPath = isExternalLive
      ? externalMeetingUrl!
      : meetingCode
        ? `/meeting/${meetingCode}`
        : `/interview/${updated.token}`;
    const engineerJoinPath = isExternalLive
      ? "/engineer?tab=meetings"
      : meetingCode
        ? `/engineer/meeting/${meetingCode}`
        : `/interview/${updated.token}`;
    const adminNotify = await lookupAdminNotifyEmail();
    const updatedTimes = formatMeetingScheduleSummary(slotIso, safeTz);
    const externalCredsBlock = isExternalLive
      ? `\nPlatform: ${platformLabel}\nMeeting Link: ${externalMeetingUrl}${externalMeetingId ? `\nMeeting ID: ${externalMeetingId}` : ""}${externalMeetingPassword ? `\nPassword / Passcode: ${externalMeetingPassword}` : ""}`
      : `\nOpen /engineer or join at: ${engineerJoinPath}`;

    try {
      await Promise.all([
        dispatchEmail({
          toEmail: engineerEmail || adminNotify,
          subject: `Interview Updated [${interviewMode === "LIVE" ? platformLabel : "AI"}]: ${existing.pipelineRequest.talent.profileCode} with ${session.companyName}`,
          bodyText: `${session.companyName} updated your Step 3 session to ${interviewMode === "LIVE" ? `Live Real-Time Meeting (${platformLabel})` : "AI Interview"}.\n\nSri Lanka (LK) Time: ${updatedTimes.lkTimeLabel}\nClient Time (${updatedTimes.clientTimezone}): ${updatedTimes.clientTimeLabel}${externalCredsBlock}`,
          relatedEntity: `AiInterviewSession:${updated.id}`,
        }),
        dispatchEmail({
          toEmail: session.email,
          subject: `Interview Schedule Updated [${interviewMode === "LIVE" ? platformLabel : "AI"}]: ${existing.pipelineRequest.talent.profileCode} (${updatedTimes.clientTimeLabel})`,
          bodyText: `Dear ${session.name},\n\nYour Step 3 session with ${existing.pipelineRequest.talent.profileCode} has been updated.\n\nClient Time (${updatedTimes.clientTimezone}): ${updatedTimes.clientTimeLabel}\nSri Lanka (LK) Time: ${updatedTimes.lkTimeLabel}\nJoin Link: ${joinPath}${isExternalLive && externalMeetingId ? `\nMeeting ID: ${externalMeetingId}` : ""}${isExternalLive && externalMeetingPassword ? `\nPasscode: ${externalMeetingPassword}` : ""}`,
          relatedEntity: `AiInterviewSession:${updated.id}`,
        }),
        dispatchEmail({
          toEmail: adminNotify,
          subject: `Interview Rescheduled [${interviewMode} / ${platformLabel}]: ${existing.pipelineRequest.talent.profileCode} (${updatedTimes.lkTimeLabel})`,
          bodyText: `${session.companyName} updated Step 3 (${interviewMode} - ${platformLabel}) for ${existing.pipelineRequest.talent.profileCode}.\n\nVia Codos (LK Time): ${updatedTimes.lkTimeLabel}\nClient Time (${updatedTimes.clientTimezone}): ${updatedTimes.clientTimeLabel}\nJoin Link: ${joinPath}`,
          relatedEntity: `AiInterviewSession:${updated.id}`,
        }),
      ]);
    } catch (emailErr) {
      console.error("Interview update email dispatch warning:", emailErr);
    }

    const engUpdateMsg = isExternalLive
      ? ` via ${platformLabel} to ${updatedTimes.lkTimeLabel} (Client: ${updatedTimes.clientTimeLabel}). Link: ${externalMeetingUrl}${externalMeetingId ? ` | ID: ${externalMeetingId}` : ""}${externalMeetingPassword ? ` | Passcode: ${externalMeetingPassword}` : ""}`
      : ` to ${updatedTimes.lkTimeLabel} (Client: ${updatedTimes.clientTimeLabel}).`;

    await createPortalNotifications([
      {
        recipientRole: "ENGINEER",
        recipientId: existing.pipelineRequest.talentId,
        category: "INTERVIEW",
        title: `Interview Schedule Updated (${interviewMode === "LIVE" ? platformLabel : "AI"})`,
        message: `${session.companyName} updated your Step 3 session${engUpdateMsg}`,
        linkUrl: engineerJoinPath,
      },
      {
        recipientRole: "CLIENT",
        recipientId: session.clientId,
        category: "INTERVIEW",
        title: `Interview Updated (${existing.pipelineRequest.talent.profileCode})`,
        message: `Updated ${interviewMode === "LIVE" ? platformLabel : "AI"} session for ${existing.pipelineRequest.talent.profileCode} to ${updatedTimes.clientTimeLabel}.`,
        linkUrl: "/portal",
      },
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "INTERVIEW",
        title: `Interview Rescheduled (${existing.pipelineRequest.talent.profileCode})`,
        message: `${session.companyName} updated Step 3 (${platformLabel}) to ${updatedTimes.lkTimeLabel} (Client: ${updatedTimes.clientTimeLabel}).`,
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
        meetingPlatform: isExternalLive ? meetingPlatform : meta.interviewMode === "LIVE" ? "VIACODOS" : null,
        externalMeetingUrl: isExternalLive ? externalMeetingUrl : null,
        externalMeetingId: isExternalLive ? externalMeetingId || null : null,
        externalMeetingPassword: isExternalLive ? externalMeetingPassword || null : null,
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

import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import { validateOptionalHttpUrl } from "../../../next-lib/sanitize";
import { upsertManagementMeetingMeta } from "../../../next-lib/management-store";
import {
  getLiveMeetingPlatformLabel,
  normalizeLiveMeetingPlatform,
} from "../../../next-lib/interview-policy";
import {
  formatMeetingScheduleSummary,
  isValidIanaTimezone,
  localSlotToUtcIso,
} from "../../../next-lib/timezone";

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const {
    pipelineRequestId,
    scheduledSlot,
    timezone,
    notes,
    meetingPlatform: rawPlatform,
    externalMeetingUrl,
    externalMeetingId,
    externalMeetingPassword,
  } = await req.json();

  if (!pipelineRequestId || !scheduledSlot) {
    return NextResponse.json({ error: "Pipeline request and time slot are required." }, { status: 400 });
  }

  const extCheck = validateOptionalHttpUrl(externalMeetingUrl, "Meeting link");
  if (!extCheck.valid || !extCheck.normalized) {
    return NextResponse.json(
      {
        error:
          extCheck.error ||
          "Please enter a valid meeting link starting with https:// or http:// (Zoom, Microsoft Teams, Google Classroom, or external platform).",
      },
      { status: 400 }
    );
  }
  const validatedExternalUrl = extCheck.normalized;
  const meetingPlatform = rawPlatform
    ? normalizeLiveMeetingPlatform(String(rawPlatform))
    : "THIRD_PARTY";
  const cleanMeetingId = String(externalMeetingId || "").trim().slice(0, 120) || null;
  const cleanPassword = String(externalMeetingPassword || "").trim().slice(0, 120) || null;

  const pipe = await prisma.profileRequest.findUnique({
    where: { id: String(pipelineRequestId) },
    include: { talent: true, interviews: true, meetings: true },
  });
  if (!pipe || pipe.clientId !== session.clientId) {
    return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
  }
  const interviewCompleted =
    pipe.interviews.some((i) => i.status === "COMPLETED") ||
    ["MEETING", "CONTRACT", "PAYMENT", "HIRED"].includes(pipe.stage);
  if (!interviewCompleted) {
    return NextResponse.json(
      { error: "Steps are sequential: complete Step 3 (Live / AI Interview) before booking Step 4 Management Meeting." },
      { status: 400 }
    );
  }

  const step4AlreadyDone =
    pipe.meetings.some((m) => m.status === "COMPLETED") ||
    ["CONTRACT", "PAYMENT", "HIRED"].includes(pipe.stage);
  if (step4AlreadyDone) {
    return NextResponse.json(
      {
        error:
          "Step 4 (Meet via Codos Management) is already Done (Completed). You cannot schedule a new meeting.",
      },
      { status: 403 }
    );
  }

  const safeTz = isValidIanaTimezone(String(timezone || "")) ? String(timezone).trim() : "UTC";
  const slotIso = localSlotToUtcIso(String(scheduledSlot), safeTz);

  const meeting = await prisma.managementMeeting.create({
    data: {
      pipelineRequestId: pipe.id,
      scheduledSlot: new Date(slotIso),
      timezone: safeTz,
      meetingLink: validatedExternalUrl,
      attendeesJson: JSON.stringify([
        `${session.name} (Client - ${session.companyName})`,
        "Via Codos Delivery Management Lead",
      ]),
      notes: notes ? String(notes) : "",
      status: "SCHEDULED",
    },
  });

  await upsertManagementMeetingMeta({
    meetingId: meeting.id,
    meetingPlatform,
    externalMeetingUrl: validatedExternalUrl,
    externalMeetingId: cleanMeetingId,
    externalMeetingPassword: cleanPassword,
  });

  if (["APPROVED", "INTERVIEW"].includes(pipe.stage)) {
    await prisma.profileRequest.update({
      where: { id: pipe.id },
      data: { stage: "MEETING" },
    });
  }

  const adminEmail = await lookupAdminNotifyEmail();
  const times = formatMeetingScheduleSummary(slotIso, safeTz);
  const platformLabel = getLiveMeetingPlatformLabel(meetingPlatform, validatedExternalUrl);
  const detailsLines = [
    `Platform: ${platformLabel}`,
    `Meeting Link: ${validatedExternalUrl}`,
    cleanMeetingId ? `Meeting ID: ${cleanMeetingId}` : null,
    cleanPassword ? `Password / Passcode: ${cleanPassword}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  // Step 4 Management meetings are strictly visible to Admin Panel & Client ONLY (not Engineer)
  await Promise.all([
    dispatchEmail({
      toEmail: adminEmail,
      subject: `Step 4 Management Meeting Confirmed [${pipe.talent.profileCode}] (${platformLabel} · ${times.lkTimeLabel})`,
      bodyText: `Step 4 meeting with Via Codos Management booked by ${session.companyName} for candidate ${pipe.talent.profileCode}.\n\nVia Codos (Sri Lanka / LK Time): ${times.lkTimeLabel}\nClient Time Zone: ${times.clientTimeLabel}\nUTC: ${times.utcTimeLabel}\n${detailsLines}\nNotes: ${notes || "None"}\n\nNote: This Step 4 meeting is visible in Admin Panel only. Management must click Done Meeting after the session finishes so the client can proceed to Step 5.`,
      relatedEntity: `ManagementMeeting:${meeting.id}`,
    }),
    dispatchEmail({
      toEmail: session.email,
      subject: `Meeting Confirmed: Step 4 Management Call [${pipe.talent.profileCode}] (${times.clientTimeLabel})`,
      bodyText: `Dear ${session.name},\n\nYour Step 4 Management Meeting with Via Codos is scheduled.\n\nYour Scheduled Time (${times.clientTimezone}): ${times.clientTimeLabel}\nVia Codos Management (LK Time): ${times.lkTimeLabel}\n${detailsLines}\nNotes: ${notes || "None"}`,
      relatedEntity: `ManagementMeeting:${meeting.id}`,
    }),
  ]);

  await createPortalNotifications([
    {
      recipientRole: "ADMIN",
      recipientId: "ALL_ADMINS",
      category: "MEETING",
      title: `Step 4 Management Meeting Booked (${pipe.talent.profileCode})`,
      message: `${session.companyName} shared ${platformLabel}${cleanMeetingId ? ` (ID: ${cleanMeetingId})` : ""} for ${pipe.talent.profileCode} on ${times.lkTimeLabel} (Client: ${times.clientTimeLabel}).`,
      linkUrl: validatedExternalUrl,
    },
    {
      recipientRole: "CLIENT",
      recipientId: session.clientId,
      category: "MEETING",
      title: `Step 4 Management Meeting Scheduled (${pipe.talent.profileCode})`,
      message: `Your Step 4 call (${platformLabel}) with Via Codos Management is scheduled for ${times.clientTimeLabel}.`,
      linkUrl: validatedExternalUrl,
    },
  ]);

  return NextResponse.json({
    meeting: {
      ...meeting,
      meetingPlatform,
      externalMeetingUrl: validatedExternalUrl,
      externalMeetingId: cleanMeetingId,
      externalMeetingPassword: cleanPassword,
    },
  });
}

export async function PATCH(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { meetingId, notes } = await req.json();
  const meeting = await prisma.managementMeeting.findUnique({
    where: { id: String(meetingId) },
    include: { pipelineRequest: true },
  });
  if (!meeting || meeting.pipelineRequest.clientId !== session.clientId) {
    return NextResponse.json({ error: "Meeting not found." }, { status: 404 });
  }

  const updated = await prisma.managementMeeting.update({
    where: { id: meeting.id },
    data: { notes: String(notes || "") },
  });
  return NextResponse.json({ meeting: updated });
}


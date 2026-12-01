import crypto from "node:crypto";
import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import { formatInstantInTimezone, getExternalMeetingPlatformLabel, isValidIanaTimezone, localSlotToUtcIso } from "../../../next-lib/timezone";

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pipelineRequestId, scheduledSlot, timezone, notes, externalMeetingUrl } = await req.json();
  if (!pipelineRequestId || !scheduledSlot) {
    return NextResponse.json({ error: "Pipeline request and time slot are required." }, { status: 400 });
  }

  let validatedExternalUrl: string | null = null;
  if (externalMeetingUrl && String(externalMeetingUrl).trim()) {
    const rawExt = String(externalMeetingUrl).trim();
    try {
      const parsed = new URL(rawExt);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return NextResponse.json(
          { error: "Third-party meeting link must start with https:// or http://." },
          { status: 400 }
        );
      }
      validatedExternalUrl = rawExt;
    } catch {
      return NextResponse.json(
        { error: "Enter a valid third-party meeting link (Zoom, Google Meet, Microsoft Teams, etc.)." },
        { status: 400 }
      );
    }
  }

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
      { error: "Steps are sequential: complete Step 3 (Live / AI Interview) before booking a 3-Way Management Call." },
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
          "Step 4 (Meet via Codos Management) is already Done (Completed). You cannot schedule a new 3-way meeting.",
      },
      { status: 403 }
    );
  }

  const safeTz = isValidIanaTimezone(String(timezone || "")) ? String(timezone).trim() : "UTC";
  const slotIso = localSlotToUtcIso(String(scheduledSlot), safeTz);
  const meetingRoomCode = crypto.randomBytes(4).toString("hex");
  const meetingLinkValue = validatedExternalUrl || `/meeting/3way-${meetingRoomCode}`;
  const externalPlatform = getExternalMeetingPlatformLabel(validatedExternalUrl);

  const meeting = await prisma.managementMeeting.create({
    data: {
      pipelineRequestId: pipe.id,
      scheduledSlot: new Date(slotIso),
      timezone: safeTz,
      meetingLink: meetingLinkValue,
      attendeesJson: JSON.stringify([
        `${session.name} (Client - ${session.companyName})`,
        "Via Codos Delivery Management Lead",
        `Candidate ${pipe.talent.profileCode}`,
      ]),
      notes: notes ? String(notes) : "",
      status: "SCHEDULED",
    },
  });

  if (["APPROVED", "INTERVIEW"].includes(pipe.stage)) {
    await prisma.profileRequest.update({
      where: { id: pipe.id },
      data: { stage: "MEETING" },
    });
  }

  let engineerEmail: string | null = null;
  try {
    const accRows = await prisma.$queryRaw<Array<{ email: string }>>`
      SELECT "email" FROM "EngineerAccount" WHERE "talentId" = ${pipe.talentId} LIMIT 1
    `;
    engineerEmail = accRows[0]?.email ?? null;
  } catch {
    // Ignore if table not initialized
  }

  const adminEmail = await lookupAdminNotifyEmail();
  await dispatchEmail({
    toEmail: adminEmail,
    ccEmail: [session.email, engineerEmail].filter(Boolean).join(", "),
    subject: `3-Way Management Meeting Confirmed [${pipe.talent.profileCode}]${externalPlatform ? ` (${externalPlatform})` : ""}`,
    bodyText: `Three-way meeting via Via Codos Management booked for ${formatInstantInTimezone(slotIso, safeTz)} (${safeTz} · UTC: ${formatInstantInTimezone(slotIso, "UTC")}).\nPlatform: ${externalPlatform || "Via Codos Built-In 3-Way Room"}\nMeeting Link: ${meeting.meetingLink}\nNotes: ${notes || "None"}\n\nNote: Management must click Done Meeting after the session finishes so the client can proceed to Step 5.`,
    relatedEntity: `ManagementMeeting:${meeting.id}`,
  });

  const formattedSlot = `${formatInstantInTimezone(slotIso, safeTz)} (${safeTz})`;
  await createPortalNotifications([
    {
      recipientRole: "ADMIN",
      recipientId: "ALL_ADMINS",
      category: "MEETING",
      title: `3-Way Management Meeting Booked (${pipe.talent.profileCode})`,
      message: `${session.companyName} booked a 3-way call with ${pipe.talent.profileCode} for ${formattedSlot}.`,
      linkUrl: validatedExternalUrl ? null : meeting.meetingLink,
    },
    {
      recipientRole: "CLIENT",
      recipientId: session.clientId,
      category: "MEETING",
      title: `3-Way Call Scheduled (${pipe.talent.profileCode})`,
      message: `Your Step 4 call with Management and ${pipe.talent.profileCode} is scheduled for ${formattedSlot}.`,
      linkUrl: validatedExternalUrl ? null : meeting.meetingLink,
    },
    {
      recipientRole: "ENGINEER",
      recipientId: pipe.talentId,
      category: "MEETING",
      title: `3-Way Alignment Call Scheduled`,
      message: `Via Codos Management and ${session.companyName} scheduled a 3-way call for ${formattedSlot}.`,
      linkUrl:
        validatedExternalUrl || !meeting.meetingLink
          ? null
          : meeting.meetingLink.replace(/^\/meeting\//, "/engineer/meeting/"),
    },
  ]);

  return NextResponse.json({ meeting });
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


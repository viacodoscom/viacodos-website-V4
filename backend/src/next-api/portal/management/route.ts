import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import { recordAuditLog } from "../../../next-lib/audit";
import { validateOptionalHttpUrl } from "../../../next-lib/sanitize";
import {
  getLiveMeetingPlatformLabel,
  normalizeLiveMeetingPlatform,
} from "../../../next-lib/interview-policy";
import { listSharedRecordingsForClient } from "../../../next-lib/recordings-store";
import {
  formatMeetingScheduleSummary,
  isValidIanaTimezone,
  localSlotToUtcIso,
} from "../../../next-lib/timezone";
import {
  createManagementMessage,
  createManagementPortalRoom,
  listManagementPortalRooms,
  listManagerMessagesForClient,
  normalizeMeetingLink,
} from "../../../next-lib/management-store";

export async function GET() {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [pipelineMeetings, portalRooms, messages, sharedRecordings] = await Promise.all([
    prisma.managementMeeting.findMany({
      where: { pipelineRequest: { clientId: session.clientId } },
      include: {
        pipelineRequest: {
          include: { talent: { select: { profileCode: true, roleTitle: true } } },
        },
      },
      orderBy: { scheduledSlot: "desc" },
    }),
    listManagementPortalRooms(session.clientId),
    listManagerMessagesForClient(session.clientId),
    listSharedRecordingsForClient(session.clientId),
  ]);

  const meetings = [
    ...portalRooms.map((r) => ({
      id: r.id,
      source: "CLIENT_MANAGEMENT_SYNC",
      roomCode: r.roomCode,
      roomUrl: r.externalMeetingUrl || `/meeting/${r.roomCode}`,
      meetingPlatform: r.meetingPlatform || null,
      externalMeetingUrl: r.externalMeetingUrl || null,
      externalMeetingId: r.externalMeetingId || null,
      externalMeetingPassword: r.externalMeetingPassword || null,
      title: r.title,
      profileCode: r.profileCode,
      scheduledSlot: r.scheduledSlot,
      timezone: r.timezone,
      status: r.status,
    })),
    ...pipelineMeetings.map((m) => {
      const roomUrl = normalizeMeetingLink(m.meetingLink);
      return {
        id: m.id,
        source: "THREE_WAY_PIPELINE",
        roomCode: roomUrl.startsWith("http") ? `ext-${m.id.slice(-8)}` : roomUrl.replace(/^\/meeting\//, ""),
        roomUrl,
        meetingPlatform: null,
        externalMeetingUrl: roomUrl.startsWith("http") ? roomUrl : null,
        externalMeetingId: null,
        externalMeetingPassword: null,
        title: `3-Way Management Call — ${m.pipelineRequest.talent.profileCode}`,
        profileCode: m.pipelineRequest.talent.profileCode,
        scheduledSlot: m.scheduledSlot.toISOString(),
        timezone: m.timezone,
        status: m.status,
      };
    }),
  ];

  return NextResponse.json({ messages, meetings, sharedRecordings });
}

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "").toUpperCase();
    const senderName = `${session.name} (${session.companyName})`;

    if (action === "SEND_MESSAGE") {
      const messageBody = String(body.body || "").trim();
      const maxLen = messageBody.startsWith("VCE2EE1:") ? 16000 : 2000;
      if (!messageBody || messageBody.length > maxLen) {
        return NextResponse.json(
          { error: "Message text (1-2000 chars) is required." },
          { status: 400 }
        );
      }

      const msg = await createManagementMessage({
        channelType: "CLIENT_MANAGER",
        clientId: session.clientId,
        senderRole: "client",
        senderName,
        body: messageBody,
      });

      const emailPreview = messageBody.startsWith("VCE2EE1:")
        ? "[End-to-End Encrypted message — sign in to /admin?tab=MANAGEMENT to decrypt]"
        : `"${messageBody}"`;

      await dispatchEmail({
        toEmail: await lookupAdminNotifyEmail(),
        subject: `Client Portal Message — ${session.companyName}`,
        bodyText: `${senderName} sent a message to Via Codos Management:\n\n${emailPreview}\n\nReply from the Via Codos Management Portal (/admin?tab=MANAGEMENT).`,
        relatedEntity: `ManagementThread:${session.clientId}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "SYSTEM",
          title: `Client Message: ${session.companyName}`,
          message: `${senderName}: ${messageBody.startsWith("VCE2EE1:") ? "Encrypted message received in Management Hub." : messageBody.slice(0, 140)}`,
          linkUrl: "/admin",
        },
      ]);

      return NextResponse.json({ message: msg });
    }

    if (action === "CREATE_MEETING") {
      const title = String(body.title || "Via Codos Management Sync").trim();
      const rawTimezone = String(body.timezone || "UTC").trim();
      const timezone = isValidIanaTimezone(rawTimezone) ? rawTimezone : "UTC";
      const scheduledSlot = localSlotToUtcIso(
        String(body.scheduledSlot || new Date().toISOString()),
        timezone
      );
      if (!title || title.length > 160) {
        return NextResponse.json({ error: "Meeting title is required." }, { status: 400 });
      }

      const extCheck = validateOptionalHttpUrl(body.externalMeetingUrl, "Third-party meeting URL");
      if (!extCheck.valid) {
        return NextResponse.json({ error: extCheck.error }, { status: 400 });
      }
      const externalMeetingUrl = extCheck.normalized || null;
      if (!externalMeetingUrl) {
        return NextResponse.json(
          { error: "Third-party meeting link (Zoom, Teams, Google Classroom, or URL) is required." },
          { status: 400 }
        );
      }

      const meetingPlatform = body.meetingPlatform
        ? normalizeLiveMeetingPlatform(String(body.meetingPlatform))
        : "THIRD_PARTY";
      const platformLabel = getLiveMeetingPlatformLabel(meetingPlatform);
      const externalMeetingId = String(body.externalMeetingId || "").trim().slice(0, 120) || null;
      const externalMeetingPassword =
        String(body.externalMeetingPassword || "").trim().slice(0, 120) || null;
      const detailsBlock = [
        `Platform: ${platformLabel}`,
        `Meeting Link: ${externalMeetingUrl}`,
        externalMeetingId ? `Meeting ID: ${externalMeetingId}` : null,
        externalMeetingPassword ? `Password / Passcode: ${externalMeetingPassword}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      const room = await createManagementPortalRoom({
        title,
        targetRole: "CLIENT",
        clientId: session.clientId,
        scheduledSlot,
        timezone,
        meetingPlatform,
        externalMeetingUrl,
        externalMeetingId,
        externalMeetingPassword,
        createdBy: session.email,
      });

      const resolvedUrl = room.externalMeetingUrl || externalMeetingUrl;
      const times = formatMeetingScheduleSummary(scheduledSlot, timezone);

      await Promise.all([
        dispatchEmail({
          toEmail: await lookupAdminNotifyEmail(),
          subject: `Client Requested Management Meeting (${platformLabel}): ${title} (${times.lkTimeLabel})`,
          bodyText: `${senderName} scheduled a meeting with Via Codos Management.\n\nTopic: ${title}\n${detailsBlock}\nVia Codos (Sri Lanka / LK Time): ${times.lkTimeLabel}\nClient Time (${times.clientTimezone}): ${times.clientTimeLabel}\nUTC Time: ${times.utcTimeLabel}`,
          relatedEntity: `ManagementPortalRoom:${room.id}`,
        }),
        dispatchEmail({
          toEmail: session.email,
          subject: `Management Meeting Scheduled (${platformLabel}): ${title} (${times.clientTimeLabel})`,
          bodyText: `Dear ${session.name},\n\nYour meeting with Via Codos Management is scheduled.\n\nTopic: ${title}\n${detailsBlock}\nClient Time (${times.clientTimezone}): ${times.clientTimeLabel}\nVia Codos (LK Time): ${times.lkTimeLabel}`,
          relatedEntity: `ManagementPortalRoom:${room.id}`,
        }),
      ]);

      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "MEETING",
          title: `Client Meeting Booked (${platformLabel}): ${title}`,
          message: `${session.companyName} scheduled "${title}" (${externalMeetingId ? `ID: ${externalMeetingId}` : platformLabel}) — ${times.lkTimeLabel} (Client: ${times.clientTimeLabel}).`,
          linkUrl: resolvedUrl,
        },
        {
          recipientRole: "CLIENT",
          recipientId: session.clientId,
          category: "MEETING",
          title: `Management Sync Scheduled (${platformLabel}): ${title}`,
          message: `Confirmed for ${times.clientTimeLabel}. Link: ${resolvedUrl}`,
          linkUrl: resolvedUrl,
        },
      ]);

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "CLIENT",
        action: "CREATE_MEETING_ROOM",
        entityType: "ManagementPortalRoom",
        entityId: room.id,
        entityLabel: room.roomCode,
        summary: `${session.companyName} created ${platformLabel} meeting "${title}" (${timezone}) with Via Codos Management.`,
      });

      return NextResponse.json({ room, roomUrl: resolvedUrl });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Client management API error:", err);
    return NextResponse.json({ error: "Failed to process management request." }, { status: 500 });
  }
}


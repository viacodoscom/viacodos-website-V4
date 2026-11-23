import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import { recordAuditLog } from "../../../next-lib/audit";
import { validateOptionalHttpUrl } from "../../../next-lib/sanitize";
import {
  formatInstantInTimezone,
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

  const [pipelineMeetings, portalRooms, messages] = await Promise.all([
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
  ]);

  const meetings = [
    ...portalRooms.map((r) => ({
      id: r.id,
      source: "CLIENT_MANAGEMENT_SYNC",
      roomCode: r.roomCode,
      roomUrl: r.externalMeetingUrl || `/meeting/${r.roomCode}`,
      externalMeetingUrl: r.externalMeetingUrl || null,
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
        externalMeetingUrl: roomUrl.startsWith("http") ? roomUrl : null,
        title: `3-Way Management Call — ${m.pipelineRequest.talent.profileCode}`,
        profileCode: m.pipelineRequest.talent.profileCode,
        scheduledSlot: m.scheduledSlot.toISOString(),
        timezone: m.timezone,
        status: m.status,
      };
    }),
  ];

  return NextResponse.json({ messages, meetings });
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

      const room = await createManagementPortalRoom({
        title,
        targetRole: "CLIENT",
        clientId: session.clientId,
        scheduledSlot,
        timezone,
        externalMeetingUrl,
        createdBy: session.email,
      });

      const resolvedUrl = room.externalMeetingUrl || `/meeting/${room.roomCode}`;
      const localFormatted = formatInstantInTimezone(scheduledSlot, timezone);
      const utcFormatted = formatInstantInTimezone(scheduledSlot, "UTC");

      await dispatchEmail({
        toEmail: await lookupAdminNotifyEmail(),
        subject: `Client Requested Management Meeting: ${title}`,
        bodyText: `${senderName} scheduled a meeting${externalMeetingUrl ? " on an external third-party platform" : ""}.\n\nTopic: ${title}\nJoin Link: ${resolvedUrl}\nScheduled Time (${timezone}): ${localFormatted}\nUTC Time: ${utcFormatted}`,
        relatedEntity: `ManagementPortalRoom:${room.id}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "MEETING",
          title: `Client Meeting Booked: ${title}`,
          message: `${session.companyName} scheduled "${title}" for ${localFormatted} (${timezone}).`,
          linkUrl: externalMeetingUrl ? null : `/meeting/${room.roomCode}`,
        },
        {
          recipientRole: "CLIENT",
          recipientId: session.clientId,
          category: "MEETING",
          title: `Management Sync Scheduled: ${title}`,
          message: `Confirmed for ${localFormatted} (${timezone}).`,
          linkUrl: externalMeetingUrl ? null : `/meeting/${room.roomCode}`,
        },
      ]);

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "CLIENT",
        action: "CREATE_MEETING_ROOM",
        entityType: "ManagementPortalRoom",
        entityId: room.id,
        entityLabel: room.roomCode,
        summary: `${session.companyName} created ${externalMeetingUrl ? "third-party" : "online"} meeting "${title}" (${timezone}) with Via Codos Management.`,
      });

      return NextResponse.json({ room, roomUrl: resolvedUrl });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Client management API error:", err);
    return NextResponse.json({ error: "Failed to process management request." }, { status: 500 });
  }
}


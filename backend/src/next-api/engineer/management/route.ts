import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getEngineerSession } from "../../../next-lib/auth";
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
  findEngineerAccountById,
  isEngineerAccountUnlocked,
} from "../../../next-lib/engineer-store";
import {
  createManagementMessage,
  createManagementPortalRoom,
  listManagementPortalRoomsForEngineer,
  listManagerMessagesForEngineer,
  normalizeMeetingLink,
} from "../../../next-lib/management-store";

export async function GET() {
  const session = await getEngineerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const account = await findEngineerAccountById(session.engineerId);
  if (!(await isEngineerAccountUnlocked(account))) {
    return NextResponse.json(
      { error: "Portal locked until Admin acceptance and Employment Contract signature." },
      { status: 403 }
    );
  }

  const [portalRooms, pipelineMeetings, messages] = await Promise.all([
    listManagementPortalRoomsForEngineer(session.talentId),
    prisma.managementMeeting.findMany({
      where: { pipelineRequest: { talentId: session.talentId } },
      include: {
        pipelineRequest: {
          include: {
            client: { select: { id: true, companyName: true } },
            talent: { select: { profileCode: true } },
          },
        },
      },
      orderBy: { scheduledSlot: "desc" },
    }),
    listManagerMessagesForEngineer(session.talentId),
  ]);

  const meetings = [
    ...portalRooms.map((r) => ({
      id: r.id,
      source: "ENGINEER_MANAGEMENT_SYNC",
      roomCode: r.roomCode,
      roomUrl: r.externalMeetingUrl || `/engineer/meeting/${r.roomCode}`,
      externalMeetingUrl: r.externalMeetingUrl || null,
      title: r.title,
      profileCode: r.profileCode,
      scheduledSlot: r.scheduledSlot,
      timezone: r.timezone,
      status: r.status,
    })),
    ...pipelineMeetings.map((m) => {
      const normalized = normalizeMeetingLink(m.meetingLink);
      const isExternal = normalized.startsWith("http");
      const roomUrl = isExternal
        ? normalized
        : normalized.replace(/^\/meeting\//, "/engineer/meeting/");
      return {
        id: m.id,
        source: "THREE_WAY_PIPELINE",
        roomCode: isExternal ? `ext-${m.id.slice(-8)}` : normalized.replace(/^\/meeting\//, ""),
        roomUrl,
        externalMeetingUrl: isExternal ? roomUrl : null,
        title: `3-Way Management Call — ${m.pipelineRequest.client.companyName}`,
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
  const session = await getEngineerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const account = await findEngineerAccountById(session.engineerId);
  if (!(await isEngineerAccountUnlocked(account))) {
    return NextResponse.json(
      { error: "Portal locked until Admin acceptance and Employment Contract signature." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const action = String(body.action || "").toUpperCase();
    const senderName = `${session.name} (${session.profileCode})`;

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
        channelType: "ENGINEER_MANAGER",
        clientId: "",
        talentId: session.talentId,
        senderRole: "engineer",
        senderName,
        body: messageBody,
      });

      const emailPreview = messageBody.startsWith("VCE2EE1:")
        ? "[End-to-End Encrypted message — sign in to /admin?tab=MANAGEMENT to decrypt]"
        : `"${messageBody}"`;

      await dispatchEmail({
        toEmail: await lookupAdminNotifyEmail(),
        subject: `Employer Portal Message — ${session.profileCode}`,
        bodyText: `${senderName} sent a message to Via Codos Management:\n\n${emailPreview}\n\nReply from the Via Codos Management Portal (/admin?tab=MANAGEMENT).`,
        relatedEntity: `EngineerManagementThread:${session.talentId}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "SYSTEM",
          title: `Engineer Message: ${session.profileCode}`,
          message: `${senderName}: ${messageBody.startsWith("VCE2EE1:") ? "Encrypted message received in Management Hub." : messageBody.slice(0, 140)}`,
          linkUrl: "/admin",
        },
      ]);

      return NextResponse.json({ message: msg });
    }

    if (action === "CREATE_MEETING") {
      const title = String(body.title || `Management Sync — ${session.profileCode}`).trim();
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
        targetRole: "ENGINEER",
        clientId: "",
        talentId: session.talentId,
        profileCode: session.profileCode,
        scheduledSlot,
        timezone,
        externalMeetingUrl,
        createdBy: session.email,
      });

      const resolvedUrl = room.externalMeetingUrl || `/engineer/meeting/${room.roomCode}`;
      const localFormatted = formatInstantInTimezone(scheduledSlot, timezone);
      const utcFormatted = formatInstantInTimezone(scheduledSlot, "UTC");

      await dispatchEmail({
        toEmail: await lookupAdminNotifyEmail(),
        subject: `Employer Opened Management Meeting Room: ${title}`,
        bodyText: `${senderName} scheduled a meeting${externalMeetingUrl ? " on an external third-party platform" : ""} with Via Codos Management.\n\nTopic: ${title}\nJoin Link: ${resolvedUrl}\nScheduled Time (${timezone}): ${localFormatted}\nUTC Time: ${utcFormatted}`,
        relatedEntity: `ManagementPortalRoom:${room.id}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "MEETING",
          title: `Engineer Meeting Booked: ${title}`,
          message: `${senderName} scheduled "${title}" for ${localFormatted} (${timezone}).`,
          linkUrl: externalMeetingUrl ? null : `/admin/meeting/${room.roomCode}`,
        },
        {
          recipientRole: "ENGINEER",
          recipientId: session.talentId,
          category: "MEETING",
          title: `Management Sync Scheduled: ${title}`,
          message: `Confirmed for ${localFormatted} (${timezone}).`,
          linkUrl: externalMeetingUrl ? null : `/engineer/meeting/${room.roomCode}`,
        },
      ]);

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "ENGINEER",
        action: "CREATE_MEETING_ROOM",
        entityType: "ManagementPortalRoom",
        entityId: room.id,
        entityLabel: room.roomCode,
        summary: `Employer ${session.profileCode} created ${externalMeetingUrl ? "third-party" : "online"} meeting "${title}" (${timezone}) with Via Codos Management.`,
      });

      return NextResponse.json({ room, roomUrl: resolvedUrl });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Engineer management API error:", err);
    return NextResponse.json({ error: "Failed to process management request." }, { status: 500 });
  }
}


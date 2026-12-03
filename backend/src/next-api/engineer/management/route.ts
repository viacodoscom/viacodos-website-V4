import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getEngineerSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import { recordAuditLog } from "../../../next-lib/audit";
import { validateOptionalHttpUrl } from "../../../next-lib/sanitize";
import {
  getLiveMeetingPlatformLabel,
  normalizeLiveMeetingPlatform,
} from "../../../next-lib/interview-policy";
import {
  formatMeetingScheduleSummary,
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

  const [portalRooms, messages] = await Promise.all([
    listManagementPortalRoomsForEngineer(session.talentId),
    listManagerMessagesForEngineer(session.talentId),
  ]);

  const meetings = portalRooms.map((r) => ({
    id: r.id,
    source: "ENGINEER_MANAGEMENT_SYNC",
    roomCode: r.roomCode,
    roomUrl: r.externalMeetingUrl || `/engineer/meeting/${r.roomCode}`,
    meetingPlatform: r.meetingPlatform || null,
    externalMeetingUrl: r.externalMeetingUrl || null,
    externalMeetingId: r.externalMeetingId || null,
    externalMeetingPassword: r.externalMeetingPassword || null,
    title: r.title,
    profileCode: r.profileCode,
    scheduledSlot: r.scheduledSlot,
    timezone: r.timezone,
    status: r.status,
  }));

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
        targetRole: "ENGINEER",
        clientId: "",
        talentId: session.talentId,
        profileCode: session.profileCode,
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
          subject: `Employer Meeting Room Scheduled (${platformLabel}): ${title} (${times.lkTimeLabel})`,
          bodyText: `${senderName} scheduled a meeting with Via Codos Management.\n\nTopic: ${title}\n${detailsBlock}\nSri Lanka (LK) Time: ${times.lkTimeLabel}\nEmployer Time (${times.clientTimezone}): ${times.clientTimeLabel}\nUTC Time: ${times.utcTimeLabel}`,
          relatedEntity: `ManagementPortalRoom:${room.id}`,
        }),
        dispatchEmail({
          toEmail: session.email,
          subject: `Meeting with Via Codos Scheduled (${platformLabel}): ${title} (${times.lkTimeLabel})`,
          bodyText: `Hello ${session.name},\n\nYour meeting with Via Codos Management is scheduled.\n\nTopic: ${title}\n${detailsBlock}\nSri Lanka (LK) Time: ${times.lkTimeLabel}\nSelected Timezone (${times.clientTimezone}): ${times.clientTimeLabel}`,
          relatedEntity: `ManagementPortalRoom:${room.id}`,
        }),
      ]);

      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "MEETING",
          title: `Employer Meeting Booked (${platformLabel}): ${title}`,
          message: `${senderName} scheduled "${title}" (${externalMeetingId ? `ID: ${externalMeetingId}` : platformLabel}) for ${times.lkTimeLabel}.`,
          linkUrl: resolvedUrl,
        },
        {
          recipientRole: "ENGINEER",
          recipientId: session.talentId,
          category: "MEETING",
          title: `Management Sync Scheduled (${platformLabel}): ${title}`,
          message: `Confirmed for ${times.lkTimeLabel} (${times.clientTimeLabel}). Link: ${resolvedUrl}`,
          linkUrl: resolvedUrl,
        },
      ]);

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "ENGINEER",
        action: "CREATE_MEETING_ROOM",
        entityType: "ManagementPortalRoom",
        entityId: room.id,
        entityLabel: room.roomCode,
        summary: `Employer ${session.profileCode} created ${platformLabel} meeting "${title}" (${timezone}) with Via Codos Management.`,
      });

      return NextResponse.json({ room, roomUrl: resolvedUrl });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Engineer management API error:", err);
    return NextResponse.json({ error: "Failed to process management request." }, { status: 500 });
  }
}


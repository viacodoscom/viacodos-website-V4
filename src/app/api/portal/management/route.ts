import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientSession } from "@/lib/auth";
import { dispatchEmail } from "@/lib/email";
import { recordAuditLog } from "@/lib/audit";
import {
  createManagementMessage,
  createManagementPortalRoom,
  listManagementPortalRooms,
  listManagerMessagesForClient,
  normalizeMeetingLink,
} from "@/lib/management-store";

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
      roomUrl: `/meeting/${r.roomCode}`,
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
        roomCode: roomUrl.replace(/^\/meeting\//, ""),
        roomUrl,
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
        toEmail: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
        subject: `Client Portal Message — ${session.companyName}`,
        bodyText: `${senderName} sent a message to Via Codos Management:\n\n${emailPreview}\n\nReply from the Via Codos Management Portal (/admin?tab=MANAGEMENT).`,
        relatedEntity: `ManagementThread:${session.clientId}`,
      });

      return NextResponse.json({ message: msg });
    }

    if (action === "CREATE_MEETING") {
      const title = String(body.title || "Via Codos Management Sync").trim();
      const scheduledSlot = String(body.scheduledSlot || new Date().toISOString());
      const timezone = String(body.timezone || "UTC");
      if (!title || title.length > 160) {
        return NextResponse.json({ error: "Meeting title is required." }, { status: 400 });
      }

      const room = await createManagementPortalRoom({
        title,
        targetRole: "CLIENT",
        clientId: session.clientId,
        scheduledSlot,
        timezone,
        createdBy: session.email,
      });

      await dispatchEmail({
        toEmail: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
        subject: `Client Requested Management Meeting: ${title}`,
        bodyText: `${senderName} opened an online meeting room.\n\nTopic: ${title}\nJoin Link: /meeting/${room.roomCode}\nScheduled Slot: ${scheduledSlot} (${timezone})`,
        relatedEntity: `ManagementPortalRoom:${room.id}`,
      });

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "CLIENT",
        action: "CREATE_MEETING_ROOM",
        entityType: "ManagementPortalRoom",
        entityId: room.id,
        entityLabel: room.roomCode,
        summary: `${session.companyName} created online meeting room "${title}" with Via Codos Management.`,
      });

      return NextResponse.json({ room, roomUrl: `/meeting/${room.roomCode}` });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Client management API error:", err);
    return NextResponse.json({ error: "Failed to process management request." }, { status: 500 });
  }
}


import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { dispatchEmail } from "@/lib/email";
import { recordAuditLog } from "@/lib/audit";
import { listAllEngineerAccounts } from "@/lib/engineer-store";
import {
  createManagementMessage,
  createManagementPortalRoom,
  listAllEngineerManagerMessages,
  listAllManagerMessages,
  listManagementPortalRooms,
} from "@/lib/management-store";

function normalizeMeetingLink(raw: string | null): string {
  if (!raw) return "/admin?tab=MANAGEMENT";
  const match = raw.match(/(3way-[a-z0-9-]+|mgmt-[a-z0-9-]+)$/i);
  if (match) return `/meeting/${match[1]}`;
  return raw;
}

async function requireActiveAdmin() {
  const session = await getAdminSession();
  if (!session) return null;
  const record = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });
  if (!record || !record.isActive) return null;
  return { ...session, email: record.email, name: record.name, role: record.role };
}

export async function GET() {
  const admin = await requireActiveAdmin();
  if (!admin) {
    return NextResponse.json(
      { error: "Management Portal is restricted to authenticated Admin personnel." },
      { status: 401 }
    );
  }

  const [clients, engineerAccounts, talents, pipelineMeetings, portalRooms, clientMessages, engineerMessages] =
    await Promise.all([
      prisma.clientUser.findMany({
        select: { id: true, name: true, email: true, companyName: true, verificationStatus: true },
        orderBy: { createdAt: "desc" },
      }),
      listAllEngineerAccounts(),
      prisma.talentProfile.findMany({
        select: { id: true, profileCode: true, roleTitle: true, domainName: true },
      }),
      prisma.managementMeeting.findMany({
        include: {
          pipelineRequest: {
            include: {
              client: { select: { id: true, name: true, companyName: true, email: true } },
              talent: { select: { id: true, profileCode: true, roleTitle: true } },
            },
          },
        },
        orderBy: { scheduledSlot: "desc" },
        take: 50,
      }),
      listManagementPortalRooms(),
      listAllManagerMessages(),
      listAllEngineerManagerMessages(),
    ]);

  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const talentMap = new Map(talents.map((t) => [t.id, t]));

  const engineers = engineerAccounts.map((acc) => {
    const tal = talentMap.get(acc.talentId);
    return {
      id: acc.id,
      talentId: acc.talentId,
      profileCode: acc.profileCode,
      name: acc.name,
      email: acc.email,
      roleTitle: tal?.roleTitle || "Senior Engineer",
      domainName: tal?.domainName || "Engineering",
    };
  });
  const engineerByTalentId = new Map(engineers.map((e) => [e.talentId, e]));

  const unifiedMeetings = [
    ...portalRooms.map((r) => {
      const c = r.clientId ? clientMap.get(r.clientId) : undefined;
      const e = r.talentId ? engineerByTalentId.get(r.talentId) : undefined;
      const isEng = r.targetRole === "ENGINEER" || Boolean(r.talentId && !r.clientId);
      return {
        id: r.id,
        source: isEng ? "ENGINEER_MANAGEMENT_SYNC" : "CLIENT_MANAGEMENT_SYNC",
        targetRole: isEng ? "ENGINEER" : "CLIENT",
        roomCode: r.roomCode,
        roomUrl: `/meeting/${r.roomCode}`,
        title: r.title,
        clientId: r.clientId || null,
        talentId: r.talentId || null,
        counterpartyLabel: isEng
          ? `${e?.profileCode || r.profileCode || "Employer"} (${e?.name || "Engineer"})`
          : c?.companyName || "Client",
        profileCode: r.profileCode,
        scheduledSlot: r.scheduledSlot,
        timezone: r.timezone,
        status: r.status,
      };
    }),
    ...pipelineMeetings.map((m) => {
      const roomUrl = normalizeMeetingLink(m.meetingLink);
      const roomCode = roomUrl.replace(/^\/meeting\//, "");
      return {
        id: m.id,
        source: "THREE_WAY_PIPELINE",
        targetRole: "THREE_WAY",
        roomCode,
        roomUrl,
        title: `3-Way Management Call — ${m.pipelineRequest.talent.profileCode}`,
        clientId: m.pipelineRequest.clientId,
        talentId: m.pipelineRequest.talentId,
        counterpartyLabel: `${m.pipelineRequest.client.companyName} + ${m.pipelineRequest.talent.profileCode}`,
        profileCode: m.pipelineRequest.talent.profileCode,
        scheduledSlot: m.scheduledSlot.toISOString(),
        timezone: m.timezone,
        status: m.status,
      };
    }),
  ];

  return NextResponse.json({
    viewer: {
      role: "manager" as const,
      sessionKey: `mgr:${admin.userId}`,
      name: `${admin.name} (Via Codos Manager)`,
      email: admin.email,
    },
    clients,
    engineers,
    clientMessages,
    engineerMessages,
    meetings: unifiedMeetings,
  });
}

export async function POST(req: NextRequest) {
  const admin = await requireActiveAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "").toUpperCase();
    const targetType = String(body.targetType || "CLIENT").toUpperCase() === "ENGINEER" ? "ENGINEER" : "CLIENT";
    const managerName = `${admin.name} (Via Codos Manager)`;

    if (action === "SEND_MESSAGE") {
      const messageBody = String(body.body || "").trim();
      if (!messageBody || messageBody.length > 2000) {
        return NextResponse.json(
          { error: "Message text (1-2000 chars) is required." },
          { status: 400 }
        );
      }

      if (targetType === "ENGINEER") {
        const talentId = String(body.talentId || "").trim();
        if (!talentId) {
          return NextResponse.json({ error: "Target employer/engineer is required." }, { status: 400 });
        }
        const accounts = await listAllEngineerAccounts();
        const eng = accounts.find((a) => a.talentId === talentId);
        if (!eng) {
          return NextResponse.json({ error: "Employer/engineer account not found." }, { status: 404 });
        }

        const msg = await createManagementMessage({
          channelType: "ENGINEER_MANAGER",
          clientId: "",
          talentId: eng.talentId,
          senderRole: "manager",
          senderName: managerName,
          body: messageBody,
        });

        await dispatchEmail({
          toEmail: eng.email,
          subject: `New Message from Via Codos Management — ${eng.profileCode}`,
          bodyText: `${managerName} sent you a message:\n\n"${messageBody}"\n\nReply directly inside the Via Codos Management tab in your Employer Portal (/engineer).`,
          relatedEntity: `EngineerManagementThread:${eng.talentId}`,
        });

        return NextResponse.json({ message: msg });
      }

      const clientId = String(body.clientId || "").trim();
      if (!clientId) {
        return NextResponse.json({ error: "Target client is required." }, { status: 400 });
      }
      const client = await prisma.clientUser.findUnique({ where: { id: clientId } });
      if (!client) {
        return NextResponse.json({ error: "Client organization not found." }, { status: 404 });
      }

      const msg = await createManagementMessage({
        channelType: "CLIENT_MANAGER",
        clientId: client.id,
        senderRole: "manager",
        senderName: managerName,
        body: messageBody,
      });

      await dispatchEmail({
        toEmail: client.email,
        subject: `New Message from Via Codos Management — ${client.companyName}`,
        bodyText: `${managerName} sent a message in your Client Portal Management Hub:\n\n"${messageBody}"\n\nReply directly inside your Client Portal (/portal).`,
        relatedEntity: `ManagementThread:${client.id}`,
      });

      return NextResponse.json({ message: msg });
    }

    if (action === "CREATE_MEETING") {
      const title = String(body.title || "Via Codos Management Sync").trim();
      const scheduledSlot = String(body.scheduledSlot || new Date().toISOString());
      const timezone = String(body.timezone || "UTC");
      if (!title || title.length > 160) {
        return NextResponse.json({ error: "Valid meeting title is required." }, { status: 400 });
      }

      if (targetType === "ENGINEER") {
        const talentId = String(body.talentId || "").trim();
        const accounts = await listAllEngineerAccounts();
        const eng = accounts.find((a) => a.talentId === talentId);
        if (!eng) {
          return NextResponse.json({ error: "Employer/engineer account not found." }, { status: 404 });
        }

        const room = await createManagementPortalRoom({
          title,
          targetRole: "ENGINEER",
          clientId: "",
          talentId: eng.talentId,
          profileCode: eng.profileCode,
          scheduledSlot,
          timezone,
          createdBy: admin.email,
        });

        await dispatchEmail({
          toEmail: eng.email,
          subject: `Online Management Meeting Room Ready: ${title}`,
          bodyText: `${managerName} opened an online meeting room for you in the Employer Portal.\n\nTopic: ${title}\nJoin Link: /meeting/${room.roomCode}\nScheduled Slot: ${scheduledSlot} (${timezone})`,
          relatedEntity: `ManagementPortalRoom:${room.id}`,
        });

        await recordAuditLog({
          actorEmail: admin.email,
          actorRole: "MANAGER",
          action: "CREATE_MEETING_ROOM",
          entityType: "ManagementPortalRoom",
          entityId: room.id,
          entityLabel: room.roomCode,
          summary: `Created Employer Management Online Meeting Room "${title}" for ${eng.profileCode}.`,
        });

        return NextResponse.json({ room, roomUrl: `/meeting/${room.roomCode}` });
      }

      const clientId = String(body.clientId || "").trim();
      const client = await prisma.clientUser.findUnique({ where: { id: clientId } });
      if (!client) {
        return NextResponse.json({ error: "Client organization not found." }, { status: 404 });
      }

      const room = await createManagementPortalRoom({
        title,
        targetRole: "CLIENT",
        clientId: client.id,
        scheduledSlot,
        timezone,
        createdBy: admin.email,
      });

      await dispatchEmail({
        toEmail: client.email,
        subject: `Online Management Meeting Room Ready: ${title}`,
        bodyText: `${managerName} opened an online meeting room in your Client Portal.\n\nTopic: ${title}\nJoin Link: /meeting/${room.roomCode}\nScheduled Slot: ${scheduledSlot} (${timezone})`,
        relatedEntity: `ManagementPortalRoom:${room.id}`,
      });

      await recordAuditLog({
        actorEmail: admin.email,
        actorRole: "MANAGER",
        action: "CREATE_MEETING_ROOM",
        entityType: "ManagementPortalRoom",
        entityId: room.id,
        entityLabel: room.roomCode,
        summary: `Created Client Management Online Meeting Room "${title}" for ${client.companyName}.`,
      });

      return NextResponse.json({ room, roomUrl: `/meeting/${room.roomCode}` });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Management portal API error:", err);
    return NextResponse.json({ error: "Management portal request failed." }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "../../shims/next-server";
import { prisma } from "../../next-lib/prisma";
import { getAdminSession } from "../../next-lib/auth";
import { dispatchEmail } from "../../next-lib/email";
import {
  createPortalNotifications,
  lookupAdminNotifyEmail,
  lookupEngineerNotificationContact,
} from "../../next-lib/notifications";
import { recordAuditLog } from "../../next-lib/audit";
import { listAllEngineerAccounts } from "../../next-lib/engineer-store";
import {
  ensureMonthlyBillingPlanForPipeline,
  updateBillingPlanByAdmin,
} from "../../next-lib/payment-store";
import { validateOptionalHttpUrl } from "../../next-lib/sanitize";
import {
  formatInstantInTimezone,
  isValidIanaTimezone,
  localSlotToUtcIso,
} from "../../next-lib/timezone";
import {
  createManagementMessage,
  createManagementPortalRoom,
  listAllEngineerManagerMessages,
  listAllManagerMessages,
  listManagementPortalRooms,
  parseAllowedClientIds,
} from "../../next-lib/management-store";

function normalizeMeetingLink(raw: string | null): string {
  if (!raw) return "/admin?tab=MANAGEMENT";
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const match = trimmed.match(/(3way-[a-z0-9-]+|mgmt-[a-z0-9-]+)$/i);
  if (match) return `/meeting/${match[1]}`;
  return trimmed;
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
        orderBy: { createdAt: "desc" },
        take: 100,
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
    ...portalRooms
      .filter((r) => !String(r.createdBy || "").toLowerCase().startsWith("client:"))
      .map((r) => {
        const allowedIds = parseAllowedClientIds(r);
        const allowedClientNames = allowedIds
          .map((id) => clientMap.get(id)?.companyName)
          .filter((x): x is string => Boolean(x));
        const e = r.talentId ? engineerByTalentId.get(r.talentId) : undefined;
        const isEng = r.targetRole === "ENGINEER" || Boolean(r.talentId && allowedIds.length === 0);
        const counterpartyParts: string[] = [];
        if (allowedClientNames.length > 0) counterpartyParts.push(allowedClientNames.join(", "));
        if (isEng || e) {
          counterpartyParts.push(`${e?.profileCode || r.profileCode || "Employer"} (${e?.name || "Engineer"})`);
        }
        const roomUrl = r.externalMeetingUrl || `/admin/meeting/${r.roomCode}`;
        return {
          id: r.id,
          source: isEng ? "ENGINEER_MANAGEMENT_SYNC" : "CLIENT_MANAGEMENT_SYNC",
          targetRole: isEng ? "ENGINEER" : "CLIENT",
          roomCode: r.roomCode,
          roomUrl,
          externalMeetingUrl: r.externalMeetingUrl || null,
          title: r.title,
          clientId: allowedIds[0] || null,
          allowedClientIds: allowedIds,
          talentId: r.talentId || null,
          counterpartyLabel: counterpartyParts.join(" + ") || "Client",
          profileCode: r.profileCode,
          scheduledSlot: r.scheduledSlot,
          timezone: r.timezone,
          status: r.status,
          createdBy: r.createdBy,
          createdAt: r.createdAt,
        };
      }),
    ...pipelineMeetings.map((m) => {
      const normalized = normalizeMeetingLink(m.meetingLink);
      const isExternal = normalized.startsWith("http");
      const roomCode = isExternal
        ? `ext-${m.id.slice(-8)}`
        : normalized.replace(/^\/meeting\//, "");
      const roomUrl = isExternal ? normalized : `/admin/meeting/${roomCode}`;
      return {
        id: m.id,
        source: "THREE_WAY_PIPELINE",
        targetRole: "THREE_WAY",
        pipelineRequestId: m.pipelineRequestId,
        roomCode,
        roomUrl,
        externalMeetingUrl: isExternal ? normalized : null,
        title: `3-Way Management Call — ${m.pipelineRequest.talent.profileCode}`,
        clientId: m.pipelineRequest.clientId,
        talentId: m.pipelineRequest.talentId,
        counterpartyLabel: `${m.pipelineRequest.client.companyName} + ${m.pipelineRequest.talent.profileCode}`,
        profileCode: m.pipelineRequest.talent.profileCode,
        scheduledSlot: m.scheduledSlot.toISOString(),
        timezone: m.timezone,
        status: m.status,
        createdAt: m.createdAt.toISOString(),
      };
    }),
  ].sort(
    (a, b) =>
      (Date.parse(b.createdAt || b.scheduledSlot) || 0) -
      (Date.parse(a.createdAt || a.scheduledSlot) || 0)
  );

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

    if (action === "COMPLETE_THREE_WAY_MEETING") {
      const meetingId = body.meetingId ? String(body.meetingId).trim() : "";
      let pipelineRequestId = body.pipelineRequestId ? String(body.pipelineRequestId).trim() : "";
      if (!pipelineRequestId && meetingId) {
        const mtg = await prisma.managementMeeting.findUnique({
          where: { id: meetingId },
          select: { pipelineRequestId: true },
        });
        pipelineRequestId = mtg?.pipelineRequestId || "";
      }
      if (!pipelineRequestId) {
        return NextResponse.json({ error: "Meeting or pipelineRequestId is required." }, { status: 400 });
      }
      const pipe = await prisma.profileRequest.findUnique({
        where: { id: pipelineRequestId },
        include: { client: true, talent: true },
      });
      if (!pipe) {
        return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
      }

      await prisma.managementMeeting.updateMany({
        where: { pipelineRequestId: pipe.id, status: { not: "COMPLETED" } },
        data: { status: "COMPLETED" },
      });

      if (["REQUESTED", "APPROVED", "INTERVIEW", "MEETING"].includes(pipe.stage)) {
        await prisma.profileRequest.update({
          where: { id: pipe.id },
          data: { stage: "CONTRACT" },
        });
      }

      const createdPlan = await ensureMonthlyBillingPlanForPipeline({
        id: pipe.id,
        clientId: pipe.clientId,
        talentId: pipe.talentId,
        stage: "CONTRACT",
        talent: pipe.talent,
      });
      if (Number(body.fullPriceUsd || 0) > 0 && createdPlan) {
        await updateBillingPlanByAdmin({
          planId: createdPlan.id,
          planType: body.planType ? String(body.planType) : "MONTHLY",
          totalDurationCycles:
            body.totalDurationCycles !== undefined ? Number(body.totalDurationCycles) : undefined,
          fullMonthlyRateUsd: Number(body.fullPriceUsd),
          nextDueDate: body.nextDueDate ? String(body.nextDueDate) : undefined,
        });
      }

      await dispatchEmail({
        toEmail: pipe.client.email,
        ccEmail: await lookupAdminNotifyEmail(),
        subject: `Step 4 Done Meeting Confirmed — Proceed to Contracts [${pipe.talent.profileCode}]`,
        bodyText: `Dear ${pipe.client.name},\n\nVia Codos Management has marked your Step 4 session as Done Meeting for ${pipe.talent.profileCode} (${pipe.talent.roleTitle}).\n\nStep 5 (Legal Contracts & E-Sign) is now unlocked in your Client Portal (/portal).\n\nRegards,\nVia Codos Management`,
        relatedEntity: `ProfileRequest:${pipe.id}`,
      });

      const engStep4 = await lookupEngineerNotificationContact(pipe.talentId);
      if (engStep4?.email) {
        try {
          await dispatchEmail({
            toEmail: engStep4.email,
            subject: `3-Way Alignment Meeting Completed — ${pipe.client.companyName} (${pipe.talent.profileCode})`,
            bodyText: `Hello ${engStep4.name},\n\nVia Codos Management has marked your 3-way session with ${pipe.client.companyName} as completed. Management will release your Employment Agreement in your Engineer Portal (/engineer).\n\nRegards,\nVia Codos Management`,
            relatedEntity: `ProfileRequest:${pipe.id}`,
          });
        } catch (emailErr) {
          console.error("Management done meeting engineer email warning:", emailErr);
        }
      }

      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: pipe.clientId,
          category: "MEETING",
          title: `Step 4 Done — Contracts Unlocked (${pipe.talent.profileCode})`,
          message: `Management confirmed your 3-way meeting for ${pipe.talent.profileCode}. Proceed to Step 5 Legal Contracts in your Client Portal.`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ENGINEER",
          recipientId: pipe.talentId,
          category: "MEETING",
          title: `3-Way Meeting Completed (${pipe.client.companyName})`,
          message: `Management marked your 3-way alignment meeting complete. Watch /engineer for Employment Agreement release.`,
          linkUrl: "/engineer",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "MEETING",
          title: `Step 4 Done Meeting (${pipe.talent.profileCode})`,
          message: `${admin.name} completed Step 4 for ${pipe.client.companyName} -> ${pipe.talent.profileCode}.`,
          linkUrl: "/admin",
        },
      ]);

      await recordAuditLog({
        actorEmail: admin.email,
        actorRole: "MANAGER",
        action: "COMPLETE_THREE_WAY_MEETING",
        entityType: "ProfileRequest",
        entityId: pipe.id,
        entityLabel: `${pipe.client.companyName} -> ${pipe.talent.profileCode}`,
        summary: `Management clicked Done Meeting for ${pipe.talent.profileCode} — Client can now proceed to Step 5.`,
      });

      return NextResponse.json({ ok: true, status: "COMPLETED", stage: "CONTRACT" });
    }

    if (action === "SEND_MESSAGE") {
      const messageBody = String(body.body || "").trim();
      const maxLen = messageBody.startsWith("VCE2EE1:") ? 16000 : 2000;
      if (!messageBody || messageBody.length > maxLen) {
        return NextResponse.json(
          { error: "Message text (1-2000 chars) is required." },
          { status: 400 }
        );
      }

      const emailPreview = messageBody.startsWith("VCE2EE1:")
        ? "[End-to-End Encrypted message — open your Via Codos Portal to decrypt and reply]"
        : `"${messageBody}"`;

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
          bodyText: `${managerName} sent you a message:\n\n${emailPreview}\n\nReply directly inside the Via Codos Management tab in your Employer Portal (/engineer).`,
          relatedEntity: `EngineerManagementThread:${eng.talentId}`,
        });

        await createPortalNotifications([
          {
            recipientRole: "ENGINEER",
            recipientId: eng.talentId,
            category: "SYSTEM",
            title: "New Message from Via Codos Management",
            message: messageBody.startsWith("VCE2EE1:")
              ? "Encrypted message received from Management. Open /engineer -> Connect with Management to decrypt."
              : messageBody.slice(0, 160),
            linkUrl: "/engineer",
          },
        ]);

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
        bodyText: `${managerName} sent a message in your Client Portal Management Hub:\n\n${emailPreview}\n\nReply directly inside your Client Portal (/portal).`,
        relatedEntity: `ManagementThread:${client.id}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: client.id,
          category: "SYSTEM",
          title: "New Message from Via Codos Management",
          message: messageBody.startsWith("VCE2EE1:")
            ? "Encrypted message received from Management. Open Connect with Management to decrypt."
            : messageBody.slice(0, 160),
          linkUrl: "/portal",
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
        return NextResponse.json({ error: "Valid meeting title is required." }, { status: 400 });
      }

      const extCheck = validateOptionalHttpUrl(body.externalMeetingUrl, "Third-party meeting URL");
      if (!extCheck.valid) {
        return NextResponse.json({ error: extCheck.error }, { status: 400 });
      }
      const externalMeetingUrl = extCheck.normalized || null;

      const rawClientIds: string[] = Array.isArray(body.clientIds)
        ? body.clientIds.map((x: unknown) => String(x || "").trim()).filter(Boolean)
        : body.clientId
        ? [String(body.clientId).trim()]
        : [];
      const uniqueClientIds = Array.from(new Set(rawClientIds));
      const invitedClients =
        uniqueClientIds.length > 0
          ? await prisma.clientUser.findMany({ where: { id: { in: uniqueClientIds } } })
          : [];

      const localFormatted = formatInstantInTimezone(scheduledSlot, timezone);
      const utcFormatted = formatInstantInTimezone(scheduledSlot, "UTC");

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
          clientId: invitedClients[0]?.id || "",
          allowedClientIds: invitedClients.map((c) => c.id),
          talentId: eng.talentId,
          profileCode: eng.profileCode,
          scheduledSlot,
          timezone,
          externalMeetingUrl,
          createdBy: admin.email,
        });

        const resolvedUrl = room.externalMeetingUrl || `/meeting/${room.roomCode}`;

        await Promise.all([
          dispatchEmail({
            toEmail: eng.email,
            subject: `Online Management Meeting Room Ready: ${title}`,
            bodyText: `${managerName} scheduled a meeting for you in the Employer Portal.\n\nTopic: ${title}\nJoin Link: ${resolvedUrl}\nScheduled Time (${timezone}): ${localFormatted}\nUTC Time: ${utcFormatted}`,
            relatedEntity: `ManagementPortalRoom:${room.id}`,
          }),
          ...invitedClients.map((client) =>
            dispatchEmail({
              toEmail: client.email,
              subject: `Online Management Meeting Room Ready: ${title}`,
              bodyText: `${managerName} invited ${client.companyName} to a meeting with ${eng.profileCode}.\n\nTopic: ${title}\nJoin Link: ${resolvedUrl}\nScheduled Time (${timezone}): ${localFormatted}\nUTC Time: ${utcFormatted}`,
              relatedEntity: `ManagementPortalRoom:${room.id}`,
            })
          ),
        ]);

        await createPortalNotifications([
          {
            recipientRole: "ENGINEER",
            recipientId: eng.talentId,
            category: "MEETING",
            title: `Management Meeting Scheduled: ${title}`,
            message: `${managerName} invited you to "${title}" on ${localFormatted} (${timezone}).`,
            linkUrl: externalMeetingUrl ? null : `/engineer/meeting/${room.roomCode}`,
          },
          ...invitedClients.map((c) => ({
            recipientRole: "CLIENT" as const,
            recipientId: c.id,
            category: "MEETING" as const,
            title: `Management Meeting Scheduled: ${title}`,
            message: `${managerName} invited ${c.companyName} to a meeting with ${eng.profileCode} on ${localFormatted} (${timezone}).`,
            linkUrl: externalMeetingUrl ? null : `/meeting/${room.roomCode}`,
          })),
          {
            recipientRole: "ADMIN",
            recipientId: "ALL_ADMINS",
            category: "MEETING",
            title: `Created Engineer Meeting: ${title}`,
            message: `Scheduled "${title}" for ${eng.profileCode}${invitedClients.length > 0 ? ` + ${invitedClients.map((c) => c.companyName).join(", ")}` : ""} (${localFormatted}).`,
            linkUrl: externalMeetingUrl ? null : `/meeting/${room.roomCode}`,
          },
        ]);

        await recordAuditLog({
          actorEmail: admin.email,
          actorRole: "MANAGER",
          action: "CREATE_MEETING_ROOM",
          entityType: "ManagementPortalRoom",
          entityId: room.id,
          entityLabel: room.roomCode,
          summary: `Created Employer Management ${externalMeetingUrl ? "third-party" : "online"} meeting "${title}" (${timezone}) for ${eng.profileCode}${invitedClients.length > 0 ? ` + clients: ${invitedClients.map((c) => c.companyName).join(", ")}` : ""}.`,
        });

        return NextResponse.json({ room, roomUrl: resolvedUrl });
      }

      if (invitedClients.length === 0) {
        return NextResponse.json(
          { error: "Please select at least one client organization to include in this meeting." },
          { status: 400 }
        );
      }

      const room = await createManagementPortalRoom({
        title,
        targetRole: "CLIENT",
        clientId: invitedClients[0].id,
        allowedClientIds: invitedClients.map((c) => c.id),
        scheduledSlot,
        timezone,
        externalMeetingUrl,
        createdBy: admin.email,
      });

      const resolvedUrl = room.externalMeetingUrl || `/meeting/${room.roomCode}`;

      await Promise.all(
        invitedClients.map((client) =>
          dispatchEmail({
            toEmail: client.email,
            subject: `Online Management Meeting Room Ready: ${title}`,
            bodyText: `${managerName} scheduled a private meeting for ${client.companyName}.\n\nTopic: ${title}\nJoin Link: ${resolvedUrl}\nScheduled Time (${timezone}): ${localFormatted}\nUTC Time: ${utcFormatted}\n\nOnly invited client participants and Via Codos Management can access this session.`,
            relatedEntity: `ManagementPortalRoom:${room.id}`,
          })
        )
      );

      await createPortalNotifications([
        ...invitedClients.map((client) => ({
          recipientRole: "CLIENT" as const,
          recipientId: client.id,
          category: "MEETING" as const,
          title: `Management Meeting Scheduled: ${title}`,
          message: `${managerName} scheduled "${title}" for ${client.companyName} on ${localFormatted} (${timezone}).`,
          linkUrl: externalMeetingUrl ? null : `/meeting/${room.roomCode}`,
        })),
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "MEETING",
          title: `Created Client Meeting: ${title}`,
          message: `Scheduled private session "${title}" for ${invitedClients.map((c) => c.companyName).join(", ")} (${localFormatted}).`,
          linkUrl: externalMeetingUrl ? null : `/meeting/${room.roomCode}`,
        },
      ]);

      await recordAuditLog({
        actorEmail: admin.email,
        actorRole: "MANAGER",
        action: "CREATE_MEETING_ROOM",
        entityType: "ManagementPortalRoom",
        entityId: room.id,
        entityLabel: room.roomCode,
        summary: `Created private Client Management ${externalMeetingUrl ? "third-party" : "online"} meeting "${title}" (${timezone}) restricted to: ${invitedClients.map((c) => c.companyName).join(", ")}.`,
      });

      return NextResponse.json({ room, roomUrl: resolvedUrl });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Management portal API error:", err);
    return NextResponse.json({ error: "Management portal request failed." }, { status: 500 });
  }
}

import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientSession, getEngineerSession } from "@/lib/auth";
import {
  findManagementPortalRoomByCode,
  lookupLiveMeetingRoomTicket,
  parseAllowedClientIds,
  type PortalActorRole,
} from "@/lib/management-store";

export function formatManagerCallDisplayName(rawName: string | null | undefined): string {
  const clean = String(rawName || "")
    .replace(/\s*[\[(]?\s*super[\s_-]*admin\s*[\])]?/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return `${clean || "Via Codos"} (Manager)`;
}

export interface AuthorizedParticipant {
  role: PortalActorRole;
  sessionKey: string;
  name: string;
  email: string;
  clientId: string;
  title: string;
  meta: {
    isThreeWay: boolean;
    pipelineMeetingId: string | null;
    pipelineRequestId: string | null;
    pipelineStage: string | null;
    meetingStatus: string;
    profileCode: string | null;
  };
}

export type MeetingAuthResult =
  | { status: "UNAUTHENTICATED" }
  | { status: "NOT_FOUND" }
  | { status: "FORBIDDEN"; reason: string }
  | { status: "AUTHORIZED"; participant: AuthorizedParticipant };

export async function authorizeMeetingRoomParticipant(
  roomCode: string,
  opts?: {
    requireRole?: "manager" | "engineer";
    preferParticipantOverAdmin?: boolean;
    roomTicket?: string | null;
  }
): Promise<MeetingAuthResult> {
  const [admin, client, engineer] = await Promise.all([
    opts?.requireRole === "engineer" ? Promise.resolve(null) : getAdminSession(),
    opts?.requireRole === "manager" || opts?.requireRole === "engineer"
      ? Promise.resolve(null)
      : getClientSession(),
    opts?.requireRole === "manager" ? Promise.resolve(null) : getEngineerSession(),
  ]);

  let verifiedTicket = null as Awaited<ReturnType<typeof lookupLiveMeetingRoomTicket>>;
  if (
    (opts?.requireRole === "manager" && !admin) ||
    (opts?.requireRole === "engineer" && !engineer) ||
    (!admin && !client && !engineer)
  ) {
    verifiedTicket = await lookupLiveMeetingRoomTicket(roomCode, opts?.roomTicket);
  }

  if (opts?.requireRole === "manager" && !admin && verifiedTicket?.role !== "manager") {
    return { status: "UNAUTHENTICATED" };
  }

  if (opts?.requireRole === "engineer" && !engineer && verifiedTicket?.role !== "engineer") {
    return { status: "UNAUTHENTICATED" };
  }

  if (!admin && !client && !engineer && !verifiedTicket) {
    return { status: "UNAUTHENTICATED" };
  }

  const portalRoom = await findManagementPortalRoomByCode(roomCode);
  let pipelineMeeting = null;
  if (!portalRoom) {
    pipelineMeeting = await prisma.managementMeeting.findFirst({
      where: {
        meetingLink: { endsWith: roomCode },
      },
      include: {
        pipelineRequest: {
          include: {
            client: { select: { id: true, companyName: true } },
            talent: { select: { id: true, profileCode: true } },
          },
        },
      },
    });
  }

  if (!portalRoom && !pipelineMeeting) {
    return { status: "NOT_FOUND" };
  }

  const isPrivateClientInterviewRoom =
    Boolean(portalRoom) &&
    !pipelineMeeting &&
    String(portalRoom?.createdBy || "").toLowerCase().startsWith("client:");

  const allowedClientIds = portalRoom
    ? parseAllowedClientIds(portalRoom)
    : [pipelineMeeting!.pipelineRequest.clientId];
  const primaryClientId = allowedClientIds[0] || "";
  const title = portalRoom
    ? portalRoom.title
    : `3-Way Management Meeting — ${pipelineMeeting!.pipelineRequest.talent.profileCode}`;

  const baseMeta = {
    isThreeWay: Boolean(pipelineMeeting),
    pipelineMeetingId: pipelineMeeting?.id ?? null,
    pipelineRequestId: pipelineMeeting?.pipelineRequestId ?? null,
    pipelineStage: pipelineMeeting?.pipelineRequest.stage ?? null,
    meetingStatus: portalRoom ? portalRoom.status : pipelineMeeting!.status,
    profileCode: portalRoom
      ? portalRoom.profileCode
      : pipelineMeeting!.pipelineRequest.talent.profileCode,
  };

  if (admin && !opts?.preferParticipantOverAdmin) {
    if (isPrivateClientInterviewRoom) {
      if (opts?.requireRole === "manager" || (!client && !engineer)) {
        return {
          status: "FORBIDDEN",
          reason:
            "This room is a private Client–Engineer Live Interview session and cannot be opened from the Management Portal.",
        };
      }
    } else {
      return {
        status: "AUTHORIZED",
        participant: {
          role: "manager",
          sessionKey: `mgr:${admin.userId}`,
          name: formatManagerCallDisplayName(admin.name),
          email: admin.email,
          clientId: primaryClientId,
          title,
          meta: baseMeta,
        },
      };
    }
  }

  if (verifiedTicket && verifiedTicket.role === "manager" && opts?.requireRole === "manager") {
    if (isPrivateClientInterviewRoom) {
      return {
        status: "FORBIDDEN",
        reason:
          "This room is a private Client–Engineer Live Interview session and cannot be opened from the Management Portal.",
      };
    }
    return {
      status: "AUTHORIZED",
      participant: {
        role: "manager",
        sessionKey: verifiedTicket.sessionKey,
        name: verifiedTicket.name,
        email: verifiedTicket.email,
        clientId: primaryClientId,
        title,
        meta: baseMeta,
      },
    };
  }

  if (opts?.requireRole === "manager") {
    return {
      status: "FORBIDDEN",
      reason: "Management meeting rooms require an active Via Codos Administrator session.",
    };
  }

  if (opts?.requireRole === "engineer") {
    if (engineer) {
      const engineerAllowed =
        (portalRoom &&
          ((portalRoom.talentId && portalRoom.talentId === engineer.talentId) ||
            (portalRoom.profileCode && portalRoom.profileCode === engineer.profileCode))) ||
        (pipelineMeeting && pipelineMeeting.pipelineRequest.talentId === engineer.talentId);

      if (engineerAllowed) {
        return {
          status: "AUTHORIZED",
          participant: {
            role: "engineer",
            sessionKey: `eng:${engineer.engineerId}`,
            name: `${engineer.name} (${engineer.profileCode})`,
            email: engineer.email,
            clientId: primaryClientId,
            title,
            meta: baseMeta,
          },
        };
      }
      return {
        status: "FORBIDDEN",
        reason: "This meeting room is not assigned to your engineer profile.",
      };
    }

    if (verifiedTicket && verifiedTicket.role === "engineer") {
      return {
        status: "AUTHORIZED",
        participant: {
          role: "engineer",
          sessionKey: verifiedTicket.sessionKey,
          name: verifiedTicket.name,
          email: verifiedTicket.email,
          clientId: verifiedTicket.clientId || primaryClientId,
          title,
          meta: baseMeta,
        },
      };
    }

    return {
      status: "FORBIDDEN",
      reason: "This meeting room is not assigned to your engineer profile.",
    };
  }

  if (client) {
    if (allowedClientIds.includes(client.clientId)) {
      return {
        status: "AUTHORIZED",
        participant: {
          role: "client",
          sessionKey: `client:${client.clientId}`,
          name: `${client.name} (${client.companyName})`,
          email: client.email,
          clientId: client.clientId,
          title,
          meta: baseMeta,
        },
      };
    }
    if (!engineer && !admin) {
      return {
        status: "FORBIDDEN",
        reason:
          "This meeting room is restricted to the specific client organization selected by Via Codos Management.",
      };
    }
  }

  if (engineer) {
    const engineerAllowed =
      (portalRoom &&
        ((portalRoom.talentId && portalRoom.talentId === engineer.talentId) ||
          (portalRoom.profileCode && portalRoom.profileCode === engineer.profileCode))) ||
      (pipelineMeeting && pipelineMeeting.pipelineRequest.talentId === engineer.talentId);

    if (engineerAllowed) {
      return {
        status: "AUTHORIZED",
        participant: {
          role: "engineer",
          sessionKey: `eng:${engineer.engineerId}`,
          name: `${engineer.name} (${engineer.profileCode})`,
          email: engineer.email,
          clientId: primaryClientId,
          title,
          meta: baseMeta,
        },
      };
    }
    if (!admin) {
      return {
        status: "FORBIDDEN",
        reason: "This meeting room is not assigned to your engineer profile.",
      };
    }
  }

  if (admin && opts?.preferParticipantOverAdmin && !isPrivateClientInterviewRoom) {
    return {
      status: "AUTHORIZED",
      participant: {
        role: "manager",
        sessionKey: `mgr:${admin.userId}`,
        name: `${admin.name} (Manager)`,
        email: admin.email,
        clientId: primaryClientId,
        title,
        meta: baseMeta,
      },
    };
  }

  if (verifiedTicket) {
    const ticketClientValid =
      verifiedTicket.role === "client" && allowedClientIds.includes(verifiedTicket.clientId);
    const ticketEngineerValid =
      verifiedTicket.role === "engineer" && verifiedTicket.sessionKey.startsWith("eng:");
    const ticketManagerValid =
      verifiedTicket.role === "manager" && !isPrivateClientInterviewRoom;
    if (ticketClientValid || ticketEngineerValid || ticketManagerValid) {
      return {
        status: "AUTHORIZED",
        participant: {
          role: verifiedTicket.role,
          sessionKey: verifiedTicket.sessionKey,
          name: verifiedTicket.name,
          email: verifiedTicket.email,
          clientId: verifiedTicket.clientId || primaryClientId,
          title,
          meta: baseMeta,
        },
      };
    }
  }

  if (client || engineer) {
    return {
      status: "FORBIDDEN",
      reason: "You are not an invited participant in this private meeting room.",
    };
  }

  return {
    status: "FORBIDDEN",
    reason: "You are not an invited participant in this meeting room.",
  };
}


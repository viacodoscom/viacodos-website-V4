import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientSession, getEngineerSession } from "@/lib/auth";
import {
  findManagementPortalRoomByCode,
  parseAllowedClientIds,
  type PortalActorRole,
} from "@/lib/management-store";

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
  roomCode: string
): Promise<MeetingAuthResult> {
  const [admin, client, engineer] = await Promise.all([
    getAdminSession(),
    getClientSession(),
    getEngineerSession(),
  ]);

  if (!admin && !client && !engineer) {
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

  if (admin) {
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
    if (!engineer) {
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
    return {
      status: "FORBIDDEN",
      reason: "This meeting room is not assigned to your engineer profile.",
    };
  }

  return {
    status: "FORBIDDEN",
    reason: "You are not an invited participant in this meeting room.",
  };
}


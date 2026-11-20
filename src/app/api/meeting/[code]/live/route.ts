import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientSession, getEngineerSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import {
  createManagementMessage,
  findManagementPortalRoomByCode,
  listMeetingChatMessages,
  markManagementPortalRoomCompleted,
  pushMeetingAudioChunk,
  readMeetingHubSnapshot,
  touchMeetingParticipant,
  type PortalActorRole,
} from "@/lib/management-store";

async function authorizeRoomParticipant(roomCode: string) {
  const [admin, client, engineer] = await Promise.all([
    getAdminSession(),
    getClientSession(),
    getEngineerSession(),
  ]);

  if (!admin && !client && !engineer) return null;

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

  if (!portalRoom && !pipelineMeeting) return null;

  const clientId = portalRoom ? portalRoom.clientId : pipelineMeeting!.pipelineRequest.clientId;
  const title = portalRoom
    ? portalRoom.title
    : `3-Way Management Meeting — ${pipelineMeeting!.pipelineRequest.talent.profileCode}`;

  const baseMeta = {
    isThreeWay: Boolean(pipelineMeeting),
    pipelineMeetingId: pipelineMeeting?.id ?? null,
    pipelineRequestId: pipelineMeeting?.pipelineRequestId ?? null,
    pipelineStage: pipelineMeeting?.pipelineRequest.stage ?? null,
    meetingStatus: portalRoom ? portalRoom.status : pipelineMeeting!.status,
    profileCode: portalRoom ? portalRoom.profileCode : pipelineMeeting!.pipelineRequest.talent.profileCode,
  };

  if (admin) {
    return {
      role: "manager" as PortalActorRole,
      sessionKey: `mgr:${admin.userId}`,
      name: `${admin.name} (Manager)`,
      email: admin.email,
      clientId,
      title,
      meta: baseMeta,
    };
  }
  if (client && clientId && client.clientId === clientId) {
    return {
      role: "client" as PortalActorRole,
      sessionKey: `client:${client.clientId}`,
      name: `${client.name} (${client.companyName})`,
      email: client.email,
      clientId,
      title,
      meta: baseMeta,
    };
  }
  if (
    engineer &&
    ((portalRoom &&
      (portalRoom.talentId === engineer.talentId ||
        portalRoom.profileCode === engineer.profileCode)) ||
      (pipelineMeeting && pipelineMeeting.pipelineRequest.talentId === engineer.talentId))
  ) {
    return {
      role: "engineer" as PortalActorRole,
      sessionKey: `eng:${engineer.engineerId}`,
      name: `${engineer.name} (${engineer.profileCode})`,
      email: engineer.email,
      clientId,
      title,
      meta: baseMeta,
    };
  }

  return null;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;
  const auth = await authorizeRoomParticipant(code);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized for this meeting room." }, { status: 401 });
  }

  // Transition a scheduled 3-way pipeline meeting to IN_PROGRESS as soon as the live room opens
  let currentStatus = auth.meta.meetingStatus;
  if (auth.meta.isThreeWay && auth.meta.pipelineMeetingId && currentStatus === "SCHEDULED") {
    await prisma.managementMeeting.update({
      where: { id: auth.meta.pipelineMeetingId },
      data: { status: "IN_PROGRESS" },
    });
    currentStatus = "IN_PROGRESS";
  }

  const { searchParams } = new URL(req.url);
  const sinceAudio = Number(searchParams.get("sinceAudio") || "0") || 0;

  touchMeetingParticipant(code, auth.sessionKey, auth.role, auth.name);
  const snapshot = readMeetingHubSnapshot(code, auth.sessionKey, sinceAudio);
  const chatMessages = await listMeetingChatMessages(code);

  return NextResponse.json({
    roomCode: code,
    title: auth.title,
    meetingMeta: {
      isThreeWay: auth.meta.isThreeWay,
      meetingStatus: currentStatus,
      pipelineStage: auth.meta.pipelineStage,
      profileCode: auth.meta.profileCode,
    },
    self: {
      role: auth.role,
      name: auth.name,
      sessionKey: auth.sessionKey,
    },
    peers: snapshot.peers,
    audioChunks: snapshot.audioChunks,
    chatMessages,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;
  const auth = await authorizeRoomParticipant(code);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized for this meeting room." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "").toUpperCase();

    if (action === "AUDIO_CHUNK") {
      touchMeetingParticipant(code, auth.sessionKey, auth.role, auth.name);
      pushMeetingAudioChunk(
        code,
        auth.role,
        auth.sessionKey,
        String(body.audioDataUrl || "")
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "SYNC_MEDIA") {
      touchMeetingParticipant(code, auth.sessionKey, auth.role, auth.name, {
        isVideoActive:
          typeof body.isVideoActive === "boolean" ? body.isVideoActive : undefined,
        isScreenSharing:
          typeof body.isScreenSharing === "boolean" ? body.isScreenSharing : undefined,
        frameDataUrl: typeof body.frameDataUrl === "string" ? body.frameDataUrl : undefined,
        screenDataUrl: typeof body.screenDataUrl === "string" ? body.screenDataUrl : undefined,
      });
      return NextResponse.json({ ok: true });
    }

    if (action === "SEND_CHAT") {
      const text = String(body.body || "").trim();
      if (!text || text.length > 2000) {
        return NextResponse.json(
          { error: "Message text (1-2000 characters) is required." },
          { status: 400 }
        );
      }

      const msg = await createManagementMessage({
        channelType: "MEETING_CHAT",
        roomCode: code,
        clientId: auth.clientId,
        senderRole: auth.role,
        senderName: auth.name,
        body: text,
      });
      return NextResponse.json({ ok: true, message: msg });
    }

    if (action === "COMPLETE_MEETING") {
      if (auth.role === "engineer") {
        return NextResponse.json(
          { error: "Only Clients or Via Codos Managers can finalize the meeting session." },
          { status: 403 }
        );
      }

      if (auth.meta.isThreeWay && auth.meta.pipelineMeetingId) {
        await prisma.managementMeeting.update({
          where: { id: auth.meta.pipelineMeetingId },
          data: { status: "COMPLETED" },
        });
        if (
          auth.meta.pipelineRequestId &&
          ["APPROVED", "INTERVIEW", "MEETING"].includes(auth.meta.pipelineStage || "")
        ) {
          await prisma.profileRequest.update({
            where: { id: auth.meta.pipelineRequestId },
            data: { stage: "CONTRACT" },
          });
        }
      } else {
        await markManagementPortalRoomCompleted(code);
      }

      await createManagementMessage({
        channelType: "MEETING_CHAT",
        roomCode: code,
        clientId: auth.clientId,
        senderRole: auth.role,
        senderName: auth.name,
        body: `✓ Meeting completed and archived on the Via Codos platform.${auth.meta.isThreeWay ? " Step 5 (Contract & Sign-Off) is now unlocked in the Client Portal." : ""}`,
      });

      await recordAuditLog({
        actorEmail: auth.email,
        actorRole: auth.role.toUpperCase(),
        action: "COMPLETE_MEETING_ROOM",
        entityType: auth.meta.isThreeWay ? "ManagementMeeting" : "ManagementPortalRoom",
        entityId: auth.meta.pipelineMeetingId || code,
        entityLabel: code,
        summary: `${auth.name} completed online meeting room ${code} on the platform.`,
      });

      return NextResponse.json({ ok: true, status: "COMPLETED" });
    }

    return NextResponse.json({ error: "Unknown room action." }, { status: 400 });
  } catch (err) {
    console.error("Meeting room live API error:", err);
    return NextResponse.json({ error: "Meeting sync failed." }, { status: 500 });
  }
}

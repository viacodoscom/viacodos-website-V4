import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { recordAuditLog } from "../../../../next-lib/audit";
import { dispatchEmail } from "../../../../next-lib/email";
import {
  createPortalNotifications,
  lookupAdminNotifyEmail,
  lookupEngineerNotificationContact,
} from "../../../../next-lib/notifications";
import { authorizeMeetingRoomParticipant } from "../../../../next-lib/meeting-auth";
import {
  createManagementMessage,
  listMeetingChatMessages,
  markManagementPortalRoomCompleted,
  pushMeetingAudioChunkDb,
  readMeetingHubSnapshotWithDb,
  relayMeetingWrappedKeyDb,
  syncMeetingParticipantDb,
  touchMeetingParticipant,
} from "../../../../next-lib/management-store";
import { getInterviewMetaByMeetingCode } from "../../../../next-lib/google-drive";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;
  const { searchParams } = new URL(req.url);
  const portalContext = searchParams.get("context");
  const roomTicket = req.headers.get("x-vc-meeting-ticket");
  const authResult = await authorizeMeetingRoomParticipant(
    code,
    portalContext === "management"
      ? { requireRole: "manager", roomTicket }
      : portalContext === "engineer"
        ? { requireRole: "engineer", roomTicket }
        : { preferParticipantOverAdmin: true, roomTicket }
  );
  if (authResult.status === "UNAUTHENTICATED") {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (authResult.status === "NOT_FOUND") {
    return NextResponse.json({ error: "Meeting room not found." }, { status: 404 });
  }
  if (authResult.status === "FORBIDDEN") {
    return NextResponse.json({ error: authResult.reason }, { status: 403 });
  }
  const auth = authResult.participant;

  // Transition a scheduled 3-way pipeline meeting or Live Interview to IN_PROGRESS as soon as the live room opens
  let currentStatus = auth.meta.meetingStatus;
  if (auth.meta.isThreeWay && auth.meta.pipelineMeetingId && currentStatus === "SCHEDULED") {
    await prisma.managementMeeting.update({
      where: { id: auth.meta.pipelineMeetingId },
      data: { status: "IN_PROGRESS" },
    });
    currentStatus = "IN_PROGRESS";
  } else if (auth.role === "client") {
    const linkedInterviewMeta = await getInterviewMetaByMeetingCode(code);
    if (linkedInterviewMeta) {
      await prisma.aiInterviewSession.updateMany({
        where: { id: linkedInterviewMeta.interviewId, status: "SCHEDULED" },
        data: { status: "IN_PROGRESS" },
      });
      if (currentStatus === "SCHEDULED") currentStatus = "IN_PROGRESS";
    }
  }

  const sinceAudio = Number(searchParams.get("sinceAudio") || "0") || 0;

  const roomAfterTouch = touchMeetingParticipant(code, auth.sessionKey, auth.role, auth.name);
  const participantMedia = roomAfterTouch.participants[auth.sessionKey];
  if (participantMedia) {
    await syncMeetingParticipantDb(code, auth.sessionKey, participantMedia);
  }
  const snapshot = await readMeetingHubSnapshotWithDb(code, auth.sessionKey, sinceAudio);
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
    wrappedKeys: snapshot.wrappedKeys,
    chatMessages,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;
  const { searchParams } = new URL(req.url);
  const portalContext = searchParams.get("context");
  const roomTicket = req.headers.get("x-vc-meeting-ticket");
  const authResult = await authorizeMeetingRoomParticipant(
    code,
    portalContext === "management"
      ? { requireRole: "manager", roomTicket }
      : portalContext === "engineer"
        ? { requireRole: "engineer", roomTicket }
        : { preferParticipantOverAdmin: true, roomTicket }
  );
  if (authResult.status === "UNAUTHENTICATED") {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (authResult.status === "NOT_FOUND") {
    return NextResponse.json({ error: "Meeting room not found." }, { status: 404 });
  }
  if (authResult.status === "FORBIDDEN") {
    return NextResponse.json({ error: authResult.reason }, { status: 403 });
  }
  const auth = authResult.participant;

  try {
    const body = await req.json();
    const action = String(body.action || "").toUpperCase();

    if (action === "AUDIO_CHUNK") {
      const updatedRoom = touchMeetingParticipant(code, auth.sessionKey, auth.role, auth.name);
      if (updatedRoom.participants[auth.sessionKey]) {
        await syncMeetingParticipantDb(code, auth.sessionKey, updatedRoom.participants[auth.sessionKey]);
      }
      await pushMeetingAudioChunkDb(
        code,
        auth.role,
        auth.sessionKey,
        String(body.audioDataUrl || "")
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "E2EE_KEY_EXCHANGE") {
      const updatedRoom = touchMeetingParticipant(code, auth.sessionKey, auth.role, auth.name, {
        e2eePublicKey:
          body.e2eePublicKey && typeof body.e2eePublicKey === "object"
            ? (body.e2eePublicKey as Record<string, unknown>)
            : undefined,
        e2eeKeyId: typeof body.e2eeKeyId === "string" ? body.e2eeKeyId : undefined,
      });
      if (updatedRoom.participants[auth.sessionKey]) {
        await syncMeetingParticipantDb(code, auth.sessionKey, updatedRoom.participants[auth.sessionKey]);
      }

      if (
        Array.isArray(body.wrappedKeys) &&
        body.e2eePublicKey &&
        typeof body.e2eeKeyId === "string"
      ) {
        await Promise.all(
          (
            body.wrappedKeys as Array<{
              targetSessionKey?: string;
              iv?: string;
              wk?: string;
            }>
          ).map(async (item) => {
            if (item?.targetSessionKey && item.iv && item.wk) {
              await relayMeetingWrappedKeyDb(
                code,
                auth.sessionKey,
                body.e2eeKeyId,
                body.e2eePublicKey as Record<string, unknown>,
                item.targetSessionKey,
                item.iv,
                item.wk
              );
            }
          })
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "SYNC_MEDIA") {
      const updatedRoom = touchMeetingParticipant(code, auth.sessionKey, auth.role, auth.name, {
        isVideoActive:
          typeof body.isVideoActive === "boolean" ? body.isVideoActive : undefined,
        isScreenSharing:
          typeof body.isScreenSharing === "boolean" ? body.isScreenSharing : undefined,
        frameDataUrl: typeof body.frameDataUrl === "string" ? body.frameDataUrl : undefined,
        screenDataUrl: typeof body.screenDataUrl === "string" ? body.screenDataUrl : undefined,
        e2eePublicKey:
          body.e2eePublicKey && typeof body.e2eePublicKey === "object"
            ? (body.e2eePublicKey as Record<string, unknown>)
            : undefined,
        e2eeKeyId: typeof body.e2eeKeyId === "string" ? body.e2eeKeyId : undefined,
      });
      if (updatedRoom.participants[auth.sessionKey]) {
        await syncMeetingParticipantDb(code, auth.sessionKey, updatedRoom.participants[auth.sessionKey]);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "SEND_CHAT") {
      const text = String(body.body || "").trim();
      const maxLen = text.startsWith("VCE2EE1:") ? 8000 : 2000;
      if (!text || text.length > maxLen) {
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
          {
            error:
              "Only the hiring client (or Via Codos Management) can mark this live meeting as Done.",
          },
          { status: 403 }
        );
      }

      if (auth.meta.isThreeWay && auth.role !== "manager") {
        return NextResponse.json(
          {
            error:
              "Only Via Codos Management can click Complete Session for the 3-way meeting before you can proceed to Step 5.",
          },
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
        const linkedInterviewMeta = await getInterviewMetaByMeetingCode(code);
        if (linkedInterviewMeta) {
          const updatedIv = await prisma.aiInterviewSession.update({
            where: { id: linkedInterviewMeta.interviewId },
            data: {
              status: "COMPLETED",
              aiSummary: "Live Client Interview completed in real-time via Via Codos Meeting.",
              overallScore: 100,
              completedAt: new Date(),
            },
            select: { pipelineRequestId: true },
          });
          await prisma.profileRequest.updateMany({
            where: { id: updatedIv.pipelineRequestId, stage: "APPROVED" },
            data: { stage: "INTERVIEW" },
          });
        }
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

      if (auth.meta.isThreeWay && auth.meta.pipelineRequestId) {
        const pipe = await prisma.profileRequest.findUnique({
          where: { id: auth.meta.pipelineRequestId },
          include: { client: true, talent: true },
        });
        if (pipe) {
          const [adminEmail, engContact] = await Promise.all([
            lookupAdminNotifyEmail(),
            lookupEngineerNotificationContact(pipe.talentId),
          ]);
          try {
            await dispatchEmail({
              toEmail: pipe.client.email,
              ccEmail: adminEmail,
              subject: `Step 4 Done Meeting Confirmed — Proceed to Contracts [${pipe.talent.profileCode}]`,
              bodyText: `Dear ${pipe.client.name},\n\nVia Codos Management marked your 3-way session (${code}) as Done Meeting for ${pipe.talent.profileCode}.\n\nStep 5 (Legal Contracts & E-Sign) is now unlocked in your Client Portal (/portal).\n\nVia Codos Management`,
              relatedEntity: `ProfileRequest:${pipe.id}`,
            });
            if (engContact?.email) {
              await dispatchEmail({
                toEmail: engContact.email,
                subject: `3-Way Alignment Meeting Completed — ${pipe.client.companyName} (${pipe.talent.profileCode})`,
                bodyText: `Hello ${engContact.name},\n\nYour 3-way alignment meeting (${code}) with ${pipe.client.companyName} is marked completed. Watch your Engineer Portal (/engineer) for contract steps.\n\nVia Codos Management`,
                relatedEntity: `ProfileRequest:${pipe.id}`,
              });
            }
          } catch (emailErr) {
            console.error("Live room completion email warning:", emailErr);
          }
          await createPortalNotifications([
            {
              recipientRole: "CLIENT",
              recipientId: pipe.clientId,
              category: "MEETING",
              title: `Step 4 Done — Contracts Unlocked (${pipe.talent.profileCode})`,
              message: `Your 3-way meeting (${code}) is marked Done. Proceed to Step 5 Legal Contracts in Client Portal.`,
              linkUrl: "/portal",
            },
            {
              recipientRole: "ENGINEER",
              recipientId: pipe.talentId,
              category: "MEETING",
              title: `3-Way Meeting Completed (${pipe.client.companyName})`,
              message: `Session ${code} is complete. Watch /engineer for Employment Agreement release.`,
              linkUrl: "/engineer",
            },
            {
              recipientRole: "ADMIN",
              recipientId: "ALL_ADMINS",
              category: "MEETING",
              title: `3-Way Room Completed (${pipe.talent.profileCode})`,
              message: `${auth.name} completed 3-way room ${code} for ${pipe.client.companyName}.`,
              linkUrl: "/admin",
            },
          ]);
        }
      } else {
        const linkedInterviewMeta = await getInterviewMetaByMeetingCode(code);
        if (linkedInterviewMeta) {
          const ivSession = await prisma.aiInterviewSession.findUnique({
            where: { id: linkedInterviewMeta.interviewId },
            include: { pipelineRequest: { include: { client: true, talent: true } } },
          });
          if (ivSession) {
            const p = ivSession.pipelineRequest;
            const [adminEmail, engContact] = await Promise.all([
              lookupAdminNotifyEmail(),
              lookupEngineerNotificationContact(p.talentId),
            ]);
            try {
              await dispatchEmail({
                toEmail: p.client.email,
                ccEmail: adminEmail,
                subject: `Live Client Interview Completed: ${p.talent.profileCode}`,
                bodyText: `Dear ${p.client.name},\n\nYour live video interview with ${p.talent.profileCode} (${p.talent.roleTitle}) has been marked completed. You can now proceed to Step 4 (Book 3-Way Call with Management) inside /portal.\n\nVia Codos Delivery Team`,
                relatedEntity: `AiInterviewSession:${ivSession.id}`,
              });
              if (engContact?.email) {
                await dispatchEmail({
                  toEmail: engContact.email,
                  subject: `Live Interview Completed (${p.talent.profileCode})`,
                  bodyText: `Hello ${engContact.name},\n\nYour live interview with ${p.client.companyName} is marked completed. Watch your Engineer Portal (/engineer) for next steps.\n\nVia Codos Delivery Team`,
                  relatedEntity: `AiInterviewSession:${ivSession.id}`,
                });
              }
            } catch (emailErr) {
              console.error("Live interview room completion email warning:", emailErr);
            }
            await createPortalNotifications([
              {
                recipientRole: "CLIENT",
                recipientId: p.clientId,
                category: "INTERVIEW",
                title: `Live Interview Completed (${p.talent.profileCode})`,
                message: `Your Step 3 Live Interview with ${p.talent.profileCode} is marked Done. Step 4 (3-Way Call) is now open.`,
                linkUrl: "/portal",
              },
              {
                recipientRole: "ENGINEER",
                recipientId: p.talentId,
                category: "INTERVIEW",
                title: `Live Interview Completed (${p.client.companyName})`,
                message: `Your Live Interview with ${p.client.companyName} is completed.`,
                linkUrl: "/engineer",
              },
              {
                recipientRole: "ADMIN",
                recipientId: "ALL_ADMINS",
                category: "INTERVIEW",
                title: `Live Interview Completed (${p.talent.profileCode})`,
                message: `${p.client.companyName} completed Step 3 Live Interview (${code}) with ${p.talent.profileCode}.`,
                linkUrl: "/admin",
              },
            ]);
          }
        }
      }

      return NextResponse.json({ ok: true, status: "COMPLETED" });
    }

    return NextResponse.json({ error: "Unknown room action." }, { status: 400 });
  } catch (err) {
    console.error("Meeting room live API error:", err);
    return NextResponse.json({ error: "Meeting sync failed." }, { status: 500 });
  }
}

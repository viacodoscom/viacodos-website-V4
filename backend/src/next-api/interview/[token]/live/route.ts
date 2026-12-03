import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { getClientSession, getEngineerSession } from "../../../../next-lib/auth";
import {
  evaluateInterviewTranscript,
  type InterviewTranscriptEntry,
} from "../../../../next-lib/interview-scoring";
import { safeJsonParse } from "../../../../next-lib/sanitize";
import { getInterviewMetaById } from "../../../../next-lib/google-drive";
import {
  canEngineerAttendInterview,
  getRoomClientId,
  getRoomTalentId,
  markInterviewQuestionsStartedDb,
  pushLiveAudioChunkDb,
  pushLiveSignalDb,
  readLiveSnapshotDb,
  setRoomClientId,
  touchClientPresenceDb,
  touchEngineerPresenceDb,
  type LiveSignal,
} from "../../../../next-lib/live-interview";

async function authorizeClientWatcher(clientId: string) {
  const clientSession = await getClientSession();
  if (clientSession && clientSession.clientId === clientId) return { ok: true as const };
  return { ok: false as const };
}

async function authorizeAssignedEngineer(talentId: string) {
  const engineerSession = await getEngineerSession();
  if (engineerSession && engineerSession.talentId === talentId) return { ok: true as const };
  return { ok: false as const };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const { searchParams } = new URL(req.url);
  const viewer = searchParams.get("viewer") === "client" ? "client" : "candidate";
  const since = Number(searchParams.get("since") || "0") || 0;
  const sinceAudio = Number(searchParams.get("sinceAudio") || "0") || 0;

  const session = await prisma.aiInterviewSession.findUnique({
    where: { token },
    include: {
      pipelineRequest: {
        select: { clientId: true, talentId: true },
      },
    },
  });

  if (!session) {
    return NextResponse.json({ error: "Interview room not found." }, { status: 404 });
  }
  setRoomClientId(token, session.pipelineRequest.clientId, session.pipelineRequest.talentId);

  if (viewer === "client") {
    const auth = await authorizeClientWatcher(session.pipelineRequest.clientId);
    if (!auth.ok) {
      return NextResponse.json({ error: "Client authorization required." }, { status: 401 });
    }
    const coHost = searchParams.get("coHost") === "1";
    await touchClientPresenceDb(token, coHost);
  } else {
    const auth = await authorizeAssignedEngineer(session.pipelineRequest.talentId);
    if (!auth.ok) {
      return NextResponse.json({ error: "Assigned engineer authorization required." }, { status: 401 });
    }
    await touchEngineerPresenceDb(token);
  }

  const [{ questionsStarted: dbStarted, snapshot }, meta] = await Promise.all([
    readLiveSnapshotDb(token, viewer, since, sinceAudio),
    getInterviewMetaById(session.id),
  ]);
  const allQuestions = safeJsonParse<string[]>(session.questionsJson, []);
  const questionsStarted =
    dbStarted ||
    session.status === "IN_PROGRESS" ||
    session.status === "COMPLETED";
  return NextResponse.json({
    status: session.status,
    interviewMode: meta?.interviewMode || "AI",
    driveFileUrl: meta?.driveFileUrl || null,
    driveFileName: meta?.driveFileName || null,
    driveUploadStatus: meta?.driveUploadStatus || "NOT_STARTED",
    questionsStarted,
    questionCount: viewer === "client" ? allQuestions.length : undefined,
    questions: viewer === "candidate" && !questionsStarted ? [] : allQuestions,
    transcript: safeJsonParse<InterviewTranscriptEntry[]>(session.transcriptJson, []),
    aiSummary: session.aiSummary,
    overallScore: session.overallScore,
    recordingUrl: session.recordingUrl,
    live: snapshot,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const body = await req.json();
    const role = body.role === "client" ? "client" : "candidate";
    const action = String(body.action || "");

    // Fast path for high-frequency audio chunks once the room's clientId/talentId are cached
    if (action === "AUDIO_CHUNK") {
      let clientId = getRoomClientId(token);
      let talentId = getRoomTalentId(token);
      if (!clientId || !talentId) {
        const s = await prisma.aiInterviewSession.findUnique({
          where: { token },
          include: { pipelineRequest: { select: { clientId: true, talentId: true } } },
        });
        if (!s) {
          return NextResponse.json({ error: "Interview room not found." }, { status: 404 });
        }
        clientId = s.pipelineRequest.clientId;
        talentId = s.pipelineRequest.talentId;
        setRoomClientId(token, clientId, talentId);
      }
      if (role === "client") {
        const auth = await authorizeClientWatcher(clientId);
        if (!auth.ok) {
          return NextResponse.json({ error: "Client authorization required." }, { status: 403 });
        }
        await touchClientPresenceDb(token);
      } else {
        const auth = await authorizeAssignedEngineer(talentId);
        if (!auth.ok) {
          return NextResponse.json({ error: "Assigned engineer authorization required." }, { status: 403 });
        }
        await touchEngineerPresenceDb(token);
      }
      await pushLiveAudioChunkDb(token, role, String(body.audioDataUrl || ""));
      return NextResponse.json({ ok: true });
    }

    const session = await prisma.aiInterviewSession.findUnique({
      where: { token },
      include: {
        pipelineRequest: {
          select: { clientId: true, talentId: true },
        },
      },
    });
    if (!session) {
      return NextResponse.json({ error: "Interview room not found." }, { status: 404 });
    }
    setRoomClientId(token, session.pipelineRequest.clientId, session.pipelineRequest.talentId);

    if (role === "client") {
      const auth = await authorizeClientWatcher(session.pipelineRequest.clientId);
      if (!auth.ok) {
        return NextResponse.json({ error: "Client authorization required." }, { status: 403 });
      }
      await touchClientPresenceDb(
        token,
        typeof body.coHostActive === "boolean" ? body.coHostActive : undefined,
        {
          isScreenSharing:
            typeof body.isScreenSharing === "boolean" ? body.isScreenSharing : undefined,
          screenFrameDataUrl:
            typeof body.screenFrameDataUrl === "string" ? body.screenFrameDataUrl : null,
          isVideoActive:
            typeof body.isVideoActive === "boolean" ? body.isVideoActive : undefined,
          videoFrameDataUrl:
            typeof body.videoFrameDataUrl === "string" ? body.videoFrameDataUrl : null,
        }
      );

      if (action === "SYNC_SCREEN" || action === "SYNC_CLIENT_MEDIA") {
        return NextResponse.json({ ok: true });
      }

      if (action === "START_QUESTIONS") {
        await markInterviewQuestionsStartedDb(token);
        if (session.status === "SCHEDULED") {
          await prisma.aiInterviewSession.update({
            where: { id: session.id },
            data: { status: "IN_PROGRESS" },
          });
        }
        const questions = safeJsonParse<string[]>(session.questionsJson, []);
        return NextResponse.json({ ok: true, questionsStarted: true, questions });
      }

      if (action === "ASK_LIVE_QUESTION") {
        const question = String(body.question || "").trim();
        if (!question || question.length > 500) {
          return NextResponse.json(
            { error: "Question must be between 1 and 500 characters." },
            { status: 400 }
          );
        }
        const existingQuestions = safeJsonParse<string[]>(session.questionsJson, []);
        const nextQuestions = [...existingQuestions, question];
        await prisma.aiInterviewSession.update({
          where: { id: session.id },
          data: { questionsJson: JSON.stringify(nextQuestions) },
        });
        return NextResponse.json({ ok: true, questions: nextQuestions });
      }

      if (action === "CLIENT_END_CALL") {
        const questions = safeJsonParse<string[]>(session.questionsJson, []);
        const existingTranscript = safeJsonParse<InterviewTranscriptEntry[]>(
          session.transcriptJson,
          []
        );
        const { snapshot: dbRoom } = await readLiveSnapshotDb(token, "client");
        const nowIso = new Date().toISOString();

        const entries: InterviewTranscriptEntry[] = questions.map((q, idx) => {
          const saved = existingTranscript[idx];
          if (saved && saved.answer) {
            return {
              question: saved.question || q,
              answer: saved.answer,
              timestamp: saved.timestamp || nowIso,
            };
          }
          if (idx === dbRoom.activeQuestionIndex && dbRoom.liveDraftAnswer?.trim()) {
            return {
              question: q,
              answer: dbRoom.liveDraftAnswer.trim(),
              timestamp: nowIso,
            };
          }
          return {
            question: q,
            answer: "(No answer provided)",
            timestamp: nowIso,
          };
        });

        for (let i = questions.length; i < existingTranscript.length; i += 1) {
          entries.push(existingTranscript[i]);
        }

        const { enriched, overallScore, aiSummary } = evaluateInterviewTranscript(entries);
        const updated = await prisma.aiInterviewSession.update({
          where: { id: session.id },
          data: {
            status: "COMPLETED",
            transcriptJson: JSON.stringify(enriched),
            aiSummary,
            overallScore,
            completedAt: new Date(),
          },
        });
        return NextResponse.json({ ok: true, interview: updated, transcript: enriched });
      }

      if (action === "WEBRTC_SIGNAL") {
        const kind = body.kind as LiveSignal["kind"];
        if (!["offer", "answer", "ice", "renegotiate"].includes(kind)) {
          return NextResponse.json({ error: "Invalid signal kind." }, { status: 400 });
        }
        const signal = await pushLiveSignalDb(token, "client", kind, body.payload);
        return NextResponse.json({ ok: true, signal });
      }

      if (action === "AUDIO_CHUNK") {
        await pushLiveAudioChunkDb(token, "client", String(body.audioDataUrl || ""));
        return NextResponse.json({ ok: true });
      }

      return NextResponse.json({ ok: true });
    }

    // Candidate actions (strictly limited to assigned engineer)
    const engAuth = await authorizeAssignedEngineer(session.pipelineRequest.talentId);
    if (!engAuth.ok) {
      return NextResponse.json(
        { error: "Assigned engineer authorization required." },
        { status: 403 }
      );
    }
    if (action === "ENGINEER_START") {
      await touchEngineerPresenceDb(token, {
        activeQuestionIndex: typeof body.activeQuestionIndex === "number" ? body.activeQuestionIndex : 0,
        liveDraftAnswer: typeof body.liveDraftAnswer === "string" ? body.liveDraftAnswer : "",
        isVideoActive: typeof body.isVideoActive === "boolean" ? body.isVideoActive : undefined,
      });
      return NextResponse.json({ ok: true });
    }

    if (action === "ENGINEER_START_AI") {
      if (!canEngineerAttendInterview({ status: session.status, interviewMode: "AI" })) {
        return NextResponse.json(
          {
            error:
              "This AI interview has already been attended or marked Done and cannot be restarted.",
          },
          { status: 403 }
        );
      }
      if (!body.cameraOn || !body.voiceOn) {
        return NextResponse.json(
          { error: "Both Camera and Voice (Microphone) must be enabled before starting the AI interview." },
          { status: 400 }
        );
      }
      await markInterviewQuestionsStartedDb(token);
      if (session.status === "SCHEDULED") {
        await prisma.aiInterviewSession.update({
          where: { id: session.id },
          data: { status: "IN_PROGRESS" },
        });
      }
      await touchEngineerPresenceDb(token, {
        activeQuestionIndex: 0,
        liveDraftAnswer: "",
        isVideoActive: true,
      });
      const questions = safeJsonParse<string[]>(session.questionsJson, []);
      return NextResponse.json({
        ok: true,
        questionsStarted: true,
        status: "IN_PROGRESS",
        questions,
      });
    }

    if (action === "ENGINEER_ABANDON_AI") {
      if (session.status === "COMPLETED") {
        return NextResponse.json({ ok: true, status: "COMPLETED" });
      }
      const submittedTranscript = Array.isArray(body.transcript)
        ? (body.transcript as InterviewTranscriptEntry[])
        : safeJsonParse<InterviewTranscriptEntry[]>(session.transcriptJson, []);
      const questions = safeJsonParse<string[]>(session.questionsJson, []);
      const nowIso = new Date().toISOString();
      const entries: InterviewTranscriptEntry[] = questions.map((q, idx) => {
        const saved = submittedTranscript[idx];
        if (saved && saved.answer) {
          return {
            question: saved.question || q,
            answer: saved.answer,
            timestamp: saved.timestamp || nowIso,
          };
        }
        return {
          question: q,
          answer: "(Interview exited / left before answering this question)",
          timestamp: nowIso,
        };
      });
      const { enriched, overallScore, aiSummary } = evaluateInterviewTranscript(entries);
      const updated = await prisma.aiInterviewSession.update({
        where: { id: session.id },
        data: {
          status: "COMPLETED",
          transcriptJson: JSON.stringify(enriched),
          aiSummary: `${aiSummary} (Session closed upon exit/navigation)`,
          overallScore,
          completedAt: new Date(),
        },
      });
      await prisma.profileRequest.updateMany({
        where: { id: session.pipelineRequestId, stage: "APPROVED" },
        data: { stage: "INTERVIEW" },
      });
      return NextResponse.json({ ok: true, status: updated.status, interview: updated });
    }

    if (action === "SYNC_STATE") {
      await touchEngineerPresenceDb(token, {
        activeQuestionIndex: typeof body.activeQuestionIndex === "number" ? body.activeQuestionIndex : undefined,
        liveDraftAnswer: typeof body.liveDraftAnswer === "string" ? body.liveDraftAnswer : undefined,
        liveFrameDataUrl: typeof body.liveFrameDataUrl === "string" ? body.liveFrameDataUrl : null,
        isScreenSharing: typeof body.isScreenSharing === "boolean" ? body.isScreenSharing : undefined,
        isVideoActive: typeof body.isVideoActive === "boolean" ? body.isVideoActive : undefined,
      });
      if (Array.isArray(body.completedTranscript)) {
        await prisma.aiInterviewSession.update({
          where: { id: session.id },
          data: { transcriptJson: JSON.stringify(body.completedTranscript) },
        });
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "WEBRTC_SIGNAL") {
      const kind = body.kind as LiveSignal["kind"];
      if (!["offer", "answer", "ice", "renegotiate"].includes(kind)) {
        return NextResponse.json({ error: "Invalid signal kind." }, { status: 400 });
      }
      const signal = await pushLiveSignalDb(token, "candidate", kind, body.payload);
      return NextResponse.json({ ok: true, signal });
    }

    if (action === "AUDIO_CHUNK") {
      await pushLiveAudioChunkDb(token, "candidate", String(body.audioDataUrl || ""));
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Live interview signal error:", err);
    return NextResponse.json(
      {
        error:
          process.env.NODE_ENV !== "production" && err instanceof Error
            ? err.message
            : "Live interview sync failed.",
      },
      { status: 500 }
    );
  }
}


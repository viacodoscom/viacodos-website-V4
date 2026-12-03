// Real-time room hub backing WebRTC signaling, live draft transcript,
// live frame preview fallback, and live presence for AI Interview sessions
// (backed by database persistence for multi-instance serverless hosts like Vercel).
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

export interface LiveSignal {
  id: number;
  from: "candidate" | "client";
  kind: "offer" | "answer" | "ice" | "renegotiate";
  payload: unknown;
  createdAt: number;
}

export interface LiveAudioChunk {
  id: number;
  from: "candidate" | "client";
  dataUrl: string;
  createdAt: number;
}

export interface LiveInterviewState {
  token: string;
  clientId?: string;
  talentId?: string;
  questionsStarted: boolean;
  engineerJoinedAt: number | null;
  lastEngineerSeen: number;
  lastClientSeen: number;
  clientCoHostActive: boolean;
  isEngineerVideoActive: boolean;
  isEngineerScreenSharing: boolean;
  isClientVideoActive: boolean;
  isClientScreenSharing: boolean;
  activeQuestionIndex: number;
  liveDraftAnswer: string;
  liveFrameDataUrl: string | null;
  clientScreenFrameDataUrl: string | null;
  clientVideoFrameDataUrl: string | null;
  nextSignalId: number;
  signals: LiveSignal[];
  nextAudioId: number;
  audioChunks: LiveAudioChunk[];
}

const globalForLive = globalThis as unknown as {
  __vcLiveInterviews?: Map<string, LiveInterviewState>;
};

const roomMap = (globalForLive.__vcLiveInterviews ??= new Map<string, LiveInterviewState>());

const PRESENCE_TTL_MS = 8_000;
const SIGNAL_TTL_MS = 60_000;

export function getOrCreateLiveRoom(token: string): LiveInterviewState {
  let room = roomMap.get(token);
  if (!room) {
    room = {
      token,
      questionsStarted: false,
      engineerJoinedAt: null,
      lastEngineerSeen: 0,
      lastClientSeen: 0,
      clientCoHostActive: false,
      isEngineerVideoActive: false,
      isEngineerScreenSharing: false,
      isClientVideoActive: false,
      isClientScreenSharing: false,
      activeQuestionIndex: 0,
      liveDraftAnswer: "",
      liveFrameDataUrl: null,
      clientScreenFrameDataUrl: null,
      clientVideoFrameDataUrl: null,
      nextSignalId: 1,
      signals: [],
      nextAudioId: 1,
      audioChunks: [],
    };
    roomMap.set(token, room);
  }
  // Backfill properties for rooms created before HMR updates in dev mode
  if (typeof room.questionsStarted !== "boolean") room.questionsStarted = false;
  if (typeof room.clientCoHostActive !== "boolean") room.clientCoHostActive = false;
  if (typeof room.isEngineerVideoActive !== "boolean") room.isEngineerVideoActive = false;
  if (typeof room.isEngineerScreenSharing !== "boolean") room.isEngineerScreenSharing = false;
  if (typeof room.isClientVideoActive !== "boolean") room.isClientVideoActive = false;
  if (typeof room.isClientScreenSharing !== "boolean") room.isClientScreenSharing = false;
  if (typeof room.nextSignalId !== "number") room.nextSignalId = 1;
  if (!Array.isArray(room.signals)) room.signals = [];
  if (typeof room.nextAudioId !== "number") room.nextAudioId = 1;
  if (!Array.isArray(room.audioChunks)) room.audioChunks = [];

  const cutoff = Date.now() - SIGNAL_TTL_MS;
  if (room.signals.length > 0) {
    room.signals = room.signals.filter((s) => s.createdAt >= cutoff);
  }
  const audioCutoff = Date.now() - 12_000;
  if (room.audioChunks.length > 0) {
    room.audioChunks = room.audioChunks.filter((a) => a.createdAt >= audioCutoff);
  }
  return room;
}

export function setRoomClientId(token: string, clientId: string, talentId?: string): void {
  const room = getOrCreateLiveRoom(token);
  room.clientId = clientId;
  if (talentId) room.talentId = talentId;
}

export function getRoomClientId(token: string): string | undefined {
  return getOrCreateLiveRoom(token).clientId;
}

export function getRoomTalentId(token: string): string | undefined {
  return getOrCreateLiveRoom(token).talentId;
}

export function markInterviewQuestionsStarted(token: string): void {
  const room = getOrCreateLiveRoom(token);
  room.questionsStarted = true;
}

export function areInterviewQuestionsStarted(token: string): boolean {
  return getOrCreateLiveRoom(token).questionsStarted;
}

export function touchEngineerPresence(
  token: string,
  opts?: {
    activeQuestionIndex?: number;
    liveDraftAnswer?: string;
    liveFrameDataUrl?: string | null;
    isScreenSharing?: boolean;
    isVideoActive?: boolean;
  }
): LiveInterviewState {
  const room = getOrCreateLiveRoom(token);
  const now = Date.now();
  if (!room.engineerJoinedAt) room.engineerJoinedAt = now;
  room.lastEngineerSeen = now;
  if (typeof opts?.isScreenSharing === "boolean") {
    room.isEngineerScreenSharing = opts.isScreenSharing;
  }
  if (typeof opts?.isVideoActive === "boolean") {
    room.isEngineerVideoActive = opts.isVideoActive;
    if (!opts.isVideoActive) {
      room.liveFrameDataUrl = null;
    }
  }
  if (typeof opts?.activeQuestionIndex === "number" && opts.activeQuestionIndex >= 0) {
    room.activeQuestionIndex = opts.activeQuestionIndex;
  }
  if (typeof opts?.liveDraftAnswer === "string") {
    room.liveDraftAnswer = opts.liveDraftAnswer.slice(0, 6000);
  }
  if (
    opts?.liveFrameDataUrl &&
    typeof opts.liveFrameDataUrl === "string" &&
    /^data:image\/(webp|jpeg|png);base64,/i.test(opts.liveFrameDataUrl) &&
    opts.liveFrameDataUrl.length <= 260_000
  ) {
    room.liveFrameDataUrl = opts.liveFrameDataUrl;
  }
  return room;
}

export function touchClientPresence(
  token: string,
  coHostActive?: boolean,
  opts?: {
    isScreenSharing?: boolean;
    screenFrameDataUrl?: string | null;
    isVideoActive?: boolean;
    videoFrameDataUrl?: string | null;
  }
): LiveInterviewState {
  const room = getOrCreateLiveRoom(token);
  room.lastClientSeen = Date.now();
  if (typeof coHostActive === "boolean") {
    room.clientCoHostActive = coHostActive;
  }
  if (typeof opts?.isVideoActive === "boolean") {
    room.isClientVideoActive = opts.isVideoActive;
    if (!opts.isVideoActive) {
      room.clientVideoFrameDataUrl = null;
    }
  }
  if (typeof opts?.isScreenSharing === "boolean") {
    room.isClientScreenSharing = opts.isScreenSharing;
    if (!opts.isScreenSharing) {
      room.clientScreenFrameDataUrl = null;
    }
  }
  if (
    opts?.screenFrameDataUrl &&
    typeof opts.screenFrameDataUrl === "string" &&
    /^data:image\/(webp|jpeg|png);base64,/i.test(opts.screenFrameDataUrl) &&
    opts.screenFrameDataUrl.length <= 260_000
  ) {
    room.clientScreenFrameDataUrl = opts.screenFrameDataUrl;
  }
  if (
    opts?.videoFrameDataUrl &&
    typeof opts.videoFrameDataUrl === "string" &&
    /^data:image\/(webp|jpeg|png);base64,/i.test(opts.videoFrameDataUrl) &&
    opts.videoFrameDataUrl.length <= 260_000
  ) {
    room.clientVideoFrameDataUrl = opts.videoFrameDataUrl;
  }
  return room;
}

export function pushLiveSignal(
  token: string,
  from: "candidate" | "client",
  kind: LiveSignal["kind"],
  payload: unknown
): LiveSignal {
  const room = getOrCreateLiveRoom(token);
  const sig: LiveSignal = {
    id: room.nextSignalId++,
    from,
    kind,
    payload,
    createdAt: Date.now(),
  };
  room.signals.push(sig);
  return sig;
}

export function pushLiveAudioChunk(
  token: string,
  from: "candidate" | "client",
  dataUrl: string
): LiveAudioChunk | null {
  if (
    typeof dataUrl !== "string" ||
    !/^data:audio\/[a-z0-9.+-]+(?:;[^,]*)?;base64,/i.test(dataUrl) ||
    dataUrl.length > 180_000
  ) {
    return null;
  }
  const room = getOrCreateLiveRoom(token);
  const chunk: LiveAudioChunk = {
    id: room.nextAudioId++,
    from,
    dataUrl,
    createdAt: Date.now(),
  };
  room.audioChunks.push(chunk);
  if (room.audioChunks.length > 30) {
    room.audioChunks = room.audioChunks.slice(-30);
  }
  return chunk;
}

export function readLiveSnapshot(
  token: string,
  forRole: "candidate" | "client",
  sinceSignalId = 0,
  sinceAudioId = 0
) {
  const room = getOrCreateLiveRoom(token);
  const now = Date.now();
  const isEngineerOnline = now - room.lastEngineerSeen <= PRESENCE_TTL_MS;
  const isClientWatching = now - room.lastClientSeen <= PRESENCE_TTL_MS;
  const signals = room.signals.filter(
    (s) => s.id > sinceSignalId && s.from !== forRole
  );
  const audioChunks = room.audioChunks.filter(
    (a) => a.id > sinceAudioId && a.from !== forRole
  );

  return {
    isEngineerOnline,
    isClientWatching,
    clientCoHostActive: isClientWatching && room.clientCoHostActive,
    isEngineerVideoActive: isEngineerOnline && room.isEngineerVideoActive,
    isEngineerScreenSharing: isEngineerOnline && room.isEngineerScreenSharing,
    isClientVideoActive: isClientWatching && room.isClientVideoActive,
    isClientScreenSharing: isClientWatching && room.isClientScreenSharing,
    activeQuestionIndex: room.activeQuestionIndex,
    liveDraftAnswer: forRole === "client" ? room.liveDraftAnswer : undefined,
    liveFrameDataUrl:
      forRole === "client" && isEngineerOnline && room.isEngineerVideoActive
        ? room.liveFrameDataUrl
        : null,
    clientScreenFrameDataUrl:
      forRole === "candidate" && isClientWatching && room.isClientScreenSharing
        ? room.clientScreenFrameDataUrl
        : null,
    clientVideoFrameDataUrl:
      forRole === "candidate" && isClientWatching && room.isClientVideoActive
        ? room.clientVideoFrameDataUrl
        : null,
    signals,
    audioChunks,
  };
}

/**
 * Single-attempt interview policy for engineers:
 * - Completed (Done) interviews cannot be re-attended.
 * - AI interviews already IN_PROGRESS (started, then left/back-button pressed) cannot be restarted.
 * - Scheduled interviews (and ongoing Live calls while not COMPLETED) remain accessible.
 */
export { canEngineerAttendInterview } from "@/lib/interview-policy";

const globalForLiveDb = globalThis as unknown as {
  __vcLiveInterviewDbReady?: Promise<void>;
};

async function initLiveInterviewTables(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "LiveInterviewRoomDb" (
      "token" TEXT NOT NULL PRIMARY KEY,
      "questionsStarted" INTEGER NOT NULL DEFAULT 0,
      "lastEngineerSeen" TEXT,
      "lastClientSeen" TEXT,
      "clientCoHostActive" INTEGER NOT NULL DEFAULT 0,
      "isEngineerVideoActive" INTEGER NOT NULL DEFAULT 0,
      "isEngineerScreenSharing" INTEGER NOT NULL DEFAULT 0,
      "isClientVideoActive" INTEGER NOT NULL DEFAULT 0,
      "isClientScreenSharing" INTEGER NOT NULL DEFAULT 0,
      "activeQuestionIndex" INTEGER NOT NULL DEFAULT 0,
      "liveDraftAnswer" TEXT NOT NULL DEFAULT '',
      "liveFrameDataUrl" TEXT,
      "clientScreenFrameDataUrl" TEXT,
      "clientVideoFrameDataUrl" TEXT,
      "updatedAt" TEXT NOT NULL
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "LiveInterviewSignalDb" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "token" TEXT NOT NULL,
      "seq" INTEGER NOT NULL,
      "fromRole" TEXT NOT NULL,
      "kind" TEXT NOT NULL,
      "payloadJson" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "LiveInterviewAudioDb" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "token" TEXT NOT NULL,
      "seq" INTEGER NOT NULL,
      "fromRole" TEXT NOT NULL,
      "dataUrl" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    )
  `);
}

export async function ensureLiveInterviewSchema(): Promise<void> {
  if (!globalForLiveDb.__vcLiveInterviewDbReady) {
    globalForLiveDb.__vcLiveInterviewDbReady = initLiveInterviewTables().catch((err) => {
      globalForLiveDb.__vcLiveInterviewDbReady = undefined;
      throw err;
    });
  }
  await globalForLiveDb.__vcLiveInterviewDbReady;
}

async function ensureLiveInterviewRowDb(token: string): Promise<void> {
  await ensureLiveInterviewSchema();
  const nowIso = new Date().toISOString();
  const rows = await prisma.$queryRaw<Array<{ token: string }>>`
    SELECT "token" FROM "LiveInterviewRoomDb" WHERE "token" = ${token} LIMIT 1
  `;
  if (rows.length === 0) {
    try {
      await prisma.$executeRaw`
        INSERT INTO "LiveInterviewRoomDb" ("token", "updatedAt")
        VALUES (${token}, ${nowIso})
      `;
    } catch {
      // Concurrent insert already succeeded
    }
  }
}

export async function markInterviewQuestionsStartedDb(token: string): Promise<void> {
  markInterviewQuestionsStarted(token);
  await ensureLiveInterviewRowDb(token);
  const nowIso = new Date().toISOString();
  await prisma.$executeRaw`
    UPDATE "LiveInterviewRoomDb"
    SET "questionsStarted" = ${1}, "updatedAt" = ${nowIso}
    WHERE "token" = ${token}
  `;
}

export async function touchEngineerPresenceDb(
  token: string,
  opts?: {
    activeQuestionIndex?: number;
    liveDraftAnswer?: string;
    liveFrameDataUrl?: string | null;
    isScreenSharing?: boolean;
    isVideoActive?: boolean;
  }
): Promise<void> {
  touchEngineerPresence(token, opts);
  await ensureLiveInterviewRowDb(token);
  const nowIso = new Date().toISOString();

  const existingRows = await prisma.$queryRaw<
    Array<{
      isEngineerVideoActive: number;
      isEngineerScreenSharing: number;
      activeQuestionIndex: number;
      liveDraftAnswer: string;
      liveFrameDataUrl: string | null;
    }>
  >`
    SELECT "isEngineerVideoActive", "isEngineerScreenSharing", "activeQuestionIndex", "liveDraftAnswer", "liveFrameDataUrl"
    FROM "LiveInterviewRoomDb" WHERE "token" = ${token} LIMIT 1
  `;
  const cur = existingRows[0];
  const isVideo =
    typeof opts?.isVideoActive === "boolean"
      ? opts.isVideoActive
        ? 1
        : 0
      : (cur?.isEngineerVideoActive ?? 0);
  const isScreen =
    typeof opts?.isScreenSharing === "boolean"
      ? opts.isScreenSharing
        ? 1
        : 0
      : (cur?.isEngineerScreenSharing ?? 0);
  const qIdx =
    typeof opts?.activeQuestionIndex === "number" && opts.activeQuestionIndex >= 0
      ? opts.activeQuestionIndex
      : (cur?.activeQuestionIndex ?? 0);
  const draft =
    typeof opts?.liveDraftAnswer === "string"
      ? opts.liveDraftAnswer.slice(0, 6000)
      : (cur?.liveDraftAnswer ?? "");
  let frame = cur?.liveFrameDataUrl ?? null;
  if (opts?.isVideoActive === false) frame = null;
  if (
    opts?.liveFrameDataUrl &&
    typeof opts.liveFrameDataUrl === "string" &&
    /^data:image\/(webp|jpeg|png);base64,/i.test(opts.liveFrameDataUrl) &&
    opts.liveFrameDataUrl.length <= 260_000
  ) {
    frame = opts.liveFrameDataUrl;
  }

  await prisma.$executeRaw`
    UPDATE "LiveInterviewRoomDb"
    SET "lastEngineerSeen" = ${nowIso},
        "isEngineerVideoActive" = ${isVideo},
        "isEngineerScreenSharing" = ${isScreen},
        "activeQuestionIndex" = ${qIdx},
        "liveDraftAnswer" = ${draft},
        "liveFrameDataUrl" = ${frame},
        "updatedAt" = ${nowIso}
    WHERE "token" = ${token}
  `;
}

export async function touchClientPresenceDb(
  token: string,
  coHostActive?: boolean,
  opts?: {
    isScreenSharing?: boolean;
    screenFrameDataUrl?: string | null;
    isVideoActive?: boolean;
    videoFrameDataUrl?: string | null;
  }
): Promise<void> {
  touchClientPresence(token, coHostActive, opts);
  await ensureLiveInterviewRowDb(token);
  const nowIso = new Date().toISOString();

  const existingRows = await prisma.$queryRaw<
    Array<{
      clientCoHostActive: number;
      isClientVideoActive: number;
      isClientScreenSharing: number;
      clientScreenFrameDataUrl: string | null;
      clientVideoFrameDataUrl: string | null;
    }>
  >`
    SELECT "clientCoHostActive", "isClientVideoActive", "isClientScreenSharing", "clientScreenFrameDataUrl", "clientVideoFrameDataUrl"
    FROM "LiveInterviewRoomDb" WHERE "token" = ${token} LIMIT 1
  `;
  const cur = existingRows[0];
  const coHost =
    typeof coHostActive === "boolean"
      ? coHostActive
        ? 1
        : 0
      : (cur?.clientCoHostActive ?? 0);
  const isVideo =
    typeof opts?.isVideoActive === "boolean"
      ? opts.isVideoActive
        ? 1
        : 0
      : (cur?.isClientVideoActive ?? 0);
  const isScreen =
    typeof opts?.isScreenSharing === "boolean"
      ? opts.isScreenSharing
        ? 1
        : 0
      : (cur?.isClientScreenSharing ?? 0);

  let videoFrame = cur?.clientVideoFrameDataUrl ?? null;
  if (opts?.isVideoActive === false) videoFrame = null;
  if (
    opts?.videoFrameDataUrl &&
    typeof opts.videoFrameDataUrl === "string" &&
    /^data:image\/(webp|jpeg|png);base64,/i.test(opts.videoFrameDataUrl) &&
    opts.videoFrameDataUrl.length <= 260_000
  ) {
    videoFrame = opts.videoFrameDataUrl;
  }

  let screenFrame = cur?.clientScreenFrameDataUrl ?? null;
  if (opts?.isScreenSharing === false) screenFrame = null;
  if (
    opts?.screenFrameDataUrl &&
    typeof opts.screenFrameDataUrl === "string" &&
    /^data:image\/(webp|jpeg|png);base64,/i.test(opts.screenFrameDataUrl) &&
    opts.screenFrameDataUrl.length <= 260_000
  ) {
    screenFrame = opts.screenFrameDataUrl;
  }

  await prisma.$executeRaw`
    UPDATE "LiveInterviewRoomDb"
    SET "lastClientSeen" = ${nowIso},
        "clientCoHostActive" = ${coHost},
        "isClientVideoActive" = ${isVideo},
        "isClientScreenSharing" = ${isScreen},
        "clientVideoFrameDataUrl" = ${videoFrame},
        "clientScreenFrameDataUrl" = ${screenFrame},
        "updatedAt" = ${nowIso}
    WHERE "token" = ${token}
  `;
}

export async function pushLiveSignalDb(
  token: string,
  from: "candidate" | "client",
  kind: LiveSignal["kind"],
  payload: unknown
): Promise<LiveSignal> {
  await ensureLiveInterviewSchema();
  const seqRows = await prisma.$queryRaw<Array<{ maxSeq: number | bigint | null }>>`
    SELECT COALESCE(MAX("seq"), 0) AS "maxSeq" FROM "LiveInterviewSignalDb" WHERE "token" = ${token}
  `;
  const nextSeq = Number(seqRows[0]?.maxSeq ?? 0) + 1;
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const id = `${token}:${nextSeq}:${crypto.randomBytes(4).toString("hex")}`;
  await prisma.$executeRaw`
    INSERT INTO "LiveInterviewSignalDb" ("id", "token", "seq", "fromRole", "kind", "payloadJson", "createdAt")
    VALUES (${id}, ${token}, ${nextSeq}, ${from}, ${kind}, ${JSON.stringify(payload ?? null)}, ${nowIso})
  `;
  return { id: nextSeq, from, kind, payload, createdAt: now };
}

export async function pushLiveAudioChunkDb(
  token: string,
  from: "candidate" | "client",
  dataUrl: string
): Promise<LiveAudioChunk | null> {
  if (
    typeof dataUrl !== "string" ||
    !/^data:audio\/[a-z0-9.+-]+(?:;[^,]*)?;base64,/i.test(dataUrl) ||
    dataUrl.length > 180_000
  ) {
    return null;
  }
  await ensureLiveInterviewSchema();
  const seqRows = await prisma.$queryRaw<Array<{ maxSeq: number | bigint | null }>>`
    SELECT COALESCE(MAX("seq"), 0) AS "maxSeq" FROM "LiveInterviewAudioDb" WHERE "token" = ${token}
  `;
  const nextSeq = Number(seqRows[0]?.maxSeq ?? 0) + 1;
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const id = `${token}:${nextSeq}:${crypto.randomBytes(4).toString("hex")}`;
  await prisma.$executeRaw`
    INSERT INTO "LiveInterviewAudioDb" ("id", "token", "seq", "fromRole", "dataUrl", "createdAt")
    VALUES (${id}, ${token}, ${nextSeq}, ${from}, ${dataUrl}, ${nowIso})
  `;
  const cutoffIso = new Date(now - 20_000).toISOString();
  void prisma.$executeRaw`
    DELETE FROM "LiveInterviewAudioDb" WHERE "token" = ${token} AND "createdAt" < ${cutoffIso} AND "seq" < ${nextSeq}
  `.catch(() => {});
  return { id: nextSeq, from, dataUrl, createdAt: now };
}

export async function readLiveSnapshotDb(
  token: string,
  forRole: "candidate" | "client",
  sinceSignalId = 0,
  sinceAudioId = 0
) {
  await ensureLiveInterviewSchema();
  const now = Date.now();
  const sigCutoffIso = new Date(now - SIGNAL_TTL_MS).toISOString();
  const audCutoffIso = new Date(now - 20_000).toISOString();

  const [roomRows, sigRows, audRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        questionsStarted: number;
        lastEngineerSeen: string | null;
        lastClientSeen: string | null;
        clientCoHostActive: number;
        isEngineerVideoActive: number;
        isEngineerScreenSharing: number;
        isClientVideoActive: number;
        isClientScreenSharing: number;
        activeQuestionIndex: number;
        liveDraftAnswer: string;
        liveFrameDataUrl: string | null;
        clientScreenFrameDataUrl: string | null;
        clientVideoFrameDataUrl: string | null;
      }>
    >`
      SELECT "questionsStarted", "lastEngineerSeen", "lastClientSeen", "clientCoHostActive",
             "isEngineerVideoActive", "isEngineerScreenSharing", "isClientVideoActive", "isClientScreenSharing",
             "activeQuestionIndex", "liveDraftAnswer", "liveFrameDataUrl", "clientScreenFrameDataUrl", "clientVideoFrameDataUrl"
      FROM "LiveInterviewRoomDb" WHERE "token" = ${token} LIMIT 1
    `,
    prisma.$queryRaw<Array<{ seq: number; fromRole: string; kind: string; payloadJson: string; createdAt: string }>>`
      SELECT "seq", "fromRole", "kind", "payloadJson", "createdAt"
      FROM "LiveInterviewSignalDb"
      WHERE "token" = ${token} AND "seq" > ${sinceSignalId} AND "fromRole" != ${forRole} AND "createdAt" >= ${sigCutoffIso}
      ORDER BY "seq" ASC
    `,
    prisma.$queryRaw<Array<{ seq: number; fromRole: string; dataUrl: string; createdAt: string }>>`
      SELECT "seq", "fromRole", "dataUrl", "createdAt"
      FROM "LiveInterviewAudioDb"
      WHERE "token" = ${token} AND "seq" > ${sinceAudioId} AND "fromRole" != ${forRole} AND "createdAt" >= ${audCutoffIso}
      ORDER BY "seq" ASC
    `,
  ]);

  const r = roomRows[0];
  const engSeenMs = r?.lastEngineerSeen ? Date.parse(r.lastEngineerSeen) : 0;
  const cliSeenMs = r?.lastClientSeen ? Date.parse(r.lastClientSeen) : 0;
  const isEngineerOnline = Boolean(engSeenMs && now - engSeenMs <= PRESENCE_TTL_MS);
  const isClientWatching = Boolean(cliSeenMs && now - cliSeenMs <= PRESENCE_TTL_MS);

  return {
    questionsStarted: Boolean(r?.questionsStarted),
    liveDraftAnswerFromDb: r?.liveDraftAnswer ?? "",
    snapshot: {
      isEngineerOnline,
      isClientWatching,
      clientCoHostActive: Boolean(isClientWatching && r?.clientCoHostActive),
      isEngineerVideoActive: Boolean(isEngineerOnline && r?.isEngineerVideoActive),
      isEngineerScreenSharing: Boolean(isEngineerOnline && r?.isEngineerScreenSharing),
      isClientVideoActive: Boolean(isClientWatching && r?.isClientVideoActive),
      isClientScreenSharing: Boolean(isClientWatching && r?.isClientScreenSharing),
      activeQuestionIndex: Number(r?.activeQuestionIndex ?? 0),
      liveDraftAnswer: forRole === "client" ? (r?.liveDraftAnswer ?? "") : undefined,
      liveFrameDataUrl:
        forRole === "client" && isEngineerOnline && r?.isEngineerVideoActive
          ? r.liveFrameDataUrl
          : null,
      clientScreenFrameDataUrl:
        forRole === "candidate" && isClientWatching && r?.isClientScreenSharing
          ? r.clientScreenFrameDataUrl
          : null,
      clientVideoFrameDataUrl:
        forRole === "candidate" && isClientWatching && r?.isClientVideoActive
          ? r.clientVideoFrameDataUrl
          : null,
      signals: sigRows.map((s) => {
        let payload: unknown = null;
        try {
          payload = JSON.parse(s.payloadJson);
        } catch {
          payload = null;
        }
        return {
          id: Number(s.seq),
          from: s.fromRole as "candidate" | "client",
          kind: s.kind as LiveSignal["kind"],
          payload,
          createdAt: Date.parse(s.createdAt) || now,
        };
      }),
      audioChunks: audRows.map((a) => ({
        id: Number(a.seq),
        from: a.fromRole as "candidate" | "client",
        dataUrl: a.dataUrl,
        createdAt: Date.parse(a.createdAt) || now,
      })),
    },
  };
}


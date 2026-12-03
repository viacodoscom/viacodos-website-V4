import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

export type PortalActorRole = "manager" | "client" | "engineer";

export interface ManagementMessageRow {
  id: string;
  channelType: string; // CLIENT_MANAGER | ENGINEER_MANAGER | MEETING_CHAT
  roomCode: string | null;
  clientId: string;
  talentId?: string | null;
  senderRole: string; // manager | client | engineer
  senderName: string;
  body: string;
  createdAt: string;
}

export interface ManagementPortalRoomRow {
  id: string;
  roomCode: string;
  title: string;
  targetRole: string; // CLIENT | ENGINEER
  clientId: string;
  allowedClientIdsJson?: string | null;
  talentId: string | null;
  pipelineRequestId: string | null;
  profileCode: string | null;
  scheduledSlot: string;
  timezone: string;
  meetingPlatform?: string | null;
  externalMeetingUrl?: string | null;
  externalMeetingId?: string | null;
  externalMeetingPassword?: string | null;
  status: string;
  createdBy: string;
  createdAt: string;
}

const globalForMgmt = globalThis as unknown as {
  __vcManagementSchemaV2Ready?: Promise<void>;
  __vcLiveMeetingRooms?: Map<string, LiveMeetingRoomState>;
};

export interface LiveMeetingParticipantMedia {
  role: PortalActorRole;
  name: string;
  lastSeen: number;
  isVideoActive: boolean;
  isScreenSharing: boolean;
  frameDataUrl: string | null;
  screenDataUrl: string | null;
  e2eePublicKey: Record<string, unknown> | null;
  e2eeKeyId: string | null;
}

export interface LiveMeetingWrappedKeyEntry {
  fromSessionKey: string;
  fromKeyId: string;
  fromPubJwk: Record<string, unknown>;
  iv: string;
  wk: string;
  updatedAt: number;
}

export interface LiveMeetingAudioChunk {
  id: number;
  fromRole: PortalActorRole;
  fromSessionKey: string;
  dataUrl: string;
  createdAt: number;
}

export interface LiveMeetingRoomState {
  roomCode: string;
  participants: Record<string, LiveMeetingParticipantMedia>;
  wrappedKeys: Record<string, Record<string, LiveMeetingWrappedKeyEntry>>;
  nextAudioId: number;
  audioChunks: LiveMeetingAudioChunk[];
}

async function initManagementTables(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ManagementThreadMessage" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "channelType" TEXT NOT NULL DEFAULT 'CLIENT_MANAGER',
      "roomCode" TEXT,
      "clientId" TEXT NOT NULL,
      "talentId" TEXT,
      "senderRole" TEXT NOT NULL,
      "senderName" TEXT NOT NULL,
      "body" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    )
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ManagementPortalRoom" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "roomCode" TEXT NOT NULL UNIQUE,
      "title" TEXT NOT NULL,
      "targetRole" TEXT NOT NULL DEFAULT 'CLIENT',
      "clientId" TEXT NOT NULL,
      "allowedClientIdsJson" TEXT,
      "talentId" TEXT,
      "pipelineRequestId" TEXT,
      "profileCode" TEXT,
      "scheduledSlot" TEXT NOT NULL,
      "timezone" TEXT NOT NULL DEFAULT 'UTC',
      "externalMeetingUrl" TEXT,
      "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
      "createdBy" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    )
  `);

  // Safe incremental column migrations for existing databases
  const msgCols = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
    `PRAGMA table_info("ManagementThreadMessage")`
  );
  if (!msgCols.some((c) => c.name === "talentId")) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "ManagementThreadMessage" ADD COLUMN "talentId" TEXT`
    );
  }

  const roomCols = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
    `PRAGMA table_info("ManagementPortalRoom")`
  );
  if (!roomCols.some((c) => c.name === "targetRole")) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "ManagementPortalRoom" ADD COLUMN "targetRole" TEXT NOT NULL DEFAULT 'CLIENT'`
    );
  }
  if (!roomCols.some((c) => c.name === "talentId")) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "ManagementPortalRoom" ADD COLUMN "talentId" TEXT`
    );
  }
  if (!roomCols.some((c) => c.name === "allowedClientIdsJson")) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "ManagementPortalRoom" ADD COLUMN "allowedClientIdsJson" TEXT`
    );
  }
  if (!roomCols.some((c) => c.name === "externalMeetingUrl")) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "ManagementPortalRoom" ADD COLUMN "externalMeetingUrl" TEXT`
    );
  }
  if (!roomCols.some((c) => c.name === "meetingPlatform")) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "ManagementPortalRoom" ADD COLUMN "meetingPlatform" TEXT`
    );
  }
  if (!roomCols.some((c) => c.name === "externalMeetingId")) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "ManagementPortalRoom" ADD COLUMN "externalMeetingId" TEXT`
    );
  }
  if (!roomCols.some((c) => c.name === "externalMeetingPassword")) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "ManagementPortalRoom" ADD COLUMN "externalMeetingPassword" TEXT`
    );
  }

  const presenceCols = await prisma.$queryRawUnsafe<Array<{ name: string; type: string }>>(
    `PRAGMA table_info("LiveMeetingPresence")`
  );
  const lastSeenCol = presenceCols.find((c) => c.name === "lastSeen");
  if (lastSeenCol && lastSeenCol.type.toUpperCase() !== "TEXT") {
    await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "LiveMeetingPresence"`);
  }

  await Promise.all([
    prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "LiveMeetingPresence" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "roomCode" TEXT NOT NULL,
        "sessionKey" TEXT NOT NULL,
        "role" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "isVideoActive" INTEGER NOT NULL DEFAULT 0,
        "isScreenSharing" INTEGER NOT NULL DEFAULT 0,
        "frameDataUrl" TEXT,
        "screenDataUrl" TEXT,
        "e2eePublicKeyJson" TEXT,
        "e2eeKeyId" TEXT,
        "lastSeen" TEXT NOT NULL
      )
    `),
    prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "LiveMeetingRoomTicket" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "tokenHash" TEXT NOT NULL UNIQUE,
        "roomCode" TEXT NOT NULL,
        "sessionKey" TEXT NOT NULL,
        "role" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "email" TEXT NOT NULL,
        "clientId" TEXT NOT NULL,
        "expiresAt" TEXT NOT NULL,
        "createdAt" TEXT NOT NULL
      )
    `),
    prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "LiveMeetingWrappedKey" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "roomCode" TEXT NOT NULL,
        "targetSessionKey" TEXT NOT NULL,
        "fromSessionKey" TEXT NOT NULL,
        "fromKeyId" TEXT NOT NULL,
        "fromPubJwkJson" TEXT NOT NULL,
        "iv" TEXT NOT NULL,
        "wk" TEXT NOT NULL,
        "updatedAt" TEXT NOT NULL
      )
    `),
    prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "LiveMeetingAudioChunk" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "roomCode" TEXT NOT NULL,
        "seq" INTEGER NOT NULL,
        "fromRole" TEXT NOT NULL,
        "fromSessionKey" TEXT NOT NULL,
        "dataUrl" TEXT NOT NULL,
        "createdAt" TEXT NOT NULL
      )
    `),
    prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "ManagementMeetingMeta" (
        "meetingId" TEXT NOT NULL PRIMARY KEY,
        "meetingPlatform" TEXT,
        "externalMeetingUrl" TEXT,
        "externalMeetingId" TEXT,
        "externalMeetingPassword" TEXT,
        "updatedAt" TEXT NOT NULL
      )
    `),
  ]);
}

export interface ManagementMeetingMetaRow {
  meetingId: string;
  meetingPlatform: string | null;
  externalMeetingUrl: string | null;
  externalMeetingId: string | null;
  externalMeetingPassword: string | null;
  updatedAt: string;
}

export async function ensureManagementSchema(): Promise<void> {
  const g = globalThis as unknown as { __vcManagementSchemaV7Ready?: Promise<void> };
  if (!g.__vcManagementSchemaV7Ready) {
    g.__vcManagementSchemaV7Ready = initManagementTables().catch((err) => {
      g.__vcManagementSchemaV7Ready = undefined;
      throw err;
    });
  }
  await g.__vcManagementSchemaV7Ready;
}

export async function upsertManagementMeetingMeta(input: {
  meetingId: string;
  meetingPlatform?: string | null;
  externalMeetingUrl?: string | null;
  externalMeetingId?: string | null;
  externalMeetingPassword?: string | null;
}): Promise<void> {
  await ensureManagementSchema();
  const now = new Date().toISOString();
  const existing = await prisma.$queryRaw<ManagementMeetingMetaRow[]>`
    SELECT * FROM "ManagementMeetingMeta" WHERE "meetingId" = ${input.meetingId} LIMIT 1
  `;
  if (existing[0]) {
    await prisma.$executeRaw`
      UPDATE "ManagementMeetingMeta"
      SET "meetingPlatform" = ${input.meetingPlatform ?? null},
          "externalMeetingUrl" = ${input.externalMeetingUrl ?? null},
          "externalMeetingId" = ${input.externalMeetingId ?? null},
          "externalMeetingPassword" = ${input.externalMeetingPassword ?? null},
          "updatedAt" = ${now}
      WHERE "meetingId" = ${input.meetingId}
    `;
  } else {
    await prisma.$executeRaw`
      INSERT INTO "ManagementMeetingMeta" (
        "meetingId", "meetingPlatform", "externalMeetingUrl", "externalMeetingId", "externalMeetingPassword", "updatedAt"
      ) VALUES (
        ${input.meetingId},
        ${input.meetingPlatform ?? null},
        ${input.externalMeetingUrl ?? null},
        ${input.externalMeetingId ?? null},
        ${input.externalMeetingPassword ?? null},
        ${now}
      )
    `;
  }
}

export async function listManagementMeetingMetaMap(
  meetingIds: string[]
): Promise<Map<string, ManagementMeetingMetaRow>> {
  const map = new Map<string, ManagementMeetingMetaRow>();
  if (meetingIds.length === 0) return map;
  await ensureManagementSchema();
  const all = await prisma.$queryRaw<ManagementMeetingMetaRow[]>`
    SELECT * FROM "ManagementMeetingMeta" ORDER BY "updatedAt" DESC LIMIT 300
  `;
  const wanted = new Set(meetingIds);
  for (const row of all) {
    if (wanted.has(row.meetingId)) {
      map.set(row.meetingId, row);
    }
  }
  return map;
}

export async function listManagerMessagesForClient(
  clientId: string
): Promise<ManagementMessageRow[]> {
  await ensureManagementSchema();
  return prisma.$queryRaw<ManagementMessageRow[]>`
    SELECT * FROM "ManagementThreadMessage"
    WHERE "channelType" = 'CLIENT_MANAGER' AND "clientId" = ${clientId}
    ORDER BY "createdAt" ASC
    LIMIT 200
  `;
}

export async function listManagerMessagesForEngineer(
  talentId: string
): Promise<ManagementMessageRow[]> {
  await ensureManagementSchema();
  return prisma.$queryRaw<ManagementMessageRow[]>`
    SELECT * FROM "ManagementThreadMessage"
    WHERE "channelType" = 'ENGINEER_MANAGER' AND "talentId" = ${talentId}
    ORDER BY "createdAt" ASC
    LIMIT 200
  `;
}

export async function listAllManagerMessages(): Promise<ManagementMessageRow[]> {
  await ensureManagementSchema();
  return prisma.$queryRaw<ManagementMessageRow[]>`
    SELECT * FROM "ManagementThreadMessage"
    WHERE "channelType" = 'CLIENT_MANAGER'
    ORDER BY "createdAt" ASC
    LIMIT 500
  `;
}

export async function listAllEngineerManagerMessages(): Promise<ManagementMessageRow[]> {
  await ensureManagementSchema();
  return prisma.$queryRaw<ManagementMessageRow[]>`
    SELECT * FROM "ManagementThreadMessage"
    WHERE "channelType" = 'ENGINEER_MANAGER'
    ORDER BY "createdAt" ASC
    LIMIT 500
  `;
}

export async function listMeetingChatMessages(
  roomCode: string
): Promise<ManagementMessageRow[]> {
  await ensureManagementSchema();
  return prisma.$queryRaw<ManagementMessageRow[]>`
    SELECT * FROM "ManagementThreadMessage"
    WHERE "channelType" = 'MEETING_CHAT' AND "roomCode" = ${roomCode}
    ORDER BY "createdAt" ASC
    LIMIT 250
  `;
}

export async function createManagementMessage(input: {
  channelType: "CLIENT_MANAGER" | "ENGINEER_MANAGER" | "MEETING_CHAT";
  roomCode?: string | null;
  clientId?: string;
  talentId?: string | null;
  senderRole: PortalActorRole;
  senderName: string;
  body: string;
}): Promise<ManagementMessageRow> {
  await ensureManagementSchema();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await prisma.$executeRaw`
    INSERT INTO "ManagementThreadMessage" ("id", "channelType", "roomCode", "clientId", "talentId", "senderRole", "senderName", "body", "createdAt")
    VALUES (
      ${id},
      ${input.channelType},
      ${input.roomCode ?? null},
      ${input.clientId ?? ""},
      ${input.talentId ?? null},
      ${input.senderRole},
      ${input.senderName},
      ${input.body},
      ${now}
    )
  `;

  const created = await prisma.$queryRaw<ManagementMessageRow[]>`
    SELECT * FROM "ManagementThreadMessage" WHERE "id" = ${id} LIMIT 1
  `;
  return created[0];
}

export function parseAllowedClientIds(row: {
  clientId?: string | null;
  allowedClientIdsJson?: string | null;
}): string[] {
  const ids = new Set<string>();
  if (row.clientId && row.clientId.trim()) {
    ids.add(row.clientId.trim());
  }
  if (row.allowedClientIdsJson) {
    try {
      const parsed = JSON.parse(row.allowedClientIdsJson);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const clean = String(item || "").trim();
          if (clean) ids.add(clean);
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }
  return Array.from(ids);
}

export async function updateManagementPortalRoomSchedule(
  roomCode: string,
  scheduledSlot: string,
  timezone: string
): Promise<void> {
  await ensureManagementSchema();
  await prisma.$executeRaw`
    UPDATE "ManagementPortalRoom"
    SET "scheduledSlot" = ${scheduledSlot},
        "timezone" = ${timezone}
    WHERE "roomCode" = ${roomCode}
  `;
}

export async function createManagementPortalRoom(input: {
  title: string;
  targetRole?: "CLIENT" | "ENGINEER";
  clientId?: string;
  allowedClientIds?: string[];
  talentId?: string | null;
  pipelineRequestId?: string | null;
  profileCode?: string | null;
  scheduledSlot: string;
  timezone?: string;
  meetingPlatform?: string | null;
  externalMeetingUrl?: string | null;
  externalMeetingId?: string | null;
  externalMeetingPassword?: string | null;
  createdBy: string;
}): Promise<ManagementPortalRoomRow> {
  await ensureManagementSchema();
  const id = crypto.randomUUID();
  const externalUrl = input.externalMeetingUrl ? input.externalMeetingUrl.trim() : null;
  const meetingPlatform = input.meetingPlatform ? input.meetingPlatform.trim() : null;
  const externalMeetingId = input.externalMeetingId ? input.externalMeetingId.trim() : null;
  const externalMeetingPassword = input.externalMeetingPassword
    ? input.externalMeetingPassword.trim()
    : null;
  const roomCode = `${externalUrl ? "ext" : "mgmt"}-${crypto.randomBytes(4).toString("hex")}`;
  const now = new Date().toISOString();
  const uniqueClients = Array.from(
    new Set(
      [input.clientId || "", ...(input.allowedClientIds || [])]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  const primaryClientId = uniqueClients[0] ?? "";
  const allowedJson = uniqueClients.length > 0 ? JSON.stringify(uniqueClients) : null;

  await prisma.$executeRaw`
    INSERT INTO "ManagementPortalRoom" ("id", "roomCode", "title", "targetRole", "clientId", "allowedClientIdsJson", "talentId", "pipelineRequestId", "profileCode", "scheduledSlot", "timezone", "meetingPlatform", "externalMeetingUrl", "externalMeetingId", "externalMeetingPassword", "status", "createdBy", "createdAt")
    VALUES (
      ${id},
      ${roomCode},
      ${input.title},
      ${input.targetRole ?? "CLIENT"},
      ${primaryClientId},
      ${allowedJson},
      ${input.talentId ?? null},
      ${input.pipelineRequestId ?? null},
      ${input.profileCode ?? null},
      ${input.scheduledSlot},
      ${input.timezone || "UTC"},
      ${meetingPlatform},
      ${externalUrl},
      ${externalMeetingId},
      ${externalMeetingPassword},
      ${"ACTIVE"},
      ${input.createdBy},
      ${now}
    )
  `;

  const created = await prisma.$queryRaw<ManagementPortalRoomRow[]>`
    SELECT * FROM "ManagementPortalRoom" WHERE "id" = ${id} LIMIT 1
  `;
  return created[0];
}

export async function listManagementPortalRooms(
  clientId?: string
): Promise<ManagementPortalRoomRow[]> {
  await ensureManagementSchema();
  const all = await prisma.$queryRaw<ManagementPortalRoomRow[]>`
    SELECT * FROM "ManagementPortalRoom"
    ORDER BY "createdAt" DESC
    LIMIT 150
  `;
  if (clientId) {
    return all.filter((r) => parseAllowedClientIds(r).includes(clientId));
  }
  return all;
}

export async function listManagementPortalRoomsForEngineer(
  talentId: string
): Promise<ManagementPortalRoomRow[]> {
  await ensureManagementSchema();
  return prisma.$queryRaw<ManagementPortalRoomRow[]>`
    SELECT * FROM "ManagementPortalRoom"
    WHERE "talentId" = ${talentId}
    ORDER BY "createdAt" DESC
  `;
}

export async function findManagementPortalRoomByCode(
  roomCode: string
): Promise<ManagementPortalRoomRow | null> {
  await ensureManagementSchema();
  const rows = await prisma.$queryRaw<ManagementPortalRoomRow[]>`
    SELECT * FROM "ManagementPortalRoom" WHERE "roomCode" = ${roomCode} LIMIT 1
  `;
  return rows[0] ?? null;
}

export function normalizeMeetingLink(raw: string | null): string {
  if (!raw) return "/portal";
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const match = trimmed.match(/(3way-[a-z0-9-]+|mgmt-[a-z0-9-]+)$/i);
  if (match) return `/meeting/${match[1]}`;
  return trimmed;
}

export async function markManagementPortalRoomCompleted(roomCode: string): Promise<void> {
  await ensureManagementSchema();
  await prisma.$executeRaw`
    UPDATE "ManagementPortalRoom" SET "status" = 'COMPLETED' WHERE "roomCode" = ${roomCode}
  `;
}

// ============================================================================
// REAL-TIME IN-MEMORY ONLINE MEETING ROOM HUB (VIDEO / SCREEN / VOICE RELAY)
// ============================================================================
const roomHub = (globalForMgmt.__vcLiveMeetingRooms ??= new Map<string, LiveMeetingRoomState>());
const PARTICIPANT_TTL_MS = 90_000;

function normalizeRoomKey(roomCode: string): string {
  return String(roomCode || "").trim().toLowerCase();
}

const E2EE_COMPACT_MEDIA_RE = /^VCE2EE1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/;

function isValidRelayImageOrCipher(val: string | null | undefined): val is string {
  if (typeof val !== "string") return false;
  if (E2EE_COMPACT_MEDIA_RE.test(val) && val.length <= 420_000) return true;
  return /^data:image\/(webp|jpeg|png);base64,/i.test(val) && val.length <= 260_000;
}

function isValidRelayAudioOrCipher(val: string | null | undefined): val is string {
  if (typeof val !== "string") return false;
  if (E2EE_COMPACT_MEDIA_RE.test(val) && val.length <= 300_000) return true;
  return /^data:audio\/[a-z0-9.+-]+(?:;[^,]*)?;base64,/i.test(val) && val.length <= 180_000;
}

function isValidEcPublicJwk(jwk: unknown): jwk is Record<string, unknown> {
  if (!jwk || typeof jwk !== "object") return false;
  const rec = jwk as Record<string, unknown>;
  return (
    rec.kty === "EC" &&
    rec.crv === "P-256" &&
    typeof rec.x === "string" &&
    typeof rec.y === "string" &&
    !("d" in rec)
  );
}

export function getOrCreateMeetingHub(roomCode: string): LiveMeetingRoomState {
  const roomKey = normalizeRoomKey(roomCode);
  let room = roomHub.get(roomKey);
  if (!room) {
    room = {
      roomCode: roomKey,
      participants: {},
      wrappedKeys: {},
      nextAudioId: 1,
      audioChunks: [],
    };
    roomHub.set(roomKey, room);
  }
  if (!room.wrappedKeys) {
    room.wrappedKeys = {};
  }
  const now = Date.now();
  for (const key of Object.keys(room.participants)) {
    if (now - room.participants[key].lastSeen > PARTICIPANT_TTL_MS * 2) {
      delete room.participants[key];
    }
  }
  room.audioChunks = room.audioChunks.filter((c) => now - c.createdAt <= 12_000);
  return room;
}

export function touchMeetingParticipant(
  roomCode: string,
  sessionKey: string,
  role: PortalActorRole,
  name: string,
  opts?: {
    isVideoActive?: boolean;
    isScreenSharing?: boolean;
    frameDataUrl?: string | null;
    screenDataUrl?: string | null;
    e2eePublicKey?: Record<string, unknown> | null;
    e2eeKeyId?: string | null;
  }
): LiveMeetingRoomState {
  const room = getOrCreateMeetingHub(roomCode);
  const existing = room.participants[sessionKey];
  const next: LiveMeetingParticipantMedia = {
    role,
    name,
    lastSeen: Date.now(),
    isVideoActive:
      typeof opts?.isVideoActive === "boolean"
        ? opts.isVideoActive
        : (existing?.isVideoActive ?? false),
    isScreenSharing:
      typeof opts?.isScreenSharing === "boolean"
        ? opts.isScreenSharing
        : (existing?.isScreenSharing ?? false),
    frameDataUrl: existing?.frameDataUrl ?? null,
    screenDataUrl: existing?.screenDataUrl ?? null,
    e2eePublicKey: isValidEcPublicJwk(opts?.e2eePublicKey)
      ? opts!.e2eePublicKey
      : (existing?.e2eePublicKey ?? null),
    e2eeKeyId:
      typeof opts?.e2eeKeyId === "string" && opts.e2eeKeyId.length <= 64
        ? opts.e2eeKeyId
        : (existing?.e2eeKeyId ?? null),
  };

  if (typeof opts?.isVideoActive === "boolean" && !opts.isVideoActive) {
    next.frameDataUrl = null;
  }
  if (typeof opts?.isScreenSharing === "boolean" && !opts.isScreenSharing) {
    next.screenDataUrl = null;
  }
  if (isValidRelayImageOrCipher(opts?.frameDataUrl)) {
    next.frameDataUrl = opts!.frameDataUrl!;
  }
  if (isValidRelayImageOrCipher(opts?.screenDataUrl)) {
    next.screenDataUrl = opts!.screenDataUrl!;
  }

  room.participants[sessionKey] = next;
  return room;
}

export function relayMeetingWrappedKey(
  roomCode: string,
  fromSessionKey: string,
  fromKeyId: string,
  fromPubJwk: Record<string, unknown>,
  targetSessionKey: string,
  iv: string,
  wk: string
): boolean {
  if (
    !targetSessionKey ||
    !fromKeyId ||
    !iv ||
    !wk ||
    wk.length > 512 ||
    !isValidEcPublicJwk(fromPubJwk)
  ) {
    return false;
  }
  const room = getOrCreateMeetingHub(roomCode);
  if (!room.wrappedKeys[targetSessionKey]) {
    room.wrappedKeys[targetSessionKey] = {};
  }
  room.wrappedKeys[targetSessionKey][fromSessionKey] = {
    fromSessionKey,
    fromKeyId,
    fromPubJwk,
    iv,
    wk,
    updatedAt: Date.now(),
  };
  return true;
}

export function pushMeetingAudioChunk(
  roomCode: string,
  fromRole: PortalActorRole,
  fromSessionKey: string,
  dataUrl: string
): LiveMeetingAudioChunk | null {
  if (!isValidRelayAudioOrCipher(dataUrl)) {
    return null;
  }
  const room = getOrCreateMeetingHub(roomCode);
  const chunk: LiveMeetingAudioChunk = {
    id: room.nextAudioId++,
    fromRole,
    fromSessionKey,
    dataUrl,
    createdAt: Date.now(),
  };
  room.audioChunks.push(chunk);
  if (room.audioChunks.length > 35) {
    room.audioChunks = room.audioChunks.slice(-35);
  }
  return chunk;
}

export function readMeetingHubSnapshot(
  roomCode: string,
  viewerSessionKey: string,
  sinceAudioId = 0
) {
  const room = getOrCreateMeetingHub(roomCode);
  const now = Date.now();
  const peers = Object.entries(room.participants)
    .filter(([k, p]) => k !== viewerSessionKey && now - p.lastSeen <= PARTICIPANT_TTL_MS)
    .map(([key, p]) => ({ sessionKey: key, ...p }));

  const audioChunks = room.audioChunks.filter(
    (a) => a.id > sinceAudioId && a.fromSessionKey !== viewerSessionKey
  );

  const wrappedKeys = Object.values(room.wrappedKeys[viewerSessionKey] ?? {});

  return {
    peers,
    audioChunks,
    wrappedKeys,
  };
}

export async function touchMeetingPresenceHeartbeatDb(
  roomCode: string,
  sessionKey: string,
  role: PortalActorRole,
  name: string
): Promise<{ hasE2eeKey: boolean; e2eeKeyId: string | null }> {
  await ensureManagementSchema();
  const roomKey = normalizeRoomKey(roomCode);
  const rowId = `${roomKey}:${sessionKey}`;
  const lastSeenIso = new Date().toISOString();

  const updatedCount = await prisma.$executeRaw`
    UPDATE "LiveMeetingPresence"
    SET "role" = ${role}, "name" = ${name}, "lastSeen" = ${lastSeenIso}
    WHERE "id" = ${rowId}
  `;

  if (Number(updatedCount) === 0) {
    try {
      await prisma.$executeRaw`
        INSERT INTO "LiveMeetingPresence" (
          "id", "roomCode", "sessionKey", "role", "name",
          "isVideoActive", "isScreenSharing", "frameDataUrl", "screenDataUrl",
          "e2eePublicKeyJson", "e2eeKeyId", "lastSeen"
        ) VALUES (
          ${rowId}, ${roomKey}, ${sessionKey}, ${role}, ${name},
          ${0}, ${0}, ${null}, ${null}, ${null}, ${null}, ${lastSeenIso}
        )
      `;
    } catch {
      await prisma.$executeRaw`
        UPDATE "LiveMeetingPresence"
        SET "role" = ${role}, "name" = ${name}, "lastSeen" = ${lastSeenIso}
        WHERE "id" = ${rowId}
      `;
    }
    return { hasE2eeKey: false, e2eeKeyId: null };
  }

  const rows = await prisma.$queryRaw<Array<{ e2eeKeyId: string | null }>>`
    SELECT "e2eeKeyId" FROM "LiveMeetingPresence" WHERE "id" = ${rowId} LIMIT 1
  `;
  const e2eeKeyId = rows[0]?.e2eeKeyId ?? null;
  return { hasE2eeKey: Boolean(e2eeKeyId), e2eeKeyId };
}

export async function syncMeetingParticipantKeysDb(
  roomCode: string,
  sessionKey: string,
  role: PortalActorRole,
  name: string,
  e2eePublicKey: Record<string, unknown> | undefined,
  e2eeKeyId: string | undefined
): Promise<void> {
  if (!e2eePublicKey || !isValidEcPublicJwk(e2eePublicKey) || !e2eeKeyId) {
    await touchMeetingPresenceHeartbeatDb(roomCode, sessionKey, role, name);
    return;
  }
  await ensureManagementSchema();
  const roomKey = normalizeRoomKey(roomCode);
  const rowId = `${roomKey}:${sessionKey}`;
  const pubJson = JSON.stringify(e2eePublicKey);
  const lastSeenIso = new Date().toISOString();

  const updatedCount = await prisma.$executeRaw`
    UPDATE "LiveMeetingPresence"
    SET
      "role" = ${role},
      "name" = ${name},
      "e2eePublicKeyJson" = ${pubJson},
      "e2eeKeyId" = ${e2eeKeyId},
      "lastSeen" = ${lastSeenIso}
    WHERE "id" = ${rowId}
  `;
  if (Number(updatedCount) === 0) {
    try {
      await prisma.$executeRaw`
        INSERT INTO "LiveMeetingPresence" (
          "id", "roomCode", "sessionKey", "role", "name",
          "isVideoActive", "isScreenSharing", "frameDataUrl", "screenDataUrl",
          "e2eePublicKeyJson", "e2eeKeyId", "lastSeen"
        ) VALUES (
          ${rowId}, ${roomKey}, ${sessionKey}, ${role}, ${name},
          ${0}, ${0}, ${null}, ${null}, ${pubJson}, ${e2eeKeyId}, ${lastSeenIso}
        )
      `;
    } catch {
      await prisma.$executeRaw`
        UPDATE "LiveMeetingPresence"
        SET
          "role" = ${role},
          "name" = ${name},
          "e2eePublicKeyJson" = ${pubJson},
          "e2eeKeyId" = ${e2eeKeyId},
          "lastSeen" = ${lastSeenIso}
        WHERE "id" = ${rowId}
      `;
    }
  }
}

export async function syncMeetingParticipantMediaDb(
  roomCode: string,
  sessionKey: string,
  role: PortalActorRole,
  name: string,
  opts: {
    isVideoActive?: boolean;
    isScreenSharing?: boolean;
    frameDataUrl?: string;
    screenDataUrl?: string;
    e2eePublicKey?: Record<string, unknown>;
    e2eeKeyId?: string;
  }
): Promise<void> {
  await ensureManagementSchema();
  const roomKey = normalizeRoomKey(roomCode);
  const rowId = `${roomKey}:${sessionKey}`;
  const lastSeenIso = new Date().toISOString();
  const validFrame = isValidRelayImageOrCipher(opts.frameDataUrl) ? opts.frameDataUrl : undefined;
  const validScreen = isValidRelayImageOrCipher(opts.screenDataUrl) ? opts.screenDataUrl : undefined;
  const hasPubKey = Boolean(
    opts.e2eePublicKey && isValidEcPublicJwk(opts.e2eePublicKey) && opts.e2eeKeyId
  );
  const pubJson = hasPubKey ? JSON.stringify(opts.e2eePublicKey) : null;

  const existing = await prisma.$queryRaw<
    Array<{
      isVideoActive: number;
      isScreenSharing: number;
      frameDataUrl: string | null;
      screenDataUrl: string | null;
      e2eePublicKeyJson: string | null;
      e2eeKeyId: string | null;
    }>
  >`
    SELECT "isVideoActive", "isScreenSharing", "frameDataUrl", "screenDataUrl", "e2eePublicKeyJson", "e2eeKeyId"
    FROM "LiveMeetingPresence" WHERE "id" = ${rowId} LIMIT 1
  `;

  const cur = existing[0];
  const nextIsVideo =
    typeof opts.isVideoActive === "boolean"
      ? opts.isVideoActive
        ? 1
        : 0
      : (cur?.isVideoActive ?? 0);
  const nextIsScreen =
    typeof opts.isScreenSharing === "boolean"
      ? opts.isScreenSharing
        ? 1
        : 0
      : (cur?.isScreenSharing ?? 0);
  const nextFrame =
    opts.isVideoActive === false
      ? null
      : validFrame ?? cur?.frameDataUrl ?? null;
  const nextScreen =
    opts.isScreenSharing === false
      ? null
      : validScreen ?? cur?.screenDataUrl ?? null;
  const nextPubJson = pubJson ?? cur?.e2eePublicKeyJson ?? null;
  const nextKeyId = hasPubKey ? opts.e2eeKeyId! : (cur?.e2eeKeyId ?? null);

  if (!cur) {
    try {
      await prisma.$executeRaw`
        INSERT INTO "LiveMeetingPresence" (
          "id", "roomCode", "sessionKey", "role", "name",
          "isVideoActive", "isScreenSharing", "frameDataUrl", "screenDataUrl",
          "e2eePublicKeyJson", "e2eeKeyId", "lastSeen"
        ) VALUES (
          ${rowId}, ${roomKey}, ${sessionKey}, ${role}, ${name},
          ${nextIsVideo}, ${nextIsScreen}, ${nextFrame}, ${nextScreen},
          ${nextPubJson}, ${nextKeyId}, ${lastSeenIso}
        )
      `;
      return;
    } catch {
      // Fall through to UPDATE if inserted concurrently
    }
  }

  await prisma.$executeRaw`
    UPDATE "LiveMeetingPresence"
    SET "role" = ${role},
        "name" = ${name},
        "isVideoActive" = ${nextIsVideo},
        "isScreenSharing" = ${nextIsScreen},
        "frameDataUrl" = ${nextFrame},
        "screenDataUrl" = ${nextScreen},
        "e2eePublicKeyJson" = ${nextPubJson},
        "e2eeKeyId" = ${nextKeyId},
        "lastSeen" = ${lastSeenIso}
    WHERE "id" = ${rowId}
  `;
}

export async function syncMeetingParticipantDb(
  roomCode: string,
  sessionKey: string,
  media: LiveMeetingParticipantMedia
): Promise<void> {
  await ensureManagementSchema();
  const roomKey = normalizeRoomKey(roomCode);
  const rowId = `${roomKey}:${sessionKey}`;
  const pubJson = media.e2eePublicKey ? JSON.stringify(media.e2eePublicKey) : null;
  const lastSeenIso = new Date(media.lastSeen).toISOString();
  const updatedCount = await prisma.$executeRaw`
    UPDATE "LiveMeetingPresence"
    SET
      "role" = ${media.role},
      "name" = ${media.name},
      "isVideoActive" = ${media.isVideoActive ? 1 : 0},
      "isScreenSharing" = ${media.isScreenSharing ? 1 : 0},
      "frameDataUrl" = ${media.frameDataUrl},
      "screenDataUrl" = ${media.screenDataUrl},
      "e2eePublicKeyJson" = ${pubJson},
      "e2eeKeyId" = ${media.e2eeKeyId},
      "lastSeen" = ${lastSeenIso}
    WHERE "id" = ${rowId}
  `;
  if (Number(updatedCount) === 0) {
    try {
      await prisma.$executeRaw`
        INSERT INTO "LiveMeetingPresence" (
          "id", "roomCode", "sessionKey", "role", "name",
          "isVideoActive", "isScreenSharing", "frameDataUrl", "screenDataUrl",
          "e2eePublicKeyJson", "e2eeKeyId", "lastSeen"
        ) VALUES (
          ${rowId}, ${roomKey}, ${sessionKey}, ${media.role}, ${media.name},
          ${media.isVideoActive ? 1 : 0}, ${media.isScreenSharing ? 1 : 0},
          ${media.frameDataUrl}, ${media.screenDataUrl},
          ${pubJson}, ${media.e2eeKeyId}, ${lastSeenIso}
        )
      `;
    } catch {
      await prisma.$executeRaw`
        UPDATE "LiveMeetingPresence"
        SET
          "role" = ${media.role},
          "name" = ${media.name},
          "isVideoActive" = ${media.isVideoActive ? 1 : 0},
          "isScreenSharing" = ${media.isScreenSharing ? 1 : 0},
          "frameDataUrl" = ${media.frameDataUrl},
          "screenDataUrl" = ${media.screenDataUrl},
          "e2eePublicKeyJson" = ${pubJson},
          "e2eeKeyId" = ${media.e2eeKeyId},
          "lastSeen" = ${lastSeenIso}
        WHERE "id" = ${rowId}
      `;
    }
  }
}

export async function readMeetingHubSnapshotWithDb(
  roomCode: string,
  viewerSessionKey: string,
  sinceAudioId = 0
) {
  await ensureManagementSchema();
  const roomKey = normalizeRoomKey(roomCode);
  const cutoffIso = new Date(Date.now() - PARTICIPANT_TTL_MS).toISOString();
  const audioCutoffIso = new Date(Date.now() - 30_000).toISOString();

  const [rows, wrappedRows, audioRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        sessionKey: string;
        role: string;
        name: string;
        isVideoActive: number;
        isScreenSharing: number;
        frameDataUrl: string | null;
        screenDataUrl: string | null;
        e2eePublicKeyJson: string | null;
        e2eeKeyId: string | null;
        lastSeen: string;
      }>
    >`
      SELECT "sessionKey", "role", "name", "isVideoActive", "isScreenSharing",
             "frameDataUrl", "screenDataUrl", "e2eePublicKeyJson", "e2eeKeyId", "lastSeen"
      FROM "LiveMeetingPresence"
      WHERE "roomCode" = ${roomKey} AND "sessionKey" != ${viewerSessionKey} AND "lastSeen" >= ${cutoffIso}
    `,
    prisma.$queryRaw<
      Array<{
        fromSessionKey: string;
        fromKeyId: string;
        fromPubJwkJson: string;
        iv: string;
        wk: string;
        updatedAt: string;
      }>
    >`
      SELECT "fromSessionKey", "fromKeyId", "fromPubJwkJson", "iv", "wk", "updatedAt"
      FROM "LiveMeetingWrappedKey"
      WHERE "roomCode" = ${roomKey} AND "targetSessionKey" = ${viewerSessionKey}
    `,
    prisma.$queryRaw<
      Array<{
        seq: number;
        fromRole: string;
        fromSessionKey: string;
        dataUrl: string;
        createdAt: string;
      }>
    >`
      SELECT "seq", "fromRole", "fromSessionKey", "dataUrl", "createdAt"
      FROM "LiveMeetingAudioChunk"
      WHERE "roomCode" = ${roomKey} AND "seq" > ${sinceAudioId} AND "fromSessionKey" != ${viewerSessionKey} AND "createdAt" >= ${audioCutoffIso}
      ORDER BY "seq" ASC
    `,
  ]);

  const peers = rows.map((r) => {
    let pubKey: Record<string, unknown> | null = null;
    if (r.e2eePublicKeyJson) {
      try {
        const parsed = JSON.parse(r.e2eePublicKeyJson);
        if (isValidEcPublicJwk(parsed)) pubKey = parsed;
      } catch {
        // Ignore invalid JSON
      }
    }
    return {
      sessionKey: r.sessionKey,
      role: r.role as PortalActorRole,
      name: r.name,
      lastSeen: Date.parse(r.lastSeen) || Date.now(),
      isVideoActive: Boolean(r.isVideoActive),
      isScreenSharing: Boolean(r.isScreenSharing),
      frameDataUrl: r.frameDataUrl,
      screenDataUrl: r.screenDataUrl,
      e2eePublicKey: pubKey,
      e2eeKeyId: r.e2eeKeyId,
    };
  });

  const wrappedKeys: LiveMeetingWrappedKeyEntry[] = [];
  for (const w of wrappedRows) {
    try {
      const parsedPub = JSON.parse(w.fromPubJwkJson);
      if (isValidEcPublicJwk(parsedPub)) {
        wrappedKeys.push({
          fromSessionKey: w.fromSessionKey,
          fromKeyId: w.fromKeyId,
          fromPubJwk: parsedPub,
          iv: w.iv,
          wk: w.wk,
          updatedAt: Date.parse(w.updatedAt) || Date.now(),
        });
      }
    } catch {
      // Ignore malformed key envelope
    }
  }

  const audioChunks: LiveMeetingAudioChunk[] = audioRows.map((a) => ({
    id: Number(a.seq),
    fromRole: a.fromRole as PortalActorRole,
    fromSessionKey: a.fromSessionKey,
    dataUrl: a.dataUrl,
    createdAt: Date.parse(a.createdAt) || Date.now(),
  }));

  return {
    peers,
    audioChunks,
    wrappedKeys,
  };
}

export async function relayMeetingWrappedKeyDb(
  roomCode: string,
  fromSessionKey: string,
  fromKeyId: string,
  fromPubJwk: Record<string, unknown>,
  targetSessionKey: string,
  iv: string,
  wk: string
): Promise<boolean> {
  const valid = relayMeetingWrappedKey(
    roomCode,
    fromSessionKey,
    fromKeyId,
    fromPubJwk,
    targetSessionKey,
    iv,
    wk
  );
  if (!valid) return false;

  await ensureManagementSchema();
  const roomKey = normalizeRoomKey(roomCode);
  const rowId = `${roomKey}:${targetSessionKey}:${fromSessionKey}`;
  const pubJson = JSON.stringify(fromPubJwk);
  const updatedAtIso = new Date().toISOString();

  const updated = await prisma.$executeRaw`
    UPDATE "LiveMeetingWrappedKey"
    SET "fromKeyId" = ${fromKeyId}, "fromPubJwkJson" = ${pubJson}, "iv" = ${iv}, "wk" = ${wk}, "updatedAt" = ${updatedAtIso}
    WHERE "id" = ${rowId}
  `;
  if (Number(updated) === 0) {
    try {
      await prisma.$executeRaw`
        INSERT INTO "LiveMeetingWrappedKey" ("id", "roomCode", "targetSessionKey", "fromSessionKey", "fromKeyId", "fromPubJwkJson", "iv", "wk", "updatedAt")
        VALUES (${rowId}, ${roomKey}, ${targetSessionKey}, ${fromSessionKey}, ${fromKeyId}, ${pubJson}, ${iv}, ${wk}, ${updatedAtIso})
      `;
    } catch {
      await prisma.$executeRaw`
        UPDATE "LiveMeetingWrappedKey"
        SET "fromKeyId" = ${fromKeyId}, "fromPubJwkJson" = ${pubJson}, "iv" = ${iv}, "wk" = ${wk}, "updatedAt" = ${updatedAtIso}
        WHERE "id" = ${rowId}
      `;
    }
  }
  return true;
}

export async function pushMeetingAudioChunkDb(
  roomCode: string,
  fromRole: PortalActorRole,
  fromSessionKey: string,
  dataUrl: string
): Promise<LiveMeetingAudioChunk | null> {
  if (!isValidRelayAudioOrCipher(dataUrl)) {
    return null;
  }
  await ensureManagementSchema();
  const roomKey = normalizeRoomKey(roomCode);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const staleIso = new Date(now - 30_000).toISOString();

  const seqRows = await prisma.$queryRaw<Array<{ maxSeq: number | bigint | null }>>`
    SELECT COALESCE(MAX("seq"), 0) AS "maxSeq" FROM "LiveMeetingAudioChunk" WHERE "roomCode" = ${roomKey}
  `;
  const nextSeq = Number(seqRows[0]?.maxSeq ?? 0) + 1;
  const rowId = `${roomKey}:${nextSeq}:${crypto.randomBytes(6).toString("hex")}`;

  await prisma.$executeRaw`
    INSERT INTO "LiveMeetingAudioChunk" ("id", "roomCode", "seq", "fromRole", "fromSessionKey", "dataUrl", "createdAt")
    VALUES (${rowId}, ${roomKey}, ${nextSeq}, ${fromRole}, ${fromSessionKey}, ${dataUrl}, ${nowIso})
  `;

  await prisma.$executeRaw`
    DELETE FROM "LiveMeetingAudioChunk" WHERE "roomCode" = ${roomKey} AND "createdAt" < ${staleIso} AND "seq" < ${nextSeq}
  `;

  return {
    id: nextSeq,
    fromRole,
    fromSessionKey,
    dataUrl,
    createdAt: now,
  };
}

const ROOM_TICKET_TTL_MS = 12 * 60 * 60 * 1000;

function hashRoomTicketToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Mints a short-lived cryptographic ticket bound strictly to one room and authorized participant,
 * stored as a SHA-256 hash in the database so live room polling continues working seamlessly
 * even across split frontend/backend serverless instances.
 */
export async function issueLiveMeetingRoomTicket(input: {
  roomCode: string;
  sessionKey: string;
  role: PortalActorRole;
  name: string;
  email: string;
  clientId: string;
}): Promise<string> {
  await ensureManagementSchema();
  const roomKey = normalizeRoomKey(input.roomCode);
  const rawToken = `rmtk_${crypto.randomBytes(32).toString("hex")}`;
  const tokenHash = hashRoomTicketToken(rawToken);
  const id = `tk_${crypto.randomBytes(12).toString("hex")}`;
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const expiresAtIso = new Date(now + ROOM_TICKET_TTL_MS).toISOString();

  await prisma.$executeRaw`
    DELETE FROM "LiveMeetingRoomTicket" WHERE "expiresAt" < ${nowIso}
  `;

  await prisma.$executeRaw`
    INSERT INTO "LiveMeetingRoomTicket" ("id", "tokenHash", "roomCode", "sessionKey", "role", "name", "email", "clientId", "expiresAt", "createdAt")
    VALUES (${id}, ${tokenHash}, ${roomKey}, ${input.sessionKey}, ${input.role}, ${input.name}, ${input.email}, ${input.clientId}, ${expiresAtIso}, ${nowIso})
  `;

  return rawToken;
}

export interface VerifiedLiveRoomTicket {
  sessionKey: string;
  role: PortalActorRole;
  name: string;
  email: string;
  clientId: string;
}

export async function lookupLiveMeetingRoomTicket(
  roomCode: string,
  rawToken: string | null | undefined
): Promise<VerifiedLiveRoomTicket | null> {
  const token = String(rawToken || "").trim();
  if (!token.startsWith("rmtk_") || token.length < 30) {
    return null;
  }
  await ensureManagementSchema();
  const roomKey = normalizeRoomKey(roomCode);
  const tokenHash = hashRoomTicketToken(token);
  const nowIso = new Date().toISOString();

  const rows = await prisma.$queryRaw<
    Array<{
      sessionKey: string;
      role: string;
      name: string;
      email: string;
      clientId: string;
      expiresAt: string;
    }>
  >`
    SELECT "sessionKey", "role", "name", "email", "clientId", "expiresAt"
    FROM "LiveMeetingRoomTicket"
    WHERE "tokenHash" = ${tokenHash} AND "roomCode" = ${roomKey}
    LIMIT 1
  `;

  const row = rows[0];
  if (!row || row.expiresAt < nowIso) {
    return null;
  }
  if (row.role !== "manager" && row.role !== "client" && row.role !== "engineer") {
    return null;
  }

  return {
    sessionKey: row.sessionKey,
    role: row.role,
    name: row.name,
    email: row.email,
    clientId: row.clientId,
  };
}


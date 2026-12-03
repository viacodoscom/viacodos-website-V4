import crypto from "crypto";
import { prisma } from "@/lib/prisma";

export interface SharedMeetingRecordingRow {
  id: string;
  sourceType: string;
  sourceId: string | null;
  title: string;
  recordingUrl: string;
  driveFileUrl: string | null;
  platformLabel: string | null;
  profileCode: string | null;
  clientId: string;
  clientCompanyName: string | null;
  pipelineRequestId: string | null;
  notes: string | null;
  sharedByEmail: string;
  sharedAt: string;
  createdAt: string;
}

const globalForRec = globalThis as unknown as {
  __vcSharedRecordingsSchemaPromise?: Promise<void>;
};

async function initSharedRecordingsTables(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "SharedMeetingRecording" (
      "id" TEXT PRIMARY KEY,
      "sourceType" TEXT NOT NULL,
      "sourceId" TEXT,
      "title" TEXT NOT NULL,
      "recordingUrl" TEXT NOT NULL,
      "driveFileUrl" TEXT,
      "platformLabel" TEXT,
      "profileCode" TEXT,
      "clientId" TEXT NOT NULL,
      "clientCompanyName" TEXT,
      "pipelineRequestId" TEXT,
      "notes" TEXT,
      "sharedByEmail" TEXT NOT NULL,
      "sharedAt" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    )
  `);
}

export async function ensureSharedRecordingsSchema(): Promise<void> {
  if (!globalForRec.__vcSharedRecordingsSchemaPromise) {
    globalForRec.__vcSharedRecordingsSchemaPromise = initSharedRecordingsTables().catch((err) => {
      globalForRec.__vcSharedRecordingsSchemaPromise = undefined;
      throw err;
    });
  }
  await globalForRec.__vcSharedRecordingsSchemaPromise;
}

export async function upsertSharedMeetingRecording(input: {
  sourceType: string;
  sourceId?: string | null;
  title: string;
  recordingUrl: string;
  driveFileUrl?: string | null;
  platformLabel?: string | null;
  profileCode?: string | null;
  clientId: string;
  clientCompanyName?: string | null;
  pipelineRequestId?: string | null;
  notes?: string | null;
  sharedByEmail: string;
}): Promise<SharedMeetingRecordingRow> {
  await ensureSharedRecordingsSchema();
  const now = new Date().toISOString();
  const sourceId = input.sourceId ? input.sourceId.trim() : null;

  if (sourceId) {
    const existing = await prisma.$queryRaw<SharedMeetingRecordingRow[]>`
      SELECT * FROM "SharedMeetingRecording"
      WHERE "sourceId" = ${sourceId} AND "clientId" = ${input.clientId}
      LIMIT 1
    `;
    if (existing[0]) {
      await prisma.$executeRaw`
        UPDATE "SharedMeetingRecording"
        SET "title" = ${input.title},
            "recordingUrl" = ${input.recordingUrl},
            "driveFileUrl" = ${input.driveFileUrl ?? existing[0].driveFileUrl},
            "platformLabel" = ${input.platformLabel ?? existing[0].platformLabel},
            "profileCode" = ${input.profileCode ?? existing[0].profileCode},
            "clientCompanyName" = ${input.clientCompanyName ?? existing[0].clientCompanyName},
            "pipelineRequestId" = ${input.pipelineRequestId ?? existing[0].pipelineRequestId},
            "notes" = ${input.notes ?? existing[0].notes},
            "sharedByEmail" = ${input.sharedByEmail},
            "sharedAt" = ${now}
        WHERE "id" = ${existing[0].id}
      `;
      const updated = await prisma.$queryRaw<SharedMeetingRecordingRow[]>`
        SELECT * FROM "SharedMeetingRecording" WHERE "id" = ${existing[0].id} LIMIT 1
      `;
      return updated[0];
    }
  }

  const id = crypto.randomUUID();
  await prisma.$executeRaw`
    INSERT INTO "SharedMeetingRecording" (
      "id", "sourceType", "sourceId", "title", "recordingUrl", "driveFileUrl",
      "platformLabel", "profileCode", "clientId", "clientCompanyName",
      "pipelineRequestId", "notes", "sharedByEmail", "sharedAt", "createdAt"
    )
    VALUES (
      ${id},
      ${input.sourceType},
      ${sourceId},
      ${input.title},
      ${input.recordingUrl},
      ${input.driveFileUrl ?? null},
      ${input.platformLabel ?? null},
      ${input.profileCode ?? null},
      ${input.clientId},
      ${input.clientCompanyName ?? null},
      ${input.pipelineRequestId ?? null},
      ${input.notes ?? null},
      ${input.sharedByEmail},
      ${now},
      ${now}
    )
  `;

  const created = await prisma.$queryRaw<SharedMeetingRecordingRow[]>`
    SELECT * FROM "SharedMeetingRecording" WHERE "id" = ${id} LIMIT 1
  `;
  return created[0];
}

export async function listAllSharedRecordings(): Promise<SharedMeetingRecordingRow[]> {
  await ensureSharedRecordingsSchema();
  return prisma.$queryRaw<SharedMeetingRecordingRow[]>`
    SELECT * FROM "SharedMeetingRecording"
    ORDER BY "sharedAt" DESC
    LIMIT 200
  `;
}

export async function listSharedRecordingsForClient(
  clientId: string
): Promise<SharedMeetingRecordingRow[]> {
  await ensureSharedRecordingsSchema();
  if (!clientId) return [];
  return prisma.$queryRaw<SharedMeetingRecordingRow[]>`
    SELECT * FROM "SharedMeetingRecording"
    WHERE "clientId" = ${clientId}
    ORDER BY "sharedAt" DESC
    LIMIT 100
  `;
}

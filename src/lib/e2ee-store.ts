import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

export interface E2eePublicKeyRecord {
  id: string;
  accountKey: string;
  role: string;
  entityId: string;
  displayLabel: string;
  keyId: string;
  publicKeyJwk: Record<string, unknown>;
  updatedAt: string;
}

interface RawE2eeKeyRow {
  id: string;
  accountKey: string;
  role: string;
  entityId: string;
  displayLabel: string;
  keyId: string;
  publicKeyJson: string;
  updatedAt: string;
}

const globalForE2ee = globalThis as unknown as {
  __vcE2eeSchemaReady?: Promise<void>;
};

async function initE2eeTable(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "E2eeUserKey" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "accountKey" TEXT NOT NULL UNIQUE,
      "role" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "displayLabel" TEXT NOT NULL,
      "keyId" TEXT NOT NULL,
      "publicKeyJson" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    )
  `);
}

export async function ensureE2eeStore(): Promise<void> {
  if (!globalForE2ee.__vcE2eeSchemaReady) {
    globalForE2ee.__vcE2eeSchemaReady = initE2eeTable().catch((err) => {
      globalForE2ee.__vcE2eeSchemaReady = undefined;
      throw err;
    });
  }
  await globalForE2ee.__vcE2eeSchemaReady;
}

function hydrateKeyRow(row: RawE2eeKeyRow): E2eePublicKeyRecord | null {
  try {
    const jwk = JSON.parse(row.publicKeyJson) as Record<string, unknown>;
    if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.x !== "string") {
      return null;
    }
    return {
      id: row.id,
      accountKey: row.accountKey,
      role: row.role,
      entityId: row.entityId,
      displayLabel: row.displayLabel,
      keyId: row.keyId,
      publicKeyJwk: jwk,
      updatedAt: row.updatedAt,
    };
  } catch {
    return null;
  }
}

export async function upsertE2eePublicKey(input: {
  accountKey: string;
  role: "manager" | "client" | "engineer";
  entityId: string;
  displayLabel: string;
  keyId: string;
  publicKeyJwk: Record<string, unknown>;
}): Promise<E2eePublicKeyRecord> {
  await ensureE2eeStore();
  // Never store a private key coordinate if accidentally supplied
  const sanitizedJwk: Record<string, unknown> = {
    kty: input.publicKeyJwk.kty,
    crv: input.publicKeyJwk.crv,
    x: input.publicKeyJwk.x,
    y: input.publicKeyJwk.y,
    ext: true,
  };
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const json = JSON.stringify(sanitizedJwk);

  const existing = await prisma.$queryRaw<RawE2eeKeyRow[]>`
    SELECT * FROM "E2eeUserKey" WHERE "accountKey" = ${input.accountKey} LIMIT 1
  `;

  if (existing.length > 0) {
    await prisma.$executeRaw`
      UPDATE "E2eeUserKey"
      SET "displayLabel" = ${input.displayLabel},
          "keyId" = ${input.keyId},
          "publicKeyJson" = ${json},
          "updatedAt" = ${now}
      WHERE "accountKey" = ${input.accountKey}
    `;
  } else {
    await prisma.$executeRaw`
      INSERT INTO "E2eeUserKey" ("id", "accountKey", "role", "entityId", "displayLabel", "keyId", "publicKeyJson", "updatedAt")
      VALUES (${id}, ${input.accountKey}, ${input.role}, ${input.entityId}, ${input.displayLabel}, ${input.keyId}, ${json}, ${now})
    `;
  }

  const saved = await prisma.$queryRaw<RawE2eeKeyRow[]>`
    SELECT * FROM "E2eeUserKey" WHERE "accountKey" = ${input.accountKey} LIMIT 1
  `;
  return hydrateKeyRow(saved[0])!;
}

export async function listAllE2eePublicKeys(): Promise<E2eePublicKeyRecord[]> {
  await ensureE2eeStore();
  const rows = await prisma.$queryRaw<RawE2eeKeyRow[]>`
    SELECT * FROM "E2eeUserKey" ORDER BY "updatedAt" DESC
  `;
  return rows.map(hydrateKeyRow).filter((r): r is E2eePublicKeyRecord => Boolean(r));
}


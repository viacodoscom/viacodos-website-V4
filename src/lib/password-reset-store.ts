import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

export type ResetPortalRole = "ADMIN" | "CLIENT" | "ENGINEER";

interface PasswordResetOtpRow {
  id: string;
  role: string;
  accountId: string;
  email: string;
  otpSalt: string;
  otpHash: string;
  attempts: number;
  expiresAt: string;
  resetTokenHash: string | null;
  verifiedAt: string | null;
  usedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const PASSWORD_RESET_SCHEMA_VERSION = 1;
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const globalForReset = globalThis as unknown as {
  __vcPasswordResetSchemaPromise?: Promise<void>;
  __vcPasswordResetSchemaVer?: number;
};

export function normalizeResetRole(raw: unknown): ResetPortalRole | null {
  const upper = String(raw || "").trim().toUpperCase();
  if (upper === "ADMIN" || upper === "CLIENT" || upper === "ENGINEER") {
    return upper;
  }
  return null;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpSecret(salt: string, secret: string): string {
  return crypto
    .createHash("sha256")
    .update(`${salt}:${secret}`, "utf8")
    .digest("hex");
}

export function verifyOtpSecret(salt: string, secret: string, expectedHash: string): boolean {
  const candidateHex = hashOtpSecret(salt, secret);
  const candidateBuf = Buffer.from(candidateHex, "hex");
  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (candidateBuf.length === 0 || candidateBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidateBuf, expectedBuf);
}

async function initPasswordResetTable(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PasswordResetOtp" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "role" TEXT NOT NULL,
      "accountId" TEXT NOT NULL,
      "email" TEXT NOT NULL,
      "otpSalt" TEXT NOT NULL,
      "otpHash" TEXT NOT NULL,
      "attempts" INTEGER NOT NULL DEFAULT 0,
      "expiresAt" TEXT NOT NULL,
      "resetTokenHash" TEXT,
      "verifiedAt" TEXT,
      "usedAt" TEXT,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    )
  `);
}

export async function ensurePasswordResetSchema(): Promise<void> {
  if (
    !globalForReset.__vcPasswordResetSchemaPromise ||
    globalForReset.__vcPasswordResetSchemaVer !== PASSWORD_RESET_SCHEMA_VERSION
  ) {
    globalForReset.__vcPasswordResetSchemaVer = PASSWORD_RESET_SCHEMA_VERSION;
    globalForReset.__vcPasswordResetSchemaPromise = initPasswordResetTable().catch((err) => {
      globalForReset.__vcPasswordResetSchemaPromise = undefined;
      globalForReset.__vcPasswordResetSchemaVer = undefined;
      throw err;
    });
  }
  await globalForReset.__vcPasswordResetSchemaPromise;
}

export async function createPasswordResetOtp(input: {
  role: ResetPortalRole;
  accountId: string;
  email: string;
}): Promise<{ otpCode: string; expiresAt: string }> {
  await ensurePasswordResetSchema();
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS).toISOString();

  // Invalidate any prior unused reset OTPs for this account
  await prisma.$executeRaw`
    UPDATE "PasswordResetOtp"
    SET "usedAt" = ${nowIso},
        "updatedAt" = ${nowIso}
    WHERE "role" = ${input.role}
      AND "accountId" = ${input.accountId}
      AND "usedAt" IS NULL
  `;

  const id = crypto.randomUUID();
  const otpCode = generateSixDigitOtp();
  const otpSalt = crypto.randomBytes(16).toString("hex");
  const otpHash = hashOtpSecret(otpSalt, otpCode);

  await prisma.$executeRaw`
    INSERT INTO "PasswordResetOtp" ("id", "role", "accountId", "email", "otpSalt", "otpHash", "attempts", "expiresAt", "resetTokenHash", "verifiedAt", "usedAt", "createdAt", "updatedAt")
    VALUES (
      ${id},
      ${input.role},
      ${input.accountId},
      ${input.email.trim().toLowerCase()},
      ${otpSalt},
      ${otpHash},
      ${0},
      ${expiresAt},
      ${null},
      ${null},
      ${null},
      ${nowIso},
      ${nowIso}
    )
  `;

  return { otpCode, expiresAt };
}

export async function verifyPasswordResetOtp(input: {
  role: ResetPortalRole;
  accountId: string;
  otpCode: string;
}): Promise<{ ok: true; resetToken: string } | { ok: false; error: string }> {
  await ensurePasswordResetSchema();
  const cleanCode = String(input.otpCode || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, error: "Enter the 6-digit OTP key from your email." };
  }

  const rows = await prisma.$queryRaw<PasswordResetOtpRow[]>`
    SELECT * FROM "PasswordResetOtp"
    WHERE "role" = ${input.role}
      AND "accountId" = ${input.accountId}
      AND "usedAt" IS NULL
    ORDER BY "createdAt" DESC
    LIMIT 1
  `;
  const rec = rows[0];
  if (!rec) {
    return { ok: false, error: "No active OTP request found. Request a new OTP key." };
  }

  const nowIso = new Date().toISOString();
  if (new Date(rec.expiresAt).getTime() < Date.now()) {
    await prisma.$executeRaw`
      UPDATE "PasswordResetOtp" SET "usedAt" = ${nowIso}, "updatedAt" = ${nowIso} WHERE "id" = ${rec.id}
    `;
    return { ok: false, error: "This OTP key has expired. Request a new OTP key." };
  }

  if (Number(rec.attempts) >= MAX_OTP_ATTEMPTS) {
    await prisma.$executeRaw`
      UPDATE "PasswordResetOtp" SET "usedAt" = ${nowIso}, "updatedAt" = ${nowIso} WHERE "id" = ${rec.id}
    `;
    return { ok: false, error: "Too many incorrect OTP attempts. Request a new OTP key." };
  }

  if (!verifyOtpSecret(rec.otpSalt, cleanCode, rec.otpHash)) {
    const nextAttempts = Number(rec.attempts) + 1;
    await prisma.$executeRaw`
      UPDATE "PasswordResetOtp"
      SET "attempts" = ${nextAttempts},
          "updatedAt" = ${nowIso}
      WHERE "id" = ${rec.id}
    `;
    const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
    return {
      ok: false,
      error:
        remaining > 0
          ? `Invalid OTP key (${remaining} attempt${remaining === 1 ? "" : "s"} remaining).`
          : "Too many incorrect OTP attempts. Request a new OTP key.",
    };
  }

  const resetToken = crypto.randomBytes(32).toString("hex");
  const resetTokenHash = hashOtpSecret(rec.otpSalt, resetToken);
  const extendedExpiry = new Date(Date.now() + OTP_TTL_MS).toISOString();

  await prisma.$executeRaw`
    UPDATE "PasswordResetOtp"
    SET "resetTokenHash" = ${resetTokenHash},
        "verifiedAt" = ${nowIso},
        "expiresAt" = ${extendedExpiry},
        "updatedAt" = ${nowIso}
    WHERE "id" = ${rec.id}
  `;

  return { ok: true, resetToken };
}

export async function consumePasswordResetToken(input: {
  role: ResetPortalRole;
  accountId: string;
  resetToken: string;
}): Promise<boolean> {
  await ensurePasswordResetSchema();
  const cleanToken = String(input.resetToken || "").trim();
  if (!cleanToken) return false;

  const rows = await prisma.$queryRaw<PasswordResetOtpRow[]>`
    SELECT * FROM "PasswordResetOtp"
    WHERE "role" = ${input.role}
      AND "accountId" = ${input.accountId}
      AND "usedAt" IS NULL
      AND "verifiedAt" IS NOT NULL
      AND "resetTokenHash" IS NOT NULL
    ORDER BY "createdAt" DESC
    LIMIT 1
  `;
  const rec = rows[0];
  if (!rec || !rec.resetTokenHash) return false;
  if (new Date(rec.expiresAt).getTime() < Date.now()) return false;
  if (!verifyOtpSecret(rec.otpSalt, cleanToken, rec.resetTokenHash)) return false;

  const nowIso = new Date().toISOString();
  await prisma.$executeRaw`
    UPDATE "PasswordResetOtp"
    SET "usedAt" = ${nowIso},
        "updatedAt" = ${nowIso}
    WHERE "id" = ${rec.id}
  `;
  return true;
}


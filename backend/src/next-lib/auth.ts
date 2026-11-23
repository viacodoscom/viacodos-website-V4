import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cookies } from "../shims/next-headers";
import { SignJWT, jwtVerify } from "jose";

const globalForAuth = globalThis as unknown as { __vcEphemeralAuthSecret?: string };
const RUNTIME_AUTH_SECRET_FILE = path.join(os.tmpdir(), "viacodos-runtime-auth.secret");

function getAuthSecretKey(): Uint8Array {
  const configured = process.env.AUTH_SECRET;
  if (configured && configured.length > 0) {
    return new TextEncoder().encode(configured);
  }
  if (!globalForAuth.__vcEphemeralAuthSecret) {
    try {
      if (fs.existsSync(RUNTIME_AUTH_SECRET_FILE)) {
        const stored = fs.readFileSync(RUNTIME_AUTH_SECRET_FILE, "utf8").trim();
        if (stored.length >= 32) {
          globalForAuth.__vcEphemeralAuthSecret = stored;
        }
      }
    } catch {
      // Fall through to generate a runtime secret
    }
  }
  if (!globalForAuth.__vcEphemeralAuthSecret) {
    const generated = crypto.randomBytes(32).toString("hex");
    globalForAuth.__vcEphemeralAuthSecret = generated;
    try {
      fs.writeFileSync(RUNTIME_AUTH_SECRET_FILE, generated, { encoding: "utf8", mode: 0o600 });
    } catch {
      // Ignore read-only tmpfs environments
    }
  }
  return new TextEncoder().encode(globalForAuth.__vcEphemeralAuthSecret);
}

const SECRET_KEY = getAuthSecretKey();

export const ADMIN_COOKIE = "vc_admin_session";
export const CLIENT_COOKIE = "vc_client_session";
export const ENGINEER_COOKIE = "vc_engineer_session";

export const SESSION_TIMEOUT_DAYS = 30;
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * SESSION_TIMEOUT_DAYS;
export const SESSION_JWT_EXPIRATION = `${SESSION_TIMEOUT_DAYS}d`;

export interface AdminSessionPayload {
  userId: string;
  email: string;
  name: string;
  role: string;
  kind: "admin";
}

export interface ClientSessionPayload {
  clientId: string;
  email: string;
  name: string;
  companyName: string;
  verificationStatus: string;
  kind: "client";
}

export interface EngineerSessionPayload {
  engineerId: string;
  talentId: string;
  profileCode: string;
  email: string;
  name: string;
  roleTitle: string;
  kind: "engineer";
}

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS).toString("hex");
  return `scrypt$N=${SCRYPT_PARAMS.N},r=${SCRYPT_PARAMS.r},p=${SCRYPT_PARAMS.p}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (storedHash.startsWith("scrypt$")) {
    const parts = storedHash.split("$");
    if (parts.length !== 4) return false;
    const [, paramStr, salt, originalHex] = parts;
    const params: Record<string, number> = {};
    for (const seg of paramStr.split(",")) {
      const [k, v] = seg.split("=");
      params[k] = Number(v);
    }
    const derived = crypto.scryptSync(password, salt, 64, {
      N: params.N || 16384,
      r: params.r || 8,
      p: params.p || 1,
    });
    const original = Buffer.from(originalHex, "hex");
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  }

  // Legacy salt:hex scrypt format support
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export async function signAdminToken(payload: AdminSessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("via-codos")
    .setAudience("via-codos-admin")
    .setIssuedAt()
    .setExpirationTime(SESSION_JWT_EXPIRATION)
    .sign(SECRET_KEY);
}

export async function signClientToken(payload: ClientSessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("via-codos")
    .setAudience("via-codos-client")
    .setIssuedAt()
    .setExpirationTime(SESSION_JWT_EXPIRATION)
    .sign(SECRET_KEY);
}

export async function signEngineerToken(payload: EngineerSessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("via-codos")
    .setAudience("via-codos-engineer")
    .setIssuedAt()
    .setExpirationTime(SESSION_JWT_EXPIRATION)
    .sign(SECRET_KEY);
}

export async function verifyAdminToken(token: string): Promise<AdminSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET_KEY, {
      issuer: "via-codos",
      audience: "via-codos-admin",
    });
    if (payload.kind !== "admin") return null;
    return payload as unknown as AdminSessionPayload;
  } catch {
    return null;
  }
}

export async function verifyClientToken(token: string): Promise<ClientSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET_KEY, {
      issuer: "via-codos",
      audience: "via-codos-client",
    });
    if (payload.kind !== "client") return null;
    return payload as unknown as ClientSessionPayload;
  } catch {
    return null;
  }
}

export function hasAdminRole(
  session: AdminSessionPayload | null,
  allowedRoles: string[]
): boolean {
  if (!session) return false;
  return allowedRoles.includes(session.role);
}

export async function getAdminSession(): Promise<AdminSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  return verifyAdminToken(token);
}

export async function getClientSession(): Promise<ClientSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(CLIENT_COOKIE)?.value;
  if (!token) return null;
  return verifyClientToken(token);
}

export async function verifyEngineerToken(token: string): Promise<EngineerSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET_KEY, {
      issuer: "via-codos",
      audience: "via-codos-engineer",
    });
    if (payload.kind !== "engineer") return null;
    return payload as unknown as EngineerSessionPayload;
  } catch {
    return null;
  }
}

export async function getEngineerSession(): Promise<EngineerSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ENGINEER_COOKIE)?.value;
  if (!token) return null;
  return verifyEngineerToken(token);
}


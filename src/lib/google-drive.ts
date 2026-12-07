import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { decryptSensitive, encryptSensitive } from "@/lib/security";

export const DEFAULT_GOOGLE_DRIVE_FOLDER_ID = "1KSDPTaCRlOeZKSV6OnN8x12mSGRIuJMW";

export type GoogleDriveUploadStatus =
  | "NOT_STARTED"
  | "UPLOADED"
  | "NEEDS_DRIVE_CREDENTIALS"
  | "NEEDS_FOLDER_ID"
  | "FAILED";

export interface InterviewMetaRow {
  interviewId: string;
  token: string;
  interviewMode: "AI" | "LIVE" | "AGENT";
  meetingCode: string | null;
  targetDriveFolderId: string | null;
  driveFileId: string | null;
  driveFileUrl: string | null;
  driveFileName: string | null;
  driveUploadStatus: GoogleDriveUploadStatus;
  driveUploadError: string | null;
  recordedAt: string | null;
  updatedAt: string;
  meetingPlatform?: string | null;
  externalMeetingUrl?: string | null;
  externalMeetingId?: string | null;
  externalMeetingPassword?: string | null;
}

export interface ExternalInterviewMeetingRow {
  interviewId: string;
  platform: string;
  meetingUrl: string;
  meetingCodeId: string | null;
  passcode: string | null;
  updatedAt: string;
}

interface GoogleDriveConfigRow {
  id: string;
  folderId: string | null;
  folderUrl: string | null;
  authMode: string; // SERVICE_ACCOUNT | OAUTH_REFRESH | ENV_ONLY
  credentialsEncrypted: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

export interface StoredDriveCredentials {
  authMode: "SERVICE_ACCOUNT" | "OAUTH_REFRESH";
  clientEmail?: string;
  privateKey?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  oauthRefreshToken?: string;
}

const DRIVE_SCHEMA_VERSION = 2;
const globalForDrive = globalThis as unknown as {
  __vcDriveSchemaReady?: Promise<void>;
  __vcDriveSchemaVer?: number;
};

async function initDriveAndInterviewTables(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "InterviewMetadata" (
      "interviewId" TEXT NOT NULL PRIMARY KEY,
      "token" TEXT NOT NULL UNIQUE,
      "interviewMode" TEXT NOT NULL DEFAULT 'AI',
      "meetingCode" TEXT,
      "targetDriveFolderId" TEXT,
      "driveFileId" TEXT,
      "driveFileUrl" TEXT,
      "driveFileName" TEXT,
      "driveUploadStatus" TEXT NOT NULL DEFAULT 'NOT_STARTED',
      "driveUploadError" TEXT,
      "recordedAt" TEXT,
      "updatedAt" TEXT NOT NULL
    )
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "GoogleDriveConfig" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "folderId" TEXT,
      "folderUrl" TEXT,
      "authMode" TEXT NOT NULL DEFAULT 'ENV_ONLY',
      "credentialsEncrypted" TEXT,
      "updatedBy" TEXT,
      "updatedAt" TEXT NOT NULL
    )
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "InterviewExternalMeeting" (
      "interviewId" TEXT NOT NULL PRIMARY KEY,
      "platform" TEXT NOT NULL DEFAULT 'VIACODOS',
      "meetingUrl" TEXT NOT NULL,
      "meetingCodeId" TEXT,
      "passcode" TEXT,
      "updatedAt" TEXT NOT NULL
    )
  `);
}

export async function ensureInterviewMetaSchema(): Promise<void> {
  if (
    !globalForDrive.__vcDriveSchemaReady ||
    globalForDrive.__vcDriveSchemaVer !== DRIVE_SCHEMA_VERSION
  ) {
    globalForDrive.__vcDriveSchemaVer = DRIVE_SCHEMA_VERSION;
    globalForDrive.__vcDriveSchemaReady = initDriveAndInterviewTables().catch((err) => {
      globalForDrive.__vcDriveSchemaReady = undefined;
      globalForDrive.__vcDriveSchemaVer = undefined;
      throw err;
    });
  }
  await globalForDrive.__vcDriveSchemaReady;
}

/**
 * Extracts a clean Google Drive Folder ID from either a full Google Drive folder URL
 * (e.g. https://drive.google.com/drive/folders/1AbC...) or a raw folder ID string.
 */
export function extractGoogleDriveFolderId(raw: string | null | undefined): string | null {
  const input = String(raw || "").trim();
  if (!input) return null;

  // Match /folders/<id> inside Google Drive URLs
  const folderMatch = input.match(/\/folders\/([a-zA-Z0-9_-]{10,120})/);
  if (folderMatch?.[1]) return folderMatch[1];

  // Match ?id=<id> query parameter
  const queryIdMatch = input.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/);
  if (queryIdMatch?.[1]) return queryIdMatch[1];

  // Raw alphanumeric/hyphen/underscore Drive Folder ID
  if (/^[a-zA-Z0-9_-]{10,120}$/.test(input)) {
    return input;
  }

  return null;
}

function sanitizeHumanSegment(value: string, fallback: string, maxLen = 48): string {
  const cleaned = String(value || "")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen)
    .trim();
  return cleaned || fallback;
}

function sanitizeDiskSegment(value: string, fallback: string, maxLen = 36): string {
  const cleaned = String(value || "")
    .replace(/[^a-zA-Z0-9-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLen);
  return cleaned || fallback;
}

/**
 * Builds both the human-readable Google Drive video name and a path-safe local disk name
 * using the engineer's Staff ID, client name / company, and recording date & time.
 */
export function buildInterviewRecordingFilename(input: {
  profileCode: string;
  companyName?: string | null;
  clientName?: string | null;
  recordedAt?: Date;
}): { driveName: string; diskBaseName: string; dateTimeStamp: string } {
  const dt = input.recordedAt ?? new Date();
  const iso = dt.toISOString(); // 2026-11-21T16:05:30.123Z
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 19).replace(/:/g, "-");
  const dateTimeStamp = `${datePart}_${timePart}`;

  const staffId = sanitizeHumanSegment(input.profileCode, "STAFF", 24);
  const orgOrClient = input.companyName?.trim()
    ? input.clientName?.trim()
      ? `${input.companyName.trim()} (${input.clientName.trim()})`
      : input.companyName.trim()
    : input.clientName?.trim() || "Client";
  const safeClientHuman = sanitizeHumanSegment(orgOrClient, "Client", 60);

  const driveName = `${staffId} - ${safeClientHuman} - ${datePart} ${timePart}.webm`;

  const diskStaff = sanitizeDiskSegment(input.profileCode, "STAFF", 24);
  const diskClient = sanitizeDiskSegment(
    input.companyName || input.clientName || "Client",
    "Client",
    36
  );
  const randSuffix = crypto.randomBytes(3).toString("hex");
  const diskBaseName = `${diskStaff}_${diskClient}_${dateTimeStamp}_${randSuffix}`;

  return { driveName, diskBaseName, dateTimeStamp };
}

export async function upsertInterviewMeta(input: {
  interviewId: string;
  token: string;
  interviewMode?: "AI" | "LIVE" | "AGENT";
  meetingCode?: string | null;
  targetDriveFolderId?: string | null;
  driveFileId?: string | null;
  driveFileUrl?: string | null;
  driveFileName?: string | null;
  driveUploadStatus?: GoogleDriveUploadStatus;
  driveUploadError?: string | null;
  recordedAt?: string | null;
}): Promise<InterviewMetaRow> {
  await ensureInterviewMetaSchema();
  const existing = await getInterviewMetaById(input.interviewId);
  const now = new Date().toISOString();

  const row: InterviewMetaRow = {
    interviewId: input.interviewId,
    token: input.token,
    interviewMode: input.interviewMode ?? existing?.interviewMode ?? "AI",
    meetingCode:
      input.meetingCode !== undefined ? input.meetingCode : existing?.meetingCode ?? null,
    targetDriveFolderId:
      input.targetDriveFolderId !== undefined
        ? input.targetDriveFolderId
        : existing?.targetDriveFolderId ?? null,
    driveFileId:
      input.driveFileId !== undefined ? input.driveFileId : existing?.driveFileId ?? null,
    driveFileUrl:
      input.driveFileUrl !== undefined ? input.driveFileUrl : existing?.driveFileUrl ?? null,
    driveFileName:
      input.driveFileName !== undefined ? input.driveFileName : existing?.driveFileName ?? null,
    driveUploadStatus:
      input.driveUploadStatus ?? existing?.driveUploadStatus ?? "NOT_STARTED",
    driveUploadError:
      input.driveUploadError !== undefined
        ? input.driveUploadError
        : existing?.driveUploadError ?? null,
    recordedAt:
      input.recordedAt !== undefined ? input.recordedAt : existing?.recordedAt ?? null,
    updatedAt: now,
  };

  if (existing) {
    await prisma.$executeRaw`
      UPDATE "InterviewMetadata"
      SET "token" = ${row.token},
          "interviewMode" = ${row.interviewMode},
          "meetingCode" = ${row.meetingCode},
          "targetDriveFolderId" = ${row.targetDriveFolderId},
          "driveFileId" = ${row.driveFileId},
          "driveFileUrl" = ${row.driveFileUrl},
          "driveFileName" = ${row.driveFileName},
          "driveUploadStatus" = ${row.driveUploadStatus},
          "driveUploadError" = ${row.driveUploadError},
          "recordedAt" = ${row.recordedAt},
          "updatedAt" = ${row.updatedAt}
      WHERE "interviewId" = ${row.interviewId}
    `;
  } else {
    await prisma.$executeRaw`
      INSERT INTO "InterviewMetadata" (
        "interviewId", "token", "interviewMode", "meetingCode", "targetDriveFolderId",
        "driveFileId", "driveFileUrl", "driveFileName", "driveUploadStatus",
        "driveUploadError", "recordedAt", "updatedAt"
      ) VALUES (
        ${row.interviewId}, ${row.token}, ${row.interviewMode}, ${row.meetingCode},
        ${row.targetDriveFolderId}, ${row.driveFileId}, ${row.driveFileUrl},
        ${row.driveFileName}, ${row.driveUploadStatus}, ${row.driveUploadError},
        ${row.recordedAt}, ${row.updatedAt}
      )
    `;
  }

  return row;
}

export async function upsertExternalInterviewMeeting(input: {
  interviewId: string;
  platform: string;
  meetingUrl: string;
  meetingCodeId?: string | null;
  passcode?: string | null;
}): Promise<ExternalInterviewMeetingRow> {
  await ensureInterviewMetaSchema();
  const now = new Date().toISOString();
  const existing = await prisma.$queryRaw<ExternalInterviewMeetingRow[]>`
    SELECT * FROM "InterviewExternalMeeting" WHERE "interviewId" = ${input.interviewId} LIMIT 1
  `;
  const row: ExternalInterviewMeetingRow = {
    interviewId: input.interviewId,
    platform: input.platform,
    meetingUrl: input.meetingUrl,
    meetingCodeId: input.meetingCodeId ?? null,
    passcode: input.passcode ?? null,
    updatedAt: now,
  };
  if (existing[0]) {
    await prisma.$executeRaw`
      UPDATE "InterviewExternalMeeting"
      SET "platform" = ${row.platform},
          "meetingUrl" = ${row.meetingUrl},
          "meetingCodeId" = ${row.meetingCodeId},
          "passcode" = ${row.passcode},
          "updatedAt" = ${row.updatedAt}
      WHERE "interviewId" = ${row.interviewId}
    `;
  } else {
    await prisma.$executeRaw`
      INSERT INTO "InterviewExternalMeeting" (
        "interviewId", "platform", "meetingUrl", "meetingCodeId", "passcode", "updatedAt"
      ) VALUES (
        ${row.interviewId}, ${row.platform}, ${row.meetingUrl}, ${row.meetingCodeId}, ${row.passcode}, ${row.updatedAt}
      )
    `;
  }
  return row;
}

export async function deleteExternalInterviewMeeting(interviewId: string): Promise<void> {
  await ensureInterviewMetaSchema();
  await prisma.$executeRaw`
    DELETE FROM "InterviewExternalMeeting" WHERE "interviewId" = ${interviewId}
  `;
}

export async function getInterviewMetaById(
  interviewId: string
): Promise<InterviewMetaRow | null> {
  await ensureInterviewMetaSchema();
  const [rows, extRows] = await Promise.all([
    prisma.$queryRaw<InterviewMetaRow[]>`
      SELECT * FROM "InterviewMetadata" WHERE "interviewId" = ${interviewId} LIMIT 1
    `,
    prisma.$queryRaw<ExternalInterviewMeetingRow[]>`
      SELECT * FROM "InterviewExternalMeeting" WHERE "interviewId" = ${interviewId} LIMIT 1
    `,
  ]);
  const base = rows[0] ?? null;
  if (!base) return null;
  const ext = extRows[0] ?? null;
  return {
    ...base,
    meetingPlatform: ext?.platform ?? null,
    externalMeetingUrl: ext?.meetingUrl ?? null,
    externalMeetingId: ext?.meetingCodeId ?? null,
    externalMeetingPassword: ext?.passcode ?? null,
  };
}

export async function getInterviewMetaByToken(
  token: string
): Promise<InterviewMetaRow | null> {
  await ensureInterviewMetaSchema();
  const rows = await prisma.$queryRaw<InterviewMetaRow[]>`
    SELECT * FROM "InterviewMetadata" WHERE "token" = ${token} LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function getInterviewMetaByMeetingCode(
  meetingCode: string
): Promise<InterviewMetaRow | null> {
  await ensureInterviewMetaSchema();
  const rows = await prisma.$queryRaw<InterviewMetaRow[]>`
    SELECT * FROM "InterviewMetadata" WHERE "meetingCode" = ${meetingCode} LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function listInterviewMetaMap(
  interviewIds: string[]
): Promise<Map<string, InterviewMetaRow>> {
  await ensureInterviewMetaSchema();
  if (interviewIds.length === 0) return new Map();
  const [rows, extRows] = await Promise.all([
    prisma.$queryRaw<InterviewMetaRow[]>`
      SELECT * FROM "InterviewMetadata"
    `,
    prisma.$queryRaw<ExternalInterviewMeetingRow[]>`
      SELECT * FROM "InterviewExternalMeeting"
    `,
  ]);
  const extMap = new Map<string, ExternalInterviewMeetingRow>(
    extRows.map((e) => [e.interviewId, e])
  );
  const idSet = new Set(interviewIds);
  const map = new Map<string, InterviewMetaRow>();
  for (const r of rows) {
    if (idSet.has(r.interviewId)) {
      const ext = extMap.get(r.interviewId);
      map.set(r.interviewId, {
        ...r,
        meetingPlatform: ext?.platform ?? null,
        externalMeetingUrl: ext?.meetingUrl ?? null,
        externalMeetingId: ext?.meetingCodeId ?? null,
        externalMeetingPassword: ext?.passcode ?? null,
      });
    }
  }
  return map;
}

function parseEnvCredentials(): StoredDriveCredentials | null {
  const saJsonRaw = process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON?.trim();
  if (saJsonRaw) {
    try {
      const parsed = JSON.parse(saJsonRaw) as { client_email?: string; private_key?: string };
      if (parsed.client_email && parsed.private_key) {
        return {
          authMode: "SERVICE_ACCOUNT",
          clientEmail: parsed.client_email.trim(),
          privateKey: parsed.private_key.replace(/\\n/g, "\n"),
        };
      }
    } catch {
      // Ignore malformed JSON env var
    }
  }

  const clientEmail = process.env.GOOGLE_DRIVE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.GOOGLE_DRIVE_PRIVATE_KEY?.trim();
  if (clientEmail && privateKey) {
    return {
      authMode: "SERVICE_ACCOUNT",
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n"),
    };
  }

  const oauthClientId = process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID?.trim();
  const oauthClientSecret = process.env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET?.trim();
  const oauthRefreshToken = process.env.GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN?.trim();
  if (oauthClientId && oauthClientSecret && oauthRefreshToken) {
    return {
      authMode: "OAUTH_REFRESH",
      oauthClientId,
      oauthClientSecret,
      oauthRefreshToken,
    };
  }

  return null;
}

export async function getEffectiveGoogleDriveConfig(): Promise<{
  folderId: string | null;
  folderUrl: string | null;
  credentials: StoredDriveCredentials | null;
  source: "ADMIN_DB" | "ENV" | "NONE";
  updatedAt: string | null;
  updatedBy: string | null;
}> {
  await ensureInterviewMetaSchema();
  const rows = await prisma.$queryRaw<GoogleDriveConfigRow[]>`
    SELECT * FROM "GoogleDriveConfig" WHERE "id" = 'default' LIMIT 1
  `;
  const dbRow = rows[0] ?? null;
  const envFolderId = extractGoogleDriveFolderId(
    process.env.GOOGLE_DRIVE_FOLDER_ID || process.env.GOOGLE_DRIVE_FOLDER_URL
  );
  const envCreds = parseEnvCredentials();

  let dbCreds: StoredDriveCredentials | null = null;
  if (dbRow?.credentialsEncrypted) {
    const raw = decryptSensitive(dbRow.credentialsEncrypted);
    if (raw) {
      try {
        dbCreds = JSON.parse(raw) as StoredDriveCredentials;
      } catch {
        dbCreds = null;
      }
    }
  }

  const folderId = dbRow?.folderId || envFolderId || DEFAULT_GOOGLE_DRIVE_FOLDER_ID;
  const folderUrl =
    dbRow?.folderUrl ||
    process.env.GOOGLE_DRIVE_FOLDER_URL?.trim() ||
    (folderId ? `https://drive.google.com/drive/folders/${folderId}` : null);
  const credentials = dbCreds || envCreds;

  const source =
    dbRow && (dbRow.folderId || dbCreds)
      ? "ADMIN_DB"
      : envFolderId || envCreds
        ? "ENV"
        : "NONE";

  return {
    folderId,
    folderUrl,
    credentials,
    source,
    updatedAt: dbRow?.updatedAt ?? null,
    updatedBy: dbRow?.updatedBy ?? null,
  };
}

export async function saveGoogleDriveAdminConfig(input: {
  folderUrlOrId: string;
  serviceAccountJson?: string | null;
  oauthClientId?: string | null;
  oauthClientSecret?: string | null;
  oauthRefreshToken?: string | null;
  clearCredentials?: boolean;
  updatedBy: string;
}): Promise<{ folderId: string | null; folderUrl: string | null; hasCredentials: boolean }> {
  await ensureInterviewMetaSchema();
  const existing = await prisma.$queryRaw<GoogleDriveConfigRow[]>`
    SELECT * FROM "GoogleDriveConfig" WHERE "id" = 'default' LIMIT 1
  `;
  const prev = existing[0] ?? null;

  const rawFolder = input.folderUrlOrId.trim();
  const extractedId = rawFolder ? extractGoogleDriveFolderId(rawFolder) : null;
  if (rawFolder && !extractedId) {
    throw new Error(
      "Invalid Google Drive folder URL or ID. Paste a URL like https://drive.google.com/drive/folders/<ID>."
    );
  }

  let nextEncryptedCreds = input.clearCredentials ? null : prev?.credentialsEncrypted ?? null;
  let authMode = prev?.authMode ?? "ENV_ONLY";

  const saRaw = String(input.serviceAccountJson || "").trim();
  if (saRaw) {
    const parsed = JSON.parse(saRaw) as { client_email?: string; private_key?: string };
    if (!parsed.client_email || !parsed.private_key) {
      throw new Error(
        "Service Account JSON must contain 'client_email' and 'private_key'."
      );
    }
    const creds: StoredDriveCredentials = {
      authMode: "SERVICE_ACCOUNT",
      clientEmail: parsed.client_email.trim(),
      privateKey: parsed.private_key.replace(/\\n/g, "\n"),
    };
    nextEncryptedCreds = encryptSensitive(JSON.stringify(creds));
    authMode = "SERVICE_ACCOUNT";
  } else if (
    input.oauthClientId?.trim() &&
    input.oauthClientSecret?.trim() &&
    input.oauthRefreshToken?.trim()
  ) {
    const creds: StoredDriveCredentials = {
      authMode: "OAUTH_REFRESH",
      oauthClientId: input.oauthClientId.trim(),
      oauthClientSecret: input.oauthClientSecret.trim(),
      oauthRefreshToken: input.oauthRefreshToken.trim(),
    };
    nextEncryptedCreds = encryptSensitive(JSON.stringify(creds));
    authMode = "OAUTH_REFRESH";
  }

  const folderUrl = extractedId
    ? `https://drive.google.com/drive/folders/${extractedId}`
    : null;
  const now = new Date().toISOString();

  if (prev) {
    await prisma.$executeRaw`
      UPDATE "GoogleDriveConfig"
      SET "folderId" = ${extractedId},
          "folderUrl" = ${folderUrl},
          "authMode" = ${authMode},
          "credentialsEncrypted" = ${nextEncryptedCreds},
          "updatedBy" = ${input.updatedBy},
          "updatedAt" = ${now}
      WHERE "id" = 'default'
    `;
  } else {
    await prisma.$executeRaw`
      INSERT INTO "GoogleDriveConfig" (
        "id", "folderId", "folderUrl", "authMode", "credentialsEncrypted", "updatedBy", "updatedAt"
      ) VALUES (
        'default', ${extractedId}, ${folderUrl}, ${authMode}, ${nextEncryptedCreds}, ${input.updatedBy}, ${now}
      )
    `;
  }

  return {
    folderId: extractedId,
    folderUrl,
    hasCredentials: Boolean(nextEncryptedCreds || parseEnvCredentials()),
  };
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64url");
}

async function fetchGoogleAccessToken(creds: StoredDriveCredentials): Promise<string> {
  if (creds.authMode === "OAUTH_REFRESH") {
    const body = new URLSearchParams({
      client_id: creds.oauthClientId || "",
      client_secret: creds.oauthClientSecret || "",
      refresh_token: creds.oauthRefreshToken || "",
      grant_type: "refresh_token",
    });
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const json = (await res.json()) as { access_token?: string; error_description?: string; error?: string };
    if (!res.ok || !json.access_token) {
      throw new Error(json.error_description || json.error || "Failed to refresh Google OAuth token.");
    }
    return json.access_token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive",
      aud: "https://oauth2.googleapis.com/token",
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );
  const signingInput = `${header}.${claimSet}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  const signature = base64UrlEncode(signer.sign(creds.privateKey || ""));
  const assertion = `${signingInput}.${signature}`;

  const tokenBody = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenBody.toString(),
  });
  const json = (await res.json()) as { access_token?: string; error_description?: string; error?: string };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || "Failed to mint Google Service Account token."
    );
  }
  return json.access_token;
}

export async function uploadRecordingToGoogleDrive(input: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  targetFolderId?: string | null;
}): Promise<{
  ok: boolean;
  status: GoogleDriveUploadStatus;
  fileId?: string;
  webViewLink?: string;
  fileName: string;
  folderId?: string | null;
  error?: string;
}> {
  const cfg = await getEffectiveGoogleDriveConfig();
  const folderId = input.targetFolderId?.trim() || cfg.folderId || DEFAULT_GOOGLE_DRIVE_FOLDER_ID;

  if (!folderId) {
    return {
      ok: false,
      status: "NEEDS_FOLDER_ID",
      fileName: input.fileName,
      folderId: null,
      error: "No Google Drive Folder ID is configured for this interview or globally.",
    };
  }

  if (!cfg.credentials) {
    return {
      ok: false,
      status: "NEEDS_DRIVE_CREDENTIALS",
      fileName: input.fileName,
      folderId,
      error:
        "Google Drive credentials (Service Account JSON or OAuth refresh token) are not configured yet.",
    };
  }

  try {
    const accessToken = await fetchGoogleAccessToken(cfg.credentials);
    const metadataJson = JSON.stringify({
      name: input.fileName,
      parents: [folderId],
      mimeType: input.mimeType,
    });

    // Use Drive v3 Resumable Upload so larger video recordings (> 5 MB) upload reliably without multipart size limits
    const initRes = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,webViewLink",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": input.mimeType,
          "X-Upload-Content-Length": String(input.buffer.length),
        },
        body: metadataJson,
      }
    );

    const uploadSessionUrl = initRes.headers.get("location");
    if (!initRes.ok || !uploadSessionUrl) {
      const errBody = await initRes.text().catch(() => "");
      let parsedMsg = `Google Drive HTTP ${initRes.status}`;
      try {
        const j = JSON.parse(errBody) as { error?: { message?: string } };
        if (j?.error?.message) parsedMsg = j.error.message;
      } catch {
        // Keep HTTP fallback message
      }
      return {
        ok: false,
        status: "FAILED",
        fileName: input.fileName,
        folderId,
        error: parsedMsg,
      };
    }

    const putRes = await fetch(uploadSessionUrl, {
      method: "PUT",
      headers: {
        "Content-Type": input.mimeType,
        "Content-Length": String(input.buffer.length),
      },
      body: new Uint8Array(input.buffer),
    });

    const uploadJson = (await putRes.json().catch(() => ({}))) as {
      id?: string;
      name?: string;
      webViewLink?: string;
      error?: { message?: string };
    };

    if (!putRes.ok || !uploadJson.id) {
      return {
        ok: false,
        status: "FAILED",
        fileName: input.fileName,
        folderId,
        error: uploadJson.error?.message || `Google Drive HTTP ${putRes.status}`,
      };
    }

    return {
      ok: true,
      status: "UPLOADED",
      fileId: uploadJson.id,
      webViewLink:
        uploadJson.webViewLink || `https://drive.google.com/file/d/${uploadJson.id}/view`,
      fileName: uploadJson.name || input.fileName,
      folderId,
    };
  } catch (err) {
    return {
      ok: false,
      status: "FAILED",
      fileName: input.fileName,
      folderId,
      error: err instanceof Error ? err.message : "Google Drive upload failed.",
    };
  }
}

export interface GoogleDriveFolderFileItem {
  fileId: string;
  name: string;
  webViewLink: string;
  mimeType: string | null;
  sizeBytes: number | null;
  createdTime: string | null;
}

export async function listGoogleDriveFolderFiles(limit = 50): Promise<{
  configured: boolean;
  folderId: string | null;
  folderUrl: string | null;
  files: GoogleDriveFolderFileItem[];
  error?: string;
}> {
  const cfg = await getEffectiveGoogleDriveConfig();
  if (!cfg.folderId) {
    return {
      configured: false,
      folderId: null,
      folderUrl: null,
      files: [],
      error: "Google Drive folder ID is not configured.",
    };
  }

  if (!cfg.credentials) {
    return {
      configured: false,
      folderId: cfg.folderId,
      folderUrl: cfg.folderUrl,
      files: [],
    };
  }

  try {
    const token = await fetchGoogleAccessToken(cfg.credentials);
    const query = encodeURIComponent(`'${cfg.folderId}' in parents and trashed = false`);
    const fields = encodeURIComponent(
      "files(id,name,webViewLink,mimeType,size,createdTime)"
    );
    const safeLimit = Math.max(1, Math.min(100, limit));
    const url = `https://www.googleapis.com/drive/v3/files?q=${query}&supportsAllDrives=true&includeItemsFromAllDrives=true&orderBy=createdTime%20desc&pageSize=${safeLimit}&fields=${fields}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as {
      files?: Array<{
        id?: string;
        name?: string;
        webViewLink?: string;
        mimeType?: string;
        size?: string;
        createdTime?: string;
      }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      return {
        configured: true,
        folderId: cfg.folderId,
        folderUrl: cfg.folderUrl,
        files: [],
        error: json.error?.message || `Google Drive HTTP ${res.status}`,
      };
    }

    const files: GoogleDriveFolderFileItem[] = (json.files || [])
      .filter((f) => Boolean(f.id && f.name))
      .map((f) => ({
        fileId: String(f.id),
        name: String(f.name),
        webViewLink:
          f.webViewLink || `https://drive.google.com/file/d/${String(f.id)}/view`,
        mimeType: f.mimeType || null,
        sizeBytes: f.size ? Number(f.size) || null : null,
        createdTime: f.createdTime || null,
      }));

    return {
      configured: true,
      folderId: cfg.folderId,
      folderUrl: cfg.folderUrl,
      files,
    };
  } catch (err) {
    return {
      configured: true,
      folderId: cfg.folderId,
      folderUrl: cfg.folderUrl,
      files: [],
      error: err instanceof Error ? err.message : "Failed to list Google Drive files.",
    };
  }
}


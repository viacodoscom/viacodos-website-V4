import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveUploadStorageDir } from "@/lib/security";
import { prisma } from "@/lib/prisma";

const MAX_DB_MIRROR_BYTES = 15 * 1024 * 1024;

async function ensureStoredFileSchema(): Promise<void> {
  const g = globalThis as unknown as { __vcStoredFileSchemaReady?: Promise<void> };
  if (!g.__vcStoredFileSchemaReady) {
    g.__vcStoredFileSchemaReady = prisma
      .$executeRawUnsafe(
        `
        CREATE TABLE IF NOT EXISTS "StoredFileObject" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "bucket" TEXT NOT NULL,
          "objectKey" TEXT NOT NULL,
          "contentType" TEXT NOT NULL,
          "dataBase64" TEXT NOT NULL,
          "createdAt" TEXT NOT NULL
        )
      `
      )
      .then(() => undefined)
      .catch((err) => {
        g.__vcStoredFileSchemaReady = undefined;
        throw err;
      });
  }
  await g.__vcStoredFileSchemaReady;
}

async function saveFileToDb(
  bucket: StorageBucket,
  safeKey: string,
  buffer: Buffer,
  contentType: string
): Promise<void> {
  if (buffer.length > MAX_DB_MIRROR_BYTES) return;
  await ensureStoredFileSchema();
  const id = `${bucket}/${safeKey}`;
  const dataBase64 = buffer.toString("base64");
  const createdAtIso = new Date().toISOString();
  const updated = await prisma.$executeRaw`
    UPDATE "StoredFileObject"
    SET "contentType" = ${contentType || "application/octet-stream"},
        "dataBase64" = ${dataBase64},
        "createdAt" = ${createdAtIso}
    WHERE "id" = ${id}
  `;
  if (Number(updated) === 0) {
    try {
      await prisma.$executeRaw`
        INSERT INTO "StoredFileObject" ("id", "bucket", "objectKey", "contentType", "dataBase64", "createdAt")
        VALUES (${id}, ${bucket}, ${safeKey}, ${contentType || "application/octet-stream"}, ${dataBase64}, ${createdAtIso})
      `;
    } catch {
      await prisma.$executeRaw`
        UPDATE "StoredFileObject"
        SET "contentType" = ${contentType || "application/octet-stream"},
            "dataBase64" = ${dataBase64},
            "createdAt" = ${createdAtIso}
        WHERE "id" = ${id}
      `;
    }
  }
}

async function readFileFromDb(bucket: StorageBucket, safeKey: string): Promise<Buffer | null> {
  await ensureStoredFileSchema();
  const id = `${bucket}/${safeKey}`;
  const rows = await prisma.$queryRaw<Array<{ dataBase64: string }>>`
    SELECT "dataBase64" FROM "StoredFileObject" WHERE "id" = ${id} LIMIT 1
  `;
  if (!rows[0]?.dataBase64) return null;
  return Buffer.from(rows[0].dataBase64, "base64");
}

async function ensureRecordingChunkSchema(): Promise<void> {
  const g = globalThis as unknown as { __vcRecChunkSchemaReady?: Promise<void> };
  if (!g.__vcRecChunkSchemaReady) {
    g.__vcRecChunkSchemaReady = prisma
      .$executeRawUnsafe(
        `
        CREATE TABLE IF NOT EXISTS "StoredRecordingChunk" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "uploadId" TEXT NOT NULL,
          "chunkIndex" INTEGER NOT NULL,
          "dataBase64" TEXT NOT NULL,
          "createdAt" TEXT NOT NULL
        )
      `
      )
      .then(() => undefined)
      .catch((err) => {
        g.__vcRecChunkSchemaReady = undefined;
        throw err;
      });
  }
  await g.__vcRecChunkSchemaReady;
}

export async function storeRecordingChunkDb(
  uploadId: string,
  chunkIndex: number,
  buffer: Buffer
): Promise<void> {
  await ensureRecordingChunkSchema();
  const cleanId = uploadId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
  if (!cleanId) throw new Error("Invalid recording uploadId.");
  const id = `${cleanId}:${chunkIndex}`;
  const dataBase64 = buffer.toString("base64");
  const now = new Date().toISOString();

  const updated = await prisma.$executeRaw`
    UPDATE "StoredRecordingChunk"
    SET "dataBase64" = ${dataBase64}, "createdAt" = ${now}
    WHERE "id" = ${id}
  `;
  if (Number(updated) === 0) {
    try {
      await prisma.$executeRaw`
        INSERT INTO "StoredRecordingChunk" ("id", "uploadId", "chunkIndex", "dataBase64", "createdAt")
        VALUES (${id}, ${cleanId}, ${chunkIndex}, ${dataBase64}, ${now})
      `;
    } catch {
      await prisma.$executeRaw`
        UPDATE "StoredRecordingChunk"
        SET "dataBase64" = ${dataBase64}, "createdAt" = ${now}
        WHERE "id" = ${id}
      `;
    }
  }
}

export async function assembleAndClearRecordingChunksDb(
  uploadId: string,
  expectedTotalChunks: number
): Promise<Buffer> {
  await ensureRecordingChunkSchema();
  const cleanId = uploadId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
  if (!cleanId) throw new Error("Invalid recording uploadId.");
  const rows = await prisma.$queryRaw<Array<{ chunkIndex: number; dataBase64: string }>>`
    SELECT "chunkIndex", "dataBase64"
    FROM "StoredRecordingChunk"
    WHERE "uploadId" = ${cleanId}
    ORDER BY "chunkIndex" ASC
  `;
  if (rows.length < expectedTotalChunks) {
    throw new Error(
      `Missing recording chunks (${rows.length}/${expectedTotalChunks} uploaded).`
    );
  }
  const buffers = rows
    .slice(0, expectedTotalChunks)
    .map((r) => Buffer.from(r.dataBase64, "base64"));
  await prisma.$executeRaw`
    DELETE FROM "StoredRecordingChunk" WHERE "uploadId" = ${cleanId}
  `.catch(() => {});
  return Buffer.concat(buffers);
}

export type StorageBucket =
  | "uploads"
  | "cvs"
  | "interviews"
  | "custom-cvs"
  | "signed-pdfs"
  | "invoices"
  | "payslips";
export type StorageProvider = "local" | "azure" | "vercel-blob" | "supabase";

export function getStorageProvider(): StorageProvider {
  const raw = (process.env.STORAGE_PROVIDER || "local").trim().toLowerCase();
  if (raw === "azure" || raw === "azure-blob") return "azure";
  if (raw === "vercel" || raw === "vercel-blob") return "vercel-blob";
  if (raw === "supabase" || raw === "supabase-storage") return "supabase";
  return "local";
}

function getSupabaseStorageConfig() {
  const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || "viacodos-storage").trim();
  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when STORAGE_PROVIDER=supabase."
    );
  }
  return { url, key, bucket };
}

function sanitizeRelativeKey(relKey: string): string {
  const normalized = relKey.replace(/\\/g, "/").replace(/^\/+/, "");
  const parts = normalized.split("/").filter((seg) => seg && seg !== "." && seg !== "..");
  if (parts.length === 0) {
    throw new Error("Invalid storage object key.");
  }
  return parts.join("/");
}

function resolveLocalBucketDir(bucket: StorageBucket): string {
  if (bucket === "signed-pdfs" || bucket === "invoices" || bucket === "payslips") {
    const baseDir = process.env.UPLOAD_STORAGE_DIR
      ? path.resolve(process.env.UPLOAD_STORAGE_DIR)
      : path.resolve(process.cwd(), "storage");
    return path.join(baseDir, bucket);
  }
  return resolveUploadStorageDir(bucket);
}

interface AzureStorageConfig {
  accountName: string;
  accountKey?: string;
  sasToken?: string;
  container: string;
  endpointHost: string;
}

function parseAzureStorageConfig(): AzureStorageConfig {
  const container = (process.env.AZURE_STORAGE_CONTAINER || "viacodos-storage").trim();
  const conn = (process.env.AZURE_STORAGE_CONNECTION_STRING || "").trim();
  if (conn) {
    const kv = new Map<string, string>();
    for (const part of conn.split(";")) {
      const idx = part.indexOf("=");
      if (idx > 0) {
        kv.set(part.slice(0, idx), part.slice(idx + 1));
      }
    }
    const accountName = kv.get("AccountName") || "";
    const accountKey = kv.get("AccountKey") || "";
    const suffix = kv.get("EndpointSuffix") || "core.windows.net";
    if (!accountName || !accountKey) {
      throw new Error("Invalid AZURE_STORAGE_CONNECTION_STRING (missing AccountName/AccountKey).");
    }
    return {
      accountName,
      accountKey,
      container,
      endpointHost: `${accountName}.blob.${suffix}`,
    };
  }

  const accountName = (process.env.AZURE_STORAGE_ACCOUNT || "").trim();
  const accountKey = (process.env.AZURE_STORAGE_KEY || "").trim() || undefined;
  const sasToken = (process.env.AZURE_STORAGE_SAS_TOKEN || "").trim().replace(/^\?/, "") || undefined;
  if (!accountName || (!accountKey && !sasToken)) {
    throw new Error(
      "Azure Blob Storage requires AZURE_STORAGE_CONNECTION_STRING or AZURE_STORAGE_ACCOUNT + AZURE_STORAGE_KEY/AZURE_STORAGE_SAS_TOKEN."
    );
  }
  return {
    accountName,
    accountKey,
    sasToken,
    container,
    endpointHost: `${accountName}.blob.core.windows.net`,
  };
}

function buildAzureSharedKeyHeaders(
  cfg: AzureStorageConfig,
  method: "PUT" | "GET",
  blobPath: string,
  contentLength?: number,
  contentType?: string
): Record<string, string> {
  const xMsDate = new Date().toUTCString();
  const xMsVersion = "2023-11-03";
  const headers: Record<string, string> = {
    "x-ms-date": xMsDate,
    "x-ms-version": xMsVersion,
  };
  if (method === "PUT") {
    headers["x-ms-blob-type"] = "BlockBlob";
    if (contentType) headers["Content-Type"] = contentType;
    if (typeof contentLength === "number") headers["Content-Length"] = String(contentLength);
  }

  if (cfg.accountKey) {
    const canonicalHeaders = Object.keys(headers)
      .filter((k) => k.toLowerCase().startsWith("x-ms-"))
      .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
      .map((k) => `${k.toLowerCase()}:${headers[k].trim()}`)
      .join("\n");

    const lenStr = method === "PUT" && typeof contentLength === "number" ? String(contentLength) : "";
    const typeStr = method === "PUT" && contentType ? contentType : "";
    const canonicalResource = `/${cfg.accountName}/${cfg.container}/${blobPath}`;
    const stringToSign = [
      method,
      "",
      "",
      lenStr,
      "",
      typeStr,
      "",
      "",
      "",
      "",
      "",
      "",
      canonicalHeaders,
      canonicalResource,
    ].join("\n");

    const sig = crypto
      .createHmac("sha256", Buffer.from(cfg.accountKey, "base64"))
      .update(stringToSign, "utf8")
      .digest("base64");
    headers["Authorization"] = `SharedKey ${cfg.accountName}:${sig}`;
  }

  return headers;
}

function getAzureBlobUrl(cfg: AzureStorageConfig, blobPath: string): string {
  const base = `https://${cfg.endpointHost}/${cfg.container}/${blobPath}`;
  return cfg.sasToken ? `${base}?${cfg.sasToken}` : base;
}

/**
 * Stores a binary file cleanly into local persistent storage (/app/storage or UPLOAD_STORAGE_DIR),
 * Azure Blob Storage, or Vercel Blob depending on STORAGE_PROVIDER.
 */
export async function storeFileBytes(
  bucket: StorageBucket,
  relKey: string,
  buffer: Buffer,
  contentType: string
): Promise<{ localPath: string; key: string; remoteUrl?: string }> {
  const safeKey = sanitizeRelativeKey(relKey);
  const provider = getStorageProvider();

  if (provider === "azure") {
    const cfg = parseAzureStorageConfig();
    const blobPath = `${bucket}/${safeKey}`;
    const url = getAzureBlobUrl(cfg, blobPath);
    const headers = buildAzureSharedKeyHeaders(cfg, "PUT", blobPath, buffer.length, contentType);
    const res = await fetch(url, {
      method: "PUT",
      headers,
      body: new Uint8Array(buffer),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => res.statusText);
      throw new Error(`Azure Blob upload failed (${res.status}): ${msg.slice(0, 200)}`);
    }
    return { localPath: path.join(resolveLocalBucketDir(bucket), safeKey), key: blobPath, remoteUrl: url.split("?")[0] };
  }

  if (provider === "vercel-blob") {
    const token = (process.env.BLOB_READ_WRITE_TOKEN || "").trim();
    if (!token) {
      throw new Error("BLOB_READ_WRITE_TOKEN is required when STORAGE_PROVIDER=vercel-blob.");
    }
    const blobPath = `${bucket}/${safeKey}`;
    const res = await fetch(`https://blob.vercel-storage.com/${blobPath}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "x-api-version": "7",
        "x-content-type": contentType,
        "x-add-random-suffix": "0",
      },
      body: new Uint8Array(buffer),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => res.statusText);
      throw new Error(`Vercel Blob upload failed (${res.status}): ${msg.slice(0, 200)}`);
    }
    const payload = (await res.json().catch(() => ({}))) as { url?: string };
    return { localPath: path.join(resolveLocalBucketDir(bucket), safeKey), key: blobPath, remoteUrl: payload.url };
  }

  if (provider === "supabase") {
    const cfg = getSupabaseStorageConfig();
    const objectPath = `${bucket}/${safeKey}`;
    const res = await fetch(`${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${objectPath}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.key}`,
        apikey: cfg.key,
        "Content-Type": contentType || "application/octet-stream",
        "x-upsert": "true",
      },
      body: new Uint8Array(buffer),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => res.statusText);
      throw new Error(`Supabase Storage upload failed (${res.status}): ${msg.slice(0, 200)}`);
    }
    return {
      localPath: path.join(resolveLocalBucketDir(bucket), safeKey),
      key: objectPath,
      remoteUrl: `${cfg.url}/storage/v1/object/authenticated/${encodeURIComponent(cfg.bucket)}/${objectPath}`,
    };
  }

  // Default: "local" (Azure Files / local dev ./storage, with /tmp + DB persistence fallback on read-only serverless hosts like Vercel)
  const bucketDir = path.resolve(resolveLocalBucketDir(bucket));
  const absPath = path.resolve(bucketDir, safeKey);
  if (!absPath.startsWith(bucketDir + path.sep)) {
    throw new Error("Invalid storage target path.");
  }

  let writtenLocalPath = absPath;
  let localDiskFailed = false;
  try {
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, buffer, { mode: 0o640 });
  } catch {
    localDiskFailed = true;
    const tmpDir = path.resolve(path.join(os.tmpdir(), "viacodos-storage", bucket));
    const tmpPath = path.resolve(tmpDir, safeKey);
    if (!tmpPath.startsWith(tmpDir + path.sep)) {
      throw new Error("Invalid temporary storage path.");
    }
    try {
      await fs.mkdir(path.dirname(tmpPath), { recursive: true });
      await fs.writeFile(tmpPath, buffer, { mode: 0o640 });
      writtenLocalPath = tmpPath;
    } catch {
      writtenLocalPath = absPath;
    }
  }

  if (localDiskFailed || process.env.VERCEL === "1") {
    await saveFileToDb(bucket, safeKey, buffer, contentType);
  }

  return { localPath: writtenLocalPath, key: `${bucket}/${safeKey}` };
}

/**
 * Reads file bytes from configured STORAGE_PROVIDER (falling back to local/tmp/DB storage if needed).
 */
export async function readFileBytes(bucket: StorageBucket, relKey: string): Promise<Buffer> {
  const safeKey = sanitizeRelativeKey(relKey);
  const provider = getStorageProvider();

  if (provider === "azure") {
    const cfg = parseAzureStorageConfig();
    const blobPath = `${bucket}/${safeKey}`;
    const url = getAzureBlobUrl(cfg, blobPath);
    const headers = buildAzureSharedKeyHeaders(cfg, "GET", blobPath);
    const res = await fetch(url, { method: "GET", headers });
    if (res.ok) {
      return Buffer.from(await res.arrayBuffer());
    }
  }

  if (provider === "vercel-blob") {
    const base = (process.env.VERCEL_BLOB_BASE_URL || "").trim().replace(/\/+$/, "");
    if (base) {
      const res = await fetch(`${base}/${bucket}/${safeKey}`);
      if (res.ok) {
        return Buffer.from(await res.arrayBuffer());
      }
    }
  }

  if (provider === "supabase") {
    const cfg = getSupabaseStorageConfig();
    const objectPath = `${bucket}/${safeKey}`;
    const res = await fetch(`${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${objectPath}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cfg.key}`,
        apikey: cfg.key,
      },
    });
    if (res.ok) {
      return Buffer.from(await res.arrayBuffer());
    }
  }

  const bucketDir = path.resolve(resolveLocalBucketDir(bucket));
  const absPath = path.resolve(bucketDir, safeKey);
  if (!absPath.startsWith(bucketDir + path.sep)) {
    throw new Error("Invalid storage target path.");
  }
  try {
    return await fs.readFile(absPath);
  } catch {
    const tmpDir = path.resolve(path.join(os.tmpdir(), "viacodos-storage", bucket));
    const tmpPath = path.resolve(tmpDir, safeKey);
    if (tmpPath.startsWith(tmpDir + path.sep)) {
      try {
        return await fs.readFile(tmpPath);
      } catch {
        // Fall through to DB backup lookup
      }
    }
    const dbBuf = await readFileFromDb(bucket, safeKey);
    if (dbBuf) return dbBuf;
    throw new Error(`Stored file not found: ${bucket}/${safeKey}`);
  }
}


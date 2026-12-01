import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { normalizeImagePosition, sanitizeTeamImageUrl } from "@/lib/sanitize";
import { isPostgresDatabaseUrl } from "@/lib/sql-compat";

export interface TeamMemberRecord {
  id: string;
  name: string;
  role: string;
  imageUrl: string | null;
  imagePosition: string;
  bio: string;
  sortOrder: number;
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

const TEAM_SCHEMA_VERSION = 1;
const globalForTeam = globalThis as unknown as {
  __vcTeamSchemaPromise?: Promise<void>;
  __vcTeamSchemaVer?: number;
};

async function initTeamMemberSchema(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "TeamMember" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "role" TEXT NOT NULL,
      "imageUrl" TEXT,
      "imagePosition" TEXT NOT NULL DEFAULT '50% 0%',
      "bio" TEXT NOT NULL,
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "isVisible" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL
    )
  `);
  const cols = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
    `PRAGMA table_info("TeamMember")`
  );
  if (!cols.some((c) => c.name === "imagePosition")) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "TeamMember" ADD COLUMN "imagePosition" TEXT NOT NULL DEFAULT '50% 0%'`
    );
  }
}

export async function ensureTeamMemberSchema(): Promise<void> {
  if (
    !globalForTeam.__vcTeamSchemaPromise ||
    globalForTeam.__vcTeamSchemaVer !== TEAM_SCHEMA_VERSION
  ) {
    globalForTeam.__vcTeamSchemaVer = TEAM_SCHEMA_VERSION;
    globalForTeam.__vcTeamSchemaPromise = initTeamMemberSchema().catch((err) => {
      globalForTeam.__vcTeamSchemaPromise = undefined;
      globalForTeam.__vcTeamSchemaVer = undefined;
      throw err;
    });
  }
  await globalForTeam.__vcTeamSchemaPromise;
}

function mapTeamRow(row: Record<string, unknown>): TeamMemberRecord {
  return {
    id: String(row.id),
    name: String(row.name || ""),
    role: String(row.role || ""),
    imageUrl: row.imageUrl ? String(row.imageUrl) : null,
    imagePosition: normalizeImagePosition(row.imagePosition ? String(row.imagePosition) : null),
    bio: String(row.bio || ""),
    sortOrder: Number(row.sortOrder ?? 0),
    isVisible: Boolean(row.isVisible),
    createdAt: String(row.createdAt || ""),
    updatedAt: String(row.updatedAt || ""),
  };
}

/** Lists team members ordered by display position (`sortOrder`, then `createdAt`). */
export async function listTeamMembers(options?: { onlyVisible?: boolean }): Promise<TeamMemberRecord[]> {
  await ensureTeamMemberSchema();
  const visibleExpr = isPostgresDatabaseUrl() ? `"isVisible" = true` : `"isVisible" = 1`;
  const sql = options?.onlyVisible
    ? `SELECT "id", "name", "role", "imageUrl", "imagePosition", "bio", "sortOrder", "isVisible", "createdAt", "updatedAt" FROM "TeamMember" WHERE ${visibleExpr} ORDER BY "sortOrder" ASC, "createdAt" ASC`
    : `SELECT "id", "name", "role", "imageUrl", "imagePosition", "bio", "sortOrder", "isVisible", "createdAt", "updatedAt" FROM "TeamMember" ORDER BY "sortOrder" ASC, "createdAt" ASC`;
  const rows = (await prisma.$queryRawUnsafe(sql)) as Array<Record<string, unknown>>;
  return rows.map(mapTeamRow);
}

/** Creates or updates a team member record without relying on cached Prisma client DMMF reloads. */
export async function saveTeamMember(input: {
  id?: string | null;
  name: string;
  role: string;
  imageUrl?: string | null;
  imagePosition?: string | null;
  bio: string;
  sortOrder?: number;
  isVisible?: boolean;
}): Promise<TeamMemberRecord> {
  await ensureTeamMemberSchema();
  const nowIso = new Date().toISOString();
  const name = String(input.name).trim();
  const role = String(input.role).trim();
  const bio = String(input.bio).trim();
  const imageUrl = sanitizeTeamImageUrl(input.imageUrl);
  const imagePosition = normalizeImagePosition(input.imagePosition);
  const sortOrder = Number.isFinite(Number(input.sortOrder)) ? Number(input.sortOrder) : 0;
  const visibleBool = Boolean(input.isVisible ?? true);
  const isVisibleDbValue: boolean | number = isPostgresDatabaseUrl()
    ? visibleBool
    : visibleBool
      ? 1
      : 0;

  if (input.id) {
    const id = String(input.id);
    await prisma.$executeRawUnsafe(
      `UPDATE "TeamMember" SET "name" = ?, "role" = ?, "imageUrl" = ?, "imagePosition" = ?, "bio" = ?, "sortOrder" = ?, "isVisible" = ?, "updatedAt" = ? WHERE "id" = ?`,
      name,
      role,
      imageUrl,
      imagePosition,
      bio,
      sortOrder,
      isVisibleDbValue,
      nowIso,
      id
    );
    const updated = (await prisma.$queryRawUnsafe(
      `SELECT "id", "name", "role", "imageUrl", "imagePosition", "bio", "sortOrder", "isVisible", "createdAt", "updatedAt" FROM "TeamMember" WHERE "id" = ? LIMIT 1`,
      id
    )) as Array<Record<string, unknown>>;
    if (!updated[0]) throw new Error("Team member not found.");
    return mapTeamRow(updated[0]);
  }

  const newId = `tm_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  await prisma.$executeRawUnsafe(
    `INSERT INTO "TeamMember" ("id", "name", "role", "imageUrl", "imagePosition", "bio", "sortOrder", "isVisible", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newId,
    name,
    role,
    imageUrl,
    imagePosition,
    bio,
    sortOrder,
    isVisibleDbValue,
    nowIso,
    nowIso
  );
  const created = (await prisma.$queryRawUnsafe(
    `SELECT "id", "name", "role", "imageUrl", "imagePosition", "bio", "sortOrder", "isVisible", "createdAt", "updatedAt" FROM "TeamMember" WHERE "id" = ? LIMIT 1`,
    newId
  )) as Array<Record<string, unknown>>;
  return mapTeamRow(created[0]);
}

/** Updates `sortOrder` across an ordered list of team member IDs. */
export async function reorderTeamMembers(orderedIds: string[]): Promise<void> {
  await ensureTeamMemberSchema();
  const nowIso = new Date().toISOString();
  for (let i = 0; i < orderedIds.length; i += 1) {
    await prisma.$executeRawUnsafe(
      `UPDATE "TeamMember" SET "sortOrder" = ?, "updatedAt" = ? WHERE "id" = ?`,
      i,
      nowIso,
      String(orderedIds[i])
    );
  }
}

/** Deletes a team member by ID. */
export async function deleteTeamMemberById(id: string): Promise<void> {
  await ensureTeamMemberSchema();
  await prisma.$executeRawUnsafe(`DELETE FROM "TeamMember" WHERE "id" = ?`, String(id));
}


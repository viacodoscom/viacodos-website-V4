import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

export interface ProjectTaskUnitRow {
  id: string;
  clientId: string;
  projectName: string;
  title: string;
  description: string | null;
  unitPriceUsd: number;
  taskUnitsCount: number;
  totalAmountUsd: number;
  status: string; // SCOPED | IN_PROGRESS | DELIVERED | PAID
  paymentStatus: string; // UNPAID | PAID
  paymentRef: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const globalForUnits = globalThis as unknown as {
  __vcProjectUnitSchemaReady?: Promise<void>;
};

async function initProjectTaskUnitTable(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ProjectTaskUnit" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "clientId" TEXT NOT NULL,
      "projectName" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "description" TEXT,
      "unitPriceUsd" INTEGER NOT NULL DEFAULT 250,
      "taskUnitsCount" INTEGER NOT NULL DEFAULT 1,
      "totalAmountUsd" INTEGER NOT NULL DEFAULT 250,
      "status" TEXT NOT NULL DEFAULT 'SCOPED',
      "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
      "paymentRef" TEXT,
      "paidAt" TEXT,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    )
  `);
}

export async function ensureProjectTaskUnitSchema(): Promise<void> {
  if (!globalForUnits.__vcProjectUnitSchemaReady) {
    globalForUnits.__vcProjectUnitSchemaReady = initProjectTaskUnitTable().catch((err) => {
      globalForUnits.__vcProjectUnitSchemaReady = undefined;
      throw err;
    });
  }
  await globalForUnits.__vcProjectUnitSchemaReady;
}

export async function listClientProjectTaskUnits(
  clientId: string,
  clientEmail?: string
): Promise<ProjectTaskUnitRow[]> {
  await ensureProjectTaskUnitSchema();
  let rows = await prisma.$queryRaw<ProjectTaskUnitRow[]>`
    SELECT * FROM "ProjectTaskUnit"
    WHERE "clientId" = ${clientId}
    ORDER BY "createdAt" DESC
  `;

  // Seed clear sample project units once for the demo verified client so project-only billing is immediately demonstrable
  if (rows.length === 0 && clientEmail === "client@enterprise-demo.com") {
    const now = new Date().toISOString();
    await prisma.$executeRaw`
      INSERT INTO "ProjectTaskUnit" ("id", "clientId", "projectName", "title", "description", "unitPriceUsd", "taskUnitsCount", "totalAmountUsd", "status", "paymentStatus", "paymentRef", "paidAt", "createdAt", "updatedAt")
      VALUES (
        ${crypto.randomUUID()},
        ${clientId},
        ${"Logistics EDI Webhook Modernization"},
        ${"Task Unit 1 — AS2/REST Payload Mapper & Schema Validator"},
        ${"Standalone project deliverable without monthly staff augmentation. Delivered & verified for unit sign-off."},
        ${450},
        ${1},
        ${450},
        ${"DELIVERED"},
        ${"UNPAID"},
        ${null},
        ${null},
        ${now},
        ${now}
      )
    `;
    rows = await prisma.$queryRaw<ProjectTaskUnitRow[]>`
      SELECT * FROM "ProjectTaskUnit"
      WHERE "clientId" = ${clientId}
      ORDER BY "createdAt" DESC
    `;
  }

  return rows;
}

export async function createProjectTaskUnit(input: {
  clientId: string;
  projectName: string;
  title: string;
  description?: string | null;
  unitPriceUsd: number;
  taskUnitsCount: number;
}): Promise<ProjectTaskUnitRow> {
  await ensureProjectTaskUnitSchema();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const unitPrice = Math.max(50, Math.min(25000, Math.round(input.unitPriceUsd)));
  const units = Math.max(1, Math.min(100, Math.round(input.taskUnitsCount)));
  const total = unitPrice * units;

  await prisma.$executeRaw`
    INSERT INTO "ProjectTaskUnit" ("id", "clientId", "projectName", "title", "description", "unitPriceUsd", "taskUnitsCount", "totalAmountUsd", "status", "paymentStatus", "paymentRef", "paidAt", "createdAt", "updatedAt")
    VALUES (
      ${id},
      ${input.clientId},
      ${input.projectName},
      ${input.title},
      ${input.description ?? null},
      ${unitPrice},
      ${units},
      ${total},
      ${"SCOPED"},
      ${"UNPAID"},
      ${null},
      ${null},
      ${now},
      ${now}
    )
  `;

  const created = await prisma.$queryRaw<ProjectTaskUnitRow[]>`
    SELECT * FROM "ProjectTaskUnit" WHERE "id" = ${id} LIMIT 1
  `;
  return created[0];
}

export async function payProjectTaskUnit(
  unitId: string,
  clientId: string,
  externalPaymentRef?: string
): Promise<ProjectTaskUnitRow | null> {
  await ensureProjectTaskUnitSchema();
  const existing = await prisma.$queryRaw<ProjectTaskUnitRow[]>`
    SELECT * FROM "ProjectTaskUnit" WHERE "id" = ${unitId} AND "clientId" = ${clientId} LIMIT 1
  `;
  if (existing.length === 0) return null;
  const row = existing[0];
  if (row.paymentStatus === "PAID") return row;

  const now = new Date().toISOString();
  const paymentRef =
    externalPaymentRef || `VC-UNIT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  await prisma.$executeRaw`
    UPDATE "ProjectTaskUnit"
    SET "status" = ${"PAID"},
        "paymentStatus" = ${"PAID"},
        "paymentRef" = ${paymentRef},
        "paidAt" = ${now},
        "updatedAt" = ${now}
    WHERE "id" = ${unitId} AND "clientId" = ${clientId}
  `;

  const updated = await prisma.$queryRaw<ProjectTaskUnitRow[]>`
    SELECT * FROM "ProjectTaskUnit" WHERE "id" = ${unitId} LIMIT 1
  `;
  return updated[0] ?? null;
}

export async function getClientProjectTaskUnitById(
  unitId: string,
  clientId: string
): Promise<ProjectTaskUnitRow | null> {
  await ensureProjectTaskUnitSchema();
  const rows = await prisma.$queryRaw<ProjectTaskUnitRow[]>`
    SELECT * FROM "ProjectTaskUnit" WHERE "id" = ${unitId} AND "clientId" = ${clientId} LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function listAllProjectTaskUnitsForAdmin(): Promise<ProjectTaskUnitRow[]> {
  await ensureProjectTaskUnitSchema();
  return prisma.$queryRaw<ProjectTaskUnitRow[]>`
    SELECT * FROM "ProjectTaskUnit" ORDER BY "createdAt" DESC LIMIT 100
  `;
}

export async function updateProjectTaskUnitByAdmin(input: {
  unitId: string;
  unitPriceUsd?: number;
  taskUnitsCount?: number;
  status?: string;
}): Promise<ProjectTaskUnitRow | null> {
  await ensureProjectTaskUnitSchema();
  const existing = await prisma.$queryRaw<ProjectTaskUnitRow[]>`
    SELECT * FROM "ProjectTaskUnit" WHERE "id" = ${input.unitId} LIMIT 1
  `;
  if (existing.length === 0) return null;
  const row = existing[0];

  const unitPrice =
    typeof input.unitPriceUsd === "number" && Number.isFinite(input.unitPriceUsd)
      ? Math.max(10, Math.min(100000, Math.round(input.unitPriceUsd)))
      : row.unitPriceUsd;
  const units =
    typeof input.taskUnitsCount === "number" && Number.isFinite(input.taskUnitsCount)
      ? Math.max(1, Math.min(200, Math.round(input.taskUnitsCount)))
      : row.taskUnitsCount;
  const totalAmount = unitPrice * units;
  const status = input.status || row.status;
  const now = new Date().toISOString();

  await prisma.$executeRaw`
    UPDATE "ProjectTaskUnit"
    SET "unitPriceUsd" = ${unitPrice},
        "taskUnitsCount" = ${units},
        "totalAmountUsd" = ${totalAmount},
        "status" = ${status},
        "updatedAt" = ${now}
    WHERE "id" = ${input.unitId}
  `;

  const updated = await prisma.$queryRaw<ProjectTaskUnitRow[]>`
    SELECT * FROM "ProjectTaskUnit" WHERE "id" = ${input.unitId} LIMIT 1
  `;
  return updated[0] ?? null;
}


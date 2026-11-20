import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { dispatchEmail } from "@/lib/email";
import { payProjectTaskUnit } from "@/lib/project-task-store";
import { generateMonthlyPayslipPdf } from "@/lib/payslip-pdf";

export type PaymentProvider = "PAYHERE" | "DODO" | "PAYPAL";
export type PaymentPurpose = "PROJECT_TASK_UNIT" | "STAFF_ONBOARDING" | "STAFF_MONTH_END";

export interface PaymentTransactionRow {
  id: string;
  orderRef: string;
  clientId: string;
  purpose: string;
  targetId: string;
  itemLabel: string;
  provider: string;
  amountUsd: number;
  currency: string;
  status: string; // PENDING | PAID | FAILED
  externalRef: string | null;
  payslipPath: string | null;
  createdAt: string;
  paidAt: string | null;
  updatedAt: string;
}

export interface MonthlyBillingPlanRow {
  id: string;
  pipelineRequestId: string;
  clientId: string;
  talentId: string;
  profileCode: string;
  roleTitle: string;
  fullMonthlyRateUsd: number;
  initialDepositUsd: number;
  firstMonthBalanceUsd: number;
  currentCycleNumber: number; // 0 = onboarding due; 1 = 1st month remaining balance; 2+ = full monthly payment
  nextDueDate: string; // YYYY-MM-DD
  recurringDayOfMonth: number;
  reminderSentAt: string | null;
  reminderMessage: string | null;
  lastPaidAt: string | null;
  status: string; // ACTIVE | PAUSED
  createdAt: string;
  updatedAt: string;
}

const globalForPay = globalThis as unknown as {
  __vcPaymentSchemaReady?: Promise<void>;
};

function computeEndOfMonthIso(baseDate = new Date()): string {
  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth();
  const endOfThisMonth = new Date(Date.UTC(year, month + 1, 0));
  if (baseDate.getUTCDate() >= endOfThisMonth.getUTCDate() - 2) {
    return new Date(Date.UTC(year, month + 2, 0)).toISOString().slice(0, 10);
  }
  return endOfThisMonth.toISOString().slice(0, 10);
}

export function advanceDateByOneMonth(isoDate: string, recurringDay: number): string {
  const [yStr, mStr] = (isoDate || new Date().toISOString().slice(0, 10)).split("-");
  const year = Number(yStr) || new Date().getUTCFullYear();
  const monthIdx = (Number(mStr) || 1) - 1;
  const targetYear = monthIdx === 11 ? year + 1 : year;
  const targetMonth = (monthIdx + 1) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.max(1, Math.min(lastDay, recurringDay || lastDay));
  return new Date(Date.UTC(targetYear, targetMonth, day)).toISOString().slice(0, 10);
}

export function getCycleDueDetails(plan: MonthlyBillingPlanRow): {
  amountUsd: number;
  cycleLabel: string;
  purpose: PaymentPurpose;
} {
  if (plan.currentCycleNumber <= 0) {
    return {
      amountUsd: plan.initialDepositUsd,
      cycleLabel: "Initial Onboarding Payment",
      purpose: "STAFF_ONBOARDING",
    };
  }
  if (plan.currentCycleNumber === 1) {
    const bal = plan.firstMonthBalanceUsd > 0 ? plan.firstMonthBalanceUsd : plan.fullMonthlyRateUsd;
    return {
      amountUsd: bal,
      cycleLabel:
        plan.firstMonthBalanceUsd > 0
          ? "1st Month Remaining Balance"
          : "Month 1 Full Monthly Payment",
      purpose: "STAFF_MONTH_END",
    };
  }
  return {
    amountUsd: plan.fullMonthlyRateUsd,
    cycleLabel: `Month ${plan.currentCycleNumber} Full Monthly Payment`,
    purpose: "STAFF_MONTH_END",
  };
}

async function initPaymentTables(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PaymentTransaction" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "orderRef" TEXT NOT NULL UNIQUE,
      "clientId" TEXT NOT NULL,
      "purpose" TEXT NOT NULL,
      "targetId" TEXT NOT NULL,
      "itemLabel" TEXT NOT NULL,
      "provider" TEXT NOT NULL,
      "amountUsd" INTEGER NOT NULL,
      "currency" TEXT NOT NULL DEFAULT 'USD',
      "status" TEXT NOT NULL DEFAULT 'PENDING',
      "externalRef" TEXT,
      "payslipPath" TEXT,
      "createdAt" TEXT NOT NULL,
      "paidAt" TEXT,
      "updatedAt" TEXT NOT NULL
    )
  `);

  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE "PaymentTransaction" ADD COLUMN "payslipPath" TEXT`);
  } catch {
    // Column already exists
  }

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "MonthlyBillingPlan" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "pipelineRequestId" TEXT NOT NULL UNIQUE,
      "clientId" TEXT NOT NULL,
      "talentId" TEXT NOT NULL,
      "profileCode" TEXT NOT NULL,
      "roleTitle" TEXT NOT NULL,
      "fullMonthlyRateUsd" INTEGER NOT NULL,
      "initialDepositUsd" INTEGER NOT NULL,
      "firstMonthBalanceUsd" INTEGER NOT NULL,
      "currentCycleNumber" INTEGER NOT NULL DEFAULT 0,
      "nextDueDate" TEXT NOT NULL,
      "recurringDayOfMonth" INTEGER NOT NULL DEFAULT 28,
      "reminderSentAt" TEXT,
      "reminderMessage" TEXT,
      "lastPaidAt" TEXT,
      "status" TEXT NOT NULL DEFAULT 'ACTIVE',
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    )
  `);
}

export async function ensurePaymentSchema(): Promise<void> {
  if (!globalForPay.__vcPaymentSchemaReady) {
    globalForPay.__vcPaymentSchemaReady = initPaymentTables().catch((err) => {
      globalForPay.__vcPaymentSchemaReady = undefined;
      throw err;
    });
  }
  await globalForPay.__vcPaymentSchemaReady;
}

export async function ensureMonthlyBillingPlanForPipeline(pipe: {
  id: string;
  clientId: string;
  talentId: string;
  stage: string;
  talent: { profileCode: string; roleTitle: string; monthlyRateUsd: number };
}): Promise<MonthlyBillingPlanRow> {
  await ensurePaymentSchema();
  const existing = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "pipelineRequestId" = ${pipe.id} LIMIT 1
  `;
  if (existing.length > 0) return existing[0];

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const fullRate = Math.max(100, pipe.talent.monthlyRateUsd);
  const initialDeposit = Math.round(fullRate * 0.5);
  const firstBalance = Math.max(0, fullRate - initialDeposit);
  const nextDue = computeEndOfMonthIso();
  const recurringDay = Number(nextDue.slice(8, 10)) || 28;
  const initialCycle = pipe.stage === "HIRED" ? 1 : 0;

  await prisma.$executeRaw`
    INSERT INTO "MonthlyBillingPlan" ("id", "pipelineRequestId", "clientId", "talentId", "profileCode", "roleTitle", "fullMonthlyRateUsd", "initialDepositUsd", "firstMonthBalanceUsd", "currentCycleNumber", "nextDueDate", "recurringDayOfMonth", "reminderSentAt", "reminderMessage", "lastPaidAt", "status", "createdAt", "updatedAt")
    VALUES (
      ${id},
      ${pipe.id},
      ${pipe.clientId},
      ${pipe.talentId},
      ${pipe.talent.profileCode},
      ${pipe.talent.roleTitle},
      ${fullRate},
      ${initialDeposit},
      ${firstBalance},
      ${initialCycle},
      ${nextDue},
      ${recurringDay},
      ${null},
      ${null},
      ${pipe.stage === "HIRED" ? now : null},
      ${"ACTIVE"},
      ${now},
      ${now}
    )
  `;

  const created = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "id" = ${id} LIMIT 1
  `;
  return created[0];
}

export async function syncClientBillingPlans(clientId: string): Promise<MonthlyBillingPlanRow[]> {
  await ensurePaymentSchema();
  const activePipes = await prisma.profileRequest.findMany({
    where: {
      clientId,
      stage: { in: ["CONTRACT", "PAYMENT", "HIRED"] },
    },
    include: {
      talent: { select: { profileCode: true, roleTitle: true, monthlyRateUsd: true } },
    },
  });

  await Promise.all(activePipes.map((p) => ensureMonthlyBillingPlanForPipeline(p)));

  return prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan"
    WHERE "clientId" = ${clientId}
    ORDER BY "nextDueDate" ASC, "createdAt" DESC
  `;
}

export async function listAllBillingPlansForAdmin(): Promise<MonthlyBillingPlanRow[]> {
  await ensurePaymentSchema();
  const activePipes = await prisma.profileRequest.findMany({
    where: {
      stage: { in: ["CONTRACT", "PAYMENT", "HIRED"] },
    },
    include: {
      talent: { select: { profileCode: true, roleTitle: true, monthlyRateUsd: true } },
    },
  });

  await Promise.all(activePipes.map((p) => ensureMonthlyBillingPlanForPipeline(p)));

  return prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan"
    ORDER BY "nextDueDate" ASC, "createdAt" DESC
  `;
}

export async function getMonthlyBillingPlanByPipelineId(
  pipelineRequestId: string
): Promise<MonthlyBillingPlanRow | null> {
  await ensurePaymentSchema();
  const rows = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "pipelineRequestId" = ${pipelineRequestId} LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function updateBillingPlanByAdmin(input: {
  planId: string;
  fullMonthlyRateUsd?: number;
  initialDepositUsd?: number;
  firstMonthBalanceUsd?: number;
  nextDueDate?: string;
  recurringDayOfMonth?: number;
  currentCycleNumber?: number;
  status?: string;
}): Promise<MonthlyBillingPlanRow | null> {
  await ensurePaymentSchema();
  const rows = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "id" = ${input.planId} LIMIT 1
  `;
  if (rows.length === 0) return null;
  const plan = rows[0];

  const fullMonthlyRateUsd =
    typeof input.fullMonthlyRateUsd === "number" && Number.isFinite(input.fullMonthlyRateUsd)
      ? Math.max(50, Math.round(input.fullMonthlyRateUsd))
      : plan.fullMonthlyRateUsd;
  const initialDepositUsd =
    typeof input.initialDepositUsd === "number" && Number.isFinite(input.initialDepositUsd)
      ? Math.max(0, Math.round(input.initialDepositUsd))
      : plan.initialDepositUsd;
  const firstMonthBalanceUsd =
    typeof input.firstMonthBalanceUsd === "number" && Number.isFinite(input.firstMonthBalanceUsd)
      ? Math.max(0, Math.round(input.firstMonthBalanceUsd))
      : plan.firstMonthBalanceUsd;
  const nextDueDate =
    input.nextDueDate && /^\d{4}-\d{2}-\d{2}$/.test(input.nextDueDate)
      ? input.nextDueDate
      : plan.nextDueDate;
  const recurringDayOfMonth =
    typeof input.recurringDayOfMonth === "number" && Number.isFinite(input.recurringDayOfMonth)
      ? Math.max(1, Math.min(31, Math.round(input.recurringDayOfMonth)))
      : Number(nextDueDate.slice(8, 10)) || plan.recurringDayOfMonth;
  const currentCycleNumber =
    typeof input.currentCycleNumber === "number" && Number.isFinite(input.currentCycleNumber)
      ? Math.max(0, Math.round(input.currentCycleNumber))
      : plan.currentCycleNumber;
  const status = input.status || plan.status;
  const now = new Date().toISOString();

  await prisma.$executeRaw`
    UPDATE "MonthlyBillingPlan"
    SET "fullMonthlyRateUsd" = ${fullMonthlyRateUsd},
        "initialDepositUsd" = ${initialDepositUsd},
        "firstMonthBalanceUsd" = ${firstMonthBalanceUsd},
        "nextDueDate" = ${nextDueDate},
        "recurringDayOfMonth" = ${recurringDayOfMonth},
        "currentCycleNumber" = ${currentCycleNumber},
        "status" = ${status},
        "updatedAt" = ${now}
    WHERE "id" = ${input.planId}
  `;

  const updated = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "id" = ${input.planId} LIMIT 1
  `;
  return updated[0] ?? null;
}

export async function markBillingReminderSent(
  planId: string,
  message: string
): Promise<MonthlyBillingPlanRow | null> {
  await ensurePaymentSchema();
  const now = new Date().toISOString();
  await prisma.$executeRaw`
    UPDATE "MonthlyBillingPlan"
    SET "reminderSentAt" = ${now},
        "reminderMessage" = ${message},
        "updatedAt" = ${now}
    WHERE "id" = ${planId}
  `;
  const rows = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "id" = ${planId} LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function createPaymentTransaction(input: {
  clientId: string;
  purpose: PaymentPurpose;
  targetId: string;
  itemLabel: string;
  provider: PaymentProvider;
  amountUsd: number;
  currency?: string;
}): Promise<PaymentTransactionRow> {
  await ensurePaymentSchema();
  const id = crypto.randomUUID();
  const orderRef = `VC-PAY-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const now = new Date().toISOString();

  await prisma.$executeRaw`
    INSERT INTO "PaymentTransaction" ("id", "orderRef", "clientId", "purpose", "targetId", "itemLabel", "provider", "amountUsd", "currency", "status", "externalRef", "payslipPath", "createdAt", "paidAt", "updatedAt")
    VALUES (
      ${id},
      ${orderRef},
      ${input.clientId},
      ${input.purpose},
      ${input.targetId},
      ${input.itemLabel},
      ${input.provider},
      ${Math.round(input.amountUsd)},
      ${input.currency || "USD"},
      ${"PENDING"},
      ${null},
      ${null},
      ${now},
      ${null},
      ${now}
    )
  `;

  const created = await prisma.$queryRaw<PaymentTransactionRow[]>`
    SELECT * FROM "PaymentTransaction" WHERE "id" = ${id} LIMIT 1
  `;
  return created[0];
}

export async function attachExternalPaymentRef(orderRef: string, externalRef: string): Promise<void> {
  await ensurePaymentSchema();
  const now = new Date().toISOString();
  await prisma.$executeRaw`
    UPDATE "PaymentTransaction"
    SET "externalRef" = ${externalRef},
        "updatedAt" = ${now}
    WHERE "orderRef" = ${orderRef}
  `;
}

export async function listClientPaymentTransactions(
  clientId: string
): Promise<PaymentTransactionRow[]> {
  await ensurePaymentSchema();
  return prisma.$queryRaw<PaymentTransactionRow[]>`
    SELECT * FROM "PaymentTransaction"
    WHERE "clientId" = ${clientId}
    ORDER BY "createdAt" DESC
    LIMIT 50
  `;
}

export async function getPaymentTransactionByOrderRef(
  orderRef: string
): Promise<PaymentTransactionRow | null> {
  await ensurePaymentSchema();
  const rows = await prisma.$queryRaw<PaymentTransactionRow[]>`
    SELECT * FROM "PaymentTransaction" WHERE "orderRef" = ${orderRef} LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function markPaymentTransactionPaid(
  orderRef: string,
  externalRef?: string | null
): Promise<PaymentTransactionRow | null> {
  await ensurePaymentSchema();
  const existing = await getPaymentTransactionByOrderRef(orderRef);
  if (!existing) return null;
  if (existing.status === "PAID") return existing;

  const now = new Date().toISOString();
  const resolvedExternalRef = externalRef || existing.externalRef || orderRef;

  await prisma.$executeRaw`
    UPDATE "PaymentTransaction"
    SET "status" = ${"PAID"},
        "externalRef" = ${resolvedExternalRef},
        "paidAt" = ${now},
        "updatedAt" = ${now}
    WHERE "orderRef" = ${orderRef}
  `;

  let cycleLabel = "Project Deliverable Payment";
  let purposeLabel = "Project Outsourcing (Pay Per Task Unit)";
  let nextDueDate: string | null = null;
  let fullMonthlyRateUsd: number | null = null;

  if (existing.purpose === "PROJECT_TASK_UNIT") {
    await payProjectTaskUnit(existing.targetId, existing.clientId, existing.orderRef);
  } else if (
    existing.purpose === "STAFF_ONBOARDING" ||
    existing.purpose === "STAFF_MONTH_END"
  ) {
    purposeLabel = "Dedicated Staff Augmentation Retainer";
    const pipe = await prisma.profileRequest.findUnique({
      where: { id: existing.targetId },
      include: { talent: true },
    });
    if (pipe && pipe.clientId === existing.clientId) {
      const plan = await ensureMonthlyBillingPlanForPipeline(pipe);
      fullMonthlyRateUsd = plan.fullMonthlyRateUsd;

      if (plan.currentCycleNumber === 0) {
        cycleLabel = "Initial Placement Payment (Month 1 Deposit)";
        const nextCycle = plan.firstMonthBalanceUsd > 0 ? 1 : 2;
        nextDueDate = plan.nextDueDate;
        await prisma.$executeRaw`
          UPDATE "MonthlyBillingPlan"
          SET "currentCycleNumber" = ${nextCycle},
              "lastPaidAt" = ${now},
              "reminderSentAt" = ${null},
              "updatedAt" = ${now}
          WHERE "id" = ${plan.id}
        `;
      } else {
        const cycleDetails = getCycleDueDetails(plan);
        cycleLabel = cycleDetails.cycleLabel;
        const nextCycle = plan.currentCycleNumber === 1 ? 2 : plan.currentCycleNumber + 1;
        nextDueDate = advanceDateByOneMonth(plan.nextDueDate, plan.recurringDayOfMonth);
        await prisma.$executeRaw`
          UPDATE "MonthlyBillingPlan"
          SET "currentCycleNumber" = ${nextCycle},
              "nextDueDate" = ${nextDueDate},
              "lastPaidAt" = ${now},
              "reminderSentAt" = ${null},
              "reminderMessage" = ${null},
              "updatedAt" = ${now}
          WHERE "id" = ${plan.id}
        `;
      }

      if (pipe.stage !== "HIRED") {
        await prisma.profileRequest.update({
          where: { id: pipe.id },
          data: { stage: "HIRED" },
        });
      }
      if (pipe.talent.placementStatus !== "PLACED") {
        await prisma.talentProfile.update({
          where: { id: pipe.talentId },
          data: { placementStatus: "PLACED" },
        });
      }
    }
  }

  // Generate PDF Monthly Payslip & email directly to Client
  const client = await prisma.clientUser.findUnique({ where: { id: existing.clientId } });
  if (client) {
    try {
      const pdf = await generateMonthlyPayslipPdf({
        orderRef,
        externalRef: resolvedExternalRef,
        provider: existing.provider,
        clientName: client.name,
        clientEmail: client.email,
        companyName: client.companyName,
        itemLabel: existing.itemLabel,
        purposeLabel,
        cycleLabel,
        amountUsd: existing.amountUsd,
        currency: existing.currency,
        paidAtIso: now,
        nextDueDate,
        fullMonthlyRateUsd,
      });

      await prisma.$executeRaw`
        UPDATE "PaymentTransaction"
        SET "payslipPath" = ${pdf.relativePath},
            "updatedAt" = ${now}
        WHERE "orderRef" = ${orderRef}
      `;

      await dispatchEmail({
        toEmail: client.email,
        ccEmail: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
        subject: `Monthly Payslip & Receipt [${orderRef}] — ${existing.itemLabel}`,
        bodyText: `Dear ${client.name},\n\nThank you! Your ${cycleLabel} payment of $${existing.amountUsd.toLocaleString()} ${existing.currency} via ${existing.provider} (${orderRef}) has been confirmed.\n\nYour official PDF Monthly Payslip / Settlement Statement is attached and also available in your Client Portal -> Payments tab.${
          nextDueDate
            ? `\n\nNext Recurring Payment Due Date: ${nextDueDate}`
            : ""
        }\n\nRegards,\nVia Codos (PVT) LTD`,
        attachmentPath: pdf.absolutePath,
        attachmentName: `ViaCodos-Payslip-${orderRef}.pdf`,
        relatedEntity: `PaymentTransaction:${existing.id}`,
      });
    } catch (err) {
      console.error("Payslip generation/email error:", err);
    }
  }

  return getPaymentTransactionByOrderRef(orderRef);
}

export async function markPaymentTransactionFailed(orderRef: string): Promise<void> {
  await ensurePaymentSchema();
  const now = new Date().toISOString();
  await prisma.$executeRaw`
    UPDATE "PaymentTransaction"
    SET "status" = ${"FAILED"},
        "updatedAt" = ${now}
    WHERE "orderRef" = ${orderRef} AND "status" = ${"PENDING"}
  `;
}

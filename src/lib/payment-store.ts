import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { dispatchEmail } from "@/lib/email";
import {
  createPortalNotifications,
  lookupAdminNotifyEmail,
  lookupEngineerNotificationContact,
} from "@/lib/notifications";
import { payProjectTaskUnit } from "@/lib/project-task-store";
import { generateMonthlyPayslipPdf } from "@/lib/payslip-pdf";
import { generateMonthlyInvoicePdf } from "@/lib/invoice-pdf";
import {
  INITIAL_DEPOSIT_CAP_USD,
  INITIAL_DEPOSIT_PERCENT_THRESHOLD_USD,
  computeInitialDepositUsd,
  isCappedInitialDeposit,
} from "@/lib/billing-math";

export type ManualPaymentProvider = "BANK_TRANSFER" | "WESTERN_UNION" | "BANK_DEPOSIT";
export type PaymentProvider = "PAYHERE" | ManualPaymentProvider;
export const MAX_MANUAL_TRANSFER_ATTEMPTS = 3;

export function isManualTransferProvider(provider: string | null | undefined): boolean {
  return provider === "BANK_TRANSFER" || provider === "WESTERN_UNION" || provider === "BANK_DEPOSIT";
}

export function getManualProviderDisplayName(provider: string | null | undefined): string {
  if (provider === "WESTERN_UNION") return "Western Union";
  if (provider === "BANK_DEPOSIT") return "Bank Deposit";
  return "Bank Transfer";
}
export type PaymentPurpose = "PROJECT_TASK_UNIT" | "STAFF_ONBOARDING" | "STAFF_MONTH_END";
export type BillingPlanType = "MONTHLY" | "WEEKLY" | "TASK_BASED";

export interface BillingInvoiceRow {
  id: string;
  invoiceNo: string;
  planId: string;
  pipelineRequestId: string;
  clientId: string;
  profileCode: string;
  cycleNumber: number;
  cycleLabel: string;
  sowReference: string;
  invoiceDate: string;
  dueDate: string;
  periodLabel: string;
  description: string;
  engineerLabel: string;
  amountUsd: number;
  status: string; // OPEN | PAID
  paidOrderRef: string | null;
  pdfPath: string | null;
  createdAt: string;
  updatedAt: string;
}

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
  status: string; // PENDING | PENDING_APPROVAL | PAID | FAILED
  externalRef: string | null;
  payslipPath: string | null;
  bankSlipPath?: string | null;
  bankSlipName?: string | null;
  bankSlipUploadedAt?: string | null;
  bankSlipExpiresAt?: string | null;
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
  status: string; // ACTIVE | PAUSED | COMPLETED
  planType?: string; // MONTHLY | WEEKLY | TASK_BASED
  totalDurationCycles?: number; // 0 = ongoing; N >= 1 = auto-complete after N months/weeks (unused for TASK_BASED)
  isPriceConfigured?: number | boolean;
  paymentGateLocked?: number | boolean;
  priceConfiguredAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export function normalizeBillingPlanType(raw?: string | null): BillingPlanType {
  const upper = String(raw || "").trim().toUpperCase();
  if (upper === "WEEKLY") return "WEEKLY";
  if (upper === "TASK_BASED" || upper === "TASK") return "TASK_BASED";
  return "MONTHLY";
}

export function computeBillingBreakdown(
  totalPriceUsd: number,
  planTypeRaw?: string | null
): {
  planType: BillingPlanType;
  totalPriceUsd: number;
  initialDepositUsd: number;
  afterFinishBalanceUsd: number;
  subsequentFullUsd: number;
} {
  const planType = normalizeBillingPlanType(planTypeRaw);
  const cleanTotal = Math.max(0, Math.round(totalPriceUsd));
  const initialDepositUsd = computeInitialDepositUsd(cleanTotal);
  const afterFinishBalanceUsd = Math.max(0, cleanTotal - initialDepositUsd);
  return {
    planType,
    totalPriceUsd: cleanTotal,
    initialDepositUsd,
    afterFinishBalanceUsd,
    subsequentFullUsd: cleanTotal,
  };
}

export function advanceDateByOneWeek(isoDate: string): string {
  const base = isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
    ? new Date(`${isoDate}T00:00:00.000Z`)
    : new Date();
  const next = new Date(base.getTime() + 7 * 86400000);
  return next.toISOString().slice(0, 10);
}

/**
 * Computes the next billing cycle, due date, and status after the current cycle settles.
 * Monthly and Weekly plans with a fixed duration (`totalDurationCycles > 0`) auto-complete
 * after all N periods are paid; Task-Based plans always stay manual (`ACTIVE` without auto-expiry).
 */
export function computeNextBillingStateOnSettlement(plan: {
  planType?: string | null;
  currentCycleNumber: number;
  totalDurationCycles?: number | null;
  nextDueDate: string;
  recurringDayOfMonth: number;
  firstMonthBalanceUsd: number;
}): {
  nextCycleNumber: number;
  nextDueDate: string;
  nextStatus: "ACTIVE" | "COMPLETED";
} {
  const planType = normalizeBillingPlanType(plan.planType);
  const duration = Math.max(0, Math.round(Number(plan.totalDurationCycles ?? 0)));

  if (plan.currentCycleNumber <= 0) {
    return {
      nextCycleNumber: plan.firstMonthBalanceUsd > 0 ? 1 : 2,
      nextDueDate: plan.nextDueDate,
      nextStatus: "ACTIVE",
    };
  }

  const settledCycle = plan.currentCycleNumber;
  const nextDate =
    planType === "WEEKLY"
      ? advanceDateByOneWeek(plan.nextDueDate)
      : planType === "MONTHLY"
        ? advanceDateByOneMonth(plan.nextDueDate, plan.recurringDayOfMonth)
        : plan.nextDueDate;

  if ((planType === "MONTHLY" || planType === "WEEKLY") && duration > 0 && settledCycle >= duration) {
    return {
      nextCycleNumber: settledCycle + 1,
      nextDueDate: nextDate,
      nextStatus: "COMPLETED",
    };
  }

  return {
    nextCycleNumber: settledCycle === 1 ? 2 : settledCycle + 1,
    nextDueDate: nextDate,
    nextStatus: "ACTIVE",
  };
}

export function isPlanPriceConfigured(plan: Pick<MonthlyBillingPlanRow, "isPriceConfigured" | "fullMonthlyRateUsd" | "currentCycleNumber" | "lastPaidAt">): boolean {
  return Boolean(Number(plan.isPriceConfigured ?? 0) === 1 || plan.isPriceConfigured === true) && plan.fullMonthlyRateUsd > 0;
}

export function isPlanCollaborationLocked(plan: Pick<MonthlyBillingPlanRow, "paymentGateLocked"> | null | undefined): boolean {
  if (!plan) return false;
  return Boolean(Number(plan.paymentGateLocked ?? 0) === 1 || plan.paymentGateLocked === true);
}

const PAYMENT_SCHEMA_VERSION = 5;

const globalForPay = globalThis as unknown as {
  __vcPaymentSchemaReady?: Promise<void>;
  __vcPaymentSchemaVersion?: number;
  __vcLastAutoBillingSweepAt?: number;
  __vcClientAutoSweepMap?: Map<string, number>;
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
  planType: BillingPlanType;
  priceConfigured: boolean;
} {
  const planType = normalizeBillingPlanType(plan.planType);
  const priceConfigured = isPlanPriceConfigured(plan);
  if (!priceConfigured) {
    return {
      amountUsd: 0,
      cycleLabel: "Awaiting Admin Pricing Setup",
      purpose: plan.currentCycleNumber <= 0 ? "STAFF_ONBOARDING" : "STAFF_MONTH_END",
      planType,
      priceConfigured: false,
    };
  }

  const unitSingular =
    planType === "WEEKLY" ? "Week" : planType === "TASK_BASED" ? "Task" : "Month";
  const totalCycles = Math.max(0, Math.round(Number(plan.totalDurationCycles ?? 0)));
  const ofSuffix =
    planType !== "TASK_BASED" && totalCycles > 0 ? ` of ${totalCycles}` : "";

  if (String(plan.status || "").toUpperCase() === "COMPLETED") {
    return {
      amountUsd: 0,
      cycleLabel: `Completed (${totalCycles > 0 ? `${totalCycles}/${totalCycles} ${unitSingular}s` : "All Cycles"} Paid ✓)`,
      purpose: "STAFF_MONTH_END",
      planType,
      priceConfigured: true,
    };
  }

  const isCapped = isCappedInitialDeposit(plan.fullMonthlyRateUsd);
  const initTag = isCapped ? `$${INITIAL_DEPOSIT_CAP_USD} Cap` : "5%";
  const balTag = isCapped ? "Remaining Balance" : "Remaining 95%";

  if (plan.currentCycleNumber <= 0) {
    return {
      amountUsd: plan.initialDepositUsd,
      cycleLabel:
        planType === "TASK_BASED"
          ? `Initial Pipeline Deposit (${initTag} — Task Start)`
          : `Initial Pipeline Deposit (${initTag} — 1st ${unitSingular}${ofSuffix})`,
      purpose: "STAFF_ONBOARDING",
      planType,
      priceConfigured: true,
    };
  }
  if (plan.currentCycleNumber === 1) {
    const bal = plan.firstMonthBalanceUsd > 0 ? plan.firstMonthBalanceUsd : plan.fullMonthlyRateUsd;
    return {
      amountUsd: bal,
      cycleLabel:
        planType === "TASK_BASED"
          ? `${balTag} After Task 1 Finish`
          : `${balTag} After 1st ${unitSingular}${ofSuffix} Finish`,
      purpose: "STAFF_MONTH_END",
      planType,
      priceConfigured: true,
    };
  }
  return {
    amountUsd: plan.fullMonthlyRateUsd,
    cycleLabel:
      planType === "TASK_BASED"
        ? `Task #${plan.currentCycleNumber} Full Payment (100% After Finish)`
        : `${unitSingular} ${plan.currentCycleNumber}${ofSuffix} Full Payment (100%)`,
    purpose: "STAFF_MONTH_END",
    planType,
    priceConfigured: true,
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
      "bankSlipPath" TEXT,
      "bankSlipName" TEXT,
      "bankSlipUploadedAt" TEXT,
      "bankSlipExpiresAt" TEXT,
      "createdAt" TEXT NOT NULL,
      "paidAt" TEXT,
      "updatedAt" TEXT NOT NULL
    )
  `);

  const paymentTxCols = new Set(
    (
      await prisma.$queryRawUnsafe<Array<{ name: string }>>(
        `PRAGMA table_info("PaymentTransaction")`
      )
    ).map((c) => c.name)
  );
  for (const [colName, colDef] of [
    ["payslipPath", "TEXT"],
    ["bankSlipPath", "TEXT"],
    ["bankSlipName", "TEXT"],
    ["bankSlipUploadedAt", "TEXT"],
    ["bankSlipExpiresAt", "TEXT"],
  ] as const) {
    if (!paymentTxCols.has(colName)) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "PaymentTransaction" ADD COLUMN "${colName}" ${colDef}`
      );
    }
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
      "planType" TEXT NOT NULL DEFAULT 'MONTHLY',
      "totalDurationCycles" INTEGER NOT NULL DEFAULT 1,
      "isPriceConfigured" INTEGER NOT NULL DEFAULT 0,
      "paymentGateLocked" INTEGER NOT NULL DEFAULT 0,
      "priceConfiguredAt" TEXT,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    )
  `);

  const billingPlanCols = new Set(
    (
      await prisma.$queryRawUnsafe<Array<{ name: string }>>(
        `PRAGMA table_info("MonthlyBillingPlan")`
      )
    ).map((c) => c.name)
  );
  for (const [colName, colDef] of [
    ["planType", "TEXT NOT NULL DEFAULT 'MONTHLY'"],
    ["totalDurationCycles", "INTEGER NOT NULL DEFAULT 1"],
    ["isPriceConfigured", "INTEGER NOT NULL DEFAULT 0"],
    ["paymentGateLocked", "INTEGER NOT NULL DEFAULT 0"],
    ["priceConfiguredAt", "TEXT"],
  ] as const) {
    if (!billingPlanCols.has(colName)) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "MonthlyBillingPlan" ADD COLUMN "${colName}" ${colDef}`
      );
    }
  }

  // Preserve historical paid plans as configured so existing placed records remain valid
  await prisma.$executeRawUnsafe(`
    UPDATE "MonthlyBillingPlan"
    SET "isPriceConfigured" = 1,
        "priceConfiguredAt" = COALESCE("lastPaidAt", "updatedAt")
    WHERE "lastPaidAt" IS NOT NULL AND ("isPriceConfigured" = 0 OR "priceConfiguredAt" IS NULL)
  `);

  // Clear legacy seeded unconfigured 500/500 placeholder figures until Admin sets actual price
  await prisma.$executeRawUnsafe(`
    UPDATE "MonthlyBillingPlan"
    SET "fullMonthlyRateUsd" = 0,
        "initialDepositUsd" = 0,
        "firstMonthBalanceUsd" = 0,
        "totalDurationCycles" = CASE WHEN "totalDurationCycles" = 0 AND "planType" != 'TASK_BASED' THEN 1 ELSE "totalDurationCycles" END
    WHERE "isPriceConfigured" = 0 AND "lastPaidAt" IS NULL
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "BillingInvoice" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "invoiceNo" TEXT NOT NULL UNIQUE,
      "planId" TEXT NOT NULL,
      "pipelineRequestId" TEXT NOT NULL,
      "clientId" TEXT NOT NULL,
      "profileCode" TEXT NOT NULL,
      "cycleNumber" INTEGER NOT NULL,
      "cycleLabel" TEXT NOT NULL,
      "sowReference" TEXT NOT NULL,
      "invoiceDate" TEXT NOT NULL,
      "dueDate" TEXT NOT NULL,
      "periodLabel" TEXT NOT NULL,
      "description" TEXT NOT NULL,
      "engineerLabel" TEXT NOT NULL,
      "amountUsd" INTEGER NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'OPEN',
      "paidOrderRef" TEXT,
      "pdfPath" TEXT,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    )
  `);

  // Reconcile any unpaid Cycle 0 plan > $3,600 that still has the legacy 5% initial deposit to $135 cap
  const legacyCappedCandidates = await prisma.$queryRaw<
    Array<{ id: string; fullMonthlyRateUsd: number; initialDepositUsd: number }>
  >`
    SELECT "id", "fullMonthlyRateUsd", "initialDepositUsd"
    FROM "MonthlyBillingPlan"
    WHERE "currentCycleNumber" = 0
      AND "lastPaidAt" IS NULL
      AND "isPriceConfigured" = 1
      AND "fullMonthlyRateUsd" > ${INITIAL_DEPOSIT_PERCENT_THRESHOLD_USD}
  `;
  const reconcileNow = new Date().toISOString();
  for (const row of legacyCappedCandidates) {
    const legacyFivePct = Math.round(row.fullMonthlyRateUsd * 0.05);
    if (
      row.initialDepositUsd !== INITIAL_DEPOSIT_CAP_USD &&
      row.initialDepositUsd === legacyFivePct
    ) {
      const updatedBal = Math.max(0, row.fullMonthlyRateUsd - INITIAL_DEPOSIT_CAP_USD);
      await prisma.$executeRaw`
        UPDATE "MonthlyBillingPlan"
        SET "initialDepositUsd" = ${INITIAL_DEPOSIT_CAP_USD},
            "firstMonthBalanceUsd" = ${updatedBal},
            "updatedAt" = ${reconcileNow}
        WHERE "id" = ${row.id}
      `;
      await prisma.$executeRaw`
        UPDATE "BillingInvoice"
        SET "amountUsd" = ${INITIAL_DEPOSIT_CAP_USD},
            "cycleLabel" = ${`Initial Pipeline Deposit ($${INITIAL_DEPOSIT_CAP_USD} Cap — 1st Cycle)`},
            "pdfPath" = ${null},
            "updatedAt" = ${reconcileNow}
        WHERE "planId" = ${row.id} AND "cycleNumber" = 0 AND "status" = 'OPEN'
      `;
    }
  }
}

export async function ensurePaymentSchema(): Promise<void> {
  if (
    !globalForPay.__vcPaymentSchemaReady ||
    globalForPay.__vcPaymentSchemaVersion !== PAYMENT_SCHEMA_VERSION
  ) {
    globalForPay.__vcPaymentSchemaVersion = PAYMENT_SCHEMA_VERSION;
    globalForPay.__vcPaymentSchemaReady = initPaymentTables().catch((err) => {
      globalForPay.__vcPaymentSchemaReady = undefined;
      globalForPay.__vcPaymentSchemaVersion = undefined;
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
  const nextDue = computeEndOfMonthIso();
  const recurringDay = Number(nextDue.slice(8, 10)) || 28;
  const initialCycle = pipe.stage === "HIRED" ? 1 : 0;

  // Price is decided by Admin after ending the Step 4 Client Management Meeting (0 = awaiting Admin pricing)
  await prisma.$executeRaw`
    INSERT INTO "MonthlyBillingPlan" ("id", "pipelineRequestId", "clientId", "talentId", "profileCode", "roleTitle", "fullMonthlyRateUsd", "initialDepositUsd", "firstMonthBalanceUsd", "currentCycleNumber", "nextDueDate", "recurringDayOfMonth", "reminderSentAt", "reminderMessage", "lastPaidAt", "status", "planType", "totalDurationCycles", "isPriceConfigured", "paymentGateLocked", "priceConfiguredAt", "createdAt", "updatedAt")
    VALUES (
      ${id},
      ${pipe.id},
      ${pipe.clientId},
      ${pipe.talentId},
      ${pipe.talent.profileCode},
      ${pipe.talent.roleTitle},
      ${0},
      ${0},
      ${0},
      ${initialCycle},
      ${nextDue},
      ${recurringDay},
      ${null},
      ${null},
      ${pipe.stage === "HIRED" ? now : null},
      ${"ACTIVE"},
      ${"MONTHLY"},
      ${1},
      ${0},
      ${0},
      ${null},
      ${now},
      ${now}
    )
  `;

  const created = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "id" = ${id} LIMIT 1
  `;
  return created[0];
}

export async function pauseActiveBillingPlansForTalent(talentId: string): Promise<void> {
  await ensurePaymentSchema();
  const now = new Date().toISOString();
  await prisma.$executeRaw`
    UPDATE "MonthlyBillingPlan"
    SET "status" = 'PAUSED',
        "updatedAt" = ${now}
    WHERE "talentId" = ${talentId}
      AND "status" = 'ACTIVE'
  `;
}

export async function ensureCycleInvoiceForPlan(
  plan: MonthlyBillingPlanRow,
  opts?: { forcePdfRegen?: boolean; emailOnCreate?: boolean }
): Promise<BillingInvoiceRow | null> {
  await ensurePaymentSchema();
  const due = getCycleDueDetails(plan);
  if (!due.priceConfigured || due.amountUsd <= 0) {
    return null;
  }

  const cleanCode = plan.profileCode.replace(/[^A-Z0-9]/gi, "");
  const invoiceNo = `INV-${plan.nextDueDate.slice(0, 7)}-${cleanCode}-C${plan.currentCycleNumber}`;

  const existingRows = await prisma.$queryRaw<BillingInvoiceRow[]>`
    SELECT * FROM "BillingInvoice"
    WHERE "planId" = ${plan.id} AND "cycleNumber" = ${plan.currentCycleNumber}
    LIMIT 1
  `;
  const existing = existingRows[0];

  if (existing) {
    const needsSync =
      opts?.forcePdfRegen ||
      (existing.status === "OPEN" &&
        (existing.dueDate !== plan.nextDueDate ||
          existing.amountUsd !== due.amountUsd ||
          existing.invoiceNo !== invoiceNo));

    if (!needsSync && existing.pdfPath) {
      return existing;
    }
  }

  const [client, talent] = await Promise.all([
    prisma.clientUser.findUnique({ where: { id: plan.clientId } }),
    prisma.talentProfile.findUnique({ where: { id: plan.talentId } }),
  ]);
  if (!client) return null;

  const exp = talent?.yearsExperience ?? 5;
  const levelLabel = exp >= 7 ? "Principal (7-10+ yrs)" : exp >= 3 ? "Core (3-6 yrs)" : "Foundation (0-2 yrs)";
  const domainName = talent?.domainName || "Software Engineering";
  const sowReference = `SOW-${plan.pipelineRequestId.slice(-6).toUpperCase()}`;
  const periodLabel = `${plan.nextDueDate} (${due.planType.replace("_", "-")})`;
  const description = `${
    due.planType === "WEEKLY"
      ? "Weekly Engagement Fee"
      : due.planType === "TASK_BASED"
        ? "Task-Based Deliverable Fee"
        : "Monthly Engagement Fee"
  } — ${domainName} (${due.cycleLabel})`;
  const engineerLabel = `${plan.profileCode} (${levelLabel})`;
  const todayIso = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();

  if (existing) {
    const finalInvoiceNo = existing.status === "OPEN" ? invoiceNo : existing.invoiceNo;
    const pdf = await generateMonthlyInvoicePdf({
      invoiceNo: finalInvoiceNo,
      invoiceDate: existing.invoiceDate,
      dueDate: plan.nextDueDate,
      sowReference,
      clientCompany: client.companyName,
      clientAddress: client.companyCountry || "Client Registered Office",
      clientName: client.name,
      clientEmail: client.email,
      description,
      engineerLabel,
      periodLabel,
      amountUsd: existing.status === "OPEN" ? due.amountUsd : existing.amountUsd,
      status: existing.status === "PAID" ? "PAID" : "OPEN",
      paidOrderRef: existing.paidOrderRef,
    });

    await prisma.$executeRaw`
      UPDATE "BillingInvoice"
      SET "invoiceNo" = ${finalInvoiceNo},
          "dueDate" = ${plan.nextDueDate},
          "periodLabel" = ${periodLabel},
          "description" = ${description},
          "engineerLabel" = ${engineerLabel},
          "amountUsd" = ${existing.status === "OPEN" ? due.amountUsd : existing.amountUsd},
          "pdfPath" = ${pdf.relativePath},
          "updatedAt" = ${now}
      WHERE "id" = ${existing.id}
    `;

    const updated = await prisma.$queryRaw<BillingInvoiceRow[]>`
      SELECT * FROM "BillingInvoice" WHERE "id" = ${existing.id} LIMIT 1
    `;
    return updated[0] ?? existing;
  }

  const pdf = await generateMonthlyInvoicePdf({
    invoiceNo,
    invoiceDate: todayIso,
    dueDate: plan.nextDueDate,
    sowReference,
    clientCompany: client.companyName,
    clientAddress: client.companyCountry || "Client Registered Office",
    clientName: client.name,
    clientEmail: client.email,
    description,
    engineerLabel,
    periodLabel,
    amountUsd: due.amountUsd,
    status: "OPEN",
  });

  const id = crypto.randomUUID();
  await prisma.$executeRaw`
    INSERT INTO "BillingInvoice" ("id", "invoiceNo", "planId", "pipelineRequestId", "clientId", "profileCode", "cycleNumber", "cycleLabel", "sowReference", "invoiceDate", "dueDate", "periodLabel", "description", "engineerLabel", "amountUsd", "status", "paidOrderRef", "pdfPath", "createdAt", "updatedAt")
    VALUES (
      ${id},
      ${invoiceNo},
      ${plan.id},
      ${plan.pipelineRequestId},
      ${plan.clientId},
      ${plan.profileCode},
      ${plan.currentCycleNumber},
      ${due.cycleLabel},
      ${sowReference},
      ${todayIso},
      ${plan.nextDueDate},
      ${periodLabel},
      ${description},
      ${engineerLabel},
      ${due.amountUsd},
      ${"OPEN"},
      ${null},
      ${pdf.relativePath},
      ${now},
      ${now}
    )
  `;

  if (opts?.emailOnCreate) {
    const firstOrMonthlyLabel =
      plan.currentCycleNumber === 0
        ? "1st Payment Request (Initial Deposit)"
        : `${due.planType === "WEEKLY" ? "Weekly" : due.planType === "TASK_BASED" ? "Task-Based" : "Monthly"} Payment Reachout`;
    await dispatchEmail({
      toEmail: client.email,
      ccEmail: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
      subject: `${firstOrMonthlyLabel}: Invoice ${invoiceNo} (${due.cycleLabel} · Due ${plan.nextDueDate}) — ${plan.profileCode}`,
      bodyText: `Dear ${client.name},\n\nAn automatic invoice (${firstOrMonthlyLabel}) has been generated for your billing cycle.\n\nInvoice No.: ${invoiceNo}\nInvoice Date: ${todayIso}\nDue Date: ${plan.nextDueDate}\nSOW Reference: ${sowReference}\nDescription: ${description}\nAmount Due: $${due.amountUsd.toLocaleString()}.00 USD\n\nPlease review the attached Invoice PDF and complete payment inside your Client Portal -> Payments tab.\n\nRegards,\nVia Codos Legal & Finance`,
      attachmentPath: pdf.absolutePath,
      attachmentName: `${invoiceNo}.pdf`,
      relatedEntity: `BillingInvoice:${id}`,
    });

    await createPortalNotifications([
      {
        recipientRole: "CLIENT",
        recipientId: client.id,
        category: "PAYMENT",
        title: `${firstOrMonthlyLabel}: ${plan.profileCode} ($${due.amountUsd.toLocaleString()} USD)`,
        message: `Invoice ${invoiceNo} (${due.cycleLabel}) is ready. Due ${plan.nextDueDate} in Payments tab.`,
        linkUrl: "/portal",
      },
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "PAYMENT",
        title: `Invoice Issued: ${invoiceNo} (${plan.profileCode})`,
        message: `Sent ${firstOrMonthlyLabel} ($${due.amountUsd.toLocaleString()}) to ${client.companyName}.`,
        linkUrl: "/admin",
      },
    ]);
  }

  const createdRows = await prisma.$queryRaw<BillingInvoiceRow[]>`
    SELECT * FROM "BillingInvoice" WHERE "id" = ${id} LIMIT 1
  `;
  return createdRows[0] ?? null;
}

export async function markPlanCycleInvoicePaid(
  plan: MonthlyBillingPlanRow,
  cycleNumber: number,
  paidOrderRef: string
): Promise<void> {
  await ensurePaymentSchema();
  const rows = await prisma.$queryRaw<BillingInvoiceRow[]>`
    SELECT * FROM "BillingInvoice"
    WHERE "planId" = ${plan.id} AND "cycleNumber" = ${cycleNumber}
    LIMIT 1
  `;
  const existing = rows[0];
  if (!existing) return;

  const client = await prisma.clientUser.findUnique({ where: { id: plan.clientId } });
  const now = new Date().toISOString();
  let nextPdfPath = existing.pdfPath;

  if (client) {
    const pdf = await generateMonthlyInvoicePdf({
      invoiceNo: existing.invoiceNo,
      invoiceDate: existing.invoiceDate,
      dueDate: existing.dueDate,
      sowReference: existing.sowReference,
      clientCompany: client.companyName,
      clientAddress: client.companyCountry || "Client Registered Office",
      clientName: client.name,
      clientEmail: client.email,
      description: existing.description,
      engineerLabel: existing.engineerLabel,
      periodLabel: existing.periodLabel,
      amountUsd: existing.amountUsd,
      status: "PAID",
      paidOrderRef,
    });
    nextPdfPath = pdf.relativePath;
  }

  await prisma.$executeRaw`
    UPDATE "BillingInvoice"
    SET "status" = ${"PAID"},
        "paidOrderRef" = ${paidOrderRef},
        "pdfPath" = ${nextPdfPath},
        "updatedAt" = ${now}
    WHERE "id" = ${existing.id}
  `;
}

export async function listClientInvoices(clientId: string): Promise<BillingInvoiceRow[]> {
  await ensurePaymentSchema();
  return prisma.$queryRaw<BillingInvoiceRow[]>`
    SELECT * FROM "BillingInvoice"
    WHERE "clientId" = ${clientId}
    ORDER BY "createdAt" DESC
    LIMIT 100
  `;
}

export async function listAllInvoicesForAdmin(): Promise<BillingInvoiceRow[]> {
  await ensurePaymentSchema();
  return prisma.$queryRaw<BillingInvoiceRow[]>`
    SELECT * FROM "BillingInvoice"
    ORDER BY "createdAt" DESC
    LIMIT 200
  `;
}

export async function getInvoiceByNo(invoiceNo: string): Promise<BillingInvoiceRow | null> {
  await ensurePaymentSchema();
  const rows = await prisma.$queryRaw<BillingInvoiceRow[]>`
    SELECT * FROM "BillingInvoice" WHERE "invoiceNo" = ${invoiceNo} LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function processAutoDueBillingPlans(opts?: {
  clientId?: string;
  force?: boolean;
}): Promise<number> {
  await ensurePaymentSchema();
  const nowMs = Date.now();
  if (!opts?.force) {
    if (opts?.clientId) {
      const clientMap = (globalForPay.__vcClientAutoSweepMap ??= new Map());
      const prevAt = clientMap.get(opts.clientId) || 0;
      if (nowMs - prevAt < 2 * 60 * 1000) {
        return 0;
      }
      clientMap.set(opts.clientId, nowMs);
    } else if (
      globalForPay.__vcLastAutoBillingSweepAt &&
      nowMs - globalForPay.__vcLastAutoBillingSweepAt < 5 * 60 * 1000
    ) {
      return 0;
    }
  }
  if (!opts?.clientId) {
    globalForPay.__vcLastAutoBillingSweepAt = nowMs;
  }

  const todayIso = new Date(nowMs).toISOString().slice(0, 10);
  // Only automate MONTHLY & WEEKLY plans; TASK_BASED stays strictly manual by Admin.
  const duePlans = opts?.clientId
    ? await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
        SELECT * FROM "MonthlyBillingPlan"
        WHERE "clientId" = ${opts.clientId}
          AND "status" = 'ACTIVE'
          AND "planType" IN ('MONTHLY', 'WEEKLY')
          AND "isPriceConfigured" = 1
          AND "currentCycleNumber" >= 1
          AND "nextDueDate" <= ${todayIso}
          AND "reminderSentAt" IS NULL
          AND ("totalDurationCycles" = 0 OR "currentCycleNumber" <= "totalDurationCycles")
      `
    : await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
        SELECT * FROM "MonthlyBillingPlan"
        WHERE "status" = 'ACTIVE'
          AND "planType" IN ('MONTHLY', 'WEEKLY')
          AND "isPriceConfigured" = 1
          AND "currentCycleNumber" >= 1
          AND "nextDueDate" <= ${todayIso}
          AND "reminderSentAt" IS NULL
          AND ("totalDurationCycles" = 0 OR "currentCycleNumber" <= "totalDurationCycles")
      `;

  let triggered = 0;
  for (const plan of duePlans) {
    const due = getCycleDueDetails(plan);
    if (!due.priceConfigured || due.amountUsd <= 0) continue;
    const planLabel = due.planType === "WEEKLY" ? "Weekly" : "Monthly";
    const noticeMsg = `Automatic ${planLabel} Billing Due (${plan.nextDueDate}): $${due.amountUsd.toLocaleString()} USD (${due.cycleLabel}) for ${plan.profileCode}. Complete payment in Client Portal -> Payments to unlock task assignment & direct engineer chat.`;

    await markBillingReminderSent(plan.id, noticeMsg, true);
    const inv = await ensureCycleInvoiceForPlan(plan, { emailOnCreate: false });
    const client = await prisma.clientUser.findUnique({ where: { id: plan.clientId } });
    if (client) {
      try {
        await dispatchEmail({
          toEmail: client.email,
          ccEmail: await lookupAdminNotifyEmail(),
          subject: `Auto-Billing Due [${planLabel}] (${plan.nextDueDate}) — ${plan.profileCode}`,
          bodyText: `Dear ${client.name},\n\nYour ${planLabel} billing cycle (${due.cycleLabel}) for ${plan.profileCode} is now due on ${plan.nextDueDate}.\n\nAmount Due: $${due.amountUsd.toLocaleString()} USD\nInvoice: ${inv?.invoiceNo || "Auto-Generated"}\n\nPlease pay inside your Client Portal (/portal -> Payments tab). Until payment is completed, task assignment and direct engineer messaging are paused (Via Codos Management remains open).\n\nRegards,\nVia Codos Finance`,
          relatedEntity: `MonthlyBillingPlan:${plan.id}`,
        });
      } catch (err) {
        console.error("Auto-billing email warning:", err);
      }

      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: client.id,
          category: "PAYMENT",
          title: `Auto Payment Due (${planLabel}): ${plan.profileCode} ($${due.amountUsd.toLocaleString()} USD)`,
          message: `${due.cycleLabel} reached due date ${plan.nextDueDate}. Settle in Payments to resume tasks & engineer chat.`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "PAYMENT",
          title: `Auto Billing Triggered (${plan.profileCode})`,
          message: `Automatic ${planLabel} due notice ($${due.amountUsd.toLocaleString()}) sent to ${client.companyName}; tasks locked until paid.`,
          linkUrl: "/admin",
        },
      ]);
    }
    triggered += 1;
  }

  return triggered;
}

async function syncBillingPlansScope(clientId?: string): Promise<MonthlyBillingPlanRow[]> {
  await ensurePaymentSchema();
  const [activePipes, existingPlans, existingInvoices] = await Promise.all([
    prisma.profileRequest.findMany({
      where: {
        ...(clientId ? { clientId } : {}),
        stage: { in: ["CONTRACT", "PAYMENT", "HIRED"] },
      },
      include: {
        talent: { select: { profileCode: true, roleTitle: true, monthlyRateUsd: true } },
      },
    }),
    clientId
      ? prisma.$queryRaw<MonthlyBillingPlanRow[]>`
          SELECT * FROM "MonthlyBillingPlan"
          WHERE "clientId" = ${clientId}
          ORDER BY "nextDueDate" ASC, "createdAt" DESC
        `
      : prisma.$queryRaw<MonthlyBillingPlanRow[]>`
          SELECT * FROM "MonthlyBillingPlan"
          ORDER BY "nextDueDate" ASC, "createdAt" DESC
        `,
    clientId
      ? prisma.$queryRaw<
          Array<{ planId: string; cycleNumber: number; status: string; dueDate: string; amountUsd: number; pdfPath: string | null }>
        >`
          SELECT "planId", "cycleNumber", "status", "dueDate", "amountUsd", "pdfPath"
          FROM "BillingInvoice"
          WHERE "clientId" = ${clientId}
        `
      : prisma.$queryRaw<
          Array<{ planId: string; cycleNumber: number; status: string; dueDate: string; amountUsd: number; pdfPath: string | null }>
        >`
          SELECT "planId", "cycleNumber", "status", "dueDate", "amountUsd", "pdfPath"
          FROM "BillingInvoice"
        `,
  ]);

  const existingByPipe = new Set(existingPlans.map((p) => p.pipelineRequestId));
  const missingPipes = activePipes.filter((p) => !existingByPipe.has(p.id));
  const createdPlans =
    missingPipes.length > 0
      ? await Promise.all(missingPipes.map((p) => ensureMonthlyBillingPlanForPipeline(p)))
      : [];

  const allPlans = createdPlans.length > 0 ? [...existingPlans, ...createdPlans] : existingPlans;
  const invMap = new Map<string, (typeof existingInvoices)[number]>();
  for (const inv of existingInvoices) {
    invMap.set(`${inv.planId}:${inv.cycleNumber}`, inv);
  }

  const plansNeedingInvoice = allPlans.filter((pl) => {
    const due = getCycleDueDetails(pl);
    if (!due.priceConfigured || due.amountUsd <= 0) return false;
    const inv = invMap.get(`${pl.id}:${pl.currentCycleNumber}`);
    if (!inv || !inv.pdfPath) return true;
    return inv.status === "OPEN" && (inv.dueDate !== pl.nextDueDate || inv.amountUsd !== due.amountUsd);
  });

  if (plansNeedingInvoice.length > 0) {
    await Promise.all(plansNeedingInvoice.map((pl) => ensureCycleInvoiceForPlan(pl)));
  }

  const triggered = await processAutoDueBillingPlans(clientId ? { clientId } : undefined);
  if (createdPlans.length === 0 && triggered === 0) {
    return existingPlans;
  }

  return clientId
    ? prisma.$queryRaw<MonthlyBillingPlanRow[]>`
        SELECT * FROM "MonthlyBillingPlan"
        WHERE "clientId" = ${clientId}
        ORDER BY "nextDueDate" ASC, "createdAt" DESC
      `
    : prisma.$queryRaw<MonthlyBillingPlanRow[]>`
        SELECT * FROM "MonthlyBillingPlan"
        ORDER BY "nextDueDate" ASC, "createdAt" DESC
      `;
}

export async function syncClientBillingPlans(clientId: string): Promise<MonthlyBillingPlanRow[]> {
  return syncBillingPlansScope(clientId);
}

export async function listAllBillingPlansForAdmin(): Promise<MonthlyBillingPlanRow[]> {
  return syncBillingPlansScope();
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
  planType?: string;
  totalDurationCycles?: number;
  fullMonthlyRateUsd?: number;
  initialDepositUsd?: number;
  firstMonthBalanceUsd?: number;
  nextDueDate?: string;
  recurringDayOfMonth?: number;
  currentCycleNumber?: number;
  paymentGateLocked?: boolean;
  status?: string;
}): Promise<MonthlyBillingPlanRow | null> {
  await ensurePaymentSchema();
  const rows = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "id" = ${input.planId} LIMIT 1
  `;
  if (rows.length === 0) return null;
  const plan = rows[0];

  const planType = input.planType
    ? normalizeBillingPlanType(input.planType)
    : normalizeBillingPlanType(plan.planType);

  const totalDurationCycles =
    planType === "TASK_BASED"
      ? 0
      : typeof input.totalDurationCycles === "number" && Number.isFinite(input.totalDurationCycles)
        ? Math.max(0, Math.min(120, Math.round(input.totalDurationCycles)))
        : Math.max(0, Math.round(Number(plan.totalDurationCycles ?? 0)));

  const hasNewRate =
    typeof input.fullMonthlyRateUsd === "number" &&
    Number.isFinite(input.fullMonthlyRateUsd) &&
    input.fullMonthlyRateUsd > 0;
  const fullMonthlyRateUsd = hasNewRate
    ? Math.max(10, Math.round(input.fullMonthlyRateUsd!))
    : plan.fullMonthlyRateUsd;

  const defaultBreakdown = computeBillingBreakdown(fullMonthlyRateUsd, planType);

  const initialDepositUsd =
    typeof input.initialDepositUsd === "number" &&
    Number.isFinite(input.initialDepositUsd) &&
    input.initialDepositUsd > 0
      ? Math.max(1, Math.round(input.initialDepositUsd))
      : hasNewRate
        ? defaultBreakdown.initialDepositUsd
        : plan.initialDepositUsd;

  const firstMonthBalanceUsd =
    typeof input.firstMonthBalanceUsd === "number" &&
    Number.isFinite(input.firstMonthBalanceUsd) &&
    input.firstMonthBalanceUsd >= 0
      ? Math.max(0, Math.round(input.firstMonthBalanceUsd))
      : hasNewRate
        ? Math.max(0, fullMonthlyRateUsd - initialDepositUsd)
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
    planType === "TASK_BASED" &&
    typeof input.currentCycleNumber === "number" &&
    Number.isFinite(input.currentCycleNumber)
      ? Math.max(0, Math.round(input.currentCycleNumber))
      : plan.currentCycleNumber;
  let status = input.status || plan.status;
  if (
    status === "COMPLETED" &&
    planType !== "TASK_BASED" &&
    (totalDurationCycles === 0 || currentCycleNumber < totalDurationCycles)
  ) {
    status = "ACTIVE";
  }
  const now = new Date().toISOString();
  const isConfigured = fullMonthlyRateUsd > 0 ? 1 : 0;
  const paymentGateLocked =
    typeof input.paymentGateLocked === "boolean"
      ? input.paymentGateLocked
        ? 1
        : 0
      : Number(plan.paymentGateLocked ?? 0);

  await prisma.$executeRaw`
    UPDATE "MonthlyBillingPlan"
    SET "planType" = ${planType},
        "totalDurationCycles" = ${totalDurationCycles},
        "fullMonthlyRateUsd" = ${fullMonthlyRateUsd},
        "initialDepositUsd" = ${initialDepositUsd},
        "firstMonthBalanceUsd" = ${firstMonthBalanceUsd},
        "nextDueDate" = ${nextDueDate},
        "recurringDayOfMonth" = ${recurringDayOfMonth},
        "currentCycleNumber" = ${currentCycleNumber},
        "isPriceConfigured" = ${isConfigured},
        "paymentGateLocked" = ${paymentGateLocked},
        "priceConfiguredAt" = ${isConfigured ? plan.priceConfiguredAt || now : null},
        "status" = ${status},
        "updatedAt" = ${now}
    WHERE "id" = ${input.planId}
  `;

  const updated = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "id" = ${input.planId} LIMIT 1
  `;
  if (updated[0] && isConfigured === 1) {
    await ensureCycleInvoiceForPlan(updated[0], { forcePdfRegen: true });
  }
  return updated[0] ?? null;
}

export async function markBillingReminderSent(
  planId: string,
  message: string,
  lockCollaboration?: boolean
): Promise<MonthlyBillingPlanRow | null> {
  await ensurePaymentSchema();
  const now = new Date().toISOString();
  if (typeof lockCollaboration === "boolean") {
    const gateVal = lockCollaboration ? 1 : 0;
    await prisma.$executeRaw`
      UPDATE "MonthlyBillingPlan"
      SET "reminderSentAt" = ${now},
          "reminderMessage" = ${message},
          "paymentGateLocked" = ${gateVal},
          "updatedAt" = ${now}
      WHERE "id" = ${planId}
    `;
  } else {
    await prisma.$executeRaw`
      UPDATE "MonthlyBillingPlan"
      SET "reminderSentAt" = ${now},
          "reminderMessage" = ${message},
          "updatedAt" = ${now}
      WHERE "id" = ${planId}
    `;
  }
  const rows = await prisma.$queryRaw<MonthlyBillingPlanRow[]>`
    SELECT * FROM "MonthlyBillingPlan" WHERE "id" = ${planId} LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function setBillingCollaborationLock(
  planId: string,
  locked: boolean
): Promise<MonthlyBillingPlanRow | null> {
  await ensurePaymentSchema();
  const now = new Date().toISOString();
  const gateVal = locked ? 1 : 0;
  await prisma.$executeRaw`
    UPDATE "MonthlyBillingPlan"
    SET "paymentGateLocked" = ${gateVal},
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
  bankSlipExpiresAt?: string | null;
}): Promise<PaymentTransactionRow> {
  await ensurePaymentSchema();
  const id = crypto.randomUUID();
  const orderRef = `VC-PAY-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const now = new Date().toISOString();

  await prisma.$executeRaw`
    INSERT INTO "PaymentTransaction" ("id", "orderRef", "clientId", "purpose", "targetId", "itemLabel", "provider", "amountUsd", "currency", "status", "externalRef", "payslipPath", "bankSlipPath", "bankSlipName", "bankSlipUploadedAt", "bankSlipExpiresAt", "createdAt", "paidAt", "updatedAt")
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
      ${null},
      ${null},
      ${null},
      ${input.bankSlipExpiresAt ?? null},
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

export async function attachBankTransferSlip(input: {
  orderRef: string;
  clientId: string;
  bankSlipPath: string;
  bankSlipName: string;
  externalRef: string;
}): Promise<{ ok: true; transaction: PaymentTransactionRow } | { ok: false; error: string }> {
  await ensurePaymentSchema();
  const existing = await getPaymentTransactionByOrderRef(input.orderRef);
  if (!existing || existing.clientId !== input.clientId || !isManualTransferProvider(existing.provider)) {
    return { ok: false, error: "Manual transfer payment session not found." };
  }
  const methodName = getManualProviderDisplayName(existing.provider);
  const windowLabel = existing.provider === "BANK_DEPOSIT" ? "4-day" : "45-minute";
  if (existing.status === "PAID") {
    return { ok: false, error: "This payment has already been settled." };
  }
  if (existing.status === "FAILED") {
    return { ok: false, error: `This ${methodName} session expired or was declined. Start a new attempt.` };
  }
  if (existing.bankSlipExpiresAt && new Date(existing.bankSlipExpiresAt).getTime() < Date.now()) {
    await prisma.$executeRaw`
      UPDATE "PaymentTransaction"
      SET "status" = ${"FAILED"},
          "updatedAt" = ${new Date().toISOString()}
      WHERE "orderRef" = ${input.orderRef} AND "status" = ${"PENDING"}
    `;
    return {
      ok: false,
      error: `The ${windowLabel} ${methodName.toLowerCase()} upload window has expired. Please start a new ${methodName} attempt.`,
    };
  }

  const now = new Date().toISOString();
  await prisma.$executeRaw`
    UPDATE "PaymentTransaction"
    SET "status" = ${"PENDING_APPROVAL"},
        "bankSlipPath" = ${input.bankSlipPath},
        "bankSlipName" = ${input.bankSlipName},
        "bankSlipUploadedAt" = ${now},
        "externalRef" = ${input.externalRef},
        "updatedAt" = ${now}
    WHERE "orderRef" = ${input.orderRef}
  `;

  const updated = await getPaymentTransactionByOrderRef(input.orderRef);
  return { ok: true, transaction: updated! };
}

export async function rejectBankTransferTransaction(
  orderRef: string,
  reason?: string
): Promise<PaymentTransactionRow | null> {
  await ensurePaymentSchema();
  const existing = await getPaymentTransactionByOrderRef(orderRef);
  if (!existing || existing.status === "PAID") return null;
  const now = new Date().toISOString();
  const note = reason?.trim()
    ? `${existing.externalRef || "Bank Slip"} — Rejected: ${reason.trim()}`
    : existing.externalRef || "Bank Slip Rejected by Admin";
  await prisma.$executeRaw`
    UPDATE "PaymentTransaction"
    SET "status" = ${"FAILED"},
        "externalRef" = ${note},
        "updatedAt" = ${now}
    WHERE "orderRef" = ${orderRef} AND "status" != ${"PAID"}
  `;
  return getPaymentTransactionByOrderRef(orderRef);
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

async function expireStaleBankTransferSessions(): Promise<void> {
  const now = new Date().toISOString();
  await prisma.$executeRaw`
    UPDATE "PaymentTransaction"
    SET "status" = ${"FAILED"},
        "externalRef" = COALESCE(
          "externalRef",
          CASE WHEN "provider" = 'BANK_DEPOSIT'
            THEN '4-day deposit upload window expired — no slip uploaded'
            ELSE '45-min upload window expired — no receipt uploaded'
          END
        ),
        "updatedAt" = ${now}
    WHERE "provider" IN ('BANK_TRANSFER', 'WESTERN_UNION', 'BANK_DEPOSIT')
      AND "status" = 'PENDING'
      AND "bankSlipPath" IS NULL
      AND "bankSlipExpiresAt" IS NOT NULL
      AND "bankSlipExpiresAt" < ${now}
  `;
}

export async function countFailedManualTransferAttempts(input: {
  clientId: string;
  purpose: PaymentPurpose;
  targetId: string;
  provider: ManualPaymentProvider;
  sinceIso?: string | null;
  retryOrderRef?: string | null;
}): Promise<number> {
  await ensurePaymentSchema();
  const now = new Date().toISOString();

  // If the client clicked "Try Again" right at timer expiry, finalize that expired/ending pending session cleanly
  if (input.retryOrderRef) {
    const graceBoundary = new Date(Date.now() + 5000).toISOString();
    const expiredNote =
      input.provider === "BANK_DEPOSIT"
        ? "4-day deposit upload window expired — no slip uploaded"
        : "45-min upload window expired — no receipt uploaded";
    await prisma.$executeRaw`
      UPDATE "PaymentTransaction"
      SET "status" = ${"FAILED"},
          "externalRef" = COALESCE("externalRef", ${expiredNote}),
          "updatedAt" = ${now}
      WHERE "orderRef" = ${input.retryOrderRef}
        AND "clientId" = ${input.clientId}
        AND "provider" = ${input.provider}
        AND "status" = 'PENDING'
        AND "bankSlipPath" IS NULL
        AND ("bankSlipExpiresAt" IS NULL OR "bankSlipExpiresAt" <= ${graceBoundary})
    `;
  }

  await expireStaleBankTransferSessions();

  const rows = input.sinceIso
    ? await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "PaymentTransaction"
        WHERE "clientId" = ${input.clientId}
          AND "purpose" = ${input.purpose}
          AND "targetId" = ${input.targetId}
          AND "provider" = ${input.provider}
          AND "status" = 'FAILED'
          AND "createdAt" > ${input.sinceIso}
      `
    : await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "PaymentTransaction"
        WHERE "clientId" = ${input.clientId}
          AND "purpose" = ${input.purpose}
          AND "targetId" = ${input.targetId}
          AND "provider" = ${input.provider}
          AND "status" = 'FAILED'
      `;

  return rows.length;
}

export async function listClientPaymentTransactions(
  clientId: string
): Promise<PaymentTransactionRow[]> {
  await ensurePaymentSchema();
  await expireStaleBankTransferSessions();
  return prisma.$queryRaw<PaymentTransactionRow[]>`
    SELECT * FROM "PaymentTransaction"
    WHERE "clientId" = ${clientId}
    ORDER BY "createdAt" DESC
    LIMIT 50
  `;
}

export async function listAllPaymentTransactionsForAdmin(): Promise<PaymentTransactionRow[]> {
  await ensurePaymentSchema();
  await expireStaleBankTransferSessions();
  return prisma.$queryRaw<PaymentTransactionRow[]>`
    SELECT * FROM "PaymentTransaction"
    ORDER BY "createdAt" DESC
    LIMIT 250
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
      const settledCycle = plan.currentCycleNumber;
      const planType = normalizeBillingPlanType(plan.planType);
      fullMonthlyRateUsd = plan.fullMonthlyRateUsd;

      const progression = computeNextBillingStateOnSettlement(plan);
      if (plan.currentCycleNumber === 0) {
        const initTag = isCappedInitialDeposit(plan.fullMonthlyRateUsd)
          ? `$${INITIAL_DEPOSIT_CAP_USD} Cap`
          : "5%";
        cycleLabel =
          planType === "TASK_BASED"
            ? `Initial Pipeline Deposit (${initTag} — Task Start)`
            : planType === "WEEKLY"
              ? `Initial Pipeline Deposit (${initTag} — Week 1 Start)`
              : `Initial Pipeline Deposit (${initTag} — Month 1 Start)`;
      } else {
        cycleLabel = getCycleDueDetails(plan).cycleLabel;
      }
      nextDueDate = progression.nextDueDate;
      await prisma.$executeRaw`
        UPDATE "MonthlyBillingPlan"
        SET "currentCycleNumber" = ${progression.nextCycleNumber},
            "nextDueDate" = ${progression.nextDueDate},
            "status" = ${progression.nextStatus},
            "lastPaidAt" = ${now},
            "reminderSentAt" = ${null},
            "reminderMessage" = ${null},
            "paymentGateLocked" = ${0},
            "updatedAt" = ${now}
        WHERE "id" = ${plan.id}
      `;

      // Mark settled cycle invoice PAID and auto-generate + email the next cycle invoice (if not completed)
      await markPlanCycleInvoicePaid(plan, settledCycle, orderRef);
      const reloadedPlan = await getMonthlyBillingPlanByPipelineId(pipe.id);
      if (reloadedPlan && progression.nextStatus !== "COMPLETED") {
        await ensureCycleInvoiceForPlan(reloadedPlan, { emailOnCreate: true });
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

      // Inform the assigned engineer of engagement activation WITHOUT disclosing client commercial pricing
      if (existing.purpose === "STAFF_ONBOARDING") {
        const engContact = await lookupEngineerNotificationContact(pipe.talentId);
        if (engContact?.email) {
          try {
            await dispatchEmail({
              toEmail: engContact.email,
              subject: `Engagement Activated (${pipe.talent.profileCode}) — Welcome Aboard`,
              bodyText: `Hello ${engContact.name},\n\nOnboarding for your placement (${pipe.talent.profileCode} — ${pipe.talent.roleTitle}) has been finalized. You are now active on the engagement and can collaborate & receive tasks inside your Engineer Portal (/engineer).\n\nVia Codos Delivery Team`,
              relatedEntity: `ProfileRequest:${pipe.id}`,
            });
          } catch (emailErr) {
            console.error("Engineer engagement activation email warning:", emailErr);
          }
        }
        await createPortalNotifications([
          {
            recipientRole: "ENGINEER",
            recipientId: pipe.talentId,
            category: "ENGAGEMENT",
            title: `Engagement Activated (${pipe.talent.profileCode})`,
            message: `Your engagement (${pipe.talent.roleTitle}) is now active. Check Tasks & Collaboration in your Engineer Portal.`,
            linkUrl: "/engineer",
          },
        ]);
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

      const stagePayLabel =
        existing.purpose === "STAFF_ONBOARDING" ? "1st Payment" : "Monthly / Cycle Payment";
      await dispatchEmail({
        toEmail: client.email,
        ccEmail: await lookupAdminNotifyEmail(),
        subject: `${stagePayLabel} Confirmed & Payslip [${orderRef}] — ${existing.itemLabel}`,
        bodyText: `Dear ${client.name},\n\nThank you! Your ${stagePayLabel} (${cycleLabel}) of $${existing.amountUsd.toLocaleString()} ${existing.currency} via ${existing.provider} (${orderRef}) has been confirmed.\n\nYour official PDF Monthly Payslip / Settlement Statement is attached and also available in your Client Portal -> Payments tab.${
          nextDueDate
            ? `\n\nNext Recurring Payment Due Date: ${nextDueDate}`
            : ""
        }\n\nRegards,\nVia Codos (PVT) LTD`,
        attachmentPath: pdf.absolutePath,
        attachmentName: `ViaCodos-Payslip-${orderRef}.pdf`,
        relatedEntity: `PaymentTransaction:${existing.id}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: client.id,
          category: "PAYMENT",
          title: `Payment Confirmed: $${existing.amountUsd.toLocaleString()} USD (${orderRef})`,
          message: `Your ${cycleLabel} payment for ${existing.itemLabel} is confirmed. Official payslip PDF is available in Payments.${nextDueDate ? ` Next due: ${nextDueDate}.` : ""}`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "PAYMENT",
          title: `Payment Settled: $${existing.amountUsd.toLocaleString()} USD (${client.companyName})`,
          message: `${client.companyName} settled ${cycleLabel} for ${existing.itemLabel} (${orderRef} via ${existing.provider}).`,
          linkUrl: "/admin",
        },
      ]);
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

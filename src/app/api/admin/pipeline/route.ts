import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, hasAdminRole } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { dispatchEmail } from "@/lib/email";
import {
  ensureCycleInvoiceForPlan,
  getCycleDueDetails,
  listAllBillingPlansForAdmin,
  listAllInvoicesForAdmin,
  markBillingReminderSent,
  updateBillingPlanByAdmin,
} from "@/lib/payment-store";
import {
  listAllProjectTaskUnitsForAdmin,
  updateProjectTaskUnitByAdmin,
} from "@/lib/project-task-store";

const PIPELINE_ROLES = ["SUPER_ADMIN", "RECRUITER"];

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, PIPELINE_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  const [clients, requests, inquiries, rawPlans, projectUnits] = await Promise.all([
    prisma.clientUser.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.profileRequest.findMany({
      include: {
        client: { select: { id: true, name: true, email: true, companyName: true, verificationStatus: true } },
        talent: { select: { id: true, profileCode: true, roleTitle: true, domainName: true, placementStatus: true, monthlyRateUsd: true } },
        interviews: true,
        meetings: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.staffingInquiry.findMany({ orderBy: { createdAt: "desc" } }),
    listAllBillingPlansForAdmin(),
    listAllProjectTaskUnitsForAdmin(),
  ]);

  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const rawInvoices = await listAllInvoicesForAdmin();
  const billingPlans = rawPlans.map((plan) => {
    const due = getCycleDueDetails(plan);
    const c = clientMap.get(plan.clientId);
    const activeInv = rawInvoices.find(
      (i) => i.planId === plan.id && i.cycleNumber === plan.currentCycleNumber
    );
    return {
      ...plan,
      amountDueNowUsd: due.amountUsd,
      cycleLabel: due.cycleLabel,
      clientCompany: c?.companyName || "Client",
      clientEmail: c?.email || "",
      clientName: c?.name || "",
      activeInvoiceNo: activeInv?.invoiceNo ?? null,
    };
  });

  const enrichedProjectUnits = projectUnits.map((u) => {
    const c = clientMap.get(u.clientId);
    return {
      ...u,
      clientCompany: c?.companyName || "Client",
      clientEmail: c?.email || "",
    };
  });

  return NextResponse.json({
    clients,
    requests,
    inquiries,
    billingPlans,
    projectUnits: enrichedProjectUnits,
  });
}

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, PIPELINE_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { action } = body;

    if (action === "VERIFY_CLIENT") {
      const updated = await prisma.clientUser.update({
        where: { id: body.clientId },
        data: {
          verificationStatus: body.status, // VERIFIED | REJECTED
          verificationNotes: body.notes || null,
          verifiedAt: body.status === "VERIFIED" ? new Date() : null,
        },
      });
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "VERIFY_CLIENT",
        entityType: "ClientUser",
        entityId: updated.id,
        entityLabel: updated.companyName,
        summary: `Set verification status of ${updated.companyName} to ${body.status}`,
      });
      return NextResponse.json({ client: updated });
    }

    if (action === "APPROVE_PROFILE_REQUEST") {
      const pipe = await prisma.profileRequest.findUnique({
        where: { id: body.requestId },
        include: { client: true, talent: true },
      });
      if (!pipe) return NextResponse.json({ error: "Request not found." }, { status: 404 });

      const dossier = {
        profileCode: pipe.talent.profileCode,
        architectureStrengths: JSON.parse(pipe.talent.skillsJson).slice(0, 4),
        timezoneOverlap: "4–8 hours overlap with US / UK / EU / AU",
        vettingScores: {
          technicalScreening: "95/100",
          systemDesign: "93/100",
          communication: "96/100",
        },
      };

      const updated = await prisma.profileRequest.update({
        where: { id: pipe.id },
        data: {
          stage: "APPROVED",
          adminApprovalNotes: body.notes || "Approved for full anonymized dossier release and AI interview scheduling.",
          approvedAt: new Date(),
          approvedBy: session.email,
          releasedDossierJson: JSON.stringify(dossier),
        },
      });

      await dispatchEmail({
        toEmail: pipe.client.email,
        subject: `Profile Approved: ${pipe.talent.profileCode} — Via Codos Client Portal`,
        bodyText: `Dear ${pipe.client.name},\n\nYour request for Profile ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) has been approved! Log in to /portal to inspect the released dossier and schedule your AI interview.`,
        relatedEntity: `ProfileRequest:${pipe.id}`,
      });

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "APPROVE",
        entityType: "ProfileRequest",
        entityId: pipe.id,
        entityLabel: `${pipe.client.companyName} -> ${pipe.talent.profileCode}`,
        summary: `Approved full profile release for ${pipe.talent.profileCode} to ${pipe.client.companyName}`,
      });
      return NextResponse.json({ request: updated });
    }

    if (action === "UPDATE_INQUIRY_STATUS") {
      const updated = await prisma.staffingInquiry.update({
        where: { id: body.inquiryId },
        data: { status: body.status },
      });
      return NextResponse.json({ inquiry: updated });
    }

    if (action === "MARK_PLACED") {
      const pipe = await prisma.profileRequest.findUnique({ where: { id: body.requestId } });
      if (!pipe) return NextResponse.json({ error: "Request not found." }, { status: 404 });
      await prisma.profileRequest.update({ where: { id: pipe.id }, data: { stage: "HIRED" } });
      await prisma.talentProfile.update({
        where: { id: pipe.talentId },
        data: { placementStatus: "PLACED" },
      });
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "MARK_PLACED",
        entityType: "TalentProfile",
        entityId: pipe.talentId,
        entityLabel: pipe.talentId,
        summary: `Marked talent profile Placed via pipeline request ${pipe.id}`,
      });
      return NextResponse.json({ ok: true });
    }

    if (action === "UPDATE_BILLING_PLAN") {
      const updated = await updateBillingPlanByAdmin({
        planId: String(body.planId || ""),
        fullMonthlyRateUsd:
          body.fullMonthlyRateUsd !== undefined ? Number(body.fullMonthlyRateUsd) : undefined,
        initialDepositUsd:
          body.initialDepositUsd !== undefined ? Number(body.initialDepositUsd) : undefined,
        firstMonthBalanceUsd:
          body.firstMonthBalanceUsd !== undefined ? Number(body.firstMonthBalanceUsd) : undefined,
        nextDueDate: body.nextDueDate ? String(body.nextDueDate) : undefined,
        recurringDayOfMonth:
          body.recurringDayOfMonth !== undefined ? Number(body.recurringDayOfMonth) : undefined,
        currentCycleNumber:
          body.currentCycleNumber !== undefined ? Number(body.currentCycleNumber) : undefined,
        status: body.status ? String(body.status) : undefined,
      });
      if (!updated) {
        return NextResponse.json({ error: "Billing schedule not found." }, { status: 404 });
      }
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "UPDATE_BILLING_PLAN",
        entityType: "MonthlyBillingPlan",
        entityId: updated.id,
        entityLabel: updated.profileCode,
        summary: `Updated recurring date (${updated.nextDueDate}) & pricing ($${updated.fullMonthlyRateUsd}/mo, 1st mo bal $${updated.firstMonthBalanceUsd}) for ${updated.profileCode}.`,
      });
      return NextResponse.json({ plan: updated });
    }

    if (action === "NOTIFY_BILLING_DUE") {
      const planId = String(body.planId || "");
      const plans = await listAllBillingPlansForAdmin();
      const target = plans.find((p) => p.id === planId);
      if (!target) {
        return NextResponse.json({ error: "Billing schedule not found." }, { status: 404 });
      }
      const client = await prisma.clientUser.findUnique({ where: { id: target.clientId } });
      if (!client) {
        return NextResponse.json({ error: "Client not found." }, { status: 404 });
      }
      const due = getCycleDueDetails(target);
      const customNote =
        typeof body.message === "string" && body.message.trim()
          ? body.message.trim()
          : `Recurring payment reminder: $${due.amountUsd.toLocaleString()} USD (${due.cycleLabel}) for ${target.profileCode} is due on ${target.nextDueDate}. Please complete full cycle payment in Client Portal -> Payments.`;

      const updated = await markBillingReminderSent(target.id, customNote);
      const cycleInvoice = await ensureCycleInvoiceForPlan(target);

      await dispatchEmail({
        toEmail: client.email,
        ccEmail: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
        subject: `Recurring Payment Due Notification (${target.nextDueDate}) — ${target.profileCode}`,
        bodyText: `Dear ${client.name},\n\nThis is your scheduled recurring billing notice for ${target.profileCode} (${target.roleTitle}).\n\nInvoice No.: ${cycleInvoice?.invoiceNo || "Auto-Generated"}\nCycle: ${due.cycleLabel}\nDue Date: ${target.nextDueDate}\nFull Balance Amount Due: $${due.amountUsd.toLocaleString()} USD\n\nPlease review the attached official Invoice PDF and sign in to your Client Portal (/portal -> Payments tab) to settle the full due amount via PayHere, Dodo Payments, or PayPal.\n\nRegards,\nVia Codos Legal & Finance`,
        attachmentPath: cycleInvoice?.pdfPath
          ? path.join(process.cwd(), cycleInvoice.pdfPath)
          : undefined,
        attachmentName: cycleInvoice ? `${cycleInvoice.invoiceNo}.pdf` : undefined,
        relatedEntity: `MonthlyBillingPlan:${target.id}`,
      });

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "NOTIFY_BILLING_DUE",
        entityType: "MonthlyBillingPlan",
        entityId: target.id,
        entityLabel: target.profileCode,
        summary: `Sent recurring due notification ($${due.amountUsd} due ${target.nextDueDate}) to ${client.email}.`,
      });
      return NextResponse.json({ plan: updated });
    }

    if (action === "UPDATE_PROJECT_UNIT") {
      const updated = await updateProjectTaskUnitByAdmin({
        unitId: String(body.unitId || ""),
        unitPriceUsd: body.unitPriceUsd !== undefined ? Number(body.unitPriceUsd) : undefined,
        taskUnitsCount:
          body.taskUnitsCount !== undefined ? Number(body.taskUnitsCount) : undefined,
        status: body.status ? String(body.status) : undefined,
      });
      if (!updated) {
        return NextResponse.json({ error: "Project task unit not found." }, { status: 404 });
      }
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "UPDATE_PROJECT_UNIT",
        entityType: "ProjectTaskUnit",
        entityId: updated.id,
        entityLabel: updated.title,
        summary: `Updated task unit price/status (${updated.taskUnitsCount} x $${updated.unitPriceUsd} = $${updated.totalAmountUsd}, ${updated.status}).`,
      });
      return NextResponse.json({ unit: updated });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Admin pipeline error:", err);
    return NextResponse.json({ error: "Pipeline action failed." }, { status: 500 });
  }
}


import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { recordAuditLog } from "../../../next-lib/audit";
import { getClientProjectTaskUnitById } from "../../../next-lib/project-task-store";
import {
  attachExternalPaymentRef,
  countFailedManualTransferAttempts,
  createPaymentTransaction,
  ensureMonthlyBillingPlanForPipeline,
  getCycleDueDetails,
  getManualProviderDisplayName,
  isManualTransferProvider,
  listClientInvoices,
  listClientPaymentTransactions,
  MAX_MANUAL_TRANSFER_ATTEMPTS,
  syncClientBillingPlans,
  type ManualPaymentProvider,
  type PaymentProvider,
  type PaymentPurpose,
} from "../../../next-lib/payment-store";
import {
  createPayHereCheckoutPayload,
  getBankTransferDetails,
  getPaymentProvidersStatus,
  getWesternUnionDetails,
} from "../../../next-lib/payments";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import { dispatchEmail } from "../../../next-lib/email";
import { getEngineerContractForPipeline } from "../../../next-lib/legal-templates";

export async function GET() {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [providers, transactions, rawPlans, contactEmail] = await Promise.all([
    Promise.resolve(getPaymentProvidersStatus()),
    listClientPaymentTransactions(session.clientId),
    syncClientBillingPlans(session.clientId),
    lookupAdminNotifyEmail(),
  ]);
  const invoices = await listClientInvoices(session.clientId);

  const billingPlans = rawPlans.map((plan) => {
    const due = getCycleDueDetails(plan);
    const activeInv = invoices.find(
      (i) => i.planId === plan.id && i.cycleNumber === plan.currentCycleNumber
    );
    return {
      ...plan,
      planType: due.planType,
      priceConfigured: due.priceConfigured,
      paymentGateLocked: Boolean(Number(plan.paymentGateLocked ?? 0) === 1),
      amountDueNowUsd: due.amountUsd,
      cycleLabel: due.cycleLabel,
      nextPurpose: due.purpose,
      activeInvoiceNo: activeInv?.invoiceNo ?? null,
    };
  });

  return NextResponse.json({
    providers,
    bankDetails: getBankTransferDetails(),
    westernUnionDetails: getWesternUnionDetails(),
    contactEmail,
    maxManualAttempts: MAX_MANUAL_TRANSFER_ATTEMPTS,
    transactions,
    billingPlans,
    invoices,
  });
}

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "INITIATE").toUpperCase();

    const isStartManualTimer =
      action === "START_BANK_TRANSFER" ||
      action === "START_WESTERN_UNION" ||
      action === "START_BANK_DEPOSIT" ||
      action === "START_MANUAL_TRANSFER";

    if (action !== "INITIATE" && !isStartManualTimer) {
      return NextResponse.json({ error: "Unsupported payment action." }, { status: 400 });
    }

    const provider = (
      action === "START_BANK_TRANSFER"
        ? "BANK_TRANSFER"
        : action === "START_WESTERN_UNION"
          ? "WESTERN_UNION"
          : action === "START_BANK_DEPOSIT"
            ? "BANK_DEPOSIT"
            : String(body.provider || "").toUpperCase()
    ) as PaymentProvider;
    const requestedPurpose = String(body.purpose || "").toUpperCase() as PaymentPurpose;
    const targetId = String(body.targetId || "").trim();

    if (!["PAYHERE", "BANK_TRANSFER", "WESTERN_UNION", "BANK_DEPOSIT"].includes(provider)) {
      return NextResponse.json(
        {
          error:
            "Invalid payment provider. Choose PayHere, Bank Transfer, Western Union, or Bank Deposit.",
        },
        { status: 400 }
      );
    }
    if (
      !["PROJECT_TASK_UNIT", "STAFF_ONBOARDING", "STAFF_MONTH_END"].includes(requestedPurpose) ||
      !targetId
    ) {
      return NextResponse.json(
        { error: "Valid payment purpose and targetId are required." },
        { status: 400 }
      );
    }

    const providersStatus = getPaymentProvidersStatus();
    const providerCheck = providersStatus[provider];
    if (!providerCheck.configured) {
      return NextResponse.json(
        {
          error: `${provider} API credentials are not configured yet. Add ${providerCheck.missingEnv.join(", ")} to .env and restart the server.`,
          missingEnv: providerCheck.missingEnv,
        },
        { status: 400 }
      );
    }

    // Authoritative server-side full cycle/unit amount resolution
    let amountUsd = 0;
    let itemLabel = "";
    let purpose: PaymentPurpose = requestedPurpose;
    let planLastPaidAt: string | null = null;

    if (requestedPurpose === "PROJECT_TASK_UNIT") {
      const unit = await getClientProjectTaskUnitById(targetId, session.clientId);
      if (!unit) {
        return NextResponse.json({ error: "Project task unit not found." }, { status: 404 });
      }
      if (unit.paymentStatus === "PAID") {
        return NextResponse.json({ error: "This task unit is already paid." }, { status: 400 });
      }
      amountUsd = unit.totalAmountUsd;
      itemLabel = `${unit.projectName}: ${unit.title}`;
    } else {
      const pipe = await prisma.profileRequest.findUnique({
        where: { id: targetId },
        include: { talent: true },
      });
      if (!pipe || pipe.clientId !== session.clientId) {
        return NextResponse.json({ error: "Pipeline engagement not found." }, { status: 404 });
      }
      const sigs = await prisma.signatureRequest.findMany({
        where: { pipelineRequestId: pipe.id },
        select: { status: true },
      });
      const allSigned = sigs.length >= 3 && sigs.every((s) => s.status === "SIGNED");
      const engContract = await getEngineerContractForPipeline(pipe.id);
      const engineerSigned = engContract?.status === "SIGNED";
      if ((!allSigned || !engineerSigned) && pipe.stage !== "HIRED") {
        if (!allSigned) {
          return NextResponse.json(
            {
              error:
                "Steps are sequential: all 3 client agreements (Mutual NDA, Master Service Agreement, and Statement of Work) must be signed before proceeding to payment.",
            },
            { status: 400 }
          );
        }
        return NextResponse.json(
          {
            error:
              "Payment is locked until Management releases and the assigned engineer signs the Employment Agreement.",
          },
          { status: 400 }
        );
      }
      const plan = await ensureMonthlyBillingPlanForPipeline(pipe);
      const due = getCycleDueDetails(plan);
      if (!due.priceConfigured || due.amountUsd <= 0) {
        return NextResponse.json(
          {
            error:
              "Payment pricing has not been published by Via Codos Admin yet. Please wait for Admin to finalize the price and plan type after the Management Meeting.",
          },
          { status: 400 }
        );
      }
      amountUsd = due.amountUsd;
      purpose = due.purpose;
      planLastPaidAt = plan.lastPaidAt;
      itemLabel = `${due.cycleLabel} — ${plan.profileCode} (${plan.roleTitle})`;
    }

    const bankReference = String(body.bankReference || "").trim().slice(0, 120);
    const senderBank = String(body.senderBank || "").trim().slice(0, 100);
    if (action === "INITIATE" && isManualTransferProvider(provider) && bankReference.length < 3) {
      return NextResponse.json(
        { error: "Enter your Transfer / MTCN Reference No. (at least 3 characters)." },
        { status: 400 }
      );
    }

    const client = await prisma.clientUser.findUnique({ where: { id: session.clientId } });
    if (!client) {
      return NextResponse.json({ error: "Client account not found." }, { status: 404 });
    }

    if (isStartManualTimer && isManualTransferProvider(provider)) {
      const manualProvider = provider as ManualPaymentProvider;
      const contactEmail = await lookupAdminNotifyEmail();
      const retryOrderRef = typeof body.retryOrderRef === "string" ? body.retryOrderRef.trim() : null;
      const attemptsUsed = await countFailedManualTransferAttempts({
        clientId: client.id,
        purpose,
        targetId,
        provider: manualProvider,
        sinceIso: purpose === "STAFF_MONTH_END" ? planLastPaidAt : null,
        retryOrderRef,
      });

      const methodLabel = getManualProviderDisplayName(manualProvider);
      if (attemptsUsed >= MAX_MANUAL_TRANSFER_ATTEMPTS) {
        return NextResponse.json(
          {
            error: `You have reached the maximum ${MAX_MANUAL_TRANSFER_ATTEMPTS} failed attempts for ${methodLabel}. Please contact Via Codos Support at ${contactEmail}.`,
            attemptsUsed,
            maxAttempts: MAX_MANUAL_TRANSFER_ATTEMPTS,
            contactEmail,
          },
          { status: 400 }
        );
      }

      const durationMs =
        manualProvider === "BANK_DEPOSIT" ? 4 * 24 * 60 * 60 * 1000 : 45 * 60 * 1000;
      const expiresAt = new Date(Date.now() + durationMs).toISOString();
      const tx = await createPaymentTransaction({
        clientId: client.id,
        purpose,
        targetId,
        itemLabel,
        provider: manualProvider,
        amountUsd,
        currency: "USD",
        bankSlipExpiresAt: expiresAt,
      });

      return NextResponse.json({
        provider: manualProvider,
        mode: "BANK_TRANSFER_TIMER",
        orderRef: tx.orderRef,
        amountUsd,
        itemLabel,
        expiresAt,
        durationDays: manualProvider === "BANK_DEPOSIT" ? 4 : undefined,
        attemptNumber: attemptsUsed + 1,
        attemptsUsed,
        maxAttempts: MAX_MANUAL_TRANSFER_ATTEMPTS,
        contactEmail,
        bankDetails: getBankTransferDetails(),
        westernUnionDetails: getWesternUnionDetails(),
      });
    }

    const tx = await createPaymentTransaction({
      clientId: client.id,
      purpose,
      targetId,
      itemLabel,
      provider,
      amountUsd,
      currency: "USD",
    });

    if (isManualTransferProvider(provider)) {
      const refNote = senderBank ? `${bankReference} (${senderBank})` : bankReference;
      const methodLabel = getManualProviderDisplayName(provider);
      await attachExternalPaymentRef(tx.orderRef, refNote);

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "CLIENT",
        action:
          provider === "WESTERN_UNION"
            ? "WESTERN_UNION_SUBMITTED"
            : provider === "BANK_DEPOSIT"
              ? "BANK_DEPOSIT_SUBMITTED"
              : "BANK_TRANSFER_SUBMITTED",
        entityType: "PaymentTransaction",
        entityId: tx.id,
        entityLabel: `${tx.orderRef} (${provider})`,
        summary: `${client.companyName} submitted ${methodLabel} reference "${refNote}" for $${amountUsd} USD (${itemLabel}).`,
      });

      try {
        await dispatchEmail({
          toEmail: await lookupAdminNotifyEmail(),
          ccEmail: client.email,
          subject: `${methodLabel} Reference Submitted [${tx.orderRef}] — $${amountUsd} USD`,
          bodyText: `Hello Via Codos Finance,\n\n${client.companyName} (${client.email}) has submitted a ${methodLabel} payment awaiting verification.\n\nOrder Reference: ${tx.orderRef}\nItem: ${itemLabel}\nAmount: $${amountUsd.toLocaleString()} USD\nTransfer Reference: ${refNote}\n\nVerify and approve this transfer in Admin Panel -> Payments & Billing to mark paid and unlock client tasks.\n\nRegards,\nVia Codos Platform`,
          relatedEntity: `PaymentTransaction:${tx.id}`,
        });
      } catch (emailErr) {
        console.error("Manual transfer notification email warning:", emailErr);
      }

      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "PAYMENT",
          title: `${methodLabel} Submitted: $${amountUsd.toLocaleString()} USD (${client.companyName})`,
          message: `${client.companyName} submitted Ref "${refNote}" (${tx.orderRef}). Review & Approve in Payments & Billing.`,
          linkUrl: "/admin",
        },
        {
          recipientRole: "CLIENT",
          recipientId: client.id,
          category: "PAYMENT",
          title: `${methodLabel} Pending Verification (${tx.orderRef})`,
          message: `Reference "${refNote}" received for $${amountUsd.toLocaleString()} USD. Via Codos Admin will verify and confirm your settlement shortly.`,
          linkUrl: "/portal",
        },
      ]);

      return NextResponse.json({
        provider,
        mode: "MANUAL_VERIFICATION",
        orderRef: tx.orderRef,
        message: `${methodLabel} reference "${refNote}" (${tx.orderRef}) submitted! Admin will verify receipt and confirm your settlement.`,
      });
    }

    const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    const reqOriginHeader = req.headers.get("origin")?.trim().replace(/\/+$/, "");
    const resolvedSiteBaseUrl = fwdHost
      ? `${fwdProto}://${fwdHost}`
      : reqOriginHeader && /^https?:\/\//i.test(reqOriginHeader)
        ? reqOriginHeader
        : req.nextUrl?.origin || undefined;

    const payhere = createPayHereCheckoutPayload({
      orderRef: tx.orderRef,
      amountUsd,
      currency: "USD",
      itemTitle: itemLabel,
      customerName: client.name,
      customerEmail: client.email,
      customerPhone: client.phone,
      customerCompany: client.companyName,
      customerCountry: client.companyCountry,
      siteBaseUrl: resolvedSiteBaseUrl,
    });

    return NextResponse.json({
      provider: "PAYHERE",
      mode: "FORM_POST",
      orderRef: tx.orderRef,
      actionUrl: payhere.actionUrl,
      fields: payhere.fields,
    });
  } catch (err) {
    console.error("Payment initiation error:", err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to initialize payment gateway.",
      },
      { status: 500 }
    );
  }
}

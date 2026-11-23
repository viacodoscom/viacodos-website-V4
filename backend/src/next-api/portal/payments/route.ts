import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { recordAuditLog } from "../../../next-lib/audit";
import { getClientProjectTaskUnitById } from "../../../next-lib/project-task-store";
import {
  attachExternalPaymentRef,
  createPaymentTransaction,
  ensureMonthlyBillingPlanForPipeline,
  getCycleDueDetails,
  getPaymentTransactionByOrderRef,
  listClientInvoices,
  listClientPaymentTransactions,
  markPaymentTransactionPaid,
  syncClientBillingPlans,
  type PaymentProvider,
  type PaymentPurpose,
} from "../../../next-lib/payment-store";
import {
  capturePayPalOrder,
  createDodoCheckoutSession,
  createPayHereCheckoutPayload,
  createPayPalOrder,
  getBankTransferDetails,
  getPaymentProvidersStatus,
} from "../../../next-lib/payments";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import { dispatchEmail } from "../../../next-lib/email";
import { getEngineerContractForPipeline } from "../../../next-lib/legal-templates";

export async function GET() {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [providers, transactions, rawPlans] = await Promise.all([
    Promise.resolve(getPaymentProvidersStatus()),
    listClientPaymentTransactions(session.clientId),
    syncClientBillingPlans(session.clientId),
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

    if (action === "CAPTURE_PAYPAL") {
      const orderRef = String(body.orderRef || "").trim();
      const paypalOrderId = String(body.paypalOrderId || "").trim();
      if (!orderRef || !paypalOrderId) {
        return NextResponse.json(
          { error: "orderRef and paypalOrderId are required." },
          { status: 400 }
        );
      }

      const tx = await getPaymentTransactionByOrderRef(orderRef);
      if (!tx || tx.clientId !== session.clientId) {
        return NextResponse.json({ error: "Payment transaction not found." }, { status: 404 });
      }
      if (tx.status === "PAID") {
        return NextResponse.json({ ok: true, transaction: tx });
      }

      const captured = await capturePayPalOrder(paypalOrderId);
      if (captured.status !== "COMPLETED") {
        return NextResponse.json(
          { error: `PayPal order status is ${captured.status}, not COMPLETED.` },
          { status: 400 }
        );
      }

      const updated = await markPaymentTransactionPaid(
        orderRef,
        captured.captureId || paypalOrderId
      );

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "CLIENT",
        action: "PAYMENT_CAPTURED",
        entityType: "PaymentTransaction",
        entityId: tx.id,
        entityLabel: `${orderRef} (PAYPAL)`,
        summary: `PayPal payment of $${tx.amountUsd} USD captured for ${tx.itemLabel}; monthly payslip issued.`,
      });

      return NextResponse.json({ ok: true, transaction: updated });
    }

    if (action !== "INITIATE" && action !== "START_BANK_TRANSFER") {
      return NextResponse.json({ error: "Unsupported payment action." }, { status: 400 });
    }

    const provider = (
      action === "START_BANK_TRANSFER"
        ? "BANK_TRANSFER"
        : String(body.provider || "").toUpperCase()
    ) as PaymentProvider;
    const requestedPurpose = String(body.purpose || "").toUpperCase() as PaymentPurpose;
    const targetId = String(body.targetId || "").trim();

    if (!["PAYHERE", "DODO", "PAYPAL", "BANK_TRANSFER"].includes(provider)) {
      return NextResponse.json(
        { error: "Invalid payment provider. Choose PayHere, Dodo Payments, PayPal, or Bank Transfer." },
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
      itemLabel = `${due.cycleLabel} — ${plan.profileCode} (${plan.roleTitle})`;
    }

    const bankReference = String(body.bankReference || "").trim().slice(0, 120);
    const senderBank = String(body.senderBank || "").trim().slice(0, 100);
    if (action === "INITIATE" && provider === "BANK_TRANSFER" && bankReference.length < 3) {
      return NextResponse.json(
        { error: "Enter your Bank Transfer Reference / Receipt No. (at least 3 characters)." },
        { status: 400 }
      );
    }

    const client = await prisma.clientUser.findUnique({ where: { id: session.clientId } });
    if (!client) {
      return NextResponse.json({ error: "Client account not found." }, { status: 404 });
    }

    if (action === "START_BANK_TRANSFER") {
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const tx = await createPaymentTransaction({
        clientId: client.id,
        purpose,
        targetId,
        itemLabel,
        provider: "BANK_TRANSFER",
        amountUsd,
        currency: "USD",
        bankSlipExpiresAt: expiresAt,
      });

      return NextResponse.json({
        provider: "BANK_TRANSFER",
        mode: "BANK_TRANSFER_TIMER",
        orderRef: tx.orderRef,
        amountUsd,
        itemLabel,
        expiresAt,
        bankDetails: getBankTransferDetails(),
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

    if (provider === "BANK_TRANSFER") {
      const refNote = senderBank ? `${bankReference} (${senderBank})` : bankReference;
      await attachExternalPaymentRef(tx.orderRef, refNote);

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "CLIENT",
        action: "BANK_TRANSFER_SUBMITTED",
        entityType: "PaymentTransaction",
        entityId: tx.id,
        entityLabel: `${tx.orderRef} (BANK_TRANSFER)`,
        summary: `${client.companyName} submitted bank transfer reference "${refNote}" for $${amountUsd} USD (${itemLabel}).`,
      });

      try {
        await dispatchEmail({
          toEmail: await lookupAdminNotifyEmail(),
          ccEmail: client.email,
          subject: `Bank Transfer Reference Submitted [${tx.orderRef}] — $${amountUsd} USD`,
          bodyText: `Hello Via Codos Finance,\n\n${client.companyName} (${client.email}) has submitted a Bank Transfer payment awaiting verification.\n\nOrder Reference: ${tx.orderRef}\nItem: ${itemLabel}\nAmount: $${amountUsd.toLocaleString()} USD\nTransfer Reference: ${refNote}\n\nVerify and approve this transfer in Admin Panel -> Payments & Billing to mark paid and unlock client tasks.\n\nRegards,\nVia Codos Platform`,
          relatedEntity: `PaymentTransaction:${tx.id}`,
        });
      } catch (emailErr) {
        console.error("Bank transfer notification email warning:", emailErr);
      }

      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "PAYMENT",
          title: `Bank Transfer Submitted: $${amountUsd.toLocaleString()} USD (${client.companyName})`,
          message: `${client.companyName} submitted Ref "${refNote}" (${tx.orderRef}). Review & Approve in Payments & Billing.`,
          linkUrl: "/admin",
        },
        {
          recipientRole: "CLIENT",
          recipientId: client.id,
          category: "PAYMENT",
          title: `Bank Transfer Pending Verification (${tx.orderRef})`,
          message: `Reference "${refNote}" received for $${amountUsd.toLocaleString()} USD. Via Codos Admin will verify and confirm your settlement shortly.`,
          linkUrl: "/portal",
        },
      ]);

      return NextResponse.json({
        provider: "BANK_TRANSFER",
        mode: "MANUAL_VERIFICATION",
        orderRef: tx.orderRef,
        message: `Bank transfer reference "${refNote}" (${tx.orderRef}) submitted! Admin will verify receipt and confirm your settlement.`,
      });
    }

    if (provider === "PAYHERE") {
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
      });

      return NextResponse.json({
        provider: "PAYHERE",
        mode: "FORM_POST",
        orderRef: tx.orderRef,
        actionUrl: payhere.actionUrl,
        fields: payhere.fields,
      });
    }

    if (provider === "DODO") {
      const dodo = await createDodoCheckoutSession({
        orderRef: tx.orderRef,
        amountUsd,
        currency: "USD",
        itemTitle: itemLabel,
        customerName: client.name,
        customerEmail: client.email,
        purpose,
        targetId,
      });
      await attachExternalPaymentRef(tx.orderRef, dodo.sessionId);

      return NextResponse.json({
        provider: "DODO",
        mode: "REDIRECT",
        orderRef: tx.orderRef,
        checkoutUrl: dodo.checkoutUrl,
      });
    }

    const paypal = await createPayPalOrder({
      orderRef: tx.orderRef,
      amountUsd,
      currency: "USD",
      itemTitle: itemLabel,
    });
    await attachExternalPaymentRef(tx.orderRef, paypal.orderId);

    return NextResponse.json({
      provider: "PAYPAL",
      mode: "REDIRECT",
      orderRef: tx.orderRef,
      checkoutUrl: paypal.approveUrl,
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

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { getClientProjectTaskUnitById } from "@/lib/project-task-store";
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
} from "@/lib/payment-store";
import {
  capturePayPalOrder,
  createDodoCheckoutSession,
  createPayHereCheckoutPayload,
  createPayPalOrder,
  getPaymentProvidersStatus,
} from "@/lib/payments";
import { getEngineerContractForPipeline } from "@/lib/legal-templates";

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
      amountDueNowUsd: due.amountUsd,
      cycleLabel: due.cycleLabel,
      nextPurpose: due.purpose,
      activeInvoiceNo: activeInv?.invoiceNo ?? null,
    };
  });

  return NextResponse.json({ providers, transactions, billingPlans, invoices });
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

    if (action !== "INITIATE") {
      return NextResponse.json({ error: "Unsupported payment action." }, { status: 400 });
    }

    const provider = String(body.provider || "").toUpperCase() as PaymentProvider;
    const requestedPurpose = String(body.purpose || "").toUpperCase() as PaymentPurpose;
    const targetId = String(body.targetId || "").trim();

    if (!["PAYHERE", "DODO", "PAYPAL"].includes(provider)) {
      return NextResponse.json(
        { error: "Invalid payment provider. Choose PayHere, Dodo Payments, or PayPal." },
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
      amountUsd = due.amountUsd;
      purpose = due.purpose;
      itemLabel = `${due.cycleLabel} — ${plan.profileCode} (${plan.roleTitle})`;
    }

    const client = await prisma.clientUser.findUnique({ where: { id: session.clientId } });
    if (!client) {
      return NextResponse.json({ error: "Client account not found." }, { status: 404 });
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

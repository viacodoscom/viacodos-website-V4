import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { recordAuditLog } from "../../../../next-lib/audit";
import {
  getPaymentTransactionByOrderRef,
  markPaymentTransactionFailed,
  markPaymentTransactionPaid,
} from "../../../../next-lib/payment-store";
import { verifyDodoWebhookSignature } from "../../../../next-lib/payments";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const sig = req.headers.get("webhook-signature");
    const msgId = req.headers.get("webhook-id");
    const msgTs = req.headers.get("webhook-timestamp");

    if (!verifyDodoWebhookSignature(rawBody, sig, msgId, msgTs)) {
      return NextResponse.json({ error: "Invalid Dodo Payments webhook signature." }, { status: 403 });
    }

    const payload = JSON.parse(rawBody) as {
      type?: string;
      data?: {
        payment_id?: string;
        session_id?: string;
        status?: string;
        metadata?: { orderRef?: string };
      };
    };

    const orderRef = payload.data?.metadata?.orderRef || "";
    if (!orderRef) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const tx = await getPaymentTransactionByOrderRef(orderRef);
    if (!tx) {
      return NextResponse.json({ error: "Order reference not found." }, { status: 404 });
    }

    const eventType = String(payload.type || "").toLowerCase();
    const status = String(payload.data?.status || "").toLowerCase();

    if (eventType.includes("succeeded") || eventType.includes("completed") || status === "succeeded") {
      const extRef = payload.data?.payment_id || payload.data?.session_id || orderRef;
      await markPaymentTransactionPaid(orderRef, extRef);
      await recordAuditLog({
        actorEmail: "dodo-webhook",
        actorRole: "PAYMENT_WEBHOOK",
        action: "DODO_CONFIRMED",
        entityType: "PaymentTransaction",
        entityId: tx.id,
        entityLabel: orderRef,
        summary: `Dodo Payments webhook confirmed (${extRef}).`,
      });
    } else if (eventType.includes("failed") || status === "failed") {
      await markPaymentTransactionFailed(orderRef);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Dodo webhook error:", err);
    return NextResponse.json({ error: "Dodo webhook processing failed." }, { status: 500 });
  }
}


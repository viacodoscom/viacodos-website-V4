import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { recordAuditLog } from "../../../../next-lib/audit";
import {
  getPaymentTransactionByOrderRef,
  markPaymentTransactionFailed,
  markPaymentTransactionPaid,
} from "../../../../next-lib/payment-store";
import { verifyPayHereNotifySignature } from "../../../../next-lib/payments";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const merchantId = String(formData.get("merchant_id") || "");
    const orderId = String(formData.get("order_id") || "");
    const paymentId = String(formData.get("payment_id") || "");
    const payhereAmount = String(formData.get("payhere_amount") || "");
    const payhereCurrency = String(formData.get("payhere_currency") || "");
    const statusCode = String(formData.get("status_code") || "");
    const md5sig = String(formData.get("md5sig") || "");

    const valid = verifyPayHereNotifySignature({
      merchantId,
      orderId,
      payhereAmount,
      payhereCurrency,
      statusCode,
      md5sig,
    });

    if (!valid) {
      return NextResponse.json({ error: "Invalid PayHere signature." }, { status: 403 });
    }

    const tx = await getPaymentTransactionByOrderRef(orderId);
    if (!tx) {
      return NextResponse.json({ error: "Order reference not found." }, { status: 404 });
    }

    if (statusCode === "2") {
      await markPaymentTransactionPaid(orderId, paymentId || orderId);
      await recordAuditLog({
        actorEmail: "payhere-ipn",
        actorRole: "PAYMENT_WEBHOOK",
        action: "PAYHERE_CONFIRMED",
        entityType: "PaymentTransaction",
        entityId: tx.id,
        entityLabel: orderId,
        summary: `PayHere IPN confirmed payment ${paymentId} (${payhereAmount} ${payhereCurrency}).`,
      });
    } else if (statusCode === "-1" || statusCode === "-2" || statusCode === "-3") {
      await markPaymentTransactionFailed(orderId);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PayHere notify error:", err);
    return NextResponse.json({ error: "PayHere notify processing failed." }, { status: 500 });
  }
}


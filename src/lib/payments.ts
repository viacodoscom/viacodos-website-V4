import crypto from "node:crypto";
import type { PaymentProvider } from "@/lib/payment-store";

export interface ProviderStatus {
  configured: boolean;
  mode: string;
  missingEnv: string[];
}

export function getSiteBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export function getPaymentProvidersStatus(): Record<PaymentProvider, ProviderStatus> {
  const payhereMissing: string[] = [];
  if (!process.env.PAYHERE_MERCHANT_ID) payhereMissing.push("PAYHERE_MERCHANT_ID");
  if (!process.env.PAYHERE_MERCHANT_SECRET) payhereMissing.push("PAYHERE_MERCHANT_SECRET");

  const dodoMissing: string[] = [];
  if (!process.env.DODO_PAYMENTS_API_KEY) dodoMissing.push("DODO_PAYMENTS_API_KEY");

  const paypalMissing: string[] = [];
  if (!process.env.PAYPAL_CLIENT_ID) paypalMissing.push("PAYPAL_CLIENT_ID");
  if (!process.env.PAYPAL_CLIENT_SECRET) paypalMissing.push("PAYPAL_CLIENT_SECRET");

  return {
    PAYHERE: {
      configured: payhereMissing.length === 0,
      mode: process.env.PAYHERE_SANDBOX === "false" ? "live" : "sandbox",
      missingEnv: payhereMissing,
    },
    DODO: {
      configured: dodoMissing.length === 0,
      mode: process.env.DODO_PAYMENTS_ENV === "live_mode" ? "live" : "test_mode",
      missingEnv: dodoMissing,
    },
    PAYPAL: {
      configured: paypalMissing.length === 0,
      mode: process.env.PAYPAL_MODE === "live" ? "live" : "sandbox",
      missingEnv: paypalMissing,
    },
    BANK_TRANSFER: {
      configured: true,
      mode: "direct_transfer",
      missingEnv: [],
    },
  };
}

export function getBankTransferDetails() {
  return {
    beneficiaryName: process.env.BANK_TRANSFER_ACCOUNT_NAME || "Via Codos (Pvt) Ltd",
    bankName: process.env.BANK_TRANSFER_BANK_NAME || "Contact Via Codos Finance / Configured Bank",
    accountNumber: process.env.BANK_TRANSFER_ACCOUNT_NO || "Available via info@viacodos.com",
    swiftCode: process.env.BANK_TRANSFER_SWIFT || "Configured via .env (BANK_TRANSFER_SWIFT)",
    branchName: process.env.BANK_TRANSFER_BRANCH || "Galle / Sri Lanka",
    instructions:
      process.env.BANK_TRANSFER_INSTRUCTIONS ||
      "Include your Profile Code & Order Reference in the transfer remarks, then submit your bank receipt/reference number below for Admin verification.",
  };
}

function md5Upper(input: string): string {
  return crypto.createHash("md5").update(input, "utf8").digest("hex").toUpperCase();
}

// ============================================================================
// 1. PAYHERE CHECKOUT & IPN SIGNATURE HELPERS
// ============================================================================
export function createPayHereCheckoutPayload(params: {
  orderRef: string;
  amountUsd: number;
  currency?: string;
  itemTitle: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string | null;
  customerCompany?: string | null;
  customerCountry?: string | null;
}): {
  actionUrl: string;
  fields: Record<string, string>;
} {
  const merchantId = process.env.PAYHERE_MERCHANT_ID || "";
  const merchantSecret = process.env.PAYHERE_MERCHANT_SECRET || "";
  if (!merchantId || !merchantSecret) {
    throw new Error(
      "PayHere API credentials are not configured in .env (PAYHERE_MERCHANT_ID, PAYHERE_MERCHANT_SECRET)."
    );
  }

  const sandbox = process.env.PAYHERE_SANDBOX !== "false";
  const actionUrl = sandbox
    ? "https://sandbox.payhere.lk/pay/checkout"
    : "https://www.payhere.lk/pay/checkout";

  const currency = (params.currency || "USD").toUpperCase();
  const amountFormatted = Number(params.amountUsd).toFixed(2);
  const hashedSecret = md5Upper(merchantSecret);
  const hash = md5Upper(
    `${merchantId}${params.orderRef}${amountFormatted}${currency}${hashedSecret}`
  );

  const nameParts = params.customerName.trim().split(/\s+/);
  const firstName = nameParts[0] || "Client";
  const lastName = nameParts.slice(1).join(" ") || "Representative";
  const baseUrl = getSiteBaseUrl();

  return {
    actionUrl,
    fields: {
      merchant_id: merchantId,
      return_url: `${baseUrl}/portal?payment=success&provider=PAYHERE&vcOrder=${encodeURIComponent(params.orderRef)}`,
      cancel_url: `${baseUrl}/portal?payment=cancelled&provider=PAYHERE&vcOrder=${encodeURIComponent(params.orderRef)}`,
      notify_url: `${baseUrl}/api/payments/payhere/notify`,
      order_id: params.orderRef,
      items: params.itemTitle.slice(0, 120),
      currency,
      amount: amountFormatted,
      first_name: firstName,
      last_name: lastName,
      email: params.customerEmail,
      phone: params.customerPhone || "+94000000000",
      address: params.customerCompany || "Client Portal Billing",
      city: "Colombo",
      country: params.customerCountry || "Sri Lanka",
      hash,
    },
  };
}

export function verifyPayHereNotifySignature(params: {
  merchantId: string;
  orderId: string;
  payhereAmount: string;
  payhereCurrency: string;
  statusCode: string;
  md5sig: string;
}): boolean {
  const configuredMerchantId = process.env.PAYHERE_MERCHANT_ID || "";
  const merchantSecret = process.env.PAYHERE_MERCHANT_SECRET || "";
  if (!configuredMerchantId || !merchantSecret) return false;
  if (params.merchantId !== configuredMerchantId) return false;

  const expected = md5Upper(
    `${params.merchantId}${params.orderId}${params.payhereAmount}${params.payhereCurrency}${params.statusCode}${md5Upper(merchantSecret)}`
  );
  return expected === String(params.md5sig || "").toUpperCase();
}

// ============================================================================
// 2. DODO PAYMENTS CHECKOUT SESSION & WEBHOOK HELPERS
// ============================================================================
export async function createDodoCheckoutSession(params: {
  orderRef: string;
  amountUsd: number;
  currency?: string;
  itemTitle: string;
  customerName: string;
  customerEmail: string;
  purpose: string;
  targetId: string;
}): Promise<{ checkoutUrl: string; sessionId: string }> {
  const apiKey = process.env.DODO_PAYMENTS_API_KEY || "";
  if (!apiKey) {
    throw new Error(
      "Dodo Payments API key is not configured in .env (DODO_PAYMENTS_API_KEY)."
    );
  }

  const isLive = process.env.DODO_PAYMENTS_ENV === "live_mode";
  const apiBase = isLive ? "https://live.dodopayments.com" : "https://test.dodopayments.com";
  const baseUrl = getSiteBaseUrl();
  const amountCents = Math.round(Number(params.amountUsd) * 100);
  const productId = process.env.DODO_PAYMENTS_PRODUCT_ID || "";

  const checkoutBody: Record<string, unknown> = {
    customer: {
      email: params.customerEmail,
      name: params.customerName,
    },
    billing_currency: (params.currency || "USD").toUpperCase(),
    return_url: `${baseUrl}/portal?payment=success&provider=DODO&vcOrder=${encodeURIComponent(params.orderRef)}`,
    metadata: {
      orderRef: params.orderRef,
      purpose: params.purpose,
      targetId: params.targetId,
    },
  };

  if (productId) {
    checkoutBody.product_cart = [
      {
        product_id: productId,
        quantity: 1,
        amount: amountCents,
      },
    ];
  } else {
    checkoutBody.product_cart = [
      {
        name: params.itemTitle.slice(0, 120),
        amount: amountCents,
        quantity: 1,
      },
    ];
  }

  const res = await fetch(`${apiBase}/checkouts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(checkoutBody),
  });

  const data = (await res.json().catch(() => ({}))) as {
    checkout_url?: string;
    url?: string;
    session_id?: string;
    id?: string;
    message?: string;
    error?: string;
  };

  const checkoutUrl = data.checkout_url || data.url;
  const sessionId = data.session_id || data.id || params.orderRef;
  if (!res.ok || !checkoutUrl) {
    throw new Error(
      data.message || data.error || `Dodo Payments API error (HTTP ${res.status}).`
    );
  }

  return { checkoutUrl, sessionId };
}

export function verifyDodoWebhookSignature(
  rawBody: string,
  webhookSignatureHeader: string | null,
  webhookIdHeader: string | null,
  webhookTimestampHeader: string | null
): boolean {
  const secret = process.env.DODO_PAYMENTS_WEBHOOK_SECRET || "";
  if (!secret) return false;
  if (!webhookSignatureHeader) return false;

  // Support Standard Webhooks format (`v1,<base64>`) or direct HMAC-SHA256 hex digest
  const cleanSecret = secret.startsWith("whsec_")
    ? Buffer.from(secret.slice(6), "base64")
    : Buffer.from(secret, "utf8");

  if (webhookIdHeader && webhookTimestampHeader) {
    const signedPayload = `${webhookIdHeader}.${webhookTimestampHeader}.${rawBody}`;
    const expectedBase64 = crypto
      .createHmac("sha256", cleanSecret)
      .update(signedPayload, "utf8")
      .digest("base64");
    const parts = webhookSignatureHeader.split(/\s+/);
    return parts.some((p) => {
      const sigVal = p.startsWith("v1,") ? p.slice(3) : p;
      return sigVal === expectedBase64;
    });
  }

  const expectedHex = crypto
    .createHmac("sha256", cleanSecret)
    .update(rawBody, "utf8")
    .digest("hex");
  return expectedHex.toLowerCase() === webhookSignatureHeader.trim().toLowerCase();
}

// ============================================================================
// 3. PAYPAL REST v2 ORDERS & CAPTURE HELPERS
// ============================================================================
function getPayPalApiBase(): string {
  return process.env.PAYPAL_MODE === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

async function getPayPalAccessToken(): Promise<string> {
  const clientId = process.env.PAYPAL_CLIENT_ID || "";
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET || "";
  if (!clientId || !clientSecret) {
    throw new Error(
      "PayPal API credentials are not configured in .env (PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET)."
    );
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetch(`${getPayPalApiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || "Failed to authenticate with PayPal OAuth API.");
  }
  return data.access_token;
}

export async function createPayPalOrder(params: {
  orderRef: string;
  amountUsd: number;
  currency?: string;
  itemTitle: string;
}): Promise<{ orderId: string; approveUrl: string }> {
  const token = await getPayPalAccessToken();
  const baseUrl = getSiteBaseUrl();
  const currency = (params.currency || "USD").toUpperCase();

  const res = await fetch(`${getPayPalApiBase()}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: params.orderRef,
          description: params.itemTitle.slice(0, 120),
          amount: {
            currency_code: currency,
            value: Number(params.amountUsd).toFixed(2),
          },
        },
      ],
      application_context: {
        brand_name: "Via Codos (PVT) LTD",
        user_action: "PAY_NOW",
        return_url: `${baseUrl}/portal?payment=paypal-return&provider=PAYPAL&vcOrder=${encodeURIComponent(params.orderRef)}`,
        cancel_url: `${baseUrl}/portal?payment=cancelled&provider=PAYPAL&vcOrder=${encodeURIComponent(params.orderRef)}`,
      },
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    links?: Array<{ rel?: string; href?: string }>;
    message?: string;
  };
  const approveUrl = data.links?.find((l) => l.rel === "approve" || l.rel === "payer-action")?.href;
  if (!res.ok || !data.id || !approveUrl) {
    throw new Error(data.message || `PayPal order creation failed (HTTP ${res.status}).`);
  }

  return { orderId: data.id, approveUrl };
}

export async function capturePayPalOrder(paypalOrderId: string): Promise<{
  status: string;
  captureId: string | null;
}> {
  const token = await getPayPalAccessToken();
  const res = await fetch(
    `${getPayPalApiBase()}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    }
  );

  const data = (await res.json().catch(() => ({}))) as {
    status?: string;
    purchase_units?: Array<{
      payments?: { captures?: Array<{ id?: string; status?: string }> };
    }>;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(data.message || `PayPal capture failed (HTTP ${res.status}).`);
  }

  const capture = data.purchase_units?.[0]?.payments?.captures?.[0];
  return {
    status: data.status || capture?.status || "UNKNOWN",
    captureId: capture?.id || null,
  };
}


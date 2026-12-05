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

function isPayHereSandbox(): boolean {
  const raw = (process.env.PAYHERE_SANDBOX || "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim()
    .toLowerCase();
  return raw !== "false";
}

export function getPaymentProvidersStatus(): Record<PaymentProvider, ProviderStatus> {
  const payhereMissing: string[] = [];
  if (!process.env.PAYHERE_MERCHANT_ID?.trim()) payhereMissing.push("PAYHERE_MERCHANT_ID");
  if (!process.env.PAYHERE_MERCHANT_SECRET?.trim()) payhereMissing.push("PAYHERE_MERCHANT_SECRET");

  return {
    PAYHERE: {
      configured: payhereMissing.length === 0,
      mode: isPayHereSandbox() ? "sandbox" : "live",
      missingEnv: payhereMissing,
    },
    BANK_TRANSFER: {
      configured: true,
      mode: "direct_transfer",
      missingEnv: [],
    },
    WESTERN_UNION: {
      configured: true,
      mode: "direct_transfer",
      missingEnv: [],
    },
    BANK_DEPOSIT: {
      configured: true,
      mode: "branch_deposit",
      missingEnv: [],
    },
  };
}

export function getBankTransferDetails() {
  return {
    beneficiaryName: process.env.BANK_TRANSFER_ACCOUNT_NAME || "VIA CODOS (PVT) LTD",
    bankName: process.env.BANK_TRANSFER_BANK_NAME || "Hatton National Bank PLC (HNB)",
    bankAddress: process.env.BANK_TRANSFER_ADDRESS || "Galle Branch",
    country: process.env.BANK_TRANSFER_COUNTRY || "Sri Lanka",
    swiftCode: process.env.BANK_TRANSFER_SWIFT || "HBLILKLX",
    accountNumber: process.env.BANK_TRANSFER_ACCOUNT_NO || "013010035641",
    branchCode: process.env.BANK_TRANSFER_BRANCH_CODE || "013",
    bankCode: process.env.BANK_TRANSFER_BANK_CODE || "7083",
    branchName: process.env.BANK_TRANSFER_BRANCH || "Galle Branch, Sri Lanka",
    instructions:
      process.env.BANK_TRANSFER_INSTRUCTIONS ||
      "Include your Profile Code & Order Reference in the transfer remarks, then submit your bank payslip below for Admin verification.",
  };
}

export function getWesternUnionDetails() {
  const contactEmail = (process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com").trim();
  return {
    receiverName:
      process.env.WESTERN_UNION_RECEIVER_NAME || "Mohemed Risam Mohemed Aabid",
    nicNumber: process.env.WESTERN_UNION_NIC || "200406700829",
    country: process.env.WESTERN_UNION_COUNTRY || "Sri Lanka",
    city: process.env.WESTERN_UNION_CITY || "Galle",
    contactEmail,
    instructions:
      process.env.WESTERN_UNION_INSTRUCTIONS ||
      `Send via Western Union to the receiver below, enter your MTCN / Receipt Reference, and upload your Western Union receipt within 45 minutes. Need help? Contact ${contactEmail}.`,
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
  siteBaseUrl?: string;
}): {
  actionUrl: string;
  fields: Record<string, string>;
} {
  const merchantId = (process.env.PAYHERE_MERCHANT_ID || "").trim();
  const merchantSecret = (process.env.PAYHERE_MERCHANT_SECRET || "").trim();
  if (!merchantId || !merchantSecret) {
    throw new Error(
      "PayHere API credentials are not configured in .env (PAYHERE_MERCHANT_ID, PAYHERE_MERCHANT_SECRET)."
    );
  }

  const sandbox = isPayHereSandbox();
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
  const baseUrl = (params.siteBaseUrl || getSiteBaseUrl()).replace(/\/+$/, "");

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
  const configuredMerchantId = (process.env.PAYHERE_MERCHANT_ID || "").trim();
  const merchantSecret = (process.env.PAYHERE_MERCHANT_SECRET || "").trim();
  if (!configuredMerchantId || !merchantSecret) return false;
  if (params.merchantId.trim() !== configuredMerchantId) return false;

  const expected = md5Upper(
    `${params.merchantId}${params.orderId}${params.payhereAmount}${params.payhereCurrency}${params.statusCode}${md5Upper(merchantSecret)}`
  );
  return expected === String(params.md5sig || "").toUpperCase();
}


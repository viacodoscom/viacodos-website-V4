import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { getClientSession } from "../../../../next-lib/auth";
import { validateAndScanUploadBuffer } from "../../../../next-lib/security";
import { storeFileBytes } from "../../../../next-lib/storage";
import {
  attachBankTransferSlip,
  getManualProviderDisplayName,
  getPaymentTransactionByOrderRef,
  isManualTransferProvider,
} from "../../../../next-lib/payment-store";
import { recordAuditLog } from "../../../../next-lib/audit";
import { dispatchEmail } from "../../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../../next-lib/notifications";

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const fd = await req.formData();
    const orderRef = String(fd.get("orderRef") || "").trim();
    const bankReference = String(fd.get("bankReference") || "").trim().slice(0, 120);
    const senderBank = String(fd.get("senderBank") || "").trim().slice(0, 100);
    const slipFile = fd.get("slipFile");

    if (!orderRef) {
      return NextResponse.json({ error: "orderRef is required." }, { status: 400 });
    }
    if (!slipFile || typeof slipFile !== "object" || !("arrayBuffer" in slipFile) || (slipFile as File).size <= 0) {
      return NextResponse.json(
        { error: "Upload your Bank Payslip or Digital Payslip (PDF, PNG, JPG, or WEBP)." },
        { status: 400 }
      );
    }

    const file = slipFile as File;
    const existing = await getPaymentTransactionByOrderRef(orderRef);
    if (!existing || existing.clientId !== session.clientId || !isManualTransferProvider(existing.provider)) {
      return NextResponse.json({ error: "Payment receipt session not found." }, { status: 404 });
    }
    const isWesternUnion = existing.provider === "WESTERN_UNION";
    const isBankDeposit = existing.provider === "BANK_DEPOSIT";
    const methodLabel = getManualProviderDisplayName(existing.provider);
    const docLabel = isWesternUnion
      ? "Western Union Receipt"
      : isBankDeposit
        ? "Bank Deposit Slip"
        : "Bank Payslip";

    const buffer = Buffer.from(await file.arrayBuffer());
    const lowerName = file.name.toLowerCase();
    const isPdf = lowerName.endsWith(".pdf") || String(file.type || "").toLowerCase() === "application/pdf";
    const isImage = /\.(png|jpg|jpeg|webp)$/i.test(lowerName) || String(file.type || "").toLowerCase().startsWith("image/");
    if (!isPdf && !isImage) {
      return NextResponse.json(
        { error: "Bank payslip must be a PDF document or PNG/JPG/WEBP image." },
        { status: 400 }
      );
    }

    const scan = await validateAndScanUploadBuffer(
      file.name,
      file.type,
      buffer,
      isPdf ? "cv" : "media"
    );
    if (!scan.ok) {
      return NextResponse.json(
        { error: scan.error || "Invalid bank payslip file." },
        { status: 400 }
      );
    }

    await storeFileBytes("uploads", `bank-slips/${scan.safeFilename}`, buffer, scan.mimeType);

    const baseRef = bankReference || file.name;
    const refNote = senderBank ? `${baseRef} (${senderBank})` : baseRef;
    const result = await attachBankTransferSlip({
      orderRef,
      clientId: session.clientId,
      bankSlipPath: `bank-slips/${scan.safeFilename}`,
      bankSlipName: file.name,
      externalRef: refNote,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    const client = await prisma.clientUser.findUnique({ where: { id: session.clientId } });
    const clientLabel = client?.companyName || session.email;

    await recordAuditLog({
      actorEmail: session.email,
      actorRole: "CLIENT",
      action: isWesternUnion
        ? "WESTERN_UNION_SLIP_UPLOADED"
        : isBankDeposit
          ? "BANK_DEPOSIT_SLIP_UPLOADED"
          : "BANK_SLIP_UPLOADED",
      entityType: "PaymentTransaction",
      entityId: result.transaction.id,
      entityLabel: `${orderRef} (${existing.provider})`,
      summary: `${clientLabel} uploaded ${docLabel.toLowerCase()} (${file.name}, Ref: ${refNote}) for $${result.transaction.amountUsd} USD.`,
    });

    try {
      await dispatchEmail({
        toEmail: await lookupAdminNotifyEmail(),
        ccEmail: client?.email,
        subject: `${docLabel} Uploaded [${orderRef}] — $${result.transaction.amountUsd} USD (${clientLabel})`,
        bodyText: `Hello Via Codos Finance,\n\n${clientLabel} (${client?.email || session.email}) has uploaded a ${docLabel} (${methodLabel}) awaiting Admin verification.\n\nOrder Reference: ${orderRef}\nItem: ${result.transaction.itemLabel}\nAmount: $${result.transaction.amountUsd.toLocaleString()} USD\nTransfer / MTCN Reference: ${refNote}\nUploaded File: ${file.name}\n\nOpen Admin Panel -> Payments & Billing -> Billing section to review the uploaded receipt and click Approve & Mark Success to unlock tasks.\n\nRegards,\nVia Codos Platform`,
        relatedEntity: `PaymentTransaction:${result.transaction.id}`,
      });
    } catch (emailErr) {
      console.error("Manual slip upload email warning:", emailErr);
    }

    await createPortalNotifications([
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "PAYMENT",
        title: `${docLabel} Awaiting Approval: $${result.transaction.amountUsd.toLocaleString()} USD (${clientLabel})`,
        message: `${clientLabel} uploaded ${file.name} (${methodLabel} · Ref: ${refNote}, ${orderRef}). Review receipt in Payments & Billing -> Billing.`,
        linkUrl: "/admin",
      },
      {
        recipientRole: "CLIENT",
        recipientId: session.clientId,
        category: "PAYMENT",
        title: `${docLabel} Uploaded (${orderRef})`,
        message: `Uploaded ${file.name} (${methodLabel} · ${refNote}). Awaiting Via Codos Admin verification to confirm payment and unlock tasks.`,
        linkUrl: "/portal",
      },
    ]);

    return NextResponse.json({
      ok: true,
      transaction: result.transaction,
      message: `${docLabel} "${file.name}" (${orderRef}) uploaded! Waiting for Admin verification to confirm payment and unlock tasks.`,
    });
  } catch (err) {
    console.error("Bank slip upload error:", err);
    return NextResponse.json({ error: "Failed to upload bank payslip." }, { status: 500 });
  }
}


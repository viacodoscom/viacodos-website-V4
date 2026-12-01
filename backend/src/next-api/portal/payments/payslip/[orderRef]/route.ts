import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "../../../../../shims/next-server";
import { prisma } from "../../../../../next-lib/prisma";
import { getAdminSession, getClientSession } from "../../../../../next-lib/auth";
import { getPaymentTransactionByOrderRef } from "../../../../../next-lib/payment-store";
import { generateMonthlyPayslipPdf } from "../../../../../next-lib/payslip-pdf";
import { readFileBytes } from "../../../../../next-lib/storage";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ orderRef: string }> }
) {
  const [clientSession, adminSession] = await Promise.all([
    getClientSession(),
    getAdminSession(),
  ]);
  if (!clientSession && !adminSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orderRef } = await params;
  const tx = await getPaymentTransactionByOrderRef(orderRef);
  if (!tx || tx.status !== "PAID") {
    return NextResponse.json({ error: "Paid receipt / payslip not found." }, { status: 404 });
  }

  if (!adminSession && clientSession && tx.clientId !== clientSession.clientId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const absPath = tx.payslipPath ? path.join(process.cwd(), tx.payslipPath) : "";
  const storedKey = tx.payslipPath ? path.basename(tx.payslipPath) : "";
  let fileBuffer: Buffer | null = null;
  if (storedKey) {
    try {
      fileBuffer = await readFileBytes("payslips", storedKey);
    } catch {
      fileBuffer = null;
    }
  }
  if (!fileBuffer && absPath) {
    try {
      fileBuffer = await fs.readFile(absPath);
    } catch {
      fileBuffer = null;
    }
  }

  if (!fileBuffer) {
    const client = await prisma.clientUser.findUnique({ where: { id: tx.clientId } });
    if (!client) {
      return NextResponse.json({ error: "Client account not found." }, { status: 404 });
    }
    const generated = await generateMonthlyPayslipPdf({
      orderRef: tx.orderRef,
      externalRef: tx.externalRef,
      provider: tx.provider,
      clientName: client.name,
      clientEmail: client.email,
      companyName: client.companyName,
      itemLabel: tx.itemLabel,
      purposeLabel:
        tx.purpose === "PROJECT_TASK_UNIT"
          ? "Project Outsourcing (Pay Per Task Unit)"
          : "Dedicated Staff Augmentation Retainer",
      cycleLabel: tx.purpose === "STAFF_ONBOARDING" ? "Initial Placement Payment" : "Monthly Settlement",
      amountUsd: tx.amountUsd,
      currency: tx.currency,
      paidAtIso: tx.paidAt || tx.createdAt,
    });
    try {
      fileBuffer = await readFileBytes("payslips", path.basename(generated.relativePath));
    } catch {
      fileBuffer = await fs.readFile(generated.absolutePath);
    }
  }

  return new NextResponse(new Uint8Array(fileBuffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="ViaCodos-Payslip-${tx.orderRef}.pdf"`,
    },
  });
}


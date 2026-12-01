import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "../../../../../shims/next-server";
import { prisma } from "../../../../../next-lib/prisma";
import { getAdminSession, getClientSession } from "../../../../../next-lib/auth";
import { generateMonthlyInvoicePdf } from "../../../../../next-lib/invoice-pdf";
import { getInvoiceByNo } from "../../../../../next-lib/payment-store";
import { readFileBytes } from "../../../../../next-lib/storage";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ invoiceNo: string }> }
) {
  const [clientSession, adminSession] = await Promise.all([
    getClientSession(),
    getAdminSession(),
  ]);
  if (!clientSession && !adminSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { invoiceNo } = await params;
  const inv = await getInvoiceByNo(decodeURIComponent(invoiceNo));
  if (!inv) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  if (!adminSession && clientSession && inv.clientId !== clientSession.clientId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let absPath = inv.pdfPath ? path.join(process.cwd(), inv.pdfPath) : "";
  const storedKey = inv.pdfPath ? path.basename(inv.pdfPath) : "";
  let fileBuffer: Buffer | null = null;
  if (storedKey) {
    try {
      fileBuffer = await readFileBytes("invoices", storedKey);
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
    const client = await prisma.clientUser.findUnique({ where: { id: inv.clientId } });
    if (!client) {
      return NextResponse.json({ error: "Client account not found." }, { status: 404 });
    }
    const generated = await generateMonthlyInvoicePdf({
      invoiceNo: inv.invoiceNo,
      invoiceDate: inv.invoiceDate,
      dueDate: inv.dueDate,
      sowReference: inv.sowReference,
      clientCompany: client.companyName,
      clientAddress: client.companyCountry || "Client Registered Office",
      clientName: client.name,
      clientEmail: client.email,
      description: inv.description,
      engineerLabel: inv.engineerLabel,
      periodLabel: inv.periodLabel,
      amountUsd: inv.amountUsd,
      status: inv.status === "PAID" ? "PAID" : "OPEN",
      paidOrderRef: inv.paidOrderRef,
    });
    try {
      fileBuffer = await readFileBytes("invoices", path.basename(generated.relativePath));
    } catch {
      fileBuffer = await fs.readFile(generated.absolutePath);
    }
  }

  return new NextResponse(new Uint8Array(fileBuffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${inv.invoiceNo}.pdf"`,
    },
  });
}


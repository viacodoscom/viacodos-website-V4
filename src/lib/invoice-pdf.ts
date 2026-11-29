import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { drawViaCodosPdfHeader } from "@/lib/pdf-branding";

function sanitizePdfText(text: string): string {
  return String(text || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, "--")
    .replace(/\u2013/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u2192/g, "->")
    .replace(/[^\x20-\xFF]/g, " ");
}

export interface GenerateMonthlyInvoiceInput {
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  sowReference: string;
  poNumber?: string | null;
  clientCompany: string;
  clientAddress: string;
  clientName: string;
  clientEmail: string;
  description: string;
  engineerLabel: string;
  periodLabel: string;
  quantity?: number;
  amountUsd: number;
  taxUsd?: number;
  status: "OPEN" | "PAID";
  paidOrderRef?: string | null;
}

export async function generateMonthlyInvoicePdf(
  input: GenerateMonthlyInvoiceInput
): Promise<{
  relativePath: string;
  absolutePath: string;
}> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.04, 0.1, 0.19);
  const blue = rgb(0.11, 0.31, 0.85);
  const emerald = rgb(0.02, 0.52, 0.35);
  const amber = rgb(0.75, 0.42, 0.04);
  const slate = rgb(0.32, 0.38, 0.46);
  const black = rgb(0.06, 0.08, 0.12);
  const border = rgb(0.84, 0.88, 0.92);

  const isPaid = input.status === "PAID";
  // Header Banner with Official Via Codos Logo
  await drawViaCodosPdfHeader(
    pdfDoc,
    page,
    { regular: fontRegular, bold: fontBold },
    {
      title: "INVOICE",
      subtitle: "Monthly Engagement Invoice",
      badgeText: isPaid ? "PAID IN FULL" : "PAYMENT DUE",
      badgeColor: isPaid ? emerald : amber,
      marginX: 45,
    }
  );

  // Two-column header block: Bill To | Invoice Details (exact 04_Invoice_Template layout)
  let y = 720;
  page.drawRectangle({
    x: 45,
    y: y - 102,
    width: 245,
    height: 102,
    borderColor: border,
    borderWidth: 1,
    color: rgb(0.975, 0.985, 0.995),
  });
  page.drawRectangle({
    x: 305,
    y: y - 102,
    width: 245,
    height: 102,
    borderColor: border,
    borderWidth: 1,
    color: rgb(0.975, 0.985, 0.995),
  });

  page.drawText("BILL TO", { x: 58, y: y - 18, size: 8, font: fontBold, color: slate });
  page.drawText(sanitizePdfText(input.clientCompany), {
    x: 58,
    y: y - 35,
    size: 11,
    font: fontBold,
    color: navy,
  });
  page.drawText(sanitizePdfText(input.clientAddress).slice(0, 42), {
    x: 58,
    y: y - 52,
    size: 8.5,
    font: fontRegular,
    color: black,
  });
  page.drawText(sanitizePdfText(`AP Contact: ${input.clientName}`).slice(0, 42), {
    x: 58,
    y: y - 68,
    size: 8.5,
    font: fontRegular,
    color: slate,
  });
  page.drawText(sanitizePdfText(input.clientEmail).slice(0, 42), {
    x: 58,
    y: y - 84,
    size: 8.5,
    font: fontBold,
    color: blue,
  });

  page.drawText("INVOICE DETAILS", { x: 318, y: y - 18, size: 8, font: fontBold, color: slate });
  const detailRows: Array<[string, string]> = [
    ["Invoice No.:", input.invoiceNo],
    ["Invoice Date:", input.invoiceDate],
    ["Due Date:", input.dueDate],
    ["SOW Reference:", input.sowReference],
    ["PO Number:", input.poNumber || "N/A (Portal Pipeline)"],
  ];
  let dy = y - 35;
  for (const [label, val] of detailRows) {
    page.drawText(label, { x: 318, y: dy, size: 8.5, font: fontBold, color: slate });
    page.drawText(sanitizePdfText(val).slice(0, 28), {
      x: 405,
      y: dy,
      size: 8.5,
      font: fontBold,
      color: label === "Due Date:" ? blue : black,
    });
    dy -= 14;
  }

  // Line Items Heading
  y -= 130;
  page.drawText("LINE ITEMS", { x: 45, y, size: 10, font: fontBold, color: navy });

  y -= 12;
  page.drawRectangle({
    x: 45,
    y: y - 24,
    width: 505,
    height: 24,
    color: navy,
  });
  page.drawText("DESCRIPTION", { x: 54, y: y - 16, size: 8, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("ENGINEER / LEVEL", { x: 225, y: y - 16, size: 8, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("PERIOD", { x: 365, y: y - 16, size: 8, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("QTY", { x: 445, y: y - 16, size: 8, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("AMOUNT (USD)", { x: 480, y: y - 16, size: 8, font: fontBold, color: rgb(1, 1, 1) });

  y -= 24;
  page.drawRectangle({
    x: 45,
    y: y - 48,
    width: 505,
    height: 48,
    borderColor: border,
    borderWidth: 1,
    color: rgb(1, 1, 1),
  });
  page.drawText(sanitizePdfText(input.description).slice(0, 32), {
    x: 54,
    y: y - 20,
    size: 8.5,
    font: fontBold,
    color: black,
  });
  page.drawText(sanitizePdfText(input.engineerLabel).slice(0, 26), {
    x: 225,
    y: y - 20,
    size: 8.5,
    font: fontRegular,
    color: black,
  });
  page.drawText(sanitizePdfText(input.periodLabel).slice(0, 16), {
    x: 365,
    y: y - 20,
    size: 8.5,
    font: fontRegular,
    color: black,
  });
  page.drawText(String(input.quantity || 1), {
    x: 452,
    y: y - 20,
    size: 8.5,
    font: fontRegular,
    color: black,
  });
  const formattedAmt = `$${Number(input.amountUsd).toLocaleString()}.00`;
  page.drawText(formattedAmt, {
    x: 484,
    y: y - 20,
    size: 9,
    font: fontBold,
    color: black,
  });

  // Totals Summary Table
  const taxUsd = input.taxUsd || 0;
  const totalUsd = Number(input.amountUsd) + taxUsd;
  const formattedTotal = `$${totalUsd.toLocaleString()}.00`;

  y -= 72;
  page.drawRectangle({
    x: 305,
    y: y - 66,
    width: 245,
    height: 66,
    borderColor: border,
    borderWidth: 1,
    color: rgb(0.975, 0.985, 0.995),
  });
  page.drawText("Subtotal", { x: 320, y: y - 18, size: 9, font: fontRegular, color: slate });
  page.drawText(formattedAmt, { x: 475, y: y - 18, size: 9, font: fontBold, color: black });

  page.drawText("Tax / VAT (if applicable)", {
    x: 320,
    y: y - 35,
    size: 9,
    font: fontRegular,
    color: slate,
  });
  page.drawText(`$${taxUsd.toFixed(2)}`, { x: 475, y: y - 35, size: 9, font: fontRegular, color: black });

  page.drawText("TOTAL DUE (USD)", { x: 320, y: y - 55, size: 10, font: fontBold, color: navy });
  page.drawText(formattedTotal, {
    x: 468,
    y: y - 55,
    size: 11,
    font: fontBold,
    color: isPaid ? emerald : blue,
  });

  // Payment Instructions & Notice (from 04_Invoice_Template.docx)
  y -= 98;
  page.drawText("PAYMENT INSTRUCTIONS", { x: 45, y, size: 10, font: fontBold, color: navy });
  y -= 16;
  const instrLines = [
    `Settle online in your Via Codos Client Portal > Payments tab (PayHere),`,
    `or remit bank transfer within thirty (30) days of the invoice date to:`,
    `Beneficiary: VIA CODOS (PVT) LTD · Hatton National Bank PLC (HNB), Galle Branch, Sri Lanka`,
    `Account No: 013010035641 · SWIFT/BIC: HBLILKLX · Bank Code: 7083 · Branch Code: 013 · Ref: ${input.invoiceNo}`,
    input.paidOrderRef ? `Settled Gateway Receipt Reference: ${input.paidOrderRef}` : "",
  ].filter(Boolean);

  for (const line of instrLines) {
    page.drawText(sanitizePdfText(line), {
      x: 45,
      y,
      size: 8.5,
      font: fontRegular,
      color: black,
    });
    y -= 13;
  }

  y -= 10;
  page.drawRectangle({
    x: 45,
    y: y - 48,
    width: 505,
    height: 48,
    borderColor: border,
    borderWidth: 1,
    color: rgb(0.99, 0.985, 0.96),
  });
  page.drawText(
    "Per the Master Service Agreement, invoices unpaid after fifteen (15) days past the due date may result in",
    { x: 56, y: y - 18, size: 8, font: fontRegular, color: slate }
  );
  page.drawText(
    "suspension of Services following written notice. Late payments accrue interest at 1.5% per month or max allowed by law.",
    { x: 56, y: y - 30, size: 8, font: fontRegular, color: slate }
  );

  // Director Seal + Footer
  try {
    const stampPath = path.join(process.cwd(), "public", "assets", "viacodos-director-sign.jpg");
    const stampBytes = await fs.readFile(stampPath);
    const stampImg = await pdfDoc.embedJpg(stampBytes);
    const dims = stampImg.scaleToFit(140, 66);
    page.drawImage(stampImg, {
      x: 545 - dims.width,
      y: y - 122,
      width: dims.width,
      height: dims.height,
    });
  } catch {
    // Asset optional
  }

  page.drawText(
    "Questions about this invoice? Contact your Via Codos Account Manager at info@viacodos.com.",
    { x: 45, y: 46, size: 8.5, font: fontBold, color: slate }
  );

  const pdfBytes = await pdfDoc.save();
  const dir = path.join(process.cwd(), "storage", "invoices");
  await fs.mkdir(dir, { recursive: true });
  const safeNo = input.invoiceNo.replace(/[^a-zA-Z0-9_-]+/g, "-");
  const filename = `invoice-${safeNo}.pdf`;
  const absolutePath = path.join(dir, filename);
  await fs.writeFile(absolutePath, pdfBytes);

  return {
    relativePath: `storage/invoices/${filename}`,
    absolutePath,
  };
}


import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { drawViaCodosPdfHeader } from "@/lib/pdf-branding";
import { storeFileBytes } from "@/lib/storage";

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

export interface GenerateMonthlyPayslipInput {
  orderRef: string;
  externalRef?: string | null;
  provider: string;
  clientName: string;
  clientEmail: string;
  companyName: string;
  itemLabel: string;
  purposeLabel: string;
  cycleLabel: string;
  amountUsd: number;
  currency?: string;
  paidAtIso: string;
  nextDueDate?: string | null;
  fullMonthlyRateUsd?: number | null;
}

export async function generateMonthlyPayslipPdf(
  input: GenerateMonthlyPayslipInput
): Promise<{
  relativePath: string;
  absolutePath: string;
}> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.04, 0.1, 0.19);
  const blue = rgb(0.11, 0.31, 0.85);
  const emerald = rgb(0.02, 0.52, 0.35);
  const slate = rgb(0.3, 0.36, 0.44);
  const black = rgb(0.06, 0.08, 0.12);
  const border = rgb(0.84, 0.88, 0.92);

  // Header Banner with Official Via Codos Logo
  await drawViaCodosPdfHeader(
    pdfDoc,
    page,
    { regular: fontRegular, bold: fontBold },
    {
      title: "MONTHLY PAYSLIP",
      subtitle: "Official Settlement Statement",
      badgeText: "PAYMENT CONFIRMED",
      badgeColor: emerald,
      marginX: 45,
    }
  );

  // Reference Metadata Block
  let y = 710;
  page.drawText(sanitizePdfText(`Statement / Receipt Ref: ${input.orderRef}`), {
    x: 45,
    y,
    size: 10,
    font: fontBold,
    color: black,
  });
  page.drawText(sanitizePdfText(`Date Settled: ${input.paidAtIso.slice(0, 10)}`), {
    x: 380,
    y,
    size: 9.5,
    font: fontBold,
    color: black,
  });

  y -= 18;
  page.drawText(sanitizePdfText(`Gateway: ${input.provider}${input.externalRef ? ` (${input.externalRef})` : ""}`), {
    x: 45,
    y,
    size: 9,
    font: fontRegular,
    color: slate,
  });
  if (input.nextDueDate) {
    page.drawText(sanitizePdfText(`Next Recurring Due Date: ${input.nextDueDate}`), {
      x: 355,
      y,
      size: 9,
      font: fontBold,
      color: blue,
    });
  }

  // Client & Engagement Card
  y -= 30;
  page.drawRectangle({
    x: 45,
    y: y - 82,
    width: 505,
    height: 82,
    borderColor: border,
    borderWidth: 1,
    color: rgb(0.975, 0.985, 0.995),
  });

  page.drawText("BILLED ORGANIZATION / CLIENT", {
    x: 60,
    y: y - 20,
    size: 8,
    font: fontBold,
    color: slate,
  });
  page.drawText(sanitizePdfText(input.companyName), {
    x: 60,
    y: y - 36,
    size: 11,
    font: fontBold,
    color: navy,
  });
  page.drawText(sanitizePdfText(`${input.clientName} · ${input.clientEmail}`), {
    x: 60,
    y: y - 52,
    size: 9,
    font: fontRegular,
    color: black,
  });
  page.drawText(sanitizePdfText(`Billing Model: ${input.purposeLabel}`), {
    x: 60,
    y: y - 68,
    size: 8.5,
    font: fontBold,
    color: blue,
  });

  // Payment Breakdown Table
  y -= 115;
  page.drawRectangle({
    x: 45,
    y: y - 26,
    width: 505,
    height: 26,
    color: navy,
  });
  page.drawText("DESCRIPTION / ENGAGEMENT CYCLE", {
    x: 58,
    y: y - 17,
    size: 8.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("CYCLE", {
    x: 345,
    y: y - 17,
    size: 8.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("AMOUNT SETTLED", {
    x: 455,
    y: y - 17,
    size: 8.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  y -= 26;
  page.drawRectangle({
    x: 45,
    y: y - 58,
    width: 505,
    height: 58,
    borderColor: border,
    borderWidth: 1,
    color: rgb(1, 1, 1),
  });
  page.drawText(sanitizePdfText(input.itemLabel).slice(0, 52), {
    x: 58,
    y: y - 22,
    size: 9.5,
    font: fontBold,
    color: black,
  });
  if (input.fullMonthlyRateUsd) {
    page.drawText(
      sanitizePdfText(`Standard Monthly Rate: $${input.fullMonthlyRateUsd.toLocaleString()} USD / month`),
      {
        x: 58,
        y: y - 40,
        size: 8.5,
        font: fontRegular,
        color: slate,
      }
    );
  }
  page.drawText(sanitizePdfText(input.cycleLabel), {
    x: 345,
    y: y - 22,
    size: 8.5,
    font: fontRegular,
    color: black,
  });
  page.drawText(
    sanitizePdfText(`$${Number(input.amountUsd).toLocaleString()} ${input.currency || "USD"}`),
    {
      x: 455,
      y: y - 24,
      size: 11,
      font: fontBold,
      color: emerald,
    }
  );

  // Total Paid Summary
  y -= 86;
  page.drawRectangle({
    x: 300,
    y: y - 34,
    width: 250,
    height: 34,
    borderColor: navy,
    borderWidth: 1,
    color: rgb(0.95, 0.975, 1),
  });
  page.drawText("TOTAL PAID:", {
    x: 315,
    y: y - 21,
    size: 10,
    font: fontBold,
    color: navy,
  });
  page.drawText(
    sanitizePdfText(`$${Number(input.amountUsd).toLocaleString()} ${input.currency || "USD"}`),
    {
      x: 430,
      y: y - 21,
      size: 11.5,
      font: fontBold,
      color: emerald,
    }
  );

  // Authorized Stamp & Note
  y -= 80;
  page.drawRectangle({
    x: 45,
    y: y - 95,
    width: 505,
    height: 95,
    borderColor: border,
    borderWidth: 1,
    color: rgb(0.99, 0.995, 1),
  });
  page.drawText("AUTHORIZED SETTLEMENT CERTIFICATION", {
    x: 60,
    y: y - 20,
    size: 8.5,
    font: fontBold,
    color: navy,
  });
  page.drawText(
    "This statement certifies full settlement for the billing period above. Internal payroll,",
    {
      x: 60,
      y: y - 38,
      size: 8,
      font: fontRegular,
      color: slate,
    }
  );
  page.drawText(
    "statutory compliance, and specialist disbursement are administered by Via Codos (PVT) LTD.",
    {
      x: 60,
      y: y - 50,
      size: 8,
      font: fontRegular,
      color: slate,
    }
  );
  page.drawText(
    sanitizePdfText(
      input.nextDueDate
        ? `Upcoming Recurring Payment Due Date: ${input.nextDueDate} (Manage in Client Portal > Payments)`
        : "One-Time Project Deliverable Settlement"
    ),
    {
      x: 60,
      y: y - 72,
      size: 8,
      font: fontBold,
      color: blue,
    }
  );

  try {
    const stampPath = path.join(process.cwd(), "public", "assets", "viacodos-director-sign.jpg");
    const stampBytes = await fs.readFile(stampPath);
    const stampImg = await pdfDoc.embedJpg(stampBytes);
    const dims = stampImg.scaleToFit(145, 72);
    page.drawImage(stampImg, {
      x: 535 - dims.width,
      y: y - 82,
      width: dims.width,
      height: dims.height,
    });
  } catch {
    // Fallback text seal if asset unavailable
    page.drawText("VIA CODOS (PVT) LTD · PV 00360256", {
      x: 380,
      y: y - 48,
      size: 8,
      font: fontBold,
      color: navy,
    });
  }

  const pdfBytes = await pdfDoc.save();
  const safeRef = input.orderRef.replace(/[^a-zA-Z0-9_-]+/g, "-");
  const filename = `payslip-${safeRef}.pdf`;
  const stored = await storeFileBytes("payslips", filename, Buffer.from(pdfBytes), "application/pdf");

  return {
    relativePath: `storage/payslips/${filename}`,
    absolutePath: stored.localPath,
  };
}


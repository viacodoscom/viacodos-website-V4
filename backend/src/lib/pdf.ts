import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function stripHtmlToBlocks(html: string): Array<{ text: string; isHeading: boolean }> {
  const normalized = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h1|h2|h3|h4|blockquote)>/gi, "\n")
    .replace(/<(h1|h2|h3|h4)[^>]*>/gi, "\n###HEADING###")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–");

  return normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      if (line.startsWith("###HEADING###")) {
        return { text: line.replace("###HEADING###", "").trim(), isHeading: true };
      }
      return { text: line, isHeading: false };
    });
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if ((current + " " + w).trim().length > maxChars) {
      if (current) lines.push(current);
      current = w;
    } else {
      current = (current + " " + w).trim();
    }
  }
  if (current) lines.push(current);
  return lines;
}

function sanitizePdfText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, "--")
    .replace(/\u2013/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u2192/g, "->")
    .replace(/[^\x20-\xFF]/g, " ");
}

export interface GenerateSignedPdfInput {
  requestId: string;
  token: string;
  documentTitle: string;
  documentVersion: string;
  renderedHtml: string;
  clientName: string;
  clientEmail: string;
  clientCompany?: string | null;
  partyBName: string;
  partyBEmail: string;
  signerFullName: string;
  signerTitle?: string | null;
  signedDateText: string;
  signatureDataUrl: string;
  signatureMode: string;
  signaturePosition?: { xPct?: number; yPct?: number; widthPct?: number } | null;
  signerIp?: string | null;
}

export async function generateSignedAgreementPdf(input: GenerateSignedPdfInput): Promise<{
  relativePath: string;
  absolutePath: string;
  verificationHash: string;
}> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 50;
  const navy = rgb(0.04, 0.1, 0.19);
  const slate = rgb(0.28, 0.34, 0.42);
  const black = rgb(0.05, 0.08, 0.12);
  const borderGray = rgb(0.82, 0.86, 0.91);

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 54;

  // White top letterhead so dark-ink Via Codos logo renders sharply
  page.drawRectangle({
    x: 0,
    y: pageHeight - 97,
    width: pageWidth,
    height: 97,
    color: rgb(1, 1, 1),
  });
  page.drawRectangle({
    x: 0,
    y: pageHeight - 97,
    width: pageWidth,
    height: 2.5,
    color: navy,
  });
  page.drawRectangle({
    x: 0,
    y: pageHeight - 99.5,
    width: pageWidth,
    height: 1.5,
    color: rgb(0.11, 0.31, 0.85),
  });

  try {
    const candidates = [
      path.join(process.cwd(), "assets", "viacodos-pdf-logo.png"),
      path.join(process.cwd(), "..", "public", "assets", "viacodos-pdf-logo.png"),
    ];
    let logoBytes: Buffer | null = null;
    for (const c of candidates) {
      try {
        logoBytes = await fs.readFile(c);
        break;
      } catch {
        // Try next path
      }
    }
    if (logoBytes) {
      const logoImg = await pdfDoc.embedPng(logoBytes);
      const dims = logoImg.scaleToFit(160, 48);
      page.drawImage(logoImg, {
        x: marginX,
        y: pageHeight - 60,
        width: dims.width,
        height: dims.height,
      });
    } else {
      page.drawText("VIA CODOS (PVT) LTD", {
        x: marginX,
        y: pageHeight - 44,
        size: 15,
        font: fontBold,
        color: navy,
      });
    }
  } catch {
    page.drawText("VIA CODOS (PVT) LTD", {
      x: marginX,
      y: pageHeight - 44,
      size: 15,
      font: fontBold,
      color: navy,
    });
  }

  page.drawText("PV 00360256 · Galle, Ginthota, Sri Lanka · info@viacodos.com", {
    x: marginX,
    y: pageHeight - 80,
    size: 8,
    font: fontRegular,
    color: slate,
  });

  const cleanTitle = sanitizePdfText(input.documentTitle).slice(0, 42);
  const titleW = fontBold.widthOfTextAtSize(cleanTitle, 11.5);
  page.drawText(cleanTitle, {
    x: Math.max(marginX + 180, pageWidth - marginX - titleW),
    y: pageHeight - 54,
    size: 11.5,
    font: fontBold,
    color: navy,
  });
  const subTxt = sanitizePdfText(`Version ${input.documentVersion}  |  Electronic Execution Record`);
  const subW = fontRegular.widthOfTextAtSize(subTxt, 8.5);
  page.drawText(subTxt, {
    x: Math.max(marginX + 180, pageWidth - marginX - subW),
    y: pageHeight - 72,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.11, 0.31, 0.85),
  });

  y = pageHeight - 114;

  page.drawRectangle({
    x: marginX,
    y: y - 48,
    width: pageWidth - marginX * 2,
    height: 54,
    borderColor: borderGray,
    borderWidth: 1,
    color: rgb(0.97, 0.98, 0.99),
  });
  page.drawText(
    sanitizePdfText(
      `Party A (Client): ${input.clientName}${input.clientCompany ? ` (${input.clientCompany})` : ""} <${input.clientEmail}>`
    ),
    { x: marginX + 12, y: y - 14, size: 9, font: fontBold, color: black }
  );
  page.drawText(
    sanitizePdfText(`Party B (Provider): ${input.partyBName} <${input.partyBEmail}>`),
    { x: marginX + 12, y: y - 30, size: 9, font: fontRegular, color: slate }
  );
  page.drawText(
    sanitizePdfText(`Document Reference: ${input.requestId}  |  Executed: ${input.signedDateText}`),
    { x: marginX + 12, y: y - 43, size: 8, font: fontRegular, color: slate }
  );

  y -= 72;

  const blocks = stripHtmlToBlocks(input.renderedHtml);
  for (const block of blocks) {
    const wrapped = wrapText(sanitizePdfText(block.text), block.isHeading ? 72 : 90);
    if (block.isHeading) y -= 6;
    for (const line of wrapped) {
      if (y < 95) {
        page = pdfDoc.addPage([pageWidth, pageHeight]);
        y = pageHeight - 56;
      }
      page.drawText(line, {
        x: marginX,
        y,
        size: block.isHeading ? 11 : 9.5,
        font: block.isHeading ? fontBold : fontRegular,
        color: block.isHeading ? navy : black,
      });
      y -= block.isHeading ? 16 : 13.5;
    }
    y -= 4;
  }

  if (y < 290) {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    y = pageHeight - 54;
  } else {
    y -= 14;
  }

  const boxTop = y;
  const boxHeight = 236;
  const boxWidth = pageWidth - marginX * 2;
  page.drawRectangle({
    x: marginX,
    y: boxTop - boxHeight,
    width: boxWidth,
    height: boxHeight,
    borderColor: navy,
    borderWidth: 1.2,
    color: rgb(0.985, 0.99, 1),
  });

  page.drawText("ELECTRONIC SIGNATURE & DUAL-PARTY EXECUTION CERTIFICATE", {
    x: marginX + 14,
    y: boxTop - 20,
    size: 10,
    font: fontBold,
    color: navy,
  });

  const fieldX = marginX + 14;
  const fieldY = boxTop - 108;
  const fieldW = 224;
  const fieldH = 68;

  page.drawText("PARTY A — CLIENT AUTHORIZED SIGNATORY", {
    x: fieldX,
    y: boxTop - 36,
    size: 7.5,
    font: fontBold,
    color: slate,
  });

  page.drawRectangle({
    x: fieldX,
    y: fieldY,
    width: fieldW,
    height: fieldH,
    borderColor: borderGray,
    borderWidth: 1,
    color: rgb(1, 1, 1),
  });

  try {
    const base64Match = input.signatureDataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
    if (base64Match) {
      const imgType = base64Match[1].toLowerCase();
      const imgBytes = Buffer.from(base64Match[2], "base64");
      const embeddedImg =
        imgType === "png" ? await pdfDoc.embedPng(imgBytes) : await pdfDoc.embedJpg(imgBytes);
      const dims = embeddedImg.scaleToFit(fieldW - 14, fieldH - 12);
      const xOffsetPct = Math.min(Math.max(input.signaturePosition?.xPct ?? 0.1, 0), 0.7);
      const yOffsetPct = Math.min(Math.max(input.signaturePosition?.yPct ?? 0.2, 0), 0.7);
      const drawX = fieldX + 6 + xOffsetPct * Math.max(fieldW - dims.width - 12, 0);
      const drawY = fieldY + 6 + (1 - yOffsetPct) * Math.max(fieldH - dims.height - 12, 0) * 0.5;
      page.drawImage(embeddedImg, {
        x: drawX,
        y: drawY,
        width: dims.width,
        height: dims.height,
      });
    }
  } catch (err) {
    console.error("Signature image embed fallback:", err);
    page.drawText(sanitizePdfText(input.signerFullName), {
      x: fieldX + 14,
      y: fieldY + 28,
      size: 15,
      font: fontBold,
      color: navy,
    });
  }

  page.drawText(sanitizePdfText(`Signed By: ${input.signerFullName}`), {
    x: fieldX,
    y: fieldY - 14,
    size: 8.5,
    font: fontBold,
    color: black,
  });
  page.drawText(
    sanitizePdfText(
      `${input.signerTitle ? `${input.signerTitle} · ` : ""}Date: ${input.signedDateText}`
    ),
    {
      x: fieldX,
      y: fieldY - 27,
      size: 8,
      font: fontRegular,
      color: slate,
    }
  );
  page.drawText(sanitizePdfText(`Method: ${input.signatureMode} · IP: ${input.signerIp || "Recorded"}`), {
    x: fieldX,
    y: fieldY - 39,
    size: 7.5,
    font: fontRegular,
    color: slate,
  });

  const dirFieldX = marginX + boxWidth - fieldW - 14;
  page.drawText("PARTY B — VIA CODOS (PVT) LTD DIRECTOR SEAL", {
    x: dirFieldX,
    y: boxTop - 36,
    size: 7.5,
    font: fontBold,
    color: slate,
  });
  page.drawRectangle({
    x: dirFieldX,
    y: fieldY,
    width: fieldW,
    height: fieldH,
    borderColor: borderGray,
    borderWidth: 1,
    color: rgb(1, 1, 1),
  });

  try {
    const candidateStampPaths = [
      path.join(process.cwd(), "public", "assets", "viacodos-director-sign.jpg"),
      path.join(process.cwd(), "..", "public", "assets", "viacodos-director-sign.jpg"),
    ];
    let stampBytes: Buffer | null = null;
    for (const p of candidateStampPaths) {
      try {
        stampBytes = await fs.readFile(p);
        break;
      } catch {
        // Try next path
      }
    }
    if (stampBytes) {
      const directorImg = await pdfDoc.embedJpg(stampBytes);
      const dims = directorImg.scaleToFit(fieldW - 12, fieldH - 8);
      page.drawImage(directorImg, {
        x: dirFieldX + (fieldW - dims.width) / 2,
        y: fieldY + (fieldH - dims.height) / 2,
        width: dims.width,
        height: dims.height,
      });
    }
  } catch (err) {
    console.error("Director stamp embed fallback:", err);
  }

  page.drawText(sanitizePdfText(`${input.partyBName} (PV 00360256)`), {
    x: dirFieldX,
    y: fieldY - 14,
    size: 8.5,
    font: fontBold,
    color: black,
  });
  page.drawText("Authorized Signatory: Director", {
    x: dirFieldX,
    y: fieldY - 27,
    size: 8,
    font: fontRegular,
    color: slate,
  });
  page.drawText(sanitizePdfText(`Email: ${input.partyBEmail}`), {
    x: dirFieldX,
    y: fieldY - 39,
    size: 7.5,
    font: fontRegular,
    color: slate,
  });

  const verificationHash = crypto
    .createHash("sha256")
    .update(
      `${input.token}|${input.signerFullName}|${input.clientEmail}|${input.signedDateText}|${input.documentVersion}`
    )
    .digest("hex");

  page.drawText(
    "Consent: Signer checked 'I agree to sign electronically' and consented to legally binding dual-party electronic execution.",
    {
      x: marginX + 14,
      y: boxTop - 180,
      size: 7.8,
      font: fontRegular,
      color: slate,
    }
  );
  page.drawText(`Verification SHA-256: ${verificationHash}`, {
    x: marginX + 14,
    y: boxTop - 198,
    size: 7.5,
    font: fontBold,
    color: navy,
  });
  page.drawText("Via Codos (PVT) LTD · PV 00360256 · Galle, Ginthota, Sri Lanka · info@viacodos.com", {
    x: marginX + 14,
    y: boxTop - 216,
    size: 7.5,
    font: fontRegular,
    color: slate,
  });

  const pdfBytes = await pdfDoc.save();
  const dir = path.join(process.cwd(), "storage", "signed-pdfs");
  await fs.mkdir(dir, { recursive: true });
  const filename = `signed-${input.requestId}-${Date.now()}.pdf`;
  const absolutePath = path.join(dir, filename);
  await fs.writeFile(absolutePath, pdfBytes);

  return {
    relativePath: `storage/signed-pdfs/${filename}`,
    absolutePath,
    verificationHash,
  };
}


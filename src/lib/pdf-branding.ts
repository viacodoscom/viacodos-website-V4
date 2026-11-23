import fs from "node:fs/promises";
import path from "node:path";
import { rgb, type PDFDocument, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";

let cachedLogoBytes: Buffer | null = null;

async function embedViaCodosLogo(pdfDoc: PDFDocument): Promise<PDFImage | null> {
  try {
    if (!cachedLogoBytes) {
      const candidates = [
        path.join(process.cwd(), "public", "assets", "viacodos-pdf-logo.png"),
        path.join(process.cwd(), "assets", "viacodos-pdf-logo.png"),
      ];
      for (const candidate of candidates) {
        try {
          cachedLogoBytes = await fs.readFile(candidate);
          break;
        } catch {
          // Try next logo location
        }
      }
    }
    if (!cachedLogoBytes) return null;
    return await pdfDoc.embedPng(cachedLogoBytes);
  } catch {
    return null;
  }
}

export async function drawViaCodosPdfHeader(
  pdfDoc: PDFDocument,
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  opts: {
    title: string;
    subtitle: string;
    badgeText: string;
    badgeColor?: RGB;
    marginX?: number;
  }
): Promise<void> {
  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();
  const marginX = opts.marginX ?? 45;
  const navy = rgb(0.04, 0.1, 0.19);
  const blue = rgb(0.11, 0.31, 0.85);
  const slate = rgb(0.32, 0.38, 0.46);
  const headerBottom = pageHeight - 97;

  // Clean white letterhead background so dark-ink Via Codos logo renders sharply
  page.drawRectangle({
    x: 0,
    y: headerBottom,
    width: pageWidth,
    height: 97,
    color: rgb(1, 1, 1),
  });

  // Executive bottom accent rule
  page.drawRectangle({
    x: 0,
    y: headerBottom,
    width: pageWidth,
    height: 2.5,
    color: navy,
  });
  page.drawRectangle({
    x: 0,
    y: headerBottom - 2.5,
    width: pageWidth,
    height: 1.5,
    color: blue,
  });

  // Left: Official Via Codos (PVT) LTD Logo + Corporate Info
  const logoImg = await embedViaCodosLogo(pdfDoc);
  if (logoImg) {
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
      font: fonts.bold,
      color: navy,
    });
  }

  page.drawText("PV 00360256 · Galle, Ginthota, Sri Lanka · info@viacodos.com", {
    x: marginX,
    y: pageHeight - 80,
    size: 8,
    font: fonts.regular,
    color: slate,
  });

  // Right: Status Pill + Document Title & Subtitle
  const badgeColor = opts.badgeColor ?? blue;
  const badgeWidth = 128;
  const badgeX = pageWidth - marginX - badgeWidth;
  page.drawRectangle({
    x: badgeX,
    y: pageHeight - 36,
    width: badgeWidth,
    height: 20,
    color: badgeColor,
  });

  const badgeTextWidth = fonts.bold.widthOfTextAtSize(opts.badgeText, 8);
  page.drawText(opts.badgeText, {
    x: badgeX + Math.max(8, (badgeWidth - badgeTextWidth) / 2),
    y: pageHeight - 29,
    size: 8,
    font: fonts.bold,
    color: rgb(1, 1, 1),
  });

  const titleSize = opts.title.length > 34 ? 10.5 : 13;
  const titleWidth = fonts.bold.widthOfTextAtSize(opts.title, titleSize);
  const titleX = Math.max(marginX + 185, pageWidth - marginX - titleWidth);
  page.drawText(opts.title, {
    x: titleX,
    y: pageHeight - 58,
    size: titleSize,
    font: fonts.bold,
    color: navy,
  });

  const subWidth = fonts.regular.widthOfTextAtSize(opts.subtitle, 8.5);
  const subX = Math.max(marginX + 185, pageWidth - marginX - subWidth);
  page.drawText(opts.subtitle, {
    x: subX,
    y: pageHeight - 74,
    size: 8.5,
    font: fonts.regular,
    color: blue,
  });
}

export async function drawViaCodosContinuationHeader(
  pdfDoc: PDFDocument,
  page: PDFPage,
  fonts: { regular: PDFFont },
  marginX = 50
): Promise<void> {
  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();
  const logoImg = await embedViaCodosLogo(pdfDoc);
  if (logoImg) {
    const dims = logoImg.scaleToFit(95, 28);
    page.drawImage(logoImg, {
      x: marginX,
      y: pageHeight - 40,
      width: dims.width,
      height: dims.height,
    });
  }
  const note = "VIA CODOS (PVT) LTD · PV 00360256";
  const nw = fonts.regular.widthOfTextAtSize(note, 7.5);
  page.drawText(note, {
    x: pageWidth - marginX - nw,
    y: pageHeight - 30,
    size: 7.5,
    font: fonts.regular,
    color: rgb(0.45, 0.5, 0.58),
  });
  page.drawLine({
    start: { x: marginX, y: pageHeight - 46 },
    end: { x: pageWidth - marginX, y: pageHeight - 46 },
    thickness: 0.6,
    color: rgb(0.84, 0.88, 0.92),
  });
}


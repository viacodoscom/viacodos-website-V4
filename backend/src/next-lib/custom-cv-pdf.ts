import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

export interface CustomCvProjectItem {
  title: string;
  scope: string;
  outcome: string;
  stack?: string[];
}

export interface CustomCvProjectPlanData {
  isProjectBased?: boolean;
  planTitle?: string;
  deadline?: string;
  targetCountry?: string;
  costSavingExpectation?: string;
  expertiseLevel?: string;
  planDescription?: string;
}

export interface CustomCvDossierData {
  profileCode: string;
  headline?: string;
  executiveSummary?: string;
  yearsExperience?: number;
  architectureStrengths?: string[];
  timezoneOverlap?: string;
  availability?: string;
  industries?: string[];
  vettingScores?: Record<string, string>;
  projects?: CustomCvProjectItem[];
  educationAndCertifications?: string;
  customHighlights?: string;
  projectPlan?: CustomCvProjectPlanData;
  adminNotes?: string;
  uploadedCustomCvPath?: string | null;
  uploadedCustomCvName?: string | null;
  releasedAt?: string;
  releasedBy?: string;
}

function sanitizePdfText(text: string): string {
  return String(text || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, "--")
    .replace(/\u2013/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u2192/g, "->")
    .replace(/\u2265/g, ">=")
    .replace(/[^\x20-\xFF]/g, " ");
}

function wrapTextByWidth(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string[] {
  const paragraphs = sanitizePdfText(text).split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = "";
      }

      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word;
      } else {
        // Break extra-long tokens/URLs cleanly across lines without truncation or clipping
        let chunk = "";
        for (const ch of word) {
          const nextChunk = chunk + ch;
          if (font.widthOfTextAtSize(nextChunk, size) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = nextChunk;
          }
        }
        current = chunk;
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [""];
}

export async function generateAnonymizedCustomCvPdf(
  cv: CustomCvDossierData
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const marginX = 45;
  const navy = rgb(0.04, 0.1, 0.19);
  const blue = rgb(0.11, 0.31, 0.85);
  const slate = rgb(0.32, 0.38, 0.46);
  const black = rgb(0.06, 0.09, 0.14);
  const bgTint = rgb(0.96, 0.98, 1);
  const borderGray = rgb(0.84, 0.88, 0.93);

  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let pageNum = 1;

  const staffId = sanitizePdfText(cv.profileCode);
  const roleHeadline = sanitizePdfText(cv.headline || "Pre-Vetted Specialist Profile");
  const headerBottom = pageHeight - 82;

  page.drawRectangle({
    x: 0,
    y: headerBottom,
    width: pageWidth,
    height: 82,
    color: rgb(1, 1, 1),
  });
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

  // Header shows only CV + Staff ID (no company logo)
  page.drawText(`CV  |  ${staffId}`, {
    x: marginX,
    y: pageHeight - 40,
    size: 16,
    font: fontBold,
    color: navy,
  });
  page.drawText(roleHeadline.slice(0, 76), {
    x: marginX,
    y: pageHeight - 60,
    size: 9.5,
    font: fontRegular,
    color: blue,
  });

  const pillLabel = `STAFF ID: ${staffId}`;
  const pillTextWidth = fontBold.widthOfTextAtSize(pillLabel, 8.5);
  const pillWidth = pillTextWidth + 24;
  const pillX = pageWidth - marginX - pillWidth;
  page.drawRectangle({
    x: pillX,
    y: pageHeight - 46,
    width: pillWidth,
    height: 22,
    color: blue,
  });
  page.drawText(pillLabel, {
    x: pillX + 12,
    y: pageHeight - 38.5,
    size: 8.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  let y = pageHeight - 106;

  const contentWidth = pageWidth - marginX * 2;
  const ensureSpace = async (needed: number) => {
    if (y - needed >= 68) return;
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    pageNum += 1;
    page.drawText(`CV  |  ${staffId}`, {
      x: marginX,
      y: pageHeight - 34,
      size: 9,
      font: fontBold,
      color: navy,
    });
    const pgLabel = `Page ${pageNum}`;
    const pgW = fontRegular.widthOfTextAtSize(pgLabel, 8);
    page.drawText(pgLabel, {
      x: pageWidth - marginX - pgW,
      y: pageHeight - 34,
      size: 8,
      font: fontRegular,
      color: slate,
    });
    page.drawRectangle({
      x: marginX,
      y: pageHeight - 44,
      width: contentWidth,
      height: 0.75,
      color: borderGray,
    });
    y = pageHeight - 66;
  };

  const drawSectionTitle = async (heading: string) => {
    await ensureSpace(52);
    y -= 6;
    page.drawText(sanitizePdfText(heading.toUpperCase()), {
      x: marginX,
      y,
      size: 9.5,
      font: fontBold,
      color: blue,
    });
    y -= 9;
    page.drawRectangle({
      x: marginX,
      y,
      width: contentWidth,
      height: 0.85,
      color: borderGray,
    });
    y -= 15;
  };

  const drawParagraph = async (
    text: string,
    opts?: { size?: number; bold?: boolean; color?: RGB; indent?: number }
  ) => {
    const size = opts?.size ?? 9.5;
    const font: PDFFont = opts?.bold ? fontBold : fontRegular;
    const color = opts?.color ?? black;
    const indent = opts?.indent ?? 0;
    const maxWidth = contentWidth - indent;
    const lineAdvance = size + 5;

    for (const line of wrapTextByWidth(text, font, size, maxWidth)) {
      await ensureSpace(lineAdvance + 4);
      if (line) {
        page.drawText(line, { x: marginX + indent, y, size, font, color });
      }
      y -= lineAdvance;
    }
  };

  // Summary Banner Box (dynamically sized so text wraps cleanly without overlapping borders or clipping)
  const scoresText = cv.vettingScores
    ? Object.entries(cv.vettingScores)
        .map(([k, v]) => `${k}: ${v}`)
        .join("  |  ")
    : "Passed 4-Stage Vetting";

  const bannerWidth = contentWidth - 24;
  const line1Wrapped = wrapTextByWidth(
    `Candidate Code: ${cv.profileCode}   |   Role: ${cv.headline || "Senior Technical Specialist"}`,
    fontBold,
    9.5,
    bannerWidth
  );
  const line2Wrapped = wrapTextByWidth(
    `Experience: ${cv.yearsExperience ?? 5}+ Years   |   Availability: ${cv.availability || "IMMEDIATE"}   |   Timezone: ${cv.timezoneOverlap || "4-8h overlap"}`,
    fontRegular,
    8.5,
    bannerWidth
  );
  const line3Wrapped = wrapTextByWidth(
    `Vetting Scores: ${scoresText}`,
    fontBold,
    8.5,
    bannerWidth
  );

  const boxHeight =
    20 + line1Wrapped.length * 14 + line2Wrapped.length * 13 + line3Wrapped.length * 13;

  await ensureSpace(boxHeight + 16);
  const boxTop = y + 8;
  page.drawRectangle({
    x: marginX,
    y: boxTop - boxHeight,
    width: contentWidth,
    height: boxHeight,
    color: bgTint,
    borderColor: borderGray,
    borderWidth: 1,
  });

  let bannerY = boxTop - 16;
  for (const ln of line1Wrapped) {
    page.drawText(ln, { x: marginX + 12, y: bannerY, size: 9.5, font: fontBold, color: navy });
    bannerY -= 14;
  }
  for (const ln of line2Wrapped) {
    page.drawText(ln, { x: marginX + 12, y: bannerY, size: 8.5, font: fontRegular, color: slate });
    bannerY -= 13;
  }
  for (const ln of line3Wrapped) {
    page.drawText(ln, { x: marginX + 12, y: bannerY, size: 8.5, font: fontBold, color: blue });
    bannerY -= 13;
  }
  y = boxTop - boxHeight - 16;

  // 1. Executive Summary
  if (cv.executiveSummary) {
    await drawSectionTitle("Executive Summary");
    await drawParagraph(cv.executiveSummary);
    y -= 6;
  }

  const strengths = Array.isArray(cv.architectureStrengths)
    ? cv.architectureStrengths.filter(Boolean)
    : [];
  const industries = Array.isArray(cv.industries) ? cv.industries.filter(Boolean) : [];
  const projects = Array.isArray(cv.projects) ? cv.projects : [];

  // 2. Core Technical Stack & Domains
  if (strengths.length > 0 || industries.length > 0) {
    await drawSectionTitle("Core Technical Stack & Industry Domains");
    if (strengths.length > 0) {
      await drawParagraph(`Technical Skills: ${strengths.join(", ")}`, {
        bold: true,
      });
    }
    if (industries.length > 0) {
      await drawParagraph(`Industry Experience: ${industries.join(", ")}`, {
        color: slate,
      });
    }
    y -= 6;
  }

  // 3. Key Commercial Projects & Experience
  if (projects.length > 0) {
    await drawSectionTitle("Relevant Delivery Experience & Projects");
    for (const proj of projects) {
      await drawParagraph(`* ${proj.title}`, { bold: true, size: 10, color: navy });
      if (proj.stack && proj.stack.length > 0) {
        await drawParagraph(`Stack: ${proj.stack.join(", ")}`, {
          size: 8.5,
          color: blue,
          indent: 10,
        });
      }
      if (proj.scope) {
        await drawParagraph(`Scope: ${proj.scope}`, { size: 9, indent: 10 });
      }
      if (proj.outcome) {
        await drawParagraph(`Outcome: ${proj.outcome}`, { size: 9, color: slate, indent: 10 });
      }
      y -= 4;
    }
  }

  // 4. Education, Certifications & Custom Highlights
  if (cv.educationAndCertifications) {
    await drawSectionTitle("Education & Certifications");
    await drawParagraph(cv.educationAndCertifications);
    y -= 6;
  }

  if (cv.customHighlights) {
    await drawSectionTitle("Additional Qualifications & Highlights");
    await drawParagraph(cv.customHighlights);
    y -= 6;
  }

  if (
    cv.projectPlan &&
    (cv.projectPlan.planDescription ||
      cv.projectPlan.deadline ||
      cv.projectPlan.planTitle)
  ) {
    await drawSectionTitle(
      cv.projectPlan.planTitle
        ? `Project Delivery Plan: ${cv.projectPlan.planTitle}`
        : "Project Delivery Plan & Deadline Scope"
    );
    const metaParts: string[] = [];
    if (cv.projectPlan.deadline) metaParts.push(`Target Deadline: ${cv.projectPlan.deadline}`);
    if (cv.projectPlan.expertiseLevel)
      metaParts.push(`Expertise Level: ${cv.projectPlan.expertiseLevel}`);
    if (cv.projectPlan.targetCountry)
      metaParts.push(`Market / Country: ${cv.projectPlan.targetCountry}`);
    if (cv.projectPlan.costSavingExpectation)
      metaParts.push(`Cost Saving Target: ${cv.projectPlan.costSavingExpectation}`);
    if (metaParts.length > 0) {
      await drawParagraph(metaParts.join("  |  "), { bold: true, color: navy });
    }
    if (cv.projectPlan.planDescription) {
      await drawParagraph(cv.projectPlan.planDescription);
    }
    y -= 6;
  }

  if (cv.adminNotes) {
    await drawSectionTitle("Assessment & Release Notes");
    await drawParagraph(cv.adminNotes, { color: slate });
  }

  // Footer on every page
  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    p.drawRectangle({
      x: marginX,
      y: 38,
      width: pageWidth - marginX * 2,
      height: 0.75,
      color: borderGray,
    });
    p.drawText(
      sanitizePdfText(
        `Confidential Candidate CV (${cv.profileCode}) | Page ${idx + 1} of ${pages.length}`
      ),
      { x: marginX, y: 24, size: 7.5, font: fontRegular, color: slate }
    );
  });

  return pdfDoc.save();
}


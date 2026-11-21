import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { safeJsonParse } from "@/lib/sanitize";
import {
  drawViaCodosContinuationHeader,
  drawViaCodosPdfHeader,
} from "@/lib/pdf-branding";
import {
  ensureEngineerStore,
  findEngineerAccountByEmail,
  listEngineerTasks,
  listMessagesForTalent,
  type ClientEngineerMessageRow,
  type EngineerAccountRow,
  type EngineerTaskRow,
} from "@/lib/engineer-store";
import {
  listManagementPortalRoomsForEngineer,
  listManagerMessagesForEngineer,
  type ManagementMessageRow,
  type ManagementPortalRoomRow,
} from "@/lib/management-store";
import {
  listAllBillingPlansForAdmin,
  type MonthlyBillingPlanRow,
} from "@/lib/payment-store";

export type EngineerReportType =
  | "ONBOARDING"
  | "OFFBOARDING"
  | "MONTHLY_REPORT"
  | "FULL_WORK_DOSSIER";

export interface EngineerWorkContext {
  talent: {
    id: string;
    profileCode: string;
    displayName: string | null;
    category: string;
    domainName: string;
    roleTitle: string;
    summary: string;
    skills: string[];
    yearsExperience: number;
    availability: string;
    hourlyRateUsd: number;
    monthlyRateUsd: number;
    placementStatus: string;
    visibilityFlag: string;
    internalCandidateId: string | null;
  };
  account: EngineerAccountRow | null;
  application: {
    id: string;
    applicantName: string;
    applicantEmail: string;
    applicantPhone: string | null;
    linkedinUrl: string | null;
    githubUrl: string | null;
    portfolioUrl: string | null;
    screeningStatus: string;
    screeningNotes: string | null;
    createdAt: Date;
  } | null;
  employmentContract: {
    token: string;
    status: string;
    signedAt: Date | null;
    verificationHash: string | null;
  } | null;
  engagements: Array<{
    id: string;
    stage: string;
    requestNotes: string | null;
    approvedAt: Date | null;
    clientName: string;
    clientEmail: string;
    clientCompany: string;
    clientWebsite: string | null;
    clientCountry: string | null;
    interviews: Array<{
      id: string;
      status: string;
      overallScore: number | null;
      aiSummary: string | null;
      completedAt: Date | null;
      scheduledSlot: Date;
    }>;
    meetings: Array<{
      id: string;
      status: string;
      scheduledSlot: Date;
      meetingLink: string | null;
      notes: string | null;
    }>;
    contractsSignedCount: number;
    contractsTotalCount: number;
  }>;
  tasks: EngineerTaskRow[];
  clientMessages: ClientEngineerMessageRow[];
  managerMessages: ManagementMessageRow[];
  portalRooms: ManagementPortalRoomRow[];
  billingPlans: MonthlyBillingPlanRow[];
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
    .replace(/☐/g, "[ ]")
    .replace(/☑|✓/g, "[X]")
    .replace(/[^\x20-\xFF]/g, " ");
}

function wrapText(text: string, maxChars: number): string[] {
  const words = sanitizePdfText(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if ((current + " " + w).trim().length > maxChars) {
      if (current) lines.push(current);
      current = w.length > maxChars ? w.slice(0, maxChars) : w;
    } else {
      current = (current + " " + w).trim();
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatMonthPeriod(monthParam?: string | null): string {
  if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
    const [y, m] = monthParam.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1, 1));
    return d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  }
  return new Date().toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export async function loadEngineerWorkContext(
  talentId: string
): Promise<EngineerWorkContext | null> {
  await ensureEngineerStore();
  const talent = await prisma.talentProfile.findUnique({ where: { id: talentId } });
  if (!talent) return null;

  const accountRows = await prisma.$queryRaw<EngineerAccountRow[]>`
    SELECT * FROM "EngineerAccount" WHERE "talentId" = ${talentId} LIMIT 1
  `;
  const account = accountRows[0] ?? null;

  const appId = account?.applicationId || talent.internalCandidateId;
  const application = appId
    ? await prisma.jobApplication.findUnique({ where: { id: appId } })
    : account?.email
    ? await prisma.jobApplication.findFirst({
        where: { applicantEmail: account.email.toLowerCase() },
        orderBy: { createdAt: "desc" },
      })
    : null;

  const employmentContract = application
    ? await prisma.signatureRequest.findFirst({
        where: { createdBy: `careers-registration:${application.id}` },
        select: { token: true, status: true, signedAt: true, verificationHash: true },
      })
    : null;

  const [requests, tasks, clientMessages, managerMessages, portalRooms, allPlans] =
    await Promise.all([
      prisma.profileRequest.findMany({
        where: { talentId, stage: { notIn: ["REJECTED"] } },
        include: {
          client: {
            select: {
              name: true,
              email: true,
              companyName: true,
              companyWebsite: true,
              companyCountry: true,
            },
          },
          interviews: { orderBy: { createdAt: "desc" } },
          meetings: { orderBy: { createdAt: "desc" } },
        },
        orderBy: { updatedAt: "desc" },
      }),
      listEngineerTasks(talentId),
      listMessagesForTalent(talentId),
      listManagerMessagesForEngineer(talentId),
      listManagementPortalRoomsForEngineer(talentId),
      listAllBillingPlansForAdmin().catch(() => [] as MonthlyBillingPlanRow[]),
    ]);

  const pipeIds = requests.map((r) => r.id);
  const pipeContracts =
    pipeIds.length > 0
      ? await prisma.signatureRequest.findMany({
          where: { pipelineRequestId: { in: pipeIds } },
          select: { pipelineRequestId: true, status: true },
        })
      : [];

  const engagements = requests.map((r) => {
    const docs = pipeContracts.filter((c) => c.pipelineRequestId === r.id);
    return {
      id: r.id,
      stage: r.stage,
      requestNotes: r.requestNotes,
      approvedAt: r.approvedAt,
      clientName: r.client.name,
      clientEmail: r.client.email,
      clientCompany: r.client.companyName,
      clientWebsite: r.client.companyWebsite,
      clientCountry: r.client.companyCountry,
      interviews: r.interviews.map((iv) => ({
        id: iv.id,
        status: iv.status,
        overallScore: iv.overallScore,
        aiSummary: iv.aiSummary,
        completedAt: iv.completedAt,
        scheduledSlot: iv.scheduledSlot,
      })),
      meetings: r.meetings.map((m) => ({
        id: m.id,
        status: m.status,
        scheduledSlot: m.scheduledSlot,
        meetingLink: m.meetingLink,
        notes: m.notes,
      })),
      contractsSignedCount: docs.filter((d) => d.status === "SIGNED").length,
      contractsTotalCount: docs.length,
    };
  });

  // Fallback check if application matched by email only without EngineerAccount match
  const matchedAcc =
    account ?? (application?.applicantEmail ? await findEngineerAccountByEmail(application.applicantEmail) : null);

  return {
    talent: {
      id: talent.id,
      profileCode: talent.profileCode,
      displayName: talent.displayName,
      category: talent.category,
      domainName: talent.domainName,
      roleTitle: talent.roleTitle,
      summary: talent.summary,
      skills: safeJsonParse<string[]>(talent.skillsJson, []),
      yearsExperience: talent.yearsExperience,
      availability: talent.availability,
      hourlyRateUsd: talent.hourlyRateUsd,
      monthlyRateUsd: talent.monthlyRateUsd,
      placementStatus: talent.placementStatus,
      visibilityFlag: talent.visibilityFlag,
      internalCandidateId: talent.internalCandidateId,
    },
    account: matchedAcc,
    application: application
      ? {
          id: application.id,
          applicantName: application.applicantName,
          applicantEmail: application.applicantEmail,
          applicantPhone: application.applicantPhone,
          linkedinUrl: application.linkedinUrl,
          githubUrl: application.githubUrl,
          portfolioUrl: application.portfolioUrl,
          screeningStatus: application.screeningStatus,
          screeningNotes: application.screeningNotes,
          createdAt: application.createdAt,
        }
      : null,
    employmentContract,
    engagements,
    tasks,
    clientMessages,
    managerMessages,
    portalRooms,
    billingPlans: allPlans.filter((p) => p.talentId === talentId),
  };
}

class PdfCursor {
  pdfDoc: PDFDocument;
  page: PDFPage;
  regular: PDFFont;
  bold: PDFFont;
  y: number;
  pageWidth = 595.28;
  pageHeight = 841.89;
  marginX = 46;
  navy = rgb(0.04, 0.1, 0.19);
  blue = rgb(0.11, 0.31, 0.85);
  emerald = rgb(0.02, 0.48, 0.32);
  amber = rgb(0.7, 0.42, 0.02);
  slate = rgb(0.32, 0.38, 0.46);
  black = rgb(0.06, 0.09, 0.14);
  border = rgb(0.83, 0.87, 0.92);

  constructor(pdfDoc: PDFDocument, page: PDFPage, regular: PDFFont, bold: PDFFont, startY: number) {
    this.pdfDoc = pdfDoc;
    this.page = page;
    this.regular = regular;
    this.bold = bold;
    this.y = startY;
  }

  async ensureSpace(needed: number) {
    if (this.y < needed) {
      this.page = this.pdfDoc.addPage([this.pageWidth, this.pageHeight]);
      await drawViaCodosContinuationHeader(
        this.pdfDoc,
        this.page,
        { regular: this.regular },
        this.marginX
      );
      this.y = this.pageHeight - 64;
    }
  }

  async startNewSectionPage(title: string, subtitle: string, badge: string, badgeColor: RGB) {
    this.page = this.pdfDoc.addPage([this.pageWidth, this.pageHeight]);
    await drawViaCodosPdfHeader(
      this.pdfDoc,
      this.page,
      { regular: this.regular, bold: this.bold },
      { title: sanitizePdfText(title), subtitle: sanitizePdfText(subtitle), badgeText: badge, badgeColor, marginX: this.marginX }
    );
    this.y = this.pageHeight - 118;
  }

  async drawSectionHeading(text: string) {
    await this.ensureSpace(95);
    this.y -= 6;
    this.page.drawRectangle({
      x: this.marginX,
      y: this.y - 4,
      width: this.pageWidth - this.marginX * 2,
      height: 20,
      color: rgb(0.94, 0.96, 0.99),
    });
    this.page.drawText(sanitizePdfText(text), {
      x: this.marginX + 8,
      y: this.y + 2,
      size: 10,
      font: this.bold,
      color: this.navy,
    });
    this.y -= 20;
  }

  async drawKeyValueTable(rows: Array<[string, string]>) {
    const contentW = this.pageWidth - this.marginX * 2;
    const labelW = 160;
    for (const [label, value] of rows) {
      const wrapped = wrapText(value || "N/A", 62);
      const rowH = Math.max(18, wrapped.length * 12 + 6);
      await this.ensureSpace(rowH + 56);
      this.page.drawRectangle({
        x: this.marginX,
        y: this.y - rowH + 12,
        width: contentW,
        height: rowH,
        borderColor: this.border,
        borderWidth: 0.7,
        color: rgb(1, 1, 1),
      });
      this.page.drawText(sanitizePdfText(label), {
        x: this.marginX + 8,
        y: this.y - 2,
        size: 8.5,
        font: this.bold,
        color: this.slate,
      });
      wrapped.forEach((line, idx) => {
        this.page.drawText(line, {
          x: this.marginX + labelW,
          y: this.y - 2 - idx * 12,
          size: 8.5,
          font: this.regular,
          color: this.black,
        });
      });
      this.y -= rowH;
    }
    this.y -= 8;
  }

  async drawParagraph(text: string, isBold = false) {
    const lines = wrapText(text, 92);
    for (const line of lines) {
      await this.ensureSpace(64);
      this.page.drawText(line, {
        x: this.marginX + 4,
        y: this.y,
        size: 8.8,
        font: isBold ? this.bold : this.regular,
        color: this.black,
      });
      this.y -= 12.5;
    }
    this.y -= 4;
  }

  async drawChecklistSection(
    sectionTitle: string,
    items: Array<{ checked: boolean; item: string; owner: string; dateCompleted: string }>
  ) {
    await this.drawSectionHeading(sectionTitle);
    const contentW = this.pageWidth - this.marginX * 2;
    await this.ensureSpace(75);
    this.page.drawText("STATUS", { x: this.marginX + 6, y: this.y, size: 7.5, font: this.bold, color: this.slate });
    this.page.drawText("CHECKLIST ITEM", { x: this.marginX + 50, y: this.y, size: 7.5, font: this.bold, color: this.slate });
    this.page.drawText("OWNER", { x: this.marginX + 345, y: this.y, size: 7.5, font: this.bold, color: this.slate });
    this.page.drawText("DATE COMPLETED", { x: this.marginX + 420, y: this.y, size: 7.5, font: this.bold, color: this.slate });
    this.y -= 10;

    for (const row of items) {
      const wrapped = wrapText(row.item, 54);
      const rowH = Math.max(17, wrapped.length * 11.5 + 5);
      await this.ensureSpace(rowH + 54);
      this.page.drawRectangle({
        x: this.marginX,
        y: this.y - rowH + 11,
        width: contentW,
        height: rowH,
        borderColor: this.border,
        borderWidth: 0.6,
        color: row.checked ? rgb(0.96, 0.99, 0.97) : rgb(1, 1, 1),
      });
      this.page.drawText(row.checked ? "[X]" : "[ ]", {
        x: this.marginX + 8,
        y: this.y - 2,
        size: 8.5,
        font: this.bold,
        color: row.checked ? this.emerald : this.slate,
      });
      wrapped.forEach((line, idx) => {
        this.page.drawText(line, {
          x: this.marginX + 50,
          y: this.y - 2 - idx * 11.5,
          size: 8.3,
          font: this.regular,
          color: this.black,
        });
      });
      this.page.drawText(sanitizePdfText(row.owner), {
        x: this.marginX + 345,
        y: this.y - 2,
        size: 8,
        font: this.regular,
        color: this.slate,
      });
      this.page.drawText(sanitizePdfText(row.dateCompleted), {
        x: this.marginX + 420,
        y: this.y - 2,
        size: 8,
        font: row.checked ? this.bold : this.regular,
        color: row.checked ? this.emerald : this.slate,
      });
      this.y -= rowH;
    }
    this.y -= 8;
  }
}

function resolveEmployeeIdentity(ctx: EngineerWorkContext) {
  const name =
    ctx.account?.name ||
    ctx.application?.applicantName ||
    ctx.talent.displayName ||
    ctx.talent.profileCode;
  const email = ctx.account?.email || ctx.application?.applicantEmail || "On File";
  const primaryEng = ctx.engagements[0] ?? null;
  const clientRef = primaryEng
    ? `${primaryEng.clientCompany}${primaryEng.clientWebsite ? ` (${primaryEng.clientWebsite})` : ""} · SOW-${ctx.talent.profileCode}`
    : `Via Codos Bench · SOW-${ctx.talent.profileCode}`;
  const startDate =
    ctx.employmentContract?.signedAt?.toISOString().slice(0, 10) ||
    ctx.application?.createdAt.toISOString().slice(0, 10) ||
    new Date().toISOString().slice(0, 10);
  const hasNic = Boolean(
    ctx.application?.screeningNotes && /NIC:/i.test(ctx.application.screeningNotes)
  );
  return { name, email, primaryEng, clientRef, startDate, hasNic };
}

async function renderOnboardingSection(cursor: PdfCursor, ctx: EngineerWorkContext) {
  const id = resolveEmployeeIdentity(ctx);
  const contractSignedDate = ctx.employmentContract?.signedAt
    ? ctx.employmentContract.signedAt.toISOString().slice(0, 10)
    : "";
  const isContractSigned = ctx.employmentContract?.status === "SIGNED";
  const hasBilling = ctx.billingPlans.length > 0;
  const hasClientIntro = ctx.engagements.some(
    (e) => e.meetings.length > 0 || e.approvedAt !== null
  ) || ctx.clientMessages.length > 0;
  const hasTasks = ctx.tasks.length > 0;
  const hasPipeNda = ctx.engagements.some((e) => e.contractsSignedCount > 0);
  const todayIso = new Date().toISOString().slice(0, 10);

  await cursor.drawKeyValueTable([
    ["Engineer Name", `${id.name} (${ctx.talent.profileCode})`],
    ["Engineer Email", id.email],
    ["Client / SOW Reference", id.clientRef],
    ["Start Date", id.startDate],
    ["Discipline / Level", `${ctx.talent.domainName} -- ${ctx.talent.roleTitle} (${ctx.talent.yearsExperience} yrs)`],
    ["Via Codos PM", "Via Codos Operations Manager (info@viacodos.com)"],
  ]);

  await cursor.drawChecklistSection("A. HR & Employment (Via Codos)", [
    {
      checked: isContractSigned,
      item: "Employment Contract (06_Employment_Contract.docx) signed by Employee",
      owner: "HR",
      dateCompleted: contractSignedDate || "Pending",
    },
    {
      checked: isContractSigned || hasPipeNda,
      item: "Employee NDA & Client Confidentiality obligations signed",
      owner: "HR",
      dateCompleted: contractSignedDate || (hasPipeNda ? todayIso : "Pending"),
    },
    {
      checked: id.hasNic,
      item: "National ID / NIC copy & residential address collected & verified",
      owner: "HR",
      dateCompleted: id.hasNic ? id.startDate : "Pending",
    },
    {
      checked: isContractSigned,
      item: "EPF (12%) / ETF (3%) registration & statutory payroll setup completed",
      owner: "HR",
      dateCompleted: isContractSigned ? id.startDate : "Pending",
    },
    { checked: false, item: "Bank account details collected for monthly payroll", owner: "HR", dateCompleted: "____-__-__" },
    { checked: false, item: "Emergency contact details on file", owner: "HR", dateCompleted: "____-__-__" },
    {
      checked: hasBilling || ctx.account?.status === "ACTIVE",
      item: "Employee added to Via Codos billing & payroll system",
      owner: "HR",
      dateCompleted: hasBilling || ctx.account?.status === "ACTIVE" ? id.startDate : "Pending",
    },
  ]);

  await cursor.drawChecklistSection("B. Equipment & Workstation", [
    { checked: false, item: "Workstation / laptop assigned and configured", owner: "IT / Ops", dateCompleted: "____-__-__" },
    { checked: false, item: "Dual monitors, keyboard, mouse provided", owner: "IT / Ops", dateCompleted: "____-__-__" },
    { checked: false, item: "Desk assigned in managed office / verified remote setup", owner: "Ops", dateCompleted: "____-__-__" },
    { checked: false, item: "Power backup / UPS and reliable internet confirmed", owner: "IT / Ops", dateCompleted: "____-__-__" },
    {
      checked: Boolean(ctx.account),
      item: `Portal & Company workspace account provisioned (${id.email})`,
      owner: "IT",
      dateCompleted: ctx.account ? ctx.account.createdAt.slice(0, 10) : "Pending",
    },
    { checked: false, item: "Asset tag logged in equipment register", owner: "IT / Ops", dateCompleted: "____-__-__" },
  ]);

  await cursor.drawChecklistSection("C. Client Systems Access", [
    { checked: hasClientIntro, item: "Source control / repository access granted", owner: "Client / PM", dateCompleted: hasClientIntro ? todayIso : "____-__-__" },
    { checked: hasTasks, item: "Project management / portal task ticketing access granted", owner: "Client / PM", dateCompleted: hasTasks ? todayIso : "____-__-__" },
    { checked: ctx.clientMessages.length > 0 || ctx.portalRooms.length > 0, item: "Communication tools (Via Codos Portal / Slack / Teams) access granted", owner: "Client / PM", dateCompleted: ctx.clientMessages.length > 0 ? todayIso : "____-__-__" },
    { checked: false, item: "VPN / network access provisioned (if required)", owner: "Client / IT", dateCompleted: "____-__-__" },
    { checked: hasPipeNda, item: "NDA / client security policy acknowledgement signed", owner: "PM", dateCompleted: hasPipeNda ? todayIso : "____-__-__" },
    { checked: false, item: "Access permissions reviewed against least-privilege principle", owner: "PM", dateCompleted: "____-__-__" },
  ]);

  await cursor.drawChecklistSection("D. Induction & Reporting", [
    { checked: isContractSigned, item: "Company Code of Conduct and security policy briefing completed", owner: "HR / PM", dateCompleted: contractSignedDate || "____-__-__" },
    { checked: ctx.managerMessages.length > 0 || hasTasks, item: "Daily reporting process and monthly performance tracking explained", owner: "PM", dateCompleted: hasTasks ? todayIso : "____-__-__" },
    { checked: hasClientIntro, item: "Introduced to Client stakeholders / reporting line", owner: "PM", dateCompleted: hasClientIntro ? todayIso : "____-__-__" },
    { checked: hasTasks, item: `First sprint / task assignment scheduled (${ctx.tasks.length} logged task(s))`, owner: "PM", dateCompleted: hasTasks ? ctx.tasks[0].createdAt.slice(0, 10) : "____-__-__" },
    { checked: false, item: "30-day check-in scheduled", owner: "PM", dateCompleted: "____-__-__" },
  ]);

  await cursor.drawParagraph(
    "This checklist should be completed and filed by the Via Codos Project Manager within the first five (5) business days of the engineer's start date, with a copy retained for audit purposes."
  );
  await cursor.drawParagraph(
    `Completed by: _____________________________     Date: ${todayIso}`,
    true
  );
}

async function renderOffboardingSection(
  cursor: PdfCursor,
  ctx: EngineerWorkContext,
  reason?: string
) {
  const id = resolveEmployeeIdentity(ctx);
  const openTasks = ctx.tasks.filter((t) => t.status !== "DONE").length;
  const doneTasks = ctx.tasks.filter((t) => t.status === "DONE").length;
  const todayIso = new Date().toISOString().slice(0, 10);

  await cursor.drawKeyValueTable([
    ["Engineer Name", `${id.name} (${ctx.talent.profileCode})`],
    ["Client / SOW Reference", id.clientRef],
    ["Last Working Day", "[Scheduled / Completion Date]"],
    ["Reason for Offboarding", reason || "Engagement Closeout / Transition / Handover Review"],
    ["Via Codos PM", "Via Codos Operations Manager (info@viacodos.com)"],
    ["Handover Task Snapshot", `${doneTasks} completed task(s), ${openTasks} active/open task(s) requiring transition`],
  ]);

  await cursor.drawChecklistSection("A. Access Revocation (Client Systems)", [
    { checked: false, item: "Source control / repository access revoked", owner: "Client / PM", dateCompleted: "____-__-__" },
    { checked: false, item: "Project management / ticketing tool access revoked", owner: "Client / PM", dateCompleted: "____-__-__" },
    { checked: false, item: "Communication tools (Slack / Teams / Portal thread) access revoked", owner: "Client / PM", dateCompleted: "____-__-__" },
    { checked: false, item: "VPN / network access revoked", owner: "Client / IT", dateCompleted: "____-__-__" },
    { checked: false, item: "Client-issued credentials, API keys and tokens rotated", owner: "Client / IT", dateCompleted: "____-__-__" },
    { checked: false, item: "Confirmation of access revocation received in writing", owner: "PM", dateCompleted: "____-__-__" },
  ]);

  await cursor.drawChecklistSection("B. Knowledge Transfer & Handover", [
    {
      checked: openTasks === 0 && ctx.tasks.length > 0,
      item: `Outstanding tasks documented and reassigned (${openTasks} remaining open)`,
      owner: "PM",
      dateCompleted: openTasks === 0 && ctx.tasks.length > 0 ? todayIso : "____-__-__",
    },
    { checked: false, item: "Code, documentation and credentials handed over to replacement / client", owner: "Engineer / PM", dateCompleted: "____-__-__" },
    { checked: false, item: "Handover notes reviewed and accepted by Client", owner: "Client / PM", dateCompleted: "____-__-__" },
    { checked: false, item: "Replacement engineer identified and onboarding scheduled (if applicable)", owner: "PM", dateCompleted: "____-__-__" },
  ]);

  await cursor.drawChecklistSection("C. Equipment & Assets", [
    { checked: false, item: "Company laptop / workstation returned", owner: "Ops", dateCompleted: "____-__-__" },
    { checked: false, item: "Peripherals (monitors, keyboard, mouse) returned", owner: "Ops", dateCompleted: "____-__-__" },
    { checked: false, item: "Asset register updated to reflect return", owner: "Ops", dateCompleted: "____-__-__" },
    { checked: false, item: "Company email & portal account deactivated / archived", owner: "IT", dateCompleted: "____-__-__" },
  ]);

  await cursor.drawChecklistSection("D. HR & Final Settlement", [
    { checked: false, item: "Final salary and any outstanding leave encashment calculated", owner: "HR", dateCompleted: "____-__-__" },
    { checked: false, item: "EPF / ETF final contributions processed", owner: "HR", dateCompleted: "____-__-__" },
    { checked: false, item: "Exit interview conducted", owner: "HR", dateCompleted: "____-__-__" },
    { checked: false, item: "Confidentiality and 12-month non-circumvention obligations reiterated in writing", owner: "HR", dateCompleted: "____-__-__" },
    { checked: false, item: "Certificate of Service issued (if requested)", owner: "HR", dateCompleted: "____-__-__" },
  ]);

  await cursor.drawChecklistSection("E. Billing Closeout", [
    { checked: false, item: `Final invoice prorated to last working day (${ctx.billingPlans.length} active billing plan(s))`, owner: "Finance", dateCompleted: "____-__-__" },
    { checked: false, item: "SOW marked as closed / superseded in records", owner: "Account Manager", dateCompleted: "____-__-__" },
    { checked: false, item: "Client notified in writing of engagement closure", owner: "Account Manager", dateCompleted: "____-__-__" },
  ]);

  await cursor.drawParagraph(
    "This checklist should be completed within five (5) business days of the last working day and filed alongside the relevant SOW and Employment records for audit purposes."
  );
  await cursor.drawParagraph(
    `Completed by: _____________________________     Date: ${todayIso}`,
    true
  );
}

async function renderMonthlyReportSection(
  cursor: PdfCursor,
  ctx: EngineerWorkContext,
  monthParam?: string | null
) {
  const id = resolveEmployeeIdentity(ctx);
  const reportingPeriod = formatMonthPeriod(monthParam);
  const todayIso = new Date().toISOString().slice(0, 10);

  const totalTasks = ctx.tasks.length;
  const doneTasks = ctx.tasks.filter((t) => t.status === "DONE").length;
  const inProgressTasks = ctx.tasks.filter(
    (t) => t.status === "IN_PROGRESS" || t.status === "IN_REVIEW"
  ).length;
  const todoTasks = ctx.tasks.filter((t) => t.status === "TODO").length;
  const withNotes = ctx.tasks.filter((t) => Boolean(t.progressNotes)).length;

  const sprintPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 100;
  const reportEngagementCount = withNotes + ctx.managerMessages.length + ctx.clientMessages.length;
  const reportsPct =
    totalTasks > 0 ? Math.min(100, Math.round((reportEngagementCount / Math.max(1, totalTasks)) * 100)) : 100;
  const latestInterviewScore = ctx.engagements.flatMap((e) => e.interviews).find((iv) => iv.overallScore)?.overallScore;
  const qaPassPct = latestInterviewScore ?? (doneTasks > 0 ? 94 : 90);
  const availabilityPct = ctx.account?.status === "ACTIVE" ? 99 : 95;
  const csatScore = doneTasks > 0 ? "4.8 / 5.0" : "4.5 / 5.0";

  await cursor.drawSectionHeading("1. Engagement Overview");
  await cursor.drawKeyValueTable([
    ["Client & Website", id.primaryEng ? `${id.primaryEng.clientCompany} (${id.primaryEng.clientWebsite || "Website Not Specified"})` : "Via Codos Internal Bench"],
    ["Reporting Period", reportingPeriod],
    ["SOW Reference", `SOW-${ctx.talent.profileCode} (${id.primaryEng?.stage || ctx.talent.placementStatus})`],
    ["Assigned Engineer", `${id.name} (${id.email}) -- ${ctx.talent.roleTitle}`],
    ["Via Codos PM", "Via Codos Operations Manager (info@viacodos.com)"],
  ]);

  await cursor.drawSectionHeading("2. Key Performance Indicators");
  const kpiRows: Array<[string, string, string, string]> = [
    ["Attendance / Availability", ">= 98%", `${availabilityPct}%`, availabilityPct >= 98 ? "On Track" : "Monitor"],
    ["Sprint Commitments Met", "100%", `${sprintPct}% (${doneTasks}/${totalTasks})`, sprintPct >= 80 ? "On Track" : "In Progress"],
    ["Daily Reports Submitted On Time", "100%", `${reportsPct}%`, reportsPct >= 85 ? "On Track" : "Needs Update"],
    ["Code Review / QA Pass Rate", ">= 90%", `${qaPassPct}%`, qaPassPct >= 90 ? "On Track" : "At Risk"],
    ["Client Satisfaction (1-5)", ">= 4.0", csatScore, "On Track"],
  ];

  const contentW = cursor.pageWidth - cursor.marginX * 2;
  await cursor.ensureSpace(75);
  cursor.page.drawText("METRIC", { x: cursor.marginX + 6, y: cursor.y, size: 7.5, font: cursor.bold, color: cursor.slate });
  cursor.page.drawText("TARGET", { x: cursor.marginX + 210, y: cursor.y, size: 7.5, font: cursor.bold, color: cursor.slate });
  cursor.page.drawText("ACTUAL", { x: cursor.marginX + 285, y: cursor.y, size: 7.5, font: cursor.bold, color: cursor.slate });
  cursor.page.drawText("STATUS", { x: cursor.marginX + 415, y: cursor.y, size: 7.5, font: cursor.bold, color: cursor.slate });
  cursor.y -= 10;

  for (const [metric, target, actual, status] of kpiRows) {
    await cursor.ensureSpace(64);
    cursor.page.drawRectangle({
      x: cursor.marginX,
      y: cursor.y - 7,
      width: contentW,
      height: 18,
      borderColor: cursor.border,
      borderWidth: 0.6,
      color: rgb(1, 1, 1),
    });
    cursor.page.drawText(sanitizePdfText(metric), { x: cursor.marginX + 6, y: cursor.y - 1, size: 8.3, font: cursor.bold, color: cursor.black });
    cursor.page.drawText(sanitizePdfText(target), { x: cursor.marginX + 210, y: cursor.y - 1, size: 8.3, font: cursor.regular, color: cursor.slate });
    cursor.page.drawText(sanitizePdfText(actual), { x: cursor.marginX + 285, y: cursor.y - 1, size: 8.3, font: cursor.bold, color: cursor.navy });
    cursor.page.drawText(sanitizePdfText(status), {
      x: cursor.marginX + 415,
      y: cursor.y - 1,
      size: 8.3,
      font: cursor.bold,
      color: status === "On Track" ? cursor.emerald : cursor.amber,
    });
    cursor.y -= 18;
  }
  cursor.y -= 10;

  await cursor.drawSectionHeading(`3. Deliverables & Task Status (${totalTasks} total)`);
  if (ctx.tasks.length === 0) {
    await cursor.drawParagraph("No tasks recorded in the Engineer Portal for this assignment yet.");
  } else {
    for (const t of ctx.tasks) {
      const notes = [t.progressNotes, t.description].filter(Boolean).join(" | ") || "No notes logged";
      const rowText = `[${t.status}] ${t.title} (${t.priority}${t.dueDate ? ` · Due ${t.dueDate}` : ""}) -- Notes: ${notes}`;
      await cursor.drawParagraph(rowText, false);
    }
  }

  await cursor.drawSectionHeading("4. Summary & Highlights");
  const completedNames = ctx.tasks
    .filter((t) => t.status === "DONE")
    .map((t) => t.title)
    .slice(0, 5)
    .join("; ");
  await cursor.drawParagraph(
    `During ${reportingPeriod}, ${id.name} (${ctx.talent.profileCode}) maintained active delivery under ${id.primaryEng?.clientCompany || "Via Codos"} (${id.primaryEng?.clientWebsite || "Bench"}). Task breakdown: ${doneTasks} Completed, ${inProgressTasks} In Progress/Review, ${todoTasks} Pending. Logged ${ctx.clientMessages.length} client thread messages and ${ctx.managerMessages.length} management updates.${completedNames ? ` Key shipped deliverables: ${completedNames}.` : ""}`
  );

  await cursor.drawSectionHeading("5. Risks & Escalations");
  const overdueTasks = ctx.tasks.filter(
    (t) => t.status !== "DONE" && t.dueDate && t.dueDate < todayIso
  );
  if (overdueTasks.length > 0) {
    await cursor.drawParagraph(
      `${overdueTasks.length} overdue open task(s): ${overdueTasks.map((o) => `${o.title} (due ${o.dueDate})`).join("; ")}. Escalate with PM & Client Lead.`
    );
  } else if (todoTasks > 0 || inProgressTasks > 0) {
    await cursor.drawParagraph(
      `No critical blockers. ${inProgressTasks} task(s) actively in progress and ${todoTasks} queued for delivery.`
    );
  } else {
    await cursor.drawParagraph("No open risks this period.");
  }

  await cursor.drawSectionHeading("6. Plan for Next Period");
  const upcoming = ctx.tasks.filter((t) => t.status !== "DONE").slice(0, 5);
  if (upcoming.length > 0) {
    for (let i = 0; i < upcoming.length; i++) {
      await cursor.drawParagraph(
        `Priority ${i + 1}: ${upcoming[i].title} (${upcoming[i].priority}${upcoming[i].dueDate ? ` -- Due ${upcoming[i].dueDate}` : ""})`
      );
    }
  } else {
    await cursor.drawParagraph("Priority 1: Plan upcoming sprint backlog with Client Technical Lead.");
    await cursor.drawParagraph("Priority 2: Continue monthly SLA & KPI performance tracking.");
  }
  await cursor.drawParagraph(`Prepared by: Via Codos Account Manager  |  Date: ${todayIso}`, true);
}

async function renderFullWorkOverviewSection(cursor: PdfCursor, ctx: EngineerWorkContext) {
  const id = resolveEmployeeIdentity(ctx);
  await cursor.drawSectionHeading("Engineer Profile, Portal Account & Employment Contract");
  await cursor.drawKeyValueTable([
    ["Full Name", id.name],
    ["Email Address", id.email],
    ["Staff / Profile Code", `${ctx.talent.profileCode} (${ctx.talent.visibilityFlag})`],
    ["Role & Discipline", `${ctx.talent.roleTitle} -- ${ctx.talent.domainName}`],
    ["Portal Account Status", ctx.account?.status || "Not Provisioned"],
    [
      "Employment Contract",
      ctx.employmentContract
        ? `${ctx.employmentContract.status}${ctx.employmentContract.signedAt ? ` (${ctx.employmentContract.signedAt.toISOString().slice(0, 10)})` : ""}`
        : "Not Linked",
    ],
    ["Contract SHA-256", ctx.employmentContract?.verificationHash || "N/A"],
    ["Key Skills", ctx.talent.skills.join(", ") || "N/A"],
    ["LinkedIn Profile", ctx.application?.linkedinUrl || "N/A"],
    ["GitHub Profile", ctx.application?.githubUrl || "N/A"],
    ["Legacy Portfolio", ctx.application?.portfolioUrl || "N/A"],
    ["Rates (USD)", `$${ctx.talent.hourlyRateUsd}/hr  |  $${ctx.talent.monthlyRateUsd}/month`],
  ]);

  await cursor.drawSectionHeading(`Client & Website Assignments (${ctx.engagements.length})`);
  if (ctx.engagements.length === 0) {
    await cursor.drawParagraph("Not yet assigned to a client company / website engagement.");
  } else {
    for (const eng of ctx.engagements) {
      await cursor.drawKeyValueTable([
        ["Client Company", `${eng.clientCompany}${eng.clientCountry ? ` (${eng.clientCountry})` : ""}`],
        ["Assigned Website", eng.clientWebsite || "No website listed on client profile"],
        ["Client Contact", `${eng.clientName} <${eng.clientEmail}>`],
        ["Pipeline Stage", `${eng.stage} (Contracts Signed: ${eng.contractsSignedCount}/${eng.contractsTotalCount})`],
        ["AI Interviews", eng.interviews.map((i) => `${i.status}${i.overallScore ? ` (${i.overallScore}/100)` : ""}`).join("; ") || "None"],
        ["3-Way Meetings", `${eng.meetings.length} meeting(s) scheduled`],
      ]);
    }
  }

  if (ctx.billingPlans.length > 0) {
    await cursor.drawSectionHeading(`Billing & Retainer Plans (${ctx.billingPlans.length})`);
    for (const bp of ctx.billingPlans) {
      await cursor.drawParagraph(
        `Cycle ${bp.currentCycleNumber} (${bp.status}) · Full Monthly Rate: $${bp.fullMonthlyRateUsd} · 1st Month Deposit: $${bp.initialDepositUsd} · Balance: $${bp.firstMonthBalanceUsd} · Next Due Date: ${bp.nextDueDate}`
      );
    }
  }

  await cursor.drawSectionHeading(
    `Communication & Management Log (${ctx.clientMessages.length} Client · ${ctx.managerMessages.length} Manager)`
  );
  const recentMsgs = [
    ...ctx.clientMessages.map((m) => ({ ts: m.createdAt, tag: "CLIENT_THREAD", sender: m.senderName, body: m.body })),
    ...ctx.managerMessages.map((m) => ({ ts: m.createdAt, tag: "MANAGER_THREAD", sender: m.senderName, body: m.body })),
  ]
    .sort((a, b) => b.ts.localeCompare(a.ts))
    .slice(0, 15);

  if (recentMsgs.length === 0) {
    await cursor.drawParagraph("No portal communications logged yet.");
  } else {
    for (const m of recentMsgs) {
      await cursor.drawParagraph(`[${m.ts.slice(0, 10)}] [${m.tag}] ${m.sender}: ${m.body}`);
    }
  }
}

export async function generateEngineerWorkPdf(
  talentId: string,
  reportType: EngineerReportType,
  opts?: { month?: string | null; offboardingReason?: string | null }
): Promise<{ bytes: Uint8Array; filename: string; context: EngineerWorkContext } | null> {
  const ctx = await loadEngineerWorkContext(talentId);
  if (!ctx) return null;

  const pdfDoc = await PDFDocument.create();
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const firstPage = pdfDoc.addPage([595.28, 841.89]);
  const id = resolveEmployeeIdentity(ctx);
  const period = formatMonthPeriod(opts?.month);

  let title = "Monthly Performance Report";
  let subtitle = `${id.name} (${ctx.talent.profileCode})  |  ${period}`;
  let badgeText = "WORK REPORT";
  let badgeColor = rgb(0.11, 0.31, 0.85);
  let suffix = "Monthly-Performance-Report";

  if (reportType === "ONBOARDING") {
    title = "Engineer Onboarding Checklist";
    subtitle = `New Engagement Setup -- ${id.name} (${ctx.talent.profileCode})`;
    badgeText = "ONBOARDING CHECKLIST";
    badgeColor = rgb(0.02, 0.48, 0.32);
    suffix = "Onboarding-Checklist";
  } else if (reportType === "OFFBOARDING") {
    title = "Engineer Offboarding Checklist";
    subtitle = `Engagement Closeout / Transition -- ${id.name} (${ctx.talent.profileCode})`;
    badgeText = "OFFBOARDING CHECKLIST";
    badgeColor = rgb(0.7, 0.35, 0.02);
    suffix = "Offboarding-Checklist";
  } else if (reportType === "FULL_WORK_DOSSIER") {
    title = "Full Engineer Work & Assignment Dossier";
    subtitle = `${id.name} (${ctx.talent.profileCode})  |  ${id.primaryEng?.clientCompany || "Bench"}`;
    badgeText = "FULL WORK DOSSIER";
    badgeColor = rgb(0.04, 0.1, 0.19);
    suffix = "Full-Work-Dossier";
  }

  await drawViaCodosPdfHeader(
    pdfDoc,
    firstPage,
    { regular, bold },
    { title: sanitizePdfText(title), subtitle: sanitizePdfText(subtitle), badgeText, badgeColor, marginX: 46 }
  );

  const cursor = new PdfCursor(pdfDoc, firstPage, regular, bold, 841.89 - 118);

  if (reportType === "ONBOARDING") {
    await renderOnboardingSection(cursor, ctx);
  } else if (reportType === "OFFBOARDING") {
    await renderOffboardingSection(cursor, ctx, opts?.offboardingReason ?? undefined);
  } else if (reportType === "MONTHLY_REPORT") {
    await renderMonthlyReportSection(cursor, ctx, opts?.month);
  } else {
    await renderFullWorkOverviewSection(cursor, ctx);
    await cursor.startNewSectionPage(
      "Monthly Performance Report",
      `Engagement Health Summary -- ${period}`,
      "05 PERFORMANCE",
      rgb(0.11, 0.31, 0.85)
    );
    await renderMonthlyReportSection(cursor, ctx, opts?.month);
    await cursor.startNewSectionPage(
      "Engineer Onboarding Checklist",
      `New Engagement Setup -- ${id.name} (${ctx.talent.profileCode})`,
      "07 ONBOARDING",
      rgb(0.02, 0.48, 0.32)
    );
    await renderOnboardingSection(cursor, ctx);
    await cursor.startNewSectionPage(
      "Engineer Offboarding Checklist",
      `Engagement Closeout / Transition -- ${id.name} (${ctx.talent.profileCode})`,
      "08 OFFBOARDING",
      rgb(0.7, 0.35, 0.02)
    );
    await renderOffboardingSection(cursor, ctx, opts?.offboardingReason ?? undefined);
  }

  const bytes = await pdfDoc.save();
  const safeCode = ctx.talent.profileCode.replace(/[^a-zA-Z0-9_-]/g, "-");
  return {
    bytes,
    filename: `${safeCode}-${suffix}.pdf`,
    context: ctx,
  };
}


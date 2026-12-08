import crypto from "node:crypto";
import path from "node:path";
import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getAdminSession, hasAdminRole, hashPassword } from "../../../next-lib/auth";
import { recordAuditLog } from "../../../next-lib/audit";
import { dispatchEmail, resolvePublicSiteUrl } from "../../../next-lib/email";
import {
  createPortalNotifications,
  lookupAdminNotifyEmail,
} from "../../../next-lib/notifications";
import { anonymizeTalentText, safeJsonParse, validateEmailAddress, validatePhoneNumber, validateRequiredHttpUrl } from "../../../next-lib/sanitize";
import { sanitizeRichHtml, validateAndScanUploadBuffer } from "../../../next-lib/security";
import { storeFileBytes } from "../../../next-lib/storage";
import type { CustomCvDossierData } from "../../../next-lib/custom-cv-pdf";
import {
  createPaymentTransaction,
  ensureCycleInvoiceForPlan,
  getCycleDueDetails,
  listAllBillingPlansForAdmin,
  listAllInvoicesForAdmin,
  listAllPaymentTransactionsForAdmin,
  markBillingReminderSent,
  markPaymentTransactionPaid,
  pauseActiveBillingPlansForTalent,
  setBillingCollaborationLock,
  updateBillingPlanByAdmin,
} from "../../../next-lib/payment-store";
import {
  listAllProjectTaskUnitsForAdmin,
  updateProjectTaskUnitByAdmin,
} from "../../../next-lib/project-task-store";
import { listEngineerPortalAccounts } from "../../../next-lib/engineer-store";
import {
  deleteClientCompletely,
  releaseEngineerToAvailableBench,
} from "../../../next-lib/admin-cleanup";
import {
  listInterviewMetaMap,
  upsertExternalInterviewMeeting,
  upsertInterviewMeta,
} from "../../../next-lib/google-drive";
import {
  getLiveMeetingPlatformLabel,
  normalizeLiveMeetingPlatform,
} from "../../../next-lib/interview-policy";
import {
  formatMeetingScheduleSummary,
  isValidIanaTimezone,
  localSlotToUtcIso,
} from "../../../next-lib/timezone";
import { listManagementMeetingMetaMap } from "../../../next-lib/management-store";
import {
  canAdminEditSignatureRequest,
  ensurePipelineSignatureSuiteForRequest,
  isCustomCvReleasedLocked,
  isPipelineContractReleasedLocked,
  prepareEngineerEmploymentContractDraft,
  releaseEngineerEmploymentContractForPipeline,
  sortPipelineSignatureRequests,
} from "../../../next-lib/legal-templates";

const PIPELINE_ROLES = ["SUPER_ADMIN", "RECRUITER"];

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, PIPELINE_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  const [
    clients,
    rawRequests,
    inquiries,
    rawPlans,
    projectUnits,
    rawInvoices,
    paymentTransactions,
    pipelineSignatures,
    engineerContracts,
    engineerAccounts,
  ] = await Promise.all([
    prisma.clientUser.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.profileRequest.findMany({
      include: {
        client: {
          select: {
            id: true,
            name: true,
            email: true,
            companyName: true,
            verificationStatus: true,
          },
        },
        talent: {
          select: {
            id: true,
            profileCode: true,
            displayName: true,
            roleTitle: true,
            domainName: true,
            summary: true,
            skillsJson: true,
            yearsExperience: true,
            projectsJson: true,
            industriesJson: true,
            availability: true,
            placementStatus: true,
            monthlyRateUsd: true,
            internalCandidateId: true,
          },
        },
        interviews: { orderBy: { createdAt: "desc" } },
        meetings: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.staffingInquiry.findMany({ orderBy: { createdAt: "desc" } }),
    listAllBillingPlansForAdmin(),
    listAllProjectTaskUnitsForAdmin(),
    listAllInvoicesForAdmin(),
    listAllPaymentTransactionsForAdmin(),
    prisma.signatureRequest.findMany({
      where: { pipelineRequestId: { not: null } },
      select: {
        id: true,
        pipelineRequestId: true,
        documentTitle: true,
        status: true,
        token: true,
        signedAt: true,
        createdBy: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.signatureRequest.findMany({
      where: { createdBy: { startsWith: "engineer-engagement:" } },
      select: {
        id: true,
        token: true,
        documentTitle: true,
        status: true,
        createdBy: true,
        createdAt: true,
        signedAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    listEngineerPortalAccounts(),
  ]);

  const appIds = Array.from(
    new Set(
      rawRequests
        .map((r) => r.talent.internalCandidateId)
        .filter((x): x is string => Boolean(x))
    )
  );
  const requestTalentIds = Array.from(new Set(rawRequests.map((r) => r.talent.id)));
  const appWhereOr: Array<Record<string, unknown>> = [];
  if (appIds.length > 0) appWhereOr.push({ id: { in: appIds } });
  if (requestTalentIds.length > 0) {
    appWhereOr.push({ convertedProfileId: { in: requestTalentIds } });
  }

  const [applications, interviewMetaMap, meetingMetaMap] = await Promise.all([
    appWhereOr.length > 0
      ? prisma.jobApplication.findMany({
          where: { OR: appWhereOr },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    listInterviewMetaMap(rawRequests.flatMap((r) => r.interviews.map((iv) => iv.id))),
    listManagementMeetingMetaMap(rawRequests.flatMap((r) => r.meetings.map((m) => m.id))),
  ]);

  const accByTalentId = new Map(engineerAccounts.map((a) => [a.talentId, a]));
  const appById = new Map(applications.map((a) => [a.id, a]));
  const appByConvertedTalent = new Map(
    applications
      .filter((a) => Boolean(a.convertedProfileId))
      .map((a) => [String(a.convertedProfileId), a])
  );
  const engContractByPipeId = new Map<string, (typeof engineerContracts)[number]>();
  for (const ec of engineerContracts) {
    const parts = String(ec.createdBy || "").split(":");
    const pid = parts[1];
    if (pid && !engContractByPipeId.has(pid)) {
      engContractByPipeId.set(pid, ec);
    }
  }

  const requests = rawRequests.map((r) => {
    const matchedApp =
      (r.talent.internalCandidateId ? appById.get(r.talent.internalCandidateId) : undefined) ??
      appByConvertedTalent.get(r.talent.id) ??
      null;
    const matchedAcc = accByTalentId.get(r.talent.id) ?? null;
    const resolvedCvUrl = matchedAcc?.cvFileUrl || matchedApp?.cvFileUrl || null;
    const resolvedCvName = matchedAcc?.cvOriginalName || matchedApp?.cvOriginalName || null;
    const reqSignatures = pipelineSignatures.filter((s) => s.pipelineRequestId === r.id);
    const ec = engContractByPipeId.get(r.id) ?? null;
    return {
      ...r,
      interviews: r.interviews.map((iv) => {
        const m = interviewMetaMap.get(iv.id);
        return {
          ...iv,
          interviewMode: m?.interviewMode || "AI",
          meetingCode: m?.meetingCode || null,
          meetingUrl: m?.meetingCode ? `/meeting/${m.meetingCode}` : null,
          meetingPlatform: m?.meetingPlatform || (m?.interviewMode === "LIVE" ? "VIACODOS" : null),
          externalMeetingUrl: m?.externalMeetingUrl || null,
          externalMeetingId: m?.externalMeetingId || null,
          externalMeetingPassword: m?.externalMeetingPassword || null,
          targetDriveFolderId: m?.targetDriveFolderId || null,
          driveFileUrl: m?.driveFileUrl || null,
          driveFileName: m?.driveFileName || null,
          driveUploadStatus: m?.driveUploadStatus || "NOT_STARTED",
          driveUploadError: m?.driveUploadError || null,
        };
      }),
      meetings: r.meetings.map((mt) => {
        const meta = meetingMetaMap.get(mt.id);
        return {
          ...mt,
          meetingPlatform: meta?.meetingPlatform || null,
          externalMeetingUrl:
            meta?.externalMeetingUrl ||
            (mt.meetingLink && /^https?:\/\//i.test(mt.meetingLink) ? mt.meetingLink : null),
          externalMeetingId: meta?.externalMeetingId || null,
          externalMeetingPassword: meta?.externalMeetingPassword || null,
        };
      }),
      releasedDossier: safeJsonParse<CustomCvDossierData | null>(r.releasedDossierJson, null),
      isCustomCvLocked: isCustomCvReleasedLocked(r),
      isClientContractsLocked:
        ["PAYMENT", "HIRED"].includes(r.stage) ||
        (reqSignatures.length > 0 &&
          reqSignatures.every((s) => isPipelineContractReleasedLocked(s, r.stage))),
      signatureRequests: reqSignatures,
      engineerContract: ec
        ? {
            id: ec.id,
            token: ec.token,
            status: ec.status,
            documentTitle: ec.documentTitle,
            createdAt: ec.createdAt,
            signedAt: ec.signedAt,
            pdfUrl: ec.status === "SIGNED" ? `/api/sign/${ec.token}/pdf` : `/sign/${ec.token}`,
          }
        : null,
      submittedCv: matchedApp || resolvedCvUrl
        ? {
            applicationId: matchedApp?.id || null,
            applicantName: matchedApp?.applicantName || matchedAcc?.name || r.talent.displayName || r.talent.profileCode,
            applicantEmail: matchedApp?.applicantEmail || matchedAcc?.email || "",
            applicantPhone: matchedApp?.applicantPhone || null,
            linkedinUrl: matchedApp?.linkedinUrl || null,
            githubUrl: matchedApp?.githubUrl || null,
            portfolioUrl: matchedApp?.portfolioUrl || null,
            cvFileUrl: resolvedCvUrl,
            cvOriginalName: resolvedCvName,
            summary: matchedApp?.summary || r.talent.summary,
            yearsExperience: matchedApp?.yearsExperience || r.talent.yearsExperience,
            skills: matchedApp
              ? safeJsonParse<string[]>(matchedApp.skillsJson, [])
              : safeJsonParse<string[]>(r.talent.skillsJson, []),
            expectedMonthlyRateUsd: matchedApp?.expectedMonthlyRateUsd || r.talent.monthlyRateUsd,
          }
        : null,
    };
  });

  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const billingPlans = rawPlans.map((plan) => {
    const due = getCycleDueDetails(plan);
    const c = clientMap.get(plan.clientId);
    const activeInv = rawInvoices.find(
      (i) => i.planId === plan.id && i.cycleNumber === plan.currentCycleNumber
    );
    return {
      ...plan,
      planType: due.planType,
      priceConfigured: due.priceConfigured,
      paymentGateLocked: Boolean(Number(plan.paymentGateLocked ?? 0) === 1),
      amountDueNowUsd: due.amountUsd,
      cycleLabel: due.cycleLabel,
      clientCompany: c?.companyName || "Client",
      clientEmail: c?.email || "",
      clientName: c?.name || "",
      activeInvoiceNo: activeInv?.invoiceNo ?? null,
    };
  });

  const enrichedProjectUnits = projectUnits.map((u) => {
    const c = clientMap.get(u.clientId);
    return {
      ...u,
      clientCompany: c?.companyName || "Client",
      clientEmail: c?.email || "",
    };
  });

  const enrichedTransactions = paymentTransactions.map((tx) => {
    const c = clientMap.get(tx.clientId);
    return {
      ...tx,
      clientCompany: c?.companyName || "Client",
      clientEmail: c?.email || "",
    };
  });

  const clientByEmail = new Map(clients.map((c) => [c.email.toLowerCase(), c]));
  const enrichedInquiries = inquiries.map((inq) => {
    const refTag = `[Custom Request ${inq.referenceCode}]`;
    const linkedRequests = requests
      .filter((r) => String(r.requestNotes || "").includes(refTag))
      .map((r) => ({
        id: r.id,
        stage: r.stage,
        profileCode: r.talent.profileCode,
        companyName: r.client.companyName,
      }));
    const matchedClient = clientByEmail.get(inq.email.toLowerCase()) || null;
    return {
      ...inq,
      linkedRequests,
      matchedClientId: matchedClient?.id ?? null,
      matchedClientVerification: matchedClient?.verificationStatus ?? null,
    };
  });

  return NextResponse.json({
    clients,
    requests,
    inquiries: enrichedInquiries,
    billingPlans,
    projectUnits: enrichedProjectUnits,
    invoices: rawInvoices,
    paymentTransactions: enrichedTransactions,
  });
}

async function releaseCustomCvForPipelineRequest(params: {
  pipe: {
    id: string;
    clientId: string;
    talentId: string;
    stage: string;
    adminApprovalNotes: string | null;
    approvedAt: Date | null;
    releasedDossierJson: string | null;
    client: { id: string; name: string; email: string; companyName: string };
    talent: {
      id: string;
      profileCode: string;
      displayName?: string | null;
      roleTitle: string;
      summary: string;
      yearsExperience: number;
      availability: string;
      skillsJson: string;
      projectsJson: string;
      industriesJson: string;
    };
  };
  cvInput: Partial<CustomCvDossierData>;
  rawNotes?: string | null;
  uploadedCustomCvFile: File | null;
  clearUploadedCustomCv?: boolean;
  isInitialApprove: boolean;
  actorEmail: string;
  siteUrl?: string;
}) {
  const {
    pipe,
    cvInput,
    rawNotes,
    uploadedCustomCvFile,
    clearUploadedCustomCv,
    isInitialApprove,
    actorEmail,
    siteUrl,
  } = params;

  const existingDossier = safeJsonParse<CustomCvDossierData | null>(pipe.releasedDossierJson, null);
  let uploadedCustomCvPath: string | null = existingDossier?.uploadedCustomCvPath ?? null;
  let uploadedCustomCvName: string | null = existingDossier?.uploadedCustomCvName ?? null;

  if (uploadedCustomCvFile) {
    const buffer = Buffer.from(await uploadedCustomCvFile.arrayBuffer());
    const scan = await validateAndScanUploadBuffer(
      uploadedCustomCvFile.name,
      uploadedCustomCvFile.type,
      buffer,
      "cv"
    );
    if (!scan.ok) {
      return { error: scan.error || "Invalid custom CV file.", status: 400 as const };
    }
    if (scan.mimeType !== "application/pdf") {
      return { error: "Custom CV file upload must be a clean PDF document.", status: 400 as const };
    }
    await storeFileBytes("custom-cvs", scan.safeFilename, buffer, "application/pdf");
    uploadedCustomCvPath = scan.safeFilename;
    uploadedCustomCvName = uploadedCustomCvFile.name;
  } else if (clearUploadedCustomCv) {
    uploadedCustomCvPath = null;
    uploadedCustomCvName = null;
  }

  const defaultSkills = safeJsonParse<string[]>(pipe.talent.skillsJson, []);
  const defaultProjects = safeJsonParse<
    Array<{ title: string; scope: string; outcome: string; stack?: string[] }>
  >(pipe.talent.projectsJson, []).map((proj) => ({
    ...proj,
    title: anonymizeTalentText(proj.title, { displayName: pipe.talent.displayName }),
    scope: anonymizeTalentText(proj.scope, { displayName: pipe.talent.displayName }),
    outcome: anonymizeTalentText(proj.outcome, { displayName: pipe.talent.displayName }),
  }));
  const defaultIndustries = safeJsonParse<string[]>(pipe.talent.industriesJson, []);

  const skillsList = Array.isArray(cvInput.architectureStrengths)
    ? cvInput.architectureStrengths.map((s) => String(s).trim()).filter(Boolean)
    : defaultSkills;
  const approvalNotes =
    String(rawNotes ?? cvInput.adminNotes ?? "").trim() ||
    pipe.adminApprovalNotes ||
    "Approved for full anonymized CV dossier release and AI interview scheduling.";

  const rawProjects =
    Array.isArray(cvInput.projects) && cvInput.projects.length > 0 ? cvInput.projects : defaultProjects;
  const sanitizedProjects = rawProjects.map((proj) => ({
    ...proj,
    title: anonymizeTalentText(proj.title, { displayName: pipe.talent.displayName }),
    scope: anonymizeTalentText(proj.scope, { displayName: pipe.talent.displayName }),
    outcome: anonymizeTalentText(proj.outcome, { displayName: pipe.talent.displayName }),
  }));

  const dossier: CustomCvDossierData = {
    profileCode: pipe.talent.profileCode,
    headline: anonymizeTalentText(String(cvInput.headline || pipe.talent.roleTitle).trim(), {
      displayName: pipe.talent.displayName,
    }),
    executiveSummary: anonymizeTalentText(
      String(cvInput.executiveSummary || pipe.talent.summary).trim(),
      { displayName: pipe.talent.displayName }
    ),
    yearsExperience: Number(cvInput.yearsExperience || pipe.talent.yearsExperience || 5),
    architectureStrengths: skillsList.length > 0 ? skillsList : defaultSkills.slice(0, 6),
    timezoneOverlap:
      String(cvInput.timezoneOverlap || "").trim() || "4–8 hours overlap with US / UK / EU / AU",
    availability: String(cvInput.availability || pipe.talent.availability).trim(),
    industries:
      Array.isArray(cvInput.industries) && cvInput.industries.length > 0
        ? cvInput.industries.map((i) => String(i).trim()).filter(Boolean)
        : defaultIndustries,
    vettingScores: cvInput.vettingScores || {
      technicalScreening: "95/100",
      systemDesign: "93/100",
      communication: "96/100",
    },
    projects: sanitizedProjects,
    educationAndCertifications: cvInput.educationAndCertifications
      ? String(cvInput.educationAndCertifications).trim()
      : undefined,
    customHighlights: cvInput.customHighlights ? String(cvInput.customHighlights).trim() : undefined,
    projectPlan:
      cvInput.projectPlan &&
      (cvInput.projectPlan.isProjectBased ||
        cvInput.projectPlan.planDescription ||
        cvInput.projectPlan.deadline ||
        cvInput.projectPlan.planTitle)
        ? {
            isProjectBased: Boolean(cvInput.projectPlan.isProjectBased ?? true),
            planTitle: cvInput.projectPlan.planTitle
              ? String(cvInput.projectPlan.planTitle).trim()
              : undefined,
            deadline: cvInput.projectPlan.deadline
              ? String(cvInput.projectPlan.deadline).trim()
              : undefined,
            targetCountry: cvInput.projectPlan.targetCountry
              ? String(cvInput.projectPlan.targetCountry).trim()
              : undefined,
            costSavingExpectation: cvInput.projectPlan.costSavingExpectation
              ? String(cvInput.projectPlan.costSavingExpectation).trim()
              : undefined,
            expertiseLevel: cvInput.projectPlan.expertiseLevel
              ? String(cvInput.projectPlan.expertiseLevel).trim()
              : undefined,
            planDescription: cvInput.projectPlan.planDescription
              ? String(cvInput.projectPlan.planDescription).trim()
              : undefined,
          }
        : existingDossier?.projectPlan,
    adminNotes: approvalNotes,
    uploadedCustomCvPath,
    uploadedCustomCvName,
    releasedAt: new Date().toISOString(),
    releasedBy: actorEmail,
  };

  const updated = await prisma.profileRequest.update({
    where: { id: pipe.id },
    data: {
      stage: isInitialApprove ? "APPROVED" : pipe.stage,
      adminApprovalNotes: approvalNotes,
      approvedAt: pipe.approvedAt ?? new Date(),
      approvedBy: actorEmail,
      releasedDossierJson: JSON.stringify(dossier),
    },
  });

  const baseUrl = (siteUrl || resolvePublicSiteUrl()).replace(/\/+$/, "");
  const directPipelineUrl = `${baseUrl}/portal?tab=staff&request=${pipe.id}`;

  await dispatchEmail({
    toEmail: pipe.client.email,
    subject: isInitialApprove
      ? `Full Anonymized CV Released: ${pipe.talent.profileCode} — Via Codos Client Portal`
      : `Updated Full Anonymized CV Released: ${pipe.talent.profileCode} — Via Codos Client Portal`,
    bodyText: `Dear ${pipe.client.name},\n\n${
      isInitialApprove
        ? `Your request for ${pipe.talent.profileCode} (${dossier.headline || pipe.talent.roleTitle}) has been approved and their full anonymized CV dossier is now released.`
        : `The full anonymized CV dossier for ${pipe.talent.profileCode} (${dossier.headline || pipe.talent.roleTitle}) has been updated and released.`
    }\n\nOpen Your Relevant Pipeline Directly:\n${directPipelineUrl}\n\nRegards,\nVia Codos Delivery Team`,
    relatedEntity: `ProfileRequest:${pipe.id}`,
  });

  await createPortalNotifications([
    {
      recipientRole: "CLIENT",
      recipientId: pipe.clientId,
      category: "PIPELINE",
      title: isInitialApprove
        ? `CV Released: ${pipe.talent.profileCode}`
        : `CV Updated: ${pipe.talent.profileCode}`,
      message: `${pipe.talent.profileCode} (${dossier.headline || pipe.talent.roleTitle}) is ready in your Client Portal. Review the dossier and schedule Step 3 Interview.`,
      linkUrl: "/portal",
    },
    ...(isInitialApprove
      ? [
          {
            recipientRole: "ENGINEER" as const,
            recipientId: pipe.talentId,
            category: "PIPELINE" as const,
            title: "Profile Released to Hiring Client",
            message: `Management released your anonymized dossier (${pipe.talent.profileCode}) to ${pipe.client.companyName} for interview review.`,
            linkUrl: "/engineer",
          },
        ]
      : []),
    {
      recipientRole: "ADMIN",
      recipientId: "ALL_ADMINS",
      category: "PIPELINE",
      title: isInitialApprove
        ? `Dossier Approved: ${pipe.talent.profileCode}`
        : `Dossier Updated: ${pipe.talent.profileCode}`,
      message: `Released ${pipe.talent.profileCode} to ${pipe.client.companyName}.`,
      linkUrl: "/admin?tab=PIPELINE",
    },
  ]);

  return { request: updated, dossier };
}

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, PIPELINE_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  try {
    const contentType = req.headers.get("content-type") || "";
    let body: Record<string, any>;
    let uploadedCustomCvFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      const rawJson = String(fd.get("payload") || "{}");
      body = safeJsonParse<Record<string, any>>(rawJson, {});
      body.action = String(fd.get("action") || body.action || "");
      body.requestId = String(fd.get("requestId") || body.requestId || "");
      const maybeFile = fd.get("customCvFile");
      if (maybeFile && typeof maybeFile === "object" && "arrayBuffer" in maybeFile && (maybeFile as File).size > 0) {
        uploadedCustomCvFile = maybeFile as File;
      }
    } else {
      body = await req.json();
    }

    const { action } = body;

    if (action === "VERIFY_CLIENT") {
      const updated = await prisma.clientUser.update({
        where: { id: body.clientId },
        data: {
          verificationStatus: body.status, // VERIFIED | REJECTED
          verificationNotes: body.notes || null,
          verifiedAt: body.status === "VERIFIED" ? new Date() : null,
        },
      });
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "VERIFY_CLIENT",
        entityType: "ClientUser",
        entityId: updated.id,
        entityLabel: updated.companyName,
        summary: `Set verification status of ${updated.companyName} to ${body.status}`,
      });
      const isVerified = body.status === "VERIFIED";
      try {
        await dispatchEmail({
          toEmail: updated.email,
          subject: isVerified
            ? `Account Verified — Via Codos Client Portal (${updated.companyName})`
            : `Account Verification Update — Via Codos (${updated.companyName})`,
          bodyText: isVerified
            ? `Dear ${updated.name},\n\nYour organization (${updated.companyName}) has been verified by Via Codos Management. You can now request full anonymized specialist profiles and schedule interviews in your Client Portal (/portal).\n\nVia Codos Delivery Team`
            : `Dear ${updated.name},\n\nYour organization (${updated.companyName}) verification status was updated to ${body.status}.${body.notes ? `\nNotes: ${body.notes}` : ""}\n\nPlease contact Via Codos Management for assistance.`,
          relatedEntity: `ClientUser:${updated.id}`,
        });
      } catch (emailErr) {
        console.error("Verify client email warning:", emailErr);
      }
      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: updated.id,
          category: "SYSTEM",
          title: isVerified ? "Company Account Verified" : `Verification Status: ${body.status}`,
          message: isVerified
            ? `${updated.companyName} is now verified. You can request specialist dossiers and schedule interviews.`
            : `${updated.companyName} verification status changed to ${body.status}.${body.notes ? ` (${body.notes})` : ""}`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "SYSTEM",
          title: `Client ${body.status}: ${updated.companyName}`,
          message: `${session.email} set ${updated.companyName} verification to ${body.status}.`,
          linkUrl: "/admin",
        },
      ]);
      return NextResponse.json({ client: updated });
    }

    if (action === "APPROVE_PROFILE_REQUEST" || action === "UPDATE_RELEASED_CUSTOM_CV") {
      const pipe = await prisma.profileRequest.findUnique({
        where: { id: String(body.requestId || "") },
        include: { client: true, talent: true },
      });
      if (!pipe) return NextResponse.json({ error: "Request not found." }, { status: 404 });
      if (isCustomCvReleasedLocked(pipe)) {
        return NextResponse.json(
          { error: "Custom CV has already been released to the client and is locked from further editing." },
          { status: 400 }
        );
      }

      const isInitialApprove =
        action === "APPROVE_PROFILE_REQUEST" || pipe.stage === "REQUESTED";
      const result = await releaseCustomCvForPipelineRequest({
        pipe,
        cvInput: (body.customCv || {}) as Partial<CustomCvDossierData>,
        rawNotes: body.notes,
        uploadedCustomCvFile,
        clearUploadedCustomCv: Boolean(body.clearUploadedCustomCv),
        isInitialApprove,
        actorEmail: session.email,
        siteUrl: resolvePublicSiteUrl(req),
      });
      if ("error" in result) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: isInitialApprove ? "APPROVE" : "UPDATE_CUSTOM_CV",
        entityType: "ProfileRequest",
        entityId: pipe.id,
        entityLabel: `${pipe.client.companyName} -> ${pipe.talent.profileCode}`,
        summary: `${isInitialApprove ? "Approved & released" : "Updated"} custom anonymized CV dossier for ${pipe.talent.profileCode} to ${pipe.client.companyName}`,
      });
      return NextResponse.json({ request: result.request, dossier: result.dossier });
    }

    if (action === "CREATE_CUSTOM_REQUEST") {
      const name = String(body.name || "").trim();
      const company = body.company ? String(body.company).trim() : null;
      const roleNeeded = body.roleNeeded ? String(body.roleNeeded).trim() : null;
      const domain = String(body.domain || "Software Engineering").trim();
      const skillsText = body.skillsText ? String(body.skillsText).trim() : null;
      const engagementModel = String(body.engagementModel || "Dedicated Full-Time").trim();
      const timeline = String(body.timeline || "Immediate (1–2 weeks)").trim();
      const timezoneOverlap = String(body.timezoneOverlap || "4–8 Hours UK / EU / US Overlap").trim();
      const message = String(body.message || "").trim();
      const headcount = Math.max(1, Number(body.headcount || 1));

      if (name.length < 2 || message.length < 10) {
        return NextResponse.json(
          { error: "Client name and technical requirement details (min 10 chars) are required." },
          { status: 400 }
        );
      }
      const emailCheck = validateEmailAddress(body.email);
      if (!emailCheck.valid) {
        return NextResponse.json({ error: emailCheck.error }, { status: 400 });
      }
      const phoneCheck = validatePhoneNumber(body.phone, false);
      if (!phoneCheck.valid) {
        return NextResponse.json({ error: phoneCheck.error }, { status: 400 });
      }

      const referenceCode = `VC-REQ-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const inquiry = await prisma.staffingInquiry.create({
        data: {
          referenceCode,
          name,
          email: emailCheck.normalized,
          company,
          phone: phoneCheck.normalized || null,
          serviceLine: "IT Outsourcing & Staff Augmentation",
          roleNeeded,
          domain,
          skillsText,
          headcount,
          engagementModel,
          timeline,
          timezoneOverlap,
          message,
          ndaRequired: Boolean(body.ndaRequired ?? true),
          status: "NEW",
        },
      });

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "CREATE_CUSTOM_REQUEST",
        entityType: "StaffingInquiry",
        entityId: inquiry.id,
        entityLabel: `${inquiry.referenceCode} (${inquiry.company || inquiry.name})`,
        summary: `Admin logged custom client request ${inquiry.referenceCode} for ${inquiry.company || inquiry.name}`,
      });

      return NextResponse.json({ inquiry });
    }

    if (action === "PROMOTE_CUSTOM_REQUEST") {
      const inquiryId = String(body.inquiryId || "").trim();
      const talentId = String(body.talentId || "").trim();
      if (!inquiryId || !talentId) {
        return NextResponse.json(
          { error: "Custom request ID and selected engineer profile are required." },
          { status: 400 }
        );
      }

      const [inquiry, talent] = await Promise.all([
        prisma.staffingInquiry.findUnique({ where: { id: inquiryId } }),
        prisma.talentProfile.findUnique({ where: { id: talentId } }),
      ]);
      if (!inquiry) return NextResponse.json({ error: "Custom request not found." }, { status: 404 });
      if (!talent) return NextResponse.json({ error: "Selected talent profile not found." }, { status: 404 });

      // Resolve existing ClientUser or provision a verified Client Portal account from the custom request
      let clientUser = body.clientId
        ? await prisma.clientUser.findUnique({ where: { id: String(body.clientId) } })
        : await prisma.clientUser.findUnique({ where: { email: inquiry.email.toLowerCase() } });

      let newlyCreatedAccount = false;
      if (!clientUser) {
        const tempSecret = crypto.randomBytes(16).toString("hex");
        clientUser = await prisma.clientUser.create({
          data: {
            name: inquiry.name,
            email: inquiry.email.toLowerCase(),
            passwordHash: hashPassword(tempSecret),
            companyName: inquiry.company || inquiry.name,
            phone: inquiry.phone || null,
            verificationStatus: "VERIFIED",
            verificationNotes: `Auto-verified via Custom Request ${inquiry.referenceCode}`,
            verifiedAt: new Date(),
          },
        });
        newlyCreatedAccount = true;
      } else if (clientUser.verificationStatus !== "VERIFIED") {
        clientUser = await prisma.clientUser.update({
          where: { id: clientUser.id },
          data: {
            verificationStatus: "VERIFIED",
            verificationNotes: `Verified by Admin during Custom Request ${inquiry.referenceCode}`,
            verifiedAt: clientUser.verifiedAt ?? new Date(),
          },
        });
      }

      const pipe = await prisma.profileRequest.create({
        data: {
          clientId: clientUser.id,
          talentId: talent.id,
          stage: "APPROVED",
          requestNotes: `[Custom Request ${inquiry.referenceCode}] ${inquiry.roleNeeded ? `${inquiry.roleNeeded} — ` : ""}${inquiry.message}`,
          approvedAt: new Date(),
          approvedBy: session.email,
        },
        include: { client: true, talent: true },
      });

      const siteUrl = resolvePublicSiteUrl(req);
      const result = await releaseCustomCvForPipelineRequest({
        pipe,
        cvInput: (body.customCv || {}) as Partial<CustomCvDossierData>,
        rawNotes: body.notes,
        uploadedCustomCvFile,
        isInitialApprove: true,
        actorEmail: session.email,
        siteUrl,
      });
      if ("error" in result) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }

      const updatedInquiry = await prisma.staffingInquiry.update({
        where: { id: inquiry.id },
        data: { status: "IN_PIPELINE" },
      });

      if (newlyCreatedAccount) {
        const nextPath = `/portal?tab=staff&request=${pipe.id}`;
        await dispatchEmail({
          toEmail: clientUser.email,
          subject: `Client Portal Ready [${inquiry.referenceCode}] — Inspect Your Released CV`,
          bodyText: `Dear ${clientUser.name},\n\nYour Via Codos Client Portal account (${clientUser.companyName}) has been provisioned for request ${inquiry.referenceCode}.\n\nSign in here (click "Forgot Password" with this email to set your password via OTP):\n${siteUrl}/portal/login?next=${encodeURIComponent(nextPath)}\n\nDirect Pipeline Link:\n${siteUrl}${nextPath}\n\nReview the released CV dossier for ${talent.profileCode} and schedule your Step 3 Interview.\n\nVia Codos Delivery Team`,
          relatedEntity: `StaffingInquiry:${inquiry.id}`,
        });
      }

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "PROMOTE_CUSTOM_REQUEST",
        entityType: "ProfileRequest",
        entityId: pipe.id,
        entityLabel: `${inquiry.referenceCode} -> ${talent.profileCode}`,
        summary: `Promoted Custom Request ${inquiry.referenceCode} (${clientUser.companyName}) into 6-stage pipeline with Custom CV for ${talent.profileCode}`,
      });

      return NextResponse.json({
        request: result.request,
        dossier: result.dossier,
        inquiry: updatedInquiry,
        newlyCreatedAccount,
      });
    }

    if (action === "UPDATE_INQUIRY_STATUS") {
      const updated = await prisma.staffingInquiry.update({
        where: { id: body.inquiryId },
        data: { status: body.status },
      });
      return NextResponse.json({ inquiry: updated });
    }

    if (action === "MARK_PLACED") {
      const pipe = await prisma.profileRequest.findUnique({
        where: { id: body.requestId },
        include: { client: true, talent: true },
      });
      if (!pipe) return NextResponse.json({ error: "Request not found." }, { status: 404 });
      await prisma.profileRequest.update({ where: { id: pipe.id }, data: { stage: "HIRED" } });
      await prisma.talentProfile.update({
        where: { id: pipe.talentId },
        data: { placementStatus: "PLACED" },
      });
      try {
        await dispatchEmail({
          toEmail: pipe.client.email,
          subject: `Specialist Placed & Active: ${pipe.talent.profileCode} — ${pipe.client.companyName}`,
          bodyText: `Dear ${pipe.client.name},\n\nCandidate ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) has been marked Placed & Hired for ${pipe.client.companyName}. You can now collaborate, assign tasks, and manage engagement inside /portal.\n\nVia Codos Delivery Team`,
          relatedEntity: `ProfileRequest:${pipe.id}`,
        });
      } catch (emailErr) {
        console.error("Mark placed email warning:", emailErr);
      }
      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: pipe.clientId,
          category: "ENGAGEMENT",
          title: `Specialist Placed: ${pipe.talent.profileCode}`,
          message: `${pipe.talent.profileCode} (${pipe.talent.roleTitle}) is now active under your team workspace.`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ENGINEER",
          recipientId: pipe.talentId,
          category: "ENGAGEMENT",
          title: `Engagement Confirmed: ${pipe.client.companyName}`,
          message: `You are now placed with ${pipe.client.companyName}. Watch your Tasks & Collaboration workspace in /engineer.`,
          linkUrl: "/engineer",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "ENGAGEMENT",
          title: `Marked Placed: ${pipe.talent.profileCode}`,
          message: `${pipe.talent.profileCode} marked PLACED with ${pipe.client.companyName}.`,
          linkUrl: "/admin",
        },
      ]);
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "MARK_PLACED",
        entityType: "TalentProfile",
        entityId: pipe.talentId,
        entityLabel: pipe.talentId,
        summary: `Marked talent profile Placed via pipeline request ${pipe.id}`,
      });
      return NextResponse.json({ ok: true });
    }

    if (action === "PREVIEW_ENGINEER_CONTRACT") {
      const prep = await prepareEngineerEmploymentContractDraft(String(body.requestId || ""));
      if ("error" in prep) {
        return NextResponse.json({ error: prep.error }, { status: prep.status });
      }
      return NextResponse.json({
        draft: {
          requestId: prep.pipe.id,
          signatureId: prep.existing?.id || null,
          status: prep.existing?.status || "DRAFT",
          alreadyReleased: Boolean(prep.existing),
          editable: prep.existing
            ? canAdminEditSignatureRequest(prep.existing) &&
              !isPipelineContractReleasedLocked(prep.existing, prep.pipe.stage)
            : true,
          engineerName: prep.engineerName,
          engineerEmail: prep.engineerEmail,
          documentTitle: prep.documentTitle,
          renderedHtml: prep.renderedHtml,
          token: prep.existing?.token || null,
        },
      });
    }

    if (action === "PREPARE_CLIENT_CONTRACTS") {
      const requestId = String(body.requestId || "").trim();
      const pipe = await prisma.profileRequest.findUnique({
        where: { id: requestId },
        include: { client: true, talent: true, meetings: true },
      });
      if (!pipe) {
        return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
      }
      const meetingFinished =
        pipe.meetings.some((m) => m.status === "COMPLETED") ||
        ["CONTRACT", "PAYMENT", "HIRED"].includes(pipe.stage);
      if (!meetingFinished) {
        return NextResponse.json(
          { error: "Finish the Step 4 Client Management meeting before preparing Client Contracts." },
          { status: 400 }
        );
      }
      await ensurePipelineSignatureSuiteForRequest({ ...pipe, client: pipe.client }, session.email);
      const docs = sortPipelineSignatureRequests(
        await prisma.signatureRequest.findMany({
          where: { pipelineRequestId: pipe.id },
          include: { document: { select: { slug: true } } },
          orderBy: { createdAt: "asc" },
        })
      );
      return NextResponse.json({
        contracts: docs.map((d) => ({
          id: d.id,
          token: d.token,
          documentTitle: d.documentTitle,
          documentVersion: d.documentVersion,
          renderedHtml: d.renderedHtml,
          status: d.status,
          editable:
            canAdminEditSignatureRequest(d) && !isPipelineContractReleasedLocked(d, pipe.stage),
          releasedLocked: isPipelineContractReleasedLocked(d, pipe.stage),
          signedAt: d.signedAt,
          slug: d.document?.slug || null,
        })),
      });
    }

    if (action === "UPDATE_CONTRACT_CONTENT") {
      const signatureId = String(body.signatureId || "").trim();
      const sig = await prisma.signatureRequest.findUnique({ where: { id: signatureId } });
      if (!sig) {
        return NextResponse.json({ error: "Contract signature record not found." }, { status: 404 });
      }
      const linkedPipe = sig.pipelineRequestId
        ? await prisma.profileRequest.findUnique({
            where: { id: sig.pipelineRequestId },
            select: { stage: true },
          })
        : null;
      if (
        !canAdminEditSignatureRequest(sig) ||
        isPipelineContractReleasedLocked(sig, linkedPipe?.stage)
      ) {
        return NextResponse.json(
          { error: "Contracts that have already been released or signed are locked and cannot be edited." },
          { status: 400 }
        );
      }
      const nextTitle = String(body.documentTitle || "").trim() || sig.documentTitle;
      const nextHtml = sanitizeRichHtml(String(body.renderedHtml || ""));
      if (!nextHtml || nextHtml.length < 20) {
        return NextResponse.json(
          { error: "Contract content cannot be empty." },
          { status: 400 }
        );
      }

      const preserveEngineerTag = String(sig.createdBy || "").startsWith("engineer-engagement:") ||
        String(sig.createdBy || "").startsWith("careers-registration:");
      const updated = await prisma.signatureRequest.update({
        where: { id: sig.id },
        data: {
          documentTitle: nextTitle,
          renderedHtml: nextHtml,
          createdBy: preserveEngineerTag
            ? sig.createdBy
            : body.notifyRecipient
              ? `admin-released:${session.email}`
              : `admin-edited:${session.email}`,
        },
      });

      const isUpdatedEngineerContract =
        String(updated.createdBy || "").startsWith("engineer-engagement:") ||
        String(updated.createdBy || "").startsWith("careers-registration:");

      if (body.notifyRecipient) {
        const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
        const signLink = siteUrl ? `${siteUrl}/sign/${updated.token}` : `/sign/${updated.token}`;
        if (!isUpdatedEngineerContract) {
          try {
            await dispatchEmail({
              toEmail: updated.clientEmail,
              subject: `Contract Ready for Signature: ${updated.documentTitle}`,
              bodyText: `Dear ${updated.clientName},\n\nVia Codos Management has prepared/updated your agreement "${updated.documentTitle}" for review and electronic signature.\n\nSign inside your portal or directly at:\n${signLink}\n\nRegards,\nVia Codos Legal & Management`,
              relatedEntity: `SignatureRequest:${updated.id}`,
            });
          } catch (emailErr) {
            console.error("Contract update email warning:", emailErr);
          }
        }

        if (updated.pipelineRequestId) {
          const p = await prisma.profileRequest.findUnique({
            where: { id: updated.pipelineRequestId },
            select: { clientId: true },
          });
          if (p) {
            await createPortalNotifications([
              {
                recipientRole: "CLIENT",
                recipientId: p.clientId,
                category: "AGREEMENT",
                title: `Agreement Ready: ${updated.documentTitle}`,
                message: `Admin finalized "${updated.documentTitle}". Review and sign it in Step 5.`,
                linkUrl: `/sign/${updated.token}`,
              },
            ]);
          }
        } else if (String(updated.createdBy || "").startsWith("engineer-engagement:")) {
          const parts = String(updated.createdBy).split(":");
          const talentId = parts[2];
          if (talentId) {
            await createPortalNotifications([
              {
                recipientRole: "ENGINEER",
                recipientId: talentId,
                category: "AGREEMENT",
                title: `Employment Agreement Ready: ${updated.documentTitle}`,
                message: `Management updated your Employment Agreement for review & signature.`,
                linkUrl: `/sign/${updated.token}`,
              },
            ]);
          }
        }
      }

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "UPDATE_CONTRACT_CONTENT",
        entityType: "SignatureRequest",
        entityId: updated.id,
        entityLabel: updated.documentTitle,
        summary: `Admin edited contract "${updated.documentTitle}" before signing (${updated.clientEmail}).`,
      });

      return NextResponse.json({ signatureRequest: updated });
    }

    if (action === "RELEASE_ENGINEER_CONTRACT") {
      const result = await releaseEngineerEmploymentContractForPipeline(
        String(body.requestId || ""),
        {
          documentTitle: body.documentTitle ? String(body.documentTitle) : undefined,
          renderedHtml: body.renderedHtml ? String(body.renderedHtml) : undefined,
        }
      );
      if ("error" in result) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      if (result.alreadyReleased && (body.documentTitle || body.renderedHtml)) {
        return NextResponse.json(
          { error: "Engineer Employment Agreement has already been released and cannot be edited." },
          { status: 400 }
        );
      }
      const sig = result.signatureRequest;

      if (!result.alreadyReleased) {
        const pipeForContract = await prisma.profileRequest.findUnique({
          where: { id: String(body.requestId || "") },
          select: { talentId: true, client: { select: { companyName: true } } },
        });
        await createPortalNotifications([
          ...(pipeForContract?.talentId
            ? [
                {
                  recipientRole: "ENGINEER" as const,
                  recipientId: pipeForContract.talentId,
                  category: "AGREEMENT" as const,
                  title: "Employment Agreement Released — Sign Now",
                  message: `Management released your Employment Agreement${pipeForContract.client?.companyName ? ` for ${pipeForContract.client.companyName}` : ""}. Please review and sign in your Engineer Portal.`,
                  linkUrl: `/sign/${sig.token}`,
                },
              ]
            : []),
          {
            recipientRole: "ADMIN",
            recipientId: "ALL_ADMINS",
            category: "AGREEMENT",
            title: "Engineer Employment Agreement Released",
            message: `Released ${sig.documentTitle} to ${result.engineerName || sig.clientName}.`,
            linkUrl: "/admin",
          },
        ]);
      }

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "RELEASE_ENGINEER_CONTRACT",
        entityType: "SignatureRequest",
        entityId: sig.id,
        entityLabel: sig.documentTitle,
        summary: `Management released Employment Agreement (/sign/${sig.token}) to engineer after 3-way meeting.`,
      });

      return NextResponse.json({
        signatureRequest: sig,
        alreadyReleased: result.alreadyReleased,
        signUrl: `/sign/${sig.token}`,
      });
    }

    if (action === "RELEASE_ENGINEER") {
      let targetTalentId = body.talentId ? String(body.talentId).trim() : "";
      if (!targetTalentId && body.requestId) {
        const pipe = await prisma.profileRequest.findUnique({
          where: { id: String(body.requestId) },
          select: { talentId: true },
        });
        targetTalentId = pipe?.talentId || "";
      }
      if (!targetTalentId) {
        return NextResponse.json({ error: "talentId or requestId is required." }, { status: 400 });
      }
      const releasedTalent = await releaseEngineerToAvailableBench(targetTalentId);
      await pauseActiveBillingPlansForTalent(targetTalentId);
      await createPortalNotifications([
        {
          recipientRole: "ENGINEER",
          recipientId: releasedTalent.id,
          category: "ENGAGEMENT",
          title: `Profile Released to Available Bench (${releasedTalent.profileCode})`,
          message: `Management released your profile back to AVAILABLE status for new client opportunities.`,
          linkUrl: "/engineer",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "ENGAGEMENT",
          title: `Engineer Released: ${releasedTalent.profileCode}`,
          message: `${releasedTalent.profileCode} is now AVAILABLE on the Talent Bench.`,
          linkUrl: "/admin",
        },
      ]);
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "RELEASE_ENGINEER",
        entityType: "TalentProfile",
        entityId: releasedTalent.id,
        entityLabel: releasedTalent.profileCode,
        summary: `Released engineer ${releasedTalent.profileCode} back to AVAILABLE on Talent Bench so new clients can request them again`,
      });
      return NextResponse.json({ ok: true, talent: releasedTalent });
    }

    if (action === "UPDATE_BILLING_PLAN") {
      const existingPlan = (await listAllBillingPlansForAdmin()).find(
        (p) => p.id === String(body.planId || "")
      );
      if (!existingPlan) {
        return NextResponse.json({ error: "Billing schedule not found." }, { status: 404 });
      }
      const wasConfigured = getCycleDueDetails(existingPlan).priceConfigured;

      const updated = await updateBillingPlanByAdmin({
        planId: existingPlan.id,
        planType: body.planType ? String(body.planType) : undefined,
        totalDurationCycles:
          body.totalDurationCycles !== undefined ? Number(body.totalDurationCycles) : undefined,
        fullMonthlyRateUsd:
          body.fullMonthlyRateUsd !== undefined ? Number(body.fullMonthlyRateUsd) : undefined,
        initialDepositUsd:
          body.initialDepositUsd !== undefined ? Number(body.initialDepositUsd) : undefined,
        firstMonthBalanceUsd:
          body.firstMonthBalanceUsd !== undefined ? Number(body.firstMonthBalanceUsd) : undefined,
        nextDueDate: body.nextDueDate ? String(body.nextDueDate) : undefined,
        recurringDayOfMonth:
          body.recurringDayOfMonth !== undefined ? Number(body.recurringDayOfMonth) : undefined,
        currentCycleNumber:
          body.currentCycleNumber !== undefined ? Number(body.currentCycleNumber) : undefined,
        paymentGateLocked:
          body.paymentGateLocked !== undefined ? Boolean(body.paymentGateLocked) : undefined,
        status: body.status ? String(body.status) : undefined,
      });
      if (!updated) {
        return NextResponse.json({ error: "Billing schedule not found." }, { status: 404 });
      }

      const updatedDue = getCycleDueDetails(updated);
      const client = await prisma.clientUser.findUnique({ where: { id: updated.clientId } });
      if (client && updatedDue.priceConfigured) {
        const planTypeLabel =
          updatedDue.planType === "WEEKLY"
            ? "Weekly"
            : updatedDue.planType === "TASK_BASED"
              ? "Task-Based"
              : "Monthly";
        const cycleUnit =
          updatedDue.planType === "WEEKLY"
            ? "week"
            : updatedDue.planType === "TASK_BASED"
              ? "task"
              : "month";
        const isCappedDeposit = updated.fullMonthlyRateUsd > 3600;
        const initTag = isCappedDeposit ? "$135 Flat (> $3,600)" : "5%";
        const balTag = isCappedDeposit ? "Remaining Balance" : "95%";
        const isFirstPaymentStage = updated.currentCycleNumber === 0;
        const firstPayTag = isFirstPaymentStage ? "1st Payment (Initial Deposit)" : "Recurring Payment Plan";
        try {
          await dispatchEmail({
            toEmail: client.email,
            subject: `${wasConfigured ? "Updated" : "Published"} ${firstPayTag} (${planTypeLabel}): ${updated.profileCode}`,
            bodyText: `Dear ${client.name},\n\nVia Codos Management has ${wasConfigured ? "updated" : "published"} your ${firstPayTag} pricing for ${updated.profileCode} (${updated.roleTitle}).\n\nPlan Type: ${planTypeLabel}\nFull Agreed Rate: $${updated.fullMonthlyRateUsd.toLocaleString()} USD / ${cycleUnit}\n- 1st Payment / Initial Pipeline Deposit (${initTag}): $${updated.initialDepositUsd.toLocaleString()} USD\n- After 1st ${cycleUnit} finishes (${balTag}): $${updated.firstMonthBalanceUsd.toLocaleString()} USD\n- Monthly / Subsequent ${cycleUnit}s (100%): $${updated.fullMonthlyRateUsd.toLocaleString()} USD\n\nCurrent Amount Due (${updatedDue.cycleLabel}): $${updatedDue.amountUsd.toLocaleString()} USD (Due: ${updated.nextDueDate})\n\nView your invoice and choose your payment method in Client Portal (/portal -> Payments).\n\nRegards,\nVia Codos Finance`,
            relatedEntity: `MonthlyBillingPlan:${updated.id}`,
          });
        } catch (emailErr) {
          console.error("Billing plan published email warning:", emailErr);
        }
        await createPortalNotifications([
          {
            recipientRole: "CLIENT",
            recipientId: client.id,
            category: "PAYMENT",
            title: `${wasConfigured ? "Pricing Updated" : "Payment Plan Ready"} (${planTypeLabel}): ${updated.profileCode}`,
            message: `Admin set $${updated.fullMonthlyRateUsd.toLocaleString()} (${planTypeLabel}) — ${initTag} initial ($${updated.initialDepositUsd.toLocaleString()}), ${balTag} after 1st ${cycleUnit} ($${updated.firstMonthBalanceUsd.toLocaleString()}), 100% next ${cycleUnit}s onward.`,
            linkUrl: "/portal",
          },
          {
            recipientRole: "ADMIN",
            recipientId: "ALL_ADMINS",
            category: "PAYMENT",
            title: `Saved ${planTypeLabel} Plan (${updated.profileCode})`,
            message: `Published $${updated.fullMonthlyRateUsd.toLocaleString()} (${updated.initialDepositUsd}/${updated.firstMonthBalanceUsd} ${initTag}) for ${client.companyName}.`,
            linkUrl: "/admin",
          },
        ]);
      }

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "UPDATE_BILLING_PLAN",
        entityType: "MonthlyBillingPlan",
        entityId: updated.id,
        entityLabel: updated.profileCode,
        summary: `Updated ${updatedDue.planType} plan (${updated.nextDueDate}) & pricing ($${updated.fullMonthlyRateUsd}, initial $${updated.initialDepositUsd}, balance $${updated.firstMonthBalanceUsd}) for ${updated.profileCode}.`,
      });
      return NextResponse.json({ plan: updated });
    }

    if (action === "APPROVE_PAYMENT_TRANSACTION") {
      const orderRef = String(body.orderRef || "").trim();
      if (!orderRef) {
        return NextResponse.json({ error: "orderRef is required." }, { status: 400 });
      }
      const { getPaymentTransactionByOrderRef } = await import("../../../next-lib/payment-store");
      const existingTx = await getPaymentTransactionByOrderRef(orderRef);
      if (!existingTx) {
        return NextResponse.json({ error: "Transaction not found." }, { status: 404 });
      }
      if (existingTx.status === "PAID") {
        return NextResponse.json({ ok: true, transaction: existingTx });
      }
      const settled = await markPaymentTransactionPaid(
        existingTx.orderRef,
        existingTx.externalRef || `ADMIN-APPROVED-${existingTx.orderRef}`
      );
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "APPROVE_PAYMENT_TRANSACTION",
        entityType: "PaymentTransaction",
        entityId: existingTx.id,
        entityLabel: `${existingTx.orderRef} (${existingTx.provider})`,
        summary: `Admin verified payslip & marked ${existingTx.provider} payment ${existingTx.orderRef} ($${existingTx.amountUsd} USD — ${existingTx.itemLabel}) PAID; tasks unlocked.`,
      });
      return NextResponse.json({ ok: true, transaction: settled });
    }

    if (action === "REJECT_PAYMENT_TRANSACTION") {
      const orderRef = String(body.orderRef || "").trim();
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (!orderRef) {
        return NextResponse.json({ error: "orderRef is required." }, { status: 400 });
      }
      const { getManualProviderDisplayName, rejectBankTransferTransaction } = await import(
        "../../../next-lib/payment-store"
      );
      const declined = await rejectBankTransferTransaction(orderRef, reason);
      if (!declined) {
        return NextResponse.json({ error: "Transaction not found or already paid." }, { status: 404 });
      }
      const isWu = declined.provider === "WESTERN_UNION";
      const isDeposit = declined.provider === "BANK_DEPOSIT";
      const docTitle = isWu
        ? "Western Union Receipt"
        : isDeposit
          ? "Bank Deposit Slip"
          : "Bank Slip";
      const slipWord = docTitle.toLowerCase();
      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: declined.clientId,
          category: "PAYMENT",
          title: `${docTitle} Declined (${declined.orderRef})`,
          message: `Admin declined ${slipWord} for ${declined.itemLabel}${reason ? `: ${reason}` : ""}. Please retry (up to 3 attempts) or contact Via Codos Support at ${await lookupAdminNotifyEmail()}.`,
          linkUrl: "/portal",
        },
      ]);
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "REJECT_PAYMENT_TRANSACTION",
        entityType: "PaymentTransaction",
        entityId: declined.id,
        entityLabel: `${declined.orderRef} (${declined.provider})`,
        summary: `Admin rejected ${getManualProviderDisplayName(declined.provider)} slip ${declined.orderRef}${reason ? ` (${reason})` : ""}.`,
      });
      return NextResponse.json({ ok: true, transaction: declined });
    }

    if (action === "NOTIFY_BILLING_DUE") {
      const planId = String(body.planId || "");
      const plans = await listAllBillingPlansForAdmin();
      const target = plans.find((p) => p.id === planId);
      if (!target) {
        return NextResponse.json({ error: "Billing schedule not found." }, { status: 404 });
      }
      const due = getCycleDueDetails(target);
      if (!due.priceConfigured || due.amountUsd <= 0) {
        return NextResponse.json(
          {
            error:
              "Please decide and save the Plan Type (Monthly / Weekly / Task-Based) and Full Price first before notifying the client.",
          },
          { status: 400 }
        );
      }
      const client = await prisma.clientUser.findUnique({ where: { id: target.clientId } });
      if (!client) {
        return NextResponse.json({ error: "Client not found." }, { status: 404 });
      }
      const planTypeLabel =
        due.planType === "WEEKLY"
          ? "Weekly"
          : due.planType === "TASK_BASED"
            ? "Task-Based"
            : "Monthly";
      const customNote =
        typeof body.message === "string" && body.message.trim()
          ? body.message.trim()
          : `${planTypeLabel} Payment Reminder: $${due.amountUsd.toLocaleString()} USD (${due.cycleLabel}) for ${target.profileCode} is due on ${target.nextDueDate}. Complete payment in Client Portal -> Payments (PayHere or Bank Transfer).`;

      const lockCollaboration =
        typeof body.lockCollaboration === "boolean" ? body.lockCollaboration : undefined;
      const updated = await markBillingReminderSent(target.id, customNote, lockCollaboration);
      const cycleInvoice = await ensureCycleInvoiceForPlan(target);
      const paymentStageLabel =
        target.currentCycleNumber === 0
          ? "1st Payment Request (Initial Deposit)"
          : `${planTypeLabel} Payment Reachout`;

      await dispatchEmail({
        toEmail: client.email,
        subject: `${paymentStageLabel} [${target.nextDueDate}] — ${target.profileCode} ($${due.amountUsd.toLocaleString()} USD)`,
        bodyText: `Dear ${client.name},\n\nVia Codos Management is reaching out with your ${paymentStageLabel.toLowerCase()} for ${target.profileCode} (${target.roleTitle}).\n\nInvoice No.: ${cycleInvoice?.invoiceNo || "Auto-Generated"}\nCycle: ${due.cycleLabel}\nDue Date: ${target.nextDueDate}\nAmount Due: $${due.amountUsd.toLocaleString()} USD\n\nPlease review the attached invoice and choose a payment method in your Client Portal (/portal -> Payments tab) via PayHere, Bank Transfer, Western Union, or Bank Deposit.\n\nRegards,\nVia Codos Legal & Finance`,
        attachmentPath: cycleInvoice?.pdfPath
          ? path.join(process.cwd(), cycleInvoice.pdfPath)
          : undefined,
        attachmentName: cycleInvoice ? `${cycleInvoice.invoiceNo}.pdf` : undefined,
        relatedEntity: `MonthlyBillingPlan:${target.id}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: client.id,
          category: "PAYMENT",
          title: `Payment Reminder (${planTypeLabel}): ${target.profileCode} ($${due.amountUsd.toLocaleString()} USD)`,
          message: `Admin sent a payment notice for ${due.cycleLabel} (Due ${target.nextDueDate}). Pay in Payments tab (PayHere or Bank Transfer).`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "PAYMENT",
          title: `Payment Notice Sent (${target.profileCode})`,
          message: `Informed ${client.companyName} to pay $${due.amountUsd.toLocaleString()} (${due.cycleLabel}).`,
          linkUrl: "/admin",
        },
      ]);

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "NOTIFY_BILLING_DUE",
        entityType: "MonthlyBillingPlan",
        entityId: target.id,
        entityLabel: target.profileCode,
        summary: `Sent ${planTypeLabel} payment notice ($${due.amountUsd} due ${target.nextDueDate}) to ${client.email}.`,
      });
      return NextResponse.json({ plan: updated });
    }

    if (action === "TOGGLE_BILLING_LOCK") {
      const planId = String(body.planId || "");
      const locked = Boolean(body.locked);
      const updated = await setBillingCollaborationLock(planId, locked);
      if (!updated) {
        return NextResponse.json({ error: "Billing schedule not found." }, { status: 404 });
      }
      const client = await prisma.clientUser.findUnique({ where: { id: updated.clientId } });
      if (client) {
        await createPortalNotifications([
          {
            recipientRole: "CLIENT",
            recipientId: client.id,
            category: "PAYMENT",
            title: locked
              ? `Tasks & Direct Engineer Chat Locked (${updated.profileCode})`
              : `Tasks & Direct Engineer Chat Unlocked (${updated.profileCode})`,
            message: locked
              ? `Via Codos Admin locked task assignment & engineer chat for ${updated.profileCode} pending payment settlement. Via Codos Management remains available.`
              : `Via Codos Admin unlocked task assignment & direct engineer chat for ${updated.profileCode}.`,
            linkUrl: "/portal",
          },
        ]);
      }
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: locked ? "LOCK_BILLING_COLLABORATION" : "UNLOCK_BILLING_COLLABORATION",
        entityType: "MonthlyBillingPlan",
        entityId: updated.id,
        entityLabel: updated.profileCode,
        summary: `Admin manually ${locked ? "locked" : "unlocked"} tasks & engineer chat for ${updated.profileCode}.`,
      });
      return NextResponse.json({ plan: updated });
    }

    if (action === "MARK_PLAN_CYCLE_PAID") {
      const planId = String(body.planId || "");
      const plans = await listAllBillingPlansForAdmin();
      const target = plans.find((p) => p.id === planId);
      if (!target) {
        return NextResponse.json({ error: "Billing schedule not found." }, { status: 404 });
      }
      const due = getCycleDueDetails(target);
      if (!due.priceConfigured || due.amountUsd <= 0) {
        return NextResponse.json(
          { error: "Save a valid Agreed Price ($) before recording payment settlement." },
          { status: 400 }
        );
      }

      const pendingClientTxs = await listAllPaymentTransactionsForAdmin();
      const hasClientPaymentAttempt = pendingClientTxs.some(
        (tx) =>
          tx.targetId === target.pipelineRequestId &&
          (tx.status === "PENDING_APPROVAL" || tx.status === "PENDING")
      );
      if (!target.reminderSentAt && !hasClientPaymentAttempt) {
        return NextResponse.json(
          {
            error:
              "Cannot skip the Payment stage: click 'Request Client to Pay' first so the client receives the invoice and chooses a payment method.",
          },
          { status: 400 }
        );
      }
      if (body.invoiceVerified !== true) {
        return NextResponse.json(
          {
            error:
              "Verify the current cycle invoice first before confirming this payment cycle as paid.",
          },
          { status: 400 }
        );
      }
      const cycleInvoice = await ensureCycleInvoiceForPlan(target);
      if (!cycleInvoice) {
        return NextResponse.json(
          { error: "No billing invoice exists for this cycle yet." },
          { status: 400 }
        );
      }

      const tx = await createPaymentTransaction({
        clientId: target.clientId,
        purpose: due.purpose,
        targetId: target.pipelineRequestId,
        itemLabel: `${due.cycleLabel} — ${target.profileCode} (${target.roleTitle})`,
        provider: "BANK_TRANSFER",
        amountUsd: due.amountUsd,
        currency: "USD",
      });
      const settled = await markPaymentTransactionPaid(
        tx.orderRef,
        `ADMIN-CONFIRMED-${cycleInvoice.invoiceNo}`
      );
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "MARK_PLAN_CYCLE_PAID",
        entityType: "MonthlyBillingPlan",
        entityId: target.id,
        entityLabel: target.profileCode,
        summary: `Admin verified invoice ${cycleInvoice.invoiceNo} and recorded settlement of $${due.amountUsd} (${due.cycleLabel}) for ${target.profileCode}; unlocked client tasks & engineer chat.`,
      });
      return NextResponse.json({ ok: true, transaction: settled });
    }

    if (action === "UPDATE_PROJECT_UNIT") {
      const updated = await updateProjectTaskUnitByAdmin({
        unitId: String(body.unitId || ""),
        unitPriceUsd: body.unitPriceUsd !== undefined ? Number(body.unitPriceUsd) : undefined,
        taskUnitsCount:
          body.taskUnitsCount !== undefined ? Number(body.taskUnitsCount) : undefined,
        status: body.status ? String(body.status) : undefined,
      });
      if (!updated) {
        return NextResponse.json({ error: "Project task unit not found." }, { status: 404 });
      }
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "UPDATE_PROJECT_UNIT",
        entityType: "ProjectTaskUnit",
        entityId: updated.id,
        entityLabel: updated.title,
        summary: `Updated task unit price/status (${updated.taskUnitsCount} x $${updated.unitPriceUsd} = $${updated.totalAmountUsd}, ${updated.status}).`,
      });
      return NextResponse.json({ unit: updated });
    }

    if (action === "COMPLETE_THREE_WAY_MEETING") {
      const requestId = String(body.requestId || "").trim();
      const pipe = await prisma.profileRequest.findUnique({
        where: { id: requestId },
        include: { client: true, talent: true, meetings: true },
      });
      if (!pipe) {
        return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
      }

      if (pipe.meetings.length > 0) {
        await prisma.managementMeeting.updateMany({
          where: { pipelineRequestId: pipe.id, status: { not: "COMPLETED" } },
          data: { status: "COMPLETED" },
        });
      } else {
        const roomCode = crypto.randomBytes(4).toString("hex");
        await prisma.managementMeeting.create({
          data: {
            pipelineRequestId: pipe.id,
            scheduledSlot: new Date(),
            timezone: "UTC",
            meetingLink: `/meeting/3way-${roomCode}`,
            attendeesJson: JSON.stringify([
              `${pipe.client.name} (Client - ${pipe.client.companyName})`,
              `Via Codos Management (${session.name})`,
              `Candidate ${pipe.talent.profileCode}`,
            ]),
            notes: body.notes
              ? String(body.notes)
              : `3-Way Management Session completed by ${session.name}.`,
            status: "COMPLETED",
          },
        });
      }

      if (["REQUESTED", "APPROVED", "INTERVIEW", "MEETING"].includes(pipe.stage)) {
        await prisma.profileRequest.update({
          where: { id: pipe.id },
          data: { stage: "CONTRACT" },
        });
      }

      const { ensureMonthlyBillingPlanForPipeline } = await import("../../../next-lib/payment-store");
      const createdPlan = await ensureMonthlyBillingPlanForPipeline({
        id: pipe.id,
        clientId: pipe.clientId,
        talentId: pipe.talentId,
        stage: "CONTRACT",
        talent: pipe.talent,
      });
      if (Number(body.fullPriceUsd || 0) > 0 && createdPlan) {
        await updateBillingPlanByAdmin({
          planId: createdPlan.id,
          planType: body.planType ? String(body.planType) : "MONTHLY",
          totalDurationCycles:
            body.totalDurationCycles !== undefined ? Number(body.totalDurationCycles) : undefined,
          fullMonthlyRateUsd: Number(body.fullPriceUsd),
          nextDueDate: body.nextDueDate ? String(body.nextDueDate) : undefined,
        });
      }

      await dispatchEmail({
        toEmail: pipe.client.email,
        subject: `Step 4 Completed by Management — Proceed to Contracts [${pipe.talent.profileCode}]`,
        bodyText: `Dear ${pipe.client.name},\n\nVia Codos Management has completed your 3-way session for Candidate ${pipe.talent.profileCode} (${pipe.talent.roleTitle}).\n\nStep 5 (Legal Contracts & E-Sign) is now unlocked in your Client Portal (/portal).\n\nRegards,\nVia Codos Management`,
        relatedEntity: `ProfileRequest:${pipe.id}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: pipe.clientId,
          category: "MEETING",
          title: `Step 4 Done — Contracts Unlocked (${pipe.talent.profileCode})`,
          message: `Management completed your 3-way meeting for ${pipe.talent.profileCode}. Step 5 Legal Contracts (NDA, MSA, SOW) are now open.`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ENGINEER",
          recipientId: pipe.talentId,
          category: "MEETING",
          title: `3-Way Meeting Completed (${pipe.client.companyName})`,
          message: `Management marked your 3-way call completed. Watch /engineer for Employment Agreement release.`,
          linkUrl: "/engineer",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "MEETING",
          title: `Step 4 Done: ${pipe.talent.profileCode}`,
          message: `Completed 3-way session for ${pipe.client.companyName} -> ${pipe.talent.profileCode}.`,
          linkUrl: "/admin",
        },
      ]);

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "COMPLETE_THREE_WAY_MEETING",
        entityType: "ProfileRequest",
        entityId: pipe.id,
        entityLabel: `${pipe.client.companyName} -> ${pipe.talent.profileCode}`,
        summary: `Management clicked Complete Session for Step 4 (${pipe.talent.profileCode}) — Client can now proceed to Step 5 Contracts.`,
      });

      return NextResponse.json({ ok: true, stage: "CONTRACT" });
    }

    if (action === "SCHEDULE_AGENT_INTERVIEW") {
      const requestId = String(body.requestId || "").trim();
      const interviewIdParam = String(body.interviewId || "").trim();
      const urlCheck = validateRequiredHttpUrl(body.externalMeetingUrl, "Meeting Link");
      if (!urlCheck.valid) {
        return NextResponse.json(
          { error: urlCheck.error || "Please enter a valid Meeting Link (https://...)." },
          { status: 400 }
        );
      }
      const externalMeetingUrl = urlCheck.normalized;
      const meetingPlatform = normalizeLiveMeetingPlatform(body.meetingPlatform);
      const externalMeetingId = body.externalMeetingId
        ? String(body.externalMeetingId).trim().slice(0, 120)
        : "";
      const externalMeetingPassword = body.externalMeetingPassword
        ? String(body.externalMeetingPassword).trim().slice(0, 120)
        : "";
      const rawSlot = body.scheduledSlot ? String(body.scheduledSlot).trim() : "";
      const timezone = isValidIanaTimezone(String(body.timezone || ""))
        ? String(body.timezone).trim()
        : "Asia/Colombo";
      const engineerNotes = body.engineerNotes ? String(body.engineerNotes).trim() : "";

      const pipe = await prisma.profileRequest.findUnique({
        where: { id: requestId },
        include: { client: true, talent: true, interviews: { orderBy: { createdAt: "desc" } } },
      });
      if (!pipe) {
        return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
      }

      const existingIv =
        (interviewIdParam ? pipe.interviews.find((iv) => iv.id === interviewIdParam) : null) ??
        pipe.interviews[0] ??
        null;

      let slotDate: Date = existingIv?.scheduledSlot ?? new Date();
      if (rawSlot) {
        if (rawSlot.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(rawSlot)) {
          const parsed = new Date(rawSlot);
          if (!Number.isNaN(parsed.getTime())) slotDate = parsed;
        } else {
          const utcIso = localSlotToUtcIso(rawSlot, timezone);
          const parsed = new Date(utcIso);
          if (!Number.isNaN(parsed.getTime())) slotDate = parsed;
        }
      }

      const savedIv = existingIv
        ? await prisma.aiInterviewSession.update({
            where: { id: existingIv.id },
            data: {
              scheduledSlot: slotDate,
              timezone,
              candidateInviteSentAt: new Date(),
              ...(engineerNotes ? { aiSummary: engineerNotes } : {}),
            },
          })
        : await prisma.aiInterviewSession.create({
            data: {
              pipelineRequestId: pipe.id,
              token: `agent-${crypto.randomBytes(8).toString("hex")}`,
              scheduledSlot: slotDate,
              timezone,
              candidateInviteSentAt: new Date(),
              questionsJson: "[]",
              status: "SCHEDULED",
              ...(engineerNotes ? { aiSummary: engineerNotes } : {}),
            },
          });

      await Promise.all([
        upsertInterviewMeta({
          interviewId: savedIv.id,
          token: savedIv.token,
          interviewMode: "AGENT",
          meetingCode: null,
        }),
        upsertExternalInterviewMeeting({
          interviewId: savedIv.id,
          platform: meetingPlatform,
          meetingUrl: externalMeetingUrl,
          meetingCodeId: externalMeetingId || null,
          passcode: externalMeetingPassword || null,
        }),
      ]);

      if (pipe.stage === "APPROVED") {
        await prisma.profileRequest.update({
          where: { id: pipe.id },
          data: { stage: "INTERVIEW" },
        });
      }

      const platformLabel = getLiveMeetingPlatformLabel(meetingPlatform, externalMeetingUrl);
      const times = formatMeetingScheduleSummary(slotDate.toISOString(), timezone);

      await createPortalNotifications([
        {
          recipientRole: "ENGINEER",
          recipientId: pipe.talentId,
          category: "INTERVIEW",
          title: `Agent Interview Scheduled (${platformLabel})`,
          message: `Via Codos Admin scheduled your Agent Interview for ${times.lkTimeLabel} (Client: ${times.clientTimeLabel}). Link: ${externalMeetingUrl}${externalMeetingId ? ` | Meeting ID: ${externalMeetingId}` : ""}${externalMeetingPassword ? ` | Password: ${externalMeetingPassword}` : ""}`,
          linkUrl: "/engineer",
        },
        {
          recipientRole: "CLIENT",
          recipientId: pipe.clientId,
          category: "INTERVIEW",
          title: `Agent Interview Scheduled w/ Engineer (${pipe.talent.profileCode})`,
          message: `Via Codos Admin scheduled the Agent Interview for ${pipe.talent.profileCode} (${times.clientTimeLabel}). Once completed, the recording link will appear in your portal.`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "INTERVIEW",
          title: `Agent Interview Sent to ${pipe.talent.profileCode}`,
          message: `Sent ${platformLabel} link & credentials to ${pipe.talent.profileCode} for ${times.lkTimeLabel}.`,
          linkUrl: "/admin?tab=AGENT_INTERVIEWS",
        },
      ]);

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "SCHEDULE_AGENT_INTERVIEW",
        entityType: "AiInterviewSession",
        entityId: savedIv.id,
        entityLabel: pipe.talent.profileCode,
        summary: `Dispatched Agent Interview (${platformLabel}) link to engineer ${pipe.talent.profileCode} for ${times.lkTimeLabel}.`,
      });

      return NextResponse.json({
        ok: true,
        interview: {
          ...savedIv,
          interviewMode: "AGENT",
          meetingPlatform,
          externalMeetingUrl,
          externalMeetingId: externalMeetingId || null,
          externalMeetingPassword: externalMeetingPassword || null,
        },
      });
    }

    if (action === "COMPLETE_AGENT_INTERVIEW") {
      const requestId = String(body.requestId || "").trim();
      const interviewIdParam = String(body.interviewId || "").trim();
      const recordingCheck = validateRequiredHttpUrl(body.recordingUrl, "Meeting Recording Link");
      if (!recordingCheck.valid) {
        return NextResponse.json(
          { error: recordingCheck.error || "Please enter a valid meeting recording link (https://...)." },
          { status: 400 }
        );
      }
      const recordingUrl = recordingCheck.normalized;
      const summaryNote = String(body.notes || "").trim();

      const pipe = await prisma.profileRequest.findUnique({
        where: { id: requestId },
        include: { client: true, talent: true, interviews: { orderBy: { createdAt: "desc" } } },
      });
      if (!pipe) {
        return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
      }

      const existingIv =
        (interviewIdParam ? pipe.interviews.find((iv) => iv.id === interviewIdParam) : null) ??
        pipe.interviews[0] ??
        null;

      const aiSummaryText =
        summaryNote ||
        `Via Codos Agent Interview completed for ${pipe.talent.profileCode}. Meeting recording link delivered by Via Codos Admin.`;

      const savedIv = existingIv
        ? await prisma.aiInterviewSession.update({
            where: { id: existingIv.id },
            data: {
              status: "COMPLETED",
              recordingUrl,
              aiSummary: aiSummaryText,
              completedAt: existingIv.completedAt ?? new Date(),
            },
          })
        : await prisma.aiInterviewSession.create({
            data: {
              pipelineRequestId: pipe.id,
              token: `agent-${crypto.randomBytes(8).toString("hex")}`,
              scheduledSlot: new Date(),
              timezone: "Asia/Colombo",
              candidateInviteSentAt: new Date(),
              questionsJson: "[]",
              status: "COMPLETED",
              recordingUrl,
              aiSummary: aiSummaryText,
              completedAt: new Date(),
            },
          });

      await upsertInterviewMeta({
        interviewId: savedIv.id,
        token: savedIv.token,
        interviewMode: "AGENT",
        driveFileUrl: recordingUrl,
        driveUploadStatus: "UPLOADED",
        recordedAt: new Date().toISOString(),
      });

      if (["APPROVED", "INTERVIEW"].includes(pipe.stage)) {
        await prisma.profileRequest.update({
          where: { id: pipe.id },
          data: { stage: "MEETING" },
        });
      }

      try {
        await dispatchEmail({
          toEmail: pipe.client.email,
          subject: `Via Codos Agent Interview Done & Recording Ready: ${pipe.talent.profileCode}`,
          bodyText: `Dear ${pipe.client.name},\n\nVia Codos Management has completed the Agent Interview for ${pipe.talent.profileCode} (${pipe.talent.roleTitle}).\n\nMeeting Recording Link:\n${recordingUrl}${summaryNote ? `\n\nNotes:\n${summaryNote}` : ""}\n\nYou can also view the recording directly inside Step 3 of your Client Portal (/portal) and proceed to Step 4.\n\nRegards,\nVia Codos Delivery Team`,
          relatedEntity: `AiInterviewSession:${savedIv.id}`,
        });
      } catch (emailErr) {
        console.error("Agent interview recording email warning:", emailErr);
      }

      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: pipe.clientId,
          category: "INTERVIEW",
          title: `Agent Meeting Done — Recording Ready (${pipe.talent.profileCode})`,
          message: `Via Codos Admin completed the Agent Interview for ${pipe.talent.profileCode}. Recording link is now available in Step 3.`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "INTERVIEW",
          title: `Agent Interview Done: ${pipe.talent.profileCode}`,
          message: `Sent Agent Interview recording link to ${pipe.client.companyName}.`,
          linkUrl: "/admin?tab=AGENT_INTERVIEWS",
        },
      ]);

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "COMPLETE_AGENT_INTERVIEW",
        entityType: "AiInterviewSession",
        entityId: savedIv.id,
        entityLabel: pipe.talent.profileCode,
        summary: `Completed Via Codos Agent Interview for ${pipe.client.companyName} -> ${pipe.talent.profileCode} and sent recording link (${recordingUrl}).`,
      });

      return NextResponse.json({
        ok: true,
        interview: savedIv,
        recordingUrl,
        stage: ["APPROVED", "INTERVIEW"].includes(pipe.stage) ? "MEETING" : pipe.stage,
      });
    }

    if (action === "DELETE_CLIENT") {
      const clientId = String(body.clientId || "").trim();
      if (!clientId) {
        return NextResponse.json({ error: "Client ID is required." }, { status: 400 });
      }
      const deleted = await deleteClientCompletely(clientId);
      if (!deleted) {
        return NextResponse.json({ error: "Client not found." }, { status: 404 });
      }
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "DELETE_CLIENT",
        entityType: "ClientUser",
        entityId: deleted.id,
        entityLabel: deleted.companyName,
        summary: `Permanently deleted client ${deleted.companyName} (${deleted.email}) and associated portal data.`,
      });
      return NextResponse.json({ ok: true, deleted });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Admin pipeline error:", err);
    return NextResponse.json({ error: "Pipeline action failed." }, { status: 500 });
  }
}


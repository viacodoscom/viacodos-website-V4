import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, hasAdminRole } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { dispatchEmail } from "@/lib/email";
import {
  createPortalNotifications,
  lookupAdminNotifyEmail,
  lookupEngineerNotificationContact,
} from "@/lib/notifications";
import { safeJsonParse } from "@/lib/sanitize";
import { resolveUploadStorageDir, validateAndScanUploadBuffer } from "@/lib/security";
import type { CustomCvDossierData } from "@/lib/custom-cv-pdf";
import {
  ensureCycleInvoiceForPlan,
  getCycleDueDetails,
  listAllBillingPlansForAdmin,
  listAllInvoicesForAdmin,
  listAllPaymentTransactionsForAdmin,
  markBillingReminderSent,
  pauseActiveBillingPlansForTalent,
  updateBillingPlanByAdmin,
} from "@/lib/payment-store";
import {
  listAllProjectTaskUnitsForAdmin,
  updateProjectTaskUnitByAdmin,
} from "@/lib/project-task-store";
import { listEngineerPortalAccounts } from "@/lib/engineer-store";
import {
  deleteClientCompletely,
  releaseEngineerToAvailableBench,
} from "@/lib/admin-cleanup";
import { listInterviewMetaMap } from "@/lib/google-drive";
import { releaseEngineerEmploymentContractForPipeline } from "@/lib/legal-templates";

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
    applications,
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
      orderBy: { updatedAt: "desc" },
    }),
    prisma.staffingInquiry.findMany({ orderBy: { createdAt: "desc" } }),
    listAllBillingPlansForAdmin(),
    listAllProjectTaskUnitsForAdmin(),
    listAllInvoicesForAdmin(),
    listAllPaymentTransactionsForAdmin(),
    prisma.jobApplication.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.signatureRequest.findMany({
      where: { pipelineRequestId: { not: null } },
      select: {
        id: true,
        pipelineRequestId: true,
        documentTitle: true,
        status: true,
        token: true,
        signedAt: true,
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
  const interviewMetaMap = await listInterviewMetaMap(
    rawRequests.flatMap((r) => r.interviews.map((iv) => iv.id))
  );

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
          targetDriveFolderId: m?.targetDriveFolderId || null,
          driveFileUrl: m?.driveFileUrl || null,
          driveFileName: m?.driveFileName || null,
          driveUploadStatus: m?.driveUploadStatus || "NOT_STARTED",
          driveUploadError: m?.driveUploadError || null,
        };
      }),
      releasedDossier: safeJsonParse<CustomCvDossierData | null>(r.releasedDossierJson, null),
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

  return NextResponse.json({
    clients,
    requests,
    inquiries,
    billingPlans,
    projectUnits: enrichedProjectUnits,
    invoices: rawInvoices,
    paymentTransactions,
  });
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
          ccEmail: await lookupAdminNotifyEmail(),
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

      const existingDossier = safeJsonParse<CustomCvDossierData | null>(
        pipe.releasedDossierJson,
        null
      );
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
          return NextResponse.json(
            { error: scan.error || "Invalid custom CV file." },
            { status: 400 }
          );
        }
        if (scan.mimeType !== "application/pdf") {
          return NextResponse.json(
            { error: "Custom CV file upload must be a clean PDF document." },
            { status: 400 }
          );
        }
        const dir = resolveUploadStorageDir("custom-cvs");
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, scan.safeFilename), buffer, { mode: 0o640 });
        uploadedCustomCvPath = scan.safeFilename;
        uploadedCustomCvName = uploadedCustomCvFile.name;
      } else if (body.clearUploadedCustomCv) {
        uploadedCustomCvPath = null;
        uploadedCustomCvName = null;
      }

      const cvInput = (body.customCv || {}) as Partial<CustomCvDossierData>;
      const defaultSkills = safeJsonParse<string[]>(pipe.talent.skillsJson, []);
      const defaultProjects = safeJsonParse<
        Array<{ title: string; scope: string; outcome: string; stack?: string[] }>
      >(pipe.talent.projectsJson, []);
      const defaultIndustries = safeJsonParse<string[]>(pipe.talent.industriesJson, []);

      const skillsList = Array.isArray(cvInput.architectureStrengths)
        ? cvInput.architectureStrengths.map((s) => String(s).trim()).filter(Boolean)
        : defaultSkills;
      const approvalNotes =
        String(body.notes ?? cvInput.adminNotes ?? "").trim() ||
        pipe.adminApprovalNotes ||
        "Approved for full anonymized CV dossier release and AI interview scheduling.";

      const dossier: CustomCvDossierData = {
        profileCode: pipe.talent.profileCode,
        headline: String(cvInput.headline || pipe.talent.roleTitle).trim(),
        executiveSummary: String(cvInput.executiveSummary || pipe.talent.summary).trim(),
        yearsExperience: Number(cvInput.yearsExperience || pipe.talent.yearsExperience || 5),
        architectureStrengths: skillsList.length > 0 ? skillsList : defaultSkills.slice(0, 6),
        timezoneOverlap:
          String(cvInput.timezoneOverlap || "").trim() ||
          "4–8 hours overlap with US / UK / EU / AU",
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
        projects:
          Array.isArray(cvInput.projects) && cvInput.projects.length > 0
            ? cvInput.projects
            : defaultProjects,
        educationAndCertifications: cvInput.educationAndCertifications
          ? String(cvInput.educationAndCertifications).trim()
          : undefined,
        customHighlights: cvInput.customHighlights
          ? String(cvInput.customHighlights).trim()
          : undefined,
        adminNotes: approvalNotes,
        uploadedCustomCvPath,
        uploadedCustomCvName,
        releasedAt: new Date().toISOString(),
        releasedBy: session.email,
      };

      const isInitialApprove =
        action === "APPROVE_PROFILE_REQUEST" || pipe.stage === "REQUESTED";

      const updated = await prisma.profileRequest.update({
        where: { id: pipe.id },
        data: {
          stage: isInitialApprove ? "APPROVED" : pipe.stage,
          adminApprovalNotes: approvalNotes,
          approvedAt: pipe.approvedAt ?? new Date(),
          approvedBy: session.email,
          releasedDossierJson: JSON.stringify(dossier),
        },
      });

      if (isInitialApprove) {
        await dispatchEmail({
          toEmail: pipe.client.email,
          subject: `Profile & Custom CV Released: ${pipe.talent.profileCode} — Via Codos Client Portal`,
          bodyText: `Dear ${pipe.client.name},\n\nYour request for Profile ${pipe.talent.profileCode} (${dossier.headline || pipe.talent.roleTitle}) has been approved! Log in to /portal to inspect and download the custom anonymized CV dossier and schedule your AI interview.`,
          relatedEntity: `ProfileRequest:${pipe.id}`,
        });
      }

      const engContact = await lookupEngineerNotificationContact(pipe.talentId);
      if (isInitialApprove && engContact?.email) {
        try {
          await dispatchEmail({
            toEmail: engContact.email,
            subject: `Profile Released to Verified Client (${pipe.talent.profileCode})`,
            bodyText: `Hello ${engContact.name},\n\nVia Codos Management has cleared your anonymized profile (${pipe.talent.profileCode}) for a verified enterprise opportunity with ${pipe.client.companyName}. Watch your Engineer Portal (/engineer) and email for interview scheduling updates.\n\nVia Codos Delivery Team`,
            relatedEntity: `ProfileRequest:${pipe.id}`,
          });
        } catch (emailErr) {
          console.error("Engineer dossier release email warning:", emailErr);
        }
      }

      await createPortalNotifications([
        {
          recipientRole: "CLIENT",
          recipientId: pipe.clientId,
          category: "PIPELINE",
          title: isInitialApprove
            ? `Custom CV Released: ${pipe.talent.profileCode}`
            : `Custom CV Updated: ${pipe.talent.profileCode}`,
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
          linkUrl: "/admin",
        },
      ]);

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
      return NextResponse.json({ request: updated, dossier });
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
      const engContact = await lookupEngineerNotificationContact(pipe.talentId);
      const adminEmail = await lookupAdminNotifyEmail();
      try {
        await dispatchEmail({
          toEmail: pipe.client.email,
          ccEmail: adminEmail,
          subject: `Specialist Placed & Active: ${pipe.talent.profileCode} — ${pipe.client.companyName}`,
          bodyText: `Dear ${pipe.client.name},\n\nCandidate ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) has been marked Placed & Hired for ${pipe.client.companyName}. You can now collaborate, assign tasks, and manage engagement inside /portal.\n\nVia Codos Delivery Team`,
          relatedEntity: `ProfileRequest:${pipe.id}`,
        });
        if (engContact?.email) {
          await dispatchEmail({
            toEmail: engContact.email,
            subject: `Placement Confirmed: ${pipe.client.companyName} (${pipe.talent.profileCode})`,
            bodyText: `Hello ${engContact.name},\n\nYour engagement with ${pipe.client.companyName} (${pipe.talent.profileCode}) is now active! Open your Engineer Portal (/engineer) to view assigned tasks and collaborate.\n\nVia Codos Delivery Team`,
            relatedEntity: `ProfileRequest:${pipe.id}`,
          });
        }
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

    if (action === "RELEASE_ENGINEER_CONTRACT") {
      const result = await releaseEngineerEmploymentContractForPipeline(
        String(body.requestId || "")
      );
      if ("error" in result) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      const sig = result.signatureRequest;
      const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
      const signLink = siteUrl ? `${siteUrl}/sign/${sig.token}` : `/sign/${sig.token}`;

      if (!result.alreadyReleased && result.engineerEmail) {
        await dispatchEmail({
          toEmail: result.engineerEmail,
          ccEmail: await lookupAdminNotifyEmail(),
          subject: `Action Required: Sign Employment Agreement — ${sig.clientCompany || "Via Codos"}`,
          bodyText: `Dear ${result.engineerName || sig.clientName},\n\nFollowing your 3-way meeting with Via Codos Management and the client, Management has released your Contract of Employment for signature.\n\nReview and electronically sign it inside your Employer / Engineer Portal (/engineer) or directly at:\n${signLink}\n\nNote: Client onboarding payment remains blocked until your Employment Agreement signature is completed.\n\nRegards,\nVia Codos Legal & Management`,
          relatedEntity: `SignatureRequest:${sig.id}`,
        });
      }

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
      const portalAccount = (await listEngineerPortalAccounts()).find(
        (a) => a.talentId === targetTalentId
      );
      if (portalAccount?.email) {
        await dispatchEmail({
          toEmail: portalAccount.email,
          ccEmail: await lookupAdminNotifyEmail(),
          subject: `Available on Talent Bench [${releasedTalent.profileCode}] — Via Codos`,
          bodyText: `Dear ${portalAccount.name},\n\nVia Codos Management has released your profile (${releasedTalent.profileCode}) back to the Available Talent Bench. Clients can now discover and request you for new engagements.\n\nRegards,\nVia Codos Management`,
          relatedEntity: `TalentProfile:${releasedTalent.id}`,
        });
      }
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
      const updated = await updateBillingPlanByAdmin({
        planId: String(body.planId || ""),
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
        status: body.status ? String(body.status) : undefined,
      });
      if (!updated) {
        return NextResponse.json({ error: "Billing schedule not found." }, { status: 404 });
      }
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "UPDATE_BILLING_PLAN",
        entityType: "MonthlyBillingPlan",
        entityId: updated.id,
        entityLabel: updated.profileCode,
        summary: `Updated recurring date (${updated.nextDueDate}) & pricing ($${updated.fullMonthlyRateUsd}/mo, 1st mo bal $${updated.firstMonthBalanceUsd}) for ${updated.profileCode}.`,
      });
      return NextResponse.json({ plan: updated });
    }

    if (action === "NOTIFY_BILLING_DUE") {
      const planId = String(body.planId || "");
      const plans = await listAllBillingPlansForAdmin();
      const target = plans.find((p) => p.id === planId);
      if (!target) {
        return NextResponse.json({ error: "Billing schedule not found." }, { status: 404 });
      }
      const client = await prisma.clientUser.findUnique({ where: { id: target.clientId } });
      if (!client) {
        return NextResponse.json({ error: "Client not found." }, { status: 404 });
      }
      const due = getCycleDueDetails(target);
      const customNote =
        typeof body.message === "string" && body.message.trim()
          ? body.message.trim()
          : `Recurring payment reminder: $${due.amountUsd.toLocaleString()} USD (${due.cycleLabel}) for ${target.profileCode} is due on ${target.nextDueDate}. Please complete full cycle payment in Client Portal -> Payments.`;

      const updated = await markBillingReminderSent(target.id, customNote);
      const cycleInvoice = await ensureCycleInvoiceForPlan(target);

      await dispatchEmail({
        toEmail: client.email,
        ccEmail: await lookupAdminNotifyEmail(),
        subject: `Recurring Payment Due Notification (${target.nextDueDate}) — ${target.profileCode}`,
        bodyText: `Dear ${client.name},\n\nThis is your scheduled recurring billing notice for ${target.profileCode} (${target.roleTitle}).\n\nInvoice No.: ${cycleInvoice?.invoiceNo || "Auto-Generated"}\nCycle: ${due.cycleLabel}\nDue Date: ${target.nextDueDate}\nFull Balance Amount Due: $${due.amountUsd.toLocaleString()} USD\n\nPlease review the attached official Invoice PDF and sign in to your Client Portal (/portal -> Payments tab) to settle the full due amount via PayHere, Dodo Payments, or PayPal.\n\nRegards,\nVia Codos Legal & Finance`,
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
          title: `Payment Due Reminder: ${target.profileCode} ($${due.amountUsd.toLocaleString()} USD)`,
          message: `Invoice ${cycleInvoice?.invoiceNo || "pending"} (${due.cycleLabel}) is due ${target.nextDueDate}. Please complete settlement in Client Portal -> Payments.`,
          linkUrl: "/portal",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "PAYMENT",
          title: `Billing Due Notice Sent (${target.profileCode})`,
          message: `Sent $${due.amountUsd.toLocaleString()} USD reminder (due ${target.nextDueDate}) to ${client.companyName}.`,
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
        summary: `Sent recurring due notification ($${due.amountUsd} due ${target.nextDueDate}) to ${client.email}.`,
      });
      return NextResponse.json({ plan: updated });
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

      await dispatchEmail({
        toEmail: pipe.client.email,
        ccEmail: await lookupAdminNotifyEmail(),
        subject: `Step 4 Completed by Management — Proceed to Contracts [${pipe.talent.profileCode}]`,
        bodyText: `Dear ${pipe.client.name},\n\nVia Codos Management has completed your 3-way session for Candidate ${pipe.talent.profileCode} (${pipe.talent.roleTitle}).\n\nStep 5 (Legal Contracts & E-Sign) is now unlocked in your Client Portal (/portal).\n\nRegards,\nVia Codos Management`,
        relatedEntity: `ProfileRequest:${pipe.id}`,
      });

      const engStep4Contact = await lookupEngineerNotificationContact(pipe.talentId);
      if (engStep4Contact?.email) {
        try {
          await dispatchEmail({
            toEmail: engStep4Contact.email,
            subject: `3-Way Alignment Meeting Completed — ${pipe.client.companyName} (${pipe.talent.profileCode})`,
            bodyText: `Hello ${engStep4Contact.name},\n\nVia Codos Management has marked your 3-way alignment meeting with ${pipe.client.companyName} as completed. Management will release your Employment Agreement shortly in your Engineer Portal (/engineer).\n\nVia Codos Delivery Team`,
            relatedEntity: `ProfileRequest:${pipe.id}`,
          });
        } catch (emailErr) {
          console.error("Step 4 engineer email warning:", emailErr);
        }
      }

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


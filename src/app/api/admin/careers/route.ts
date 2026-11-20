import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, hasAdminRole } from "@/lib/auth";
import { dispatchEmail } from "@/lib/email";
import { recordAuditLog } from "@/lib/audit";
import { slugify } from "@/lib/sanitize";
import { createApplicationEmploymentSignatureRequest } from "@/lib/legal-templates";
import {
  listEngineerPortalAccounts,
  updateEngineerAccountStatus,
} from "@/lib/engineer-store";

const CAREERS_ROLES = ["SUPER_ADMIN", "RECRUITER"];

function parseApplicantContractFields(screeningNotes: string | null) {
  const match = String(screeningNotes || "").match(/NIC:\s*([^|]+)\s*\|\s*Address:\s*([^|]+)/i);
  return {
    nicNumber: match?.[1]?.trim() || "On File",
    residentialAddress: match?.[2]?.trim() || "Sri Lanka",
  };
}

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, CAREERS_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  const [domains, postings, applications, sampleProfiles, regContracts, portalAccounts] =
    await Promise.all([
      prisma.jobDomain.findMany({ orderBy: { name: "asc" } }),
      prisma.jobPosting.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.jobApplication.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.talentProfile.findMany({
        where: { visibilityFlag: "SAMPLE", status: "PUBLISHED" },
        orderBy: { profileCode: "asc" },
      }),
      prisma.signatureRequest.findMany({
        where: { createdBy: { startsWith: "careers-registration:" } },
        select: { createdBy: true, status: true, token: true, signedAt: true },
      }),
      listEngineerPortalAccounts(),
    ]);

  const contractByAppId = new Map(
    regContracts.map((c) => [
      String(c.createdBy || "").replace("careers-registration:", ""),
      {
        status: c.status,
        token: c.token,
        pdfUrl: c.status === "SIGNED" ? `/api/sign/${c.token}/pdf` : `/sign/${c.token}`,
      },
    ])
  );

  const accountByAppId = new Map<string, string>();
  const accountByEmail = new Map<string, string>();
  for (const acc of portalAccounts) {
    if (acc.applicationId) accountByAppId.set(acc.applicationId, acc.status);
    accountByEmail.set(acc.email.toLowerCase(), acc.status);
  }

  const enrichedApplications = applications.map((app) => ({
    ...app,
    employmentContract: contractByAppId.get(app.id) ?? null,
    portalAccountStatus:
      accountByAppId.get(app.id) ??
      accountByEmail.get(app.applicantEmail.toLowerCase()) ??
      null,
  }));

  return NextResponse.json({
    domains,
    postings,
    applications: enrichedApplications,
    sampleProfiles,
  });
}

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, CAREERS_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { action } = body;

    if (action === "CREATE_DOMAIN") {
      const slug = slugify(body.name);
      const domain = await prisma.jobDomain.upsert({
        where: { slug },
        update: { name: body.name, category: body.category || "IT" },
        create: { slug, name: body.name, category: body.category || "IT", isAutoCreated: false },
      });
      await prisma.talentDomain.upsert({
        where: { slug },
        update: { name: body.name, category: body.category || "IT" },
        create: { slug, name: body.name, category: body.category || "IT" },
      });
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "CREATE",
        entityType: "JobDomain",
        entityId: domain.id,
        entityLabel: domain.name,
        summary: `Added job & talent domain "${domain.name}"`,
      });
      return NextResponse.json({ domain });
    }

    if (action === "CREATE_JOB") {
      const dom = await prisma.jobDomain.findUnique({ where: { slug: body.domainSlug } });
      const job = await prisma.jobPosting.create({
        data: {
          title: body.title,
          domainId: dom?.id || null,
          domainSlug: body.domainSlug,
          domainName: dom?.name || body.domainName || body.domainSlug,
          employmentType: body.employmentType || "Full-time",
          location: body.location || "Remote",
          experienceRequired: body.experienceRequired || "3+ years experience",
          skillsJson: JSON.stringify(body.skills || []),
          responsibilitiesJson: JSON.stringify(body.responsibilities || []),
          status: "PUBLISHED",
        },
      });
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "CREATE",
        entityType: "JobPosting",
        entityId: job.id,
        entityLabel: job.title,
        summary: `Published open role "${job.title}"`,
      });
      return NextResponse.json({ job });
    }

    async function acceptApplicantAndSendContract(applicationId: string) {
      const app = await prisma.jobApplication.findUnique({ where: { id: applicationId } });
      if (!app) {
        return { error: "Application not found.", status: 404 as const };
      }

      let sigReq = await prisma.signatureRequest.findFirst({
        where: { createdBy: `careers-registration:${app.id}` },
      });

      if (!sigReq) {
        const { nicNumber, residentialAddress } = parseApplicantContractFields(app.screeningNotes);
        const jobRow = app.jobPostingId
          ? await prisma.jobPosting.findUnique({
              where: { id: app.jobPostingId },
              select: { title: true },
            })
          : null;

        sigReq = await createApplicationEmploymentSignatureRequest({
          applicationId: app.id,
          applicantName: app.applicantName,
          applicantEmail: app.applicantEmail,
          applicantPhone: app.applicantPhone,
          nicNumber,
          residentialAddress,
          domainName: app.domainName,
          jobTitle: jobRow?.title || `${app.domainName} Engineer`,
          expectedMonthlyRateUsd: app.expectedMonthlyRateUsd,
        });
      }

      const nextStatus = sigReq.status === "SIGNED" ? "APPROVED" : "CONTRACT_PENDING";
      const nextPortalStatus = sigReq.status === "SIGNED" ? "ACTIVE" : "CONTRACT_PENDING";

      const baseNotes = String(app.screeningNotes || "").trim();
      const noteAddition =
        sigReq.status === "SIGNED"
          ? "Employment Contract already signed"
          : `Admin Accepted — Employment Contract E-Sign Sent (/sign/${sigReq.token})`;
      const updatedNotes = baseNotes.includes(noteAddition)
        ? baseNotes
        : `${baseNotes ? `${baseNotes} | ` : ""}${noteAddition}`;

      const updatedApp = await prisma.jobApplication.update({
        where: { id: app.id },
        data: {
          screeningStatus: nextStatus,
          screeningNotes: updatedNotes,
        },
      });

      await updateEngineerAccountStatus({
        applicationId: app.id,
        email: app.applicantEmail,
        status: nextPortalStatus,
      });

      if (sigReq.status !== "SIGNED") {
        const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
        const signLink = siteUrl ? `${siteUrl}/sign/${sigReq.token}` : `/sign/${sigReq.token}`;
        await dispatchEmail({
          toEmail: app.applicantEmail,
          subject: `Via Codos Accepted Your Application — Sign Your Contract of Employment`,
          bodyText: `Dear ${app.applicantName},\n\nCongratulations! Via Codos Admin has accepted your ${app.domainName} registration.\n\nBefore entering your Employer / Engineer Portal, please review and electronically sign your Contract of Employment (06_Employment_Contract.docx) at:\n${signLink}\n\nOnce executed, your Employer / Engineer Portal access (/engineer) will unlock automatically and a stamped dual-party PDF copy will be emailed to you.\n\nRegards,\nVia Codos Talent & Operations`,
          relatedEntity: `SignatureRequest:${sigReq.id}`,
        });
      }

      await recordAuditLog({
        actorId: session!.userId,
        actorEmail: session!.email,
        actorRole: session!.role,
        action: "ADMIN_ACCEPT_ENGINEER",
        entityType: "JobApplication",
        entityId: app.id,
        entityLabel: `${app.applicantName} (${app.applicantEmail})`,
        summary: `Admin accepted applicant and dispatched Employment Contract E-Sign (/sign/${sigReq.token}).`,
      });

      return { application: updatedApp, signatureRequest: sigReq, signUrl: `/sign/${sigReq.token}` };
    }

    if (action === "ACCEPT_AND_SEND_CONTRACT") {
      const result = await acceptApplicantAndSendContract(String(body.applicationId || ""));
      if ("error" in result) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      return NextResponse.json(result);
    }

    if (action === "UPDATE_SCREENING") {
      if (body.screeningStatus === "APPROVED") {
        const existingSig = await prisma.signatureRequest.findFirst({
          where: { createdBy: `careers-registration:${body.applicationId}` },
          select: { status: true },
        });
        if (!existingSig || existingSig.status !== "SIGNED") {
          const result = await acceptApplicantAndSendContract(String(body.applicationId || ""));
          if ("error" in result) {
            return NextResponse.json({ error: result.error }, { status: result.status });
          }
          return NextResponse.json(result);
        }
      }

      const app = await prisma.jobApplication.update({
        where: { id: body.applicationId },
        data: {
          screeningStatus: body.screeningStatus,
          ...(body.screeningNotes !== undefined ? { screeningNotes: body.screeningNotes || null } : {}),
        },
      });
      if (body.screeningStatus === "REJECTED") {
        await updateEngineerAccountStatus({
          applicationId: app.id,
          email: app.applicantEmail,
          status: "REJECTED",
        });
      }
      return NextResponse.json({ application: app });
    }

    // Convert Approved Applicant (with Consent & Signed Contract) into Live Anonymized Real Talent Profile + optionally replace a Sample Profile!
    if (action === "CONVERT_TO_PROFILE") {
      const app = await prisma.jobApplication.findUnique({ where: { id: body.applicationId } });
      if (!app) return NextResponse.json({ error: "Application not found." }, { status: 404 });
      if (app.screeningStatus === "PENDING" || app.screeningStatus === "CONTRACT_PENDING") {
        return NextResponse.json(
          { error: "Applicant must be accepted and sign the Contract of Employment before conversion." },
          { status: 400 }
        );
      }
      const empContract = await prisma.signatureRequest.findFirst({
        where: { createdBy: `careers-registration:${app.id}` },
        select: { status: true },
      });
      if (empContract && empContract.status !== "SIGNED") {
        return NextResponse.json(
          { error: "Applicant must electronically sign the Contract of Employment before conversion." },
          { status: 400 }
        );
      }
      if (!app.consentToProfile) {
        return NextResponse.json(
          { error: "Applicant did not grant consent for anonymized profile publishing." },
          { status: 400 }
        );
      }

      const dom = await prisma.jobDomain.findUnique({ where: { slug: app.domainSlug } });
      const category = dom?.category === "MANAGEMENT" ? "MANAGEMENT" : "IT";
      const prefix = category === "MANAGEMENT" ? "VC-MG" : "VC-IT";
      const randomNum = Math.floor(300 + Math.random() * 699);
      const profileCode = `${prefix}-${randomNum}`;

      const monthlyRate = Number(body.monthlyRateUsd || app.expectedMonthlyRateUsd || 4500);
      const hourlyRate = Math.max(12, Math.round(monthlyRate / 160));

      const existingDraft = await prisma.talentProfile.findFirst({
        where: { internalCandidateId: app.id },
      });

      const profilePayload = {
        profileCode,
        displayName: app.applicantName,
        category,
        domainSlug: app.domainSlug,
        domainName: app.domainName,
        roleTitle: String(body.roleTitle || `${app.domainName} Specialist`),
        summary: String(
          body.anonymizedSummary ||
            app.summary ||
            `${app.yearsExperience}+ years vetted specialist in ${app.domainName}.`
        ),
        skillsJson: app.skillsJson,
        yearsExperience: app.yearsExperience,
        projectsJson: JSON.stringify([
          {
            title: `${app.domainName} Production Engagement`,
            scope: `Verified track record across ${app.yearsExperience} years of commercial delivery.`,
            outcome: "Screened and approved through Via Codos 4-stage vetting.",
            stack: JSON.parse(app.skillsJson).slice(0, 4),
          },
        ]),
        industriesJson: JSON.stringify(["External IT Sector", "Mid & Small Business"]),
        availability: "IMMEDIATE",
        hourlyRateUsd: hourlyRate,
        monthlyRateUsd: monthlyRate,
        visibilityFlag: "REAL",
        placementStatus: "AVAILABLE",
        internalCandidateId: app.id,
        status: "PUBLISHED",
      };

      const newProfile = existingDraft
        ? await prisma.talentProfile.update({
            where: { id: existingDraft.id },
            data: profilePayload,
          })
        : await prisma.talentProfile.create({ data: profilePayload });

      await updateEngineerAccountStatus({
        applicationId: app.id,
        email: app.applicantEmail,
        status: "ACTIVE",
        talentId: newProfile.id,
        profileCode: newProfile.profileCode,
      });

      // Optionally archive/replace a Sample profile
      if (body.replaceSampleProfileId) {
        await prisma.talentProfile.update({
          where: { id: body.replaceSampleProfileId },
          data: { status: "ARCHIVED" },
        });
      }

      await prisma.jobApplication.update({
        where: { id: app.id },
        data: {
          screeningStatus: "CONVERTED",
          convertedProfileId: newProfile.id,
          replacedSampleProfileId: body.replaceSampleProfileId || null,
        },
      });

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "CONVERT_APPLICANT",
        entityType: "TalentProfile",
        entityId: newProfile.id,
        entityLabel: newProfile.profileCode,
        summary: `Converted consented applicant into live REAL anonymized profile ${newProfile.profileCode}${
          body.replaceSampleProfileId ? " (replaced sample profile)" : ""
        }.`,
      });

      return NextResponse.json({ profile: newProfile });
    }

    return NextResponse.json({ error: "Unknown career action." }, { status: 400 });
  } catch (err) {
    console.error("Admin careers error:", err);
    return NextResponse.json({ error: "Careers operation failed." }, { status: 500 });
  }
}


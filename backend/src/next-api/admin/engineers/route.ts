import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getAdminSession, hasAdminRole } from "../../../next-lib/auth";
import { recordAuditLog } from "../../../next-lib/audit";
import { dispatchEmail } from "../../../next-lib/email";
import {
  createPortalNotifications,
  lookupAdminNotifyEmail,
  lookupEngineerNotificationContact,
} from "../../../next-lib/notifications";
import {
  deleteEngineerCompletely,
  releaseEngineerToAvailableBench,
} from "../../../next-lib/admin-cleanup";
import { safeJsonParse } from "../../../next-lib/sanitize";
import {
  ensureEngineerStore,
  listEngineerPortalAccounts,
  type EngineerTaskRow,
} from "../../../next-lib/engineer-store";
import { listAllBillingPlansForAdmin, pauseActiveBillingPlansForTalent } from "../../../next-lib/payment-store";

const PIPELINE_ROLES = ["SUPER_ADMIN", "RECRUITER"];

function parseApplicantContractFields(screeningNotes: string | null) {
  const raw = String(screeningNotes || "");
  const match = raw.match(/NIC:\s*([^|]+)\s*\|\s*Address:\s*([^|]+)/i);
  const countryMatch = raw.match(/Country:\s*([^|]+)/i);
  return {
    nicNumber: match?.[1]?.trim() || null,
    residentialAddress: match?.[2]?.trim() || null,
    country: countryMatch?.[1]?.trim() || null,
  };
}

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, PIPELINE_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  await ensureEngineerStore();
  const [accounts, requests, taskRows, regContracts, billingPlans] =
    await Promise.all([
      listEngineerPortalAccounts(),
      prisma.profileRequest.findMany({
        where: { stage: { notIn: ["REJECTED", "RELEASED"] } },
        include: {
          client: {
            select: {
              id: true,
              name: true,
              email: true,
              companyName: true,
              companyWebsite: true,
              companyCountry: true,
            },
          },
          interviews: {
            select: {
              id: true,
              status: true,
              overallScore: true,
              aiSummary: true,
              scheduledSlot: true,
              timezone: true,
            },
            orderBy: { createdAt: "desc" },
          },
          meetings: {
            select: {
              id: true,
              status: true,
              scheduledSlot: true,
              timezone: true,
              meetingLink: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.$queryRaw<EngineerTaskRow[]>`
        SELECT * FROM "EngineerTask" ORDER BY "updatedAt" DESC
      `,
      prisma.signatureRequest.findMany({
        where: { createdBy: { startsWith: "careers-registration:" } },
        select: { createdBy: true, status: true, token: true, signedAt: true },
      }),
      listAllBillingPlansForAdmin(),
    ]);

  const neededTalentIds = Array.from(
    new Set([...accounts.map((a) => a.talentId), ...requests.map((r) => r.talentId)].filter(Boolean))
  );
  const talents = await prisma.talentProfile.findMany({
    where:
      neededTalentIds.length > 0
        ? { OR: [{ visibilityFlag: "REAL" }, { id: { in: neededTalentIds } }] }
        : { visibilityFlag: "REAL" },
    orderBy: [{ placementStatus: "desc" }, { profileCode: "asc" }],
  });

  const appIdsNeeded = Array.from(
    new Set(
      [
        ...accounts.map((a) => a.applicationId),
        ...talents.map((t) => t.internalCandidateId),
      ].filter((x): x is string => Boolean(x))
    )
  );
  const talentIdsForApp = talents.map((t) => t.id);
  const accEmailsLower = Array.from(
    new Set(accounts.map((a) => a.email.toLowerCase()).filter(Boolean))
  );
  const appOrClauses: Array<Record<string, unknown>> = [];
  if (appIdsNeeded.length > 0) appOrClauses.push({ id: { in: appIdsNeeded } });
  if (talentIdsForApp.length > 0) appOrClauses.push({ convertedProfileId: { in: talentIdsForApp } });
  for (const email of accEmailsLower) {
    appOrClauses.push({ applicantEmail: { equals: email, mode: "insensitive" } });
  }
  const applications =
    appOrClauses.length > 0
      ? await prisma.jobApplication.findMany({
          where: { OR: appOrClauses },
          orderBy: { createdAt: "desc" },
        })
      : [];

  const accountByTalentId = new Map(accounts.map((a) => [a.talentId, a]));
  const contractByAppId = new Map(
    regContracts.map((c) => [
      String(c.createdBy || "").replace("careers-registration:", ""),
      {
        status: c.status,
        token: c.token,
        signedAt: c.signedAt,
        pdfUrl: c.status === "SIGNED" ? `/api/sign/${c.token}/pdf` : `/sign/${c.token}`,
      },
    ])
  );

  const applicationById = new Map(applications.map((a) => [a.id, a]));
  const applicationByConvertedTalentId = new Map(
    applications
      .filter((a) => Boolean(a.convertedProfileId))
      .map((a) => [String(a.convertedProfileId), a])
  );
  const applicationByEmail = new Map(
    applications.map((a) => [a.applicantEmail.toLowerCase(), a])
  );

  // Include every talent that has a Portal Account, an active client assignment, or is a REAL engineer profile
  const assignedTalentIds = new Set(requests.map((r) => r.talentId));
  const engineers = talents
    .filter(
      (t) =>
        accountByTalentId.has(t.id) ||
        assignedTalentIds.has(t.id) ||
        t.visibilityFlag === "REAL"
    )
    .map((t) => {
      const acc = accountByTalentId.get(t.id) ?? null;
      const empTasks = taskRows.filter((row) => row.talentId === t.id);
      const assignments = requests
        .filter((r) => r.talentId === t.id)
        .map((r) => ({
          pipelineRequestId: r.id,
          stage: r.stage,
          requestNotes: r.requestNotes,
          approvedAt: r.approvedAt,
          hasReleasedCustomCv: Boolean(r.releasedDossierJson),
          clientName: r.client.name,
          clientEmail: r.client.email,
          clientCompany: r.client.companyName,
          clientWebsite: r.client.companyWebsite,
          clientCountry: r.client.companyCountry,
          interviewsCount: r.interviews.length,
          interviews: r.interviews,
          meetingsCount: r.meetings.length,
          meetings: r.meetings,
        }));

      const linkedApp =
        (acc?.applicationId ? applicationById.get(acc.applicationId) : undefined) ??
        (t.internalCandidateId ? applicationById.get(t.internalCandidateId) : undefined) ??
        applicationByConvertedTalentId.get(t.id) ??
        (acc?.email ? applicationByEmail.get(acc.email.toLowerCase()) : undefined) ??
        null;

      const appId = linkedApp?.id || acc?.applicationId || t.internalCandidateId;
      const contract = appId ? contractByAppId.get(appId) ?? null : null;
      const contractFields = parseApplicantContractFields(linkedApp?.screeningNotes ?? null);
      const skills = safeJsonParse<string[]>(t.skillsJson, []);
      const projects = safeJsonParse<
        Array<{ title: string; scope: string; outcome: string; stack?: string[] }>
      >(t.projectsJson, []);
      const industries = safeJsonParse<string[]>(t.industriesJson, []);
      const plans = billingPlans.filter((bp) => bp.talentId === t.id);
      const uploadedCvUrl = acc?.cvFileUrl || linkedApp?.cvFileUrl || null;
      const uploadedCvName = acc?.cvOriginalName || linkedApp?.cvOriginalName || null;

      return {
        talentId: t.id,
        profileCode: t.profileCode,
        name: linkedApp?.applicantName || acc?.name || t.displayName || t.profileCode,
        displayName: t.displayName,
        email: acc?.email || linkedApp?.applicantEmail || "No portal email",
        portalStatus: acc?.status || "UNPROVISIONED",
        accountCreatedAt: acc?.createdAt ?? null,
        uploadedCvUrl,
        uploadedCvName,
        category: t.category,
        domainSlug: t.domainSlug,
        domainName: t.domainName,
        roleTitle: t.roleTitle,
        summary: t.summary,
        skills,
        yearsExperience: t.yearsExperience,
        projects,
        industries,
        availability: t.availability,
        hourlyRateUsd: t.hourlyRateUsd,
        monthlyRateUsd: t.monthlyRateUsd,
        placementStatus: t.placementStatus,
        visibilityFlag: t.visibilityFlag,
        profileStatus: t.status,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
        contractStatus: contract?.status ?? null,
        employmentContract: contract,
        application: linkedApp
          ? {
              id: linkedApp.id,
              applicantName: linkedApp.applicantName,
              applicantEmail: linkedApp.applicantEmail,
              applicantPhone: linkedApp.applicantPhone,
              linkedinUrl: linkedApp.linkedinUrl,
              githubUrl: linkedApp.githubUrl,
              portfolioUrl: linkedApp.portfolioUrl,
              expectedMonthlyRateUsd: linkedApp.expectedMonthlyRateUsd,
              summary: linkedApp.summary,
              yearsExperience: linkedApp.yearsExperience,
              screeningStatus: linkedApp.screeningStatus,
              screeningNotes: linkedApp.screeningNotes,
              nicNumber: contractFields.nicNumber,
              residentialAddress: contractFields.residentialAddress,
              country: contractFields.country,
              cvFileUrl: linkedApp.cvFileUrl,
              cvOriginalName: linkedApp.cvOriginalName,
              consentToProfile: linkedApp.consentToProfile,
              createdAt: linkedApp.createdAt,
            }
          : null,
        taskStats: {
          total: empTasks.length,
          done: empTasks.filter((x) => x.status === "DONE").length,
          inProgress: empTasks.filter(
            (x) => x.status === "IN_PROGRESS" || x.status === "IN_REVIEW"
          ).length,
          todo: empTasks.filter((x) => x.status === "TODO").length,
        },
        tasks: empTasks,
        assignments,
        billingPlans: plans,
      };
    });

  return NextResponse.json({ engineers });
}

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, PIPELINE_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  try {
    const body = await req.json();
    if (body.action === "RELEASE_ENGINEER") {
      const talentId = String(body.talentId || "").trim();
      if (!talentId) {
        return NextResponse.json({ error: "Engineer talentId is required." }, { status: 400 });
      }
      const releasedTalent = await releaseEngineerToAvailableBench(talentId);
      await pauseActiveBillingPlansForTalent(talentId);
      const engContact = await lookupEngineerNotificationContact(talentId);
      if (engContact?.email) {
        try {
          await dispatchEmail({
            toEmail: engContact.email,
            ccEmail: await lookupAdminNotifyEmail(),
            subject: `Available on Talent Bench [${releasedTalent.profileCode}] — Via Codos`,
            bodyText: `Hello ${engContact.name},\n\nVia Codos Management has released your profile (${releasedTalent.profileCode}) back to the Available Talent Bench for new client opportunities.\n\nVia Codos Management`,
            relatedEntity: `TalentProfile:${releasedTalent.id}`,
          });
        } catch (emailErr) {
          console.error("Engineer bench release email warning:", emailErr);
        }
      }
      await createPortalNotifications([
        {
          recipientRole: "ENGINEER",
          recipientId: releasedTalent.id,
          category: "ENGAGEMENT",
          title: `Profile Released to Available Bench (${releasedTalent.profileCode})`,
          message: `Management released your profile back to AVAILABLE status so clients can request you again.`,
          linkUrl: "/engineer",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "ENGAGEMENT",
          title: `Engineer Released: ${releasedTalent.profileCode}`,
          message: `${releasedTalent.profileCode} returned to AVAILABLE Talent Bench.`,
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
        summary: `Released engineer ${releasedTalent.profileCode} back to AVAILABLE on Talent Bench so new clients can request them again.`,
      });
      return NextResponse.json({ ok: true, talent: releasedTalent });
    }
    if (body.action === "DELETE_ENGINEER") {
      const talentId = String(body.talentId || "").trim();
      if (!talentId) {
        return NextResponse.json({ error: "Engineer talentId is required." }, { status: 400 });
      }
      const deleted = await deleteEngineerCompletely(talentId);
      if (!deleted) {
        return NextResponse.json({ error: "Engineer not found." }, { status: 404 });
      }
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "DELETE_ENGINEER",
        entityType: "TalentProfile",
        entityId: deleted.id,
        entityLabel: deleted.profileCode,
        summary: `Permanently deleted engineer ${deleted.profileCode}${deleted.name ? ` (${deleted.name})` : ""} and portal credentials.`,
      });
      return NextResponse.json({ ok: true, deleted });
    }
    return NextResponse.json({ error: "Unknown engineer action." }, { status: 400 });
  } catch (err) {
    console.error("Admin engineer action error:", err);
    return NextResponse.json({ error: "Failed to process engineer action." }, { status: 500 });
  }
}

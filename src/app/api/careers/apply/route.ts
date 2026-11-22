import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  slugify,
  validateEmailAddress,
  validateNicOrPassport,
  validateOptionalHttpUrl,
  validatePhoneNumber,
  validateRequiredHttpUrl,
} from "@/lib/sanitize";
import { ENGINEER_COOKIE, SESSION_MAX_AGE_SECONDS, signEngineerToken } from "@/lib/auth";
import { dispatchEmail } from "@/lib/email";
import { recordAuditLog } from "@/lib/audit";
import {
  createRegisteredEngineerAccount,
  findEngineerAccountByEmail,
} from "@/lib/engineer-store";
import {
  checkRateLimit,
  getClientIp,
  resolveUploadStorageDir,
  validateAndScanUploadBuffer,
} from "@/lib/security";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const limit = checkRateLimit(`careers-apply:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many submissions. Please wait before trying again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const formData = await req.formData();
    const applicantName = String(formData.get("applicantName") || "").trim();
    const applicantEmailRaw = String(formData.get("applicantEmail") || "").trim();
    const country = String(formData.get("country") || "").trim();
    const applicantPhoneRaw = String(formData.get("applicantPhone") || "").trim();
    const password = String(formData.get("password") || "");
    const nicRaw = String(formData.get("nicNumber") || "").trim();
    const residentialAddress = String(formData.get("residentialAddress") || "").trim();
    const linkedinRaw = String(formData.get("linkedinUrl") || "").trim();
    const githubRaw = String(formData.get("githubUrl") || "").trim();
    const portfolioRaw = String(formData.get("portfolioUrl") || "").trim();
    const jobPostingId = String(formData.get("jobPostingId") || "").trim() || null;
    const selectedDomain = String(formData.get("selectedDomain") || "").trim();
    const customDomainName = String(formData.get("customDomainName") || "").trim();
    const domainCategory = String(formData.get("domainCategory") || "IT").trim();
    const skillsRaw = String(formData.get("skills") || "").trim();
    const yearsExperience = Number(formData.get("yearsExperience") || "0");
    const expectedMonthlyRateUsd = Number(formData.get("expectedMonthlyRateUsd") || "0") || null;
    const summary = String(formData.get("summary") || "").trim();
    const consentToProfile = formData.get("consentToProfile") === "true";
    const cvFile = formData.get("cv") as File | null;

    if (applicantName.length < 2) {
      return NextResponse.json(
        { error: "Please enter your full legal name (at least 2 characters)." },
        { status: 400 }
      );
    }

    const emailCheck = validateEmailAddress(applicantEmailRaw);
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }
    const applicantEmail = emailCheck.normalized;

    const phoneCheck = validatePhoneNumber(applicantPhoneRaw, true);
    if (!phoneCheck.valid) {
      return NextResponse.json({ error: phoneCheck.error }, { status: 400 });
    }
    const applicantPhone = phoneCheck.normalized;

    const nicCheck = validateNicOrPassport(nicRaw);
    if (!nicCheck.valid) {
      return NextResponse.json({ error: nicCheck.error }, { status: 400 });
    }
    const nicNumber = nicCheck.normalized;

    if (residentialAddress.length < 5) {
      return NextResponse.json(
        { error: "Please enter a valid residential address (at least 5 characters)." },
        { status: 400 }
      );
    }

    if (country.length < 2) {
      return NextResponse.json(
        { error: "Please select your country." },
        { status: 400 }
      );
    }

    const linkedinCheck = validateRequiredHttpUrl(
      linkedinRaw,
      "LinkedIn Profile URL",
      ["linkedin.com"],
      "https://linkedin.com/in/username"
    );
    if (!linkedinCheck.valid) {
      return NextResponse.json({ error: linkedinCheck.error }, { status: 400 });
    }
    const linkedinUrl = linkedinCheck.normalized;

    const githubCheck = validateRequiredHttpUrl(
      githubRaw,
      "GitHub Profile URL",
      ["github.com"],
      "https://github.com/username"
    );
    if (!githubCheck.valid) {
      return NextResponse.json({ error: githubCheck.error }, { status: 400 });
    }
    const githubUrl = githubCheck.normalized;

    const portfolioCheck = validateOptionalHttpUrl(portfolioRaw, "Portfolio URL");
    if (!portfolioCheck.valid) {
      return NextResponse.json({ error: portfolioCheck.error }, { status: 400 });
    }
    const portfolioUrl = portfolioCheck.normalized;

    if (!password || password.length < 8) {
      return NextResponse.json(
        { error: "Portal account password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const existingAccount = await findEngineerAccountByEmail(applicantEmail);
    if (existingAccount) {
      return NextResponse.json(
        {
          error:
            "An Employer / Engineer Portal account with this email already exists. Please sign in at /engineer/login.",
        },
        { status: 409 }
      );
    }

    // Determine domain: either existing or auto-create a new domain!
    let finalDomainName = customDomainName || selectedDomain || "Software Engineering";
    let finalDomainSlug = slugify(finalDomainName) || "software-engineering";
    let autoCreatedDomain = false;

    const existingJobDomain = await prisma.jobDomain.findUnique({
      where: { slug: finalDomainSlug },
    });
    if (!existingJobDomain) {
      await prisma.jobDomain.create({
        data: {
          slug: finalDomainSlug,
          name: finalDomainName,
          category: domainCategory === "MANAGEMENT" ? "MANAGEMENT" : "IT",
          isAutoCreated: true,
        },
      });
      autoCreatedDomain = true;
    } else {
      finalDomainName = existingJobDomain.name;
      finalDomainSlug = existingJobDomain.slug;
    }

    // Also ensure TalentDomain exists so approved conversion works seamlessly
    const existingTalentDomain = await prisma.talentDomain.findUnique({
      where: { slug: finalDomainSlug },
    });
    if (!existingTalentDomain) {
      await prisma.talentDomain.create({
        data: {
          slug: finalDomainSlug,
          name: finalDomainName,
          category: domainCategory === "MANAGEMENT" ? "MANAGEMENT" : "IT",
          description: `Auto-created talent domain for ${finalDomainName}.`,
        },
      });
    }

    // Save uploaded CV file safely outside executable webroot with magic-byte + malware scan
    let cvFileUrl: string | null = null;
    let cvOriginalName: string | null = null;
    if (cvFile && cvFile.size > 0) {
      const buffer = Buffer.from(await cvFile.arrayBuffer());
      const scan = await validateAndScanUploadBuffer(cvFile.name, cvFile.type, buffer, "cv");
      if (!scan.ok) {
        return NextResponse.json({ error: scan.error }, { status: 400 });
      }
      const dir = resolveUploadStorageDir("cvs");
      await fs.mkdir(dir, { recursive: true });
      const fileName = scan.safeFilename;
      const absPath = path.join(dir, fileName);
      await fs.writeFile(absPath, buffer, { mode: 0o644 });
      cvFileUrl = `/api/careers/cv/${fileName}`;
      cvOriginalName = cvFile.name;
    }

    const skillsArr = skillsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const application = await prisma.jobApplication.create({
      data: {
        jobPostingId,
        applicantName,
        applicantEmail: applicantEmail.toLowerCase(),
        applicantPhone: applicantPhone || null,
        linkedinUrl,
        githubUrl,
        portfolioUrl: portfolioUrl || null,
        domainName: finalDomainName,
        domainSlug: finalDomainSlug,
        skillsJson: JSON.stringify(skillsArr),
        yearsExperience,
        expectedMonthlyRateUsd,
        summary: summary || null,
        cvFileUrl,
        cvOriginalName,
        consentToProfile,
        screeningStatus: "PENDING",
        screeningNotes: `NIC: ${nicNumber} | Address: ${residentialAddress} | Country: ${country} | Portal account created (PENDING Admin acceptance)`,
      },
    });

    const jobRow = jobPostingId
      ? await prisma.jobPosting.findUnique({ where: { id: jobPostingId }, select: { title: true } })
      : null;

    const category = domainCategory === "MANAGEMENT" ? "MANAGEMENT" : "IT";
    const prefix = category === "MANAGEMENT" ? "VC-MG" : "VC-IT";
    const tempCode = `${prefix}-PEND-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const monthlyRate = expectedMonthlyRateUsd || 4500;
    const hourlyRate = Math.max(12, Math.round(monthlyRate / 160));
    const roleTitle = jobRow?.title || `${finalDomainName} Specialist`;

    // Private DRAFT talent profile (never shown publicly until Admin converts & publishes)
    const draftTalent = await prisma.talentProfile.create({
      data: {
        profileCode: tempCode,
        displayName: applicantName,
        category,
        domainSlug: finalDomainSlug,
        domainName: finalDomainName,
        roleTitle,
        summary: summary || `${yearsExperience}+ years experience in ${finalDomainName}.`,
        skillsJson: JSON.stringify(skillsArr),
        yearsExperience,
        projectsJson: JSON.stringify([]),
        industriesJson: JSON.stringify(["External IT Sector"]),
        availability: "IMMEDIATE",
        hourlyRateUsd: hourlyRate,
        monthlyRateUsd: monthlyRate,
        visibilityFlag: "REAL",
        placementStatus: "AVAILABLE",
        internalCandidateId: application.id,
        status: "DRAFT",
      },
    });

    const engineerAccount = await createRegisteredEngineerAccount({
      applicationId: application.id,
      talentId: draftTalent.id,
      profileCode: tempCode,
      email: applicantEmail,
      name: applicantName,
      password,
      status: "PENDING",
    });

    await dispatchEmail({
      toEmail: applicantEmail.toLowerCase(),
      subject: "Via Codos Employer / Engineer Portal Account Created (Pending Review)",
      bodyText: `Dear ${applicantName},\n\nThank you for registering with Via Codos (${finalDomainName}).\n\nYour Employer / Engineer Portal account (${tempCode}) has been created and is currently in a PENDING state awaiting Via Codos Admin approval.\n\nOnce an administrator approves your application request, your Employer / Engineer Portal access (/engineer) unlocks immediately for interviews and client meetings.\n\nFollowing your client meeting with Management, Management will release your Contract of Employment inside the portal for electronic signature.\n\nRegards,\nVia Codos Talent & Operations`,
      relatedEntity: `JobApplication:${application.id}`,
    });

    await recordAuditLog({
      actorEmail: applicantEmail.toLowerCase(),
      actorRole: "ENGINEER_APPLICANT",
      action: "ENGINEER_REGISTER",
      entityType: "JobApplication",
      entityId: application.id,
      entityLabel: `${applicantName} (${tempCode})`,
      summary: `Candidate registered with Employer/Engineer Portal account in PENDING state awaiting Admin acceptance.`,
      ipAddress: ip,
    });

    const token = await signEngineerToken({
      engineerId: engineerAccount.id,
      talentId: draftTalent.id,
      profileCode: tempCode,
      email: engineerAccount.email,
      name: engineerAccount.name,
      roleTitle,
      kind: "engineer",
    });

    const res = NextResponse.json({
      application,
      autoCreatedDomain,
      domainName: finalDomainName,
      accountStatus: "PENDING",
      profileCode: tempCode,
      redirectUrl: "/engineer",
    });
    res.cookies.set(ENGINEER_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return res;
  } catch (err) {
    console.error("Career application error:", err);
    return NextResponse.json(
      { error: "Failed to submit career application." },
      { status: 500 }
    );
  }
}


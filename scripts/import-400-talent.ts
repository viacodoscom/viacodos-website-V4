import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { PrismaClient } from "@prisma/client";

type JobSeed = {
  title: string;
  category: "IT" | "MANAGEMENT";
  domainName: string;
  domainSlug: string;
  employmentType: string;
  location: string;
  experienceRequired: string;
  skillsJson: string;
  responsibilitiesJson: string;
  description: string;
};

type CandidateSeed = {
  jobIndex: number;
  applicantName: string;
  applicantEmail: string;
  applicantPhone: string;
  portfolioUrl: string;
  domainName: string;
  domainSlug: string;
  skillsJson: string;
  yearsExperience: number;
  expectedMonthlyRateUsd: number;
  summary: string;
  cvFileUrl: string | null;
  cvOriginalName: string;
  consentToProfile: boolean;
  screeningStatus: string;
  screeningNotes: string;
  projectsJson: string;
  industriesJson: string;
  education: string;
};

function loadSeedData(filePath: string): { jobs: JobSeed[]; candidates: CandidateSeed[] } {
  const raw = fs.readFileSync(filePath, "utf8");
  const jobsStart = raw.indexOf("const jobs: JobSeed[] = [");
  const jobsEndToken = "] as JobSeed[];";
  const jobsEnd = raw.indexOf(jobsEndToken);
  const candStart = raw.indexOf("const candidates: CandidateSeed[] = [");
  const candEndToken = "] as CandidateSeed[];";
  const candEnd = raw.indexOf(candEndToken);

  if (jobsStart === -1 || jobsEnd === -1 || candStart === -1 || candEnd === -1) {
    throw new Error("Could not locate jobs/candidates arrays inside seed-via-codos.ts.txt");
  }

  const jobsLiteral = raw
    .slice(jobsStart + "const jobs: JobSeed[] = ".length, jobsEnd + 1);
  const candLiteral = raw
    .slice(candStart + "const candidates: CandidateSeed[] = ".length, candEnd + 1);

  const jobs = vm.runInNewContext(`(${jobsLiteral})`) as JobSeed[];
  const candidates = vm.runInNewContext(`(${candLiteral})`) as CandidateSeed[];
  return { jobs, candidates };
}

function makeCuidLike(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(10).toString("hex")}`;
}

async function main() {
  const seedFile = path.join(process.cwd(), "seed-via-codos.ts.txt");
  const { jobs, candidates } = loadSeedData(seedFile);
  if (jobs.length !== 40 || candidates.length !== 400) {
    throw new Error(`Expected 40 jobs & 400 candidates, got ${jobs.length} / ${candidates.length}`);
  }

  const prisma = new PrismaClient();
  try {
    console.log("Removing existing TalentProfile / TalentDomain / demo pipeline rows...");

    // Clean dynamic tables tied to old sample profiles before wiping TalentProfile
    for (const table of [
      "ClientEngineerMessage",
      "EngineerTask",
      "EngineerAccount",
      "BillingInvoice",
      "MonthlyBillingPlan",
      "ManagementThreadMessage",
      "ManagementPortalRoom",
    ]) {
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM "${table}"`);
      } catch {
        // Ignore if table not initialized yet
      }
    }

    await prisma.profileRequest.deleteMany({});
    await prisma.talentProfile.deleteMany({});
    await prisma.talentDomain.deleteMany({});
    await prisma.jobApplication.deleteMany({});
    await prisma.jobPosting.deleteMany({});
    await prisma.jobDomain.deleteMany({});

    console.log(`Inserting ${jobs.length} domains & job postings...`);

    const uniqueDomains = new Map<string, { slug: string; name: string; category: string; sortOrder: number }>();
    jobs.forEach((job, idx) => {
      if (!uniqueDomains.has(job.domainSlug)) {
        uniqueDomains.set(job.domainSlug, {
          slug: job.domainSlug,
          name: job.domainName,
          category: job.category,
          sortOrder: idx + 1,
        });
      }
    });

    const jobDomainIdBySlug = new Map<string, string>();
    const jobDomainRows = Array.from(uniqueDomains.values()).map((d) => {
      const id = makeCuidLike("jdom");
      jobDomainIdBySlug.set(d.slug, id);
      return {
        id,
        slug: d.slug,
        name: d.name,
        category: d.category,
        isAutoCreated: false,
      };
    });

    const talentDomainRows = Array.from(uniqueDomains.values()).map((d) => ({
      id: makeCuidLike("tdom"),
      slug: d.slug,
      name: d.name,
      category: d.category,
      description: `${d.name} vetted specialists (${d.category})`,
      sortOrder: d.sortOrder,
    }));

    await prisma.jobDomain.createMany({ data: jobDomainRows });
    await prisma.talentDomain.createMany({ data: talentDomainRows });

    const postingIds: string[] = [];
    const postingRows = jobs.map((job) => {
      const id = makeCuidLike("job");
      postingIds.push(id);
      return {
        id,
        title: job.title,
        domainId: jobDomainIdBySlug.get(job.domainSlug) || null,
        domainSlug: job.domainSlug,
        domainName: job.domainName,
        employmentType: job.employmentType,
        location: job.location,
        experienceRequired: job.experienceRequired,
        skillsJson: job.skillsJson,
        responsibilitiesJson: job.responsibilitiesJson,
        description: job.description,
        status: "PUBLISHED",
      };
    });
    await prisma.jobPosting.createMany({ data: postingRows });

    let itSeq = 0;
    let mgSeq = 0;
    const availCycle = ["IMMEDIATE", "IMMEDIATE", "IMMEDIATE", "TWO_WEEKS"] as const;

    const appRows: Array<{
      id: string;
      jobPostingId: string;
      applicantName: string;
      applicantEmail: string;
      applicantPhone: string;
      portfolioUrl: string;
      domainName: string;
      domainSlug: string;
      skillsJson: string;
      yearsExperience: number;
      expectedMonthlyRateUsd: number;
      summary: string;
      cvFileUrl: string | null;
      cvOriginalName: string;
      consentToProfile: boolean;
      screeningStatus: string;
      screeningNotes: string;
      convertedProfileId: string;
    }> = [];

    const talentRows: Array<{
      id: string;
      profileCode: string;
      displayName: string;
      category: string;
      domainSlug: string;
      domainName: string;
      roleTitle: string;
      summary: string;
      skillsJson: string;
      yearsExperience: number;
      projectsJson: string;
      industriesJson: string;
      availability: string;
      hourlyRateUsd: number;
      monthlyRateUsd: number;
      visibilityFlag: string;
      placementStatus: string;
      internalCandidateId: string;
      status: string;
    }> = [];

    for (let i = 0; i < candidates.length; i += 1) {
      const c = candidates[i];
      const job = jobs[c.jobIndex];
      const category = job.category === "MANAGEMENT" ? "MANAGEMENT" : "IT";
      const profileCode =
        category === "MANAGEMENT"
          ? `VC-MG-${String(++mgSeq).padStart(3, "0")}`
          : `VC-IT-${String(++itSeq).padStart(3, "0")}`;

      const appId = makeCuidLike("app");
      const profileId = makeCuidLike("tal");

      const projectHighlights = (
        JSON.parse(c.projectsJson) as Array<{
          title: string;
          scope: string;
          outcome: string;
          stack: string[];
        }>
      )
        .map((p) => `${p.title}: ${p.scope} Outcome: ${p.outcome} Tools: ${p.stack.join(", ")}.`)
        .join(" ");
      const industriesList = (JSON.parse(c.industriesJson) as string[]).join(", ");
      const monthlyRateUsd = Math.max(800, Math.round(Number(c.expectedMonthlyRateUsd) || 3500));
      const hourlyRateUsd = Math.max(12, Math.round(monthlyRateUsd / 160));

      appRows.push({
        id: appId,
        jobPostingId: postingIds[c.jobIndex],
        applicantName: c.applicantName,
        applicantEmail: c.applicantEmail,
        applicantPhone: c.applicantPhone,
        portfolioUrl: c.portfolioUrl,
        domainName: c.domainName,
        domainSlug: c.domainSlug,
        skillsJson: c.skillsJson,
        yearsExperience: c.yearsExperience,
        expectedMonthlyRateUsd: monthlyRateUsd,
        summary: `${c.summary} Education: ${c.education}. Industry exposure: ${industriesList}. Selected project work: ${projectHighlights}`,
        cvFileUrl: c.cvFileUrl,
        cvOriginalName: c.cvOriginalName,
        consentToProfile: c.consentToProfile,
        screeningStatus: "CONVERTED",
        screeningNotes: c.screeningNotes,
        convertedProfileId: profileId,
      });

      talentRows.push({
        id: profileId,
        profileCode,
        displayName: c.applicantName,
        category,
        domainSlug: c.domainSlug,
        domainName: c.domainName,
        roleTitle: job.title,
        summary: `${c.summary} Education: ${c.education}.`,
        skillsJson: c.skillsJson,
        yearsExperience: c.yearsExperience,
        projectsJson: c.projectsJson,
        industriesJson: c.industriesJson,
        availability: availCycle[i % availCycle.length],
        hourlyRateUsd,
        monthlyRateUsd,
        visibilityFlag: "REAL",
        placementStatus: "AVAILABLE",
        internalCandidateId: appId,
        status: "PUBLISHED",
      });
    }

    console.log(`Inserting ${appRows.length} JobApplication rows and ${talentRows.length} TalentProfile rows...`);
    await prisma.jobApplication.createMany({ data: appRows });
    await prisma.talentProfile.createMany({ data: talentRows });

    const [finalDomCount, finalTalentCount, itCount, mgCount] = await Promise.all([
      prisma.talentDomain.count(),
      prisma.talentProfile.count(),
      prisma.talentProfile.count({ where: { category: "IT" } }),
      prisma.talentProfile.count({ where: { category: "MANAGEMENT" } }),
    ]);

    console.log(
      `Done! TalentDomains=${finalDomCount}, TalentProfiles=${finalTalentCount} (IT=${itCount}, MANAGEMENT=${mgCount}).`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Failed importing 400 talent profiles:", err);
  process.exit(1);
});


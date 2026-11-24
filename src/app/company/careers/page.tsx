import React from "react";
import { prisma } from "@/lib/prisma";
import { safeJsonParse } from "@/lib/sanitize";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { CareersApplyClient } from "@/components/CareersApplyClient";
import { JsonLd } from "@/components/JsonLd";
import { buildPageMetadata, jobPostingJsonLd } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Careers | Engineering & Management Openings",
  description:
    "Apply to join Via Codos engineering and operations teams—40 open IT, legacy systems, AI/ML, DevOps, and management roles with global enterprise clients.",
  path: "/company/careers",
});

export const dynamic = "force-dynamic";

export default async function CareersPage() {
  const [postings, domains] = await Promise.all([
    prisma.jobPosting.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { createdAt: "desc" },
    }),
    prisma.jobDomain.findMany({ orderBy: { name: "asc" } }),
  ]);

  const mappedJobs = postings.map((p) => ({
    id: p.id,
    title: p.title,
    domainSlug: p.domainSlug,
    domainName: p.domainName,
    employmentType: p.employmentType,
    location: p.location,
    experienceRequired: p.experienceRequired,
    skills: safeJsonParse<string[]>(p.skillsJson, []),
    responsibilities: safeJsonParse<string[]>(p.responsibilitiesJson, []),
  }));

  const jobSchemas = postings.slice(0, 40).map((p) =>
    jobPostingJsonLd({
      title: p.title,
      description: p.description || `${p.title} (${p.domainName}) — ${p.experienceRequired}`,
      employmentType: p.employmentType,
      location: p.location,
      datePosted: p.createdAt,
      skills: safeJsonParse<string[]>(p.skillsJson, []),
    })
  );

  return (
    <PublicShell>
      {jobSchemas.length > 0 && <JsonLd data={jobSchemas} />}
      <PageBanner
        crumbs={[{ label: "Company", href: "/company/about" }, { label: "Careers" }]}
        eyebrow="Careers & Talent Pipeline"
        title="Join the Via Codos Engineering & Management Network"
        subtitle="Work directly with global enterprises across the US, UK, EU, and Australia. Remote-first, high-trust pods."
      />
      <section className="py-16 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <CareersApplyClient jobs={mappedJobs} domains={domains} />
        </div>
      </section>
    </PublicShell>
  );
}


import React from "react";
import { prisma } from "@/lib/prisma";
import { anonymizeTalentProfile } from "@/lib/sanitize";
import { getClientSession } from "@/lib/auth";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { TalentBrowser } from "@/components/TalentBrowser";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Talent Bench | Pre-Vetted Software, Legacy & Management Specialists",
  description:
    "Browse 400+ anonymized, pre-vetted software engineers, AI/ML specialists, DevOps architects, legacy Mainframe/MultiValue developers, and operations leaders under NDA.",
  path: "/talent",
});

export const dynamic = "force-dynamic";

export default async function TalentPage() {
  const [rawProfiles, domains, session, activePipelineRows] = await Promise.all([
    prisma.talentProfile.findMany({
      where: { status: "PUBLISHED" },
      orderBy: [{ visibilityFlag: "asc" }, { profileCode: "asc" }],
    }),
    prisma.talentDomain.findMany({ orderBy: { sortOrder: "asc" } }),
    getClientSession(),
    prisma.profileRequest.findMany({
      where: { stage: { notIn: ["REJECTED", "RELEASED"] } },
      select: { talentId: true },
      distinct: ["talentId"],
    }),
  ]);
  const busyTalentIds = new Set(activePipelineRows.map((r) => r.talentId));

  let verificationStatus: string | null = null;
  if (session) {
    const client = await prisma.clientUser.findUnique({ where: { id: session.clientId } });
    verificationStatus = client?.verificationStatus ?? null;
  }

  return (
    <PublicShell>
      <PageBanner
        crumbs={[{ label: "Talent Bench" }]}
        eyebrow="Staff Augmentation · Anonymized Profiles"
        title="Vetted IT, Legacy & Management Talent Bench"
        subtitle="Browse anonymized engineering and management specialists by domain, skill, experience, industry, and availability — under strict NDA-first governance."
      />
      <section className="py-12 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <TalentBrowser
            initialProfiles={rawProfiles.map((p) => ({
              ...anonymizeTalentProfile(p),
              inActivePipeline: busyTalentIds.has(p.id),
            }))}
            domains={domains}
            isClientLoggedIn={Boolean(session)}
            clientVerificationStatus={verificationStatus}
          />
        </div>
      </section>
    </PublicShell>
  );
}


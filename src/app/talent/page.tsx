import React from "react";
import { prisma } from "@/lib/prisma";
import { anonymizeTalentProfile } from "@/lib/sanitize";
import { getClientSession } from "@/lib/auth";
import { getOrSetTtlCache } from "@/lib/ttl-cache";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { TalentBrowser } from "@/components/TalentBrowser";
import { HiringLinksStrip } from "@/components/HiringLinksStrip";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Talent Bench | Pre-Vetted Software, Legacy & Management Specialists",
  description:
    "Browse anonymized, pre-vetted software engineers, AI/ML specialists, DevOps architects, legacy Mainframe/MultiValue developers, and operations leaders under NDA.",
  path: "/talent",
});

export const dynamic = "force-dynamic";

const INITIAL_TALENT_PAGE_SIZE = 24;

export default async function TalentPage() {
  const [catalog, session, activePipelineRows] = await Promise.all([
    getOrSetTtlCache("public:talent_page", 120_000, async () => {
      const [rawProfiles, domains, categoryGroups, industryRows] = await Promise.all([
        prisma.talentProfile.findMany({
          where: { status: "PUBLISHED" },
          orderBy: [{ visibilityFlag: "asc" }, { createdAt: "desc" }, { profileCode: "desc" }],
          take: INITIAL_TALENT_PAGE_SIZE,
        }),
        prisma.talentDomain.findMany({ orderBy: { sortOrder: "asc" } }),
        prisma.talentProfile.groupBy({
          by: ["category"],
          where: { status: "PUBLISHED" },
          _count: { _all: true },
        }),
        prisma.talentProfile.findMany({
          where: { status: "PUBLISHED" },
          select: { industriesJson: true },
        }),
      ]);
      return { rawProfiles, domains, categoryGroups, industryRows };
    }),
    getClientSession(),
    getOrSetTtlCache("public:active_pipeline_talent_ids", 15_000, () =>
      prisma.profileRequest.findMany({
        where: { stage: { in: ["CONTRACT", "PAYMENT", "HIRED"] } },
        select: { talentId: true },
        distinct: ["talentId"],
      })
    ),
  ]);
  const { rawProfiles, domains, categoryGroups, industryRows } = catalog;
  const busyTalentIds = new Set(activePipelineRows.map((r) => r.talentId));

  const categoryCounts = { ALL: 0, IT: 0, MANAGEMENT: 0 };
  for (const grp of categoryGroups) {
    const cnt = grp._count._all;
    categoryCounts.ALL += cnt;
    if (grp.category === "IT") categoryCounts.IT = cnt;
    if (grp.category === "MANAGEMENT") categoryCounts.MANAGEMENT = cnt;
  }
  const industrySet = new Set<string>();
  for (const row of industryRows) {
    try {
      const arr = JSON.parse(row.industriesJson) as unknown[];
      if (Array.isArray(arr)) {
        for (const item of arr) {
          if (typeof item === "string" && item.trim()) industrySet.add(item.trim());
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }
  const allIndustries = Array.from(industrySet).sort();

  let verificationStatus: string | null = null;
  let clientRequestedTalentIds: string[] = [];
  let clientPrefill: {
    name?: string | null;
    email?: string | null;
    company?: string | null;
    phone?: string | null;
    verificationStatus?: string | null;
  } | null = null;
  if (session) {
    const [client, clientOpenReqs] = await Promise.all([
      prisma.clientUser.findUnique({ where: { id: session.clientId } }),
      prisma.profileRequest.findMany({
        where: {
          clientId: session.clientId,
          stage: { notIn: ["REJECTED", "RELEASED"] },
        },
        select: { talentId: true },
        distinct: ["talentId"],
      }),
    ]);
    verificationStatus = client?.verificationStatus ?? null;
    clientRequestedTalentIds = clientOpenReqs.map((r) => r.talentId);
    if (client) {
      clientPrefill = {
        name: client.name,
        email: client.email,
        company: client.companyName,
        phone: client.phone,
        verificationStatus: client.verificationStatus,
      };
    }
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
            totalCount={categoryCounts.ALL}
            categoryCounts={categoryCounts}
            initialIndustries={allIndustries}
            pageSize={INITIAL_TALENT_PAGE_SIZE}
            isClientLoggedIn={Boolean(session)}
            clientVerificationStatus={verificationStatus}
            clientRequestedTalentIds={clientRequestedTalentIds}
            clientPrefill={clientPrefill}
          />
          <HiringLinksStrip />
        </div>
      </section>
    </PublicShell>
  );
}


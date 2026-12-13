import type { Metadata } from "next";
import React from "react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { anonymizeTalentProfile } from "@/lib/sanitize";
import { getClientSession } from "@/lib/auth";
import { getOrSetTtlCache } from "@/lib/ttl-cache";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { TalentBrowser } from "@/components/TalentBrowser";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbJsonLd, buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ domain: string }>;
}): Promise<Metadata> {
  const { domain } = await params;
  const domains = await getOrSetTtlCache("public:talent_domains", 120_000, () =>
    prisma.talentDomain.findMany({ orderBy: { sortOrder: "asc" } })
  );
  const domRecord = domains.find((d) => d.slug === domain);
  if (!domRecord) return {};
  return buildPageMetadata({
    title: `${domRecord.name} Specialists | Talent Bench`,
    description:
      domRecord.description ||
      `Browse pre-vetted ${domRecord.name} specialists under anonymized Profile IDs on the Via Codos Talent Bench.`,
    path: `/talent/${domRecord.slug}`,
  });
}

export default async function TalentDomainPage({
  params,
}: {
  params: Promise<{ domain: string }>;
}) {
  const { domain } = await params;
  const [domains, rawProfiles, session] = await Promise.all([
    getOrSetTtlCache("public:talent_domains", 120_000, () =>
      prisma.talentDomain.findMany({ orderBy: { sortOrder: "asc" } })
    ),
    getOrSetTtlCache("public:talent_published_all", 120_000, () =>
      prisma.talentProfile.findMany({
        where: { status: "PUBLISHED" },
        orderBy: [{ visibilityFlag: "asc" }, { createdAt: "desc" }, { profileCode: "desc" }],
      })
    ),
    getClientSession(),
  ]);
  const domRecord = domains.find((d) => d.slug === domain);

  if (!domRecord) {
    notFound();
  }

  let verificationStatus: string | null = null;
  if (session) {
    const client = await prisma.clientUser.findUnique({ where: { id: session.clientId } });
    verificationStatus = client?.verificationStatus ?? null;
  }

  return (
    <PublicShell>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Talent Bench", path: "/talent" },
          { name: domRecord.name, path: `/talent/${domRecord.slug}` },
        ])}
      />
      <PageBanner
        crumbs={[{ label: "Talent Bench", href: "/talent" }, { label: domRecord.name }]}
        eyebrow={`${domRecord.category} Domain`}
        title={domRecord.name}
        subtitle={domRecord.description || `Browse vetted ${domRecord.name} profiles under anonymized Profile IDs.`}
      />
      <section className="py-12 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <TalentBrowser
            initialProfiles={rawProfiles.map(anonymizeTalentProfile)}
            domains={domains}
            initialDomain={domain}
            isClientLoggedIn={Boolean(session)}
            clientVerificationStatus={verificationStatus}
          />
        </div>
      </section>
    </PublicShell>
  );
}


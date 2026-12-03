import React from "react";
import { prisma } from "@/lib/prisma";
import { getOrSetTtlCache } from "@/lib/ttl-cache";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { TeamMemberCard } from "@/components/TeamMemberCard";
import { listTeamMembers } from "@/lib/team-store";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Meet Our Team | Leadership & Engineering Governance",
  description:
    "Meet the delivery directors, engineering leaders, and product architects leading Via Codos (PVT) LTD across Sri Lanka and global client engagements.",
  path: "/company/team",
});

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const [team, teamSectionSetting] = await getOrSetTtlCache("public:team_page", 120_000, () =>
    Promise.all([
      listTeamMembers({ onlyVisible: true }),
      prisma.siteSetting.findUnique({ where: { key: "team_section" } }),
    ])
  );

  let sectionCfg: { eyebrow?: string; heading?: string; subtitle?: string } = {};
  try {
    if (teamSectionSetting?.valueJson) sectionCfg = JSON.parse(teamSectionSetting.valueJson);
  } catch {
    // Fallback to defaults
  }

  return (
    <PublicShell>
      <PageBanner
        crumbs={[{ label: "Company", href: "/company/about" }, { label: "Our Team" }]}
        eyebrow={sectionCfg.eyebrow || "Leadership"}
        title={sectionCfg.heading || "Meet the Experts"}
        subtitle={
          sectionCfg.subtitle ||
          "Accountable engineering, AI, and talent leadership overseeing every Via Codos engagement."
        }
      />
      <section className="py-16 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {team.map((m) => (
            <TeamMemberCard
              key={m.id}
              name={m.name}
              role={m.role}
              imageUrl={m.imageUrl}
              imagePosition={m.imagePosition}
              bio={m.bio}
              headingAs="h2"
            />
          ))}
        </div>
      </section>
    </PublicShell>
  );
}


import React from "react";
import { CaseStudiesDirectory } from "@/components/CaseStudiesDirectory";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Portfolio & Case Studies",
  description:
    "See how Via Codos delivers vertical ERPs, custom enterprise platforms, and AI automation systems with measurable operational outcomes.",
  path: "/portfolio",
});

export const dynamic = "force-dynamic";

export default async function PortfolioPage() {
  return (
    <CaseStudiesDirectory
      crumbLabel="Portfolio"
      eyebrow="Portfolio & Case Studies"
      title="Our Featured Work"
      subtitle="Explore how Via Codos builds flagship vertical ERPs and AI automation platforms delivering measurable operational impact."
    />
  );
}

import React from "react";
import { redirect } from "next/navigation";
import { getClientSession } from "@/lib/auth";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { ClientPortalDashboard } from "@/components/ClientPortalDashboard";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Client Portal",
  "Private Via Codos client hiring pipeline, billing, and verification portal."
);

export const dynamic = "force-dynamic";

export default async function ClientPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; request?: string }>;
}) {
  const session = await getClientSession();
  if (!session) {
    const params = await searchParams;
    const qs = new URLSearchParams();
    if (params?.tab) qs.set("tab", params.tab);
    if (params?.request) qs.set("request", params.request);
    const nextTarget = qs.toString() ? `/portal?${qs.toString()}` : "/portal";
    redirect(`/portal/login?next=${encodeURIComponent(nextTarget)}`);
  }

  return (
    <PublicShell>
      <PageBanner
        crumbs={[{ label: "Client Portal" }]}
        eyebrow="Staff Augmentation Governance"
        title="Client Hiring Pipeline & Verification Portal"
        subtitle="Track requested talent profiles through Admin Approval, Agent Interviews & Live Meetings, 3-Way Management Meetings, Electronic Contract Sign-Off, and Placement."
      />
      <section className="py-12 bg-[#F8FAFC]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <ClientPortalDashboard />
        </div>
      </section>
    </PublicShell>
  );
}


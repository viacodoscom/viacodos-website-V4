import React from "react";
import { redirect } from "next/navigation";
import { getAdminSession, getClientSession, getEngineerSession } from "@/lib/auth";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { ManagementPortalClient } from "@/components/ManagementPortalClient";

export const dynamic = "force-dynamic";

export default async function ManagementPortalPage() {
  const [admin, client, engineer] = await Promise.all([
    getAdminSession(),
    getClientSession(),
    getEngineerSession(),
  ]);

  if (!admin) {
    if (client) redirect("/portal");
    if (engineer) redirect("/engineer");
    redirect("/admin/login");
  }

  return (
    <PublicShell>
      <PageBanner
        crumbs={[{ label: "Management Portal" }]}
        eyebrow="Via Codos Management · Internal Command Center"
        title="Via Codos Management Portal & Online Meeting Rooms"
        subtitle="Dedicated portal for Via Codos Managers to communicate with Clients and Employers (Engineers) via text messages and live online meeting rooms."
      />
      <section className="py-10 bg-[#F8FAFC]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ManagementPortalClient />
        </div>
      </section>
    </PublicShell>
  );
}


import React from "react";
import { getClientSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { ProjectQuotePipelineForm } from "@/components/ProjectQuotePipelineModal";
import { buildPageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Let Us Know Your Project & Get a Quote",
  description:
    "Submit your project deadline, country market, cost-saving expectations, and required expertise level to receive tailored vetted CVs and a custom project plan.",
  path: "/project-quote",
});

export default async function ProjectQuotePage() {
  const session = await getClientSession();
  const client = session
    ? await prisma.clientUser.findUnique({ where: { id: session.clientId } })
    : null;
  const isClientLoggedIn = Boolean(session && client);

  return (
    <PublicShell>
      <PageBanner
        crumbs={[{ label: "Talent Bench", href: "/talent" }, { label: "Project Quote Pipeline" }]}
        eyebrow="Project-Based Delivery · Quote Request"
        title="Let Us Know Your Project & Get a Quote"
        subtitle="Walk through Client Info → Project Details (Deadline, Country & Market Savings) → Expertise Level to receive matched specialist CVs alongside a clear Project Plan & Deadline breakdown."
      />
      <section className="py-12 bg-white">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <ProjectQuotePipelineForm
              isClientLoggedIn={isClientLoggedIn}
              clientPrefill={
                client
                  ? {
                      name: client.name,
                      email: client.email,
                      company: client.companyName,
                      phone: client.phone,
                      verificationStatus: client.verificationStatus,
                    }
                  : null
              }
            />
          </div>
        </div>
      </section>
    </PublicShell>
  );
}

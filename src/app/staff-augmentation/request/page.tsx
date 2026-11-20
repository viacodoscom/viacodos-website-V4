import React, { Suspense } from "react";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { StaffAugRequestForm } from "@/components/StaffAugRequestForm";

export const dynamic = "force-dynamic";

export default function StaffAugmentationRequestPage() {
  return (
    <PublicShell>
      <PageBanner
        crumbs={[
          { label: "Talent Bench", href: "/talent" },
          { label: "Engage Talent or Project" },
        ]}
        eyebrow="Two Clear Engagement Tracks"
        title="Staff Augmentation or Project Task-Unit Outsourcing"
        subtitle="Hire dedicated engineers billed month-end and managed via your Client Portal — or outsource a project-only scope and pay per completed Task Unit."
      />
      <section className="py-12 bg-[#F8FAFC]">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <Suspense fallback={<div className="p-8 text-center text-sm">Loading request form...</div>}>
            <StaffAugRequestForm />
          </Suspense>
        </div>
      </section>
    </PublicShell>
  );
}

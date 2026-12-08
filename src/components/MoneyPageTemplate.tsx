import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ShieldCheck, Globe, Clock } from "lucide-react";
import { PublicShell } from "@/components/SiteChrome";
import { PageBanner } from "@/components/PageBanner";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbJsonLd, faqJsonLd, serviceJsonLd } from "@/lib/seo";

export interface MoneyPageData {
  slug: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  openingAnswer: string;
  whyRegionTitle: string;
  whyRegionPoints: Array<{ title: string; desc: string }>;
  rolesTitle: string;
  roles: string[];
  hiringSteps: Array<{ step: string; detail: string }>;
  engagementModels: Array<{ name: string; bestFor: string; detail: string }>;
  securityPoints: string[];
  comparisonTitle: string;
  comparisonHeaders: string[];
  comparisonRows: string[][];
  pricingGuidance: string;
  faqs: Array<{ question: string; answer: string }>;
  relatedLinks: Array<{ href: string; label: string }>;
  serviceType: string;
  schemaDescription: string;
}

export function MoneyPageTemplate({ data }: { data: MoneyPageData }) {
  return (
    <PublicShell>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Services", path: "/services" },
            { name: data.eyebrow, path: `/${data.slug}` },
          ]),
          serviceJsonLd({
            name: data.title,
            description: data.schemaDescription,
            path: `/${data.slug}`,
            category: data.serviceType,
          }),
          faqJsonLd(data.faqs),
        ]}
      />

      <PageBanner
        crumbs={[
          { label: "Services", href: "/services" },
          { label: data.eyebrow },
        ]}
        eyebrow={data.eyebrow}
        title={data.title}
        subtitle={data.subtitle}
      />

      {/* Opening Answer Block (40-60 words) */}
      <section className="py-12 bg-[#F8FAFC] border-b border-slate-200">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#1D4ED8] mb-2">
              Quick Overview
            </p>
            <p className="text-base sm:text-lg text-[#0A0F1A] leading-relaxed font-medium">
              {data.openingAnswer}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/staff-augmentation/request"
                className="inline-flex items-center gap-2 rounded-full bg-[#0A192F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A8A] transition"
              >
                Request Engineers <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-[#0A0F1A] hover:border-[#0A192F] transition"
              >
                Book a Consultation
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Why Sri Lanka / Asia */}
      <section className="py-14 bg-white border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#0A0F1A]">
            {data.whyRegionTitle}
          </h2>
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
            {data.whyRegionPoints.map((pt) => (
              <div key={pt.title} className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6">
                <h3 className="font-heading text-lg font-bold text-[#0A192F]">{pt.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{pt.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Roles & Skills */}
      <section className="py-14 bg-[#F8FAFC] border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#0A0F1A]">
            {data.rolesTitle}
          </h2>
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.roles.map((role) => (
              <div
                key={role}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-[#0A0F1A]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
                <span>{role}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How Hiring Works + Engagement Models */}
      <section className="py-14 bg-white border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-10">
          <div>
            <h2 className="font-heading text-2xl font-extrabold text-[#0A0F1A]">
              How Hiring Works
            </h2>
            <ol className="mt-6 space-y-4">
              {data.hiringSteps.map((s, idx) => (
                <li key={s.step} className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                    Step {idx + 1}: {s.step}
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{s.detail}</p>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <h2 className="font-heading text-2xl font-extrabold text-[#0A0F1A]">
              Engagement Models
            </h2>
            <div className="mt-6 space-y-4">
              {data.engagementModels.map((m) => (
                <div key={m.name} className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                  <div className="font-heading text-base font-bold text-[#0A192F]">{m.name}</div>
                  <div className="text-xs font-semibold text-[#1D4ED8] mt-0.5">{m.bestFor}</div>
                  <p className="mt-1.5 text-sm text-slate-600">{m.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Security, NDA & Timezone */}
      <section className="py-14 bg-[#0A192F] text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
              <ShieldCheck className="h-4 w-4" /> Security, NDA &amp; IP Ownership
            </div>
            <h2 className="font-heading mt-2 text-2xl font-extrabold">
              NDA-First Governance on Every Engagement
            </h2>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-300">
              {data.securityPoints.map((pt) => (
                <li key={pt} className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-300 mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/5 p-6">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
              <Clock className="h-4 w-4" /> Time-Zone Overlap &amp; Pricing Guidance
            </div>
            <p className="mt-3 text-sm text-slate-200 leading-relaxed">
              Sri Lanka operates on GMT+5:30, providing 4 to 8 hours of live overlap with UK, European, Middle Eastern, and Australian business hours, plus structured morning/evening handovers for US East and West Coast teams.
            </p>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              {data.pricingGuidance}
            </p>
          </div>
        </div>
      </section>

      {/* Comparison Table */}
      <section className="py-14 bg-white border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#0A0F1A]">
            {data.comparisonTitle}
          </h2>
          <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#0A192F] text-white">
                <tr>
                  {data.comparisonHeaders.map((h) => (
                    <th key={h} className="px-4 py-3 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {data.comparisonRows.map((row, rIdx) => (
                  <tr key={rIdx} className={rIdx % 2 === 1 ? "bg-[#F8FAFC]" : ""}>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-4 py-3 ${cIdx === 0 ? "font-semibold text-[#0A192F]" : "text-slate-600"}`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Visible FAQs */}
      <section className="py-14 bg-[#F8FAFC] border-b border-slate-200">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#0A0F1A]">
            Frequently Asked Questions
          </h2>
          <div className="mt-6 space-y-4">
            {data.faqs.map((faq) => (
              <div key={faq.question} className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="font-heading text-base font-bold text-[#0A192F]">
                  {faq.question}
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA + Related Internal Links */}
      <section className="py-14 bg-white">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 text-center">
          <Globe className="h-8 w-8 text-[#1D4ED8] mx-auto mb-3" />
          <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#0A0F1A]">
            Ready to Add Vetted Engineers to Your Team?
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600 max-w-2xl mx-auto">
            Review anonymized profiles, interview shortlisted candidates, and onboard under mutual NDA with clear upfront quotes.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/staff-augmentation/request"
              className="inline-flex items-center gap-2 rounded-full bg-[#0A192F] px-6 py-3 text-sm font-semibold text-white hover:bg-[#1E3A8A] transition"
            >
              Browse Talent &amp; Request Engineers <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/services/it-outsourcing"
              className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-[#0A0F1A] hover:border-[#0A192F] transition"
            >
              IT Outsourcing Overview
            </Link>
          </div>

          <div className="mt-10 pt-8 border-t border-slate-200 flex flex-wrap justify-center gap-4 text-xs font-medium text-[#1D4ED8]">
            {data.relatedLinks.map((rl) => (
              <Link key={rl.href} href={rl.href} className="hover:underline">
                {rl.label}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}

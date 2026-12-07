import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PublicShell } from "@/components/SiteChrome";

const MAIN_LINKS = [
  { href: "/", label: "Home", desc: "Overview of Via Codos engineering & SaaS" },
  { href: "/talent", label: "Talent Bench", desc: "Browse anonymized IT, legacy & management profiles" },
  { href: "/services", label: "Services", desc: "Staff augmentation, custom software, AI & cloud" },
  { href: "/industries", label: "Industries", desc: "Sector-specific engineering & ERP solutions" },
  { href: "/saas", label: "SaaS Products", desc: "SkyBeak, AI Colleague & Codos Console" },
  { href: "/insights", label: "Insights", desc: "Research on outsourcing, AI & engineering teams" },
  { href: "/company/about", label: "About Via Codos", desc: "Leadership, governance & delivery standards" },
  { href: "/contact", label: "Contact Us", desc: "Discuss your engineering or staffing needs" },
];

export default function NotFound() {
  return (
    <PublicShell>
      <section className="py-20 bg-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#1D4ED8]">
            Error 404
          </p>
          <h1 className="font-heading mt-3 text-3xl sm:text-4xl font-extrabold text-[#0A0F1A]">
            Page Not Found
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-xl mx-auto">
            The page you requested may have moved or no longer exists. Explore our main sections below to find what you need.
          </p>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
            {MAIN_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 transition hover:border-[#0A192F] hover:bg-white"
              >
                <div className="flex items-center justify-between">
                  <span className="font-heading text-base font-bold text-[#0A192F]">
                    {item.label}
                  </span>
                  <ArrowRight className="h-4 w-4 text-[#1D4ED8] transition-transform group-hover:translate-x-0.5" />
                </div>
                <p className="mt-1 text-xs text-slate-600">{item.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}

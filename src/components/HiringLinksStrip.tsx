import React from "react";
import Link from "next/link";

export const MONEY_PAGE_LINKS = [
  { href: "/staff-augmentation-sri-lanka", label: "IT Staff Augmentation Sri Lanka" },
  { href: "/hire-developers-sri-lanka", label: "Hire Developers in Sri Lanka" },
  { href: "/hire-engineers-from-asia", label: "Hire Engineers from Asia" },
  { href: "/outsourcing-sri-lanka", label: "IT Outsourcing Sri Lanka" },
  { href: "/cobol-mainframe-developers", label: "COBOL, Mainframe & AS/400 Developers" },
  { href: "/outsourcing-asia", label: "IT Outsourcing Asia Comparison" },
];

export function HiringLinksStrip({ dark = false }: { dark?: boolean }) {
  return (
    <div
      className={`mt-8 pt-6 border-t ${
        dark ? "border-white/15" : "border-slate-200"
      }`}
    >
      <p
        className={`text-xs font-bold uppercase tracking-wider mb-3 ${
          dark ? "text-slate-400" : "text-slate-500"
        }`}
      >
        Dedicated Hiring &amp; Outsourcing Guides
      </p>
      <div className="flex flex-wrap gap-2">
        {MONEY_PAGE_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              dark
                ? "border-white/20 text-slate-200 hover:border-sky-300 hover:text-white"
                : "border-slate-200 bg-[#F8FAFC] text-[#0A192F] hover:border-[#0A192F] hover:bg-white"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

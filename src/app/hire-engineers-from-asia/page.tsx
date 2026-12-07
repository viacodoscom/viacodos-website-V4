import React from "react";
import { MoneyPageTemplate, type MoneyPageData } from "@/components/MoneyPageTemplate";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Hire Engineers from Asia | Vetted Remote Tech Talent",
  description:
    "Hire vetted software, AI, cloud, and legacy engineers from Asia. Compare South and Southeast Asian talent hubs and request candidates under NDA.",
  path: "/hire-engineers-from-asia",
});

const DATA: MoneyPageData = {
  slug: "hire-engineers-from-asia",
  eyebrow: "Hire Engineers From Asia",
  title: "Hire Vetted Software Engineers from Asia",
  subtitle: "Access dedicated South Asian engineering talent built for Western product standards, direct communication, and long-term retention.",
  openingAnswer:
    "Hiring engineers from Asia enables US, UK, European, and Australian companies to close local talent gaps across AI, cloud, full-stack, and legacy systems without sacrificing engineering rigor. Via Codos connects international teams with pre-vetted Sri Lankan and regional specialists under NDA-first contracts and transparent monthly billing.",
  whyRegionTitle: "Why International Companies Hire Engineers from Asia",
  whyRegionPoints: [
    {
      title: "Deep STEM & Enterprise Talent Density",
      desc: "Asia's leading technology hubs produce specialized graduates across software architecture, data engineering, cybersecurity, and applied AI.",
    },
    {
      title: "Boutique Senior Access via Sri Lanka",
      desc: "Unlike massive high-churn call-center markets, Sri Lanka offers direct access to senior product engineers with strong retention and English fluency.",
    },
    {
      title: "24/7 Follow-the-Sun Velocity",
      desc: "Asian engineering teams overlap cleanly with UK/EU mornings and Australian afternoons while moving US backlogs forward overnight.",
    },
    {
      title: "Compliant Cross-Border Contracting",
      desc: "Avoid informal wire risks or foreign entity setup—engage engineers through structured MSA, SOW, and NDA governance.",
    },
  ],
  rolesTitle: "Engineering & Technical Roles Available",
  roles: [
    "Senior Full-Stack & Frontend Engineers",
    "AI, LLM & Retrieval-Augmented Generation (RAG) Engineers",
    "Cloud Infrastructure & Kubernetes Architects",
    "Enterprise Java, .NET & Python Developers",
    "Mainframe COBOL, PL/I & AS/400 Specialists",
    "Automated QA & CI/CD Engineers",
    "Mobile (iOS, Android, Flutter, React Native)",
    "Cybersecurity & Compliance Specialists",
    "Engineering Managers & Technical Leads",
  ],
  hiringSteps: [
    { step: "Scope Technical Requirements", detail: "Share your target stack, domain context, and collaboration overlap window." },
    { step: "Shortlist Vetted Candidates", detail: "Review anonymized engineering dossiers pre-screened for coding and communication." },
    { step: "Live Technical Evaluation", detail: "Interview candidates directly with your internal engineering leadership." },
    { step: "E-Sign & Sprint Integration", detail: "Complete NDA/MSA/SOW sign-off and integrate engineers into your repositories and stand-ups." },
  ],
  engagementModels: [
    {
      name: "Direct Staff Augmentation",
      bestFor: "Best for extending existing engineering teams",
      detail: "Engineers embed directly into your Slack, Jira, and GitHub workflows under your technical lead.",
    },
    {
      name: "Dedicated Offshore Pod",
      bestFor: "Best for parallel product workstreams",
      detail: "A complete pod including lead, developers, and QA working on a dedicated roadmap slice.",
    },
    {
      name: "Managed Custom Delivery",
      bestFor: "Best for scoped builds & migrations",
      detail: "Two-week sprint delivery with working demos and milestone accountability.",
    },
  ],
  securityPoints: [
    "Every engagement begins with a bilateral NDA before technical scoping.",
    "100% client IP ownership on paid custom deliverables as defined in the MSA.",
    "Non-circumvention and confidentiality clauses protecting client and talent data.",
    "14-day replacement guarantee plus flexible 30-day scaling terms.",
  ],
  comparisonTitle: "Comparing Asian Engineering Hubs for Remote Hiring",
  comparisonHeaders: ["Hub", "Primary Strength", "Typical Trade-Off", "Time Zone"],
  comparisonRows: [
    ["Sri Lanka (Via Codos)", "High retention, senior access, English fluency, ERP & AI", "Boutique scale (not built for 1,000+ overnight)", "UTC+5:30"],
    ["India", "Massive scale across every enterprise stack", "Higher attrition & vendor quality variance", "UTC+5:30"],
    ["Vietnam", "Strong math/coding discipline & competitive cost", "English fluency varies by seniority", "UTC+7"],
    ["Philippines", "Strong English & customer-facing communication", "Smaller deep-systems / R&D engineering pool", "UTC+8"],
  ],
  pricingGuidance:
    "Clear monthly retainer or hourly engagement pricing is agreed upfront in your SOW, with no recruitment or hidden administrative fees.",
  faqs: [
    {
      question: "Which Asian country is best for hiring dedicated software engineers?",
      answer: "It depends on your goal: India fits massive headcount scale, Vietnam fits lean product builds, the Philippines excels in communication-heavy roles, and Sri Lanka stands out for high retention, senior engineer access, and complex enterprise or AI systems.",
    },
    {
      question: "How does Via Codos vet engineers before presenting them?",
      answer: "Every candidate passes a four-stage process: technical screening, live coding assessment, system-design interview, and communication/culture-fit review.",
    },
    {
      question: "How do time zones work for US and European companies?",
      answer: "Sri Lanka (UTC+5:30) offers 4 to 8 hours of direct overlap with UK, EU, and Australian teams, and morning/evening sync windows for US teams.",
    },
    {
      question: "How is intellectual property protected when hiring in Asia?",
      answer: "All work is governed by a bilateral NDA, MSA, and SOW that assigns custom work product ownership to the client upon payment.",
    },
    {
      question: "Can we scale the team up or down later?",
      answer: "Yes. Ongoing dedicated engagements can be adjusted with 30 days' written notice.",
    },
  ],
  relatedLinks: [
    { href: "/outsourcing-asia", label: "Outsourcing Asia Comparison" },
    { href: "/staff-augmentation-sri-lanka", label: "Staff Augmentation Sri Lanka" },
    { href: "/hire-developers-sri-lanka", label: "Hire Developers Sri Lanka" },
    { href: "/cobol-mainframe-developers", label: "COBOL & Mainframe Developers" },
  ],
  serviceType: "International Engineering Recruitment",
  schemaDescription:
    "Hire vetted software, AI, cloud, and legacy engineers from Asia with NDA-first governance and direct team integration.",
};

export default function HireEngineersFromAsiaPage() {
  return <MoneyPageTemplate data={DATA} />;
}

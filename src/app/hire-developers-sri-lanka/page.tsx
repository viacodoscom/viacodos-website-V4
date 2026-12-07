import React from "react";
import { MoneyPageTemplate, type MoneyPageData } from "@/components/MoneyPageTemplate";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Hire Developers in Sri Lanka | Vetted Remote Talent",
  description:
    "Hire pre-vetted software developers in Sri Lanka for full-stack, AI, cloud, and mobile projects. Interview shortlisted engineers and start under NDA.",
  path: "/hire-developers-sri-lanka",
});

const DATA: MoneyPageData = {
  slug: "hire-developers-sri-lanka",
  eyebrow: "Hire Developers Sri Lanka",
  title: "Hire Software Developers in Sri Lanka",
  subtitle: "Connect with four-stage vetted React, Node.js, Python, Java, AI, and mobile developers ready to join your engineering sprints.",
  openingAnswer:
    "Hiring developers in Sri Lanka gives technology teams access to university-trained, English-fluent software engineers across modern web, mobile, cloud, and AI stacks. Via Codos screens every developer through technical testing, live coding, architecture review, and communication evaluation before introducing anonymized profiles to your hiring managers.",
  whyRegionTitle: "Why Global Teams Hire Developers in Sri Lanka",
  whyRegionPoints: [
    {
      title: "Four-Stage Technical Screening",
      desc: "Every developer completes technical screening, a live coding exercise, system-design review, and business-English communication assessment.",
    },
    {
      title: "Modern Full-Stack & Cloud Depth",
      desc: "Access engineers experienced in TypeScript, React, Next.js, Node.js, Python, Java, .NET, Kubernetes, AWS, and Azure production systems.",
    },
    {
      title: "Aligned Time-Zone Collaboration",
      desc: "Sri Lanka (GMT+5:30) provides strong daily overlap with UK, European, Middle Eastern, and APAC teams, plus morning/evening syncs for North America.",
    },
    {
      title: "Zero Entity or Payroll Overhead",
      desc: "Skip setting up a local subsidiary or managing cross-border payroll—Via Codos handles local compliance and contracts.",
    },
  ],
  rolesTitle: "Developer Profiles You Can Hire",
  roles: [
    "React & Next.js Frontend Developers",
    "Node.js, Python & Go Backend Developers",
    "Java & .NET Enterprise Engineers",
    "Flutter & React Native Mobile Developers",
    "AI, RAG & LLM Integration Engineers",
    "DevOps, AWS & Kubernetes Engineers",
    "Automated & Manual QA Engineers",
    "SQL, Data Pipeline & ETL Developers",
    "COBOL, AS/400 & Legacy Specialists",
  ],
  hiringSteps: [
    { step: "Define Skill & Seniority", detail: "Tell us your required frameworks, domain background, and Foundation, Core, or Principal level." },
    { step: "Evaluate Anonymized Profiles", detail: "Browse pre-vetted candidate dossiers in our talent bench without recruitment agency noise." },
    { step: "Run Your Own Interviews", detail: "Conduct technical or pairing interviews directly with shortlisted developers." },
    { step: "Contract & Start Building", detail: "Sign electronic NDA/MSA/SOW agreements and grant repository access inside your workflow." },
  ],
  engagementModels: [
    {
      name: "Full-Time Dedicated Developer",
      bestFor: "Best for long-term product velocity",
      detail: "A dedicated developer working 100% on your backlog as an integrated member of your team.",
    },
    {
      name: "Cross-Functional Delivery Pod",
      bestFor: "Best for shipping new features fast",
      detail: "Combine frontend, backend, and QA developers led by a senior technical lead.",
    },
    {
      name: "Contract / Trial Sprint",
      bestFor: "Best for validating fit before scaling",
      detail: "Start with a single senior developer and expand your bench as roadmap priorities grow.",
    },
  ],
  securityPoints: [
    "Strict anonymization of candidate identities prior to NDA execution and formal approval.",
    "Role-based access control and isolated client development environments.",
    "Complete IP ownership transferred to your company upon fee payment under SOW.",
    "14-day replacement commitment if an assigned developer does not meet expectations.",
  ],
  comparisonTitle: "Experience Tiers Available on Our Bench",
  comparisonHeaders: ["Tier", "Typical Experience", "Best Suited For"],
  comparisonRows: [
    ["Foundation", "0–2 years", "Well-scoped tickets, UI components, QA support under senior mentorship"],
    ["Core", "3–6 years", "End-to-end feature ownership, APIs, cloud integrations, independent delivery"],
    ["Principal", "7–10+ years", "System architecture, technical leadership, legacy modernization, team mentoring"],
  ],
  pricingGuidance:
    "Monthly dedicated rates depend on seniority tier and technical stack and are quoted transparently upfront before interviews begin.",
  faqs: [
    {
      question: "How quickly can I hire a developer in Sri Lanka through Via Codos?",
      answer: "Shortlisted profiles are typically shared within days, with full onboarding completed in one to three weeks.",
    },
    {
      question: "Can I interview the developers before committing?",
      answer: "Yes. You interview every shortlisted candidate directly to verify technical depth and communication style before signing an SOW.",
    },
    {
      question: "What tech stacks are strongest in Sri Lanka?",
      answer: "Sri Lankan engineers are particularly strong in full-stack JavaScript/TypeScript (React, Next.js, Node.js), Java, .NET, Python, QA automation, and enterprise ERP/cloud platforms.",
    },
    {
      question: "Do I need a Sri Lankan company entity to hire?",
      answer: "No. Via Codos manages local employment compliance, contracts, and administration while the developer works exclusively on your projects.",
    },
    {
      question: "Are developers fluent in English?",
      answer: "Yes. Business and technical English fluency is evaluated during our four-stage screening before any profile is published.",
    },
  ],
  relatedLinks: [
    { href: "/staff-augmentation-sri-lanka", label: "IT Staff Augmentation Sri Lanka" },
    { href: "/outsourcing-sri-lanka", label: "IT Outsourcing Sri Lanka" },
    { href: "/hire-engineers-from-asia", label: "Hire Engineers from Asia" },
    { href: "/talent", label: "Browse Talent Bench" },
  ],
  serviceType: "Software Developer Hiring",
  schemaDescription:
    "Hire pre-vetted software developers in Sri Lanka across React, Next.js, Node.js, Python, Java, AI, and cloud engineering under NDA.",
};

export default function HireDevelopersSriLankaPage() {
  return <MoneyPageTemplate data={DATA} />;
}

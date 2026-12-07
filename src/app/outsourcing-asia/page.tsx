import React from "react";
import { MoneyPageTemplate, type MoneyPageData } from "@/components/MoneyPageTemplate";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "IT Outsourcing Asia | Honest Country Comparison Guide",
  description:
    "Compare IT outsourcing in Asia across Sri Lanka, India, Vietnam, and the Philippines. Review retention, English, time zones, and request vetted engineers.",
  path: "/outsourcing-asia",
});

const DATA: MoneyPageData = {
  slug: "outsourcing-asia",
  eyebrow: "Outsourcing Asia",
  title: "IT & Software Outsourcing in Asia",
  subtitle: "An honest country-by-country comparison of Sri Lanka, India, Vietnam, and the Philippines—plus how to build stable offshore teams.",
  openingAnswer:
    "IT outsourcing in Asia offers diverse engineering hubs rather than one single market. India excels at massive enterprise scale, Vietnam offers strong coding cost-efficiency, the Philippines leads in English voice/front-office support, and Sri Lanka stands out for boutique senior access, low attrition, and long-term dedicated software engineering under NDA.",
  whyRegionTitle: "How to Choose the Right Asian Outsourcing Hub",
  whyRegionPoints: [
    {
      title: "Match the Country to Your Team Size",
      desc: "If you need 500 engineers overnight, large hubs like India fit best. If you want a stable 2–20 person product team with direct senior access, Sri Lanka excels.",
    },
    {
      title: "Prioritize Retention Over Lowest Hourly Rate",
      desc: "High engineer turnover wipes out initial rate savings through constant re-onboarding. Low-attrition markets protect your product velocity.",
    },
    {
      title: "Verify Direct Technical Communication",
      desc: "Look for partners where your engineering leads talk directly with the developers writing code, not through layers of account managers.",
    },
    {
      title: "Insist on Clear IP & Compliance Governance",
      desc: "Ensure your outsourcing contract clearly assigns IP ownership and enforces NDA and data-handling protections across borders.",
    },
  ],
  rolesTitle: "What You Can Outsource with Via Codos",
  roles: [
    "Dedicated Full-Stack & Backend Pods",
    "AI, RAG & Conversational Voice Systems",
    "Enterprise ERP & Custom Platform Builds",
    "Legacy Mainframe, COBOL & AS/400 Support",
    "Cloud Architecture, DevOps & Kubernetes",
    "QA Test Automation & Release Engineering",
    "Data Pipelines & BI Analytics",
    "Mobile App Engineering (iOS & Android)",
    "White-Label Engineering for Tech Agencies",
  ],
  hiringSteps: [
    { step: "Evaluate Fit & Model", detail: "Decide between dedicated staff augmentation or managed two-week sprint delivery." },
    { step: "Review Vetted Profiles", detail: "Inspect anonymized, four-stage screened candidate dossiers matched to your stack." },
    { step: "Direct Technical Interviews", detail: "Interview shortlisted engineers directly before signing an SOW." },
    { step: "Onboard Under NDA/MSA", detail: "Start with transparent monthly billing, IP assignment, and 30-day scaling flexibility." },
  ],
  engagementModels: [
    {
      name: "Dedicated Staff Augmentation",
      bestFor: "Best for integrating engineers into your team",
      detail: "Engineers work exclusively in your tools and stand-ups while Via Codos handles local compliance.",
    },
    {
      name: "Managed Agile Product Delivery",
      bestFor: "Best for end-to-end builds & ERPs",
      detail: "Two-week sprints with working demos, QA gates, and clear milestone ownership.",
    },
    {
      name: "Hybrid Legacy + Cloud Teams",
      bestFor: "Best for enterprise modernization",
      detail: "Combine mainframe/AS/400 specialists with modern React, Node, and cloud engineers.",
    },
  ],
  securityPoints: [
    "Bilateral NDA executed prior to any technical scoping or code access.",
    "Clear IP assignment to the client upon payment under MSA and SOW.",
    "GDPR-aligned DPA commitments and strict credential hygiene.",
    "14-day replacement commitment if an assigned engineer is not the right fit.",
  ],
  comparisonTitle: "Honest Asia Outsourcing Comparison: India vs. Vietnam vs. Philippines vs. Sri Lanka",
  comparisonHeaders: ["Country", "Scale", "Best For", "Key Trade-Off", "Time Zone"],
  comparisonRows: [
    ["India", "Massive", "Large enterprise scaling & broad niche stacks", "Higher attrition & wide vendor quality variance", "UTC+5:30"],
    ["Vietnam", "Large & growing", "Lean product MVPs & cost-value coding", "Smaller senior pool; English varies by tier", "UTC+7"],
    ["Philippines", "Moderate in IT", "Customer-facing apps, BPO & English comms", "Smaller deep-systems / R&D engineering pool", "UTC+8"],
    ["Sri Lanka", "Boutique to mid-sized", "High retention, senior access, ERP, AI & fintech", "Not built for 1,000+ overnight headcount", "UTC+5:30"],
  ],
  pricingGuidance:
    "Via Codos provides transparent upfront quotes for dedicated monthly engineers or scoped sprints with no recruitment fees.",
  faqs: [
    {
      question: "How does Sri Lanka compare to India, Vietnam, and the Philippines for outsourcing?",
      answer: "India offers unmatched headcount scale, Vietnam offers lean coding cost-efficiency, and the Philippines excels in voice/communication roles. Sri Lanka is ideal when you want high retention, fluent technical English, and direct access to senior product engineers.",
    },
    {
      question: "When is Sri Lanka NOT the right fit?",
      answer: "If an enterprise needs to hire 500+ engineers in a single month, a massive market like India is a better fit. Sri Lanka excels for focused 1–30 person dedicated teams and specialized builds.",
    },
    {
      question: "How do time zones across Asia work for Western teams?",
      answer: "South Asia (UTC+5:30) provides strong afternoon overlap with UK and European mornings, full overlap with Middle East/APAC, and morning/evening syncs with US teams.",
    },
    {
      question: "What protects our code when outsourcing to Asia?",
      answer: "Via Codos executes mutual NDAs, individual engineer confidentiality agreements, and MSA clauses assigning bespoke work product IP to the client upon payment.",
    },
    {
      question: "Can we start with one engineer before scaling?",
      answer: "Yes. Many clients start with one senior developer or a small pod and scale up or down with 30 days' notice.",
    },
  ],
  relatedLinks: [
    { href: "/hire-engineers-from-asia", label: "Hire Engineers from Asia" },
    { href: "/outsourcing-sri-lanka", label: "IT Outsourcing Sri Lanka" },
    { href: "/staff-augmentation-sri-lanka", label: "Staff Augmentation Sri Lanka" },
    { href: "/hire-developers-sri-lanka", label: "Hire Developers Sri Lanka" },
  ],
  serviceType: "Offshore IT Outsourcing",
  schemaDescription:
    "Honest country comparison for IT outsourcing in Asia covering Sri Lanka, India, Vietnam, and the Philippines, plus dedicated team models.",
};

export default function OutsourcingAsiaPage() {
  return <MoneyPageTemplate data={DATA} />;
}

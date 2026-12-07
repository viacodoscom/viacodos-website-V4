import React from "react";
import { MoneyPageTemplate, type MoneyPageData } from "@/components/MoneyPageTemplate";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "IT Outsourcing Sri Lanka | Dedicated Software Teams",
  description:
    "Reliable IT outsourcing in Sri Lanka for custom software, AI, cloud, and dedicated teams. Transparent sprints, NDA governance—request a proposal.",
  path: "/outsourcing-sri-lanka",
});

const DATA: MoneyPageData = {
  slug: "outsourcing-sri-lanka",
  eyebrow: "Outsourcing Sri Lanka",
  title: "IT & Software Outsourcing in Sri Lanka",
  subtitle: "Extend your engineering capacity or outsource full product delivery to vetted Sri Lankan software teams.",
  openingAnswer:
    "IT outsourcing in Sri Lanka gives international companies reliable software engineering capacity without the high churn or layered bureaucracy of oversized offshore vendors. Via Codos delivers both dedicated engineering teams and managed two-week sprint builds from Sri Lanka—backed by mutual NDAs, transparent pricing, and direct senior engineer access.",
  whyRegionTitle: "Why Outsource Software Development to Sri Lanka",
  whyRegionPoints: [
    {
      title: "Access to Specialized Talent",
      desc: "Bridge local shortages in AI/ML, cloud architecture, cybersecurity, and full-stack development with vetted university-trained engineers.",
    },
    {
      title: "High Retention & Stability",
      desc: "Sri Lankan software teams maintain strong retention rates, keeping domain knowledge intact across multi-year product roadmaps.",
    },
    {
      title: "Transparent Agile Delivery",
      desc: "Managed projects run in structured two-week sprints with working demos at the end of every sprint—no six-month black-box surprises.",
    },
    {
      title: "Significant Cost Optimization",
      desc: "Reduce engineering overhead compared to onshore US, UK, EU, or Australian hiring while maintaining enterprise code quality.",
    },
  ],
  rolesTitle: "IT Outsourcing Capabilities",
  roles: [
    "Custom Enterprise Web & SaaS Development",
    "Dedicated Offshore Engineering Pods",
    "AI Engineering, RAG & Voice Automation",
    "Cloud Migration, AWS, Azure & Kubernetes",
    "Custom ERP & Industry Platform Builds",
    "Mobile App Engineering (iOS & Android)",
    "QA Automation & CI/CD Quality Gates",
    "Data Engineering & BI Warehousing",
    "Legacy System Modernization",
  ],
  hiringSteps: [
    { step: "Discovery & NDA", detail: "Sign a mutual NDA and align on technical scope, goals, and timeline." },
    { step: "Choose Delivery Model", detail: "Select dedicated staff augmentation, a managed pod, or scoped sprint delivery." },
    { step: "Team Alignment", detail: "Approve vetted engineers or pod structure and finalize the MSA and Statement of Work." },
    { step: "Two-Week Sprint Execution", detail: "Receive working software demos, transparent progress tracking, and regular reviews." },
  ],
  engagementModels: [
    {
      name: "Dedicated Offshore Team",
      bestFor: "Best for ongoing product engineering",
      detail: "Full-time engineers integrated directly into your internal repositories and stand-ups.",
    },
    {
      name: "Managed Agile Delivery",
      bestFor: "Best for custom software & ERP builds",
      detail: "Via Codos manages architecture, sprint execution, QA, and deployment with bi-weekly demos.",
    },
    {
      name: "White-Label Agency Bench",
      bestFor: "Best for IT agencies & consultancies",
      detail: "Scale delivery capacity silently behind your client-facing account team.",
    },
  ],
  securityPoints: [
    "Bilateral NDA signed prior to technical discovery or repository access.",
    "GDPR-aligned Data Processing Agreement (DPA) commitments and RBAC access controls.",
    "Full source code and deliverable IP ownership transferred upon payment.",
    "14-day replacement guarantee for dedicated resource placements.",
  ],
  comparisonTitle: "Managed Outsourcing vs. Staff Augmentation",
  comparisonHeaders: ["Criteria", "Managed Sprint Outsourcing", "Dedicated Staff Augmentation"],
  comparisonRows: [
    ["Who Manages Daily Tasks", "Via Codos Delivery Lead", "Your CTO / Engineering Manager"],
    ["Best Used For", "Scoped apps, ERPs, AI builds, MVPs", "Extending internal team velocity"],
    ["Visibility Cadence", "Two-week working sprint demos", "Daily stand-ups & live repo commits"],
    ["IP & NDA Governance", "Full MSA / SOW IP transfer", "Full MSA / SOW IP transfer"],
  ],
  pricingGuidance:
    "Every engagement is quoted transparently upfront—either fixed monthly per dedicated resource or scoped by sprint milestones.",
  faqs: [
    {
      question: "Why choose Sri Lanka for IT outsourcing over larger hubs?",
      answer: "Sri Lanka combines strong computer science education and fluent technical English with lower attrition and direct access to senior engineers instead of layered account managers.",
    },
    {
      question: "What is the difference between IT outsourcing and staff augmentation?",
      answer: "In managed IT outsourcing, Via Codos takes responsibility for sprint execution and delivery. In staff augmentation, our engineers join your internal team and report directly to your leads.",
    },
    {
      question: "How fast can a Sri Lankan outsourcing engagement start?",
      answer: "Dedicated placements typically onboard in one to three weeks; scoped software projects begin immediately after MSA/SOW sign-off.",
    },
    {
      question: "How do you prevent software projects from running over budget?",
      answer: "We scope work into two-week sprints with working demos at each checkpoint rather than hiding behind a single distant delivery date.",
    },
    {
      question: "Do you sign NDAs and IP protection agreements?",
      answer: "Yes. Every engagement starts under mutual NDA, followed by an MSA and SOW guaranteeing client IP ownership upon payment.",
    },
  ],
  relatedLinks: [
    { href: "/staff-augmentation-sri-lanka", label: "IT Staff Augmentation Sri Lanka" },
    { href: "/hire-developers-sri-lanka", label: "Hire Developers Sri Lanka" },
    { href: "/outsourcing-asia", label: "Outsourcing Asia Comparison" },
    { href: "/services/it-outsourcing", label: "IT Outsourcing Service Page" },
  ],
  serviceType: "IT Outsourcing",
  schemaDescription:
    "IT and software outsourcing in Sri Lanka offering dedicated engineering teams and managed two-week sprint delivery under NDA.",
};

export default function OutsourcingSriLankaPage() {
  return <MoneyPageTemplate data={DATA} />;
}

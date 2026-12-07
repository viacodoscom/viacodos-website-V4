import React from "react";
import { MoneyPageTemplate, type MoneyPageData } from "@/components/MoneyPageTemplate";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Hire COBOL, Mainframe & AS/400 Developers | Via Codos",
  description:
    "Hire vetted COBOL, PL/I, IBM mainframe, AS/400 (IBM i), and Pick/UniVerse developers for maintenance and modernization—request profiles under NDA.",
  path: "/cobol-mainframe-developers",
});

const DATA: MoneyPageData = {
  slug: "cobol-mainframe-developers",
  eyebrow: "Legacy & Mainframe Engineering",
  title: "COBOL, Mainframe, AS/400 & Pick/UniVerse Developers",
  subtitle: "Maintain mission-critical legacy systems and build modern API bridges with rare, pre-vetted mainframe and MultiValue engineers.",
  openingAnswer:
    "Hiring COBOL, PL/I, IBM mainframe, AS/400 (IBM i), and Pick/UniVerse developers is difficult because experienced legacy engineers are scarce in domestic markets. Via Codos sources and technically vets offshore legacy specialists who maintain production batch/online workloads, document business logic, and expose legacy systems to modern cloud APIs.",
  whyRegionTitle: "Why Enterprises Partner with Via Codos for Legacy & Mainframe Talent",
  whyRegionPoints: [
    {
      title: "Rare Multi-Platform Legacy Coverage",
      desc: "Coverage across IBM z/OS mainframes, IBM i (AS/400), PL/I, RPG, and Pick/UniVerse MultiValue environments under one roof.",
    },
    {
      title: "Codebase Documentation & Risk Reduction",
      desc: "Engineers document undocumented business rules, JCL jobs, and database schemas so critical institutional knowledge is no longer trapped.",
    },
    {
      title: "Safe API Wrapping & Cloud Bridging",
      desc: "Expose legacy COBOL or MultiValue logic via REST APIs and microservices without risky big-bang rewrites.",
    },
    {
      title: "Strict NDA & Regulated-Sector Hygiene",
      desc: "Designed for banking, insurance, logistics, and manufacturing workloads with bilateral NDA and role-based access control.",
    },
  ],
  rolesTitle: "Legacy & Mainframe Skills Available",
  roles: [
    "Enterprise COBOL & COBOL/400 Developers",
    "PL/I & IBM z/OS Mainframe Engineers",
    "JCL, CICS, VSAM, DB2 & IMS Specialists",
    "AS/400 (IBM i) RPG III/IV & CL/400 Developers",
    "Pick / UniVerse / UniData MultiValue Engineers",
    "DB2/400, SQL/400 & Legacy Data Migration",
    "Mainframe-to-Cloud API Integration Engineers",
    "Legacy ERP Maintenance (JD Edwards, BPCS)",
    "Batch Performance Tuning & Abend Diagnostics",
  ],
  hiringSteps: [
    { step: "Specify Environment & Subsystems", detail: "Share your platform (z/OS, IBM i, Pick/UniVerse), database, and maintenance or modernization goals." },
    { step: "Review Vetted Legacy Profiles", detail: "Evaluate anonymized specialists screened specifically on legacy syntax, debugging, and domain logic." },
    { step: "Code-Walkthrough Interview", detail: "Walk through redacted batch/online logic or troubleshooting scenarios directly with shortlisted engineers." },
    { step: "Secure NDA Onboarding", detail: "Execute mutual NDA, MSA, and SOW governance and onboard into your VPN/restricted environment." },
  ],
  engagementModels: [
    {
      name: "Dedicated Legacy Maintenance Engineer",
      bestFor: "Best for ongoing z/OS, AS/400, or Pick support",
      detail: "Full-time specialist handling tickets, batch monitoring, regulatory updates, and code documentation.",
    },
    {
      name: "Modernization & API Bridge Pod",
      bestFor: "Best for connecting legacy cores to modern apps",
      detail: "Pair a legacy mainframe/IBM i engineer with a modern backend/API architect.",
    },
    {
      name: "Fractional / Audit Specialist",
      bestFor: "Best for system audits & handover documentation",
      detail: "Scoped engagement to document critical programs before retirement or migration.",
    },
  ],
  securityPoints: [
    "Mutual NDA signed before any legacy codebase, schema, or VPN details are shared.",
    "Need-to-know RBAC and compliance readiness aligned with GDPR and financial audit standards.",
    "All custom documentation, APIs, and code modifications belong to the client upon payment.",
    "14-day replacement commitment if an assigned specialist does not meet technical expectations.",
  ],
  comparisonTitle: "Legacy Platform Coverage Matrix",
  comparisonHeaders: ["Platform", "Core Languages & Tools", "Typical Modernization Path"],
  comparisonRows: [
    ["IBM Mainframe (z/OS)", "Enterprise COBOL, PL/I, JCL, CICS, DB2, VSAM", "CICS/REST API wrapping, gradual cloud offloading"],
    ["AS/400 (IBM i / iSeries)", "ILE COBOL, RPG IV, Free-Format RPG, CL/400, DB2/400", "Modern web UIs, REST integration, SQL modernization"],
    ["Pick / UniVerse / MultiValue", "UniBasic, Pick BASIC, UniQuery, UniData", "Data extraction, API layer, phased SQL/cloud migration"],
  ],
  pricingGuidance:
    "Legacy specialists are quoted transparently upfront based on platform rarity, seniority, and dedicated vs. fractional scope.",
  faqs: [
    {
      question: "Do you cover both IBM Mainframe (z/OS) and AS/400 (IBM i)?",
      answer: "Yes. We distinguish between z/OS mainframe (COBOL, PL/I, JCL, CICS, DB2) and IBM i / AS/400 (ILE COBOL, RPG, CL/400, DB2/400) and vet candidates specifically for your environment.",
    },
    {
      question: "Can you also source Pick / UniVerse MultiValue developers?",
      answer: "Yes. Our talent bench explicitly includes MultiValue (Pick, UniVerse, UniData) specialists alongside mainframe and AS/400 engineers.",
    },
    {
      question: "How do you vet COBOL and legacy engineers?",
      answer: "Candidates undergo technical screening, live troubleshooting/code walkthroughs (covering abends, file locking, and DB2 queries), and English communication evaluation.",
    },
    {
      question: "Can legacy engineers work alongside our modern cloud team?",
      answer: "Yes. We frequently pair legacy specialists with modern API and cloud engineers to wrap existing programs cleanly without disrupting production.",
    },
    {
      question: "How is sensitive banking or enterprise data protected?",
      answer: "All engagements run under bilateral NDA, individual engineer confidentiality agreements, and your VPN/access-control policies.",
    },
  ],
  relatedLinks: [
    { href: "/staff-augmentation-sri-lanka", label: "IT Staff Augmentation Sri Lanka" },
    { href: "/hire-engineers-from-asia", label: "Hire Engineers from Asia" },
    { href: "/talent", label: "Browse Talent Bench" },
    { href: "/services/custom-software", label: "Custom Software & Modernization" },
  ],
  serviceType: "Legacy & Mainframe Engineering",
  schemaDescription:
    "Hire pre-vetted COBOL, PL/I, IBM mainframe, AS/400 (IBM i), and Pick/UniVerse developers for maintenance and modernization under NDA.",
};

export default function CobolMainframeDevelopersPage() {
  return <MoneyPageTemplate data={DATA} />;
}

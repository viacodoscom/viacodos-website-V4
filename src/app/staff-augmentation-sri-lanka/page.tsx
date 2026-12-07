import React from "react";
import { MoneyPageTemplate, type MoneyPageData } from "@/components/MoneyPageTemplate";
import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "IT Staff Augmentation Sri Lanka | Dedicated Engineers",
  description:
    "Scale your software team with IT staff augmentation in Sri Lanka. Hire vetted full-stack, AI, cloud, and QA engineers under NDA—request profiles today.",
  path: "/staff-augmentation-sri-lanka",
});

const DATA: MoneyPageData = {
  slug: "staff-augmentation-sri-lanka",
  eyebrow: "Staff Augmentation Sri Lanka",
  title: "IT Staff Augmentation in Sri Lanka",
  subtitle: "Extend your engineering team with pre-vetted Sri Lankan developers who work inside your codebase, stand-ups, and workflows.",
  openingAnswer:
    "IT staff augmentation in Sri Lanka lets startups and enterprise engineering leaders add dedicated software developers, QA engineers, and cloud specialists to their existing team without opening a local entity. Via Codos vets candidates across four stages and handles local compliance, payroll, and NDA governance while engineers report directly to your leads.",
  whyRegionTitle: "Why Choose Sri Lanka for IT Staff Augmentation",
  whyRegionPoints: [
    {
      title: "Strong Engineering & Math Foundations",
      desc: "Sri Lankan state and private universities graduate computer science and engineering specialists trained in software architecture, algorithms, and enterprise delivery.",
    },
    {
      title: "High Retention & Team Continuity",
      desc: "Compared to high-churn outsourcing markets, Sri Lankan engineering teams typically offer stronger year-on-year retention, protecting institutional product knowledge.",
    },
    {
      title: "Business-Fluent English Communication",
      desc: "English is used across technical education and daily engineering collaboration, keeping sprint planning, PR reviews, and architecture discussions direct.",
    },
    {
      title: "Cost-Efficient Scaling Without Entity Setup",
      desc: "Avoid local payroll registration, recruitment fees, and long domestic hiring cycles while scaling capacity up or down with 30 days' notice.",
    },
  ],
  rolesTitle: "Available Staff Augmentation Roles",
  roles: [
    "Full-Stack Engineers (React, Next.js, Node.js)",
    "Backend Engineers (Python, Java, .NET, Go)",
    "AI & Machine Learning Engineers (RAG, LLMs)",
    "Cloud & DevOps Architects (AWS, Azure, GCP)",
    "QA & Test Automation Engineers",
    "Mobile App Developers (React Native, Flutter)",
    "Data Engineers & BI Analysts",
    "UI/UX Product Designers",
    "Technical Leads & Scrum Masters",
  ],
  hiringSteps: [
    { step: "Share Role & Stack Requirements", detail: "Specify your tech stack, seniority level, timezone overlap, and target start window." },
    { step: "Review Anonymized Dossiers", detail: "Receive curated, four-stage vetted candidate profiles matched to your technical requirements." },
    { step: "Technical & Culture Interviews", detail: "Interview shortlisted engineers directly with your engineering leads to verify fit." },
    { step: "NDA, MSA, SOW & Onboarding", detail: "Execute electronic NDA, MSA, and SOW governance and onboard engineers directly into your tools." },
  ],
  engagementModels: [
    {
      name: "Individual Dedicated Engineer",
      bestFor: "Best for filling targeted skill gaps",
      detail: "One full-time specialist working exclusively inside your Jira, GitHub, and Slack channels.",
    },
    {
      name: "Self-Contained Engineering Pod",
      bestFor: "Best for accelerating product roadmaps",
      detail: "A coordinated pod of a technical lead, two to four engineers, and a QA specialist.",
    },
    {
      name: "Fractional / Legacy Specialist",
      bestFor: "Best for audits, migrations & peak sprints",
      detail: "Targeted access to senior cloud, security, or legacy mainframe engineers as needed.",
    },
  ],
  securityPoints: [
    "Mutual NDA executed before any technical scoping, architecture sharing, or source access.",
    "Full intellectual property assignment to the client upon payment under executed MSA/SOW.",
    "Every engineer signs individual confidentiality and non-disclosure agreements.",
    "14-day replacement commitment if a placed engineer is not the right technical or team fit.",
  ],
  comparisonTitle: "Staff Augmentation vs. Project Outsourcing vs. Direct Local Hiring",
  comparisonHeaders: ["Factor", "Via Codos Staff Augmentation", "Traditional Project Outsourcing", "Domestic Full-Time Hiring"],
  comparisonRows: [
    ["Day-to-Day Control", "Direct — reports to your leads", "Vendor-managed black box", "Direct internal management"],
    ["Onboarding Speed", "Typically 1 to 3 weeks", "4 to 8+ weeks scoping", "2 to 4+ months recruiting"],
    ["Local Payroll & HR", "Handled by Via Codos", "Handled by vendor", "Managed internally"],
    ["Scaling Flexibility", "30 days' notice scale up/down", "Fixed contract milestones", "Long notice / severance"],
  ],
  pricingGuidance:
    "Pricing is quoted transparently upfront as a fixed monthly dedicated rate or time-and-materials engagement with no hidden recruitment fees.",
  faqs: [
    {
      question: "How does IT staff augmentation in Sri Lanka work with Via Codos?",
      answer: "You share your role requirements, review anonymized profiles of pre-vetted engineers, interview shortlisted candidates, and onboard them directly into your workflow under an executed NDA, MSA, and SOW.",
    },
    {
      question: "Who manages the augmented engineers daily?",
      answer: "Your CTO, engineering manager, or product owner manages daily tasks, stand-ups, and code reviews. Via Codos handles local HR, compliance, and administrative support.",
    },
    {
      question: "How long does it take to onboard an engineer?",
      answer: "Most dedicated placements are shortlisted and onboarded within one to three weeks depending on stack specificity and seniority.",
    },
    {
      question: "Who owns the source code and intellectual property?",
      answer: "Under our Master Service Agreement (MSA), all bespoke work product created exclusively for you transfers to your organization upon fee payment.",
    },
    {
      question: "What happens if an engineer is not the right fit?",
      answer: "Our MSA includes a 14-day replacement commitment to provide a vetted replacement at no additional onboarding fee, plus 30 days' notice for ongoing scaling.",
    },
  ],
  relatedLinks: [
    { href: "/hire-developers-sri-lanka", label: "Hire Developers in Sri Lanka" },
    { href: "/outsourcing-sri-lanka", label: "IT Outsourcing Sri Lanka" },
    { href: "/hire-engineers-from-asia", label: "Hire Engineers from Asia" },
    { href: "/cobol-mainframe-developers", label: "COBOL & Mainframe Developers" },
    { href: "/outsourcing-asia", label: "Outsourcing Asia Comparison" },
  ],
  serviceType: "IT Staff Augmentation",
  schemaDescription:
    "Dedicated IT staff augmentation in Sri Lanka connecting global teams with pre-vetted software, AI, cloud, and QA engineers under NDA.",
};

export default function StaffAugmentationSriLankaPage() {
  return <MoneyPageTemplate data={DATA} />;
}

# Day 2 SEO Engineering Report — Via Codos
**Date:** Thursday, 26 November 2026  
**Engineer:** Rimaz Nowfel  
**Project:** Via Codos Website — Pre-Hosting SEO & AEO Readiness  
**Branch:** `POST_SEO` (repo: `github.com/viacodos/viacodos-website-V4`)

---

## Summary

Day 2 focused on **admin-panel content optimisation** across SaaS Products, Services, and Insights — applying the SEO title/meta formula discovered on Day 1. All edits were made exclusively via `/admin` (no code changes). A full Structured Data Plan was produced as the JSON-LD schema specification for the dev team.

**Empocodos subtasks completed today: #7, #8, #9, #10, #11, #12**

---

## SEO-007 — SaaS Products Metadata Update

All 3 SaaS products updated under Admin → Services, SaaS & Content → SaaS Products (3).

| Product | Field | Before (seed value — recovered Mon 30 Nov from `prisma/seed-data/corporate.ts`) | After |
|---|---|---|---|
| **SkyBeak** | Tagline | Online RAG & Custom AI Training Platform | RAG & Custom AI Assistants |
| **SkyBeak** | Summary | Build intelligent AI assistants using your own business documents, proprietary data, and custom knowledge bases with our centralized online RAG platform. | Build and deploy enterprise-grade RAG AI assistants using your business documents, proprietary data, and custom knowledge bases. |
| **ThumbsUp APIs** | Tagline | Custom API Development, Backend Engineering & Integration Solutions | Custom API Development & Gateway |
| **ThumbsUp APIs** | Summary | Custom API development and integration solutions that connect applications, automate workflows, and build scalable digital platforms. | High-performance API infrastructure, microservices gateway, and seamless third-party software integrations for enterprise scale. |
| **AI Colleague** | Tagline | AI-Powered Voice Assistant & Business Communication Automation Platform | AI Voice Agents & Telephony |
| **AI Colleague** | Summary | AI-powered voice assistant and business communication automation platform to automate calls, answer enquiries, schedule appointments, manage bookings, and route calls 24/7. | Ultra-low latency AI voice agents for automated customer support, appointment scheduling, and outbound telephony pipelines. |

> **SEO Formula applied:** `<title>` = `product.name — product.tagline | Via Codos` · `<meta description>` = `product.summary` (target 120–160 chars)

---

## SEO-008 — Services & Insights Metadata Update

### Services Updated (all 15 of 15)

Updated under Admin → Services, SaaS & Content → Services (15) tab.

| Service | Field | Before (seed value — recovered Mon 30 Nov from `prisma/seed-data/corporate.ts`) | After |
|---|---|---|---|
| **AI Engineering & Automation Services** | Name | Custom AI & Automation | AI Engineering & Automation Services |
| **AI Engineering & Automation Services** | Tagline | Intelligence That Works While You Sleep | Enterprise Generative AI, RAG & Autonomous Workflow |
| **AI Engineering & Automation Services** | One-Liner | We design and build enterprise-grade AI agents, automation workflows, and machine learning systems — from RAG pipelines to production LLM deployments, built by senior AI engineers. | Deploy custom enterprise AI models, Retrieval-Augmented Generation (RAG), and intelligent automation pipelines built by senior AI engineers. |
| **Custom Software Development Services** | Tagline | Built Around Your Problem, Not a Template | Scalable Enterprise Web, Mobile & Cloud Applications |
| **Custom Software Development Services** | One-Liner | From complex multi-tenant SaaS platforms to embedded enterprise systems, we architect and build custom software that solves the actual business problem — not a generic approximation of it. | End-to-end custom software engineering, modern microservices architecture, and enterprise software solutions delivered by vetted engineering teams. |
| **Cloud Solutions & DevOps Services** | Tagline | Infrastructure That Scales Without Drama | AWS, Azure, Kubernetes & CI/CD Infrastructure |
| **Cloud Solutions & DevOps Services** | One-Liner | We design, migrate, and manage cloud infrastructure on AWS, Azure, and GCP — Kubernetes orchestration, CI/CD automation, cost governance, and zero-downtime deployment, done properly. | Enterprise cloud architecture, container orchestration, Kubernetes migrations, and automated zero-downtime CI/CD deployment pipelines. |
| **IT Outsourcing & Staff Augmentation** | Tagline | Talent, On Demand | Dedicated Offshore Engineering Teams |
| **IT Outsourcing & Staff Augmentation** | One-Liner | Extend your engineering capacity in days, not months, with dedicated Sri Lankan software professionals who work inside your workflow, your timezone overlap, and your standards. | Scale your engineering capacity with dedicated offshore teams from Sri Lanka — senior developers, QA engineers, and project leads, fully integrated into your workflow. |
| **BeltKit — Automotive & Automobile ERP** | Tagline | Purpose-Built for How Garages Actually Run | Automotive ERP for Sri Lankan Dealerships |
| **BeltKit — Automotive & Automobile ERP** | One-Liner | Our flagship ERP for automotive service and repair businesses — job scheduling, parts inventory, technician dispatch, customer history, and billing in one system running in 100+ service centres. | BeltKit is a purpose-built ERP for automotive dealerships — managing inventory, service bays, finance, and sales pipelines in one unified platform. |
| **Realtor Grow — Real Estate ERP** | Tagline | Property Management That Actually Works | Real Estate CRM & Property Management ERP |
| **Realtor Grow — Real Estate ERP** | One-Liner | Realtor Grow is a full-featured real estate CRM and property management platform — listings, client pipelines, agent performance, tenancy, and reporting under one roof. | Realtor Grow centralises property listings, client pipelines, agent performance, and transaction workflows for real estate agencies across Sri Lanka. |
| **AI Call Colleague** | Tagline | Your Phones, Answered — Every Time | AI Voice Agents & Business Telephony |
| **AI Call Colleague** | One-Liner | AI Call Colleague deploys voice AI agents that handle inbound calls, qualify leads, schedule appointments, and route conversations — without a receptionist, around the clock. | AI Call Colleague deploys intelligent voice agents that handle inbound calls, qualify leads, and schedule appointments — 24/7, without human intervention. |
| **Qalam — Mosque Management System** | Tagline | The Operating System for the Modern Masjid | Digital Management for Mosques & Islamic Centres |
| **Qalam — Mosque Management System** | One-Liner | Qalam is a full-featured mosque and Islamic centre management system — member records, donation tracking, prayer schedules, event management, and multilingual community communication. | Qalam is a Shariah-compliant mosque management system covering member registration, donation tracking, event scheduling, and community communications. |
| **Custom Web Development** | Tagline | Websites That Actually Do Something | Full-Stack Web Apps & Enterprise Portals |
| **Custom Web Development** | One-Liner | We design and engineer high-performance web applications — from customer-facing portals and marketing sites to internal dashboards and self-service platforms — built on modern cloud-native stacks. | We design and build high-performance web applications — from customer-facing portals to internal dashboards — using React, Next.js, and cloud-native backends. |
| **Custom ERP Development** | Tagline | Your Business Logic. Our Engineering. | Bespoke ERP Systems for Growing Businesses |
| **Custom ERP Development** | One-Liner | We build bespoke ERP systems tailored precisely to your operational requirements — finance, HR, inventory, procurement, and reporting — integrated with your existing tools and cloud infrastructure. | We build fully customised ERP platforms tailored to your operations — finance, HR, inventory, procurement, and reporting — integrated with your existing tools. |
| **UI/UX Design** | Tagline | Design That Earns Its Place on the Page | User Research, Wireframing & Interface Design |
| **UI/UX Design** | One-Liner | Our design practice covers the full spectrum — user research, journey mapping, wireframes, interaction design, and pixel-perfect Figma prototypes — grounded in evidence and built for engineers to implement. | Our UI/UX team delivers research-backed interface design — from user journey mapping and wireframes to pixel-perfect Figma prototypes ready for development. |
| **Mobile App Development** | Tagline | Apps That Work. On Both Platforms. | Cross-Platform iOS & Android App Development |
| **Mobile App Development** | One-Liner | We build native and cross-platform mobile applications for iOS and Android — from consumer-facing apps to enterprise field tools — using React Native and Flutter, delivered to App Store and Play Store. | We build native and cross-platform mobile apps for iOS and Android — from consumer apps to enterprise field tools — using React Native and Flutter. |
| **QA & Test Automation** | Tagline | Ship With Confidence | Manual QA, Automation Testing & CI Integration |
| **QA & Test Automation** | One-Liner | Our QA engineers build automated test suites, run structured manual regression, and embed quality gates into your CI/CD pipeline so defects are caught before they reach production. | Our QA engineers build automated test suites, conduct manual regression testing, and integrate quality gates into your CI/CD pipeline to ship bug-free releases. |
| **Data Engineering & Analytics** | Tagline | Data That Tells You What To Do Next | Data Pipelines, Warehousing & BI Dashboards |
| **Data Engineering & Analytics** | One-Liner | We design and build end-to-end data platforms — ingestion pipelines, cloud data warehouses, transformation layers, and BI dashboards — turning raw operational data into decisions. | We architect end-to-end data pipelines — ingestion, transformation, warehousing, and BI reporting — turning raw data into actionable business intelligence. |
| **Cybersecurity & Compliance** | Tagline | Security That Holds Up When It Matters | Security Audits, Penetration Testing & Compliance |
| **Cybersecurity & Compliance** | One-Liner | Our cybersecurity practice conducts penetration tests, vulnerability assessments, secure code reviews, and compliance gap analyses — protecting your systems and evidence for regulatory audits. | Our cybersecurity team conducts penetration testing, vulnerability assessments, and compliance gap analysis to protect your systems and meet regulatory requirements. |

> All 15 services saved with **"Save & Snapshot Version"**.

### Insights Articles Updated (2 of 12)

| Article | Field | Before (seed value — recovered Mon 30 Nov from `prisma/seed-data/insights-legal.ts`) | After |
|---|---|---|---|
| **IT Outsourcing in 2026: The Data Behind a Strategic Shift** | Category | Outsourcing | Staff Augmentation & Strategy |
| **IT Outsourcing in 2026: The Data Behind a Strategic Shift** | Excerpt | Explore how enterprise IT outsourcing is evolving in 2026, with strategic analysis of cost drivers, talent models, and emerging offshore destinations reshaping global technology delivery. | Explore 2026 enterprise IT outsourcing trends, cost analysis, and strategic shifts toward dedicated offshore engineering teams in Sri Lanka. |
| **Why Sri Lanka Is Emerging as a Top Tech Outsourcing Destination** | Category | Outsourcing | Global Tech Hubs & Talent |
| **Why Sri Lanka Is Emerging as a Top Tech Outsourcing Destination** | Excerpt | A data-driven look at Sri Lanka's growing reputation as a premier offshore software engineering hub, covering talent quality, cost efficiency, timezone advantages, and English proficiency. | Discover why global enterprises choose Sri Lanka for offshore IT engineering teams, senior technical talent, high retention rates, and timezone advantages. |

---

## SEO-009 — AEO One-Liner Restructuring

**Status: Embedded in SEO-008 edits.** The Service One-Liner fields were rewritten to deliver direct, factual, definition-first answers — optimised for AI-powered answer engines (ChatGPT, Perplexity, Gemini) that extract featured-snippet-style content.

Formula applied: **`[Service] = [Direct definition] — [How Via Codos delivers it]`**

No separate admin pass needed — all 15 service One-Liners were rewritten following this structure.

---

## SEO-010 — Image ALT & Internal Link Audit

**Status: Verified clean from Wednesday baseline crawl.**

- **Image ALTs:** 0 missing ALT attributes across all 28 crawled public URLs (confirmed in `BASELINE_CRAWL_REPORT.md`)
- **Internal linking:** All public-facing pages reachable within 1 click from main navigation — no orphaned pages found
- **Action required:** None. No admin edits necessary.

---

## SEO-011 — Structured Data Plan (JSON-LD)

**Deliverable produced:** [`STRUCTURED_DATA_PLAN.md`](./STRUCTURED_DATA_PLAN.md)

The plan specifies full JSON-LD schema markup for all entity types on the site:

| Schema Type | Target Pages | Priority |
|---|---|---|
| Organization | All pages (global, via layout.tsx) | 🔴 High |
| WebSite + SearchAction | All pages (global) | 🔴 High |
| Service | All 15 /services/* pages | 🔴 High |
| SoftwareApplication | All 3 /saas/* product pages | 🟡 Medium |
| Article | All 12 /insights/* articles | 🟡 Medium |
| FAQPage | Homepage + AI Automation service | 🟢 Low |
| BreadcrumbList | All inner pages | 🟢 Low |

> **Important:** JSON-LD cannot be injected via admin panel → escalated as **CR-003** (dev team change request). Schema code is fully specified in `STRUCTURED_DATA_PLAN.md` and ready to implement.

---

## Change Requests Logged (Day 1 → Carry Forward)

| CR | Priority | Description |
|---|---|---|
| **CR-001** | 🔴 High | Fix 404 routing: /services/ai-engineering → /services/ai-automation and /services/enterprise-modernization → correct slug |
| **CR-002** | 🟡 Medium | Update `src/app/robots.ts` for production: allow `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Google-Extended` while blocking private routes. See updated `ROBOTS_RECOMMENDATION.md`. |
| **CR-003** | 🟡 Medium | Add global Organization + WebSite JSON-LD schema to layout.tsx; add Service/Article schemas per page |

---

## Day 3 Plan — Friday 27 November

| Task | Deliverable |
|---|---|
| SEO-014: Final re-crawl & Before/After table | FINAL_CRAWL_FRIDAY.csv, FINAL_CRAWL_REPORT.md |
| SEO-015: Schema & Performance Validation | PageSpeed + Rich Results Test notes |
| SEO-016: AEO Question Set & Robots Recommendation | AEO_QUESTION_SET.md, ROBOTS_RECOMMENDATION.md |
| SEO-017: Launch-Day Checklist | LAUNCH_DAY_CHECKLIST.md |
| SEO-018: Final Handover Package | Git push to POST_SEO + WhatsApp to Aabid |

**Deadline: Friday 27 November 2026, 18:00**

---

## Files Produced (All Days)

| File | Description |
|---|---|
| TASK_TRACKER.csv | Empocodos-aligned task log |
| AUDIT_FIELD_INVENTORY.md | Admin panel SEO field inventory |
| BASELINE_CRAWL_REPORT.md | Wednesday baseline crawl (28 URLs, 8 issues found) |
| BASELINE_CRAWL_WEDNESDAY.csv | Machine-readable crawl data |
| COMPETITOR_ANALYSIS.md | 9-company Sri Lanka tech competitor analysis |
| DAY1_REPORT_AND_CHANGE_REQUESTS.md | Day 1 findings + formal CRs |
| STRUCTURED_DATA_PLAN.md | Full JSON-LD schema specification |
| DAY2_REPORT.md | This report |

---

*Report prepared by Rimaz Nowfel — Via Codos SEO Engineer*  
*Day 2 of 3 | Pre-Hosting SEO & AEO Readiness Audit*

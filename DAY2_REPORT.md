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

### Insights Articles Updated (12 of 12)

| Article | Field | Before (seed value — recovered Mon 30 Nov from `prisma/seed-data/insights-legal.ts`) | After (Admin Content Optimisation) |
|---|---|---|---|
| **IT Outsourcing in 2026: The Data Behind a Strategic Shift** | Category | Outsourcing | Staff Augmentation & Strategy |
| **IT Outsourcing in 2026: The Data Behind a Strategic Shift** | Excerpt | Explore how enterprise IT outsourcing is evolving in 2026, with strategic analysis of cost drivers, talent models, and emerging offshore destinations reshaping global technology delivery. | Explore 2026 enterprise IT outsourcing trends, cost analysis, and strategic shifts toward dedicated offshore engineering teams in Sri Lanka. |
| **Why Sri Lanka Is Emerging as a Top Tech Outsourcing Destination** | Category | Outsourcing | Global Tech Hubs & Talent |
| **Why Sri Lanka Is Emerging as a Top Tech Outsourcing Destination** | Excerpt | A data-driven look at Sri Lanka's growing reputation as a premier offshore software engineering hub, covering talent quality, cost efficiency, timezone advantages, and English proficiency. | Discover why global enterprises choose Sri Lanka for offshore IT engineering teams, senior technical talent, high retention rates, and timezone advantages. |
| **The Global Engineering Talent Shortage: Why Companies Are Looking Beyond Their Borders** | Category | Outsourcing | Staff Augmentation & Strategy |
| **The Global Engineering Talent Shortage: Why Companies Are Looking Beyond Their Borders** | Excerpt | The conversation around global hiring has shifted from 'how do we cut costs' to 'where do we actually find the people.' | Discover why global enterprises are looking beyond their borders for engineering talent — and why the global shortage of AI, cloud, and cybersecurity skills has made offshore hiring a strategic necessity, not a cost play. |
| **Small Business Cybersecurity by the Numbers: The Cost of Doing Nothing** | Category | Cybersecurity | Cybersecurity |
| **Small Business Cybersecurity by the Numbers: The Cost of Doing Nothing** | Excerpt | Small businesses have quietly become the primary target of modern cybercrime — not despite their size but because of it. | Small businesses now face four times more data breaches than large enterprises. Explore the 2026 cybersecurity numbers every SMB owner must know — and the three fixes that eliminate the highest-probability attack vectors. |
| **AI Automation ROI in 2026: What the Data Actually Shows** | Category | AI & Automation | AI & Automation |
| **AI Automation ROI in 2026: What the Data Actually Shows** | Excerpt | AI automation has moved past the experimental phase — but the honest picture has two halves, and both matter. | 88% of enterprises now use AI in at least one function — but average ROI of 5.8× in 14 months only materialises when data quality and integration are right. Here's what the 2026 data actually shows about AI automation outcomes. |
| **Why Most Software Projects Run Over Budget — And How to Not Be One of Them** | Category | Technology | Software Engineering |
| **Why Most Software Projects Run Over Budget — And How to Not Be One of Them** | Excerpt | Custom software has a reputation problem, and the data backs it up. But the causes are avoidable — if your process is built for them. | Only 31% of software projects succeed on time and on budget. Explore the data behind overruns — scope creep, unclear requirements, weak planning — and the delivery model that consistently avoids them. |
| **The Hidden Cost of a Missed Call: What After-Hours Gaps Really Cost Service Businesses** | Category | AI & Automation | AI & Automation |
| **The Hidden Cost of a Missed Call: What After-Hours Gaps Really Cost Service Businesses** | Excerpt | Every business that answers a phone has felt it: the call that comes in after hours, goes unanswered, and never comes back. | Every after-hours call that goes unanswered is a lead lost forever. Explore how AI voice agents capture after-hours enquiries, booking requests, and inbound leads 24/7 — and what that means for revenue in service businesses. |
| **The Future of AI in Customer Service: 24/7 Virtual Agents** | Category | AI & Automation | AI & Automation |
| **The Future of AI in Customer Service: 24/7 Virtual Agents** | Excerpt | Customer service has a structural problem no amount of hiring fully solves: demand doesn't respect business hours. | Customer demand doesn't follow business hours. Explore how conversational AI and intelligent virtual agents are replacing hold times with instant, accurate responses — 24/7, without additional headcount. |
| **5 Signs Your Automotive Business Needs an ERP System** | Category | ERP | ERP & Industry Software |
| **5 Signs Your Automotive Business Needs an ERP System** | Excerpt | Most automotive businesses don't decide to get an ERP — they get pushed into it by an accumulation of daily frictions. | Technicians waiting on parts, service histories locked in spreadsheets, and painful month-end closes — these are the five clearest signals your automotive or service business has outgrown manual operations and needs a purpose-built ERP. |
| **Building Scalable Engineering Teams: From 1 to 50 Engineers** | Category | Technology | Staff Augmentation & Strategy |
| **Building Scalable Engineering Teams: From 1 to 50 Engineers** | Excerpt | The practices that work at three engineers break down at fifteen — and again well before fifty. | The engineering practices that work at three people break down at fifteen — and again before fifty. Learn the architecture, process, and staffing decisions that keep software delivery scaling smoothly at every growth stage. |
| **Digital Transformation Trends in Real Estate** | Category | Industry Insights | ERP & Industry Software |
| **Digital Transformation Trends in Real Estate** | Excerpt | Real estate has historically been slow to digitise. That is changing quickly — and the fastest movers are pulling ahead. | Real estate is digitising rapidly — and agencies using unified listing pipelines, automated lead routing, and digital transaction tracking are pulling ahead of competitors still running on spreadsheets and manual follow-ups. |
| **Via Codos Celebrates 500+ Projects Milestone** | Category | News | News |
| **Via Codos Celebrates 500+ Projects Milestone** | Excerpt | Via Codos has now delivered more than 500 completed projects for clients across six continents. | Via Codos has delivered over 500 completed projects for clients across six continents — from BeltKit ERP running in 100+ automotive centres to Qalam MMS in 200+ institutions and AI Call Colleague deployments worldwide. |

> All 12 Insights articles saved with **"Save & Snapshot Version"**. All before/after values fully recorded.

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

## M9 — Industries, Portfolio & Team Metadata Updates (Monday Correction)

### 1. Industries Updated (12 of 12)
Updated under Admin → Services, SaaS & Content → Industries (12) tab.

| Industry | Field | Before (seed value from `corporate.ts`) | After (Admin Content Optimisation) |
|---|---|---|---|
| **Real Estate & PropTech Solutions** | Name | Real Estate | Real Estate & PropTech Solutions |
| **Real Estate & PropTech Solutions** | Intro | Real estate businesses run on volume and trust simultaneously — dozens of live listings, ongoing transactions, and clients who expect an immediate response. Via Codos builds the property management platforms, CRM systems, and listing portals that let agencies manage that volume without dropping the personal responsiveness that wins deals. | Via Codos builds custom real estate CRM platforms, property management ERPs, and automated listing portals that streamline lead routing, tenant communications, and closing workflows. |
| **Automotive & Dealership Software** | Name | Automotive | Automotive & Dealership Software |
| **Automotive & Dealership Software** | Intro | From single-location service centres to multi-branch dealer groups, automotive businesses need inventory, scheduling, and customer history to live in one place. Our BeltKit ERP platform was purpose-built for this industry and is now the backbone of over one hundred service centres, and we extend and customise it for businesses whose workflow needs go beyond the standard build. | From multi-branch dealership networks to independent service centres, we engineer custom automotive ERPs, parts inventory management, and technician dispatch systems like our BeltKit platform. |
| **Healthcare & Telemedicine Systems** | Name | Healthcare | Healthcare & Telemedicine Systems |
| **Healthcare & Telemedicine Systems** | Intro | Healthcare technology carries a different weight than most software — errors and delays have direct consequences for patients. Via Codos builds patient management, scheduling, and telemedicine systems engineered with data privacy and clinical workflow accuracy as first-order requirements, not afterthoughts. | We build HIPAA and GDPR-compliant patient management platforms, telehealth portals, and clinical scheduling systems engineered with rigorous data privacy and clinical accuracy. |
| **Retail & Enterprise E-Commerce** | Name | Retail & E-commerce | Retail & Enterprise E-Commerce |
| **Retail & Enterprise E-Commerce** | Intro | Retail margins are won or lost in the details: stock accuracy, checkout speed, and whether a customer comes back. We build point-of-sale systems, inventory platforms, e-commerce storefronts, and loyalty programmes that give retailers the same operational sophistication as much larger competitors, without the enterprise price tag. | We engineer omni-channel point-of-sale systems, automated inventory sync engines, custom Shopify/Next.js storefronts, and customer loyalty platforms that maximize lifetime value. |
| **Manufacturing & Industrial IoT** | Name | Manufacturing | Manufacturing & Industrial IoT |
| **Manufacturing & Industrial IoT** | Intro | Manufacturers compete on efficiency, quality consistency, and supply chain resilience. Via Codos delivers production planning tools, supply chain visibility platforms, and quality-control systems that reduce waste and give plant managers real-time insight instead of end-of-shift paperwork. | Via Codos delivers shop-floor production planning software, supply chain visibility platforms, and automated QA tracking tools that eliminate operational waste and paper logs. |
| **Logistics & Fleet Management** | Name | Logistics & Supply Chain | Logistics & Fleet Management |
| **Logistics & Fleet Management** | Intro | Every inefficiency in a logistics network compounds — a poorly routed truck or an untracked shipment cascades into cost and customer dissatisfaction downstream. We build fleet management, tracking, and route optimisation systems that give logistics operators the visibility to fix problems before customers notice them. | We build intelligent fleet tracking platforms, route optimization systems, and warehouse management tools that eliminate shipping bottlenecks before customers notice them. |
| **Education Technology (EdTech)** | Name | Education | Education Technology (EdTech) |
| **Education Technology (EdTech)** | Intro | Educational institutions are managing a bigger technology footprint than ever — learning management, student records, online delivery, and assessment — often with a fraction of a corporate IT budget. Via Codos builds education technology that is affordable to build and cheap to maintain, without compromising on reliability during exam season or enrolment peaks. | Via Codos designs high-concurrency learning management systems (LMS), student information portals, and online assessment platforms built for reliability during exam peaks. |
| **Travel, Tourism & Hospitality Tech** | Name | Travel & Tourism | Travel, Tourism & Hospitality Tech |
| **Travel, Tourism & Hospitality Tech** | Intro | Travel businesses live and die by the booking experience — a slow or confusing flow loses the sale to a competitor tab away. We build booking platforms, itinerary and tour management tools, and customer engagement systems that keep the experience smooth from the first search to the post-trip review. | We engineer multi-currency booking engines, itinerary management tools, and automated guest communication workflows that keep direct bookings seamless from search to check-out. |
| **FinTech & Financial Services** | Name | Financial Services & FinTech | FinTech & Financial Services |
| **FinTech & Financial Services** | Intro | Financial technology demands a level of engineering discipline that few outsourcing providers can meet — security, auditability, and regulatory awareness are non-negotiable. Via Codos builds lending platforms, payment integrations, and financial dashboards with a security-first engineering approach and full support for compliance evidence gathering. | We build secure lending engines, payment gateway integrations, and financial analytics dashboards engineered with security-first architecture and automated compliance auditing. |
| **Hospitality & Hotel Operations** | Name | Hospitality | Hospitality & Hotel Operations |
| **Hospitality & Hotel Operations** | Intro | Hospitality technology has to disappear into the background — guests should feel taken care of, not aware of the systems making it happen. We build property management systems, booking engines, and guest engagement platforms that keep front-of-house teams fast and back-of-house operations organised. | We deliver bespoke property management software, touchless guest check-in platforms, and staff task dispatching systems that keep hotel and resort operations frictionless. |
| **SMB Digital Transformation** | Name | Mid & Small Business | SMB Digital Transformation |
| **SMB Digital Transformation** | Intro | Small and mid-sized businesses face nearly the same technology risks as large enterprises — data loss, downtime, security breaches, systems that don't scale — but almost never have the budget or headcount for a dedicated in-house IT and engineering team. We act as the outsourced technology department these businesses can't yet justify building in-house, at a fraction of the cost of hiring full-time engineers. | We serve as the dedicated software engineering and IT modernization partner for growing small-and-mid-market businesses that require enterprise capability without corporate overhead. |
| **External IT & Agency White-Label** | Name | External IT Sector | External IT & Agency White-Label |
| **External IT & Agency White-Label** | Intro | IT companies, managed service providers, and software agencies face a particular version of the talent problem: they sell engineering capacity for a living, but their own hiring can't always keep pace with client demand. Turning down work — or delivering it late — costs reputation as well as revenue. We act as the white-label engineering bench these companies scale up and down as their own client pipeline requires. | We provide high-velocity white-label engineering capacity, dedicated offshore pods, and specialized AI/cloud teams for global software agencies and managed service providers. |

---

### 2. Portfolio Case Studies Updated (4 of 4)
Updated under Admin → Services, SaaS & Content → Portfolio (4) tab.

| Project Slug | Field | Before (seed value from `corporate.ts`) | After (Admin Content Optimisation) |
|---|---|---|---|
| **beltkit** | Project Name | BeltKit ERP | BeltKit — Automotive Dealership & Service ERP |
| **beltkit** | Headline Metric | 70% faster service delivery from booking to completion | 70% Faster Service Delivery & Zero Lost Inventory |
| **beltkit** | Solution Narrative | Via Codos designed and built BeltKit, a complete ERP platform purpose-built for automotive service and repair centres. BeltKit unifies job scheduling, parts inventory, technician assignment, customer history, and billing into a single system accessible from any branch, with role-based dashboards so owners see the whole network while technicians see only what's relevant to their queue. | Via Codos architected and deployed BeltKit, a comprehensive ERP platform purpose-built for automotive service centres, multi-branch dealerships, and repair garages. BeltKit centralises job scheduling, parts inventory with automated reordering, technician dispatch, customer service histories, and point-of-sale invoicing into a unified cloud architecture. |
| **qalam-mms** | Project Name | Qalam MMS | Qalam — Mosque & Islamic Centre Management System |
| **qalam-mms** | Headline Metric | 200+ institutions now running on the platform | 200+ Institutions Operating Across 6 Continents |
| **qalam-mms** | Solution Narrative | Via Codos built Qalam MMS (Mosque Management System), a purpose-built digital platform covering prayer time management, event scheduling, donation tracking with automated receipting, and community-wide communication tools including SMS and app notifications. | Via Codos built Qalam MMS, a Shariah-compliant digital management platform supporting over 200 Islamic institutions globally. The platform automates prayer schedules, hall bookings, donor management, automated tax-deductible receipting, and multi-channel community notifications via SMS and mobile app. |
| **ai-call-colleague** | Project Name | AI Call Colleague | AI Call Colleague — Autonomous Enterprise Voice Telephony |
| **ai-call-colleague** | Headline Metric | 24/7 call availability with zero missed after-hours leads | 24/7 Call Coverage with Zero Missed Inbound Leads |
| **ai-call-colleague** | Solution Narrative | Via Codos built AI Call Colleague, a natural-language voice agent that answers calls twenty-four hours a day, handles appointment booking and lead capture, and escalates to a human team member whenever a call requires judgement the AI shouldn't exercise alone. The system integrates directly with each client's existing scheduling and CRM tools so no call information is lost or duplicated. | Via Codos developed AI Call Colleague, an ultra-low latency conversational voice agent that handles inbound customer enquiries, qualifies prospective leads, and books appointments directly into client CRM and calendar systems without human intervention. |
| **realtor-grow** | Project Name | Realtor Grow ERP | Realtor Grow — Real Estate Brokerage & Property CRM |
| **realtor-grow** | Headline Metric | One pipeline from listing to closing — across every branch | Unified Listing-to-Closing Pipeline Across All Branches |
| **realtor-grow** | Solution Narrative | Via Codos built Realtor Grow, a real-estate ERP that brings listings, lead routing, transaction milestones, document handling, and commission tracking into one system. Leads are automatically routed to the right agent with response-time tracking, every transaction moves through defined milestones with document checklists, and commissions calculate themselves from the closed deal record. | Via Codos designed Realtor Grow, an end-to-end real estate ERP that connects property listings, automated lead routing, transaction milestones, tenancy documentation, and automated commission calculations into a single collaborative cloud workspace. |

---

### 3. Meet Our Team Profiles Updated (4 of 4)
Updated under Admin → Services, SaaS & Content → Team (4) tab.

| Team Member | Field | Before (seed value from `corporate.ts`) | After (Admin Content Optimisation) |
|---|---|---|---|
| **Aadil Rizam** | Role / Title | CEO & Founder — Strategic Leadership | CEO & Founder — Strategic Engineering Leadership |
| **Aadil Rizam** | Description (Bio) | Sets the company's direction and oversees client partnerships, with a focus on making sure every engagement delivers measurable business value, not just delivered code. | Directs company strategy, enterprise client partnerships, and global delivery operations across Sri Lanka, the US, UK, and Australia, ensuring engineering engagements deliver measurable business ROI and technical excellence. |
| **Oshan Ekanayake** | Role / Title | Head of Engineering — Full Stack Development | Head of Engineering — Enterprise Architecture & Full-Stack |
| **Oshan Ekanayake** | Description (Bio) | Leads engineering standards and architecture review across every project, ensuring what we ship is maintainable long after launch, not just functional on delivery day. | Oversees engineering governance, Next.js cloud architecture, microservices design, and CI/CD quality standards across all client platforms and proprietary SaaS products. |
| **Gevindu Jayarathna** | Role / Title | AI & Automation Lead — Machine Learning | AI & Automation Lead — Machine Learning & LLM Systems |
| **Gevindu Jayarathna** | Description (Bio) | Directs the design and deployment of enterprise AI systems, with particular focus on safe escalation design and real-world reliability. | Leads the research and production deployment of enterprise Generative AI, Retrieval-Augmented Generation (RAG) pipelines, conversational voice agents, and autonomous workflow automation. |
| **Sachintha Fernando** | Role / Title | Head of Outsourcing — Talent Acquisition | Head of Outsourcing — Senior Technical Talent Acquisition |
| **Sachintha Fernando** | Description (Bio) | Owns the vetting pipeline that keeps our engineer bench at the standard clients expect — technical assessment, live coding, and culture-fit review for every placement. | Manages the four-stage technical vetting pipeline, skills evaluation, and client onboarding for dedicated Sri Lankan software engineering and staff augmentation pods. |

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

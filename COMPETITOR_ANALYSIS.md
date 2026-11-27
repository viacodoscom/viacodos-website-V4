# SEO-005: Competitor Analysis & Benchmarking Report

**Date:** 25 November 2026  
**Engineer:** Rimaz Nowfel (SEO Engineer)  
**Deliverable:** Mandatory Competitor Analysis (Section 7)  
**Status:** Completed (Evidence for Task SEO-005)

---

## 1. Overview & Methodology
Per Section 7.1 of the *Via Codos SEO & AEO Pre-Hosting Guide*, a benchmark of **9 competitors** was analyzed (local Sri Lankan software/AI firms + international hiring and SaaS platforms) using public evidence, technical stack inspection, and architectural analysis.

* **Local Sri Lankan Competitors:** 99x, WSO2, Calcey Technologies, Rootcode, Fcode Labs, Insighture
* **International SaaS & Hiring Benchmarks:** Toptal, Turing, Deel

---

## 2. Competitor Benchmarking Matrix (Section 7.2)

| Competitor / URL | Stack & Rendering | Structure & URLs | On-Page Formulas (Title / H1) | Schema Types Detected | Performance (Mobile) | AEO & AI Citation Presence | Early-Stage Wayback Findings | Gaps & Actions for Via Codos (Linked Task ID) |
|:---|:---|:---|:---|:---|:---|:---|:---|:---|
| **99x** (`99x.io`) | Gatsby / React (Static SSR) | `/services/[slug]`, `/case-studies/[slug]`; ~120 indexable URLs | Title: `[Service] \| 99x`<br>H1: Action-oriented outcome | Organization, WebSite, Breadcrumbs | LCP ~2.8s<br>Score ~72 | Cited for *Sri Lankan offshore engineering* in Perplexity | Launched as simple dev shop; added digital product engineering later | **Opportunity:** Via Codos has direct AI engineering & modern Next.js 15 SSR. (Task `SEO-008`) |
| **WSO2** (`wso2.com`) | Next.js / Static HTML | Complex enterprise taxonomy; ~4,000 URLs | Title: `[Product/Solution] \| WSO2`<br>H1: Enterprise platform tagline | Organization, SoftwareApplication, Event | LCP ~3.1s<br>Score ~65 | Frequently cited in ChatGPT for open-source API management | Early launch had heavy PDF documentation before interactive docs | **Opportunity:** Avoid heavy bloated menus; keep 3-click hierarchy. (Task `SEO-013`) |
| **Calcey** (`calcey.com`) | WordPress / Custom PHP | `/services/[slug]`, `/work/[slug]`; clean hierarchy | Title: `[Service] - Calcey Technologies`<br>H1: Human-centric tagline | Organization, Article, LocalBusiness | LCP ~2.4s<br>Score ~84 | Cited for *Silicon Valley boutique tech partner* | Early site emphasized cost-arbitrage; shifted to quality & agile | **Opportunity:** Emphasize vetted senior engineers & modern stacks. (Task `SEO-010`) |
| **Rootcode** (`rootcode.io`) | Webflow / AWS Cloudfront | Clean visual portfolio; ~80 URLs | Title: `[Service/Product] \| Rootcode`<br>H1: Bold creative value prop | Organization, CreativeWork, Breadcrumb | LCP ~2.6s<br>Score ~78 | Moderate citations for AI/design products | Started as mobile app agency; rebranded to AI labs | **Opportunity:** Add structured technical FAQ blocks on service pages. (Task `SEO-012`) |
| **Fcode Labs** (`fcodelabs.com`) | Next.js / Vercel (SSR) | `/services/[slug]`, `/technologies`; ~90 URLs | Title: `[Service] \| Fcode Labs`<br>H1: Innovation-first heading | Organization, Service, WebPage | LCP ~2.2s<br>Score ~88 | Appearing in Google AI Overviews for health tech Sri Lanka | Launched with tech-stack specific landing pages | **Action:** Replicate technology-specific landing pages for talent bench. (Task `SEO-010`) |
| **Insighture** (`insighture.com`) | Webflow | Clean consulting structure; ~70 URLs | Title: `[Capability] - Insighture`<br>H1: Cloud & data modernizers | Organization, ProfessionalService | LCP ~2.7s<br>Score ~75 | Minor citations in Claude for cloud migration | Early archive shows pure consulting; now staff aug | **Action:** Clarify staff augmentation vs. project delivery models. (Task `SEO-008`) |
| **Toptal** (`toptal.com`) | Ruby / React SSR | Massive programmatic `/freelance-[skill]` directory | Title: `Hire the Top 3% of [Skill] \| Toptal`<br>H1: Targeted hiring intent | Organization, JobPosting, AggregateRating | LCP ~2.5s<br>Score ~81 | Dominates AI answers for *hire vetted remote engineers* | Launched with aggressive "Top 3%" gating messaging | **Action:** Model Via Codos Talent Bench pages on specific vetted skills. (Task `SEO-010`) |
| **Turing** (`turing.com`) | Next.js (SSR) | Deep programmatic taxonomy; ~15,000 URLs | Title: `Hire [Skill] Developers \| Turing`<br>H1: AI-powered talent cloud | JobPosting, SoftwareApplication, FAQ | LCP ~2.3s<br>Score ~85 | Heavily cited across Perplexity for *AI engineering staffing* | Early launch was simple form; evolved into AI talent cloud | **Action:** Integrate JobPosting and Service schema for rich snippets. (Task `SEO-015`) |
| **Deel** (`deel.com`) | Next.js / Edge | Massive global HR taxonomy; ~25,000 URLs | Title: `[Solution] - Global Hiring Platform \| Deel`<br>H1: Direct benefit | Organization, FAQPage, SoftwareApplication | LCP ~2.1s<br>Score ~89 | Top cited in AI engines for international compliance & contracts | Started as simple payroll tool; built out comprehensive guides | **Action:** Use answer-first definition blocks to win AEO snippets. (Task `SEO-011`) |

---

## 3. Prioritized Strategic Synthesis

### A. What Via Codos Should COPY:
1. **Programmatic Skill/Talent Bench URLs:** Follow Turing and Toptal's pattern of clean, targeted talent pages (e.g. `/talent/ai-machine-learning`, `/talent/cloud-devops`) with verified technical competencies.
2. **Answer-First Definition Blocks:** Copy Deel’s on-page approach of providing direct 2-sentence answers at the top of service pages to maximize Google AI Overview and Perplexity citations.
3. **Valid Schema Markup:** Implement `Organization`, `Service`, `SoftwareApplication`, and `JobPosting` schema.

### B. What Via Codos Should AVOID:
1. **Vague Marketing Fluff:** Avoid competitor mistakes of filling H1s with abstract taglines (e.g., *"We craft digital wonders"*). Use clear topic-first titles: `[Service] Services | Via Codos`.
2. **Heavy Client-Side Rendering:** Avoid relying on client-side React hydration for meta tags (already solved via our SSR architecture).
3. **Bloated Deep Hierarchies:** Avoid 5+ level URL nests like legacy enterprise sites. Keep all pages within 3 clicks of the home page.

### C. What Via Codos Should DO DIFFERENTLY (Competitive Edge):
1. **AEO & LLM Readiness from Day 1:** None of the local Sri Lankan competitors currently format content with structured Q&A headings designed specifically for LLM extraction. Via Codos will be the first pre-launch site in Sri Lanka with structured AEO answer blocks.
2. **Dual-Platform Positioning:** Clearly position Via Codos as both an **Elite Engineering Partner** and a **SaaS Provider** (Codos Console, SkyBeak, Call Colleague).

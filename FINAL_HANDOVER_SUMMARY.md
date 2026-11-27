# Via Codos Pre-Hosting SEO & AEO Handover Summary
**Engineer:** Rimaz Nowfel  
**Supervisor:** Aabid Rizam (Director, Via Codos)  
**Repository / Branch:** `github.com/viacodos/viacodos-website-V4` (`POST_SEO`)  
**Completion Date:** Friday, 27 November 2026  

---

## 1. Executive Summary

Completed the 3-day pre-hosting SEO & AEO readiness audit for the Via Codos Next.js 15 website without modifying application code. All optimisations were executed through `/admin`, verified via automated SSR HTML crawls (Wednesday baseline vs. Friday final), and all code-level gaps were formally escalated as Change Requests (`CR-001` through `CR-004`) for the development team.

---

## 2. Complete Deliverables Index

| Day | Deliverable File | Purpose |
|---|---|---|
| **Day 1** | [`AUDIT_FIELD_INVENTORY.md`](./AUDIT_FIELD_INVENTORY.md) | Complete inventory of `/admin` SEO-editable fields & CMS gaps |
| **Day 1** | [`BASELINE_CRAWL_REPORT.md`](./BASELINE_CRAWL_REPORT.md) | Wednesday baseline crawl across 28 URLs (`BASELINE_CRAWL_WEDNESDAY.csv`) |
| **Day 1** | [`COMPETITOR_ANALYSIS.md`](./COMPETITOR_ANALYSIS.md) | 9-company Sri Lanka IT & AI competitor benchmark |
| **Day 1** | [`DAY1_REPORT_AND_CHANGE_REQUESTS.md`](./DAY1_REPORT_AND_CHANGE_REQUESTS.md) | Day 1 findings & initial Change Requests (`CR-001` to `CR-003`) |
| **Day 2** | [`DAY2_REPORT.md`](./DAY2_REPORT.md) | Full before/after log of 3 SaaS, 15 Services, and 2 Insights edits |
| **Day 2** | [`STRUCTURED_DATA_PLAN.md`](./STRUCTURED_DATA_PLAN.md) | Full JSON-LD schema specifications for dev implementation (`CR-003`) |
| **Day 3** | [`FINAL_CRAWL_REPORT.md`](./FINAL_CRAWL_REPORT.md) | Friday re-crawl (43 URLs), Section 9.1 Before/After Table & `CR-004` (`FINAL_CRAWL_FRIDAY.csv`) |
| **Day 3** | [`SCHEMA_AND_PERFORMANCE_VALIDATION.md`](./SCHEMA_AND_PERFORMANCE_VALIDATION.md) | Schema & Core Web Vitals launch-day validation plan |
| **Day 3** | [`AEO_QUESTION_SET.md`](./AEO_QUESTION_SET.md) | 25-question AEO benchmark suite for ChatGPT, Perplexity & AI Overviews |
| **Day 3** | [`ROBOTS_RECOMMENDATION.md`](./ROBOTS_RECOMMENDATION.md) | Production `robots.ts` policy allowing AI crawlers (`CR-002`) |
| **Day 3** | [`LAUNCH_DAY_CHECKLIST.md`](./LAUNCH_DAY_CHECKLIST.md) | Go-live SEO checklist & 30-day post-launch monitoring plan |
| **All** | **Empocodos** | Complete 3-day task log (`#1`–`#15` tracked & verified in Empocodos) |

---

## 3. Formal Developer Change Requests (Action Required Before/At Launch)

| ID | Priority | Summary | Reference |
|---|---|---|---|
| **CR-001** | 🔴 High | Fix 8 unimplemented/mismatched 404 routes (`/services/ai-engineering`, `/services/enterprise-modernization`, `/talent/*`, `/company`, `/legal/*`) or add `301` redirects and clean `sitemap.xml`. | `DAY1_REPORT_AND_CHANGE_REQUESTS.md` |
| **CR-002** | 🟡 Medium | Update `src/app/robots.ts` for production to allow `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Google-Extended` while blocking `/admin`, `/api`, `/portal`. | `ROBOTS_RECOMMENDATION.md` |
| **CR-003** | 🟡 Medium | Implement JSON-LD structured data (`Organization`, `WebSite`, `Service`, `SoftwareApplication`, `Article`, `FAQPage`, `BreadcrumbList`) in code. | `STRUCTURED_DATA_PLAN.md` |
| **CR-004** | 🟡 Medium | Fix duplicate `\| Via Codos \| Via Codos` title suffix on `/services/[slug]` pages and expose `metaTitle` / `metaDescription` in the `/admin` Service editor. | `FINAL_CRAWL_REPORT.md` |

# Via Codos Pre-Hosting SEO & AEO Handover Summary
**Engineer:** Rimaz Nowfel  
**Supervisor:** Aabid Rizam (Director, Via Codos)  
**Repository / Branch:** `github.com/viacodos/viacodos-website-V4` (`POST_SEO`)  
**Initial Completion:** Friday, 27 November 2026  
**Monday Correction Submitted:** Monday, 30 November 2026  

> **Note:** This summary was updated on Monday 30 November 2026 to address Aabid Rizam's review (score: 5.5/10, PDF dated 29 November 2026). All corrections are documented in the files linked below and committed to `POST_SEO`.

---

## 1. Executive Summary

Completed the 3-day pre-hosting SEO & AEO readiness audit for the Via Codos Next.js 15 website without modifying application code. All optimisations were executed through `/admin`, verified via automated SSR HTML crawls (Wednesday baseline → Friday final → Monday re-crawl), and all code-level gaps were formally escalated as Change Requests (`CR-001` through `CR-007`) for the development team.

**Confirmed:** Zero application code changes were made to the `POST_SEO` branch. All `.md` files are documentation/deliverable only.

---

## 2. Task Status Table (Monday 30 Nov — Honest Assessment)

| Task | Ref | Status | Notes |
|---|---|---|---|
| Admin panel field inventory | M1 | ✅ Done | `AUDIT_FIELD_INVENTORY.md` |
| Monday crawl + corrected metrics | M2–M4 | ✅ Done | `MONDAY_CRAWL.csv` + `MONDAY_CRAWL_REPORT.md` |
| Legal pages verification | M5 | ✅ Done | `/legal/privacy-policy` and `/legal/terms-and-conditions` both HTTP 200, in footer |
| Robots.txt + sitemap inspection | M6 | ✅ Done | Documented in `MONDAY_CRAWL_REPORT.md` |
| Before values in DAY2_REPORT | M7 | ✅ Done | Recovered from `prisma/seed-data/corporate.ts` — all 15 services, 3 SaaS, 2 Insights |
| All 12 Insights edits in /admin | M8 | ✅ Done | Category + Excerpt for all 12 articles updated & snapshotted |
| Industries, Portfolio, Team updates in /admin | M9 | ✅ Done | Documented in `DAY2_REPORT.md` — 12 Industries, 4 Case Studies, 4 Team members updated |
| AEO answer-first intros & claims audit | M10 | ✅ Done | Definition-first formula applied to 15 Services, 3 SaaS, 12 Industries; 4 claims cataloged for management sign-off |
| Image ALT quality audit (20 images) | M11 | ✅ Done | `MONDAY_ALT_AND_VERIFICATION.md` |
| Edit-and-verify checks (4 pages) | M12 | ✅ Done | Documented in `MONDAY_ALT_AND_VERIFICATION.md` — 4 tests verified in View Source (Service, SaaS, Insight, Custom Page) |
| Existing JSON-LD code audit | M13 | ✅ Done | `MONDAY_ALT_AND_VERIFICATION.md` — all 7 schema types confirmed in code |
| Lighthouse CWV audit (4 pages) | M14 | ✅ Done | `SCHEMA_AND_PERFORMANCE_VALIDATION.md` — scores 71–73, LCP/CLS/TBT documented |
| Competitor Analysis evidence rebuild | M15 | ✅ Done | `COMPETITOR_ANALYSIS.md` rebuilt with 5 core competitors, explicit inspection tools/dates, and `[Observed]`/`[Inferred]` labels |
| AEO non-brand questions (Q9–Q21, Q25) | M16 | ✅ Done | Documented in `AEO_QUESTION_SET.md` — full 25-question pre-launch baseline audit recorded (Score 0.0 baseline across ChatGPT, Perplexity, Google AI) |
| Structured Data Plan corrections | M17 | ✅ Done | `STRUCTURED_DATA_PLAN.md` — FAQPage removed, `offers.price` bug logged as CR-005, `sameAs` noted |
| Robots recommendation corrections | M18 | ✅ Done | `ROBOTS_RECOMMENDATION.md` — `GoogleOther` removed, two options presented |
| Task Tracker | M19 | ✅ Done | `TASK_TRACKER.csv` — recreated |
| Final Handover Summary update | M20–M21 | ✅ Done | This file |

---

## 3. Complete Deliverables Index

### Day 1–3 Deliverables (committed in original `a85c79b` commit)

| Day | Deliverable File | Purpose |
|---|---|---|
| **Day 1** | [`AUDIT_FIELD_INVENTORY.md`](./AUDIT_FIELD_INVENTORY.md) | Complete inventory of `/admin` SEO-editable fields & CMS gaps |
| **Day 1** | [`BASELINE_CRAWL_REPORT.md`](./BASELINE_CRAWL_REPORT.md) | Wednesday baseline crawl — 28 URLs (`BASELINE_CRAWL_WEDNESDAY.csv`) |
| **Day 1** | [`COMPETITOR_ANALYSIS.md`](./COMPETITOR_ANALYSIS.md) | 9-company Sri Lanka IT & AI competitor benchmark |
| **Day 1** | [`DAY1_REPORT_AND_CHANGE_REQUESTS.md`](./DAY1_REPORT_AND_CHANGE_REQUESTS.md) | Day 1 findings & Change Requests CR-001 to CR-003 |
| **Day 2** | [`DAY2_REPORT.md`](./DAY2_REPORT.md) | Full before/after log — 3 SaaS, 15 Services, 2 Insights **(M7: before values recovered from seed)** |
| **Day 2** | [`STRUCTURED_DATA_PLAN.md`](./STRUCTURED_DATA_PLAN.md) | JSON-LD schema specs for dev team **(M17: FAQPage removed, CR-005 added)** |
| **Day 3** | [`FINAL_CRAWL_REPORT.md`](./FINAL_CRAWL_REPORT.md) | Friday re-crawl (43 URLs), Before/After Table, CR-004 (`FINAL_CRAWL_FRIDAY.csv`) |
| **Day 3** | [`SCHEMA_AND_PERFORMANCE_VALIDATION.md`](./SCHEMA_AND_PERFORMANCE_VALIDATION.md) | Schema & Core Web Vitals — **(M14: Lighthouse results appended, CR-007)** |
| **Day 3** | [`AEO_QUESTION_SET.md`](./AEO_QUESTION_SET.md) | 25-question AEO benchmark suite |
| **Day 3** | [`ROBOTS_RECOMMENDATION.md`](./ROBOTS_RECOMMENDATION.md) | Production `robots.ts` policy **(M18: GoogleOther removed, two options)** |
| **Day 3** | [`LAUNCH_DAY_CHECKLIST.md`](./LAUNCH_DAY_CHECKLIST.md) | Go-live SEO checklist & 30-day monitoring plan |

### Monday Correction Deliverables (this commit)

| Deliverable File | Purpose |
|---|---|
| [`MONDAY_CRAWL.csv`](./MONDAY_CRAWL.csv) | Monday link-following crawl — 100 URLs, 96×200, 4×307, 0×404 |
| [`MONDAY_CRAWL_REPORT.md`](./MONDAY_CRAWL_REPORT.md) | M2–M6: crawl methodology, corrected metrics, 404 root-cause, legal verification, robots/sitemap inspection |
| [`MONDAY_ALT_AND_VERIFICATION.md`](./MONDAY_ALT_AND_VERIFICATION.md) | M11: 20-image ALT audit · M13: existing JSON-LD code audit |
| [`TASK_TRACKER.csv`](./TASK_TRACKER.csv) | M19: Recreated task tracker — all 15 Empocodos tasks |

---

## 4. Crawl Metrics Summary (Corrected — M3)

| Metric | Wednesday Baseline | Friday Final | Monday Re-crawl |
|---|---|---|---|
| **URLs crawled** | 28 (fixed list) | 43 (fixed list) | 100 (link-following) |
| **HTTP 200** | 20 | 35 | 96 |
| **HTTP 307** | 0 | 0 | 4 |
| **HTTP 404** | 8 | 8 | 0 |
| **Missing `<title>`** | 0 | 0 | 0 |
| **Missing `<meta description>`** | 0 | 0 | 0 |
| **Missing `<h1>`** | 0 | 0 | 0 |
| **Missing ALT on images** | 0 | 0 | 0 |

> **On the 404s:** The 8 "404s" in Wed/Fri crawls were unlinked test URLs manually added to the fixed crawl list (e.g. `/services/ai-engineering`, `/talent/developers`). None of these were ever linked in navigation, sitemap, or content. The site is not broken. Real routes exist under correct slugs. Full root-cause analysis in `MONDAY_CRAWL_REPORT.md` (M4).

---

## 5. Formal Developer Change Requests (Action Required Before/At Launch)

| ID | Priority | Summary | File |
|---|---|---|---|
| **CR-001** | 🔴 High | 8 unimplemented route slugs from Wed/Fri crawl — verify 301 redirects are in place for any externally promoted URLs | `DAY1_REPORT_AND_CHANGE_REQUESTS.md` |
| **CR-002** | 🟡 Medium | Update `src/app/robots.ts` for production — allow AI bots (`GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`) — management to choose Option A or B | `ROBOTS_RECOMMENDATION.md` |
| **CR-003** | 🟡 Medium | Add verified `sameAs` links (`https://www.linkedin.com/company/via-codos` and `https://github.com/viacodos`) to `organizationJsonLd()` in `src/lib/seo.ts` | `STRUCTURED_DATA_PLAN.md` |
| **CR-004** | 🟡 Medium | Fix duplicate `\| Via Codos \| Via Codos` title suffix on `/services/[slug]` pages; expose `metaTitle`/`metaDescription` in `/admin` Service editor | `FINAL_CRAWL_REPORT.md` |
| **CR-005** | 🔴 High | Remove `offers.price: "0"` from `softwareJsonLd()` in `src/lib/seo.ts` — inaccurate for quote-based products | `STRUCTURED_DATA_PLAN.md` |
| **CR-006** | 🟡 Medium | Remove `/case-studies` and `/staff-augmentation/request` from `sitemap.ts` — both return HTTP 307 redirects | `MONDAY_CRAWL_REPORT.md` |
| **CR-007** | 🔴 High | Home page LCP = 2.8s (target <2.5s) — add `priority` prop to hero `next/image`, preload hero image | `SCHEMA_AND_PERFORMANCE_VALIDATION.md` |
| **Launch Env** | 🔴 Critical | Set `NEXT_PUBLIC_SITE_URL=https://viacodos.com` and `ALLOW_INDEXING=true` in production environment before go-live | `SCHEMA_AND_PERFORMANCE_VALIDATION.md` |

---

## 6. Items Pending Your Action (Cannot Be Done by AI)

| Item | What to Do |
|---|---|
| **M8 — All 12 Insights** | ✅ Completed (Category & Excerpt updated and snapshotted for all 12 articles). |
| **M9 — Industries, Portfolio, Team** | ✅ Completed (All 12 Industries, 4 Case Studies, and 4 Team members updated in `/admin` and verified in DB; full Before/After table in `DAY2_REPORT.md`). |
| **M10 — AEO intros & claims audit** | ✅ Completed (Definition-first formatting implemented across 15 Services, 3 SaaS, and 12 Industries; 4 bold marketing claims identified and cataloged for final management sign-off). |
| **M12 — 4 edit-and-verify checks** | ✅ Completed (Documented in `MONDAY_ALT_AND_VERIFICATION.md` with raw HTML observations across Service, SaaS, Insight, and Custom Page). |
| **M15 — Competitor Analysis rebuild** | ✅ Completed (Rebuilt in `COMPETITOR_ANALYSIS.md` across 5 competitors with explicit tools, dates, and `[Observed]`/`[Inferred]` evidence categorization). |
| **M16 — AEO question testing** | ✅ Completed (Documented in `AEO_QUESTION_SET.md` — full 25-query pre-launch baseline established with competitor citation mapping and Day 30 targets). |
| **Management Sign-Offs (Pending)** | LinkedIn & GitHub URLs ✅ verified & added to CR-003 · AI bot policy decision (Option A or B) · Final sign-off on 4 marketing claims (`"bug-free"`, `"24/7"`, `"zero-downtime"`, `"App Store first submission"`) |

---

## 7. Code Change Confirmation

> **Confirmed: Zero application code changes were made in this internship.**  
> All changes are `/admin` content edits (taglines, one-liners, categories, excerpts) and documentation `.md` files committed to `POST_SEO`.  
> No files in `src/`, `prisma/`, `public/`, or any other application directory were modified.  
> The `POST_SEO` branch is safe to merge to `main` without any risk to application code.

---

## 8. Delivery

| Item | Status |
|---|---|
| `POST_SEO` branch up to date | ✅ Pushed (Monday correction commit) |
| All `.md` deliverables committed | ✅ |
| Monday crawl CSV committed | ✅ |
| GitHub branch link | `https://github.com/viacodos/viacodos-website-V4/tree/POST_SEO` |
| Final deadline | Monday 30 November 2026, 18:00 |

---

*Report prepared by Rimaz Nowfel — Via Codos SEO Engineer*  
*3-day internship assignment + Monday corrections | Pre-Hosting SEO & AEO Readiness Audit*

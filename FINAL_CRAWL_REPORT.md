# Final Friday Site Crawl Report & Before/After Evidence (SEO-012 / Section 9.1)
**Crawl Date:** Friday, 27 November 2026  
**Engineer:** Rimaz Nowfel  
**Target:** Local Staging Environment (`http://localhost:3000`)  
**Total URLs Crawled:** 43 (28 Baseline Routes + 15 Edited Service & Insight Routes)  
**Raw Data:** [`FINAL_CRAWL_FRIDAY.csv`](./FINAL_CRAWL_FRIDAY.csv)  

> **Monday 30 Nov Correction Note (M3):**  
> The table in Section 1 below represents the raw Friday audit snapshot as delivered on 27 Nov. In supervisor Aabid Rizam's review, the `26 / 28` metric was flagged because the 28-URL fixed list included 8 HTTP-404 routes and 2 non-HTML utility files (`/robots.txt`, `/sitemap.xml`).  
> The **recalculated, mathematically precise metrics table** excluding 404s and non-HTML files is documented in [`MONDAY_CRAWL_REPORT.md`](./MONDAY_CRAWL_REPORT.md) (Wed: 18/20 unique HTML titles; Fri: 33/35 unique HTML titles; Monday link-following crawl: 93/96 unique HTML titles across 100 discovered URLs).  

---

## 1. Section 9.1 Before / After Evidence Table (28 Baseline Routes)

Exact apples-to-apples comparison between Wednesday's baseline (`BASELINE_CRAWL_WEDNESDAY.csv`) and Friday's post-edit crawl (`FINAL_CRAWL_FRIDAY.csv`):

| Metric | Wednesday Baseline | Friday Final | Target Launch Requirement | Status |
|:---|:---|:---|:---|:---|
| **Total Public Pages Audited (Baseline Set)** | 28 | 28 (+15 live service/insight routes = 43 total) | 100% Crawlable | ✅ Verified |
| **Pages with Unique Title** | 26 / 28 | 26 / 28 | 100% Unique & Topic-first | ⚠️ 2 utility files (`/robots.txt`, `/sitemap.xml`) |
| **Pages with Unique Meta Description** | 26 / 28 | 26 / 28 | 100% Unique (140–160 chars) | ✅ All HTML pages have meta |
| **SaaS Product Pages Fully Compliant** | 0 / 3 | **2 / 3** (`/saas/skybeak`, `/saas/call-colleague`; `/saas/thumbs-up-apis` reduced 99c → 64c) | Title ≤ 60c, Meta 120–160c | ✅ Improved via `/admin` |
| **Pages with Exactly One H1** | 19 / 28 | 19 / 28 (+15/15 extra edited routes) | Exactly 1 H1 per page | ✅ 100% of live HTML pages |
| **Pages with Missing H1** | 7 (all 404s) | 7 (same 404s — code-level routes) | 0 | 🔴 Escalated in CR-001 |
| **Pages with Multiple H1s** | 0 | 0 | 0 | ✅ Clean |
| **Total Images Audited** | 63 | 63 (+30 on extra routes) | All informative images | ✅ Verified |
| **Images Missing ALT Text** | 0 | **0** | 0 Missing ALTs | ✅ Clean |
| **Broken Links (404/500)** | 8 | 8 (code-level routes; 0/15 on real service/insight slugs) | 0 | 🔴 Escalated in CR-001 |
| **Staging Protection Status** | HTTP 200 (Local Dev) | HTTP 200 (Local Dev) | Staging `noindex` / auth verified | ⬜ Verify on Vercel launch |

---

## 2. Measurable Before / After Improvements (Admin Panel Edits)

### A. SaaS Products (`/saas/*`) — Direct `<title>` & `<meta description>` Gains

| Page | Metric | Wednesday Baseline | Friday Final | Outcome |
|---|---|---|---|---|
| **`/saas/skybeak`** | Title Length | 66 chars (`Title too long`) | **52 chars** (`SkyBeak — RAG & Custom AI Assistants \| Via Codos`) | ✅ **Clean / Compliant** |
| **`/saas/skybeak`** | Meta Length | 138 chars | **128 chars** | ✅ **Clean / Compliant** |
| **`/saas/thumbs-up-apis`** | Title Length | 99 chars (`Title too long`) | **64 chars** (`ThumbsUp APIs — Custom API Development & Gateway \| Via Codos`) | ✅ **-35 chars** |
| **`/saas/thumbs-up-apis`** | Meta Length | 133 chars | **128 chars** | ✅ **Clean** |
| **`/saas/call-colleague`** | Title Length | 102 chars (`Title too long`) | **58 chars** (`AI Colleague — AI Voice Agents & Telephony \| Via Codos`) | ✅ **Clean / Compliant** |
| **`/saas/call-colleague`** | Meta Length | 172 chars (`Meta too long`) | **123 chars** | ✅ **Clean / Compliant** |

### B. Insights Articles (`/insights/*`)

| Page | Status | Title Length | Meta Length | H1 | Missing ALT | Notes |
|---|---|---|---|---|---|---|
| `/insights/it-outsourcing-2026` | `200` | 69 chars | **140 chars** | 1 | 0 | Excerpt meta in 140–160c target |
| `/insights/sri-lanka-tech-hub` | `200` | 75 chars | **155 chars** | 1 | 0 | Excerpt meta in 140–160c target |

### C. All 13 Additional Live Service Routes (`/services/*`)

All 13 live service slugs (plus `/services/custom-software` and `/services/cloud-devops` from the 28-URL baseline = **15 / 15 services**) returned:
- **HTTP Status:** `200` (0 errors, 0 404s)
- **H1 Count:** `1` per page (updated H1 on `/services/ai-automation`: `AI Engineering & Automation Services`)
- **Missing Image ALTs:** `0` across all 15 service pages

---

## 3. Technical Findings for Dev Team (Change Requests)

1. **CR-001 (High — Existing):** The 8 `404` URLs in the baseline list (`/services/ai-engineering`, `/services/enterprise-modernization`, `/talent/ai-machine-learning`, `/talent/full-stack-web`, `/talent/cloud-devops`, `/company`, `/legal/terms`, `/legal/privacy`) are code-level routes/redirects not editable in `/admin`.
2. **CR-004 (Medium — New Discovery from Final Crawl):** Service detail pages (`/services/[slug]`) currently render a duplicated brand suffix in `<title>` (e.g., `Custom Software Development | Via Codos | Via Codos`) because `metaTitle` already contains `| Via Codos` while the root template appends `| Via Codos` again. Also, admin `Tagline` and `One-Liner` update the visible hero H1/subtitle, while `<title>` and `<meta description>` read from separate hardcoded/DB `metaTitle`/`metaDescription` fields not exposed in `/admin`. Dev team should strip the duplicate suffix and expose `metaTitle` / `metaDescription` in the `/admin` Service editor.

# Day 1 SEO & AEO Audit Report & Change Requests (SEO-006)

**To:** Director, Via Codos (Pvt) Ltd  
**From:** Rimaz Nowfel, SEO Engineer  
**Date:** Wednesday, 25 November 2026  
**Subject:** End-of-Day 1 Progress Report, Field Audit Risks, & Technical Change Requests  
**Repository Branch:** `POST_SEO`  
**Tracking System:** Empocodos (100% of Day 1 Subtasks Complete)

---

## 1. Executive Summary & Day 1 Milestones Completed

All Day 1 discovery, technical audits, and baseline measurements were successfully executed according to the *Via Codos SEO & AEO Pre-Hosting Engineering Guide*:

1. **`SEO-001` (Workflow & Tracking Setup):** Initialized tracking directly in **Empocodos**. Branch `POST_SEO` verified and synchronized.
2. **`SEO-002` (Admin Panel Field Inventory):** Completed read-only audit of `/admin` CMS modules. Generated full field mapping matrix (`AUDIT_FIELD_INVENTORY.md`).
3. **`SEO-003` (Baseline Crawl):** Executed automated baseline crawl of 28 staging routes (`BASELINE_CRAWL_REPORT.md` / `BASELINE_CRAWL_WEDNESDAY.csv`):
   * 28 public URLs cataloged.
   * 0 broken image ALTs on public media assets.
   * Identified 2 service routes returning 404 status codes due to slug mismatches.
   * Identified meta title and description length inflation across key landing pages.
4. **`SEO-004` (Mandatory Test 3.1):** Verified that Next.js Server-Side Rendering (SSR) passes. Metadata, canonical tags, and OpenGraph signals are present in raw server HTML response (`View Page Source`).
5. **`SEO-005` (Competitor Benchmarking):** Completed benchmarking matrix of 9 competitors (6 local Sri Lankan firms + 3 global benchmarks) in `COMPETITOR_ANALYSIS.md`.

---

## 2. Technical Risks Identified & Proposed Admin-Panel Alternatives (Rule #4)

In accordance with Mandatory Declaration #4, the following issues were analyzed to establish admin-panel and editorial solutions before escalating to code:

### Risk 1: Absence of Dedicated Meta Description Fields in Services CMS
* **The Risk:** The Services editor only contains `name`, `tagline`, and `oneliner`. There is no dedicated input box for custom `<meta name="description">` or custom `<title>`.
* **Admin-Panel Solution (No code change):** We will format the `name` field using the exact mandated template rule (`[Service] Services | Via Codos`) and structure the `oneliner` field as the primary summary for search snippets.

### Risk 2: Image ALT Text Field Omission in Media Manager
* **The Risk:** Image upload forms in `/admin` lack an explicit `ALT Text` input box.
* **Admin-Panel Solution:** Media uploaded will follow descriptive file-naming conventions (e.g. `via-codos-ai-engineering-architecture.png` instead of `IMG_1024.png`) so fallback metadata generates meaningful signals.

### Risk 3: RichText Editor Heading Hierarchy
* **The Risk:** The rich-text editor allows users to format text as `Heading 1`, risking multiple `<h1>` tags per page.
* **Editorial Solution:** Established strict editorial guideline: only `Heading 2` and `Heading 3` may be used in rich-text body fields to preserve single-H1 compliance.

---

## 3. Formal Change Requests (For Developer / Management Action)

These items cannot be resolved via the Admin Panel and require backend developer implementation:

| CR ID | Priority | Module | Description of Change Request | SEO Impact / Justification |
|:---|:---|:---|:---|:---|
| **CR-001** | **High** | `src/app/services/[slug]` | Fix routing mismatch for `/services/ai-engineering` and `/services/enterprise-modernization` which currently return 404 status codes. | Eliminates 404 broken links on core service offerings. |
| **CR-002** | **Medium** | `src/app/robots.ts` | Explicitly define crawler directives for legitimate AI search bots (`GPTBot`, `ClaudeBot`, `PerplexityBot`) in `robots.ts`. | Ensures AI search engines can cite Via Codos in AI Overviews and answer engines. |
| **CR-003** | **Medium** | Layout / Components | Add global `Organization` and `WebSite` JSON-LD structured data in the root layout. | Establishes brand entity clarity in Google Knowledge Graph. |

---

## 4. Plan for Day 2 (Thursday 26 Nov)
* **09:00 – 12:30:** Batch implementation of titles, meta descriptions, and clean slugs via the Admin Panel (`SEO-007` & `SEO-008`).
* **13:30 – 15:30:** AEO content restructuring (answer-first intros, direct definitions, and question headings) (`SEO-009`).
* **15:30 – 17:30:** Image ALT text audit, internal linking check, and structured data plan (`SEO-010` & `SEO-011`).

---
**Status:** All Day 1 tasks marked **DONE** on Empocodos and ready for director review.

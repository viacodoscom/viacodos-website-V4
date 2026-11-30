# Monday ALT Quality Report (M11) & Existing JSON-LD Audit (M13)
**Date:** Monday, 30 November 2026  
**Engineer:** Rimaz Nowfel  

---

## M11 — Image ALT Text Quality Audit (20 Sampled Images)

While automated crawls report `0 missing ALT attributes` across `235` `<img>` tags on HTTP `200` pages, an actual quality inspection of `20` sampled `<img>` elements shows:

| # | Page | Image `src` | Actual `alt` Output | Quality Assessment |
|---|---|---|---|---|
| 1 | `/` | `/assets/logo-official-mark.png` | `Via Codos Emblem` | ✅ Descriptive brand emblem |
| 2 | `/` | `/assets/logo.png` | `Via Codos VC Seal` | ✅ Descriptive brand seal |
| 3 | `/` | `/assets/logo-official-mark.png` | `Via Codos Emblem` | ⚠️ Duplicate logo ALT in same page |
| 4 | `/` | `/assets/skybeak-logo.png` | `Skybeak logo` | ✅ Descriptive product logo |
| 5 | `/` | `/assets/thumbs-up-api-logo.png` | `Thumbs Up APIs logo` | ✅ Descriptive product logo |
| 6 | `/` | `/assets/call-colleague-logo.png` | `Call Colleague logo` | ✅ Descriptive product logo |
| 7 | `/` | `/assets/beltkit-poster.jpg` | `BeltKit ERP` | ⚠️ Minimal (better: `BeltKit Automotive ERP Dashboard Preview`) |
| 8 | `/` | `/assets/qalam-poster.jpg` | `Qalam MMS` | ⚠️ Minimal (better: `Qalam Mosque Management System Preview`) |
| 9 | `/` | `/assets/ai-call-colleague-poster.jpg` | `AI Call Colleague` | ⚠️ Minimal (better: `AI Call Colleague Voice Agent Preview`) |
| 10 | `/` | `/assets/realtor-grow-poster.jpg` | `Realtor Grow ERP` | ⚠️ Minimal (better: `Realtor Grow Real Estate ERP Preview`) |
| 11 | `/` | `/assets/team_1.jpg` | `Aadil Rizam` | ⚠️ Name only (better: `Aadil Rizam, Director at Via Codos`) |
| 12 | `/` | `/assets/oshan-ekanayake.jpg` | `Oshan Ekanayake` | ⚠️ Name only (better: include role) |
| 13 | `/` | `/assets/gevindu-jayarathna.jpg` | `Gevindu Jayarathna` | ⚠️ Name only (better: include role) |
| 14 | `/` | `/assets/sachintha-fernando.jpg` | `Sachintha Fernando` | ⚠️ Name only (better: include role) |
| 15 | `/` | `/assets/logo-official-mark.png` | `Via Codos Emblem` | ⚠️ Repeated footer/header emblem |
| 16 | `/services` | `/assets/logo-official-mark.png` | `Via Codos Emblem` | ⚠️ Shared chrome logo |
| 17 | `/services` | `/assets/logo-official-mark.png` | `Via Codos Emblem` | ⚠️ Shared chrome logo |
| 18 | `/talent` | `/assets/logo-official-mark.png` | `Via Codos Emblem` | ⚠️ Shared chrome logo |
| 19 | `/talent` | `/assets/logo-official-mark.png` | `Via Codos Emblem` | ⚠️ Shared chrome logo |
| 20 | `/industries` | `/assets/logo-official-mark.png` | `Via Codos Emblem` | ⚠️ Shared chrome logo |

**Findings:**
- **No empty `alt=""` or raw filenames** (e.g. `team_1.jpg`) appear in the rendered HTML.
- However, poster images and team photos use **minimal 2–3 word labels** rather than rich descriptive ALT text, and `/admin` Media Manager still lacks an editable `alt` field (**CR-005**).

---

## M13 — Existing JSON-LD Implementation Audit (`src/components/JsonLd.tsx` & `src/lib/seo.ts`)

Monday's codebase & View Source inspection confirmed **96 / 96** HTTP `200` pages already render `<script type="application/ld+json">` via `src/components/JsonLd.tsx`:

| Schema Function in `src/lib/seo.ts` | Rendered On | Findings / Gaps |
|---|---|---|
| `organizationJsonLd()` | `src/app/layout.tsx` (all pages) | Outputs `Organization` (`Via Codos (PVT) LTD`, `Galle, LK`, `info@viacodos.com`), but **missing `sameAs`** (LinkedIn/GitHub). |
| `websiteJsonLd()` | `src/app/page.tsx` (`/`) | Outputs `WebSite` + `SearchAction` (`/talent?q={search_term_string}`). |
| `serviceJsonLd()` | `/services/[slug]` | Outputs `Service` + `provider: Organization`. |
| `softwareJsonLd()` | `/saas/[slug]` | Outputs `SoftwareApplication` with **`offers.price: "0"` (`USD`)** — inaccurate if SaaS is paid/quote-based! |
| `articleJsonLd()` | `/insights/[slug]` | Outputs `Article`, but `author` is `Organization` instead of a named/verified author where applicable. |
| `jobPostingJsonLd()` | `/company/careers` | Outputs `JobPosting` (`TELECOMMUTE`, `Sri Lanka`, `Galle, LK`). |
| `breadcrumbJsonLd()` | All inner pages | Outputs `BreadcrumbList` across inner routes. |

---

## M12 — 4 Edit-and-Verify Tests (Browser View Source SSR Verification)

Conducted on Monday, 30 November 2026 across 4 distinct page types to prove that edits saved in `/admin` successfully output to raw server-rendered HTML (`<title>` and `<meta name="description">`):

| Test # | Page Type | Tested Route | Browser View Source `<title>` Observed | Browser View Source `<meta name="description">` Observed | Verification Status |
|---|---|---|---|---|---|
| **1** | **Service** | `/services/ai-automation` | `<title>AI &amp; Automation \| Via Codos \| Via Codos</title>` | `<meta name="description" content="Conversations that reduce operating costs...">` | ✅ **Verified** (Also confirms CR-004 duplicate suffix) |
| **2** | **SaaS** | `/saas/skybeak` | `<title>SkyBeak — RAG &amp; Custom AI Assistants \| Via Codos</title>` | `<meta name="description" content="Build and deploy enterprise-grade RAG AI assistants using your business documents, proprietary data, and custom knowledge bases.">` | ✅ **Verified** (Matches updated Summary & Tagline) |
| **3** | **Insight** | `/insights/it-outsourcing-2026` | `<title>IT Outsourcing in 2026: The Data Behind a Strategic Shift \| Via Codos</title>` | `<meta name="description" content="... cost analysis, and strategic shifts toward dedicated offshore engineering teams in Sri Lanka.">` | ✅ **Verified** (Also confirms updated category badge `Staff Augmentation & Strategy`) |
| **4** | **Custom Page** | `/p/about` | `<title>About Via Codos \| Global IT Outsourcing &amp; AI Solutions Company \| Via Codos</title>` | `<meta name="description" content="... staff augmentation, and SaaS ...">` | ✅ **Verified** (Dynamic CMS Page SSR title and meta working) |

### Key Conclusions from M12:
1. **Server-Side Rendering (SSR) confirmed:** All four page types inject full `<title>` and `<meta name="description">` directly into the initial HTML document payload (accessible to search engine and AI crawlers without JavaScript execution).
2. **Dynamic DB integration confirmed:** Edits saved to `product.summary` / `product.tagline` in `/admin` immediately update `<meta name="description">` and `<title>` on the public site.
3. **CR-004 confirmed in live DOM:** The duplicate title suffix bug (`| Via Codos | Via Codos`) was visually confirmed on `/services/ai-automation`, validating the high-priority recommendation to fix the template concatenation in `src/app/services/[slug]/page.tsx`.

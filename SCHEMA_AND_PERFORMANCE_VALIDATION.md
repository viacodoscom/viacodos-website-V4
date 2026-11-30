# Schema & Performance Validation Report (SEO-013 / M14)
**Date:** Friday, 27 November 2026 → Updated Monday, 30 November 2026  
**Engineer:** Rimaz Nowfel  
**Environment:** Local Staging (`http://localhost:3000`) — Lighthouse CLI v12 (Chromium headless)  
**Branch:** `POST_SEO` — `github.com/viacodos/viacodos-website-V4`

---

## 1. Structured Data (JSON-LD) Validation Status

> **Monday Correction Note (M13):** JSON-LD is already implemented in code — not via admin. Source: `src/components/JsonLd.tsx` + `src/lib/seo.ts`. All 96 HTTP-200 public pages render at least one JSON-LD block. The original Day 3 entry below is updated to reflect this.

| Check | Result | Notes |
|---|---|---|
| **JSON-LD Already in Code** | ✅ Confirmed | `organizationJsonLd()`, `websiteJsonLd()`, `serviceJsonLd()`, `softwareJsonLd()`, `articleJsonLd()`, `breadcrumbJsonLd()`, `jobPostingJsonLd()` — all implemented in `src/lib/seo.ts` |
| **Organization schema** | ✅ Present — `sameAs` missing | `sameAs` array requires LinkedIn + GitHub URLs from management. Logged as action in `MONDAY_ALT_AND_VERIFICATION.md` |
| **SoftwareApplication schema** | ⚠️ Bug present | `softwareJsonLd()` outputs `offers.price: "0", priceCurrency: "USD"` — inaccurate for quote-based pricing. See CR-005 below. |
| **BreadcrumbList** | ✅ Present | Rendered on all inner pages |
| **Article schema** | ✅ Present | `author` is `Organization` (acceptable; already implemented) |
| **JobPosting schema** | ✅ Present | On `/company/careers` |
| **FAQPage schema** | ⚠️ Removed from plan | No visible FAQ blocks in page HTML. Cannot implement without confirmed FAQ content. See updated `STRUCTURED_DATA_PLAN.md`. |
| **Admin Panel JSON-LD Injection** | ✅ Not needed | JSON-LD is code-level, not admin-level. CR-003 revised: dev team to fix `softwareJsonLd` + add `sameAs` to Organization |
| **Google Rich Results Test** | ⏳ Pending Public URL | Cannot run on `localhost:3000`. Must run on `https://viacodos.com` after launch. See `LAUNCH_DAY_CHECKLIST.md` |

---

## 2. Core Web Vitals — Local Lighthouse Audit Results (M14)

### 2.1 Test Methodology

- **Tool:** Lighthouse CLI v12 — `lighthouse http://localhost:3000/[path] --output=json --preset=desktop`
- **Mode:** Desktop (simulated) — local dev server (`npm run dev`)
- **Date:** Monday, 30 November 2026
- **Important caveat:** All results are from a **local development build** (`NODE_ENV=development`). Development mode includes unminified JS, React DevTools, HMR runtime, and unoptimised bundles. **TBT (Total Blocking Time) in dev mode is structurally inflated by 10–30× vs. a production build.** These numbers must not be used as final CWV data. Production PageSpeed Insights must be run after deployment to `https://viacodos.com`.

---

### 2.2 Results Table

| Page | URL Tested | Perf Score | LCP | CLS | TBT | LCP Status | CLS Status | TBT Status |
|---|---|---|---|---|---|---|---|---|
| **Home** | `/` | **71** | **2.8s** | 0.00 | 1,160ms | ❌ Fails (<2.5s target) | ✅ Pass | ❌ High (dev mode) |
| **Service** | `/services/ai-automation` | **72** | 0.9s | 0.00 | 2,050ms | ✅ Pass | ✅ Pass | ❌ High (dev mode) |
| **SaaS** | `/saas/skybeak` | **73** | 0.9s | 0.00 | 1,770ms | ✅ Pass | ✅ Pass | ❌ High (dev mode) |
| **Article** | `/insights/it-outsourcing-2026` | **72** | 0.9s | 0.00 | 1,980ms | ✅ Pass | ✅ Pass | ❌ High (dev mode) |

**Targets:** LCP < 2.5s · INP < 200ms · CLS < 0.1

---

### 2.3 Key Findings

**CLS — All Pass ✅**  
CLS = 0.00 on all 4 pages. All 63+ audited images have explicit width/height attributes and ALT text. No layout shift detected. This confirms the image implementation is correct.

**LCP — Home fails ❌**  
Home page LCP = 2.8s (target < 2.5s). The home hero section likely contains a large above-the-fold image or heading that is not preloaded. Inner pages (service, SaaS, article) all pass at 0.9s.

**TBT — All High (dev mode artefact) ⚠️**  
TBT ranges from 1,160ms to 2,050ms. This is consistent with Next.js development mode overhead — the React runtime, HMR client, and unminified bundles all contribute to main-thread blocking that disappears in a production build. **These TBT values are not representative of real user experience.** A production Lighthouse run is expected to show TBT < 300ms on most pages.

**INP — Not directly measurable via Lighthouse CLI**  
INP requires real user interaction. It will be measured via Google Search Console CrUX data after launch, or via Lighthouse lab INP simulation in a production build.

---

### 2.4 Top Performance Opportunities (from Lighthouse audit)

| Opportunity | Affects | Estimated Saving | Recommendation |
|---|---|---|---|
| **Eliminate render-blocking resources** | All pages | High (dev mode) | Production `next build` removes most render-blocking JS via code splitting |
| **Reduce unused JavaScript** | All pages | High (dev mode) | Next.js 15 App Router lazy-loads by default in production; dev mode includes full bundles |
| **Preload hero LCP image** | Home (`/`) | ~0.3–0.5s LCP reduction | Add `<link rel="preload" as="image">` for the home hero image. **Logged as CR-007 (Priority: High)** |
| **Serve images in next-gen formats** | All pages | Medium | Confirm `next/image` is used for all hero images; `next/image` auto-converts to WebP in production |
| **Minimise main-thread work** | All pages | Low in production | Will resolve naturally with production build; re-audit after deployment |

---

### 2.5 Change Request Logged (M14)

**CR-007 — Home Page LCP Fix (High Priority)**

| Field | Value |
|---|---|
| **CR ID** | CR-007 |
| **Priority** | 🔴 High |
| **Issue** | Home page LCP = 2.8s (target < 2.5s) in local Lighthouse audit |
| **Root Cause** | Hero image or heading not preloaded; large initial JS payload in dev mode |
| **Recommendation 1** | Add `<link rel="preload" as="image" href="[hero-image-src]">` to `src/app/page.tsx` or root layout |
| **Recommendation 2** | Confirm hero uses `next/image` with `priority` prop for LCP element |
| **Recommendation 3** | Run production Lighthouse after `next build` + deploy to confirm real LCP |
| **Verification** | Google PageSpeed Insights (Mobile + Desktop) on `https://viacodos.com` after launch |

---

## 3. Launch-Day Verification Checklist (CWV & Schema)

| Check | Tool | URL |
|---|---|---|
| Core Web Vitals (Mobile) | PageSpeed Insights | `https://pagespeed.web.dev/` → test `https://viacodos.com` |
| Core Web Vitals (Mobile) | PageSpeed Insights | Test `https://viacodos.com/services/ai-automation` |
| Core Web Vitals (Mobile) | PageSpeed Insights | Test `https://viacodos.com/saas/skybeak` |
| Core Web Vitals (Mobile) | PageSpeed Insights | Test `https://viacodos.com/insights/it-outsourcing-2026` |
| Organization schema | Google Rich Results Test | `https://search.google.com/test/rich-results` |
| Article schema | Google Rich Results Test | Test an Insights article URL |
| BreadcrumbList | Google Rich Results Test | Test any inner page |
| Sitemap | Direct URL | `https://viacodos.com/sitemap.xml` → confirm HTTP 200, no 307 URLs |
| robots.txt | Direct URL | `https://viacodos.com/robots.txt` → confirm AI bot entries present |
| HTTPS canonical | Manual | View Source on any page → confirm `<link rel="canonical" href="https://viacodos.com/...">` |

---

## 4. Environment Variable Reminder (CR — Launch Day)

| Variable | Value (Production) | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://viacodos.com` | Used in canonical URLs, sitemap, JSON-LD `@id` |
| `ALLOW_INDEXING` | `true` | Unlocks production `robots.ts` to allow crawlers |
| `NODE_ENV` | `production` | Set by `next build` automatically — enables all production optimisations |

---

*Report prepared by Rimaz Nowfel — Via Codos SEO Engineer*  
*Day 3 deliverable + Monday M14 Correction | Pre-Hosting SEO & AEO Readiness Audit*

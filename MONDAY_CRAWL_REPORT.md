# Monday Link-Following Crawl, Corrected Counts & Indexation Audit (M2–M6)
**Date:** Monday, 30 November 2026  
**Engineer:** Rimaz Nowfel  
**Exact Environment Crawled:** `http://localhost:3000` (Next.js 15 Local Staging)  
**Raw Export:** [`MONDAY_CRAWL.csv`](./MONDAY_CRAWL.csv)  

---

## M2 — Real Link-Following Crawl Methodology & Scope

Unlike Wednesday and Friday (which used fixed URL lists of 28 and 43 URLs), Monday's crawl started at `http://localhost:3000/`, recursively followed **every internal `<a href>` link**, and fetched **every `<loc>` entry in `/sitemap.xml`**, recording status, title, meta description, H1 count, canonical, robots meta, image/ALT counts, and **inlinks** (`Inlinks Count` + `Inlinks Sample`) for every URL.

- **Total HTML URLs Discovered:** **100** (utility files `/robots.txt` and `/sitemap.xml` excluded from page counts)
- **Sitemap Entries (`/sitemap.xml`):** **91**
- **HTTP 200 HTML Pages:** **96**
- **HTTP 307 Redirects:** **4** (`/case-studies`, `/staff-augmentation/request`, `/portal`, `/admin`)
- **HTTP 404 / 500 Broken Links:** **0**

---

## M3 — Corrected Metrics Comparison Table (Wednesday / Friday / Monday)

**Counting Formula:**
- `Total HTML URLs` = `Crawled URLs - Utility Files (/robots.txt, /sitemap.xml)`
- `Status 200 Pages`, `3xx Redirects`, and `404/500 Broken` are counted **separately**
- `Unique Titles` / `Unique Descriptions` / `One H1` / `Images` are measured across **Status 200 HTML pages only** (excluding 404 error fallbacks and redirects)

| Metric | Wednesday (Fixed List) | Friday (Fixed List) | Monday (Real Link Crawl) | Target |
|:---|:---|:---|:---|:---|
| **Utility Files Excluded** | 2 (`/robots.txt`, `/sitemap.xml`) | 2 (`/robots.txt`, `/sitemap.xml`) | 2 (`/robots.txt`, `/sitemap.xml`) | Excluded from page counts |
| **Total HTML URLs Audited** | 26 | 41 | **100** | 100% linked & sitemap |
| **Status 200 HTML Pages** | 18 | 33 | **96** | All public pages = 200 |
| **Status 3xx Redirects** | 0 | 0 | **4** (`/case-studies`, `/staff-augmentation/request`, `/portal`, `/admin`) | Expected auth/route redirects |
| **Broken Links (404 / 500)** | 8 *(unlinked test URLs)* | 8 *(unlinked test URLs)* | **0** | 0 |
| **Unique Titles (among 200 pages)** | 18 / 18 | 33 / 33 | **92 / 96** *(93 distinct; 4 `/codos-console` query URLs share 1 title)* | 100% Unique |
| **Unique Meta Descriptions (200 pages)** | 18 / 18 | 33 / 33 | **92 / 96** *(93 distinct; 4 `/codos-console` query URLs share 1 meta)* | 100% Unique (140–160c) |
| **Pages with Exactly One H1 (200 pages)** | 18 / 18 | 33 / 33 | **96 / 96** | 100% |
| **Pages with Missing H1 (200 pages)** | 0 | 0 | **0** | 0 |
| **Total Images Audited (200 pages)** | 63 | 93 | **235** | — |
| **Images Missing ALT (200 pages)** | 0 | 0 | **0** *(see M11 for ALT quality)* | 0 Missing |

> **Why Wednesday's `"26/28"` was wrong:** Wednesday counted `/robots.txt` and `/sitemap.xml` in the `28` total, and `7` of the `8` 404 pages inherited the homepage fallback `<title>`, creating duplicate titles that were falsely counted as unique. Counting HTML `200` pages separately gives `18/18` (Wed), `33/33` (Fri), and `92/96` truly unique titles (Mon).

---

## M4 — Root Cause & Decision for Each of the 8 Wednesday/Friday 404 URLs

Monday's real link-following crawl + codebase inspection (`src/` and `prisma/seed.ts`) proved **0 of the 8 URLs are linked anywhere in navigation, footer, sitemap, or page content**. All 8 were guessed/unlinked test URLs from the initial fixed list; the real application uses different slugs:

| # | Tested 404 URL | Linked from Nav / Footer / Sitemap / Content? | Actual Working Route in App | Decision | CR-001 Action |
|---|---|---|---|---|---|
| 1 | `/services/ai-engineering` | **No** (`0` inlinks) | `/services/ai-automation` (200) | **Ignore** *(or 301 redirect only if legacy backlinks exist)* | Update CR-001: unlinked test URL; optional 301 to `/services/ai-automation` |
| 2 | `/services/enterprise-modernization` | **No** (`0` inlinks) | `/services/erp-development` & `/services/custom-software` (200) | **Ignore** | Unlinked test URL; no broken link on site |
| 3 | `/talent/ai-machine-learning` | **No** (`0` inlinks) | `/talent/ai-ml` (200) | **Ignore** | Unlinked test URL; real slug is `/talent/ai-ml` |
| 4 | `/talent/full-stack-web` | **No** (`0` inlinks) | `/talent/software-engineering` (200) | **Ignore** | Unlinked test URL; real slug is `/talent/software-engineering` |
| 5 | `/talent/cloud-devops` | **No** (`0` inlinks) | `/talent/devops-cloud` (200) | **Ignore** | Unlinked test URL; real slug is `/talent/devops-cloud` |
| 6 | `/company` | **No** (`0` inlinks) | `/company/about`, `/company/team`, `/company/careers` (200) | **Redirect or Ignore** | Optional `301 /company` → `/company/about` |
| 7 | `/legal/terms` | **No** (`0` inlinks) | `/legal/terms-and-conditions` & `/legal/terms-of-service` (200) | **Verify / Redirect** | Footer links to `/legal/terms-and-conditions` (200); see M5 |
| 8 | `/legal/privacy` | **No** (`0` inlinks) | `/legal/privacy-policy` (200) | **Verify / Redirect** | Footer links to `/legal/privacy-policy` (200); see M5 |

---

## M5 — Terms & Privacy Decision

- **Fact Check:** Both `/legal/privacy-policy` (`200`) and `/legal/terms-and-conditions` (`200`) **already exist**, are seeded in `LegalDocument`, appear in `/sitemap.xml`, and are linked from the footer (`FOOTER_LEGAL` in `prisma/seed.ts`). Admin Custom Pages (`/p/[slug]`) are not needed because the dedicated Legal CMS (`/legal/[slug]`) already hosts them.
- **Decision:** Keep and verify management-approved legal text on `/legal/privacy-policy` and `/legal/terms-and-conditions` before launch (do **not** write legal text as SEO). Optionally add `301` redirects from `/legal/terms` → `/legal/terms-and-conditions` and `/legal/privacy` → `/legal/privacy-policy` in **CR-001** in case users type short URLs.

---

## M6 — `robots.txt`, `sitemap.xml`, and Private Routes Inspection

### 1. Current `/robots.txt` Output (`http://localhost:3000/robots.txt`)
```text
User-Agent: *
Allow: /
Disallow: /api/
Disallow: /admin
Disallow: /admin/
Disallow: /portal
Disallow: /portal/
Disallow: /engineer
Disallow: /engineer/
Disallow: /management
Disallow: /management/
Disallow: /meeting/
Disallow: /interview/
Disallow: /sign/

Host: http://localhost:3000
Sitemap: http://localhost:3000/sitemap.xml
```

### 2. Current `/sitemap.xml` Non-200 URLs (`91` total entries)
| Sitemap URL | Status | Cause | Recommended Action |
|---|---|---|---|
| `/case-studies` | `307` | Redirects to `/portfolio` | Replace with `/portfolio` or remove `/case-studies` from `src/app/sitemap.ts` |
| `/staff-augmentation/request` | `307` | Redirects (auth/flow redirect) | Remove `307` URL from `sitemap.ts` or serve `200` if intended as public landing page |

*(All other `89 / 91` sitemap URLs returned HTTP `200`.)*

### 3. Private / Auth / Portal Routes Verification
| Route | HTTP Status | Redirect Target | `X-Robots-Tag` Header | `<meta name="robots">` | Protected? |
|---|---|---|---|---|---|
| `/admin` | `307` | `/admin/login` | `noindex, nofollow` | `noindex, nofollow, nocache` | ✅ Auth + `noindex` |
| `/portal` | `307` | `/portal/login` | *(empty)* | `noindex, nofollow, nocache` | ✅ Auth + `noindex` |
| `/engineer` | `307` | `/engineer/login` | *(empty)* | `noindex, nofollow, nocache` | ✅ Auth + `noindex` |
| `/management` | `307` | `/admin/login` | *(empty)* | `noindex, nofollow, nocache` | ✅ Auth + `noindex` |
| `/api/admin/content` | `401` | — | `noindex, nofollow` | *(JSON API)* | ✅ `401` + `noindex` |
| `/codos-console` | `200` | — | *(empty)* | `index, follow` | Public product page |

# Schema & Performance Validation Report (SEO-013)
**Date:** Friday, 27 November 2026  
**Engineer:** Rimaz Nowfel  
**Environment:** Local Staging (`http://localhost:3000`)  

---

## 1. Structured Data (JSON-LD) Validation Status

| Check | Result | Notes |
|---|---|---|
| **Admin Panel JSON-LD Injection** | Not Supported | Confirmed in `AUDIT_FIELD_INVENTORY.md` — `/admin` has no JSON-LD field |
| **JSON-LD Specification Ready** | ✅ Complete | Full schema templates written in [`STRUCTURED_DATA_PLAN.md`](./STRUCTURED_DATA_PLAN.md) (`Organization`, `WebSite`, `Service`, `SoftwareApplication`, `Article`, `FAQPage`, `BreadcrumbList`) |
| **Developer Escalation** | Logged as **CR-003** | Dev team to inject schemas in `src/app/layout.tsx` and dynamic page templates |
| **Google Rich Results Test** | ⏳ Pending Public URL | Cannot run external Google Rich Results Test on `localhost:3000` (local-only). Must be executed immediately on launch day (`LAUNCH_DAY_CHECKLIST.md`) after CR-003 is deployed to `https://viacodos.com`. |

---

## 2. Core Web Vitals & Performance Readiness

Because Google PageSpeed Insights requires a publicly reachable URL (not `localhost:3000`), mobile Core Web Vitals targets are documented below for Launch-Day verification, alongside local SSR checks verified during crawl:

| Metric | Target Requirement | Local Staging Observation (`localhost:3000`) | Launch-Day Action |
|---|---|---|---|
| **SSR HTML Rendering (Test 3.1)** | Full `<title>`, `<meta>`, `<h1>` in raw HTML | ✅ Verified across all 43 crawled routes | Re-verify on `https://viacodos.com` |
| **LCP (Largest Contentful Paint)** | `< 2.5s` (Mobile) | Next.js 15 App Router + `optimizePackageImports` enabled | Run PageSpeed Insights (Mobile) on `/` and `/services/ai-automation` |
| **INP (Interaction to Next Paint)** | `< 200ms` (Mobile) | Server Components used for public pages | Verify on PageSpeed Insights after launch |
| **CLS (Cumulative Layout Shift)** | `< 0.1` (Mobile) | All 63+ audited images have explicit attributes & ALT text | Verify on PageSpeed Insights after launch |
| **HTTPS & Canonical URLs** | `https://viacodos.com/...` | Currently outputs `http://localhost:3000/...` locally | Set `NEXT_PUBLIC_SITE_URL=https://viacodos.com` in production |

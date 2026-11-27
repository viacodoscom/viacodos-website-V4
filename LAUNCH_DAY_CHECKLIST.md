# Launch-Day SEO Checklist & 30-Day Monitoring Plan (SEO-017)
**Date:** Friday, 27 November 2026  
**Engineer:** Rimaz Nowfel  
**Target Domain:** `https://viacodos.com` (Production)  

---

## Part 1: Pre-Launch / Go-Live Day Checklist

Complete every item in order on the day `viacodos.com` goes live:

### 1. Indexing & Environment Controls
- [ ] **Remove staging protection:** Disable Vercel password protection / staging `noindex` headers on the production domain.
- [ ] **Set `ALLOW_INDEXING=true` & `NEXT_PUBLIC_SITE_URL=https://viacodos.com`** in production environment variables.
- [ ] **Verify `robots.txt`:** Confirm `https://viacodos.com/robots.txt` allows public pages + AI bots (`GPTBot`, `OAI-SearchBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`) and blocks `/admin`, `/api`, `/portal`, `/codos-console` (CR-002).
- [ ] **Verify `noindex` on private routes:** Confirm `/admin`, `/portal`, login, and payment/billing routes return `noindex, nofollow`.

### 2. Technical SEO & Routing Verification
- [ ] **Fix 404 routes (CR-001):** Confirm `/services/ai-engineering` and `/services/enterprise-modernization` either redirect (`301`) or resolve with `200`, and `/company`, `/talent/*`, `/legal/*` either resolve or are removed from `sitemap.xml` / nav.
- [ ] **Verify HTTPS & WWW redirect:** Confirm `http://` and `www.viacodos.com` (or apex) `301`-redirect cleanly to one canonical host.
- [ ] **Check canonical tags:** View Source on `/`, `/services/*`, `/saas/*`, `/insights/*` to confirm `<link rel="canonical">` points to `https://viacodos.com/...` (not `localhost:3000`).
- [ ] **Verify `sitemap.xml`:** Confirm `https://viacodos.com/sitemap.xml` returns `200`, contains only `200`-status public URLs, and includes all 15 `/services/*`, 3 `/saas/*`, and 12 `/insights/*` URLs.

### 3. Search Console, Analytics & Rich Results
- [ ] **Google Search Console (GSC):** Verify domain ownership via DNS TXT record and submit `https://viacodos.com/sitemap.xml`.
- [ ] **Bing Webmaster Tools:** Import from GSC or verify domain and submit `sitemap.xml` (feeds ChatGPT/Copilot search index).
- [ ] **Analytics & Conversion Tracking:** Confirm Google Analytics 4 / Tag Manager and contact-form conversion events fire on production.
- [ ] **Rich Results Test (CR-003):** Run Google Rich Results Test on `/`, `/services/ai-automation`, `/saas/skybeak`, and `/insights/it-outsourcing-2026` once JSON-LD is deployed.
- [ ] **PageSpeed Insights (Mobile):** Run mobile Core Web Vitals test on `/` and `/services/ai-automation` — confirm **LCP < 2.5s**, **INP < 200ms**, **CLS < 0.1**.

---

## Part 2: 30-Day Post-Launch Monitoring Plan

| Window | Actions | Success Criteria |
|---|---|---|
| **Day 1–3** | Check GSC Coverage / Indexing & server logs for 404/500 errors | 0 server errors; sitemap processed without errors |
| **Day 7** | Check GSC indexed page count; run first live **AEO 25-question test** (`AEO_QUESTION_SET.md`) | Core pages (`/`, `/services`, `/saas`, `/insights`) indexed |
| **Day 14** | Review GSC Search Performance (impressions, clicks, CTR) & Core Web Vitals field data | Positive impression trend on Sri Lanka IT outsourcing & AI queries |
| **Day 30** | Re-run full 25-question AEO benchmark in ChatGPT, Perplexity, and Google AI Overviews; audit any new `/insights` articles | Brand & SaaS queries score ≥ 2; 0 broken links; all CRs verified closed |

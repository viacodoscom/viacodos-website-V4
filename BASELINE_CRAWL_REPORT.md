# Wednesday Baseline Site Crawl Report (SEO-003)
**Crawl Date:** 25 November 2026  
**Target:** Local Staging Environment (`http://localhost:3000`)  
**Total URLs Crawled:** 28  

---

## 1. Baseline Summary Metrics (Section 9.1 Table)

| Metric | Wednesday Baseline Value | Target Launch Requirement |
|:---|:---|:---|
| **Total Public Pages Audited** | 28 | 100% Crawlable |
| **Pages with Unique Title** | 26 / 28 | 100% Unique & Topic-first |
| **Pages with Unique Meta Description** | 26 / 28 | 100% Unique (140-160 chars) |
| **Pages with Exactly One H1** | 19 / 28 | Exactly 1 H1 per page |
| **Pages with Missing H1** | 7 | 0 |
| **Pages with Multiple H1s** | 0 | 0 |
| **Total Images Audited** | 63 | All informative images |
| **Images Missing ALT Text** | 0 | 0 Missing ALTs |
| **Broken Links (404/500)** | 8 | 0 |
| **Staging Protection Status** | HTTP 200 (Local Dev) | Staging noindex / auth verified |

---

## 2. Detailed Page Crawl Log

| Page Path | Status | Title Tag | H1 Count | Meta Description Status | Missing ALT | Notes / Issues |
|:---|:---|:---|:---|:---|:---|:---|
| `/` | `200` | "Via Codos (PVT) LTD | Enterprise IT..." | 1 | 175 chars | 0 | Title too long (75c); Meta too long (175c) |
| `/services` | `200` | "Enterprise IT Services &amp; Dedica..." | 1 | 175 chars | 0 | Title too long (69c); Meta too long (175c) |
| `/services/ai-engineering` | `404` | "Via Codos (PVT) LTD | Enterprise IT..." | 0 | 173 chars | 0 | Status 404; Title too long (75c); Meta too long (173c); Missing H1 |
| `/services/custom-software` | `200` | "Custom Software Development | Via C..." | 1 | 144 chars | 0 | Clean / Compliant |
| `/services/cloud-devops` | `200` | "Cloud Solutions &amp; DevOps | Via ..." | 1 | 104 chars | 0 | Clean / Compliant |
| `/services/enterprise-modernization` | `404` | "Via Codos (PVT) LTD | Enterprise IT..." | 0 | 173 chars | 0 | Status 404; Title too long (75c); Meta too long (173c); Missing H1 |
| `/saas` | `200` | "SaaS Products &amp; Vertical Platfo..." | 1 | 130 chars | 0 | Clean / Compliant |
| `/saas/skybeak` | `200` | "SkyBeak — Online RAG &amp; Custom A..." | 1 | 138 chars | 0 | Title too long (66c) |
| `/saas/thumbs-up-apis` | `200` | "ThumbsUp APIs — Custom API Developm..." | 1 | 133 chars | 0 | Title too long (99c) |
| `/saas/call-colleague` | `200` | "AI Colleague — AI-Powered Voice Ass..." | 1 | 172 chars | 0 | Title too long (102c); Meta too long (172c) |
| `/codos-console` | `200` | "Codos Console | Unified SaaS Produc..." | 1 | 117 chars | 0 | Clean / Compliant |
| `/talent` | `200` | "Talent Bench | Pre-Vetted Software,..." | 1 | 166 chars | 0 | Title too long (83c); Meta too long (166c) |
| `/talent/ai-machine-learning` | `404` | "Via Codos (PVT) LTD | Enterprise IT..." | 0 | 173 chars | 0 | Status 404; Title too long (75c); Meta too long (173c); Missing H1 |
| `/talent/full-stack-web` | `404` | "Via Codos (PVT) LTD | Enterprise IT..." | 0 | 173 chars | 0 | Status 404; Title too long (75c); Meta too long (173c); Missing H1 |
| `/talent/cloud-devops` | `404` | "Via Codos (PVT) LTD | Enterprise IT..." | 0 | 173 chars | 0 | Status 404; Title too long (75c); Meta too long (173c); Missing H1 |
| `/company` | `404` | "404: This page could not be found...." | 1 | 173 chars | 0 | Status 404; Meta too long (173c) |
| `/contact` | `200` | "Contact Us | Request Engineers &amp..." | 1 | 143 chars | 0 | Title too long (64c) |
| `/industries` | `200` | "Industries We Serve | Via Codos..." | 1 | 152 chars | 0 | Clean / Compliant |
| `/portfolio` | `200` | "Portfolio &amp; Case Studies | Via ..." | 1 | 134 chars | 0 | Clean / Compliant |
| `/insights` | `200` | "Insights &amp; Engineering Case Stu..." | 1 | 130 chars | 0 | Clean / Compliant |
| `/why/why-us` | `200` | "Why Via Codos | Top 1% Sri Lankan E..." | 1 | 150 chars | 0 | Title too long (64c) |
| `/why/our-promise` | `200` | "Our Promise | Transparent Pricing &..." | 1 | 154 chars | 0 | Title too long (70c) |
| `/why/how-we-work` | `200` | "How We Work | Remote-First Engineer..." | 1 | 161 chars | 0 | Meta too long (161c) |
| `/why/sri-lanka-advantage` | `200` | "The Sri Lanka Tech Advantage | Via ..." | 1 | 161 chars | 0 | Meta too long (161c) |
| `/legal/terms` | `404` | "Via Codos (PVT) LTD | Enterprise IT..." | 0 | 173 chars | 0 | Status 404; Title too long (75c); Meta too long (173c); Missing H1 |
| `/legal/privacy` | `404` | "Via Codos (PVT) LTD | Enterprise IT..." | 0 | 173 chars | 0 | Status 404; Title too long (75c); Meta too long (173c); Missing H1 |
| `/robots.txt` | `200` | "/robots.txt..." | 0 | *MISSING* | 0 | OK (Utility file) |
| `/sitemap.xml` | `200` | "/sitemap.xml..." | 0 | *MISSING* | 0 | OK (Utility file) |

---

## 3. Immediate Action Plan for Day 2 (Thursday):
1. **Title Optimization:** Batch-update all page titles in the admin panel to match the mandated `[Service] Services | Via Codos` and `[Product]: [What it does] | Via Codos` templates.
2. **Meta Descriptions:** Write human-oriented, 140–160 character descriptions for pages flagged as missing or short.
3. **Image ALTs:** Add descriptive ALT text across media assets.

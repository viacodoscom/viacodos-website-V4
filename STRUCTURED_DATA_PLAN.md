# SEO-011: Structured Data Plan (JSON-LD) — Via Codos

**Date:** 26 November 2026 → Updated Monday, 30 November 2026 (M17 Corrections)
**Engineer:** Rimaz Nowfel (SEO Engineer)  
**Deliverable:** Section 6.4 — Structured Data Plan for Developer Implementation (CR-003)  
**Branch:** `POST_SEO` — `github.com/viacodos/viacodos-website-V4`

---

> **Monday M17 Correction Notes:**
> 1. **FAQPage schema removed** — No visible FAQ blocks exist in current page HTML. Cannot implement without confirmed FAQ content blocks in the DOM. If management adds FAQ sections to service or SaaS pages in future, `FAQPage` can be re-added per the template below (Section 2.6, archived).
> 2. **SoftwareApplication `offers.price` corrected** — The existing `softwareJsonLd()` function in `src/lib/seo.ts` outputs `offers.price: "0", priceCurrency: "USD"`. This is inaccurate for quote-based products (SkyBeak, ThumbsUp APIs, AI Colleague have no listed pricing). Recommendation: remove `offers` block until management confirms pricing model, or replace with `offers.price: "Contact for pricing"`. Logged as **CR-005**.
> 3. **`Organization.sameAs` missing** — `organizationJsonLd()` does not include `sameAs`. LinkedIn URL and GitHub URL must be supplied by management and added to `src/lib/seo.ts`. Logged as management action item.
> 4. **JSON-LD already implemented in code** — All schemas below are already partially implemented via `src/components/JsonLd.tsx` + `src/lib/seo.ts`. CR-003 is revised: dev team to apply the specific fixes below, not implement from scratch.

---

## 1. Schema Implementation Matrix (Updated)

| Schema Type | Where to Inject | Status | Priority |
|:---|:---|:---|:---|
| `Organization` | Root Layout (`layout.tsx`) — global | ✅ Implemented — `sameAs` missing | **High** |
| `WebSite` | Root Layout (`layout.tsx`) — global | ✅ Implemented | **High** |
| `BreadcrumbList` | All inner pages | ✅ Implemented | **High** |
| `Service` | `/services/[slug]` | ✅ Implemented | **High** |
| `SoftwareApplication` | `/saas/[slug]` and `/codos-console` | ✅ Implemented — `offers.price` bug | **High** |
| `JobPosting` | `/company/careers` | ✅ Implemented | **Medium** |
| `Article` | `/insights/[slug]` | ✅ Implemented (`author` = Organization ✅) | **Medium** |
| `FAQPage` | (Removed — no FAQ blocks in page HTML) | ❌ Removed from scope | Deferred |

---

## 2. Schema Specifications

### 2.1 Organization (Global — Root Layout)

**Current state:** Implemented in `organizationJsonLd()` in `src/lib/seo.ts`  
**Fix required:** Add `sameAs` array — management must supply LinkedIn and GitHub URLs

```json
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": "https://viacodos.com/#organization",
  "name": "Via Codos (PVT) LTD",
  "url": "https://viacodos.com",
  "logo": "https://viacodos.com/assets/via-codos-logo.jpg",
  "description": "International IT solutions, custom enterprise software, dedicated engineering staff augmentation, legacy modernization, and the Codos Console SaaS platform.",
  "foundingLocation": "Colombo, Sri Lanka",
  "contactPoint": {
    "@type": "ContactPoint",
    "contactType": "customer support",
    "url": "https://viacodos.com/contact"
  },
  "sameAs": [
    "[MANAGEMENT TO SUPPLY: LinkedIn company URL]",
    "[MANAGEMENT TO SUPPLY: GitHub organisation URL]"
  ]
}
```

**Action for dev team:** Update `organizationJsonLd()` in `src/lib/seo.ts` to include the `sameAs` array once management provides the URLs.

---

### 2.2 WebSite (Global — Root Layout)

**Current state:** Implemented — no changes needed.

```json
{
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": "https://viacodos.com/#website",
  "url": "https://viacodos.com",
  "name": "Via Codos (PVT) LTD",
  "publisher": { "@id": "https://viacodos.com/#organization" }
}
```

---

### 2.3 Service (Per service page — `/services/[slug]`)

**Current state:** Implemented — no changes needed.

```json
{
  "@context": "https://schema.org",
  "@type": "Service",
  "name": "[service.name from DB]",
  "description": "[service.oneliner from DB]",
  "provider": { "@id": "https://viacodos.com/#organization" },
  "url": "https://viacodos.com/services/[slug]",
  "serviceType": "[service.groupName from DB]",
  "areaServed": "Worldwide"
}
```

---

### 2.4 SoftwareApplication (Per SaaS page — `/saas/[slug]`)

**Current state:** Implemented — `offers` block has incorrect `price: "0"` bug.  
**Fix required (CR-005):** Remove `offers` block entirely, or replace with a price-free version.

```json
{
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "name": "[product.name from DB]",
  "description": "[product.summary from DB]",
  "applicationCategory": "BusinessApplication",
  "operatingSystem": "Web",
  "url": "https://viacodos.com/saas/[slug]"
}
```

> **CR-005 (Dev Fix):** Remove `offers: { price: "0", priceCurrency: "USD" }` from `softwareJsonLd()` in `src/lib/seo.ts`. SkyBeak, ThumbsUp APIs, and AI Colleague do not have listed pricing — outputting `price: "0"` is factually inaccurate and may trigger Google Rich Results validation errors. If management confirms pricing in future, re-add `offers` with the correct `price` value.

---

### 2.5 JobPosting (Careers page — `/company/careers`)

**Current state:** Implemented — no changes needed.

```json
{
  "@context": "https://schema.org",
  "@type": "JobPosting",
  "title": "[posting.title]",
  "description": "[posting.description]",
  "datePosted": "[posting.createdAt]",
  "employmentType": "[posting.employmentType]",
  "jobLocation": {
    "@type": "Place",
    "address": { "addressLocality": "[posting.location]" }
  },
  "hiringOrganization": { "@id": "https://viacodos.com/#organization" }
}
```

---

### 2.6 Article (Insights — `/insights/[slug]`)

**Current state:** Implemented with `author` as `Organization` — this is acceptable and already live.

```json
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "[article.title]",
  "description": "[article.excerpt]",
  "datePublished": "[article.publishedAt]",
  "author": { "@id": "https://viacodos.com/#organization" },
  "publisher": { "@id": "https://viacodos.com/#organization" },
  "url": "https://viacodos.com/insights/[slug]"
}
```

---

### 2.7 BreadcrumbList (All inner pages)

**Current state:** Implemented — no changes needed.

```json
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://viacodos.com" },
    { "@type": "ListItem", "position": 2, "name": "[Page Name]", "item": "https://viacodos.com/[slug]" }
  ]
}
```

---

### 2.8 FAQPage (Deferred — no FAQ HTML blocks present)

> **Status: Removed from active scope (M17 correction).**  
> FAQPage schema requires visible `<details>/<summary>` or Q&A HTML elements on the page for Google to validate the schema against visible content. No such blocks exist in current page HTML. If management adds FAQ sections to service or product pages, re-implement using the template below.

```json
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "[Question text visible on page]",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "[Answer text visible on page]"
      }
    }
  ]
}
```

---

## 3. Developer Change Requests (CR-003 & CR-005)

### CR-003 (Revised) — Fix Organization sameAs + Schema review

| Field | Detail |
|---|---|
| **CR ID** | CR-003 |
| **Priority** | 🟡 Medium |
| **File** | `src/lib/seo.ts` |
| **Action 1** | Add `sameAs: ["[LinkedIn URL]", "[GitHub URL]"]` to `organizationJsonLd()` once management supplies URLs |
| **Action 2** | Review all JSON-LD outputs against the schema specs in Section 2 above |
| **Verification** | Google Rich Results Test on live domain after fix |

### CR-005 (New) — Fix SoftwareApplication offers.price bug

| Field | Detail |
|---|---|
| **CR ID** | CR-005 |
| **Priority** | 🔴 High |
| **File** | `src/lib/seo.ts` → `softwareJsonLd()` function |
| **Issue** | `offers: { "@type": "Offer", "price": "0", "priceCurrency": "USD" }` — inaccurate for quote-based products |
| **Fix** | Remove `offers` block entirely from `softwareJsonLd()`. Do not output a price if no price is defined. |
| **Verification** | Google Rich Results Test on `https://viacodos.com/saas/skybeak` after fix |

---

## 4. Management Action Required (sameAs URLs)

| Item | Status | Action |
|---|---|---|
| LinkedIn company page URL | ⏳ Pending management | Provide full URL (e.g. `https://www.linkedin.com/company/via-codos`) |
| GitHub organisation URL | ⏳ Pending management | Provide full URL (e.g. `https://github.com/viacodos`) |
| Company logo canonical URL | ✅ Assumed `/assets/via-codos-logo.jpg` | Confirm correct path before go-live |

---

## 5. Verification Method (Launch Day)

After go-live, validate using:
- **Google Rich Results Test:** `https://search.google.com/test/rich-results`
- **Schema Markup Validator:** `https://validator.schema.org`
- Check for eligibility: **Breadcrumbs, Job Listings, Article** rich snippets in Google Search Console.

---

*Report prepared by Rimaz Nowfel — Via Codos SEO Engineer*  
*Day 2 deliverable + Monday M17 Correction | Pre-Hosting SEO & AEO Readiness Audit*

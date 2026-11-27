# SEO-011: Structured Data Plan (JSON-LD) — Via Codos

**Date:** 26 November 2026  
**Engineer:** Rimaz Nowfel (SEO Engineer)  
**Deliverable:** Section 6.4 — Structured Data Plan for Developer Implementation (CR-003)  

---

## 1. Schema Implementation Matrix

| Schema Type | Where to Inject | Purpose | Priority |
|:---|:---|:---|:---|
| `Organization` | Root Layout (`layout.tsx`) — global | Brand entity, logo, contact, sameAs social links | **High** |
| `WebSite` | Root Layout (`layout.tsx`) — global | Site name signal for Google Search | **High** |
| `BreadcrumbList` | All inner pages (services, saas, insights, industries) | Page hierarchy for Google breadcrumb display | **High** |
| `Service` | `/services/[slug]` | Describes each service offering | **High** |
| `SoftwareApplication` | `/saas/[slug]` and `/codos-console` | Describes each SaaS product to Google | **High** |
| `JobPosting` | `/company/careers` | Google Jobs eligibility | **Medium** |
| `Article` + `Person` | `/insights/[slug]` | Authorship and credibility for blog articles | **Medium** |
| `FAQPage` | `/services/[slug]`, `/saas/[slug]` FAQ blocks | AI engine rich results and direct answer extraction | **Medium** |

---

## 2. Schema Specifications

### 2.1 Organization (Global — Root Layout)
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
    "https://www.linkedin.com/company/viacodos",
    "https://github.com/viacodos"
  ]
}
```

### 2.2 WebSite (Global — Root Layout)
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

### 2.3 Service (Per service page — `/services/[slug]`)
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

### 2.4 SoftwareApplication (Per SaaS page — `/saas/[slug]`)
```json
{
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "name": "[product.name from DB]",
  "description": "[product.summary from DB]",
  "applicationCategory": "BusinessApplication",
  "operatingSystem": "Web",
  "url": "https://viacodos.com/saas/[slug]",
  "offers": {
    "@type": "Offer",
    "priceCurrency": "USD",
    "url": "https://viacodos.com/saas/[slug]"
  }
}
```

### 2.5 JobPosting (Careers page — `/company/careers`)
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

### 2.6 Article (Insights — `/insights/[slug]`)
```json
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "[article.title]",
  "description": "[article.excerpt]",
  "datePublished": "[article.publishedAt]",
  "publisher": { "@id": "https://viacodos.com/#organization" },
  "url": "https://viacodos.com/insights/[slug]"
}
```

---

## 3. Admin Panel Limitation & Developer Change Request

> **Important (Section 3 — Rule #4):** The admin panel does not support JSON-LD schema injection. All schemas listed above must be implemented directly in the Next.js page and layout files by the development team.  
> This is documented as **CR-003** in the Day 1 Change Requests report.

**Note for developer:**
* `Organization` and `WebSite` schemas: Add once in `src/app/layout.tsx`.
* `Service`, `SoftwareApplication`, `JobPosting`, `Article`, `BreadcrumbList`: Already partially implemented via `src/components/JsonLd.tsx` and `src/lib/seo.ts`. Review and complete the missing fields above.

---

## 4. Verification Method (Friday — SEO-016)
After go-live, validate using:
* **Google Rich Results Test:** `https://search.google.com/test/rich-results`
* **Schema Markup Validator:** `https://validator.schema.org`
* Check for eligibility: **Breadcrumbs, Job Listings, Article** rich snippets in Google Search Console.

# SEO-002: Admin Panel SEO Field Inventory & Audit Report

**Date:** 25 November 2026  
**Engineer:** Rimaz Nowfel (SEO Engineer)  
**Status:** Completed (Evidence for Task SEO-002)

---

## 1. Executive Summary
A comprehensive read-only audit of the Via Codos Admin CMS (`/admin` and `AdminCmsPanels.tsx`) was conducted to catalog every editable field, identify how it outputs to the public frontend, and detect technical SEO risks before making edits.

---

## 2. Field Inventory Matrix (By Content Type)

| Content Type | Admin Panel Fields Available | Public HTML Output Location | SEO Weight | Audit Finding / Limitation |
|:---|:---|:---|:---|:---|
| **SaaS Products (`/saas/[slug]`)** | `name`, `slug`, `summary`, `descriptionHtml` (RichText), `consolePath` | `<title>`, `<meta description>`, `<h1>`, body | **High** | `summary` maps to meta description; RichText body must be monitored for extra `<h1>` tags. |
| **Services (`/services/[slug]`)** | `name`, `tagline`, `oneliner`, `statValue`, `statLabel` | `<title>`, `<h1>`, hero subtitle, card copy | **High** | **Risk:** No dedicated `<meta description>` or custom SEO title input in CMS. Title is auto-templated from `name`. |
| **Insights / Blog (`/insights/[slug]`)** | `title`, `category`, `excerpt`, `bodyHtml` (RichText) | `<title>`, `<meta description>`, `<h1>`, article body | **High** | `excerpt` functions as meta description; clean title mapping. |
| **Industries (`/industries/[slug]`)** | `name`, `intro` | `<title>`, `<h1>`, overview copy | **High** | Short copy; depends on static template wrappers. |
| **Case Studies (`/portfolio/[slug]`)**| `name`, `headline`, `solution` | `<title>`, `<h1>`, case study body | **Medium** | Auto-derived titles; lacks custom OpenGraph image picker. |
| **Custom Pages (`/p/[slug]`)** | `title`, `slug`, `secTitle`, `secSubtitle`, section body | `<title>`, URL slug, `<h2>`, section text | **Medium** | Clean slug control; auto-generates URL `/p/[slug]`. |
| **Team Profiles (`/company`)** | `name`, `role`, `bio`, `avatarUrl`, `socialLinks` | Team grid, schema entity | **Medium** | Good for E-E-A-T and `Person` schema markup. |

---

## 3. Technical SEO Risks Identified (For Management Change Requests)

1. **No Dedicated Meta Fields for Services:**  
   The admin panel for Services only provides `name`, `tagline`, and `oneliner`. There is no dedicated field for custom `<meta name="description">` or `<title>`. The public route builds the title automatically using `name`.  
   * **Rule #4 Compliance:** We must structure the `name` field carefully according to the brief's naming convention (`[Service] Services`).

2. **Image ALT Text Absence:**  
   Uploaded assets in the media manager do not have an explicit `alt_text` field input. Images inherit file basenames or fallback to default labels.

3. **Rich Text Heading Levels:**  
   The `RichTextEditor` allows formatting that could insert additional `<h1>` tags into the page content. By SEO standard (Section 3.2), each page must strictly have **exactly one `<h1>`**. Editorial rule: All rich-text headings must use `<h2>` or `<h3>`.

4. **Schema Markup (JSON-LD):**  
   The admin panel does not support entering custom JSON-LD structured data. Schema must be handled by the Next.js layout engine or submitted as a Change Request.

---

## 4. Verification & Next Actions
* This inventory completes subtask **#2 (SEO-002)**.
* **Next Subtask (#3 / #4):** Execute **Mandatory Test 3.1** — test a sample change in the admin panel and inspect `View Page Source` to verify server-side raw HTML output.

# AI Crawler & Robots.txt Recommendation (CR-002 / SEO-017)
**Date:** Friday, 27 November 2026 → Updated Monday, 30 November 2026 (M18 Corrections)
**Engineer:** Rimaz Nowfel  
**Change Request:** CR-002 (Medium Priority — Dev Team Implementation)  
**Branch:** `POST_SEO` — `github.com/viacodos/viacodos-website-V4`

---

> **Monday M18 Correction Notes:**
> 1. **`GoogleOther` removed** — `GoogleOther` is a catch-all string for miscellaneous Google bots (e.g. research crawlers, internal tooling). It is not documented as an AI answer engine crawler and listing it explicitly in `robots.ts` provides no guaranteed benefit. Removed from recommendation.
> 2. **`Google-Extended` verified** — `Google-Extended` is Google's documented opt-out token for Gemini Apps grounding and Vertex AI training data. It is different from `Googlebot` and must be listed explicitly to control AI grounding access. Source: Google Search Central documentation. Retained.
> 3. **`/codos-console` routing clarified** — `/codos-console` is a public page (`index, follow`, HTTP 200). The original Day 3 version mistakenly included it in `privatePaths`. It has been removed from `disallow` in both options below. Management should confirm whether they want `/codos-console` indexed (current default = yes).
> 4. **Two policy options presented** — Management must decide: (A) allow all AI bots (maximum AI visibility); (B) block all AI training bots but allow search/retrieval bots only.

---

## Objective

Configure `src/app/robots.ts` so that **search engines** and **AI answer engines** can crawl all public marketing, service, SaaS, and insights pages, while **private/authenticated routes** remain disallowed.

> **Staging Note:** Keep `Disallow: /` (or Vercel preview protection + `X-Robots-Tag: noindex`) on staging environments. Apply the production rules below **only on the live production domain**.

---

## Recommended Crawler Policy Table

| User-Agent | Purpose | Recommended Policy |
|---|---|---|
| `*` (Googlebot, Bingbot, etc.) | Traditional search indexing | Allow public pages; block private routes |
| `GPTBot` | OpenAI training & ChatGPT knowledge | **Allow** (increases ChatGPT citation probability) |
| `OAI-SearchBot` | ChatGPT Search / SearchGPT | **Allow** (required for ChatGPT Search results) |
| `ChatGPT-User` | Real-time ChatGPT browsing plugin | **Allow** (required for ChatGPT browsing citations) |
| `ClaudeBot` | Anthropic Claude web indexing | **Allow** (increases Claude citation probability) |
| `PerplexityBot` | Perplexity AI answer citations | **Allow** (Perplexity is a primary AEO target) |
| `Google-Extended` | Gemini Apps & Vertex AI training data | **Allow** (Gemini grounding visibility) |

---

## Option A — Allow All AI Bots (Recommended for AEO)

**Use this if:** Management wants maximum AI answer engine visibility for ChatGPT, Perplexity, and Gemini.

```ts
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://viacodos.com";
  const isProduction =
    process.env.VERCEL_ENV === "production" ||
    process.env.NODE_ENV === "production";

  if (!isProduction || process.env.ALLOW_INDEXING !== "true") {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
    };
  }

  const privatePaths = [
    "/admin",
    "/admin/",
    "/api/",
    "/portal",
    "/portal/",
    "/engineer",
    "/management",
    "/meeting/",
    "/interview/",
    "/sign/",
  ];

  const aiAgents = [
    "GPTBot",
    "OAI-SearchBot",
    "ChatGPT-User",
    "ClaudeBot",
    "PerplexityBot",
    "Google-Extended",
  ];

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: privatePaths,
      },
      ...aiAgents.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: privatePaths,
      })),
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
```

---

## Option B — Block AI Training; Allow Search/Retrieval Only

**Use this if:** Management wants to prevent AI companies from using Via Codos content for model training, while still allowing real-time search and answer retrieval.

```ts
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://viacodos.com";
  const isProduction =
    process.env.VERCEL_ENV === "production" ||
    process.env.NODE_ENV === "production";

  if (!isProduction || process.env.ALLOW_INDEXING !== "true") {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
    };
  }

  const privatePaths = [
    "/admin",
    "/admin/",
    "/api/",
    "/portal",
    "/portal/",
    "/engineer",
    "/management",
    "/meeting/",
    "/interview/",
    "/sign/",
  ];

  return {
    rules: [
      // Allow all standard search engines
      {
        userAgent: "*",
        allow: "/",
        disallow: privatePaths,
      },
      // Allow real-time retrieval/browsing bots (not training)
      {
        userAgent: "OAI-SearchBot",   // ChatGPT Search — retrieval only
        allow: "/",
        disallow: privatePaths,
      },
      {
        userAgent: "ChatGPT-User",    // ChatGPT browsing plugin — retrieval only
        allow: "/",
        disallow: privatePaths,
      },
      {
        userAgent: "PerplexityBot",   // Perplexity — answer citations
        allow: "/",
        disallow: privatePaths,
      },
      // Block AI training bots
      { userAgent: "GPTBot", disallow: "/" },        // OpenAI training
      { userAgent: "ClaudeBot", disallow: "/" },     // Anthropic training
      { userAgent: "Google-Extended", disallow: "/" }, // Gemini training
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
```

---

## Management Decision Required

| Question | Options |
|---|---|
| **AI bot policy** | (A) Allow all AI bots for maximum AEO visibility — **Recommended** ·· (B) Block training bots, allow retrieval only |
| **`/codos-console` indexing** | Currently: `index, follow` (public page, HTTP 200) — Confirm: index it ✅ or add to disallow ❌ |

---

## Verification Steps After Deployment

1. Visit `https://viacodos.com/robots.txt` and confirm all AI user-agents and `Sitemap:` URL appear.
2. Verify `https://viacodos.com/sitemap.xml` returns HTTP `200` and lists only live, canonical 200-status URLs (no 307 routes — see `MONDAY_CRAWL_REPORT.md` M6).
3. Test in **Google Search Console → Settings → robots.txt** to confirm zero syntax errors.
4. Cross-check that `/admin` and private routes return `Disallow` for all agents.

---

*Report prepared by Rimaz Nowfel — Via Codos SEO Engineer*  
*Day 3 deliverable + Monday M18 Correction | Pre-Hosting SEO & AEO Readiness Audit*

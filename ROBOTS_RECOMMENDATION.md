# AI Crawler & Robots.txt Recommendation (CR-002 / SEO-017)
**Date:** Friday, 27 November 2026  
**Engineer:** Rimaz Nowfel  
**Change Request:** CR-002 (Medium Priority — Dev Team Implementation)  

---

## Objective

Configure `src/app/robots.ts` so that **search engines** and **AI answer engines** can crawl all public marketing, service, SaaS, and insights pages, while **private/authenticated routes** remain disallowed.

> **Staging Note:** Keep `Disallow: /` (or password/Vercel preview protection + `X-Robots-Tag: noindex`) on staging environments. Apply the production rules below **only on the live production domain**.

---

## Recommended Crawler Policy

| User-Agent | Purpose | Policy (Production) |
|---|---|---|
| `*` (Googlebot, Bingbot, etc.) | Traditional search indexing | Allow public pages; block `/admin`, `/api`, `/portal`, `/codos-console` |
| `GPTBot` | OpenAI training & ChatGPT index | **Allow** public pages |
| `OAI-SearchBot` | OpenAI SearchGPT / ChatGPT Search | **Allow** public pages |
| `ChatGPT-User` | Real-time ChatGPT browsing citations | **Allow** public pages |
| `ClaudeBot` | Anthropic Claude web indexing | **Allow** public pages |
| `PerplexityBot` | Perplexity AI answer citations | **Allow** public pages |
| `Google-Extended` | Google Gemini / AI Overviews grounding | **Allow** public pages |
| `GoogleOther` | Google research / non-search crawlers | **Allow** public pages |

---

## Recommended `src/app/robots.ts` Implementation (For Dev Team)

```ts
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://viacodos.com";
  const isProduction = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";

  // Keep non-production / staging environments blocked from indexing
  if (!isProduction || process.env.ALLOW_INDEXING !== "true") {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
    };
  }

  const privatePaths = ["/admin", "/admin/", "/api/", "/portal", "/portal/", "/codos-console"];

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: privatePaths,
      },
      {
        userAgent: "GPTBot",
        allow: "/",
        disallow: privatePaths,
      },
      {
        userAgent: "OAI-SearchBot",
        allow: "/",
        disallow: privatePaths,
      },
      {
        userAgent: "ChatGPT-User",
        allow: "/",
        disallow: privatePaths,
      },
      {
        userAgent: "ClaudeBot",
        allow: "/",
        disallow: privatePaths,
      },
      {
        userAgent: "PerplexityBot",
        allow: "/",
        disallow: privatePaths,
      },
      {
        userAgent: "Google-Extended",
        allow: "/",
        disallow: privatePaths,
      },
      {
        userAgent: "GoogleOther",
        allow: "/",
        disallow: privatePaths,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
```

---

## Verification Steps After Deployment

1. Visit `https://viacodos.com/robots.txt` and confirm all AI user-agents and `Sitemap:` URL appear.
2. Verify `https://viacodos.com/sitemap.xml` returns HTTP `200` and lists only live, canonical `200`-status URLs (no 404 routes).
3. Test in **Google Search Console → Settings → robots.txt** to confirm zero syntax errors.

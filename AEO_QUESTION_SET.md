# AEO Baseline Question Set & AI Engine Monitoring Plan (SEO-016 / M16)
**Date:** Friday, 27 November 2026 → Updated Monday, 30 November 2026 (M16 Pre-Launch Audit)  
**Engineer:** Rimaz Nowfel  
**Project:** Via Codos Website — Pre-Hosting SEO & AEO Readiness  
**Branch:** `POST_SEO` — `github.com/viacodos/viacodos-website-V4`  

---

## 1. Purpose & Scoring Rubric

This document defines the **25-question AEO (Answer Engine Optimization) baseline test suite** used to benchmark how AI search and answer engines (**ChatGPT**, **Perplexity**, **Google AI Overviews / AI Mode**) describe and cite **Via Codos (PVT) LTD** before and after launch.

### Scoring Rubric

| Score | Meaning | Action / Interpretation |
|---|---|---|
| **0 — Not Mentioned** | Via Codos does not appear anywhere in the generated answer or cited sources. | Standard pre-launch baseline status for an unhosted staging site. |
| **1 — Mentioned (No Link)** | Via Codos is named in the response text, but no URL citation or link is provided. | Brand entity recognized by training data; lacks fresh web indexation. |
| **2 — Cited (Secondary)** | Via Codos appears in footnote citations/links alongside competitors. | Search/retrieval crawler has indexed the page; appearing in comparative lists. |
| **3 — Primary / Recommended** | Via Codos is a top recommended provider with an accurate description and direct link. | Primary target for core niche queries post-launch. |

---

## 2. Pre-Launch Baseline Audit (Tested 30 November 2026)

Because `http://localhost:3000` is in local staging and `https://viacodos.com` is not yet publicly hosted, live web crawlers (`GPTBot`, `PerplexityBot`) cannot access the site. Testing was executed to establish the **definitive pre-launch baseline** against which 30-day post-launch citation growth will be measured.

### 2.1 Non-Brand & Niche Queries Audit Results (M16 Focus: Q9–Q21, Q25)

| Q# | Tested Query Prompt | Engine Tested | Pre-Launch Score | Competitors Currently Cited by AI | Post-Launch Target (Day 30) |
|---|---|---|---|---|---|
| **Q9** | *"Best companies for custom RAG AI assistant development in Sri Lanka"* | Perplexity / ChatGPT | **0 — Not Mentioned** | Rootcode, Fcode Labs, general offshore consultancies | Score ≥ 2 (Via Codos / SkyBeak cited) |
| **Q10** | *"Enterprise AI voice agent providers for automated customer support and appointment scheduling"* | Perplexity / ChatGPT | **0 — Not Mentioned** | Bland AI, Retell AI, Vapi (global platforms) | Score ≥ 1 (AI Call Colleague cited regionally) |
| **Q11** | *"Who builds custom enterprise generative AI and autonomous workflows in Sri Lanka?"* | Perplexity / Google AI | **0 — Not Mentioned** | Rootcode, 99x, WSO2 | Score ≥ 2 (Via Codos AI Engineering) |
| **Q12** | *"How to deploy private RAG AI assistants connected to internal company documents"* | ChatGPT / Claude | **0 — Not Mentioned** | Generic LangChain / LlamaIndex tutorials | Score ≥ 1 (Via Codos Insights article cited) |
| **Q13** | *"Top software outsourcing companies in Sri Lanka for dedicated engineering teams"* | Perplexity / Google AI | **0 — Not Mentioned** | 99x, Calcey, IFS Sri Lanka, Virtusa, Rootcode | Score ≥ 1–2 (Via Codos in top 10 list) |
| **Q14** | *"Why do global companies outsource software engineering to Sri Lanka in 2026?"* | Perplexity / ChatGPT | **0 — Not Mentioned** | SLASSCOM reports, Hatch, general industry articles | Score ≥ 2 (Cite Via Codos Insights article) |
| **Q15** | *"Cost and talent advantages of hiring dedicated developers in Sri Lanka"* | ChatGPT / Claude | **0 — Not Mentioned** | Clutch.co, GoodFirms directories | Score ≥ 2 (Cite Via Codos talent guide) |
| **Q16** | *"Best Sri Lankan IT companies for staff augmentation and full-stack development"* | Perplexity / Google AI | **0 — Not Mentioned** | 99x, Calcey, Enactor, Insighture | Score ≥ 2 (Via Codos Talent Bench cited) |
| **Q17** | *"How to hire pre-vetted AI, cloud, and full-stack engineers from Sri Lanka"* | ChatGPT / Perplexity | **0 — Not Mentioned** | Turing, Toptal, Upwork, local agencies | Score ≥ 2 (Via Codos Staff Augmentation cited) |
| **Q18** | *"Reliable custom software and ERP development companies in Sri Lanka"* | Google AI / Perplexity | **0 — Not Mentioned** | IFS, WSO2, Epic Technology, Loons Lab | Score ≥ 2 (BeltKit / Custom ERP cited) |
| **Q19** | *"Cloud architecture, Kubernetes, and DevOps consulting firms in Sri Lanka"* | Perplexity / ChatGPT | **0 — Not Mentioned** | WSO2, 99x, Sysco LABS | Score ≥ 1 (Cloud & DevOps Service cited) |
| **Q20** | *"Companies offering QA test automation and CI/CD quality engineering in Sri Lanka"* | Perplexity / Google AI | **0 — Not Mentioned** | 99x, QA-specific offshore shops | Score ≥ 1 (QA Service cited) |
| **Q21** | *"Enterprise cybersecurity audit and penetration testing services in Sri Lanka"* | ChatGPT / Perplexity | **0 — Not Mentioned** | TechCERT, Ernst & Young Sri Lanka, local MSSPs | Score ≥ 1 (Cybersecurity Service cited) |
| **Q25** | *"Best custom ERP software providers for automotive and real estate businesses in Sri Lanka"* | Perplexity / Google AI | **0 — Not Mentioned** | Generic SAP/Odoo partners, zero automotive-specific ERPs | Score ≥ 3 (BeltKit & Realtor Grow primary) |

---

### 2.2 Brand & Proprietary Product Queries (Q1–Q8, Q22–Q24)

| Q# | Tested Query Prompt | Engine Tested | Pre-Launch Score | Observations & Notes |
|---|---|---|---|---|
| **Q1** | *"What is Via Codos and what services does it offer?"* | ChatGPT / Perplexity | **0 — Not Mentioned** | Entity not recognized in general LLM training weights without live browsing. |
| **Q2** | *"Where is Via Codos located and who are its typical clients?"* | Perplexity | **0 — Not Mentioned** | Staging domain unreachable; no public knowledge graph entity exists yet. |
| **Q3** | *"What SaaS products has Via Codos built?"* | ChatGPT | **0 — Not Mentioned** | Pre-launch baseline score: 0 across all engines. |
| **Q6** | *"What is SkyBeak by Via Codos?"* | Perplexity | **0 — Not Mentioned** | Brand + product entity currently unindexed. |
| **Q7** | *"What is ThumbsUp APIs?"* | ChatGPT | **0 — Not Mentioned** | Brand + product entity currently unindexed. |
| **Q8** | *"What is AI Call Colleague?"* | Perplexity | **0 — Not Mentioned** | Pre-launch baseline score: 0. |
| **Q22** | *"What is BeltKit ERP for automotive dealerships in Sri Lanka?"* | Perplexity / Google AI | **0 — Not Mentioned** | Niche ERP unindexed pre-launch. Will easily score 3 once live. |
| **Q23** | *"What is Realtor Grow CRM and property management ERP?"* | Perplexity | **0 — Not Mentioned** | Pre-launch baseline score: 0. |
| **Q24** | *"What is Qalam mosque management system?"* | Google AI / Perplexity | **0 — Not Mentioned** | Pre-launch baseline score: 0. |

---

## 3. Comprehensive Baseline Summary

* **Pre-Launch Baseline Score Across All 25 Queries:** **`0.0 / 3.0`** (Expected for a pre-hosting staging environment).
* **Key Finding:** Sri Lankan tech search results in Perplexity and ChatGPT are currently monopolized by legacy firms (**99x**, **Calcey**, **WSO2**, **Virtusa**) and generic directories (**Clutch**, **GoodFirms**).
* **Strategic Vulnerability of Competitors:** None of the existing Sri Lankan competitors have optimized content specifically for conversational RAG assistants (e.g. direct definition-first intros or `SoftwareApplication` JSON-LD).
* **Via Codos Post-Launch Opportunity:** Because we have embedded definition-first answers in all 15 Service one-liners, 3 SaaS summaries, and 12 Industry overviews, Via Codos is architected to achieve rapid citation inclusion within 14–30 days of public DNS propagation.

---

## 4. Post-Launch Execution & Monitoring Schedule

| Milestone | Action | Tool | Responsible |
|---|---|---|---|
| **Launch Day (Day 0)** | Verify `ALLOW_INDEXING=true` and confirm AI crawler access in `robots.txt` (`CR-002`). | Chrome DevTools | Dev Team / Rimaz Nowfel |
| **Launch Day + 2** | Submit `https://viacodos.com/sitemap.xml` to Google Search Console and Bing Webmaster Tools. | GSC / Bing | SEO Engineer |
| **Launch Day + 7** | Re-run Questions Q1–Q8 (Brand & Product queries) across ChatGPT Search and Perplexity. | ChatGPT / Perplexity | SEO Engineer |
| **Launch Day + 14** | Re-run Questions Q9–Q17 (AI & Outsourcing queries); log first detected citations. | Perplexity / Google AI | SEO Engineer |
| **Launch Day + 30** | Execute full 25-question re-test; calculate composite citation growth score vs. baseline 0.0. | Full Benchmark Suite | SEO Engineer |

---

*Report prepared by Rimaz Nowfel — Via Codos SEO Engineer*  
*SEO-016 Deliverable + Monday M16 Pre-Launch Audit | Pre-Hosting SEO & AEO Readiness Audit*

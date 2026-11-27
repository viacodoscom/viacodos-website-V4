# AEO Baseline Question Set & AI Engine Monitoring Plan (SEO-016)
**Date:** Friday, 27 November 2026  
**Engineer:** Rimaz Nowfel  
**Project:** Via Codos Website — Pre-Hosting SEO & AEO Readiness  

---

## Purpose

This document defines the **25-question AEO (Answer Engine Optimization) baseline test suite** used to benchmark how AI search and answer engines (**ChatGPT**, **Perplexity**, **Google AI Overviews**, **Claude**) describe and cite **Via Codos (Pvt) Ltd** before and after launch.

> **Note:** Because the site is currently on local staging (`http://localhost:3000`) and has not yet been hosted on a public domain, live AI engines cannot crawl or cite the new pages yet. Run this exact 25-question suite on **Launch Day + 7 days** and **Launch Day + 30 days** to measure citation growth.

---

## Scoring Rubric (Use in 30-Day Monitoring)

| Score | Meaning |
|---|---|
| **0 — Not Mentioned** | Via Codos does not appear in the answer or sources. |
| **1 — Mentioned (No Link)** | Via Codos is named in the text, but no URL citation is provided. |
| **2 — Cited (Secondary)** | Via Codos appears in citations/links alongside competitors. |
| **3 — Primary / Recommended** | Via Codos is a top recommended answer with an accurate description and direct link. |

---

## 25-Question AEO Benchmark Suite

### Category A: Brand & Entity Recognition (Questions 1–5)
1. *"What is Via Codos and what services does it offer?"*
2. *"Where is Via Codos located and who are its typical clients?"*
3. *"What SaaS products has Via Codos built?"*
4. *"Does Via Codos offer dedicated offshore software engineering teams?"*
5. *"Is Via Codos a good partner for enterprise AI and custom software development?"*

### Category B: AI Engineering & SaaS Products (Questions 6–12)
6. *"What is SkyBeak by Via Codos and how does its RAG assistant platform work?"*
7. *"What is ThumbsUp APIs and what problems does it solve?"*
8. *"What is AI Call Colleague and how does it automate business telephony?"*
9. *"Best companies for custom RAG AI assistant development in Sri Lanka"*
10. *"Enterprise AI voice agent providers for automated customer support and appointment scheduling"*
11. *"Who builds custom enterprise generative AI and autonomous workflows in Sri Lanka?"*
12. *"How to deploy private RAG AI assistants connected to internal company documents"*

### Category C: IT Outsourcing & Sri Lanka Tech Hub (Questions 13–17)
13. *"Top software outsourcing companies in Sri Lanka for dedicated engineering teams"*
14. *"Why do global companies outsource software engineering to Sri Lanka in 2026?"*
15. *"Cost and talent advantages of hiring dedicated developers in Sri Lanka"*
16. *"Best Sri Lankan IT companies for staff augmentation and full-stack development"*
17. *"How to hire pre-vetted AI, cloud, and full-stack engineers from Sri Lanka"*

### Category D: Core Software, Web, Mobile & Cloud Services (Questions 18–21)
18. *"Reliable custom software and ERP development companies in Sri Lanka"*
19. *"Cloud architecture, Kubernetes, and DevOps consulting firms in Sri Lanka"*
20. *"Companies offering QA test automation and CI/CD quality engineering in Sri Lanka"*
21. *"Enterprise cybersecurity audit and penetration testing services in Sri Lanka"*

### Category E: Vertical ERP & Niche Solutions (Questions 22–25)
22. *"What is BeltKit ERP for automotive dealerships in Sri Lanka?"*
23. *"What is Realtor Grow CRM and property management ERP for real estate agencies?"*
24. *"What is Qalam mosque management system?"*
25. *"Best custom ERP software providers for automotive and real estate businesses in Sri Lanka"*

---

## Baseline Recording Table (Pre-Launch — 27 Nov 2026)

| Category | Question Range | Pre-Launch Status (Staging) | Target at Day 30 Post-Launch |
|---|---|---|---|
| **Brand & Entity** | Q1–Q5 | Pending live domain launch | Score ≥ 2 on all 5 queries |
| **AI & SaaS Products** | Q6–Q12 | Pending live domain launch | Score ≥ 2 on product queries (Q6–Q8) |
| **Outsourcing & Sri Lanka** | Q13–Q17 | Pending live domain launch | Score ≥ 1–2 on 3+ queries |
| **Core Engineering** | Q18–Q21 | Pending live domain launch | Score ≥ 1 on 2+ queries |
| **Vertical ERPs** | Q22–Q25 | Pending live domain launch | Score ≥ 2 on branded ERP queries |

---

## How to Improve AEO Citation Rate After Launch

1. **Implement CR-002 (`robots.ts`):** Explicitly allow `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, and `Google-Extended`.
2. **Implement CR-003 (`JSON-LD`):** Add `Organization`, `Service`, `SoftwareApplication`, `Article`, and `FAQPage` schemas per `STRUCTURED_DATA_PLAN.md`.
3. **Keep One-Liners & Summaries Factual:** All 15 service one-liners and 3 SaaS summaries were rewritten on Day 2 using direct definition-first phrasing.
4. **Publish Supporting Insights:** Continue publishing data-backed `/insights/*` articles (e.g., Sri Lanka IT outsourcing benchmarks, RAG architecture guides) — Perplexity and ChatGPT heavily cite structured articles.

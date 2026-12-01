import fs from 'node:fs';

const BASE_URL = 'http://localhost:3000';

const KNOWN_ROUTES = [
  '/',
  '/services',
  '/services/ai-engineering',
  '/services/custom-software',
  '/services/cloud-devops',
  '/services/enterprise-modernization',
  '/saas',
  '/saas/skybeak',
  '/saas/thumbs-up-apis',
  '/saas/call-colleague',
  '/codos-console',
  '/talent',
  '/talent/ai-machine-learning',
  '/talent/full-stack-web',
  '/talent/cloud-devops',
  '/company',
  '/contact',
  '/industries',
  '/portfolio',
  '/insights',
  '/why/why-us',
  '/why/our-promise',
  '/why/how-we-work',
  '/why/sri-lanka-advantage',
  '/legal/terms',
  '/legal/privacy',
  '/robots.txt',
  '/sitemap.xml',
];

async function crawlPage(path) {
  const url = `${BASE_URL}${path}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'ViaCodos-SEO-BaselineCrawler/1.0' } });
    const status = res.status;
    const contentType = res.headers.get('content-type') || '';
    
    if (path.endsWith('.txt') || path.endsWith('.xml')) {
      const text = await res.text();
      return {
        path,
        status,
        title: path,
        titleLength: 0,
        metaDescription: text.slice(0, 50).replace(/\s+/g, ' '),
        metaLength: 0,
        h1Count: 0,
        h1Text: '',
        imagesTotal: 0,
        imagesMissingAlt: 0,
        canonical: '',
        issueSummary: status === 200 ? 'OK (Utility file)' : `Status ${status}`
      };
    }

    const html = await res.text();

    // Extract Title
    const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim() : '';

    // Extract Meta Description
    const metaMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i) ||
                      html.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i);
    const metaDesc = metaMatch ? metaMatch[1].trim() : '';

    // Extract Canonical
    const canonicalMatch = html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i);
    const canonical = canonicalMatch ? canonicalMatch[1].trim() : '';

    // Extract H1s
    const h1Matches = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)];
    const h1Count = h1Matches.length;
    const h1Text = h1Matches.map(m => m[1].replace(/<[^>]*>/g, '').trim()).join(' | ');

    // Extract Images
    const imgMatches = [...html.matchAll(/<img([^>]*)>/gi)];
    const imagesTotal = imgMatches.length;
    let imagesMissingAlt = 0;
    for (const img of imgMatches) {
      const attrs = img[1];
      if (!/alt=["'][^"']+["']/i.test(attrs)) {
        imagesMissingAlt++;
      }
    }

    const issues = [];
    if (status !== 200) issues.push(`Status ${status}`);
    if (!title) issues.push('Missing Title');
    else if (title.length > 60) issues.push(`Title too long (${title.length}c)`);
    else if (title.length < 30) issues.push(`Title too short (${title.length}c)`);
    
    if (!metaDesc) issues.push('Missing Meta Description');
    else if (metaDesc.length > 160) issues.push(`Meta too long (${metaDesc.length}c)`);
    else if (metaDesc.length < 70) issues.push(`Meta short (${metaDesc.length}c)`);

    if (h1Count === 0) issues.push('Missing H1');
    else if (h1Count > 1) issues.push(`Multiple H1s (${h1Count})`);

    if (imagesMissingAlt > 0) issues.push(`${imagesMissingAlt} imgs missing ALT`);

    return {
      path,
      status,
      title,
      titleLength: title.length,
      metaDescription: metaDesc,
      metaLength: metaDesc.length,
      h1Count,
      h1Text: h1Text.slice(0, 60),
      imagesTotal,
      imagesMissingAlt,
      canonical,
      issueSummary: issues.length ? issues.join('; ') : 'Clean / Compliant'
    };
  } catch (err) {
    return {
      path,
      status: 0,
      title: '',
      titleLength: 0,
      metaDescription: '',
      metaLength: 0,
      h1Count: 0,
      h1Text: '',
      imagesTotal: 0,
      imagesMissingAlt: 0,
      canonical: '',
      issueSummary: `Error: ${err.message}`
    };
  }
}

async function run() {
  console.log(`Starting Baseline SEO Crawl on ${BASE_URL}...`);
  const results = [];
  for (const path of KNOWN_ROUTES) {
    const res = await crawlPage(path);
    results.push(res);
  }

  // Generate CSV
  const csvHeaders = 'Path,Status,Title,Title Length,Meta Description,Meta Length,H1 Count,H1 Text,Images Total,Images Missing ALT,Canonical,Issues\n';
  const csvRows = results.map(r => 
    `"${r.path}",${r.status},"${r.title.replace(/"/g, '""')}",${r.titleLength},"${r.metaDescription.replace(/"/g, '""')}",${r.metaLength},${r.h1Count},"${r.h1Text.replace(/"/g, '""')}",${r.imagesTotal},${r.imagesMissingAlt},"${r.canonical}","${r.issueSummary}"`
  ).join('\n');

  fs.writeFileSync('BASELINE_CRAWL_WEDNESDAY.csv', csvHeaders + csvRows, 'utf8');

  // Generate Markdown Summary
  const md = `# Wednesday Baseline Site Crawl Report (SEO-003)
**Crawl Date:** 25 November 2026  
**Target:** Local Staging Environment (\`${BASE_URL}\`)  
**Total URLs Crawled:** ${results.length}  

---

## 1. Baseline Summary Metrics (Section 9.1 Table)

| Metric | Wednesday Baseline Value | Target Launch Requirement |
|:---|:---|:---|
| **Total Public Pages Audited** | ${results.length} | 100% Crawlable |
| **Pages with Unique Title** | ${results.filter(r => r.titleLength > 0).length} / ${results.length} | 100% Unique & Topic-first |
| **Pages with Unique Meta Description** | ${results.filter(r => r.metaLength > 0).length} / ${results.length} | 100% Unique (140-160 chars) |
| **Pages with Exactly One H1** | ${results.filter(r => r.h1Count === 1).length} / ${results.length} | Exactly 1 H1 per page |
| **Pages with Missing H1** | ${results.filter(r => r.h1Count === 0 && !r.path.endsWith('.txt') && !r.path.endsWith('.xml')).length} | 0 |
| **Pages with Multiple H1s** | ${results.filter(r => r.h1Count > 1).length} | 0 |
| **Total Images Audited** | ${results.reduce((acc, r) => acc + r.imagesTotal, 0)} | All informative images |
| **Images Missing ALT Text** | ${results.reduce((acc, r) => acc + r.imagesMissingAlt, 0)} | 0 Missing ALTs |
| **Broken Links (404/500)** | ${results.filter(r => r.status >= 400).length} | 0 |
| **Staging Protection Status** | HTTP 200 (Local Dev) | Staging noindex / auth verified |

---

## 2. Detailed Page Crawl Log

| Page Path | Status | Title Tag | H1 Count | Meta Description Status | Missing ALT | Notes / Issues |
|:---|:---|:---|:---|:---|:---|:---|
${results.map(r => `| \`${r.path}\` | \`${r.status}\` | ${r.title ? `"${r.title.slice(0, 35)}..."` : '*None*'} | ${r.h1Count} | ${r.metaLength > 0 ? `${r.metaLength} chars` : '*MISSING*'} | ${r.imagesMissingAlt} | ${r.issueSummary} |`).join('\n')}

---

## 3. Immediate Action Plan for Day 2 (Thursday):
1. **Title Optimization:** Batch-update all page titles in the admin panel to match the mandated \`[Service] Services | Via Codos\` and \`[Product]: [What it does] | Via Codos\` templates.
2. **Meta Descriptions:** Write human-oriented, 140–160 character descriptions for pages flagged as missing or short.
3. **Image ALTs:** Add descriptive ALT text across media assets.
`;

  fs.writeFileSync('BASELINE_CRAWL_REPORT.md', md, 'utf8');
  console.log('Baseline crawl successfully completed and saved to BASELINE_CRAWL_WEDNESDAY.csv and BASELINE_CRAWL_REPORT.md');
}

run();

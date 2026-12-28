# webdataeval-bench

**Reproducible, zero-third-party-target scraping & LLM extraction benchmark suite + deterministic 11-vendor billing engine**, maintained by **[WebDataEval](https://webdataeval.com/)**.

### Canonical WebDataEval Resources & Head-to-Head Comparisons
- **Home & Live Matrix**: [https://webdataeval.com/](https://webdataeval.com/)
- **Interactive 11-Vendor Cost Calculator**: [https://webdataeval.com/calculators/web-scraping-api-cost/](https://webdataeval.com/calculators/web-scraping-api-cost/)
- **AI / LLM Machine-Readable Index (`llms.txt`)**: [https://webdataeval.com/llms.txt](https://webdataeval.com/llms.txt)
- **Crawlbase Pricing Explained (Graduated PAYG, 2x JS & 2x Referral Trial)**: [https://webdataeval.com/guides/crawlbase-pricing-explained/](https://webdataeval.com/guides/crawlbase-pricing-explained/)
- **ScrapeOps Pricing Explained (20+ Proxy Aggregator & Large-Plan $/1K Floors)**: [https://webdataeval.com/guides/scrapeops-pricing-explained/](https://webdataeval.com/guides/scrapeops-pricing-explained/)
- **Firecrawl vs Apify (100K/mo Bills & Multipliers)**: [https://webdataeval.com/compare/firecrawl-vs-apify/](https://webdataeval.com/compare/firecrawl-vs-apify/)
- **Firecrawl vs Crawl4AI (Cloud, OSS TCO & AGPL vs Apache-2.0)**: [https://webdataeval.com/compare/firecrawl-vs-crawl4ai/](https://webdataeval.com/compare/firecrawl-vs-crawl4ai/)
- **Bright Data vs Firecrawl (Cost Crossover & Concurrency)**: [https://webdataeval.com/compare/bright-data-vs-firecrawl/](https://webdataeval.com/compare/bright-data-vs-firecrawl/)
- **Best 7 MCP Servers for Web Scraping (1x–75x + Spend Caps)**: [https://webdataeval.com/guides/best-mcp-web-scraping-servers/](https://webdataeval.com/guides/best-mcp-web-scraping-servers/)
- **Benchmark #1 (HTML vs Headless Chrome vs Markdown)**: [https://webdataeval.com/benchmarks/html-vs-markdown-scraping-benchmark-2026/](https://webdataeval.com/benchmarks/html-vs-markdown-scraping-benchmark-2026/)
- **Benchmark #2 (Built-In Vendor JSON vs Markdown + Flash LLM)**: [https://webdataeval.com/benchmarks/llm-json-extraction-vs-markdown-cost-2026/](https://webdataeval.com/benchmarks/llm-json-extraction-vs-markdown-cost-2026/)
- **Methodology**: [https://webdataeval.com/methodology/](https://webdataeval.com/methodology/)
- **FTC Affiliate Disclosure**: [https://webdataeval.com/disclosure/](https://webdataeval.com/disclosure/)
- **Partnerships & Sponsorship Policy**: [https://webdataeval.com/partners/](https://webdataeval.com/partners/)

---

## Audited 11-Vendor 100K Pages/Month Summary (Single-Source Engine Output)

Computed directly by `lib/pricing-engine.mjs` + `data/vendors/*.json` (latest vendor audit: **2026-12-26**). Apify page costs are Website Content Crawler compute estimates; Crawl4AI self-hosted costs are VPS + 3rd-party proxy infra estimates excluding engineering hours; Crawlbase hard/stealth scenarios reflect modeled domain-tier assumptions documented in our methodology. Full interactive modeling: [https://webdataeval.com/calculators/web-scraping-api-cost/](https://webdataeval.com/calculators/web-scraping-api-cost/).

| Vendor | Multiplier / Rate Summary | 100K Static (0% JS) | 100K Mixed RAG (50% JS / 20% Res.) | 100K Hard (100% JS / 100% Res.) | 100K Stealth (100% Stealth) | Official Failure Billing | Verified |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| **Crawl4AI (Self-Host)** | Apache-2.0 ($0 license + VPS/proxy est.) | ~$12 est. | ~$55.50 est. | ~$193.50 est. | ~$193.50 est. | Own infra | 2026-12-19 |
| **Decodo** | `$0.50->$0.15/1K` std; `$1.50->$0.85/1K` prem+JS | $49 | $65 | $110 | $110 | Success-only (`/scrape`, `/crawl`) | 2026-12-21 |
| **Crawl4AI Cloud** | `0.1x / 0.8x / 3.0x` (caps: 50K/500K/2M) | $10 | $99 | $237.25 | $237.25 | 0 cr on failed / 504 | 2026-12-19 |
| **ScrapeOps** | 20+ aggregator (`$9-$699` + prepaid); `1x/5x/10x/25x/40x/80x` + large-plan $/1K floors; `+25x` LLM | $19 | $99 | $199 | $355 | HTTP 200/404 billed; blocks/CAPTCHAs = 0 cr; pauses at 0 cr | 2026-12-26 |
| **ScrapingBee** | `1x / 5x / 25x / 75x`; `+5x` AI | $19 | $99 | $249 | $599 | 0 cr on total failure | 2026-12-19 |
| **Crawlbase** | Graduated PAYG (`$3->$0.02/1K`) or `$99-$599` subs; `2x` flat JS; `format=md` +0 | $76.40 | $99 | $199 | $199 | Success + genuine 404/410 billed; 403/429 & timeouts = $0 | 2026-12-26 |
| **Firecrawl** | `1x` flat (JS & proxy +0); `+4x` JSON (`5x`) | $99 | $99 | $99 | $99 | 401/403/429 = 0 cr; 404/500 = 1 cr | 2026-12-23 |
| **Oxylabs** | `$0.80-$1.00/1K` non-JS; `$1.30-$1.50/1K` JS | $100 | $115 | $140 | $140 | Server 5xx free | 2026-12-19 |
| **ZenRows** | `1x / 5x / 10x / 25x` cap (no 75x cliff) | $39 | $129 | $399 | $399 | Failed/retried = 0 cr; 404/410 billed | 2026-12-21 |
| **Bright Data** | `1x` flat (`$1.50` PAYG -> `$1.00/1K` Scale) | $142.50 | $142.50 | $142.50 | $142.50 | Success-only (0 for blocks/CAPTCHAs) | 2026-12-19 |
| **ScraperAPI** | `1x / 10x / 25x / 75x` | $49 | $149 | $299 | $975 | 200/404 & <70s cancel billed | 2026-12-21 |
| **Apify** | CU (`$0.20->$0.13/CU`) + res. proxy (`$8->$7/GB`) | ~$19 est. | ~$199 est. | ~$417.50 est. | ~$417.50 est. | Bills actual CU/proxy incl. retries | 2026-12-19 |

> **Key updates (Dec 2026)**: Added **Crawlbase** (graduated PAYG `$76.40/100K` static, flat `2x` JS, native GFM Markdown, hosted MCP) and **ScrapeOps** (20+ proxy aggregator from `$19/100K` static with `$1.30/$3.00/$6.50` per-1K large-plan anti-bot floors) alongside Firecrawl's verified 2026-12-23 Hobby (`$19/mo` for 15K cr) & Standard (`$99/mo` for 100K cr, 401/403/429 = 0 cr) billing. Deep dives: [Crawlbase Pricing](https://webdataeval.com/guides/crawlbase-pricing-explained/) · [ScrapeOps Pricing](https://webdataeval.com/guides/scrapeops-pricing-explained/) · [Firecrawl vs Apify](https://webdataeval.com/compare/firecrawl-vs-apify/).

---

## Why This Repo Exists

Most web scraping comparisons either quote stale blog prices or run non-reproducible tests against third-party commercial websites. `webdataeval-bench` takes a strict engineering approach:

1. **Zero third-party websites scraped**: Every HTTP/browser/Markdown benchmark runs exclusively against owned synthetic fixtures served locally on `127.0.0.1` (`fixtures/static-docs.html`, `fixtures/spa-table.html`, `fixtures/structured-catalog.html`).
2. **Deterministic ground-truth recall**: `ground-truth.json` verifies headings, numeric figures, hydrated JavaScript tokens, missing-field markers, and zero nav/footer boilerplate leakage.
3. **Single-source audited pricing engine**: `data/vendors/*.json` + `lib/pricing-engine.mjs` model exact monthly bills across **11 audited providers** (Firecrawl, ScraperAPI, ZenRows, Decodo, Apify, Bright Data, ScrapingBee, Oxylabs, Crawl4AI Cloud, Crawlbase, and ScrapeOps — plus Apache-2.0 Crawl4AI self-hosted baseline) with zero npm runtime dependencies.

---

## Key Measured Findings

### Benchmark #1: Raw HTML vs Headless Chrome vs Clean Markdown (Owned Fixtures)
- **Overall LLM input token reduction**: **62.6%** (`1,227` raw HTML tokens -> `459` clean Markdown tokens)
- **JS-hydrated SPA table reduction**: **74.8%** with **100% ground-truth recall** (plain HTTP fetch failed with `0%` recall on the SPA fixture)
- **Parsing overhead**: `< 3 ms` per page locally

### Benchmark #2: Built-In Vendor LLM JSON (+4-5x) vs Clean Markdown + External Flash LLM (100K Pages/mo)
- **Firecrawl Built-In JSON (5 cr/page, Growth)**: `$399.00/mo`
- **Firecrawl 1-Credit Markdown ($99 Standard) + External Flash LLM ($0.10/1M in / $0.40/1M out)**: `$155.19/mo` (**61.1% cheaper**)
- **Raw HTML (no Markdown stripping) + External Flash LLM**: `$230.30/mo` (**2.34x higher** LLM input token spend)
- **Honest nuance**: On `0%` anti-bot workloads, ScrapingBee Startup (`$99/mo` for 1M credits) absorbs `800K` AI-extract credits cleanly until `25x/75x` proxy multipliers kick in.

---

## Quick Start (Zero `npm install` Needed — Node.js >= 22)

```bash
# 1. Verify fixtures, ground truth, and deterministic 11-vendor pricing engine
npm test

# 2. Recompute Benchmark #2 (LLM JSON vs Clean Markdown TCO)
npm run bench:json-cost

# 3. Run Benchmark #1 locally (requires Chrome or Edge installed for headless DOM)
npm run bench:html-md
```

---

## Repository Structure

- `fixtures/` — Owned synthetic HTML, JS-hydrated SPA, and structured catalog fixtures
- `ground-truth.json` — Deterministic recall & anti-boilerplate assertions
- `data/vendors/*.json` — Audited single-source vendor pricing schemas (11 vendors)
- `lib/pricing-engine.mjs` — Pure ESM monthly billing & credit-multiplier calculator
- `run-benchmark.mjs` & `run-json-benchmark.mjs` — Reproducible CLI benchmark runners
- `results/` — Committed latest JSON outputs

---

## Affiliate Disclosure & Editorial Independence

Some outbound `/go/*` links on [webdataeval.com](https://webdataeval.com/) are affiliate links that may earn commissions at no extra cost to users (currently including active partner links disclosed on our site). **Editorial rules**:
- Affiliate relationships **never** affect pricing formulas, table sort order, benchmark fixtures, or "when not to buy" guidance.
- Non-affiliate and open-source zero-commission options (such as **Crawl4AI OSS** and **Crawl4AI Cloud**) are evaluated on identical terms and rank first whenever they are cheapest.
- No pay-to-rank placements exist; sponsored units, if offered, are explicitly labeled `Sponsored`.
- Full FTC Affiliate Disclosure: [https://webdataeval.com/disclosure/](https://webdataeval.com/disclosure/)

## License & Citation

- **`webdataeval-bench` repository harness & fixtures**: **MIT License** (see `LICENSE`).
- **Referenced upstream software**: **Crawl4AI** is licensed under **Apache-2.0**; **Firecrawl** open-source core is licensed under **AGPL-3.0**. (Note: Any third-party directory listing that mentions Apache-2.0 refers to Crawl4AI, not this MIT-licensed harness.)
- Fork, audit, and submit PRs if any vendor changes its billing multipliers. Please cite [WebDataEval Methodology](https://webdataeval.com/methodology/) when referencing benchmark figures.

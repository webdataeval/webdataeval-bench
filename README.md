# webdataeval-bench

**Reproducible, zero-third-party-target scraping & LLM extraction benchmark suite + deterministic 9-vendor billing engine**, maintained by **[WebDataEval](https://webdataeval.com/)**.

- Interactive 9-Vendor Cost Calculator: [https://webdataeval.com/calculators/web-scraping-api-cost/](https://webdataeval.com/calculators/web-scraping-api-cost/)
- Benchmark #1 Write-Up (HTML vs Headless Chrome vs Markdown): [https://webdataeval.com/benchmarks/html-vs-markdown-scraping-benchmark-2026/](https://webdataeval.com/benchmarks/html-vs-markdown-scraping-benchmark-2026/)
- Benchmark #2 Write-Up (Built-In Vendor JSON vs Markdown + Flash LLM): [https://webdataeval.com/benchmarks/llm-json-extraction-vs-markdown-cost-2026/](https://webdataeval.com/benchmarks/llm-json-extraction-vs-markdown-cost-2026/)
- Methodology & Disclosure: [https://webdataeval.com/methodology/](https://webdataeval.com/methodology/)

---

## Why This Repo Exists

Most web scraping comparisons either quote stale blog prices or run non-reproducible tests against third-party commercial websites. `webdataeval-bench` takes a strict engineering approach:

1. **Zero third-party websites scraped**: Every HTTP/browser/Markdown benchmark runs exclusively against owned synthetic fixtures served locally on `127.0.0.1` (`fixtures/static-docs.html`, `fixtures/spa-table.html`, `fixtures/structured-catalog.html`).
2. **Deterministic ground-truth recall**: `ground-truth.json` verifies headings, numeric figures, hydrated JavaScript tokens, missing-field markers, and zero nav/footer boilerplate leakage.
3. **Single-source audited pricing engine**: `data/vendors/*.json` + `lib/pricing-engine.mjs` model exact monthly bills across **9 audited providers** (Firecrawl, ScraperAPI, ZenRows, Decodo, Apify, Bright Data, ScrapingBee, Oxylabs, and Crawl4AI Cloud + Apache-2.0 self-hosted baseline) with zero npm runtime dependencies.

---

## Key Measured Findings

### Benchmark #1: Raw HTML vs Headless Chrome vs Clean Markdown (Owned Fixtures)
- **Overall LLM input token reduction**: **62.6%** (`1,227` raw HTML tokens → `459` clean Markdown tokens)
- **JS-hydrated SPA table reduction**: **74.8%** with **100% ground-truth recall** (plain HTTP fetch failed with `0%` recall on the SPA fixture)
- **Parsing overhead**: `< 3 ms` per page locally

### Benchmark #2: Built-In Vendor LLM JSON (+4–5×) vs Clean Markdown + External Flash LLM (100K Pages/mo)
- **Firecrawl Built-In JSON (5 cr/page, Growth)**: `$399.00/mo`
- **Firecrawl 1-Credit Markdown ($99 Standard) + External Flash LLM ($0.10/1M in · $0.40/1M out)**: `$155.19/mo` (**61.1% cheaper**)
- **Raw HTML (no Markdown stripping) + External Flash LLM**: `$230.30/mo` (**2.34× higher** LLM input token spend)
- **Honest nuance**: On `0%` anti-bot workloads, ScrapingBee Startup (`$99/mo` for 1M credits) absorbs `800K` AI-extract credits cleanly until `25×/75×` proxy multipliers kick in.

---

## Quick Start (Zero `npm install` Needed — Node.js >= 22)

```bash
# 1. Verify fixtures, ground truth, and deterministic 9-vendor pricing engine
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
- `data/vendors/*.json` — Audited single-source vendor pricing schemas (9 vendors)
- `lib/pricing-engine.mjs` — Pure ESM monthly billing & credit-multiplier calculator
- `run-benchmark.mjs` & `run-json-benchmark.mjs` — Reproducible CLI benchmark runners
- `results/` — Committed latest JSON outputs

## License & Citation

MIT License — fork, audit, and submit PRs if any vendor changes its billing multipliers. Please cite [WebDataEval Methodology](https://webdataeval.com/methodology/) when referencing benchmark figures.

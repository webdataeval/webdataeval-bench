#!/usr/bin/env node
/**
 * Reproducible Owned-Fixture Benchmark #2 (v1.0)
 * Topic: Built-In Vendor LLM JSON Extraction (+4/+5 credits or +$3/1K) vs 1-Credit Clean Markdown + External Flash LLM
 *
 * Strictly combines:
 *   1. Measured token counts & compression from bench/results/benchmark-latest.json (owned fixtures only)
 *   2. Exact single-source vendor pricing computed via site/src/lib/pricing-engine.mjs + data/vendors/*.json
 *   3. Disclosed reference Flash-class LLM API pricing ($0.10/1M input, $0.40/1M output)
 *
 * Zero third-party websites scraped; zero fabricated API telemetry.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateAllVendors } from './lib/pricing-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = __dirname;
const VENDORS = readdirSync(resolve(__dirname, 'data/vendors'))
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(resolve(__dirname, 'data/vendors', f), 'utf8')));

const bench1 = JSON.parse(readFileSync(resolve(__dirname, 'results/benchmark-latest.json'), 'utf8'));
const firecrawl = JSON.parse(readFileSync(resolve(REPO_ROOT, 'data/vendors/firecrawl.json'), 'utf8'));
const scrapingbee = JSON.parse(readFileSync(resolve(REPO_ROOT, 'data/vendors/scrapingbee.json'), 'utf8'));
const oxylabs = JSON.parse(readFileSync(resolve(REPO_ROOT, 'data/vendors/oxylabs.json'), 'utf8'));

// Reference Flash-class LLM pricing (explicitly disclosed so engineers can plug in their exact model rate)
const FLASH_LLM_REF = {
  label: 'Reference Flash-Class LLM ($0.10/1M input · $0.40/1M output)',
  inputPer1MTokensUsd: 0.10,
  outputPer1MTokensUsd: 0.40,
  promptOverheadTokens: 250,
  structuredOutputTokens: 220
};

function calcLlmCostPer100k(inputTokensPerPage) {
  const totalIn = (inputTokensPerPage + FLASH_LLM_REF.promptOverheadTokens) * 100_000;
  const totalOut = FLASH_LLM_REF.structuredOutputTokens * 100_000;
  const inCost = (totalIn / 1_000_000) * FLASH_LLM_REF.inputPer1MTokensUsd;
  const outCost = (totalOut / 1_000_000) * FLASH_LLM_REF.outputPer1MTokensUsd;
  return {
    inputTokensTotal: totalIn,
    outputTokensTotal: totalOut,
    llmCostUsd: Number((inCost + outCost).toFixed(2))
  };
}

// 1. Measured compact fixture averages from Benchmark #1 (3 owned synthetic pages)
const avgRawTokensFixture = Math.round(bench1.summary.totalRawHtmlTokens / bench1.summary.fixturesTested);
const avgMdTokensFixture = Math.round(bench1.summary.totalCleanMarkdownTokens / bench1.summary.fixturesTested);
const compressionRatio = Number((bench1.summary.totalCleanMarkdownTokens / bench1.summary.totalRawHtmlTokens).toFixed(4));

// 2. Scaled realistic production page model (12,000 raw HTML tokens -> compressed by measured 62.6% reduction)
const prodRawTokens = 12_000;
const prodMdTokens = Math.round(prodRawTokens * compressionRatio); // ~4,489 tokens

const fixtureRawLlm = calcLlmCostPer100k(avgRawTokensFixture);
const fixtureMdLlm = calcLlmCostPer100k(avgMdTokensFixture);
const prodRawLlm = calcLlmCostPer100k(prodRawTokens);
const prodMdLlm = calcLlmCostPer100k(prodMdTokens);

// 3. Exact single-source vendor bills via pricing-engine.mjs for 100,000 pages/mo (50% JS, 0% hard anti-bot)
const mdCalc = calculateAllVendors(VENDORS, {
  pagesPerMonth: 100_000,
  jsRenderPct: 50,
  antiBotPct: 0,
  jsonExtractPct: 0,
  antiBotMode: 'residential',
  billingCycle: 'monthly',
  includeSelfHostedRef: false,
  lang: 'en'
});
const jsonCalc = calculateAllVendors(VENDORS, {
  pagesPerMonth: 100_000,
  jsRenderPct: 50,
  antiBotPct: 0,
  jsonExtractPct: 100,
  antiBotMode: 'residential',
  billingCycle: 'monthly',
  includeSelfHostedRef: false,
  lang: 'en'
});

const byId = (calc, id) => calc.rows.find((r) => r.id === id);
const fcMd = byId(mdCalc, 'firecrawl');
const fcJson = byId(jsonCalc, 'firecrawl');
const c4Md = byId(mdCalc, 'crawl4ai-cloud');
const sbJson = byId(jsonCalc, 'scrapingbee');
const oxyJson = byId(jsonCalc, 'oxylabs');

const rows100k = [
  {
    id: 'crawl4ai-md-plus-flash',
    architectureEn: 'Crawl4AI Cloud Markdown + External Flash LLM',
    architectureZh: 'Crawl4AI Cloud 干净 Markdown + 外接轻量模型',
    scrapeCostUsd: c4Md.monthlyCostUsd,
    scrapePlan: `${c4Md.recommendedPlan} (${c4Md.breakdown})`,
    llmCostProdPageUsd: prodMdLlm.llmCostUsd,
    totalProdPage100kUsd: Number((c4Md.monthlyCostUsd + prodMdLlm.llmCostUsd).toFixed(2)),
    totalFixture100kUsd: Number((c4Md.monthlyCostUsd + fixtureMdLlm.llmCostUsd).toFixed(2)),
    evidenceType: 'single_source_vendor_plus_ref_llm'
  },
  {
    id: 'firecrawl-md-plus-flash',
    architectureEn: 'Firecrawl 1-Credit Markdown + External Flash LLM',
    architectureZh: 'Firecrawl 1 积分 Markdown + 外接轻量模型',
    scrapeCostUsd: fcMd.monthlyCostUsd,
    scrapePlan: `${fcMd.recommendedPlan} (${fcMd.breakdown})`,
    llmCostProdPageUsd: prodMdLlm.llmCostUsd,
    totalProdPage100kUsd: Number((fcMd.monthlyCostUsd + prodMdLlm.llmCostUsd).toFixed(2)),
    totalFixture100kUsd: Number((fcMd.monthlyCostUsd + fixtureMdLlm.llmCostUsd).toFixed(2)),
    evidenceType: 'single_source_vendor_plus_ref_llm'
  },
  {
    id: 'firecrawl-raw-html-plus-flash',
    architectureEn: 'Firecrawl 1-Credit Raw HTML + External Flash LLM (No Stripping)',
    architectureZh: 'Firecrawl 1 积分原始 HTML + 外接轻量模型（未洗正文）',
    scrapeCostUsd: fcMd.monthlyCostUsd,
    scrapePlan: `${fcMd.recommendedPlan} (${fcMd.breakdown})`,
    llmCostProdPageUsd: prodRawLlm.llmCostUsd,
    totalProdPage100kUsd: Number((fcMd.monthlyCostUsd + prodRawLlm.llmCostUsd).toFixed(2)),
    totalFixture100kUsd: Number((fcMd.monthlyCostUsd + fixtureRawLlm.llmCostUsd).toFixed(2)),
    evidenceType: 'single_source_vendor_plus_ref_llm'
  },
  {
    id: 'scrapingbee-builtin-json',
    architectureEn: 'ScrapingBee Built-In AI Extract (+5 cr/page on top of 1x/5x)',
    architectureZh: 'ScrapingBee 内置 AI 提取（在 1×/5× 基础上再 +5 积分/页）',
    scrapeCostUsd: sbJson.monthlyCostUsd,
    scrapePlan: `${sbJson.recommendedPlan} (${sbJson.breakdown})`,
    llmCostProdPageUsd: 0,
    totalProdPage100kUsd: sbJson.monthlyCostUsd,
    totalFixture100kUsd: sbJson.monthlyCostUsd,
    evidenceType: 'published_vendor_rate_only'
  },
  {
    id: 'firecrawl-builtin-json',
    architectureEn: 'Firecrawl Built-In JSON Extraction (1 + 4 = 5 cr/page)',
    architectureZh: 'Firecrawl 内置 AI JSON 提取（1 + 4 = 5 积分/页）',
    scrapeCostUsd: fcJson.monthlyCostUsd,
    scrapePlan: `${fcJson.recommendedPlan} (${fcJson.breakdown})`,
    llmCostProdPageUsd: 0,
    totalProdPage100kUsd: fcJson.monthlyCostUsd,
    totalFixture100kUsd: fcJson.monthlyCostUsd,
    evidenceType: 'published_vendor_rate_only'
  },
  {
    id: 'oxylabs-builtin-ai',
    architectureEn: 'Oxylabs Built-In AI Parsing (+$3.00/1K add-on)',
    architectureZh: 'Oxylabs 内置 AI 解析（+$3.00/千页加价）',
    scrapeCostUsd: oxyJson.monthlyCostUsd,
    scrapePlan: `${oxyJson.recommendedPlan} (${oxyJson.breakdown})`,
    llmCostProdPageUsd: 0,
    totalProdPage100kUsd: oxyJson.monthlyCostUsd,
    totalFixture100kUsd: oxyJson.monthlyCostUsd,
    evidenceType: 'published_vendor_rate_only'
  }
];

const firecrawlSavingsPct = Number(
  (((fcJson.monthlyCostUsd - rows100k[1].totalProdPage100kUsd) / fcJson.monthlyCostUsd) * 100).toFixed(1)
);
const rawHtmlVsMdLlmRatio = Number((prodRawLlm.llmCostUsd / prodMdLlm.llmCostUsd).toFixed(2));

const result = {
  version: '1.0',
  runDate: '2026-12-20',
  methodology: {
    fixtureSource: 'bench/results/benchmark-latest.json (3 owned synthetic fixtures)',
    vendorSource: 'site/src/lib/pricing-engine.mjs + data/vendors/*.json',
    flashLlmReference: FLASH_LLM_REF,
    measuredCompression: {
      fixturesTested: bench1.summary.fixturesTested,
      avgRawHtmlTokensFixture: avgRawTokensFixture,
      avgCleanMarkdownTokensFixture: avgMdTokensFixture,
      overallTokenReductionPct: bench1.summary.overallTokenReductionPct,
      headlessMarkdownPassRate: `${bench1.summary.headlessMarkdownPassed}/${bench1.summary.fixturesTested}`,
      staticHttpPassRate: `${bench1.summary.staticHttpPassed}/${bench1.summary.fixturesTested}`
    },
    productionPageScaleModel: {
      workload: '100,000 pages/mo · 50% static / 50% JS · 0% hard anti-bot · 100% structured JSON extraction',
      assumedRawHtmlTokensPerPage: prodRawTokens,
      derivedMarkdownTokensPerPage: prodMdTokens
    }
  },
  surchargeAudit: {
    firecrawlJsonExtraCredits: firecrawl.creditRules.jsonExtractionAddonCredits,
    scrapingbeeAiExtractExtraCredits: scrapingbee.creditRules.aiExtractionAddonCredits,
    oxylabsAiAddonPer1kUsd: oxylabs.plans[0].aiParsingAddonPer1kUsd
  },
  summary: {
    firecrawlBuiltInJson100kUsd: fcJson.monthlyCostUsd,
    firecrawlMarkdownPlusFlash100kUsd: rows100k[1].totalProdPage100kUsd,
    crawl4aiMarkdownPlusFlash100kUsd: rows100k[0].totalProdPage100kUsd,
    scrapingbeeBuiltInAi100kUsd: sbJson.monthlyCostUsd,
    oxylabsBuiltInAi100kUsd: oxyJson.monthlyCostUsd,
    firecrawlSavingsByDecouplingPct: firecrawlSavingsPct,
    rawHtmlVsMarkdownLlmCostRatio: rawHtmlVsMdLlmRatio
  },
  rows100k
};

const outPath = resolve(__dirname, 'results/json-benchmark-latest.json');
writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
console.log('JSON Extraction Cost Benchmark complete -> bench/results/json-benchmark-latest.json');
console.log(JSON.stringify(result.summary, null, 2));

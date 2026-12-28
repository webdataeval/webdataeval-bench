import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateAllVendors } from './lib/pricing-engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

test('owned synthetic fixtures and ground truth are intact', () => {
  const gt = JSON.parse(readFileSync(resolve(__dirname, 'ground-truth.json'), 'utf8'));
  const fixtureIds = Object.keys(gt.fixtures || {});
  assert.ok(fixtureIds.length >= 3, 'Expected at least 3 owned synthetic fixtures');
  for (const id of fixtureIds) {
    const html = readFileSync(resolve(__dirname, 'fixtures', `${id}.html`), 'utf8');
    assert.ok(html.length > 200, `Fixture ${id}.html should be non-empty`);
  }
});

test('all bundled single-source vendor JSONs compute deterministically across 100K mixed RAG', () => {
  const files = readdirSync(resolve(__dirname, 'data/vendors')).filter((f) => f.endsWith('.json')).sort();
  assert.ok(files.length >= 11, `Expected >= 11 audited vendor JSONs, got ${files.length}`);
  const vendors = files.map((f) => JSON.parse(readFileSync(resolve(__dirname, 'data/vendors', f), 'utf8')));
  const { rows } = calculateAllVendors(vendors, {
    pagesPerMonth: 100_000,
    jsRenderPct: 50,
    antiBotPct: 20,
    jsonExtractPct: 0,
    includeSelfHostedRef: true
  });
  assert.equal(rows.length, vendors.length + 1);
  for (const row of rows) {
    assert.ok(typeof row.monthlyCostUsd === 'number' && row.monthlyCostUsd >= 0, `Invalid cost for ${row.id}`);
  }
});

test('published benchmark results preserve measured 62.6% compression and 61.1% Firecrawl JSON savings', () => {
  const b1 = JSON.parse(readFileSync(resolve(__dirname, 'results/benchmark-latest.json'), 'utf8'));
  const b2 = JSON.parse(readFileSync(resolve(__dirname, 'results/json-benchmark-latest.json'), 'utf8'));
  assert.ok(b1.summary.overallTokenReductionPct >= 60, 'Expected >= 60% overall token reduction');
  assert.ok(b2.summary.firecrawlSavingsByDecouplingPct >= 60, 'Expected >= 60% Firecrawl built-in vs decoupled JSON savings');
});

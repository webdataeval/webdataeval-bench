#!/usr/bin/env node
/**
 * Reproducible Owned-Fixture Benchmark Runner (v1.0)
 * Strictly runs against local owned fixtures in bench/fixtures/ — never third-party sites.
 * Measures real HTTP fetch vs Headless Chrome DOM dump vs Clean Markdown extraction
 * against bench/ground-truth.json and writes bench/results/benchmark-latest.json.
 */
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = resolve(__dirname, 'fixtures');
const RESULTS_DIR = resolve(__dirname, 'results');
const GROUND_TRUTH = JSON.parse(readFileSync(resolve(__dirname, 'ground-truth.json'), 'utf8'));

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error('No headless Chromium/Edge binary found for benchmark.');
}

function estimateTokens(text) {
  // Standard ~4 chars/token English technical approximation (explicitly disclosed)
  return Math.max(1, Math.ceil(String(text || '').length / 4));
}

function htmlToCleanMarkdown(html) {
  let body = html;
  const mainMatch = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch) body = mainMatch[1];

  // Strip chrome & non-content tags
  body = body
    .replace(/<(script|style|header|nav|footer|noscript)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_, code) => `\n\`\`\`\n${code.trim()}\n\`\`\`\n`)
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `\n# ${t.trim()}\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n## ${t.trim()}\n`)
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `\n### ${t.trim()}\n`)
    .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, row) => {
      const cells = [...row.matchAll(/<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi)].map((m) =>
        m[1].replace(/<[^>]+>/g, '').trim()
      );
      return cells.length ? `| ${cells.join(' | ')} |\n` : '';
    })
    .replace(/<(?:p|li|article|div|span)[^>]*>/gi, '\n')
    .replace(/<\/(?:p|li|article|div|span|table|thead|tbody|section)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return body;
}

function scoreFixture(id, outputText, isRawHtml = false) {
  const gt = GROUND_TRUTH.fixtures[id];
  const scorable = isRawHtml
    ? outputText
        .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
    : outputText;
  if (id === 'static-docs') {
    const headingsFound = gt.requiredHeadings.filter((h) => scorable.includes(h)).length;
    const numsFound = gt.requiredNumbers.filter((n) => scorable.includes(n)).length;
    const boilerplateLeaked = gt.forbiddenBoilerplate.some((b) => scorable.includes(b));
    const recallPct = Math.round(((headingsFound + numsFound) / (gt.requiredHeadings.length + gt.requiredNumbers.length)) * 100);
    return {
      passed: recallPct === 100 && !boilerplateLeaked,
      recallPct,
      boilerplateLeaked,
      detail: `${headingsFound}/${gt.requiredHeadings.length} headings, ${numsFound}/${gt.requiredNumbers.length} figures, boilerplate=${boilerplateLeaked ? 'leaked' : 'clean'}`
    };
  }
  if (id === 'spa-table') {
    const tokensFound = gt.requiredTokens.filter((t) => scorable.includes(t)).length;
    const hasPlaceholder = scorable.includes(gt.forbiddenPlaceholder);
    const recallPct = Math.round((tokensFound / gt.requiredTokens.length) * 100);
    return {
      passed: recallPct === 100 && !hasPlaceholder,
      recallPct,
      boilerplateLeaked: hasPlaceholder,
      detail: `${tokensFound}/${gt.requiredTokens.length} hydrated tokens, placeholder=${hasPlaceholder ? 'present' : 'replaced'}`
    };
  }
  if (id === 'structured-catalog') {
    const namesFound = gt.expectedItems.filter((item) => scorable.includes(item.name)).length;
    const nullHandled = scorable.includes('Not disclosed') && scorable.includes('Contact Sales');
    const recallPct = Math.round((namesFound / gt.expectedItems.length) * 100);
    return {
      passed: recallPct === 100 && nullHandled,
      recallPct,
      boilerplateLeaked: false,
      detail: `${namesFound}/${gt.expectedItems.length} catalog items, null/custom markers=${nullHandled ? 'preserved' : 'missing'}`
    };
  }
  throw new Error(`Unknown fixture: ${id}`);
}

async function run() {
  const chromeBin = findChromeBinary();
  const server = http.createServer((req, res) => {
    const name = (req.url || '/').replace(/^\//, '');
    const full = resolve(FIXTURES_DIR, name);
    if (!full.startsWith(FIXTURES_DIR) || !existsSync(full)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(readFileSync(full, 'utf8'));
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const fixtureIds = ['static-docs', 'spa-table', 'structured-catalog'];
  const fixtureResults = [];

  try {
    for (const id of fixtureIds) {
      const url = `http://127.0.0.1:${port}/${id}.html`;

      // Method 1: Raw Static HTTP Fetch (average of 5 runs)
      let httpHtml = '';
      const httpTimes = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        const resp = await fetch(url);
        httpHtml = await resp.text();
        httpTimes.push(performance.now() - t0);
      }
      const httpAvgMs = Number((httpTimes.reduce((a, b) => a + b, 0) / httpTimes.length).toFixed(1));

      // Method 2: Headless Chrome JS Render (isolated temp profile + virtual-time-budget 1500ms)
      const tmpProfile = mkdtempSync(join(tmpdir(), 'wde-bench-'));
      let renderedHtml = '';
      const chromeT0 = performance.now();
      try {
        const { stdout } = await execFileAsync(
          chromeBin,
          [
            '--headless=new',
            `--user-data-dir=${tmpProfile}`,
            '--disable-gpu',
            '--no-sandbox',
            '--no-first-run',
            '--disable-extensions',
            '--virtual-time-budget=1500',
            '--dump-dom',
            url
          ],
          { encoding: 'utf8', timeout: 20_000, maxBuffer: 5 * 1024 * 1024 }
        );
        renderedHtml = stdout;
      } finally {
        rmSync(tmpProfile, { recursive: true, force: true });
      }
      const chromeMs = Number((performance.now() - chromeT0).toFixed(0));

      // Method 3: Headless Chrome + Clean Markdown Extraction
      const mdT0 = performance.now();
      const cleanMd = htmlToCleanMarkdown(renderedHtml);
      const mdParseMs = Number((performance.now() - mdT0).toFixed(2));

      const rawHtmlTokens = estimateTokens(renderedHtml);
      const cleanMdTokens = estimateTokens(cleanMd);
      const tokenSavingsPct = Number((((rawHtmlTokens - cleanMdTokens) / rawHtmlTokens) * 100).toFixed(1));

      fixtureResults.push({
        id,
        file: `bench/fixtures/${id}.html`,
        staticHttp: {
          avgMs: httpAvgMs,
          bytes: Buffer.byteLength(httpHtml, 'utf8'),
          estTokens: estimateTokens(httpHtml),
          score: scoreFixture(id, httpHtml, true)
        },
        headlessDom: {
          ms: chromeMs,
          bytes: Buffer.byteLength(renderedHtml, 'utf8'),
          estTokens: rawHtmlTokens,
          score: scoreFixture(id, renderedHtml, true)
        },
        headlessMarkdown: {
          totalMs: Number((chromeMs + mdParseMs).toFixed(1)),
          parseMs: mdParseMs,
          bytes: Buffer.byteLength(cleanMd, 'utf8'),
          estTokens: cleanMdTokens,
          tokenSavingsPct,
          score: scoreFixture(id, cleanMd, false)
        }
      });
    }
  } finally {
    server.close();
  }

  const totalRawTokens = fixtureResults.reduce((s, f) => s + f.headlessDom.estTokens, 0);
  const totalMdTokens = fixtureResults.reduce((s, f) => s + f.headlessMarkdown.estTokens, 0);
  const overallTokenReductionPct = Number((((totalRawTokens - totalMdTokens) / totalRawTokens) * 100).toFixed(1));

  const output = {
    version: '1.0',
    runDate: '2026-12-20',
    environment: {
      runtime: `Node ${process.version}`,
      headlessEngine: 'Local Chromium (--headless=new --virtual-time-budget=1500)',
      targetScope: 'Owned synthetic HTML/SPA fixtures in bench/fixtures/ (zero third-party sites tested)',
      tokenFormula: 'ceil(chars / 4) approximation'
    },
    summary: {
      fixturesTested: fixtureResults.length,
      staticHttpPassed: fixtureResults.filter((f) => f.staticHttp.score.passed).length,
      headlessDomPassed: fixtureResults.filter((f) => f.headlessDom.score.passed).length,
      headlessMarkdownPassed: fixtureResults.filter((f) => f.headlessMarkdown.score.passed).length,
      totalRawHtmlTokens: totalRawTokens,
      totalCleanMarkdownTokens: totalMdTokens,
      overallTokenReductionPct
    },
    fixtures: fixtureResults
  };

  mkdirSync(RESULTS_DIR, { recursive: true });
  const outPath = resolve(RESULTS_DIR, 'benchmark-latest.json');
  writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log('Benchmark completed:', outPath);
  console.log(JSON.stringify(output.summary, null, 2));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

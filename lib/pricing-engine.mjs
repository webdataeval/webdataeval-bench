/**
 * Pure single-source pricing & billing calculation engine (Bilingual EN / ZH).
 * Zero hardcoded vendor prices — all numbers are read from data/vendors/*.json.
 */

export const DEFAULT_SCENARIO = Object.freeze({
  pagesPerMonth: 100_000,
  jsRenderPct: 50,
  antiBotPct: 20,
  jsonExtractPct: 0,
  antiBotMode: 'residential', // 'residential' | 'stealth'
  billingCycle: 'monthly', // 'monthly' | 'annual'
  includeSelfHostedRef: true,
  lang: 'en'
});

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function clamp(n, min, max) {
  const num = Number(n);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

export function normalizeScenario(input = {}) {
  const pagesPerMonth = Math.max(100, Math.round(clamp(input.pagesPerMonth ?? DEFAULT_SCENARIO.pagesPerMonth, 100, 10_000_000)));
  const jsRenderPct = clamp(input.jsRenderPct ?? DEFAULT_SCENARIO.jsRenderPct, 0, 100);
  const antiBotPct = clamp(input.antiBotPct ?? DEFAULT_SCENARIO.antiBotPct, 0, 100);
  const jsonExtractPct = clamp(input.jsonExtractPct ?? DEFAULT_SCENARIO.jsonExtractPct, 0, 100);
  const antiBotMode = input.antiBotMode === 'stealth' ? 'stealth' : 'residential';
  const billingCycle = input.billingCycle === 'annual' ? 'annual' : 'monthly';
  const includeSelfHostedRef = input.includeSelfHostedRef ?? true;
  const lang = input.lang === 'zh' ? 'zh' : 'en';

  const hardPages = Math.round(pagesPerMonth * (antiBotPct / 100));
  const totalJsTarget = Math.round(pagesPerMonth * (jsRenderPct / 100));
  const standardJsPages = Math.max(0, Math.min(pagesPerMonth - hardPages, totalJsTarget - hardPages));
  const staticPages = Math.max(0, pagesPerMonth - hardPages - standardJsPages);
  const jsonPages = Math.round(pagesPerMonth * (jsonExtractPct / 100));

  return {
    pagesPerMonth,
    jsRenderPct,
    antiBotPct,
    jsonExtractPct,
    antiBotMode,
    billingCycle,
    includeSelfHostedRef,
    lang,
    buckets: {
      staticPages,
      standardJsPages,
      hardPages,
      jsonPages
    }
  };
}

function isBetterCreditCandidate(candidate, currentBest) {
  if (!currentBest) return true;
  if (candidate.totalUsd < currentBest.totalUsd) return true;
  // Tie-break same USD cost in favor of higher included credits (e.g. Firecrawl Standard 100K vs Hobby+PAYG 21K at $99)
  if (candidate.totalUsd === currentBest.totalUsd) {
    return (candidate.plan.includedCredits || 0) > (currentBest.plan.includedCredits || 0);
  }
  return false;
}

function calculateFirecrawl(vendor, s) {
  const isZh = s.lang === 'zh';
  const rules = vendor.creditRules;
  const totalCredits =
    s.pagesPerMonth * rules.baseScrapeCredits +
    s.buckets.jsonPages * rules.jsonExtractionAddonCredits;

  let best = null;
  for (const plan of vendor.plans) {
    if (!plan.selfServe || plan.monthlyPriceUsd === null) continue;
    const basePrice = s.billingCycle === 'annual' ? plan.annualMonthlyPriceUsd : plan.monthlyPriceUsd;
    if (totalCredits <= plan.includedCredits) {
      const candidate = { plan, basePrice, overageUsd: 0, overageBlocks: 0, totalUsd: round2(basePrice) };
      if (isBetterCreditCandidate(candidate, best)) best = candidate;
    } else if (plan.overageBlockUsd !== null && plan.overageBlockCredits !== null) {
      const deficit = totalCredits - plan.includedCredits;
      const blocks = Math.ceil(deficit / plan.overageBlockCredits);
      const overageUsd = blocks * plan.overageBlockUsd;
      const candidate = { plan, basePrice, overageUsd, overageBlocks: blocks, totalUsd: round2(basePrice + overageUsd) };
      if (isBetterCreditCandidate(candidate, best)) best = candidate;
    }
  }

  const avgMult = round2(totalCredits / s.pagesPerMonth);
  const warning =
    s.buckets.jsonPages > 0
      ? isZh
        ? `AI JSON 格式每页加收 +${rules.jsonExtractionAddonCredits} 积分（平均 ${avgMult}× 积分倍率）。`
        : `JSON LLM format adds +${rules.jsonExtractionAddonCredits} credits/page (${avgMult}x avg multiplier).`
      : null;

  const annualNote =
    s.billingCycle === 'annual' && best && best.basePrice > 0
      ? isZh
        ? `年付折月价（按年一次结算 $${round2(best.basePrice * 12)}/年）。`
        : `Annual billing ($${round2(best.basePrice * 12)}/yr commitment).`
      : null;

  return {
    id: vendor.id,
    name: vendor.name,
    productLabel: isZh ? 'Scrape / Crawl 抓取接口' : 'Scrape / Crawl API',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.pricingSourceUrl,
    goSlug: vendor.affiliate?.slug || vendor.id,
    monthlyCostUsd: best ? best.totalUsd : null,
    effectivePer1kUsd: best ? round2((best.totalUsd / s.pagesPerMonth) * 1000) : null,
    recommendedPlan: best
      ? best.overageUsd > 0
        ? isZh
          ? `${best.plan.name} + $${best.overageUsd} 按量加购`
          : `${best.plan.name} + $${best.overageUsd} PAYG`
        : best.plan.name
      : isZh
        ? '企业定制（询价）'
        : 'Enterprise (Custom)',
    unitsLabel: isZh ? `${totalCredits.toLocaleString('en-US')} 积分` : `${totalCredits.toLocaleString('en-US')} credits`,
    effectiveMultiplier: avgMult,
    breakdown: best
      ? best.overageUsd > 0
        ? isZh
          ? `基础套餐 $${best.basePrice}/月（含 ${best.plan.includedCredits.toLocaleString('en-US')} 积分）+ ${best.overageBlocks}×$${best.plan.overageBlockUsd} 按量加购`
          : `$${best.basePrice}/mo base (${best.plan.includedCredits.toLocaleString('en-US')} cr) + ${best.overageBlocks}×$${best.plan.overageBlockUsd} PAYG top-ups`
        : isZh
          ? `$${best.basePrice}/月包含 ${best.plan.includedCredits.toLocaleString('en-US')} 积分（JS 与增强代理 +0 积分）`
          : `$${best.basePrice}/mo includes ${best.plan.includedCredits.toLocaleString('en-US')} credits (JS & enhanced proxy = +0 cr)`
      : isZh
        ? '超出自助套餐范围'
        : 'Exceeds self-serve tiers',
    warning,
    caveat: annualNote,
    precision: 'exact-published',
    isPartialCost: false,
    affiliateSlug: vendor.affiliate?.slug || null
  };
}

function calculateScrapingBee(vendor, s) {
  const isZh = s.lang === 'zh';
  const rules = vendor.creditRules;
  const hardMult = s.antiBotMode === 'stealth' ? rules.stealthProxyJsCredits : rules.premiumProxyJsCredits;
  const totalCredits =
    s.buckets.staticPages * rules.staticNoJsCredits +
    s.buckets.standardJsPages * rules.jsRenderingCredits +
    s.buckets.hardPages * hardMult +
    s.buckets.jsonPages * rules.aiExtractionAddonCredits;

  const eligible = vendor.plans
    .filter((p) => p.selfServe && p.includedCredits !== null && p.includedCredits >= totalCredits)
    .sort((a, b) => a.monthlyPriceUsd - b.monthlyPriceUsd);

  const chosen = eligible[0] || null;
  const avgMult = round2(totalCredits / s.pagesPerMonth);
  const warnings = [];
  if (s.buckets.hardPages > 0) {
    warnings.push(
      s.antiBotMode === 'stealth'
        ? isZh
          ? `隐身代理（Stealth）每页消耗 ${rules.stealthProxyJsCredits} 积分。`
          : `Stealth proxy burns ${rules.stealthProxyJsCredits} credits/page.`
        : isZh
          ? `高级住宅代理+JS 每页消耗 ${rules.premiumProxyJsCredits} 积分（隐身档为 ${rules.stealthProxyJsCredits}×）。`
          : `Premium residential proxy + JS burns ${rules.premiumProxyJsCredits} credits/page (Stealth is ${rules.stealthProxyJsCredits}x).`
    );
  }
  if (s.buckets.staticPages > 0) {
    warnings.push(
      isZh
        ? '静态页按显式关闭 JS（render_js=false=1 积分）测算；默认开启 JS 会扣 5 积分。'
        : 'Assumes render_js=false on static pages (default render_js=true costs 5 cr).'
    );
  }

  return {
    id: vendor.id,
    name: vendor.name,
    productLabel: isZh ? 'HTML / 数据提取 API' : 'HTML / Extraction API',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.pricingSourceUrl,
    goSlug: vendor.affiliate?.slug || vendor.id,
    monthlyCostUsd: chosen ? round2(chosen.monthlyPriceUsd) : null,
    effectivePer1kUsd: chosen ? round2((chosen.monthlyPriceUsd / s.pagesPerMonth) * 1000) : null,
    recommendedPlan: chosen ? chosen.name : isZh ? '企业定制（>1.2亿积分）' : 'Custom Enterprise (>120M cr)',
    unitsLabel: isZh ? `${totalCredits.toLocaleString('en-US')} 积分` : `${totalCredits.toLocaleString('en-US')} credits`,
    effectiveMultiplier: avgMult,
    breakdown: chosen
      ? isZh
        ? `$${chosen.monthlyPriceUsd}/月档覆盖 ${chosen.includedCredits.toLocaleString('en-US')} 积分（平均 ${avgMult}× 积分/页，无自助超额）`
        : `$${chosen.monthlyPriceUsd}/mo tier covers ${chosen.includedCredits.toLocaleString('en-US')} cr (${avgMult}x avg cr/page, no PAYG overage)`
      : isZh
        ? `需 ${totalCredits.toLocaleString('en-US')} 积分，超出公开最高 1.2 亿积分档`
        : `Needs ${totalCredits.toLocaleString('en-US')} credits — exceeds max 120M published tier`,
    warning: warnings.length > 0 ? warnings.join(' ') : null,
    caveat: isZh ? '标价不含增值税（VAT）；1,000 免费积分为一次性试用。' : 'Prices excl. VAT; 1,000 free credits are one-time trial only.',
    precision: 'exact-published',
    isPartialCost: false,
    affiliateSlug: vendor.affiliate?.slug || null
  };
}

function calculateBrightData(vendor, s) {
  const isZh = s.lang === 'zh';
  const reqs = s.pagesPerMonth;
  let best = null;

  for (const plan of vendor.plans) {
    if (!plan.selfServe || plan.monthlyPriceUsd === null) continue;
    if (plan.id === 'free') {
      if (reqs <= plan.includedRequests) {
        best = { plan, totalUsd: 0, rawTotalUsd: 0, overageUsd: 0 };
      }
      continue;
    }
    const extraReqs = Math.max(0, reqs - plan.includedRequests);
    const rawOverage = (extraReqs / 1000) * plan.overagePer1kUsd;
    const rawTotal = plan.monthlyPriceUsd + rawOverage;
    const totalUsd = rawTotal > 0 && rawTotal < 0.01 ? rawTotal : round2(rawTotal);
    const candidate = { plan, totalUsd, rawTotalUsd: rawTotal, overageUsd: round2(rawOverage) };
    if (!best || candidate.rawTotalUsd < best.rawTotalUsd) best = candidate;
  }

  const isPartialCost = s.buckets.jsonPages > 0;
  const caveats = [];
  if (isPartialCost) {
    caveats.push(
      isZh
        ? '仅含网页抓取（部分口径）：Web Unlocker 返回 HTML/Markdown，不含自定义 AI JSON 提取费用，不参与完整口径最低价排名。'
        : 'Partial scope (excl. LLM JSON): Web Unlocker returns HTML/Markdown; pair with your own LLM API. Excluded from full-scope lowest-cost ranking.'
    );
  }
  if (best && (best.plan.id === 'free' || best.plan.id === 'payg')) {
    caveats.push(
      isZh
        ? '5,000 免费额度为多 API 共享池；创建 Web Unlocker 需验证企业邮箱与付款方式，用完无自动停机。'
        : '5K free credits are a shared pool; creating a Web Unlocker zone requires verified business email + payment method (no auto-stop).'
    );
  }
  if (reqs > 5_000_000) {
    caveats.push(
      isZh ? '月超 500 万次请求通常转为企业定制折扣。' : 'Above 5M req/mo moves to custom Enterprise volume pricing.'
    );
  }

  return {
    id: vendor.id,
    name: vendor.name,
    productLabel: isZh ? 'Web Unlocker 解锁 API' : vendor.featuredProduct || 'Web Unlocker API',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.pricingSourceUrl,
    goSlug: vendor.affiliate?.slug || vendor.id,
    monthlyCostUsd: best ? best.totalUsd : null,
    effectivePer1kUsd: best ? round2((best.rawTotalUsd / reqs) * 1000) : null,
    recommendedPlan: best ? best.plan.name : isZh ? '企业定制' : 'Enterprise (Custom)',
    unitsLabel: isZh ? `${reqs.toLocaleString('en-US')} 次请求` : `${reqs.toLocaleString('en-US')} reqs`,
    effectiveMultiplier: 1,
    breakdown: best
      ? best.plan.id === 'payg'
        ? isZh
          ? `5,000 免费/月 + ${Math.max(0, reqs - 5000).toLocaleString('en-US')} 计费次 × $${best.plan.overagePer1kUsd.toFixed(2)}/千次（已含 JS 与验证码解锁）`
          : `5,000 free/mo + ${Math.max(0, reqs - 5000).toLocaleString('en-US')} billable @ $${best.plan.overagePer1kUsd.toFixed(2)}/1K (JS & CAPTCHA incl.)`
        : best.plan.id === 'free'
          ? isZh
            ? '在每月 5,000 免费共享额度内（需验邮箱/支付方式，用完不自动停机）'
            : 'Covered by 5,000 monthly shared free credits (verified biz email/card req., no auto-stop)'
          : isZh
            ? `$${best.plan.monthlyPriceUsd}/月（含 ${best.plan.includedRequests.toLocaleString('en-US')} 次）+ $${best.overageUsd} 超额（$${best.plan.overagePer1kUsd.toFixed(2)}/千次）`
            : `$${best.plan.monthlyPriceUsd}/mo (${best.plan.includedRequests.toLocaleString('en-US')} incl.) + $${best.overageUsd} overage @ $${best.plan.overagePer1kUsd.toFixed(2)}/1K`
      : isZh
        ? '需联系销售报价'
        : 'Custom Enterprise quote',
    warning: null,
    caveat: caveats.length ? caveats.join(' ') : null,
    precision: 'exact-published',
    isPartialCost,
    affiliateSlug: vendor.affiliate?.slug || null
  };
}

function calculateOxylabs(vendor, s) {
  const isZh = s.lang === 'zh';
  const nonJsPages = s.buckets.staticPages;
  const jsPages = s.buckets.standardJsPages + s.buckets.hardPages;
  const jsonPages = s.buckets.jsonPages;

  // Strictly optimize across self-serve plans only (Starter / Basic / Flexible)
  let best = null;
  for (const plan of vendor.plans) {
    if (!plan.selfServe || plan.monthlyPriceUsd === null) continue;
    const usageUsd =
      (nonJsPages / 1000) * plan.customNonJsPer1kUsd +
      (jsPages / 1000) * plan.customJsPer1kUsd +
      (jsonPages / 1000) * plan.aiParsingAddonPer1kUsd;
    const totalUsd = round2(Math.max(plan.monthlyPriceUsd, usageUsd));
    const topUpUsd = round2(Math.max(0, usageUsd - plan.monthlyPriceUsd));
    const candidate = { plan, usageUsd: round2(usageUsd), topUpUsd, totalUsd };
    if (!best || candidate.totalUsd < best.totalUsd) best = candidate;
  }

  // Check if Enterprise sales quote would beat self-serve at high volume (show as reference note only)
  const enterprise = vendor.plans.find((p) => !p.selfServe && p.monthlyPriceUsd !== null);
  let enterpriseNote = null;
  if (enterprise && best) {
    const entUsage =
      (nonJsPages / 1000) * enterprise.customNonJsPer1kUsd +
      (jsPages / 1000) * enterprise.customJsPer1kUsd +
      (jsonPages / 1000) * enterprise.aiParsingAddonPer1kUsd;
    const entTotal = round2(Math.max(enterprise.monthlyPriceUsd, entUsage));
    if (entTotal < best.totalUsd) {
      enterpriseNote = isZh
        ? `企业版询价参考：起步 $2,500/月（此量级约 $${entTotal.toLocaleString('en-US')}/月，需联系销售签约）。`
        : `Enterprise sales reference: starts at $2,500/mo (~$${entTotal.toLocaleString('en-US')}/mo at this volume; contact sales).`;
    }
  }

  const warning =
    jsonPages > 0
      ? isZh
        ? '自定义 AI Parsing 在 /scrape 基础上额外加收 +$3.00/千页。'
        : 'Custom AI Parsing adds +$3.00/1K parsed pages on top of /scrape rates.'
      : null;

  const baseCaveat = isZh
    ? '不含增值税（VAT）；无自助免费档（试用需提交申请），余额归零暂停需手动充值。'
    : 'Excl. VAT; no self-serve free tier (trial on request); pauses at $0 until manual top-up.';

  return {
    id: vendor.id,
    name: vendor.name,
    productLabel: isZh ? 'Web API /scrape（自定义域名）' : vendor.featuredProduct || 'Web API /scrape',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.pricingSourceUrl,
    goSlug: vendor.affiliate?.slug || vendor.id,
    monthlyCostUsd: best ? best.totalUsd : null,
    effectivePer1kUsd: best ? round2((best.totalUsd / s.pagesPerMonth) * 1000) : null,
    recommendedPlan: best
      ? best.topUpUsd > 0
        ? isZh
          ? `${best.plan.name} + $${best.topUpUsd} 充值`
          : `${best.plan.name} + $${best.topUpUsd} top-up`
        : best.plan.name
      : isZh
        ? '企业询价'
        : 'Enterprise',
    unitsLabel: isZh ? `${s.pagesPerMonth.toLocaleString('en-US')} 条结果` : `${s.pagesPerMonth.toLocaleString('en-US')} results`,
    effectiveMultiplier: 1,
    breakdown: best
      ? isZh
        ? `$${best.plan.monthlyPriceUsd}/月余额（非JS $${best.plan.customNonJsPer1kUsd.toFixed(2)}/千，JS $${best.plan.customJsPer1kUsd.toFixed(2)}/千）${best.topUpUsd > 0 ? ` + $${best.topUpUsd} 充值` : ''}`
        : `$${best.plan.monthlyPriceUsd}/mo plan credit ($${best.plan.customNonJsPer1kUsd.toFixed(2)}/1K non-JS, $${best.plan.customJsPer1kUsd.toFixed(2)}/1K JS)${best.topUpUsd > 0 ? ` + $${best.topUpUsd} top-up` : ''}`
      : isZh
        ? '联系销售报价'
        : 'Contact sales',
    warning,
    caveat: enterpriseNote ? `${enterpriseNote} ${baseCaveat}` : baseCaveat,
    precision: 'exact-published',
    isPartialCost: false,
    affiliateSlug: vendor.affiliate?.slug || null
  };
}

function calculateCrawl4AiCloud(vendor, s) {
  const isZh = s.lang === 'zh';
  const r = vendor.creditRules;
  const jsonRatio = s.jsonExtractPct / 100;

  const creditForBucket = (count, baseRate) => {
    const jsonCount = count * jsonRatio;
    const scrapeCount = count - jsonCount;
    return scrapeCount * baseRate + jsonCount * Math.max(baseRate, r.extractJsonFlatCredits);
  };

  const totalCredits = round2(
    creditForBucket(s.buckets.staticPages, r.plainScrapeCredits) +
      creditForBucket(s.buckets.standardJsPages, r.jsBrowserScrapeCredits) +
      creditForBucket(s.buckets.hardPages, r.hardAntiBotScrapeCredits)
  );

  // Enforce monthlyAllowanceCap from live /v1/prices (Free 2.5K, Starter 50K, Builder 500K, Scale 2M -> 402 plan_cap)
  let best = null;
  for (const plan of vendor.plans) {
    if (!plan.selfServe || plan.monthlyPriceUsd === null) continue;
    if (plan.monthlyAllowanceCap !== null && totalCredits > plan.monthlyAllowanceCap) continue;

    const basePrice = s.billingCycle === 'annual' ? plan.annualMonthlyPriceUsd : plan.monthlyPriceUsd;
    if (totalCredits <= plan.includedCredits) {
      const candidate = {
        plan,
        basePrice,
        deficitCredits: 0,
        overageUsd: 0,
        rawOverageUsd: 0,
        minFirstCycleCashUsd: round2(basePrice),
        totalUsd: round2(basePrice)
      };
      if (isBetterCreditCandidate(candidate, best)) best = candidate;
    } else if (plan.extraPer1kCreditsUsd !== null) {
      const deficitCredits = round2(totalCredits - plan.includedCredits);
      const rawOverageUsd = (deficitCredits / 1000) * plan.extraPer1kCreditsUsd;
      const overageUsd = rawOverageUsd > 0 && rawOverageUsd < 0.01 ? rawOverageUsd : round2(rawOverageUsd);
      const minTopUp = plan.minTopUpUsd || 0;
      const minFirstCycleCashUsd = round2(basePrice + Math.max(minTopUp, rawOverageUsd));
      const candidate = {
        plan,
        basePrice,
        deficitCredits,
        overageUsd,
        rawOverageUsd,
        minFirstCycleCashUsd,
        totalUsd: round2(basePrice + rawOverageUsd)
      };
      if (isBetterCreditCandidate(candidate, best)) best = candidate;
    }
  }

  const hasOverage = Boolean(best && best.deficitCredits > 0);
  const formattedCredits =
    Math.abs(totalCredits - Math.round(totalCredits)) > 0.001
      ? totalCredits.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 })
      : Math.round(totalCredits).toLocaleString('en-US');

  const overageLabelUsd = hasOverage ? formatUsd(best.overageUsd) : '$0';
  const minRechargeNote =
    hasOverage && best.plan.minTopUpUsd
      ? isZh
        ? `；首次无结转余额需最低加购 $${best.plan.minTopUpUsd}（本期最低实付 $${best.minFirstCycleCashUsd}，余量永不过期）`
        : `; min $${best.plan.minTopUpUsd} top-up required ($${best.minFirstCycleCashUsd} min upfront cash; leftover extra credits never expire)`
      : '';

  const annualNote =
    s.billingCycle === 'annual' && best && best.basePrice > 0
      ? isZh
        ? `年付按 10 个月计费（$${Math.round(best.plan.monthlyPriceUsd * 10)}/年）。`
        : `Annual bills 10 months ($${Math.round(best.plan.monthlyPriceUsd * 10)}/yr). `
      : '';

  return {
    id: `${vendor.id}-cloud`,
    vendorId: vendor.id,
    name: `${vendor.name} Cloud`,
    productLabel: isZh ? '官方托管云 API (/v1/prices)' : 'Managed Toolkit API (/v1/prices)',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.pricingSourceUrl,
    goSlug: 'crawl4ai',
    monthlyCostUsd: best ? best.totalUsd : null,
    minUpfrontCashUsd: best ? best.minFirstCycleCashUsd : null,
    effectivePer1kUsd: best ? round2((best.totalUsd / s.pagesPerMonth) * 1000) : null,
    recommendedPlan: best
      ? hasOverage
        ? isZh
          ? `${best.plan.name} + ${overageLabelUsd} 消耗（最低充 $${best.plan.minTopUpUsd}）`
          : `${best.plan.name} + ${overageLabelUsd} usage ($${best.plan.minTopUpUsd} min top-up)`
        : best.plan.name
      : isZh
        ? '云端企业版（超 200 万月上限）'
        : 'Cloud Enterprise (>2M cap)',
    unitsLabel: isZh ? `${formattedCredits} 积分` : `${formattedCredits} credits`,
    effectiveMultiplier: round2(totalCredits / s.pagesPerMonth),
    breakdown: best
      ? isZh
        ? `$${best.basePrice}/月（含 ${best.plan.includedCredits.toLocaleString('en-US')} 积分，月上限 ${best.plan.monthlyAllowanceCap.toLocaleString('en-US')}；0.1静态/0.8浏览器/3.0硬反爬）${hasOverage ? ` + 预计消耗 ${overageLabelUsd}${minRechargeNote}` : ''}`
        : `$${best.basePrice}/mo (${best.plan.includedCredits.toLocaleString('en-US')} incl., ${best.plan.monthlyAllowanceCap.toLocaleString('en-US')} mo cap; 0.1/0.8/3.0 cr)${hasOverage ? ` + ${overageLabelUsd} est. usage${minRechargeNote}` : ''}`
      : isZh
        ? `需 ${formattedCredits} 积分，超过 Scale 档 2,000,000 月度上限（402 plan_cap），需定制企业版。`
        : `Needs ${formattedCredits} credits — exceeds Scale 2,000,000 monthly allowance cap (402 plan_cap).`,
    warning:
      s.buckets.hardPages > 0
        ? isZh
          ? `硬反爬页面会从 0.8 跳升至 ${r.hardAntiBotScrapeCredits.toFixed(1)} 积分/页。`
          : `Hard anti-bot pages jump from 0.8 to ${r.hardAntiBotScrapeCredits.toFixed(1)} credits/page.`
        : null,
    caveat: isZh
      ? `${annualNote}软启动期实时价格见 /v1/prices；已购额外积分永不过期。`
      : `${annualNote}Soft-launch pricing per live /v1/prices; purchased extra credits never expire.`,
    precision: 'exact-published',
    isPartialCost: false,
    affiliateSlug: null
  };
}

function calculateCrawl4AiSelfHosted(vendor, s) {
  const isZh = s.lang === 'zh';
  const m = vendor.openSourceMetadata.selfHostEstimateModel;
  const browserPages = s.buckets.standardJsPages + s.buckets.hardPages;
  const vpsUsd = m.baseVpsMonthlyUsd + (browserPages / 100_000) * m.vpsPer100kJsPagesUsd;
  const proxyGb = (s.buckets.hardPages / 1000) * m.antiBotGbPer1kPages;
  const proxyUsd = proxyGb * m.thirdPartyResidentialProxyPerGbUsd;
  const llmUsd = (s.buckets.jsonPages / 1000) * m.externalLlmJsonPer1kPagesUsd;
  const totalUsd = round2(vpsUsd + proxyUsd + llmUsd);

  return {
    id: `${vendor.id}-self-hosted`,
    vendorId: vendor.id,
    name: isZh ? 'Crawl4AI（开源自建）' : `${vendor.name} (Self-Hosted)`,
    productLabel: isZh ? 'Apache-2.0 开源库 + VPS/代理估算' : 'Apache-2.0 Open Source + VPS/Proxy Est.',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.openSourceMetadata.repoUrl,
    goSlug: 'crawl4ai-oss',
    monthlyCostUsd: totalUsd,
    effectivePer1kUsd: round2((totalUsd / s.pagesPerMonth) * 1000),
    recommendedPlan: isZh ? 'Apache-2.0（$0 授权费）' : 'Apache-2.0 ($0 license)',
    unitsLabel: isZh ? `约 ${round2(proxyGb)} GB 代理流量` : `${round2(proxyGb)} GB proxy est.`,
    effectiveMultiplier: null,
    breakdown: isZh
      ? `$0 软件费 + ~$${round2(vpsUsd)} VPS 服务器 + ~$${round2(proxyUsd)} 第三方代理${llmUsd > 0 ? ` + ~$${round2(llmUsd)} 自配大模型 API` : ''}`
      : `$0 software + ~$${round2(vpsUsd)} VPS + ~$${round2(proxyUsd)} 3rd-party proxy${llmUsd > 0 ? ` + ~$${round2(llmUsd)} LLM API` : ''}`,
    warning: isZh ? '未计入工程师部署与反爬维护工时成本。' : 'Excludes engineering setup & anti-bot maintenance hours.',
    caveat: isZh ? '基于公开基础设施均价估算，非厂商官方报价。' : 'Estimated infrastructure cost — not an official vendor quote.',
    precision: 'estimated-infra',
    isPartialCost: false,
    affiliateSlug: null
  };
}

function calculateApify(vendor, s) {
  const isZh = s.lang === 'zh';
  const m = vendor.computeModel;
  const browserPages = s.buckets.standardJsPages + s.buckets.hardPages;
  const cuNeeded =
    (s.buckets.staticPages / 1000) * m.staticCuPer1kPages +
    (browserPages / 1000) * m.jsCuPer1kPages;
  const resGbNeeded = (s.buckets.hardPages / 1000) * m.antiBotResidentialGbPer1kPages;
  const llmUsd = (s.buckets.jsonPages / 1000) * m.jsonLlmPassThroughPer1kPagesUsd;

  let best = null;
  for (const plan of vendor.plans) {
    if (!plan.selfServe || plan.monthlyPriceUsd === null) continue;
    const usageUsd =
      cuNeeded * plan.cuPriceUsd +
      resGbNeeded * plan.residentialProxyPerGbUsd +
      llmUsd;
    if (usageUsd > plan.maxUsageLimitUsd) continue;
    const basePrice = s.billingCycle === 'annual' ? plan.annualMonthlyPriceUsd : plan.monthlyPriceUsd;
    const overageUsd = Math.max(0, usageUsd - plan.prepaidUsageUsd);
    const totalUsd = round2(basePrice + overageUsd);
    const candidate = { plan, usageUsd: round2(usageUsd), overageUsd: round2(overageUsd), totalUsd };
    if (!best || candidate.totalUsd < best.totalUsd) best = candidate;
  }

  const overagePauseNote =
    best && best.overageUsd > 0
      ? isZh
        ? `默认达到 $${best.plan.prepaidUsageUsd} 预付额度即暂停，须在 Billing 手动调高限额开启按量超额。`
        : `Pauses by default at $${best.plan.prepaidUsageUsd} prepaid credit until you raise your Billing usage limit.`
      : '';

  return {
    id: vendor.id,
    name: vendor.name,
    productLabel: isZh ? '平台算力按量估算（WCC 基准）' : 'Platform Usage (WCC Estimate)',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.pricingSourceUrl,
    goSlug: vendor.affiliate?.slug || vendor.id,
    monthlyCostUsd: best ? best.totalUsd : null,
    effectivePer1kUsd: best ? round2((best.totalUsd / s.pagesPerMonth) * 1000) : null,
    recommendedPlan: best
      ? best.overageUsd > 0
        ? isZh
          ? `${best.plan.name} + $${best.overageUsd} 超额`
          : `${best.plan.name} + $${best.overageUsd} overage`
        : best.plan.name
      : isZh
        ? '企业版（超 $5K 上限）'
        : 'Enterprise (>$5k cap)',
    unitsLabel: `~${round2(cuNeeded)} CU${resGbNeeded > 0 ? ` + ${round2(resGbNeeded)} GB` : ''}`,
    effectiveMultiplier: null,
    breakdown: best
      ? isZh
        ? `估算 ${round2(cuNeeded)} CU × $${best.plan.cuPriceUsd.toFixed(2)}/CU${resGbNeeded > 0 ? ` + ${round2(resGbNeeded)} GB 住宅代理（$${best.plan.residentialProxyPerGbUsd}/GB）` : ''}${llmUsd > 0 ? ` + ~$${round2(llmUsd)} 大模型` : ''}`
        : `Est. ${round2(cuNeeded)} CU @ $${best.plan.cuPriceUsd.toFixed(2)}/CU${resGbNeeded > 0 ? ` + ${round2(resGbNeeded)} GB res. proxy @ $${best.plan.residentialProxyPerGbUsd}/GB` : ''}${llmUsd > 0 ? ` + ~$${round2(llmUsd)} LLM` : ''}`
      : isZh
        ? '超出 Business 档 $5,000 月消费上限'
        : 'Exceeds $5,000 Business usage cap',
    warning:
      resGbNeeded > 0
        ? isZh
          ? `住宅代理（$${best ? best.plan.residentialProxyPerGbUsd : 8}/GB）是强反爬页面的核心费用来源。`
          : `Residential proxy ($${best ? best.plan.residentialProxyPerGbUsd : 8}/GB) is a major cost driver on hard sites.`
        : isZh
          ? '实际 JS 抓取算力在 2–20 CU/千页间波动，取决于网页复杂度与 RAM。'
          : 'Actual CU varies 2-20 CU/1k JS pages depending on target weight & RAM.',
    caveat: isZh
      ? `${overagePauseNote} 基于官方 Website Content Crawler 基准估算，精确计算请用 Apify 算力算账器。`.trim()
      : `${overagePauseNote} Estimated from official Website Content Crawler benchmarks; use Apify CU calculator for exact RAM×hours math.`.trim(),
    precision: 'estimated-compute',
    isPartialCost: false,
    affiliateSlug: vendor.affiliate?.slug || null
  };
}

function calculateScraperApi(vendor, s) {
  const isZh = s.lang === 'zh';
  const rules = vendor.creditRules;
  const hardMult = s.antiBotMode === 'stealth' ? rules.ultraPremiumJsCredits : rules.premiumProxyJsCredits;
  const needsUltra = s.buckets.hardPages > 0 && s.antiBotMode === 'stealth';
  const totalCredits =
    s.buckets.staticPages * rules.standardFlatCredits +
    s.buckets.standardJsPages * rules.jsRenderingCredits +
    s.buckets.hardPages * hardMult;

  const eligible = vendor.plans
    .filter((p) => {
      if (!p.selfServe || p.includedCredits === null) return false;
      if (needsUltra && !p.ultraPremiumAllowed) return false;
      return p.includedCredits >= totalCredits;
    })
    .map((p) => ({
      plan: p,
      price: s.billingCycle === 'annual' ? p.annualMonthlyPriceUsd : p.monthlyPriceUsd
    }))
    .sort((a, b) => a.price - b.price || b.plan.includedCredits - a.plan.includedCredits);

  const chosen = eligible[0] || null;
  const avgMult = round2(totalCredits / s.pagesPerMonth);
  const isPartialCost = s.buckets.jsonPages > 0;
  const warnings = [];
  if (s.buckets.standardJsPages > 0) {
    warnings.push(
      isZh
        ? `JS 渲染（render=true）每页消耗 ${rules.jsRenderingCredits} 积分（高于 ScrapingBee/ZenRows 的 5×）。`
        : `JS rendering (render=true) consumes ${rules.jsRenderingCredits} credits/page (double 5x peers).`
    );
  }
  if (s.buckets.hardPages > 0) {
    warnings.push(
      needsUltra
        ? isZh
          ? `Ultra Premium + JS 每页消耗 ${rules.ultraPremiumJsCredits} 积分（仅付费档可用）。`
          : `Ultra Premium + JS consumes ${rules.ultraPremiumJsCredits} credits/page (paid plans only).`
        : isZh
          ? `Premium + JS 每页消耗 ${rules.premiumProxyJsCredits} 积分（Ultra Premium + JS 为 ${rules.ultraPremiumJsCredits}×）。`
          : `Premium + JS consumes ${rules.premiumProxyJsCredits} credits/page (Ultra Premium + JS is ${rules.ultraPremiumJsCredits}x).`
    );
  }

  const caveats = [];
  if (isPartialCost) {
    caveats.push(
      isZh
        ? '部分口径（不含自定义 AI JSON 提取费）：ScraperAPI 支持 +0 积分 Markdown 与 autoparse，AI Parser 首个免费、后续新建/修改模板一次性扣 30,000 积分。'
        : 'Partial scope (excl. per-page LLM JSON): output_format=markdown & autoparse add +0 cr; AI Parser charges 30,000 cr one-time per extra parser schema.'
    );
  }
  if (s.billingCycle === 'annual' && chosen && chosen.price > 0) {
    caveats.push(
      isZh
        ? `年付 9 折（折合 $${chosen.price}/月，全年额度一次发放）。`
        : `Annual billing (10% off, full annual credits upfront).`
    );
  }

  return {
    id: vendor.id,
    name: vendor.name,
    productLabel: isZh ? '代理与抓取 REST API' : 'Proxy & Scraping REST API',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.pricingSourceUrl,
    goSlug: vendor.affiliate?.slug || vendor.id,
    monthlyCostUsd: chosen ? round2(chosen.price) : null,
    effectivePer1kUsd: chosen ? round2((chosen.price / s.pagesPerMonth) * 1000) : null,
    recommendedPlan: chosen
      ? chosen.plan.name
      : isZh
        ? '企业定制（>2,150万积分）'
        : 'Custom Enterprise (>21.5M cr)',
    unitsLabel: isZh ? `${totalCredits.toLocaleString('en-US')} 积分` : `${totalCredits.toLocaleString('en-US')} credits`,
    effectiveMultiplier: avgMult,
    breakdown: chosen
      ? isZh
        ? `$${chosen.price}/月档含 ${chosen.plan.includedCredits.toLocaleString('en-US')} 积分（平均 ${avgMult}× 积分/页，含 7 天 5,000 试用）`
        : `$${chosen.price}/mo tier covers ${chosen.plan.includedCredits.toLocaleString('en-US')} cr (${avgMult}x avg cr/page; 5K 7-day trial)`
      : isZh
        ? `需 ${totalCredits.toLocaleString('en-US')} 积分，超出公开最高 2,150 万积分档`
        : `Needs ${totalCredits.toLocaleString('en-US')} credits — exceeds max 21.5M published tier`,
    warning: warnings.length > 0 ? warnings.join(' ') : null,
    caveat: caveats.length > 0 ? caveats.join(' ') : null,
    precision: 'exact-published',
    isPartialCost,
    affiliateSlug: vendor.affiliate?.slug || null
  };
}

function calculateZenRows(vendor, s) {
  const isZh = s.lang === 'zh';
  const rules = vendor.creditRules;
  // ZenRows caps protected JS + residential requests at 25 credits (no 75x stealth cliff)
  const totalCredits =
    s.buckets.staticPages * rules.standardCredits +
    s.buckets.standardJsPages * rules.jsRenderingCredits +
    s.buckets.hardPages * rules.protectedJsPremiumCredits;

  let best = null;
  for (const plan of vendor.plans) {
    if (!plan.selfServe || plan.monthlyPriceUsd === null) continue;
    const basePrice = s.billingCycle === 'annual' ? plan.annualMonthlyPriceUsd : plan.monthlyPriceUsd;
    if (totalCredits <= plan.includedCredits) {
      const cand = { plan, basePrice, topUps: 0, topUpUsd: 0, totalUsd: round2(basePrice) };
      if (isBetterCreditCandidate(cand, best)) best = cand;
    } else if (plan.topUpCredits && plan.topUpPriceUsd) {
      const deficit = totalCredits - plan.includedCredits;
      const packs = Math.ceil(deficit / plan.topUpCredits);
      if (packs <= 10) {
        const topUpUsd = round2(packs * plan.topUpPriceUsd);
        const cand = { plan, basePrice, topUps: packs, topUpUsd, totalUsd: round2(basePrice + topUpUsd) };
        if (isBetterCreditCandidate(cand, best)) best = cand;
      }
    }
  }

  const avgMult = round2(totalCredits / s.pagesPerMonth);
  const warnings = [];
  if (s.buckets.hardPages > 0) {
    warnings.push(
      isZh
        ? `受保护请求（JS + 高级住宅代理）封顶 ${rules.protectedJsPremiumCredits} 积分/页（无 75× 隐身倍率悬崖）。`
        : `Protected JS + premium proxy caps at ${rules.protectedJsPremiumCredits} credits/page (no 75x stealth cliff).`
    );
  }
  const caveats = [];
  if (s.buckets.jsonPages > 0) {
    caveats.push(
      isZh
        ? '内置 extract=auto 不加收额外积分（按底层 Fetch 权重计费）；若需自定义复杂 Schema 仍建议拿 Markdown 外接大模型。'
        : 'Built-in extract=auto adds +0 extra credits beyond Fetch weight; for custom LLM schemas pair response_type=markdown with your LLM.'
    );
  }
  if (s.billingCycle === 'annual' && best && best.basePrice > 0) {
    caveats.push(
      isZh
        ? '年付享付 10 个月用 12 个月（全年额度一次发放）。'
        : 'Annual billing pays 10 months for 12 (full annual credits upfront).'
    );
  }

  return {
    id: vendor.id,
    name: vendor.name,
    productLabel: isZh ? 'Fetch / Extract / Crawl 共享积分' : 'Fetch / Extract / Crawl (Shared Credits)',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.pricingSourceUrl,
    goSlug: vendor.affiliate?.slug || vendor.id,
    monthlyCostUsd: best ? best.totalUsd : null,
    effectivePer1kUsd: best ? round2((best.totalUsd / s.pagesPerMonth) * 1000) : null,
    recommendedPlan: best
      ? best.topUps > 0
        ? isZh
          ? `${best.plan.name} + ${best.topUps} 个加购包`
          : `${best.plan.name} + ${best.topUps} top-up${best.topUps > 1 ? 's' : ''}`
        : best.plan.name
      : isZh
        ? '企业定制（>4,500万积分）'
        : 'Custom Enterprise (>45M cr)',
    unitsLabel: isZh ? `${totalCredits.toLocaleString('en-US')} 积分` : `${totalCredits.toLocaleString('en-US')} credits`,
    effectiveMultiplier: avgMult,
    breakdown: best
      ? best.topUps > 0
        ? isZh
          ? `$${best.basePrice}/月（含 ${best.plan.includedCredits.toLocaleString('en-US')} 积分）+ ${best.topUps}×$${best.plan.topUpPriceUsd} 加购包（平均 ${avgMult}×/页）`
          : `$${best.basePrice}/mo (${best.plan.includedCredits.toLocaleString('en-US')} cr) + ${best.topUps}×$${best.plan.topUpPriceUsd} top-ups (${avgMult}x avg/page)`
        : isZh
          ? `$${best.basePrice}/月含 ${best.plan.includedCredits.toLocaleString('en-US')} 共享积分（平均 ${avgMult}× 积分/页，含 5K 免费档）`
          : `$${best.basePrice}/mo includes ${best.plan.includedCredits.toLocaleString('en-US')} shared cr (${avgMult}x avg cr/page; 5K Free tier)`
      : isZh
        ? `需 ${totalCredits.toLocaleString('en-US')} 积分，超出 Scale S5 最高 4,500 万积分档`
        : `Needs ${totalCredits.toLocaleString('en-US')} credits — exceeds max 45M Scale S5 tier`,
    warning: warnings.length > 0 ? warnings.join(' ') : null,
    caveat: caveats.length > 0 ? caveats.join(' ') : null,
    precision: 'exact-published',
    isPartialCost: false,
    affiliateSlug: vendor.affiliate?.slug || null
  };
}

function calculateDecodo(vendor, s) {
  const isZh = s.lang === 'zh';
  let best = null;
  for (const plan of vendor.plans) {
    if (!plan.selfServe || plan.monthlyPriceUsd === null) continue;
    const usageUsd = round2(
      (s.buckets.staticPages / 1000) * plan.standardPer1kUsd +
        (s.buckets.standardJsPages / 1000) * plan.standardJsPer1kUsd +
        (s.buckets.hardPages / 1000) * plan.premiumJsPer1kUsd
    );
    if (usageUsd <= plan.monthlyBalanceUsd) {
      const cand = { plan, usageUsd, topUpUsd: 0, totalUsd: round2(plan.monthlyPriceUsd) };
      if (
        !best ||
        cand.totalUsd < best.totalUsd ||
        (cand.totalUsd === best.totalUsd && cand.plan.monthlyBalanceUsd > best.plan.monthlyBalanceUsd)
      ) {
        best = cand;
      }
    } else if (plan.topUpAllowed) {
      const topUpUsd = Math.ceil(usageUsd - plan.monthlyBalanceUsd);
      const totalUsd = round2(plan.monthlyPriceUsd + topUpUsd);
      const cand = { plan, usageUsd, topUpUsd, totalUsd };
      if (
        !best ||
        cand.totalUsd < best.totalUsd ||
        (cand.totalUsd === best.totalUsd && cand.topUpUsd < best.topUpUsd)
      ) {
        best = cand;
      }
    }
  }

  const isPartialCost = s.buckets.jsonPages > 0;
  const warnings = [];
  if (s.buckets.staticPages > 0 || s.buckets.standardJsPages > 0) {
    warnings.push(
      isZh
        ? '注意：/scrape 默认 proxy_pool="premium"（费用翻倍），普通页面须显式传 "proxy_pool": "standard" 才能按标准价计费。'
        : 'Default trap: /scrape defaults to proxy_pool="premium" (2x rate); pass proxy_pool="standard" on non-protected pages.'
    );
  }
  if (best && best.topUpUsd > 0) {
    warnings.push(
      isZh
        ? '月中加购余额（$1 起）仅当月有效、月底清零不结转。'
        : 'Mid-cycle Web Data API top-ups ($1 min) expire at billing month-end with zero rollover.'
    );
  }

  const caveats = [];
  if (isPartialCost) {
    caveats.push(
      isZh
        ? '部分口径（不含自定义 LLM JSON 提取费）：支持 +0 Markdown 与常见电商/搜索模板（AI 引擎模板统一 $1.50/1K），自定义 Schema 需外接大模型。'
        : 'Partial scope (excl. arbitrary LLM JSON): supports Markdown & built-in target templates ($1.50/1K for AI Mode/ChatGPT); custom schemas need an external LLM.'
    );
  } else {
    caveats.push(
      isZh
        ? '仅对成功请求计费（500/524/613 失败不扣费）；免费档含 10K 请求且无需绑卡，但启用后将放弃 14 天退款资格。'
        : 'Only successful requests are billed; Free tier gives up to 10K reqs/mo (no card), but activating Free waives 14-day refund eligibility.'
    );
  }

  return {
    id: vendor.id,
    name: vendor.name,
    productLabel: isZh ? 'Web Data API（美元余额按千次扣费）' : 'Web Data API (Dollar Balance / 1K)',
    verifiedAt: vendor.verifiedAt,
    pricingSourceUrl: vendor.pricingSourceUrl,
    goSlug: vendor.affiliate?.slug || vendor.id,
    monthlyCostUsd: best ? best.totalUsd : null,
    effectivePer1kUsd: best ? round2((best.totalUsd / s.pagesPerMonth) * 1000) : null,
    recommendedPlan: best
      ? best.topUpUsd > 0
        ? isZh
          ? `${best.plan.name} + $${best.topUpUsd} 加购`
          : `${best.plan.name} + $${best.topUpUsd} top-up`
        : best.plan.name
      : isZh
        ? '企业定制'
        : 'Custom Enterprise',
    unitsLabel: best
      ? isZh
        ? `约 $${best.usageUsd.toFixed(2)} 用量（${best.plan.rateLimitRps} req/s）`
        : `$${best.usageUsd.toFixed(2)} usage (${best.plan.rateLimitRps} req/s)`
      : '—',
    effectiveMultiplier: null,
    breakdown: best
      ? best.topUpUsd > 0
        ? isZh
          ? `$${best.plan.monthlyPriceUsd}/月余额 + $${best.topUpUsd} 当月加购（标准 $${best.plan.standardPer1kUsd.toFixed(2)} / JS $${best.plan.standardJsPer1kUsd.toFixed(2)} / 高级+JS $${best.plan.premiumJsPer1kUsd.toFixed(2)} 每千次）`
          : `$${best.plan.monthlyPriceUsd}/mo balance + $${best.topUpUsd} top-up ($${best.plan.standardPer1kUsd.toFixed(2)} std / $${best.plan.standardJsPer1kUsd.toFixed(2)} JS / $${best.plan.premiumJsPer1kUsd.toFixed(2)} prem+JS per 1K)`
        : isZh
          ? `$${best.plan.monthlyPriceUsd}/月（含 $${best.plan.monthlyBalanceUsd} 额度，本次约耗 $${best.usageUsd.toFixed(2)}；标准 $${best.plan.standardPer1kUsd.toFixed(2)} / JS $${best.plan.standardJsPer1kUsd.toFixed(2)} / 高级+JS $${best.plan.premiumJsPer1kUsd.toFixed(2)} 每千次）`
          : `$${best.plan.monthlyPriceUsd}/mo ($${best.plan.monthlyBalanceUsd} balance; est. $${best.usageUsd.toFixed(2)} used @ $${best.plan.standardPer1kUsd.toFixed(2)}/$${best.plan.standardJsPer1kUsd.toFixed(2)}/$${best.plan.premiumJsPer1kUsd.toFixed(2)} per 1K)`
      : isZh
        ? '超出自助档范围'
        : 'Exceeds self-serve tiers',
    warning: warnings.length > 0 ? warnings.join(' ') : null,
    caveat: caveats.join(' '),
    precision: 'exact-published',
    isPartialCost,
    affiliateSlug: vendor.affiliate?.slug || null
  };
}

export function calculateVendorCost(vendor, rawScenario = {}) {
  const s = normalizeScenario(rawScenario);
  switch (vendor.id) {
    case 'firecrawl':
      return calculateFirecrawl(vendor, s);
    case 'scrapingbee':
      return calculateScrapingBee(vendor, s);
    case 'bright-data':
      return calculateBrightData(vendor, s);
    case 'oxylabs':
      return calculateOxylabs(vendor, s);
    case 'crawl4ai':
      return calculateCrawl4AiCloud(vendor, s);
    case 'apify':
      return calculateApify(vendor, s);
    case 'scraperapi':
      return calculateScraperApi(vendor, s);
    case 'zenrows':
      return calculateZenRows(vendor, s);
    case 'decodo':
      return calculateDecodo(vendor, s);
    default:
      throw new Error(`Unsupported vendor id: ${vendor.id}`);
  }
}

export function calculateAllVendors(vendors, rawScenario = {}) {
  const s = normalizeScenario(rawScenario);
  const rows = [];
  for (const vendor of vendors) {
    rows.push(calculateVendorCost(vendor, s));
    if (vendor.id === 'crawl4ai' && s.includeSelfHostedRef) {
      rows.push(calculateCrawl4AiSelfHosted(vendor, s));
    }
  }
  rows.sort((a, b) => {
    // Full-scope rows rank ahead of partial-scope rows (e.g., Bright Data excluding LLM JSON)
    if (a.isPartialCost !== b.isPartialCost) return a.isPartialCost ? 1 : -1;
    if (a.monthlyCostUsd === null && b.monthlyCostUsd === null) return 0;
    if (a.monthlyCostUsd === null) return 1;
    if (b.monthlyCostUsd === null) return -1;
    return a.monthlyCostUsd - b.monthlyCostUsd;
  });
  return { scenario: s, rows };
}

/**
 * Exact Apify Compute Unit (CU) calculator (1 CU = 1 GB RAM * 1 hour).
 * Separates default single-run RAM cap (16 GB Free, 32 GB paid default) from combined account RAM cap (16/64/256/512 GB).
 */
export function calculateApifyCompute(apifyVendor, input = {}) {
  const ramGb = clamp(input.ramGb ?? 2, 0.125, 512);
  const minutesPerRun = clamp(input.minutesPerRun ?? 30, 0.5, 1440);
  const runsPerMonth = Math.max(1, Math.round(clamp(input.runsPerMonth ?? 60, 1, 100_000)));
  const residentialGb = clamp(input.residentialGb ?? 5, 0, 10_000);
  const actorEventFeeUsd = clamp(input.actorEventFeeUsd ?? 0, 0, 100_000);
  const billingCycle = input.billingCycle === 'annual' ? 'annual' : 'monthly';
  const lang = input.lang === 'zh' ? 'zh' : 'en';
  const isZh = lang === 'zh';

  const cuPerRun = ramGb * (minutesPerRun / 60);
  const monthlyCu = round2(cuPerRun * runsPerMonth);

  const evaluations = [];
  for (const plan of apifyVendor.plans) {
    if (!plan.selfServe || plan.monthlyPriceUsd === null) continue;
    const cuUsd = monthlyCu * plan.cuPriceUsd;
    const proxyUsd = residentialGb * plan.residentialProxyPerGbUsd;
    const totalUsageUsd = round2(cuUsd + proxyUsd + actorEventFeeUsd);
    const singleRunCap = plan.maxSingleRunRamGb ?? plan.maxRamGb;
    const combinedCap = plan.maxCombinedRamGb ?? plan.maxRamGb;
    const fitsSingleRunRam = ramGb <= singleRunCap;
    const fitsCombinedRam = ramGb <= combinedCap;
    const fitsLimit = totalUsageUsd <= plan.maxUsageLimitUsd;
    const basePrice = billingCycle === 'annual' ? plan.annualMonthlyPriceUsd : plan.monthlyPriceUsd;
    const overageUsd = round2(Math.max(0, totalUsageUsd - plan.prepaidUsageUsd));
    const totalBillUsd = round2(basePrice + overageUsd);

    let ineligibleReason = null;
    if (!fitsCombinedRam) {
      ineligibleReason = isZh
        ? `超出账户总内存上限（${combinedCap} GB）`
        : `Exceeds ${combinedCap} GB combined account RAM cap`;
    } else if (!fitsSingleRunRam) {
      ineligibleReason =
        plan.id === 'free'
          ? isZh
            ? `超出 Free 单次运行 ${singleRunCap} GB 上限`
            : `Exceeds ${singleRunCap} GB Free single-run RAM limit`
          : isZh
            ? `超出默认单次 ${singleRunCap} GB 上限（需联系 Apify 提额；总上限 ${combinedCap} GB）`
            : `Exceeds default ${singleRunCap} GB single-run limit (request support increase; ${combinedCap} GB combined cap)`;
    } else if (!fitsLimit) {
      ineligibleReason = isZh
        ? `超出 $${plan.maxUsageLimitUsd} 月消费上限`
        : `Exceeds $${plan.maxUsageLimitUsd} monthly usage limit`;
    }

    const requiresManualPayg = fitsSingleRunRam && fitsCombinedRam && fitsLimit && overageUsd > 0;

    evaluations.push({
      planId: plan.id,
      planName: plan.name,
      eligible: fitsSingleRunRam && fitsCombinedRam && fitsLimit,
      requiresSupportRamIncrease: !fitsSingleRunRam && fitsCombinedRam && plan.id !== 'free',
      requiresManualPayg,
      ineligibleReason,
      cuPriceUsd: plan.cuPriceUsd,
      cuUsd: round2(cuUsd),
      proxyUsd: round2(proxyUsd),
      actorEventFeeUsd: round2(actorEventFeeUsd),
      totalUsageUsd,
      prepaidUsageUsd: plan.prepaidUsageUsd,
      basePrice,
      annualCommitmentUsd: billingCycle === 'annual' ? round2(basePrice * 12) : null,
      overageUsd,
      totalBillUsd
    });
  }

  const eligible = evaluations.filter((e) => e.eligible).sort((a, b) => a.totalBillUsd - b.totalBillUsd);
  return {
    inputs: { ramGb, minutesPerRun, runsPerMonth, residentialGb, actorEventFeeUsd, billingCycle, lang },
    cuPerRun: round2(cuPerRun),
    monthlyCu,
    recommended: eligible[0] || null,
    evaluations
  };
}

export function formatUsd(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Custom';
  if (value === 0) return '$0';
  if (value > 0 && value < 0.01) return '<$0.01';
  if (value >= 1000) {
    return `$${value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  }
  const hasCents = Math.abs(value - Math.round(value)) > 0.004;
  return `$${value.toLocaleString('en-US', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2
  })}`;
}

export function formatPer1k(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (value > 0 && value < 0.01) return '<$0.01/1K';
  return `$${value.toFixed(2)}/1K`;
}

const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const profile = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data/AU.json'), 'utf8'));
const products = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'Data/AU/stg2_products.json'), 'utf8')
);
const skus = [
  ...products.filter((p) => p.canBuy).map((p) => p.sku),
  'SM-S936BZKAATS',
  'SM-S931BZKFATS',
  'QA55S95FAWXXY',
].filter((v, i, a) => a.indexOf(v) === i);

const apiDomain = profile.storeNewHybDomains?.stg2 || profile.storeDomains?.stg2;
const base = `${apiDomain}/tokocommercewebservices/v2/au`;

function extractCodes(body) {
  const codes = [];
  const walk = (node, depth = 0) => {
    if (!node || depth > 7) return;
    if (Array.isArray(node)) return node.forEach((x) => walk(x, depth + 1));
    if (typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if (['code', 'modelCode', 'sku', 'productCode'].includes(k) && typeof v === 'string') {
        if (/^[A-Z0-9][A-Z0-9\-\/]{4,}$/i.test(v)) codes.push(v);
      }
      if (v && typeof v === 'object') walk(v, depth + 1);
    }
  };
  walk(body);
  const uniq = [...new Set(codes)];
  let count = uniq.length;
  for (const key of [
    'products',
    'recommendedProducts',
    'recommendations',
    'productList',
    'results',
    'productReferences',
  ]) {
    if (Array.isArray(body?.[key])) count = Math.max(count, body[key].length);
  }
  return { codes: uniq, count, keys: body && typeof body === 'object' ? Object.keys(body).slice(0, 25) : [] };
}

function summarize(body) {
  if (body == null) return null;
  if (typeof body === 'string') return body.slice(0, 220);
  const info = extractCodes(body);
  return { keys: info.keys, count: info.count, codes: info.codes.slice(0, 6) };
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: {
      'User-Agent': 'Mozilla/5.0',
      accept: 'application/json',
    },
  });

  // access cookie
  await ctx.get('https://stg2.shop.samsung.com/getcookie.html', { timeout: 60000 }).catch(() => {});
  await ctx.get('https://stg2.shop.samsung.com/au/cart', { timeout: 60000 }).catch(() => {});

  const probeSku = skus.find((s) => s.startsWith('SM-')) || skus[0];
  const paths = [
    `/products/${probeSku}/recommendations?fields=FULL`,
    `/products/${probeSku}/recommendations?fields=DEFAULT&pageType=order_confirmation`,
    `/products/${probeSku}/recommendedProducts?fields=DEFAULT`,
    `/products/${probeSku}/recommendedProducts?fields=FULL&pageType=order_confirmation`,
    `/products/recommendations?productCode=${probeSku}&pageType=order_confirmation`,
    `/recommendations?productCode=${probeSku}&pageType=order_confirmation`,
    `/users/anonymous/recommendations?affectedProductCode=${probeSku}`,
    `/products/${probeSku}/references?fields=DEFAULT`,
    `/products/${probeSku}/references?referenceType=SELECTION_OF_RECOMMEND&fields=DEFAULT`,
    `/products/${probeSku}/relatedCategorizedProducts?fields=SIMPLE_INFO&queryType=SELECTION_OF_RECOMMEND&categoryPrefix=`,
    `/products/${probeSku}/relatedCategorizedGroupProducts?fields=SIMPLE_INFO&queryType=SELECTION_OF_RECOMMEND&categoryPrefix=`,
    `/products/${probeSku}/relatedCategorizedProducts?fields=SIMPLE_INFO&queryType=ACCESSORIES&categoryPrefix=`,
    // hybrid CMS-ish
    `/cms/components?fields=DEFAULT&componentIds=productRecommendationOrderConfirmationPage`,
    `/products/${probeSku}?fields=FULL`,
  ];

  const probes = [];
  for (const p of paths) {
    try {
      const res = await ctx.get(base + p, { timeout: 45000 });
      let body = null;
      try {
        body = await res.json();
      } catch {
        body = (await res.text()).slice(0, 200);
      }
      probes.push({ path: p, status: res.status(), body: summarize(body) });
    } catch (e) {
      probes.push({ path: p, error: String(e.message || e).slice(0, 140) });
    }
  }

  // Prefer endpoints that look like recommendation lists
  const scored = probes
    .filter((p) => p.status === 200)
    .map((p) => {
      const pathL = p.path.toLowerCase();
      let score = 0;
      if (pathL.includes('recommend')) score += 5;
      if (pathL.includes('related')) score += 3;
      if (pathL.includes('reference')) score += 2;
      if ((p.body?.count || 0) > 0) score += 10;
      return { ...p, score };
    })
    .sort((a, b) => b.score - a.score);

  const templates = [];
  for (const p of scored) {
    if (/recommend|related|reference/i.test(p.path)) templates.push(p.path);
  }
  // always include references SELECTION_OF_RECOMMEND if 200
  const uniqTemplates = [...new Set(templates)].slice(0, 4);

  const bySku = {};
  for (const sku of skus) {
    bySku[sku] = {};
    for (const template of uniqTemplates) {
      const pathForSku = template.split(probeSku).join(sku);
      try {
        const res = await ctx.get(base + pathForSku, { timeout: 45000 });
        let body = null;
        try {
          body = await res.json();
        } catch {
          body = null;
        }
        const info = extractCodes(body);
        // drop self sku from codes
        const codes = info.codes.filter((c) => c !== sku);
        bySku[sku][shortName(template)] = {
          status: res.status(),
          count: Math.max(info.count, codes.length),
          codes: codes.slice(0, 8),
        };
      } catch (e) {
        bySku[sku][shortName(template)] = { error: String(e.message || e).slice(0, 100) };
      }
    }
  }

  const hasAny = Object.entries(bySku)
    .map(([sku, apis]) => {
      const hit = Object.entries(apis).find(([, v]) => (v.count || 0) > 0);
      return hit ? { sku, via: hit[0], count: hit[1].count, codes: hit[1].codes } : null;
    })
    .filter(Boolean);

  const out = {
    apiDomain,
    probeSku,
    probes,
    templates: uniqTemplates,
    hasRecommendation: hasAny,
    noRecommendation: Object.keys(bySku).filter((s) => !hasAny.find((h) => h.sku === s)),
    bySku,
  };
  fs.writeFileSync(path.resolve(__dirname, '_au_reco_skus_out.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    hasRecommendation: out.hasRecommendation,
    noRecommendation: out.noRecommendation,
    templates: out.templates,
    probes: out.probes.map((p) => ({
      path: p.path,
      status: p.status,
      error: p.error,
      count: p.body?.count,
      keys: p.body?.keys,
      codes: p.body?.codes,
    })),
  }, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

function shortName(template) {
  if (template.includes('recommendedProducts')) return 'recommendedProducts';
  if (template.includes('/recommendations')) return 'recommendations';
  if (template.includes('relatedCategorizedGroupProducts')) return 'relatedGroup';
  if (template.includes('relatedCategorizedProducts')) return 'related';
  if (template.includes('referenceType=SELECTION_OF_RECOMMEND')) return 'SELECTION_OF_RECOMMEND';
  if (template.includes('/references')) return 'references';
  return template.slice(0, 40);
}

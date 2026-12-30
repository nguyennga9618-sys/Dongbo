const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sms-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/th';
const AU = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

function pickPrices(obj, depth = 0) {
  if (!obj || depth > 4) return null;
  if (typeof obj !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (/price|promo|discount|save|was|rrp|offer|cartLevel/i.test(k)) out[k] = v;
  }
  return out;
}

function findCode(node, code, path = '') {
  const hits = [];
  if (!node || typeof node !== 'object') return hits;
  if (Array.isArray(node)) {
    node.forEach((x, i) => hits.push(...findCode(x, code, `${path}[${i}]`)));
    return hits;
  }
  if (node.code === code || node.modelcode === code) {
    hits.push({ path, prices: pickPrices(node), keys: Object.keys(node).filter((k) => /price|promo|discount|save|was|rrp|offer|cartLevel/i.test(k)) });
  }
  for (const [k, v] of Object.entries(node)) {
    if (v && typeof v === 'object') hits.push(...findCode(v, code, path ? `${path}.${k}` : k));
  }
  return hits;
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  const checks = [
    {
      name: 'TH related ACCESSORIES',
      url: `${OCC}/products/SM-S921BZVCTHL/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=`,
      code: 'SM-R930NZEAASA',
    },
    {
      name: 'TH related SELECTION_OF_RECOMMEND',
      url: `${OCC}/products/SM-S921BZVCTHL/relatedCategorizedProducts?fields=FULL&queryType=SELECTION_OF_RECOMMEND&categoryPrefix=`,
      code: 'SM-R930NZEAASA',
    },
    {
      name: 'TH group ACCESSORIES',
      url: `${OCC}/products/SM-S921BZVCTHL/relatedCategorizedGroupProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=`,
      code: 'SM-R930NZEAASA',
    },
    {
      name: 'AU related ACCESSORIES',
      url: `${AU}/products/SM-S931BZKFATS/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=`,
      code: 'SM-R420NZAAASA',
    },
    {
      name: 'AU related SELECTION_OF_RECOMMEND',
      url: `${AU}/products/SM-S931BZKFATS/relatedCategorizedProducts?fields=FULL&queryType=SELECTION_OF_RECOMMEND&categoryPrefix=`,
      code: 'SM-R420NZAAASA',
    },
  ];

  for (const c of checks) {
    const r = await ctx.get(c.url, { failOnStatusCode: false });
    const t = await r.text();
    console.log('\n====', c.name, r.status(), '====');
    if (r.status() !== 200) {
      console.log(t.slice(0, 300));
      continue;
    }
    const j = JSON.parse(t);
    const hits = findCode(j, c.code);
    console.log('hits', hits.length);
    console.log(JSON.stringify(hits.slice(0, 5), null, 2));
    // also dump any product with promotional-looking price fields
    const promoish = [];
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(walk);
      if (node.code || node.modelcode) {
        const prices = pickPrices(node);
        if (prices && Object.keys(prices).length > 1) {
          promoish.push({ code: node.code || node.modelcode, prices });
        }
      }
      Object.values(node).forEach((v) => {
        if (v && typeof v === 'object') walk(v);
      });
    };
    walk(j);
    console.log(
      'promoish sample',
      JSON.stringify(
        promoish.filter((p) => JSON.stringify(p.prices).includes('PROMOTIONAL') || JSON.stringify(p.prices).match(/was|save|old|strike/i)).slice(0, 5),
        null,
        2
      )
    );
    console.log('any dual price', JSON.stringify(promoish.slice(0, 3), null, 2));
  }

  // cart: main + ACC discount on TH
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: 'SM-S921BZVCTHL' }, quantity: 1 },
  });
  await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: 'SM-R930NZEAASA' }, quantity: 1 },
  });
  const full = await (await ctx.get(`${OCC}/users/anonymous/carts/${cart.code}?fields=FULL`)).json();
  console.log(
    '\nTH cart entries',
    JSON.stringify(
      (full.entries || []).map((e) => ({
        code: e.product?.code,
        base: e.basePrice,
        total: e.totalPrice,
        discounted: e.discountedTotalPrice || e.entryTotalWithoutPromotions || e.totalPriceWithoutPromotions,
        applied: (e.appliedProductPromotions || e.benefits || []).map((p) => p.promotionData?.code || p.code || p),
      })),
      null,
      2
    )
  );
  console.log('appliedOrderPromotions', JSON.stringify(full.appliedOrderPromotions || full.appliedProductPromotions || [], null, 2).slice(0, 800));

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

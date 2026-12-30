const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

const cases = [
  {
    name: 'TH',
    occ: 'https://s2-sms-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/th',
    shop: 'https://stg2.shop.samsung.com/tokocommercewebservices/v2/th',
    main: 'SM-S921BZVCTHL',
    acc: 'SM-R930NZEAASA',
    prefixes: ['', 'AEM_'],
  },
  {
    name: 'AU',
    occ: 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au',
    shop: 'https://stg2.shop.samsung.com/tokocommercewebservices/v2/au',
    main: 'SM-S931BZKFATS',
    acc: 'SM-R420NZAAASA',
    prefixes: ['', 'AEM_'],
  },
];

function summarizeAcc(j, acc) {
  const hits = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const code = n.code || n.modelcode;
    if (code === acc) {
      hits.push({
        code,
        price: n.price?.value ?? n.price,
        promotionPrice: n.promotionPrice?.value ?? n.promotionPrice,
        commercialFlag: n.commercialFlag,
        tiered: (n.tieredPrices || []).map((t) => t.value),
        flagPreOrder: n.flagPreOrder,
      });
    }
    Object.values(n).forEach((v) => {
      if (v && typeof v === 'object') walk(v);
    });
  };
  walk(j);
  return hits[0] || null;
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  for (const c of cases) {
    console.log('\n========', c.name, '========');
    for (const base of [c.occ, c.shop]) {
      const host = base.includes('shop.samsung') ? 'shop' : 'cdn';
      for (const prefix of c.prefixes) {
        for (const q of ['ACCESSORIES', 'SELECTION_OF_RECOMMEND']) {
          const url = `${base}/products/${c.main}/relatedCategorizedProducts?fields=FULL&queryType=${q}&categoryPrefix=${prefix}`;
          const r = await ctx.get(url, { failOnStatusCode: false });
          if (r.status() !== 200) {
            console.log(host, q, `prefix=${prefix || '(empty)'}`, r.status());
            continue;
          }
          const j = await r.json();
          const hit = summarizeAcc(j, c.acc);
          console.log(host, q, `prefix=${prefix || '(empty)'}`, hit);
        }
      }
    }

    // cart confirm
    const cart = await (await ctx.post(`${c.occ}/users/anonymous/carts?fields=code`)).json();
    await ctx.post(`${c.occ}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: c.main }, quantity: 1 },
    });
    await ctx.post(`${c.occ}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: c.acc }, quantity: 1 },
    });
    const full = await (await ctx.get(`${c.occ}/users/anonymous/carts/${cart.code}?fields=FULL`)).json();
    const entry = (full.entries || []).find((e) => e.product?.code === c.acc);
    const promo = [...(full.appliedProductPromotions || []), ...(full.appliedOrderPromotions || [])]
      .map((p) => p.promotion?.code || p.description)
      .filter(Boolean);
    console.log('cart ACC', {
      base: entry?.basePrice?.value,
      total: entry?.totalPrice?.value,
      promos: promo,
    });
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

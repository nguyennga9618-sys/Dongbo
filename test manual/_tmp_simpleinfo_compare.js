const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SHOP = 'https://stg2.shop.samsung.com';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 60000, extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' } });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  const skus = process.argv.slice(2);
  for (const sku of skus) {
    console.log('\n=====', sku);
    // getSimpleProductsInfo
    const r = await ctx.get(`${SHOP}/au/servicesv2/getSimpleProductsInfo?productCodes=${sku}`, { failOnStatusCode: false });
    const t = await r.text();
    try {
      const j = JSON.parse(t);
      const pd = (j.productDatas || [])[0];
      const tradeKeys = Object.keys(pd).filter(k => /trade|exchange/i.test(k));
      console.log('getSimpleProductsInfo trade keys:', tradeKeys);
      tradeKeys.forEach(k => console.log('  ', k, '=', pd[k]));
    } catch { console.log('parse err:', t.slice(0, 200)); }
    // OCC products FULL - all attrs
    const or = await ctx.get(`https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/${sku}?fields=FULL`, { failOnStatusCode: false });
    const ot = await or.text();
    try {
      const oj = JSON.parse(ot);
      const attrs = {};
      const tradeLike = [];
      function walk(o, path) {
        if (!o || typeof o !== 'object') return;
        for (const [k, v] of Object.entries(o)) {
          const p = path ? path + '.' + k : k;
          if (/trade|exchange|device|eligib|filter/i.test(k)) tradeLike.push([p, typeof v === 'object' ? JSON.stringify(v).slice(0,150) : v]);
          if (typeof v === 'object') walk(v, p);
        }
      }
      walk(oj);
      console.log('OCC trade-like attrs:');
      tradeLike.slice(0, 30).forEach(([k, v]) => console.log('  ', k, '=', v));
    } catch { console.log('OCC parse err:', ot.slice(0, 200)); }
  }
})();

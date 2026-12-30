const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SHOP = 'https://stg2.shop.samsung.com';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const SKUS = ['SM-A576BZVOATS', 'SM-S948BZKAATS'];

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  for (const sku of SKUS) {
    console.log('\n\n#################', sku);
    const r = await ctx.get(`${OCC}/products/${sku}?fields=FULL`, { failOnStatusCode: false });
    const j = await r.json();
    const trade = (j.availableServices || []).find((s) => s.serviceCategory?.code === 'tradein');
    console.log('trade node:', JSON.stringify(trade).slice(0, 2000));

    // filterDevices result
    const f = await ctx.get(`${SHOP}/au/servicesv2/filterDevices?key=&mainProductCode=${sku}`, { failOnStatusCode: false });
    const ft = await f.text();
    console.log('filterDevices:', ft.slice(0, 400));

    // getTradeInSimpleInfo for comparison - just count models and check for A57
    const gi = await ctx.get(`${SHOP}/au/servicesv2/getTradeInSimpleInfo?productCode=${sku}`, { failOnStatusCode: false });
    const gt = await gi.text();
    // strip JSONP prefix
    const m = gt.match(/\((\{.*\})\)/s);
    if (m) {
      try {
        const gj = JSON.parse(m[1]);
        let count = 0;
        for (const c of gj.companies || []) count += (c.models || []).length;
        console.log('getTradeInSimpleInfo companies:', (gj.companies || []).length, 'models:', count);
        // check whether any company has "samsung" phone that includes ... actually check model names starting Galaxy A5
        const a5 = [];
        for (const c of gj.companies || []) for (const mm of c.models || []) {
          if (/GALAXY A57|A576/i.test((mm.modelname || '') + ' ' + (mm.tradeincode || ''))) a5.push(mm.modelname + ' | ' + mm.tradeincode);
        }
        console.log('A57 entries in list:', a5.slice(0, 5));
      } catch (e) { console.log('parse err:', e.message); }
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });

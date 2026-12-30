const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKUS = ['SM-A576BZVIATS', 'SM-A576BZVOATS', 'SM-S948BZKAATS'];
const SHOP = 'https://stg2.shop.samsung.com';
const AEM = 'https://p6-pre-qa2.samsung.com';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
  });

  for (const sku of SKUS) {
    console.log('\n===== ', sku);
    // 1) getTradeInSimpleInfo
    let r = await ctx.get(`${SHOP}/au/servicesv2/getTradeInSimpleInfo?productCode=${sku}`, { failOnStatusCode: false });
    console.log('getTradeInSimpleInfo', r.status(), (await r.text()).slice(0, 400).replace(/\s+/g, ' '));

    // 2) filterDevices
    r = await ctx.get(`${SHOP}/au/servicesv2/filterDevices?key=&mainProductCode=${sku}`, { failOnStatusCode: false });
    let ft = (await r.text());
    try {
      const j = JSON.parse(ft);
      const summary = Array.isArray(j) ? { len: j.length, first: j.slice(0, 2) } : Object.keys(j).slice(0, 20);
      console.log('filterDevices', r.status(), JSON.stringify(summary).slice(0, 500));
    } catch {
      console.log('filterDevices', r.status(), ft.slice(0, 400).replace(/\s+/g, ' '));
    }
  }

  // 3) async commontradein fragment
  console.log('\n===== async commontradein fragments');
  const paths = [
    '/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-256gb-sm-a576bzviats/buy.async.commontradein/',
    '/au/smartphones/galaxy-s26-ultra/buy.async.commontradein/?modelCode=SM-S948BZKAATS',
    '/au/smartphones/galaxy-s26-ultra/buy.async.commontradein/',
  ];
  for (const p of paths) {
    const r = await ctx.get(AEM + p, { failOnStatusCode: false });
    const t = await r.text();
    const hits = [];
    for (const key of ['trade-in:yes', 'isTradeIn', 'tradeInPromo', 'tradeInAction', 'tradeInPrice', 'getTradeInSimpleInfo', 'data-tradein', 'data-trade-in']) {
      const i = t.toLowerCase().indexOf(key.toLowerCase());
      if (i >= 0) hits.push(key + ' @' + i + ': ' + t.slice(Math.max(0, i - 60), i + 140).replace(/\s+/g, ' '));
    }
    console.log('\n', r.status(), p, 'len', t.length);
    hits.slice(0, 8).forEach((h) => console.log('   ', h.slice(0, 300)));
    if (!hits.length) console.log('   no hits; first 300:', t.slice(0, 300).replace(/\s+/g, ' '));
  }
})().catch((e) => { console.error(e); process.exit(1); });

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SHOP = 'https://stg2.shop.samsung.com';
const SKUS = ['SM-A576BZVIATS', 'SM-S948BZKAATS', 'SM-F741BLBAATS', 'SM-A56'];
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  for (const sku of SKUS) {
    console.log('\n=====', sku);
    // filterDevices full
    let r = await ctx.get(`${SHOP}/au/servicesv2/filterDevices?key=&mainProductCode=${sku}`, { failOnStatusCode: false });
    let t = await r.text();
    try {
      const j = JSON.parse(t);
      if (Array.isArray(j)) {
        console.log('filterDevices len:', j.length);
        j.forEach((d) => console.log('  device:', JSON.stringify(d).slice(0, 220)));
      } else {
        console.log('filterDevices keys:', Object.keys(j).slice(0, 20));
        console.log(JSON.stringify(j).slice(0, 600));
      }
    } catch (e) {
      console.log('filterDevices parse err', t.slice(0, 200));
    }

    // getTradeInSimpleInfo - extract model list
    r = await ctx.get(`${SHOP}/au/servicesv2/getTradeInSimpleInfo?productCode=${sku}`, { failOnStatusCode: false });
    t = await r.text();
    try {
      const j = JSON.parse(t);
      (j.companies || []).forEach((c) => {
        (c.models || []).forEach((m) => console.log('  company:', c.company, 'model:', m.modelname, 'deviceType:', m.deviceIdType, 'tradeincode:', m.tradeincode));
      });
    } catch (e) {
      console.log('getTradeInSimpleInfo err', t.slice(0, 200));
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SHOP = 'https://stg2.shop.samsung.com';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const A57 = 'SM-A576BZVIATS';
const S26 = 'SM-S948BZKAATS';

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 60000, extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' } });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  // Check selectionUnavailableByDefault config param
  for (const sku of [A57, S26]) {
    console.log('\n=====', sku, 'getTradeInSimpleInfo config params:');
    const r = await ctx.get(`${SHOP}/au/servicesv2/getTradeInSimpleInfo?productCode=${sku}`, { failOnStatusCode: false });
    const t = await r.text();
    try {
      const j = JSON.parse(t);
      (j.companies || []).forEach((c) => {
        (c.models || []).forEach((m) => {
          const key = (m.configParameters?.entry || []).find(k => k.key === 'selectionUnavailableByDefault');
          console.log('  model:', m.modelname, 'tradeincode:', m.tradeincode, 'selectionUnavailableByDefault:', key?.value);
        });
      });
    } catch { console.log('parse err'); }
  }
})().catch((e) => { console.error(e); process.exit(1); });

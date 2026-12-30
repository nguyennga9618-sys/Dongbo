const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const SHOP = 'https://stg2.shop.samsung.com';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 60000, extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' } });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  for (const sku of ['SM-A576BZVIATS', 'SM-A576BZVOATS', 'SM-S948BZKAATS']) {
    console.log('\n=====', sku, 'getTradeInSimpleInfo');
    const r = await ctx.get(`${SHOP}/au/servicesv2/getTradeInSimpleInfo?productCode=${sku}`, { failOnStatusCode: false });
    const t = await r.text();
    try {
      const j = JSON.parse(t);
      const companies = j.companies || [];
      let totalModels = 0;
      let a57Models = [];
      for (const c of companies) {
        const models = c.models || [];
        totalModels += models.length;
        for (const m of models) {
          if (/a57|A576/i.test(m.modelname || '') || /A576|A57/i.test(m.tradeincode || '')) {
            a57Models.push(`${c.company}: ${m.modelname} (${m.tradeincode})`);
          }
        }
      }
      console.log(' companies:', companies.length, 'totalModels:', totalModels);
      console.log(' A57 matches:', a57Models.length);
      a57Models.slice(0, 10).forEach((m) => console.log('   ', m));
      // list distinct device types
      const types = {};
      for (const c of companies) for (const m of c.models || []) types[m.deviceIdType] = (types[m.deviceIdType] || 0) + 1;
      console.log(' deviceTypes:', JSON.stringify(types));
    } catch (e) {
      console.log(' parse err:', t.slice(0, 200));
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });

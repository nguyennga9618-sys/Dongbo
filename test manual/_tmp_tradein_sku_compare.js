const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SHOP = 'https://stg2.shop.samsung.com';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const A57 = 'SM-A576BZVIATS';
const BUDS = 'SM-R420NZKAASA';
const S26 = 'SM-S948BZKAATS';

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 60000, extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' } });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  const sku = process.argv[2] || A57;
  console.log('\n=====', sku, '=====');

  // 1) getTradeInSimpleInfo - count models and check config params
  const r = await ctx.get(`${SHOP}/au/servicesv2/getTradeInSimpleInfo?productCode=${sku}`, { failOnStatusCode: false });
  const t = await r.text();
  try {
    const j = JSON.parse(t);
    let totalModels = 0;
    let phoneModels = 0;
    let samsungPhoneModels = 0;
    const devices = [];
    for (const c of (j.companies || [])) {
      const models = c.models || [];
      totalModels += models.length;
      for (const m of models) {
        if (m.deviceIdType === 'PHONE') phoneModels++;
        if (c.company === 'Samsung' && m.deviceIdType === 'PHONE') {
          samsungPhoneModels++;
          devices.push(`${m.modelname} | ${m.tradeincode} | selectionUnavailableByDefault=${(m.configParameters?.entry||[]).find(e=>e.key==='selectionUnavailableByDefault')?.value}`);
        }
      }
    }
    console.log('companies:', (j.companies||[]).length, 'totalModels:', totalModels, 'phoneModels:', phoneModels, 'samsungPhoneModels:', samsungPhoneModels);
    devices.slice(0, 10).forEach(d => console.log('  ', d));
    if (devices.length === 0) console.log('  NO samsung phone models available!');
  } catch { console.log('parse err:', t.slice(0, 200)); }

  // 2) filterDevices
  const f = await ctx.get(`${SHOP}/au/servicesv2/filterDevices?key=&mainProductCode=${sku}`, { failOnStatusCode: false });
  const ft = await f.text();
  try {
    const fj = JSON.parse(ft);
    console.log('filterDevices len:', fj.length, 'devices:', JSON.stringify(fj.map(d => d.value).slice(0, 5)));
  } catch { console.log('filterDevices raw:', ft.slice(0, 200)); }

  // 3) OCC availableServices trade
  const occ = `https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/${sku}?fields=FULL`;
  const or = await ctx.get(occ, { failOnStatusCode: false });
  const oj = await or.json();
  const trade = (oj.availableServices || []).find((s) => s.serviceCategory?.code === 'tradein');
  console.log('OCC trade validity:', trade?.validity, 'code:', trade?.code, 'configParams:', JSON.stringify(trade?.addedServiceConfig?.configParameters?.entry?.filter(e => /selection|device|unavailable/i.test(e.key || '')).map(e => [e.key, e.value])));
})();

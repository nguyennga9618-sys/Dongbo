const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A576BZVIATS';
const OK = 'SM-S948BZKAATS';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json',
    },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  for (const sku of [SKU, OK]) {
    console.log('=====', sku);
    const endpoints = [
      `${OCC}/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION&fields=FULL`,
      `${OCC}/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION`,
      `${OCC}/servicesv2/tradein/${sku}`,
      `${OCC}/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION&newCXFlow=true`,
    ];

    for (const u of endpoints) {
      const r = await ctx.get(u, { failOnStatusCode: false });
      const t = await r.text();
      if (r.status() === 200 && t.length > 0) {
        try {
          const j = JSON.parse(t);
          console.log('STATUS:', r.status(), u.replace(OCC, '').slice(0, 100));
          if (j.serviceProductBranchGroup) {
            console.log('  cat:', j.serviceProductBranchGroup.serviceCategory?.code);
            console.log('  validity:', JSON.stringify(j.validity));
            console.log('  products count:', j.serviceProductBranchGroup.serviceProducts?.length);
            if (j.serviceProductBranchGroup.serviceProducts) {
              console.log('  first 3:', j.serviceProductBranchGroup.serviceProducts.slice(0, 3).map(p => p.productCode || p.code || p.name).join(', '));
            }
          } else if (j.availableServices) {
            const trade = j.availableServices.find(s => (s.serviceCategory?.code || '').includes('trade'));
            if (trade) {
              console.log('  trade validity:', trade.validity, 'unavailable:', trade.unavailable);
              console.log('  trade products count:', trade.serviceProducts?.length);
            }
          } else {
            console.log('  body:', JSON.stringify(j).slice(0, 300));
          }
        } catch (e) {
          console.log('  parse error:', e.message, 'body:', t.slice(0, 150));
        }
      } else {
        console.log('STATUS:', r.status(), u.replace(OCC, '').slice(0, 100), t.slice(0, 100).replace(/\n/g, ' '));
      }
    }
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

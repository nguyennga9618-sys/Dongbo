const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKUS = [
  'SM-A576BZVOATS',
  'SM-S948BZKAATS',
  'SM-F741BLBAATS',
  'SM-S936BZKAATS',
  'SM-S942BLBEATS',
  'SM-S926BZKAATS',
];
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  for (const sku of SKUS) {
    const j = await (await ctx.get(`${OCC}/products/${sku}?fields=FULL`, { failOnStatusCode: false })).json();
    const trade = (j.availableServices || []).find((s) => (s.serviceCategory?.code || '').toLowerCase().includes('trade'));
    const ext = await (
      await ctx.get(`${OCC}/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION`, {
        failOnStatusCode: false,
      })
    ).json();
    console.log(
      sku,
      'purchasable=',
      j.purchasable,
      'addedServices=',
      j.addedServices,
      'trade?',
      !!trade,
      'trade.validity=',
      trade?.validity,
      'ext.validity=',
      ext.validity,
      'ext.products=',
      ext.serviceProductBranchGroup?.serviceProducts?.length,
      'stock=',
      j.stock?.stockLevelStatus || j.stock?.stockLevel
    );
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const serial = '123456789012345';

const cases = [
  { model: 'QA65QN90DAWXXY', order: 'AU261215-23646344' }, // has warranty already
  { model: 'QA65QN90DAWXXY', order: 'AU261215-23639323' }, // TV, no warranty SKU seen
  { model: 'QA65QN90DAWXXY', order: 'AU261215-23646275' }, // SHIPPED, has warranty NEW
  { model: 'RF71DG9HC3B1SA', order: 'AU261215-23646093' }, // fridge
  { model: 'RF71DG9HC3B1SA', order: 'AU261215-23646344' }, // wrong combo
];

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  for (const c of cases) {
    const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${serial}&productCode=${encodeURIComponent(c.model)}&orderId=${encodeURIComponent(c.order)}&lang=en&curr=AUD`;
    const r = await ctx.post(url, {
      headers: { 'Content-Type': 'application/json' },
      data: { code: serial },
      failOnStatusCode: false,
    });
    console.log(c.order, c.model, r.status(), (await r.text()).replace(/\s+/g, ' ').slice(0, 300));
  }
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

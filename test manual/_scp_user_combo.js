const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const serial = '012459577564143';
const model = 'QA43QN90DAWXXY';
const order = 'AU260401-21668134';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json',
    },
  });

  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${encodeURIComponent(serial)}&productCode=${encodeURIComponent(model)}&orderId=${encodeURIComponent(order)}&lang=en&curr=AUD`;
  const r = await ctx.post(url, {
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    data: { code: serial },
    failOnStatusCode: false,
  });
  console.log('status', r.status());
  console.log(await r.text());

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

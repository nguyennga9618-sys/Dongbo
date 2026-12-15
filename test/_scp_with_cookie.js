const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const model = 'QA65QN90DAWXXY';
const order = 'AU261215-23646344';

function imeiLuhn(base14) {
  const digits = base14.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let d = digits[i];
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return base14 + String((10 - (sum % 10)) % 10);
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json, text/html, */*',
    },
  });

  const c = await ctx.get(COOKIE, { failOnStatusCode: false });
  const cookies = await ctx.storageState();
  console.log('getcookie', c.status(), 'cookies', cookies.cookies.map((x) => x.name).join(','));

  const serials = [
    '123456789012345',
    imeiLuhn('35693803564380'),
    '0A1B2C3D4E5F678',
    'R1234567890ABCD',
  ];

  for (const serial of serials) {
    const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${encodeURIComponent(serial)}&productCode=${encodeURIComponent(model)}&orderId=${encodeURIComponent(order)}&lang=en&curr=AUD`;
    const r = await ctx.post(url, {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      data: { code: serial },
      failOnStatusCode: false,
    });
    const t = await r.text();
    console.log('\n', serial, r.status(), t.slice(0, 400));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

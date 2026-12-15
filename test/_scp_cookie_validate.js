const { chromium } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const PAGE = 'https://stg2.shop.samsung.com/au/offer/samsung-care-plus/appliance/standalone';
const model = 'QA65QN90DAWXXY';
const order = 'AU261215-23646344';
const serial = '123456789012345';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();

  console.log('1) getcookie');
  const c = await page.goto(COOKIE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  console.log('getcookie status', c?.status());
  await page.waitForTimeout(1500);
  let cookies = await context.cookies();
  console.log('cookies after getcookie', cookies.map((x) => `${x.name}=${x.value.slice(0, 24)}`).join(' | '));

  console.log('2) open care+ page (may park)');
  const p = await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => {
    console.log('page err', e.message);
    return null;
  });
  console.log('page', p?.status(), page.url());
  await page.waitForTimeout(1000);
  cookies = await context.cookies();
  console.log('cookies after page', cookies.map((x) => x.name).join(','));

  // call API with browser cookies via page.evaluate fetch (same origin cookies for shop; OCC is cross-origin)
  // Use request from context which shares cookies for matching domains
  const api = await context.request.post(
    `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${serial}&productCode=${model}&orderId=${order}&lang=en&curr=AUD`,
    {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      data: { code: serial },
      failOnStatusCode: false,
    }
  );
  console.log('3) validate', api.status(), await api.text());

  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const PAGE = 'https://stg2.shop.samsung.com/au/offer/samsung-care-plus/appliance/standalone';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json, text/plain, */*',
      'Content-Type': 'application/json',
    },
  });

  const page = await ctx.get(PAGE, { failOnStatusCode: false, maxRedirects: 5 });
  console.log('page', page.status(), page.url?.() || '', (await page.text()).slice(0, 120).replace(/\s+/g, ' '));

  // anonymous cart token often needed; try without first
  const serial = '123456789012345';
  const model = 'QA65QN90DAWXXY';
  const order = 'AU261215-23646344';

  const endpoints = [
    {
      name: 'validateSnForExtendedWarranty GET-ish POST',
      method: 'post',
      url: `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${serial}&productCode=${model}&orderId=${order}`,
      body: { code: serial },
    },
    {
      name: 'validateSnForExtendedWarranty no order',
      method: 'post',
      url: `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${serial}&productCode=${model}`,
      body: { code: serial },
    },
    {
      name: 'validateStandaloneSerialNo',
      method: 'post',
      url: `${OCC}/servicesv2/validateStandaloneSerialNo?code=${serial}`,
      body: null,
    },
    {
      name: 'validateWarrantyStandaloneProductEligibility',
      method: 'post',
      url: `${OCC}/servicesv2/validateWarrantyStandaloneProductEligibility`,
      body: { modelNumber: model, serialNumber: serial, invoiceDate: '15/12/2026' },
    },
    {
      name: 'validateSMCStandaloneProductEligibility',
      method: 'post',
      url: `${OCC}/servicesv2/validateSMCStandaloneProductEligibility`,
      body: { modelNumber: model, serialNumber: serial, orderNumber: order },
    },
  ];

  for (const e of endpoints) {
    try {
      const r = await ctx[e.method](e.url, {
        data: e.body === null ? undefined : e.body,
        failOnStatusCode: false,
      });
      const t = await r.text();
      console.log('\n==', e.name, r.status());
      console.log(t.slice(0, 800));
    } catch (err) {
      console.log('\n==', e.name, 'ERR', err.message);
    }
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

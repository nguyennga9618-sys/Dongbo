const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const SHOP = 'https://stg2.shop.samsung.com';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const sku = process.argv[2];
(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 30000, extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' } });
  await ctx.get(COOKIE, { failOnStatusCode: false });
  const r = await ctx.get(`${SHOP}/au/servicesv2/getSimpleProductsInfo?productCodes=${sku}`, { failOnStatusCode: false });
  const t = await r.text();
  const j = JSON.parse(t);
  const pd = (j.productDatas || [])[0];
  console.log('sku:', sku, 'supportedAvailableServices:', JSON.stringify(pd.supportedAvailableServices));
  await ctx.dispose();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

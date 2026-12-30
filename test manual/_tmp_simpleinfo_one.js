const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const SHOP = 'https://stg2.shop.samsung.com';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const sku = process.argv[2] || 'SM-A576BZVIATS';
(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 30000, extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' } });
  await ctx.get(COOKIE, { failOnStatusCode: false });
  const r = await ctx.get(`${SHOP}/au/servicesv2/getSimpleProductsInfo?productCodes=${sku}`, { failOnStatusCode: false });
  const t = await r.text();
  const j = JSON.parse(t);
  const pd = (j.productDatas || [])[0];
  console.log('sku:', sku);
  console.log('all keys:', Object.keys(pd).join(','));
  const tradeKeys = Object.keys(pd).filter(k => /trade|exchange/i.test(k));
  console.log('trade keys:', JSON.stringify(tradeKeys));
  tradeKeys.forEach(k => console.log(' ', k, '=', JSON.stringify(pd[k])));
  // check status of trade-in on the page
  console.log('promotionPrice:', pd.promotionPrice, 'price:', pd.price);
  await ctx.dispose();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

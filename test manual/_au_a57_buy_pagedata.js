const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A576BZVOATS';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json',
    },
  });
  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  const urls = [
    // common Buy SPA / AEM data feeds
    `https://searchapi.samsung.com/v6/front/b2c/product/card/detail/global?siteCode=au&modelList=${SKU}&saleSkuYN=N&onlyRequestSkuYN=N`,
    `https://p6-pre-qa2.samsung.com/au/gapi/v1/bridge/cacheable/bridge-data?data_type=Offer,ExchangeDevices&group_id=galaxy-a&version=v2`,
    `https://p6-pre-qa2.samsung.com/au/gapi/v1/bridge/cacheable/bridge-data?data_type=Offer,ExchangeDevices&group_id=galaxy-a57-5g&version=v2`,
    `https://api.shop.samsung.com/tokocommercewebservices/v2/au/products/${SKU}?fields=FULL`,
    `${OCC}/products/${SKU}?fields=addedServices,availableServices(FULL),code,name,purchasable`,
    // shop services for buy
    `https://stg2.shop.samsung.com/tokocommercewebservices/v2/au/products/${SKU}?fields=FULL`,
  ];

  for (const u of urls) {
    const r = await ctx.get(u, { failOnStatusCode: false });
    const t = await r.text();
    const tradeHits = [];
    const re = /trade[-_ ]?in|TRADE_IN|ExchangeDevices|isTradeIn|tradein/gi;
    let m;
    while ((m = re.exec(t)) && tradeHits.length < 15) {
      tradeHits.push(t.slice(Math.max(0, m.index - 30), m.index + 80).replace(/\s+/g, ' '));
    }
    console.log('\n', r.status(), u.slice(0, 120));
    console.log('  tradeHits', tradeHits.slice(0, 8));
    if (t.includes('AEM Sign In') || t.includes('login.html')) console.log('  -> AEM login wall');
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A576BZVOATS';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SHOP = 'https://stg2.shop.samsung.com';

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
    `${OCC}/categories/tradein?fields=FULL`,
    `${OCC}/categories/tradein/products?fields=FULL&pageSize=50`,
    `${OCC}/products/search?query=:relevance:allCategories:tradein&pageSize=50&fields=FULL`,
    `${OCC}/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=ASURION`,
    `${SHOP}/tokocommercewebservices/v2/au/categories/tradein/products?fields=FULL&pageSize=50`,
    `${OCC}/products/T_PHONE_SAMSUNG?fields=FULL`,
  ];

  for (const u of urls) {
    const r = await ctx.get(u, { failOnStatusCode: false });
    const t = await r.text();
    let summary = t.slice(0, 220).replace(/\s+/g, ' ');
    try {
      const j = JSON.parse(t);
      if (j.pagination || j.products)
        summary = `products=${(j.products || []).length} total=${j.pagination?.totalResults}`;
      else if (j.subcategories !== undefined) summary = `subcats=${j.subcategories.length} id=${j.id}`;
      else if (j.serviceProductBranchGroup)
        summary = `validity=${j.validity} serviceProducts=${j.serviceProductBranchGroup.serviceProducts?.length}`;
      else if (j.code)
        summary = `code=${j.code} name=${j.name} purchasable=${j.purchasable} cats=${JSON.stringify(
          (j.categories || []).map((c) => c.code || c)
        )}`;
    } catch { }
    console.log(r.status(), u.replace(OCC, '{OCC}').replace(SHOP, '{SHOP}'), summary);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

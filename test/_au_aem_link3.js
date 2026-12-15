const { request } = require('playwright');
const fs = require('fs');
const path = require('path');

const SKU = 'QA85QN90DAWXXY';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  const api =
    'https://searchapi.samsung.com/v6/front/b2c/product/card/detail/global?siteCode=au&modelList=' +
    SKU +
    '&saleSkuYN=N&onlyRequestSkuYN=N';
  const r = await ctx.get(api, { failOnStatusCode: false });
  const j = await r.json();
  fs.writeFileSync(path.join(__dirname, '_au_aem_link3.json'), JSON.stringify(j, null, 2));
  console.log('status', r.status());

  const list = j?.response?.resultData?.productList || [];
  for (const fam of list) {
    console.log('family', fam.familyId, fam.fmyMarketingName, fam.productGroupId);
    for (const m of fam.modelList || fam.models || []) {
      const interesting = {};
      for (const [k, v] of Object.entries(m)) {
        if (/url|path|slug|sku|model|pdp|seo|uri|code|name/i.test(k)) interesting[k] = v;
      }
      console.log('model', JSON.stringify(interesting, null, 2));
    }
    // dump top-level family url fields
    const famUrl = {};
    for (const [k, v] of Object.entries(fam)) {
      if (/url|path|slug|pdp|seo|uri/i.test(k)) famUrl[k] = v;
    }
    console.log('familyUrls', famUrl);
  }

  // also try local stg searchhost patterns from shop
  const shopProd = await ctx.get('https://stg2.shop.samsung.com/au/products/' + SKU, {
    failOnStatusCode: false,
    maxRedirects: 0,
  });
  console.log('shop product', shopProd.status(), shopProd.headers().location);

  const wwwCandidates = [
    'https://www.samsung.com/au/tvs/neo-qled-tv/qn90d-85-inch-neo-qled-4k-smart-ai-tv-qa85qn90dawxxy/',
    'https://www.samsung.com/au/tvs/qled-tv/qn90d-85-inch-neo-qled-4k-smart-ai-tv-qa85qn90dawxxy/',
    'https://www.samsung.com/au/tvs/neo-qled-tv/qn90d-85-inch-neo-qled-4k-vision-ai-smart-tv-qa85qn90dawxxy/',
    'https://www.samsung.com/au/tvs/neo-qled-tv/qn90d-85-inch-neo-qled-4k-smart-tv-qa85qn90dawxxy/',
    'https://www.samsung.com/au/tvs/neo-qled-4k-tv/qn90d-85-inch-neo-qled-4k-smart-ai-tv-qa85qn90dawxxy/',
  ];
  for (const u of wwwCandidates) {
    const wr = await ctx.get(u, { failOnStatusCode: false, maxRedirects: 5 });
    const html = await wr.text();
    const title = (html.match(/<title[^>]*>([^<]+)/i) || [])[1];
    const canonical = (html.match(/rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) ||
      html.match(/href=["']([^"']+)["'][^>]*rel=["']canonical["']/i) ||
      [])[1];
    const notFound = /page not found|404|error/i.test(title || '');
    console.log('WWW', wr.status(), notFound ? 'NF' : 'OK', u);
    console.log('  title=', title);
    console.log('  canonical=', canonical);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

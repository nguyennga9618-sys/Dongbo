const { request } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'text/html,application/json',
    },
  });

  const pageUrl = 'https://shop.samsung.com/au/offer/samsung-care-plus/appliance/standalone';
  const r = await ctx.get(pageUrl, { failOnStatusCode: false });
  const html = await r.text();
  fs.writeFileSync(path.join(__dirname, '_scp_prod.html'), html);
  console.log('page', r.status(), html.length);

  const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (next) {
    fs.writeFileSync(path.join(__dirname, '_scp_prod_next.json'), next[1]);
    console.log('next', next[1].length);
  }

  const chunks = [...new Set([...html.matchAll(/_next\/static\/[^"']+\.js/g)].map((m) => m[0]))];
  console.log('chunks', chunks.length);
  const interesting = [];
  for (const c of chunks.slice(0, 40)) {
    const jr = await ctx.get('https://shop.samsung.com' + c, { failOnStatusCode: false });
    const js = await jr.text();
    if (/serial|eligib|gcic|validate|modelCode|orderNo|standalone|15/i.test(js)) {
      interesting.push(c);
      const hits = [...js.matchAll(/[A-Za-z0-9_./-]{0,40}(serial|eligib|gcic|validate|modelCode|orderNo|standalone|IMEISerial)[A-Za-z0-9_./-]{0,60}/gi)]
        .map((m) => m[0])
        .slice(0, 30);
      console.log('HIT', c);
      console.log([...new Set(hits)].join('\n'));
    }
  }

  // try common OCC / gapi validate endpoints on prod CDN
  const apis = [
    'https://api.shop.samsung.com/tokocommercewebservices/v2/au/products/warranty/validate?serialNumber=123456789012345&modelCode=QA65QN90DAWXXY&orderNumber=AU261215-23646344',
    'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/QA65QN90DAWXXY?fields=BASIC',
  ];
  for (const u of apis) {
    try {
      const ar = await ctx.get(u, { failOnStatusCode: false });
      const t = await ar.text();
      console.log('API', ar.status(), u.slice(0, 90), t.slice(0, 180).replace(/\s+/g, ' '));
    } catch (e) {
      console.log('API ERR', u, e.message);
    }
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

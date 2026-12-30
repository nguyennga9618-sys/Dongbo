const { request } = require('playwright');
const fs = require('fs');
const path = require('path');

// Page markup + static JS only — no warranty/eligibility validate APIs.
(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    },
  });

  const pageUrl = 'https://shop.samsung.com/au/offer/samsung-care-plus/appliance/standalone';
  const r = await ctx.get(pageUrl, { failOnStatusCode: false });
  const html = await r.text();
  fs.writeFileSync(path.join(__dirname, '_scp_prod.html'), html);
  console.log('page', r.status(), html.length, 'final?', !/SystemParking|maintenance/i.test(html));

  const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (next) {
    fs.writeFileSync(path.join(__dirname, '_scp_prod_next.json'), next[1]);
    console.log('next', next[1].length);
  }

  const labels = [...html.matchAll(/Please input a valid[^<]{0,80}|15-digit[^<]{0,80}|Serial number[^<]{0,80}|Model Code[^<]{0,80}/gi)]
    .map((m) => m[0])
    .slice(0, 20);
  console.log('labels', labels);

  const chunks = [...new Set([...html.matchAll(/\/_next\/static\/[^"']+\.js/g)].map((m) => m[0]))];
  console.log('chunks', chunks.length);
  for (const c of chunks.slice(0, 50)) {
    const jr = await ctx.get('https://shop.samsung.com' + c, { failOnStatusCode: false });
    const js = await jr.text();
    if (!/serialNumber|Serial No|modelCode|orderNumber|smcStandalone|\[A-Za-z0-9\]\{11/i.test(js)) continue;
    console.log('\nHIT', c, js.length);
    const pats = [...js.matchAll(/\/\^[^/\n]{5,80}\$\/[gimsuy]*/g)].map((m) => m[0]);
    console.log('regexes', pats.slice(0, 30));
    const keys = [...js.matchAll(/[A-Za-z0-9_.]{0,30}(serial|modelCode|orderNo|eligib|gcic|standalone|validate)[A-Za-z0-9_.]{0,40}/gi)]
      .map((m) => m[0])
      .slice(0, 40);
    console.log('keys', [...new Set(keys)].join(' | '));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

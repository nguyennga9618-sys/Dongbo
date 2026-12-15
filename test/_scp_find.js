const { request } = require('playwright');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
  });
  const r = await ctx.get('https://stg2.shop.samsung.com/au/offer/samsung-care-plus/appliance/standalone');
  const t = await r.text();
  fs.writeFileSync(path.join(__dirname, '_scp_page.html'), t);

  const hits = new Set();
  for (const m of t.matchAll(/["']([^"']*(?:serial|gcic|eligib|warranty|careplus|validate|asurion|smc)[^"']*)["']/gi)) {
    hits.add(m[1]);
  }
  for (const m of t.matchAll(/https?:\/\/[^"'\\s]+/g)) hits.add(m[0]);
  console.log('status', r.status(), 'len', t.length);
  console.log([...hits].filter(x => /serial|gcic|eligib|warranty|care|validate|asurion|smc|api/i.test(x)).slice(0, 100).join('\n'));
  await ctx.dispose();
})();

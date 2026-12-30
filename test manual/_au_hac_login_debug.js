const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  const r = await ctx.get(HAC + '/login');
  const t = await r.text();
  console.log('status', r.status(), 'len', t.length);
  console.log(t.slice(0, 800));
  const patterns = [
    /name="_csrf"[^>]*content="([^"]+)"/,
    /name="_csrf"[^>]*value="([^"]+)"/,
    /content="([^"]+)"[^>]*name="_csrf"/,
    /_csrf"\s+value="([^"]+)"/,
    /csrfToken\s*[:=]\s*['"]([^'"]+)/,
  ];
  for (const p of patterns) {
    const m = t.match(p);
    console.log(p.toString(), m && m[1]);
  }
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

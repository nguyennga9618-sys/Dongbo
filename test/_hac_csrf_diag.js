const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

(async () => {
  console.log('PASS len', PASS ? PASS.length : 0);
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36' },
  });
  const r = await ctx.get(HAC + '/login');
  const t = await r.text();
  console.log('status', r.status(), 'len', t.length);
  console.log('title', (t.match(/<title[^>]*>([^<]+)/i) || [])[1]);
  console.log('csrf meta', (t.match(/name="_csrf"[^>]*>/i) || [])[0]);
  console.log('csrf input', (t.match(/name="_csrf"[^>]*value="([^"]+)"/i) || [])[0]);
  console.log('csrf alts', (t.match(/csrf[^"']{0,60}/gi) || []).slice(0, 15));
  console.log('snippet', t.slice(0, 1200).replace(/\s+/g, ' '));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

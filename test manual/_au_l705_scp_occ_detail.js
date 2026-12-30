const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });
  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  const SKU = 'SM-L705FZB1XSA';

  const r = await ctx.get(`${OCC}/products/${SKU}?fields=FULL`);
  const j = await r.json();
  const smc = (j.availableServices || []).find(
    (s) => (s.serviceCategory?.code || s.category?.code || '') === 'smc' || JSON.stringify(s).includes('smc')
  );
  console.log('smc keys', smc ? Object.keys(smc) : null);
  console.log(JSON.stringify(smc, null, 2)?.slice(0, 8000));

  // also try services endpoints used by buy spa
  for (const url of [
    `${OCC}/products/${SKU}/availableServices?fields=FULL`,
    `${OCC}/addedServices/${SKU}?fields=FULL`,
    `${OCC}/products/${SKU}?fields=availableServices(FULL),addedServices,code,name`,
  ]) {
    const res = await ctx.get(url);
    const t = await res.text();
    console.log('\n', url.replace(OCC, ''), res.status(), t.slice(0, 1500));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

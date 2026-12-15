const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  const url = OCC + '/products/warranty/validate?serialNumber=123456789012345&modelCode=RF71DG9HC3B1SA&orderNumber=AU261215-23646093&fields=FULL';
  const r = await ctx.get(url, { failOnStatusCode: false });
  const t = await r.text();
  fs.writeFileSync(path.join(__dirname, '_scp_validate.json'), t);
  console.log('status', r.status(), 'len', t.length);
  try {
    const j = JSON.parse(t);
    console.log(Object.keys(j).join(', '));
    console.log(JSON.stringify({
      code: j.code,
      name: j.name,
      valid: j.valid,
      eligible: j.eligible,
      validationResult: j.validationResult,
      message: j.message,
      errors: j.errors,
      warrantyStatus: j.warrantyStatus,
      serialNumber: j.serialNumber,
      orderNumber: j.orderNumber,
    }, null, 2));
  } catch (e) {
    console.log(t.slice(0, 500));
  }

  // product added services warranty codes
  const p = await ctx.get(OCC + '/products/RF71DG9HC3B1SA?fields=FULL', { failOnStatusCode: false });
  const pj = await p.json();
  const services = (pj.availableServices || []).map(s => ({
    type: s.serviceType || s.type,
    code: s.code || s.product?.code,
    provider: s.provider,
    name: s.name || s.product?.name,
  }));
  console.log('services', JSON.stringify(services, null, 2).slice(0, 2000));

  await ctx.dispose();
})();

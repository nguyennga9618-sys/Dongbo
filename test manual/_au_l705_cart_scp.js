const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json' },
  });
  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  const sku = 'SM-L705FZB1XSA';

  const c = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  const code = c.code;
  await ctx.post(`${OCC}/users/anonymous/carts/${code}/entries?fields=FULL`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: sku }, quantity: 1 },
  });

  const entry = await (await ctx.get(`${OCC}/users/anonymous/carts/${code}/entries/0?fields=FULL`)).json();
  fs.writeFileSync(path.join(__dirname, '_au_l705_cart_entry.json'), JSON.stringify(entry, null, 2));

  // walk for paymentProvider / perks / service products
  const hits = [];
  const walk = (obj, p = '') => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      obj.forEach((v, i) => walk(v, `${p}[${i}]`));
      return;
    }
    for (const [k, v] of Object.entries(obj)) {
      const key = `${p}.${k}`;
      if (/perk|paymentProvider|tft|adh|theft|availableService|serviceProduct|smc/i.test(k) || (typeof v === 'string' && /SMC-AU|ADH|TFT|perks/i.test(v))) {
        hits.push({ path: key, value: typeof v === 'object' ? JSON.stringify(v).slice(0, 300) : String(v).slice(0, 200) });
      }
      if (typeof v === 'object') walk(v, key);
    }
  };
  walk(entry);
  console.log('hits', JSON.stringify(hits, null, 2));

  // also try servicesv2
  for (const url of [
    `${OCC}/servicesv2/users/anonymous/carts/${code}/entries/0/services?fields=FULL`,
    `${OCC}/users/anonymous/carts/${code}/availableServices?fields=FULL`,
    `${OCC}/products/${sku}?fields=DEFAULT,availableServices(FULL),productReferences(DEFAULT)`,
  ]) {
    const r = await ctx.get(url);
    const t = await r.text();
    console.log('\n', url.replace(OCC, '').replace(code, 'CART'), r.status(), t.slice(0, 800));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

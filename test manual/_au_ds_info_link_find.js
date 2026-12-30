const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

// CE/TV/HA candidates that often have installation delivery services
const SKUS = [
  'QA75QN90DAWXXY',
  'QA65QN90DAWXXY',
  'QA85QN90DAWXXY',
  'QA55QN90DAWXXY',
  'QA43QN90DAWXXY',
  'QA50QN90DAWXXY',
  'WW90T554DAN/SA',
  'WW10T654DBN/SA',
  'DW60M6050BB/SA',
  'RF49A5202S9/SA',
  'VS20C8524TB/SA',
  'SM-S936BZKAATS',
  'SM-A276BZKDATS',
];
const POSTCODES = ['2000', '3000', '2148'];

function hasInfoLink(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (obj.linkText && String(obj.linkText).trim()) return true;
  if (obj.infoLink || obj.informationLink || obj.infoUrl) return true;
  const desc = `${obj.description || ''}${obj.longDescription || ''}${obj.content || ''}`;
  if (/<a\s+[^>]*href=/i.test(desc)) return true;
  return false;
}

function scanMode(m, sku, postCode) {
  const hits = [];
  const services = m.deliveryServices || [];
  if (!services.length) return hits;

  // mode-level link below services?
  if (hasInfoLink(m)) {
    hits.push({
      level: 'mode-with-services',
      sku,
      postCode,
      mode: m.code,
      modeName: m.name,
      serviceCount: services.length,
      services: services.map((s) => s.code || s.name),
      linkText: m.linkText,
      note: 'linkText on MODE that also has deliveryServices',
    });
  }

  for (const s of services) {
    if (hasInfoLink(s)) {
      hits.push({
        level: 'service',
        sku,
        postCode,
        mode: m.code,
        modeName: m.name,
        service: s.code,
        serviceName: s.name || s.checkoutName,
        linkText: s.linkText,
        infoLink: s.infoLink || s.informationLink,
        descriptionPreview: `${s.description || s.longDescription || ''}`.slice(0, 150),
        serviceKeys: Object.keys(s),
      });
    }
  }
  return hits;
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json' },
  });

  const found = [];
  const modesWithServices = [];

  for (const sku of SKUS) {
    const prod = await ctx.get(`${OCC}/products/${sku}?fields=code,name`);
    if (prod.status() !== 200) {
      console.log('skip', sku, prod.status());
      continue;
    }
    const name = (await prod.json()).name;
    const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
    if (add.status() >= 400) {
      console.log('add fail', sku, add.status());
      continue;
    }

    for (const postCode of POSTCODES) {
      const r = await ctx.get(
        `${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=${postCode}`
      );
      if (r.status() !== 200) continue;
      const j = await r.json();
      for (const g of j.deliveryGroups || []) {
        for (const m of g.deliveryModes || []) {
          const services = m.deliveryServices || [];
          if (services.length) {
            modesWithServices.push({
              sku,
              name,
              postCode,
              mode: m.code,
              modeName: m.name,
              modeLinkText: m.linkText || null,
              services: services.map((s) => ({
                code: s.code,
                name: s.name || s.checkoutName,
                linkText: s.linkText || null,
                hasHref: /<a\s+href=/i.test(`${s.description || ''}${s.longDescription || ''}`),
                keys: Object.keys(s).filter((k) => /link|info|desc|url|content/i.test(k)),
              })),
            });
          }
          found.push(...scanMode(m, sku, postCode));
        }
      }
    }
    console.log('done', sku, name);
  }

  fs.writeFileSync(
    path.join(__dirname, '_au_ds_info_find.json'),
    JSON.stringify({ found, modesWithServices }, null, 2)
  );

  console.log('\n=== SERVICE-LEVEL info hyperlink ===');
  const serviceHits = found.filter((f) => f.level === 'service');
  console.log(serviceHits.length ? JSON.stringify(serviceHits, null, 2) : 'NONE');

  console.log('\n=== MODE that has deliveryServices + linkText (link below services likely) ===');
  const modeHits = found.filter((f) => f.level === 'mode-with-services');
  // unique by sku+mode
  const uniq = [];
  const seen = new Set();
  for (const h of modeHits) {
    const k = h.sku + '|' + h.mode;
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push(h);
  }
  console.log(JSON.stringify(uniq, null, 2));

  console.log('\n=== All modes that expose deliveryServices ===');
  const uniqModes = [];
  const seen2 = new Set();
  for (const m of modesWithServices) {
    const k = m.sku + '|' + m.mode + '|' + m.postCode;
    if (seen2.has(k)) continue;
    seen2.add(k);
    uniqModes.push(m);
  }
  console.log(JSON.stringify(uniqModes, null, 2));

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

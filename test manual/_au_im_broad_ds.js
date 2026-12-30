const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const POSTCODE = '2000';

// Broader IM + accessory codes from shop / known AU catalog
const QUERIES = [
  'galaxy',
  'phone',
  'tablet',
  'watch',
  'buds',
  'flip',
  'fold',
  'a27',
  'a57',
  's25',
  's24',
];

function hasInfo(obj) {
  if (!obj) return false;
  if (obj.linkText && String(obj.linkText).trim()) return true;
  if (obj.infoLink || obj.informationLink) return true;
  return /<a\s+[^>]*href=/i.test(`${obj.description || ''}${obj.longDescription || ''}`);
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json' },
  });

  const skuSet = new Set();
  for (const q of QUERIES) {
    const r = await ctx.get(
      `${OCC}/products/search?query=${encodeURIComponent(q)}&pageSize=50&fields=products(code,name,categoryTypeCode,productTypeCode)`
    );
    if (r.status() !== 200) continue;
    const j = await r.json();
    for (const p of j.products || []) {
      const code = p.code || '';
      // IM-ish: SM- phones/tablets/wearables, not TV/monitor/ha
      if (/^SM-[SARFXLW]\d/i.test(code) || /^SM-R/i.test(code)) {
        skuSet.add(code);
      }
    }
  }

  // also force-include common IM families
  [
    'SM-S936BZKAATS',
    'SM-S938BZKAATS',
    'SM-S931BZKFATS',
    'SM-A576BZVOATS',
    'SM-A276BZKDATS',
    'SM-F956BZKAATS',
    'SM-F741BLBAATS',
    'SM-X910NZAAXSA',
    'SM-L705FZB1XSA',
    'SM-R960NZKAXSA',
    'SM-R420NZKAASA',
    'SM-S948BZKAATS',
    'EP-T2510NBEGAU',
    'SM-R510NZAAXSA',
  ].forEach((s) => skuSet.add(s));

  const skus = [...skuSet];
  console.log('Candidate IM-ish SKUs:', skus.length);

  const hits = [];
  const noMode = [];
  const standardOnly = [];

  for (const sku of skus) {
    const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
    if (add.status() >= 400) continue;

    const r = await ctx.get(
      `${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=${POSTCODE}`
    );
    if (r.status() !== 200) {
      noMode.push(sku);
      continue;
    }
    const j = await r.json();
    const modes = [];
    for (const g of j.deliveryGroups || []) {
      for (const m of g.deliveryModes || []) modes.push(m);
    }
    if (!modes.length) {
      noMode.push(sku);
      continue;
    }

    const withSvc = modes.filter((m) => (m.deliveryServices || []).length);
    const modeInfo = modes.filter((m) => hasInfo(m));
    const svcInfo = [];
    for (const m of modes) {
      for (const s of m.deliveryServices || []) {
        if (hasInfo(s)) svcInfo.push({ mode: m.code, service: s.code, linkText: s.linkText });
      }
    }

    if (withSvc.length || modeInfo.length || svcInfo.length) {
      hits.push({
        sku,
        modes: modes.map((m) => ({
          code: m.code,
          name: m.name,
          linkText: m.linkText || null,
          services: (m.deliveryServices || []).map((s) => ({
            code: s.code,
            name: s.name || s.checkoutName,
            linkText: s.linkText || null,
          })),
        })),
        modeInfo: modeInfo.map((m) => ({ code: m.code, linkText: m.linkText })),
        svcInfo,
      });
      console.log('HIT', sku, JSON.stringify(hits[hits.length - 1], null, 0).slice(0, 300));
    } else {
      standardOnly.push({
        sku,
        modes: modes.map((m) => m.code),
      });
    }
  }

  fs.writeFileSync(
    path.join(__dirname, '_au_im_broad_ds.json'),
    JSON.stringify({ hits, standardOnlySample: standardOnly.slice(0, 20), total: skus.length }, null, 2)
  );
  console.log('\nHITS with services or info links:', hits.length);
  console.log(JSON.stringify(hits, null, 2));
  console.log('\nStandard-only sample count:', standardOnly.length);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

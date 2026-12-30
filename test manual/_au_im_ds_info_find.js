const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

// IM candidates (phones / tablets / wearables / buds)
const SKUS = [
  'SM-S936BZKAATS',
  'SM-S938BZKAATS',
  'SM-S931BZKFATS',
  'SM-S928BZKAATS',
  'SM-S926BZKAATS',
  'SM-A576BZVOATS',
  'SM-A276BZKDATS',
  'SM-F956BZKAATS',
  'SM-F741BLBAATS',
  'SM-X910NZAAXSA',
  'SM-X710NZAAXSA',
  'SM-L705FZB1XSA',
  'SM-R960NZKAXSA',
  'SM-R420NZKAASA',
  'SM-S948BZKAATS',
  'SM-S942BLBEATS',
];
const POSTCODES = ['2000', '3000'];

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

  const summary = [];

  for (const sku of SKUS) {
    const prod = await ctx.get(`${OCC}/products/${sku}?fields=code,name,isIMProduct,isCEProduct`);
    if (prod.status() !== 200) {
      summary.push({ sku, err: 'missing ' + prod.status() });
      continue;
    }
    const pj = await prod.json();
    const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
    if (add.status() >= 400) {
      summary.push({ sku, name: pj.name, err: 'add ' + add.status() });
      continue;
    }

    const row = {
      sku,
      name: pj.name,
      isIM: pj.isIMProduct,
      modes: [],
      withServices: [],
      modeInfoLinks: [],
      serviceInfoLinks: [],
    };

    for (const postCode of POSTCODES) {
      const r = await ctx.get(
        `${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=${postCode}`
      );
      if (r.status() !== 200) continue;
      const j = await r.json();
      for (const g of j.deliveryGroups || []) {
        for (const m of g.deliveryModes || []) {
          row.modes.push({ postCode, code: m.code, name: m.name, cost: m.deliveryCost?.formattedValue });
          const services = m.deliveryServices || [];
          if (services.length) {
            row.withServices.push({
              postCode,
              mode: m.code,
              modeLinkText: m.linkText || null,
              services: services.map((s) => ({
                code: s.code,
                name: s.name || s.checkoutName,
                linkText: s.linkText || null,
              })),
            });
          }
          if (hasInfo(m)) {
            row.modeInfoLinks.push({
              postCode,
              mode: m.code,
              linkText: m.linkText,
              hasServices: services.length > 0,
            });
          }
          for (const s of services) {
            if (hasInfo(s)) {
              row.serviceInfoLinks.push({
                postCode,
                mode: m.code,
                service: s.code,
                linkText: s.linkText,
              });
            }
          }
        }
      }
    }
    // dedupe
    row.modes = [...new Map(row.modes.map((m) => [m.code, m])).values()];
    summary.push(row);
    console.log(
      sku,
      '| services?',
      row.withServices.length > 0,
      '| modeLink?',
      row.modeInfoLinks.length > 0,
      '| serviceLink?',
      row.serviceInfoLinks.length > 0
    );
  }

  fs.writeFileSync(path.join(__dirname, '_au_im_ds_info.json'), JSON.stringify(summary, null, 2));

  const withSvc = summary.filter((r) => r.withServices?.length);
  const withModeLinkAndSvc = summary.filter((r) =>
    r.modeInfoLinks?.some((l) => l.hasServices)
  );
  const withSvcLink = summary.filter((r) => r.serviceInfoLinks?.length);

  console.log('\nIM with deliveryServices:', withSvc.map((r) => r.sku));
  console.log('IM with mode info link + services:', withModeLinkAndSvc.map((r) => r.sku));
  console.log('IM with service-level info link:', withSvcLink.map((r) => r.sku));
  console.log(
    '\nDetail mode links:',
    JSON.stringify(
      summary
        .filter((r) => r.modeInfoLinks?.length || r.withServices?.length)
        .map((r) => ({
          sku: r.sku,
          name: r.name,
          modeInfoLinks: r.modeInfoLinks,
          withServices: r.withServices,
          serviceInfoLinks: r.serviceInfoLinks,
        })),
      null,
      2
    )
  );

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

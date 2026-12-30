const fs = require('fs');
const path = require('path');
const { request } = require('playwright');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

function collectInfoLinks(j, sku, postCode) {
  const rows = [];
  for (const g of j.deliveryGroups || []) {
    for (const m of g.deliveryModes || []) {
      const modeLink = {
        level: 'mode',
        sku,
        postCode,
        mode: m.code,
        modeName: m.name,
        linkText: m.linkText,
        longDescription: (m.longDescription || '').toString().slice(0, 200),
        hasHref: /<a\s+href=/i.test(m.longDescription || m.description || ''),
      };
      if (m.linkText || modeLink.hasHref) rows.push(modeLink);

      for (const s of m.deliveryServices || []) {
        const desc = (s.description || s.longDescription || '').toString();
        if (s.linkText || /<a\s+href=/i.test(desc) || s.infoLink || s.informationLink) {
          rows.push({
            level: 'service',
            sku,
            postCode,
            mode: m.code,
            service: s.code,
            serviceName: s.name || s.checkoutName,
            linkText: s.linkText,
            description: desc.slice(0, 200),
            hasHref: /<a\s+href=/i.test(desc),
          });
        }
      }
    }
  }
  return rows;
}

(async () => {
  // from saved
  const saved = JSON.parse(fs.readFileSync(path.join(__dirname, '_au_slot_dm_full.json'), 'utf8'));
  console.log('SAVED QA75/2000', JSON.stringify(collectInfoLinks(saved, 'QA75QN90DAWXXY', '2000'), null, 2));

  // live check a few SKUs
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json' },
  });
  const skus = ['QA75QN90DAWXXY', 'SM-S936BZKAATS', 'SM-L705FZB1XSA'];
  const all = [];
  for (const sku of skus) {
    const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
    if (add.status() >= 400) continue;
    const r = await ctx.get(
      `${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=2000`
    );
    if (r.status() !== 200) continue;
    const j = await r.json();
    all.push(...collectInfoLinks(j, sku, '2000'));
  }
  console.log('\nLIVE', JSON.stringify(all, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

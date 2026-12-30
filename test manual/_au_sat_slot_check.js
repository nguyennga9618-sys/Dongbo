const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SKU = 'QA75QN90DAWXXY';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json' },
  });
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: SKU }, quantity: 1 },
  });
  const r = await ctx.get(
    `${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=2000`
  );
  const j = await r.json();
  fs.writeFileSync(path.join(__dirname, '_au_sat_dm.json'), JSON.stringify(j, null, 2));

  for (const g of j.deliveryGroups || []) {
    for (const m of g.deliveryModes || []) {
      const dates = m.availableDeliveryDates || [];
      const avail = dates.filter((d) => d.isDateAvailable);
      console.log({
        code: m.code,
        name: m.name,
        cost: m.deliveryCost?.formattedValue,
        active: m.active,
        disabled: m.disabled || m.unavailable,
        dateTotal: dates.length,
        dateAvail: avail.length,
        firstDates: dates.slice(0, 5).map((d) => ({ d: d.formattedDate, a: d.isDateAvailable })),
        linkText: m.linkText,
        hasLongDesc: !!(m.longDescription || m.description),
      });
    }
  }
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

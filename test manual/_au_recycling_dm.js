const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const API = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const skus = [
  'QA65Q80RAWXXY',
  'QA75QN900DWXXY',
  'QA75QN95BAWXXY',
  'WW85M74GNOR/SA',
  'DV90BB9440GBSA',
  'QA65S85FAEXXY',
  'QA65LS03FAWXXY',
  'RF85DB960012A1',
];

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  const out = [];

  for (const sku of skus) {
    const row = { sku };
    try {
      const cart = await (await ctx.post(`${API}/users/anonymous/carts?fields=code,guid`)).json();
      const id = cart.guid || cart.code;
      const add = await ctx.post(
        `${API}/users/anonymous/carts/${id}/entries?code=${encodeURIComponent(sku)}&qty=1`
      );
      row.add = add.status();
      if (!add.ok()) {
        row.addErr = (await add.text()).slice(0, 160);
        out.push(row);
        continue;
      }
      const dm = await ctx.get(
        `${API}/users/anonymous/carts/${id}/deliverymodes?postCode=2000&fields=FULL`
      );
      row.dm = dm.status();
      if (dm.ok()) {
        const j = await dm.json();
        const list = j.deliveryModes || [];
        row.modes = list.map((m) => m.name || m.code);
        row.codes = list.map((m) => m.code);
        const blob = JSON.stringify(list).toLowerCase();
        row.hasRecyclWord = blob.includes('recycl');
        row.hasInfoLink = blob.includes('recycling information') || blob.includes('recycl');
        // keep descriptions that may contain links
        row.descs = list
          .map((m) => ({ code: m.code, name: m.name, desc: (m.description || '').slice(0, 180) }))
          .filter((m) => /recycl|weee|information|install/i.test(`${m.name} ${m.desc}`));
      } else {
        row.dmErr = (await dm.text()).slice(0, 160);
      }
    } catch (e) {
      row.err = String(e).slice(0, 160);
    }
    out.push(row);
  }

  console.log(JSON.stringify(out, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

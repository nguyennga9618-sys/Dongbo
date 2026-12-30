const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SKUS = [
  'QA75QN90DAWXXY',
  'QA65QN90DAWXXY',
  'QA85QN90DAWXXY',
  'QA55QN90DAWXXY',
  'QA50QN90DAWXXY',
  'WW90CGC04DABSA',
  'DW60M6050FW/SA',
  'RF23DB9750QLAA', // unlikely AU but skip if fail
];
const POSTCODES = ['2000', '3000', '4000'];

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });

  const summary = [];

  for (const sku of SKUS) {
    // quick product exists check
    const prod = await ctx.get(`${OCC}/products/${sku}?fields=code,name,purchasable`);
    if (prod.status() !== 200) {
      summary.push({ sku, err: 'product ' + prod.status() });
      continue;
    }
    const pj = await prod.json();
    console.log('\n===', sku, pj.name, 'purchasable', pj.purchasable);

    const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
    const code = cart.code;
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${code}/entries?fields=FULL`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
    if (add.status() >= 400) {
      summary.push({ sku, err: 'add ' + add.status() + ' ' + (await add.text()).slice(0, 200) });
      continue;
    }

    for (const postCode of POSTCODES) {
      // set delivery address
      const addr = await ctx.put(
        `${OCC}/users/anonymous/carts/${code}/addresses/delivery?fields=FULL`,
        {
          headers: { 'Content-Type': 'application/json' },
          data: {
            firstName: 'Test',
            lastName: 'User',
            line1: '1 Test St',
            town: postCode === '2000' ? 'Sydney' : postCode === '3000' ? 'Melbourne' : 'Brisbane',
            postalCode: postCode,
            country: { isocode: 'AU' },
            shippingAddress: true,
            visibleInAddressBook: false,
          },
        }
      );
      // also try postCode query only
      const dmUrls = [
        `${OCC}/users/anonymous/carts/${code}/deliverymodes?fields=FULL&postCode=${postCode}`,
        `${OCC}/users/anonymous/carts/${code}/deliverymodes?fields=DEFAULT&postCode=${postCode}`,
      ];
      for (const url of dmUrls) {
        const r = await ctx.get(url);
        const t = await r.text();
        if (r.status() !== 200) {
          if (url.includes('FULL')) console.log('  dm', postCode, r.status(), t.slice(0, 150));
          continue;
        }
        let j;
        try {
          j = JSON.parse(t);
        } catch {
          continue;
        }
        const modes = j.deliveryModes || j.deliveryModeList || [];
        const modeArr = Array.isArray(modes) ? modes : Object.values(modes);
        const slotInfo = [];
        for (const m of modeArr) {
          const slots =
            m.timeSlots ||
            m.deliveryTimeSlots ||
            m.namedDeliveryDateSlots ||
            m.availableTimeSlots ||
            [];
          const dates = m.deliveryDates || m.availableDates || m.namedDeliveryDates || [];
          // walk for price-like fields
          const text = JSON.stringify(m);
          const hasPrice = /"value"\s*:\s*[1-9]|"formattedValue"\s*:\s*"\$?[1-9]|deliveryCost|slotPrice|timeSlot.*price/i.test(
            text
          );
          const priceHits = [...text.matchAll(/"formattedValue"\s*:\s*"([^"]+)"/g)].map((x) => x[1]);
          const uniquePrices = [...new Set(priceHits)];
          slotInfo.push({
            code: m.code || m.name,
            name: m.name,
            deliveryCost: m.deliveryCost?.formattedValue || m.deliveryCost?.value,
            slotCount: Array.isArray(slots) ? slots.length : 0,
            dateCount: Array.isArray(dates) ? dates.length : 0,
            prices: uniquePrices.slice(0, 15),
            keys: Object.keys(m),
            hasPriceHint: hasPrice,
          });
        }
        if (url.includes('FULL') || modeArr.length) {
          console.log('  postCode', postCode, 'modes', slotInfo.length, JSON.stringify(slotInfo, null, 2).slice(0, 2500));
          summary.push({ sku, postCode, modes: slotInfo, addrStatus: addr.status() });
          // dump first mode full for inspection once
          if (modeArr[0] && !fs.existsSync(path.join(__dirname, '_au_slot_mode_sample.json'))) {
            fs.writeFileSync(
              path.join(__dirname, '_au_slot_mode_sample.json'),
              JSON.stringify({ sku, postCode, mode: modeArr[0], allKeys: modeArr.map((m) => Object.keys(m)) }, null, 2)
            );
          }
        }
        break; // one successful dm call per postcode
      }
    }
  }

  fs.writeFileSync(path.join(__dirname, '_au_slot_price_summary.json'), JSON.stringify(summary, null, 2));
  console.log('\nSUMMARY written', summary.length, 'rows');
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

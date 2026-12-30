const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SKUS = [
  'QA75QN90DAWXXY',
  'QA65QN90DAWXXY',
  'QA85QN90DAWXXY',
  'SM-S936BZKAATS',
  'SM-A276BZKDATS',
  'SM-L705FZB1XSA',
];
const POSTCODES = ['2000', '3000', '2148'];

function walkSlots(node, acc = [], path = '') {
  if (!node || typeof node !== 'object') return acc;
  if (Array.isArray(node)) {
    node.forEach((v, i) => walkSlots(v, acc, `${path}[${i}]`));
    return acc;
  }
  const keys = Object.keys(node);
  const looksLikeSlot =
    ('startTime' in node || 'endTime' in node || 'timeSlotCode' in node || 'slotCode' in node || 'deliveryTimeSlot' in node) &&
    ('deliveryCost' in node || 'price' in node || 'formattedValue' in node || 'name' in node || 'code' in node);
  if (looksLikeSlot || (node.deliveryCost && (node.startTime || node.timeSlotCode || node.slotCode))) {
    acc.push({
      path,
      code: node.code || node.timeSlotCode || node.slotCode,
      name: node.name || node.description,
      start: node.startTime || node.fromTime || node.start,
      end: node.endTime || node.toTime || node.end,
      cost: node.deliveryCost?.formattedValue || node.deliveryCost?.value || node.price?.formattedValue || node.price?.value || node.formattedValue,
      rawCost: node.deliveryCost,
      available: node.available ?? node.isAvailable ?? node.isDateAvailable,
    });
  }
  for (const [k, v] of Object.entries(node)) {
    if (typeof v === 'object') walkSlots(v, acc, path ? `${path}.${k}` : k);
  }
  return acc;
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });

  const results = [];

  for (const sku of SKUS) {
    const prod = await ctx.get(`${OCC}/products/${sku}?fields=code,name,purchasable`);
    if (prod.status() !== 200) {
      results.push({ sku, err: 'no product' });
      continue;
    }
    const pj = await prod.json();
    const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
    const code = cart.code;
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
    if (add.status() >= 400) {
      results.push({ sku, name: pj.name, err: 'add fail ' + add.status() });
      continue;
    }

    for (const postCode of POSTCODES) {
      const r = await ctx.get(
        `${OCC}/users/anonymous/carts/${code}/deliverymodes?fields=FULL&postCode=${postCode}`
      );
      if (r.status() !== 200) {
        results.push({ sku, postCode, err: 'dm ' + r.status() });
        continue;
      }
      const j = await r.json();
      const modes = [];
      for (const g of j.deliveryGroups || []) {
        for (const m of g.deliveryModes || []) {
          const dates = m.availableDeliveryDates || [];
          const availDates = dates.filter((d) => d.isDateAvailable);
          const slotsOnDates = [];
          for (const d of dates) {
            const slots = d.availableTimeSlots || d.timeSlots || d.deliveryTimeSlots || [];
            if (slots.length) {
              slotsOnDates.push({
                date: d.formattedDate,
                available: d.isDateAvailable,
                slots: slots.map((s) => ({
                  code: s.code || s.timeSlotCode || s.slotCode,
                  name: s.name,
                  cost: s.deliveryCost?.formattedValue || s.deliveryCost?.value || s.price?.formattedValue || s.price?.value,
                  start: s.startTime,
                  end: s.endTime,
                })),
              });
            }
          }
          const walked = walkSlots(m);
          modes.push({
            code: m.code,
            name: m.name,
            type: m.deliveryModeType || m.type,
            deliveryCost: m.deliveryCost?.formattedValue || m.deliveryCost?.value,
            dateCount: dates.length,
            availDateCount: availDates.length,
            sampleDates: dates.slice(0, 3).map((d) => ({
              d: d.formattedDate,
              avail: d.isDateAvailable,
              keys: Object.keys(d),
            })),
            slotsOnDates: slotsOnDates.slice(0, 5),
            walkedSlots: walked.slice(0, 20),
            modeKeys: Object.keys(m),
          });
        }
      }
      const row = { sku, name: pj.name, postCode, modeCount: modes.length, modes };
      results.push(row);
      console.log(
        JSON.stringify(
          {
            sku,
            postCode,
            modes: modes.map((m) => ({
              code: m.code,
              name: m.name,
              deliveryCost: m.deliveryCost,
              availDates: m.availDateCount,
              slotsFound: m.walkedSlots.length,
              slotPrices: [...new Set(m.walkedSlots.map((s) => s.cost).filter(Boolean))],
              sampleDateKeys: m.sampleDates[0]?.keys,
            })),
          },
          null,
          2
        )
      );

      // save one full payload for calendar SKU
      if (sku === 'QA75QN90DAWXXY' && postCode === '2000') {
        fs.writeFileSync(path.join(__dirname, '_au_slot_dm_full.json'), JSON.stringify(j, null, 2));
      }
    }
  }

  fs.writeFileSync(path.join(__dirname, '_au_slot_price_results.json'), JSON.stringify(results, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

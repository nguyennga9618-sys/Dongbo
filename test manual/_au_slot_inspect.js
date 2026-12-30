const fs = require('fs');
const path = require('path');

const j = JSON.parse(fs.readFileSync(path.join(__dirname, '_au_slot_dm_full.json'), 'utf8'));
const modes = (j.deliveryGroups || []).flatMap((g) => g.deliveryModes || []);
console.log('mode count', modes.length);

for (const m of modes) {
  const dates = m.availableDeliveryDates || [];
  const avail = dates.filter((d) => d.isDateAvailable);
  console.log('\nMODE', m.code, '|', m.name, '| cost', m.deliveryCost?.formattedValue);
  console.log('  date total', dates.length, 'available', avail.length);
  if (dates[0]) console.log('  date keys', Object.keys(dates[0]));
  // find any nested array with length
  for (const [k, v] of Object.entries(m)) {
    if (Array.isArray(v) && v.length && k !== 'availableDeliveryDates' && k !== 'additionalFields') {
      console.log('  array', k, v.length, typeof v[0] === 'object' ? Object.keys(v[0]) : v[0]);
    }
  }
  // check a date that might have slots field empty vs missing
  const sample = dates.find((d) => Object.keys(d).length > 3) || dates[0];
  if (sample) console.log('  sample date', JSON.stringify(sample).slice(0, 400));
}

// Paid modes summary across results
const results = JSON.parse(fs.readFileSync(path.join(__dirname, '_au_slot_price_results.json'), 'utf8'));
const paid = {};
for (const row of results) {
  if (!row.modes) continue;
  for (const m of row.modes) {
    const cost = m.deliveryCost;
    if (!cost || cost === '$0.00') continue;
    const key = m.code + '|' + cost;
    if (!paid[key]) paid[key] = { code: m.code, name: m.name, cost, skus: new Set(), postCodes: new Set() };
    paid[key].skus.add(row.sku);
    paid[key].postCodes.add(row.postCode);
  }
}
console.log('\n=== PAID delivery modes (mode-level price, not timeslot) ===');
for (const v of Object.values(paid)) {
  console.log({
    code: v.code,
    name: v.name,
    cost: v.cost,
    skus: [...v.skus],
    postCodes: [...v.postCodes],
  });
}

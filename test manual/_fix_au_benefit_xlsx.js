const XLSX = require('xlsx');

const path = process.argv[2] || 'C:/Users/USER/Downloads/auProductCatalog.xlsx';
const outPath = process.argv[3] || path.replace(/\.xlsx$/i, '_fixed.xlsx');
const wb = XLSX.readFile(path);
const sheetName = wb.SheetNames[0];
const ws = wb.Sheets[sheetName];
const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

const headers = rows[0].map((h) => {
  if (typeof h !== 'string') return h;
  return h.replace(/lang=fr_be/g, 'lang=en');
});

// product-group cols were wrongly duplicated as code/description
if (headers[22] === 'code') headers[22] = 'productGroupCode';
if (headers[23] === 'description') headers[23] = 'productGroupDescription';

const row = [...rows[1]];
const idx = (name) => headers.indexOf(name);
const set = (name, value) => {
  const i = idx(name);
  if (i < 0) throw new Error('missing header ' + name);
  row[i] = value;
};

set('code', 'AU_161226_BENEFIT');
set('title', 'AU_161226_BENEFIT');
set('localizedTitle(lang=en)', 'AU_161226_BENEFIT');
set('site', 'au');
set('description', 'AU 161226 benefit');
if (idx('description(lang=en)') >= 0) set('description(lang=en)', 'AU 161226 benefit');
set('startDate', '2026/12/15 00:00:00');
set('endDate', '2026/12/19 00:00:00');
set('showOnPDP', true);
set('showOnPLP', true);
set('products', 'QA55S95FAWXXY');
set('productsAction', '');
set('benefitType', 'ADD_ON_BENEFIT');
set('priority', 1000);
set('showOnCart', true);
set('offerText', 'AU_161226_BENEFIT');
if (idx('localizedOfferText(lang=en)') >= 0) set('localizedOfferText(lang=en)', 'AU_161226_BENEFIT');
set('productGroupCode', '');
set('productGroupDescription', '');

for (let i = 0; i < row.length; i++) {
  if ((row[i] === 'en' || row[i] === 'fr_be' || row[i] === 'us') && headers[i] !== 'site') {
    row[i] = '';
  }
}
set('site', 'au');

wb.Sheets[sheetName] = XLSX.utils.aoa_to_sheet([headers, row]);
XLSX.writeFile(wb, outPath);

const check = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' });
const h = check[0];
const r = check[1];
const pick = [
  'code', 'title', 'localizedTitle(lang=en)', 'site', 'description', 'description(lang=en)',
  'products', 'benefitType', 'offerText', 'localizedOfferText(lang=en)',
  'productGroupCode', 'productGroupDescription', 'startDate', 'endDate',
];
const summary = {};
for (const p of pick) {
  const i = h.indexOf(p);
  summary[p] = i < 0 ? '(missing header)' : r[i];
}
console.log(JSON.stringify({
  outPath,
  fr_be_left: h.some((x) => String(x).includes('fr_be')),
  code_header_count: h.filter((x) => x === 'code').length,
  summary,
}, null, 2));

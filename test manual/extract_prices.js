const fs = require('fs');
const s = fs.readFileSync(__dirname + '/price_dump.json', 'utf8');
const i = s.indexOf('{');
const d = JSON.parse(s.slice(i));
const skus = ['UA98U9000HWXXY', 'QA40Q5FAAWXXY', 'QA55QN1EHAWXXY', 'QA65LS03FAWXXY', 'QA65QN900FWXXY', 'UA43M60HAWXXY'];
for (const sku of skus) {
  console.log('SKU', sku);
  console.log(JSON.stringify(d[sku] || [], null, 1));
}
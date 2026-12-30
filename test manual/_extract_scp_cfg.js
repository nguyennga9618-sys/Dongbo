const fs = require('fs');
const p =
  'C:/Users/USER/.cursor/projects/c-Users-USER-ww-auto/agent-transcripts/df2ee1cf-1bb0-47a7-9b97-fd53d815b915/compaction/segment_004.md';
const t = fs.readFileSync(p, 'utf8');
const keys = [
  'smcStandaloneIMEISerialNOPattern',
  'disableGCICCheckForStandalone',
  'disableSerialAndOrderNumberValidation',
  'smcStandaloneOrderNOPattern',
  'isSerialNumberEnabledForSMC',
  'companyCode',
  'C560',
];
for (const key of keys) {
  let i = 0;
  let n = 0;
  while ((i = t.indexOf(key, i)) >= 0 && n < 3) {
    console.log('\n===', key, '#', n, 'at', i);
    console.log(t.slice(Math.max(0, i - 150), i + 220).replace(/\s+/g, ' '));
    i += key.length;
    n++;
  }
}

// extract JSON array around STANDALONE_SMC cfg
const marker = '"toko.addedservice.au.INSURANCE.STANDALONE_SMC.param.isSerialNumberEnabledForSMC"';
const mi = t.indexOf(marker);
if (mi >= 0) {
  const start = t.lastIndexOf('[{', mi);
  const end = t.indexOf('}]', mi) + 2;
  const blob = t.slice(start, end);
  fs.writeFileSync(__dirname + '/_scp_cfg_blob.json', blob);
  console.log('\ncfg blob len', blob.length);
  try {
    const arr = JSON.parse(blob);
    for (const row of arr) {
      const k = row.key || '';
      if (/standalone|smc|serial|order|gcic|pattern|disable/i.test(k)) {
        console.log(row.key, '=', row.value);
      }
    }
  } catch (e) {
    console.log('parse fail', e.message);
    // try softer extract
    const re = /"key":"([^"]*(?:standalone|smc|serial|order|gcic|pattern|disable)[^"]*)","value":("[^"]*"|null)/gi;
    let m;
    while ((m = re.exec(blob))) console.log(m[1], '=', m[2]);
  }
}

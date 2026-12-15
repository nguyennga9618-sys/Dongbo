const fs = require('fs');
const t = fs.readFileSync(
  'C:/Users/USER/.cursor/projects/c-Users-USER-ww-auto/agent-transcripts/df2ee1cf-1bb0-47a7-9b97-fd53d815b915/compaction/segment_004.md',
  'utf8'
);
const i = t.indexOf('"toko.addedservice.au.INSURANCE.STANDALONE_SMC.param.isSerialNumberEnabledForSMC"');
const chunk = t.slice(i, i + 8000);
fs.writeFileSync(__dirname + '/_scp_smc_chunk.txt', chunk);
const re = /"key":"([^"]+)","value":("[^"]*"|null|true|false)/g;
let m;
while ((m = re.exec(chunk))) {
  const k = m[1];
  if (/serial|order|pattern|company|gcic|disable|valid|standalone/i.test(k)) console.log(k, '=', m[2]);
}

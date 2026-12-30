const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const TOKEN = process.env.JIRA_TOKEN;
const BASE = 'https://jira.secext.samsung.net';

async function get(url) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' },
  });
  return { status: res.status, json: await res.json() };
}

(async () => {
  const fields =
    'id,key,name,precondition,objective,testScript,customField,folder,labels,status,priority';
  const urls = [
    `${BASE}/rest/atm/1.0/testcase/RT-T49652`,
    `${BASE}/rest/tests/1.0/testcase/RT-T49652?fields=${encodeURIComponent(fields)}`,
  ];
  const out = {};
  for (const url of urls) {
    const r = await get(url);
    console.log('===', r.status, url.replace(BASE, '').slice(0, 80));
    console.log(JSON.stringify(r.json, null, 2));
    out[url] = r;
  }
  fs.writeFileSync(path.join(__dirname, '_rt_t49652.json'), JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

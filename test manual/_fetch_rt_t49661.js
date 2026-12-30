const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const TOKEN = process.env.JIRA_TOKEN;
const BASE = 'https://jira.secext.samsung.net';

(async () => {
  const url = `${BASE}/rest/atm/1.0/testcase/RT-T49661`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' },
  });
  const j = await res.json();
  console.log('status', res.status);
  console.log(JSON.stringify(j, null, 2));
  fs.writeFileSync(path.join(__dirname, '_rt_t49661.json'), JSON.stringify(j, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

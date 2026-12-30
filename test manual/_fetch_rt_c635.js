const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const TOKEN = process.env.JIRA_TOKEN;
const BASE = 'https://jira.secext.samsung.net';

async function get(url) {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/json',
    },
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 500) };
  }
  return { status: res.status, json };
}

(async () => {
  const out = {};

  // Zephyr Scale / TM4J style
  const tries = [
    `${BASE}/rest/atm/1.0/testcase/RT-C635`,
    `${BASE}/rest/tests/1.0/testcase/RT-C635`,
    `${BASE}/rest/tests/1.0/testcase/search?query=key = "RT-C635"`,
    `${BASE}/rest/raven/1.0/api/test?keys=RT-C635`,
    `${BASE}/rest/api/2/issue/RT-C635`,
    `${BASE}/rest/zapi/latest/teststep/RT-C635`,
    `${BASE}/rest/tests/1.0/project/19758/testcases?query=key = "RT-C635"`,
    `${BASE}/rest/tests/1.0/testcase/210781`,
    `${BASE}/rest/atm/1.0/testcase/search?query=key = "RT-C635"`,
  ];

  for (const url of tries) {
    const r = await get(url);
    console.log('\n===', r.status, url.replace(BASE, ''));
    const preview = JSON.stringify(r.json, null, 2);
    console.log(preview.slice(0, 800));
    out[url] = { status: r.status, body: r.json };
  }

  // If we get an issue id, fetch zapi steps
  const issue = out[`${BASE}/rest/api/2/issue/RT-C635`];
  if (issue?.status === 200 && issue.body?.id) {
    const id = issue.body.id;
    for (const url of [
      `${BASE}/rest/zapi/latest/teststep/${id}`,
      `${BASE}/rest/atm/1.0/testcase/RT-C635`,
      `${BASE}/rest/tests/1.0/testcase/RT-C635?fields=id,key,name,project,folder,status,priority,component,labels,owner,objective,precondition,testScript,customField`,
    ]) {
      const r = await get(url);
      console.log('\n=== follow', r.status, url.replace(BASE, ''));
      console.log(JSON.stringify(r.json, null, 2).slice(0, 3000));
      out[url] = { status: r.status, body: r.json };
    }
  }

  fs.writeFileSync(path.join(__dirname, '_rt_c635.json'), JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

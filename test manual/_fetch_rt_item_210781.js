const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const TOKEN = process.env.JIRA_TOKEN;
const BASE = 'https://jira.secext.samsung.net';

async function get(url) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' },
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 3000) };
  }
  return { status: res.status, json };
}

(async () => {
  // Full testrun from atm
  const run = await get(`${BASE}/rest/atm/1.0/testrun/RT-C635`);
  const items = run.json.items || [];
  console.log('run items', items.length);

  const hit = items.find((i) => i.id === 210781 || String(i.id) === '210781');
  console.log('direct hit', hit);

  // maybe assignedTestCaseId is testCase id not item id
  const byTestCaseId = items.filter((i) => JSON.stringify(i).includes('210781'));
  console.log('contains 210781', byTestCaseId.slice(0, 5));

  // Fetch item endpoints
  for (const url of [
    `${BASE}/rest/atm/1.0/testrun/RT-C635/testrunitem/210781`,
    `${BASE}/rest/tests/1.0/testrun/RT-C635/testrunitem/210781?fields=id,key,status,testCase,environment,assignedTo,userKey,comment,scriptResults`,
    `${BASE}/rest/tests/1.0/testrunitem/210781?fields=id,key,status,testCase,environment,assignedTo,comment,scriptResults,testScript`,
    `${BASE}/rest/atm/1.0/testcase/RT-T210781`,
    `${BASE}/rest/tests/1.0/testcase/RT-T210781?fields=id,key,name,precondition,objective,testScript,customField,folder`,
  ]) {
    const r = await get(url);
    console.log('\n===', r.status, url.replace(BASE, '').slice(0, 140));
    console.log(JSON.stringify(r.json, null, 2).slice(0, 2500));
  }

  // Save all item ids sample and search nearby
  const ids = items.map((i) => i.id).sort((a, b) => a - b);
  console.log('\nid range', ids[0], ids[ids.length - 1], 'has 210781', ids.includes(210781));

  // Get testcase keys near addon / delivery / important info
  const keywords = /addon|add-on|add on|delivery|important information|wall mount|installation|information hyperlink|cms/i;
  const interesting = [];
  for (const item of items.slice(0, 50)) {
    // fetch each test case name - too many. Instead dump keys and later batch
  }

  // Batch get test cases mentioned - first get item 210781 from full list by scanning all with detail API
  // Try test result id
  for (const url of [
    `${BASE}/rest/tests/1.0/testresult/210781?fields=id,key,status,testCase,comment,scriptResults,environment`,
    `${BASE}/rest/atm/1.0/testresult/210781`,
  ]) {
    const r = await get(url);
    console.log('\nRESULT', r.status, url.replace(BASE, ''));
    console.log(JSON.stringify(r.json, null, 2).slice(0, 3000));
  }

  // Write items to file for local search
  fs.writeFileSync(path.join(__dirname, '_rt_c635_items.json'), JSON.stringify(items, null, 2));
  console.log('wrote items', items.length);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

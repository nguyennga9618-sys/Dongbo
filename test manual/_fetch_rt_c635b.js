const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const TOKEN = process.env.JIRA_TOKEN;
const BASE = 'https://jira.secext.samsung.net';
const FIELDS =
  'id,key,name,project,folder,status,priority,component,labels,owner,objective,precondition,testScript,customField,websiteTestCase';

async function get(url) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' },
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 1000) };
  }
  return { status: res.status, json };
}

(async () => {
  const urls = [
    `${BASE}/rest/tests/1.0/testcase/RT-C635?fields=${encodeURIComponent(FIELDS)}`,
    `${BASE}/rest/tests/1.0/testcase/210781?fields=${encodeURIComponent(FIELDS)}`,
    `${BASE}/rest/tests/1.0/testcase/search?query=${encodeURIComponent('key = "RT-C635"')}&fields=${encodeURIComponent(FIELDS)}`,
    `${BASE}/rest/tests/1.0/testcase/search?query=${encodeURIComponent('key LIKE "RT-C635"')}&fields=${encodeURIComponent(FIELDS)}`,
    `${BASE}/rest/tests/1.0/project/19758/testcases?query=${encodeURIComponent('key = "RT-C635"')}&fields=${encodeURIComponent(FIELDS)}`,
  ];

  for (const url of urls) {
    const r = await get(url);
    console.log('\n===', r.status, url.replace(BASE, '').slice(0, 120));
    console.log(JSON.stringify(r.json, null, 2).slice(0, 4000));
  }

  // Also try assignedTestCaseId endpoints
  for (const url of [
    `${BASE}/rest/tests/1.0/testrun/search?query=${encodeURIComponent('key = "RT-C635"')}&fields=id,key,name`,
    `${BASE}/rest/tests/1.0/folder?projectId=19758`,
  ]) {
    const r = await get(url);
    console.log('\n===', r.status, url.replace(BASE, '').slice(0, 100));
    console.log(JSON.stringify(r.json, null, 2).slice(0, 1500));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

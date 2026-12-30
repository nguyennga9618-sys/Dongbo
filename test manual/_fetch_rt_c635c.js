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
    json = { raw: text.slice(0, 2000) };
  }
  return { status: res.status, json, text: text.slice(0, 500) };
}

(async () => {
  const fields = 'id,key,name,project,status,items,testCase,testScript,precondition,objective,folder,customField';
  const urls = [
    // Cycle / run style
    `${BASE}/rest/tests/1.0/cycle/RT-C635?fields=${fields}`,
    `${BASE}/rest/tests/1.0/testrun/RT-C635?fields=${fields}`,
    `${BASE}/rest/tests/1.0/folder/RT-C635?fields=${fields}`,
    `${BASE}/rest/atm/1.0/testrun/RT-C635`,
    `${BASE}/rest/atm/1.0/folder/RT-C635`,
    // Assigned test case id
    `${BASE}/rest/tests/1.0/testcase/210781?fields=${fields}`,
    `${BASE}/rest/atm/1.0/testcase/210781`,
    // Search name contains
    `${BASE}/rest/tests/1.0/testcase/search?query=${encodeURIComponent('projectKey = "RT"')}&fields=id,key,name&maxResults=5`,
    `${BASE}/rest/tests/1.0/testcase/search?query=${encodeURIComponent('projectId = 19758')}&fields=id,key,name&maxResults=5`,
    `${BASE}/rest/atm/1.0/testcase/search?query=${encodeURIComponent('projectKey = "RT"')}&maxResults=5`,
    // Test player / trace
    `${BASE}/rest/tests/1.0/testrun/search?query=${encodeURIComponent('projectId = 19758')}&fields=id,key,name&maxResults=5`,
    `${BASE}/rest/tests/1.0/project/19758`,
    // Issue search
    `${BASE}/rest/api/2/search?jql=${encodeURIComponent('key = RT-C635')}&fields=summary,description,issuetype`,
    `${BASE}/rest/api/2/search?jql=${encodeURIComponent('project = RT AND text ~ "635"')}&maxResults=5&fields=summary,issuetype`,
  ];

  for (const url of urls) {
    const r = await get(url);
    console.log('\n===', r.status, url.replace(BASE, '').slice(0, 140));
    console.log(JSON.stringify(r.json, null, 2).slice(0, 2000));
  }

  // Discover API from swagger / openapi if any
  for (const u of [
    `${BASE}/rest/tests/1.0/`,
    `${BASE}/rest/atm/1.0/`,
    `${BASE}/plugins/servlet/atlassian-plugins/servlet/swagger`,
  ]) {
    const r = await get(u);
    console.log('\nMETA', r.status, u.replace(BASE, ''), r.text.slice(0, 300));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

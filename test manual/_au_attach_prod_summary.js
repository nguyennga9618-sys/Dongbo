const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const STG = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function groovyTriple(s) {
  // use '''...''' and escape any ''' in content
  return "'''" + String(s).replace(/'''/g, "''' + \"'''\" + '''") + "'''";
}

(async () => {
  const prod = JSON.parse(fs.readFileSync(path.join(__dirname, '_au_prod_summaries.json'), 'utf8'));

  // Modes to update on STG2: direct PROD match + siblings sharing same copy
  const plan = [];
  const add = (code, srcCode) => {
    const src = prod[srcCode] || prod[code];
    if (!src?.summary) return;
    plan.push({ code, linkText: src.linkText, summary: src.summary, from: srcCode || code });
  };

  add('au-home-appliance-installation', 'au-home-appliance-installation');
  add('au-desktop-installation', 'au-desktop-installation');
  add('au-wallmount-medium-tv-nsw', 'au-wallmount-medium-tv-nsw');
  add('au-wallmount-small-tv-nsw', 'au-wallmount-medium-tv-nsw'); // PROD only returned medium
  add('standard-au-road-CE', 'standard-au-road-CE');
  add('au-CE-fixed-date-delivery', 'standard-au-road-CE');

  console.log(
    'plan',
    plan.map((p) => ({ code: p.code, from: p.from, len: p.summary.length }))
  );

  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  const login = await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  if (login.status() !== 302 || (login.headers().location || '').includes('login_error')) {
    throw new Error('login fail');
  }
  token = csrf(await (await ctx.get(HAC + '/console/scripting')).text());

  const body = plan
    .map((p, i) => {
      return `
code_${i} = ${groovyTriple(p.code)}
link_${i} = ${groovyTriple(p.linkText)}
sum_${i} = ${groovyTriple(p.summary)}
q = new FlexibleSearchQuery("SELECT {pk} FROM {ZoneDeliveryMode} WHERE {code}=?c")
q.addQueryParameter('c', code_${i})
q.resultClassList = [PK.class]
pk = flexibleSearchService.search(q).result.find()
if (!pk) { missing.add(code_${i}) }
else {
  dm = modelService.get(pk)
  beforeLen = dm.summary != null ? dm.summary.length() : 0
  dm.linkText = link_${i}
  dm.summary = sum_${i}
  modelService.save(dm)
  updated.add([code: code_${i}, beforeLen: beforeLen, afterLen: dm.summary.length()])
}
`;
    })
    .join('\n');

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def updated = []
def missing = []
def q
def pk
def dm
def beforeLen
def code_0; def link_0; def sum_0
def code_1; def link_1; def sum_1
def code_2; def link_2; def sum_2
def code_3; def link_3; def sum_3
def code_4; def link_4; def sum_4
def code_5; def link_5; def sum_5
${body}
JsonOutput.toJson([updated: updated, missing: missing])
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
    process.exit(1);
  }
  console.log('HAC', data.executionResult);

  const cart = await (await ctx.post(`${STG}/users/anonymous/carts?fields=code`)).json();
  await ctx.post(`${STG}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: 'QA75QN90DAWXXY' }, quantity: 1 },
  });
  const j = await (
    await ctx.get(`${STG}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=2000`)
  ).json();
  for (const g of j.deliveryGroups || []) {
    for (const m of g.deliveryModes || []) {
      if (!m.linkText) continue;
      const plain = (m.summary || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      console.log('OCC', m.code, 'len', (m.summary || '').length, '|', plain.slice(0, 90));
    }
  }
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

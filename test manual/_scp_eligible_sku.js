const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  // find recent COMPLETED AU orders with CE products that have warranty product references
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]
def rows = []
def q = new FlexibleSearchQuery("SELECT {pk} FROM {Order} WHERE {code} LIKE ?c AND {status} IN ({{COMPLETED}}, {{SHIPPED}}) ORDER BY {creationtime} DESC")
q.addQueryParameter('c', 'AU%')
q.setCount(80)
flexibleSearchService.search(q).result.each { o ->
  (o.entries ?: []).each { e ->
    def code = e.product?.code ?: ''
    if (!(code.startsWith('RF') || code.startsWith('WA') || code.startsWith('WW') || code.startsWith('DV') || code.startsWith('QA') || code.startsWith('UE') || code.startsWith('QN') || code.startsWith('VS') || code.startsWith('MS') || code.startsWith('AR'))) return
    def refs = []
    try {
      (e.product?.productReferences ?: []).each { r ->
        def t = r.referenceType?.code ?: r.qualifier ?: ''
        def tc = r.target?.code ?: ''
        if (t.toString().toUpperCase().contains('WARRANTY') || t.toString().toUpperCase().contains('SMC') || t.toString().toUpperCase().contains('CARE') || tc.startsWith('P-') || tc.contains('SMC')) {
          refs << [type: t.toString(), target: tc]
        }
      }
    } catch (Exception ignore) {}
    // also available services / classification?
    rows << [order: o.code, status: o.status?.toString(), sku: code, qty: e.quantity, refs: refs]
  }
}
out.rows = rows.take(60)

// products with WARRANTY product reference P-KT
def pref = []
try {
  def pq = new FlexibleSearchQuery("SELECT {pk} FROM {ProductReference} WHERE {referenceType}=?t")
  // try common enum
} catch (Exception ignore) {}

// search ProductReference by target code like P-KT
def pq = new FlexibleSearchQuery("SELECT {pk} FROM {ProductReference} WHERE {target} IN ({{SELECT {pk} FROM {Product} WHERE {code} LIKE ?c}})")
pq.addQueryParameter('c', 'P-KT%')
pq.setCount(40)
try {
  flexibleSearchService.search(pq).result.each { r ->
    pref << [source: r.source?.code, target: r.target?.code, type: r.referenceType?.code?.toString(), active: r.active?.toString()]
  }
} catch (Exception e) {
  pref << [err: e.message.take(200)]
  // fallback iterate
  flexibleSearchService.search('SELECT {pk} FROM {ProductReference}').result.take(5000).each { r ->
    def tc = r.target?.code ?: ''
    if (tc.startsWith('P-KT') || tc.startsWith('P-QT')) {
      pref << [source: r.source?.code, target: tc, type: r.referenceType?.code?.toString()]
    }
  }
}
out.pref = pref.take(40)
JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  } else {
    console.log(data.executionResult);
    const j = JSON.parse(data.executionResult);
    // validate a few skus that have P-KT refs
    const tests = [];
    for (const p of j.pref || []) {
      if (!p.source || !p.target) continue;
      const ord = (j.rows || []).find((r) => r.sku === p.source);
      if (ord) tests.push({ model: p.source, order: ord.order, ref: p.target, type: p.type });
      if (tests.length >= 6) break;
    }
    // also any fridge order
    for (const r of j.rows || []) {
      if (r.sku.startsWith('RF') || r.sku.startsWith('WW')) tests.push({ model: r.sku, order: r.order, ref: (r.refs?.[0]?.target) || '', type: 'fromOrder' });
      if (tests.length >= 12) break;
    }
    console.log('\nVALIDATE', tests);
    for (const t of tests) {
      const serial = '123456789012345';
      const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${serial}&productCode=${encodeURIComponent(t.model)}&orderId=${encodeURIComponent(t.order)}&lang=en&curr=AUD`;
      const r = await ctx.post(url, {
        headers: { 'Content-Type': 'application/json' },
        data: { code: serial },
        failOnStatusCode: false,
      });
      console.log(t.order, t.model, t.ref, (await r.text()).replace(/\s+/g, ' ').slice(0, 280));
    }
  }
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

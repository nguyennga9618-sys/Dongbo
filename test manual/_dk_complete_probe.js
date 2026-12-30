const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel1-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMN_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def codes = [
  'dk-tokoFinancialInitialUpdateJob',
  'dk-tokoTransferConsignmentToWarehouseJob',
  'dk-tokoFinancialCompletionJob',
  'dnk-tokoFinancialInitialUpdateJob',
  'dnk-tokoTransferConsignmentToWarehouseJob',
  'dnk-tokoFinancialCompletionJob',
]
def out = [found: [:], like: []]
codes.each { c ->
  def q = new FlexibleSearchQuery("SELECT {pk},{code},{active} FROM {CronJob} WHERE {code}=?c")
  q.addQueryParameter('c', c)
  q.setResultClassList([String.class, String.class, Boolean.class])
  def rows = flexibleSearchService.search(q).result
  out.found[c] = rows.collect { [pk: it[0]?.toString(), code: it[1], active: it[2]] }
}
def q2 = new FlexibleSearchQuery("SELECT {code} FROM {CronJob} WHERE LOWER({code}) LIKE '%toko%financial%' OR LOWER({code}) LIKE '%toko%transfer%' OR LOWER({code}) LIKE 'dk-%' OR LOWER({code}) LIKE 'dnk-%'")
q2.setResultClassList([String.class])
q2.setCount(80)
out.like = flexibleSearchService.search(q2).result.findAll {
  def s = it?.toString()?.toLowerCase()
  s && (s.contains('dk') || s.contains('dnk') || s.contains('financial') || s.contains('transfer'))
}.take(60)
JsonOutput.toJson(out)
  `;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 120000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

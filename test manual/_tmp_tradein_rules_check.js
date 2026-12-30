const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: {
      commit: 'false',
      scriptType: 'groovy',
      script: `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]

// All trade-in offer rules
def rules = flexibleSearchService.search(
  new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {actions} LIKE '%y_trade_in_offer_definition%'")
).result
out.totalRules = rules.size()

def published = rules.findAll { it.status?.code == 'PUBLISHED' }
out.publishedCount = published.size()

// Rules referencing each sku
['SM-A576BZVIATS','SM-A576BZVOATS','SM-R420NZKAASA','SM-S948BZKAATS'].each { sku ->
  out[sku] = published.findAll { ((it.conditions ?: '') as String).contains(sku) }.collect { r ->
    [code: r.code?.toString(), version: r.version, start: r.startDate?.toString(), end: r.endDate?.toString()]
  }
}

// Sample of published rules and how many SKUs they contain
out.sample = published.take(5).collect { r ->
  def cond = (r.conditions ?: '') as String
  [code: r.code?.toString(), skuCount: (cond =~ /SM-[A-Z0-9]+/).count, hasA576: cond.contains('A576'), firstSku: (cond =~ /SM-[A-Z0-9]+/).find { true }]
}

JsonOutput.toJson(out)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 20).join('\n'));
  console.log(JSON.stringify(JSON.parse(data.executionResult || '{}'), null, 2));
})().catch((e) => { console.error(e); process.exit(1); });

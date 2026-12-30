const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKUS = ['SM-A576BZVOATS', 'SM-S948BZKAATS'];
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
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
  await ctx.get(COOKIE, { failOnStatusCode: false });

  for (const sku of SKUS) {
    const r = await ctx.get(`${OCC}/products/${sku}?fields=FULL`, { failOnStatusCode: false });
    const j = await r.json();
    const trade = (j.availableServices || []).find((s) =>
      (s.serviceCategory?.code || '').toLowerCase().includes('trade')
    );
    const entries = trade?.addedServiceConfig?.configParameters?.entry || [];
    console.log(
      '\n===',
      sku,
      'addedServices=',
      j.addedServices,
      'tradeCat=',
      trade?.serviceCategory?.code
    );
    console.log(
      'tradeParams',
      JSON.stringify(
        entries.map((e) => [e.key, e.value]),
        null,
        2
      )
    );
  }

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
def q = new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {actions} LIKE '%y_trade_in_offer_definition%'")
def rules = flexibleSearchService.search(q).result
out.total = rules.size()
out.byStatus = rules.groupBy { it.status?.code?.toString() }.collectEntries { k,v -> [k, v.size()] }

def published = rules.findAll { it.status?.code == 'PUBLISHED' }
def check = { String sku ->
  published.findAll { ((it.conditions ?: '').toString().contains(sku)) }.collect { r ->
    [code: r.code?.toString(), version: r.version, start: r.startDate?.toString(), end: r.endDate?.toString()]
  }
}
out.publishedForA57 = check('SM-A576BZVOATS')
out.publishedForS948 = check('SM-S948BZKAATS')
out.publishedForA57AnyStatus = rules.findAll { ((it.conditions ?: '').toString().contains('SM-A576BZVOATS')) }.collect { r ->
  [code: r.code?.toString(), version: r.version, status: r.status?.code?.toString()]
}.take(20)

// category-level / wildcard rules without specific sku?
out.publishedGenericSample = published.findAll { r ->
  def c = (r.conditions ?: '').toString()
  !c.contains('SM-') && c.toLowerCase().contains('product')
}.take(5).collect { r -> [code: r.code?.toString(), cond: (r.conditions ?: '').toString().take(200)] }

out.publishedRecent = published.take(10).collect { r ->
  [
    code: r.code?.toString(),
    version: r.version,
    hasA57: (r.conditions ?: '').toString().contains('SM-A576BZVOATS'),
    hasS948: (r.conditions ?: '').toString().contains('SM-S948BZKAATS'),
    condSkuCount: ((r.conditions ?: '').toString() =~ /SM-[A-Z0-9]+/).count
  ]
}

JsonOutput.toJson(out)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 25).join('\n'));
  console.log('\nHAC', data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

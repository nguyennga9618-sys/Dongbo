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
      commit: 'true',
      scriptType: 'groovy',
      script: `
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def trade = enumerationService.getEnumerationValue('ExternalServiceType', 'TRADE_IN')
if (!trade) throw new IllegalStateException('ExternalServiceType TRADE_IN not found')
def out = [tradeCode: 'TRADE_IN', updated: [], errors: []]
def skus = ['SM-A576BZVIATS','SM-A576BZVOATS']
skus.each { sku ->
  def q = new FlexibleSearchQuery("SELECT {p.pk} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}} WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'")
  q.addQueryParameter('c', sku)
  def p = flexibleSearchService.search(q).result[0]
  if (!p) { out.errors << [sku: sku, msg: 'not found']; return }
  def before = (p.externalServiceTypes ?: []).collect { it.code?.toString() }
  def types = new ArrayList(p.externalServiceTypes ?: [])
  if (!types.any { it.code == 'TRADE_IN' }) {
    types.add(trade)
    p.externalServiceTypes = types
    modelService.save(p)
    modelService.refresh(p)
  }
  def after = (p.externalServiceTypes ?: []).collect { it.code?.toString() }
  out.updated << [sku: sku, before: before, after: after, addedTradeIn: !before.contains('TRADE_IN') && after.contains('TRADE_IN')]
}
JsonOutput.toJson(out)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error('GROOVY ERROR:', data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  } else {
    console.log('RESULT:', JSON.stringify(JSON.parse(data.executionResult || '{}'), null, 2));
  }
})().catch((e) => { console.error(e); process.exit(1); });

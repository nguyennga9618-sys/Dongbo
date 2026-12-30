const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'SM-A576BZVOATS';

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  const login = await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  if (login.status() !== 302 || (login.headers().location || '').includes('login_error')) {
    throw new Error('login fail ' + login.status());
  }
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  async function run(script, commit) {
    const res = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: String(!!commit) },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  const probe = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import com.samsung.toko.core.enums.ExternalServiceType

def out = [:]
out.javaEnum = ExternalServiceType.values().collect { it.name() }

def candidates = out.javaEnum + ['TRADE_IN','TRADEIN','TradeIn']
out.lookups = [:]
candidates.unique().each { c ->
  try {
    def v = enumerationService.getEnumerationValue('ExternalServiceType', c)
    out.lookups[c] = v ? v.code?.toString() : null
  } catch (Exception e) {
    out.lookups[c] = 'ERR:' + (e.message ?: e.class.simpleName).toString().take(100)
  }
}

def sampleSkus = ['SM-S948BZKAATS','SM-F741BLBAATS','SM-S942BLBEATS','${SKU}']
out.samples = [:]
sampleSkus.each { sku ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}=?c")
  q.addQueryParameter('c', sku)
  q.setResultClassList([PK.class])
  out.samples[sku] = []
  flexibleSearchService.search(q).result.each { pk ->
    def p = modelService.get(pk)
    if (p.catalogVersion?.catalog?.id != 'auProductCatalog') return
    if (p.catalogVersion?.version != 'Online') return
    out.samples[sku] << [
      pk: pk.toString(),
      types: (p.externalServiceTypes ?: []).collect { it.code?.toString() }
    ]
  }
}
JsonOutput.toJson(out)
  `, false);
  console.log('PROBE', probe);

  const parsed = JSON.parse(probe);
  console.log('javaEnum', parsed.javaEnum);
  console.log('lookups', parsed.lookups);
  console.log('samples', JSON.stringify(parsed.samples, null, 2));

  const tradeCode =
    (parsed.javaEnum || []).find((c) => /trade.?in/i.test(c)) ||
    ['TRADE_IN', 'TRADEIN', 'TradeIn'].find((c) => parsed.lookups[c] && !String(parsed.lookups[c]).startsWith('ERR'));
  if (!tradeCode) throw new Error('No TRADE_IN in ExternalServiceType: ' + JSON.stringify(parsed.javaEnum));
  console.log('SET tradeCode=', tradeCode);

  const result = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def tradeCode = '${tradeCode}'
def trade = enumerationService.getEnumerationValue('ExternalServiceType', tradeCode)
def out = [sku: '${SKU}', tradeCode: tradeCode, updated: []]
def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code} = '${SKU}'")
q.setResultClassList([PK.class])
flexibleSearchService.search(q).result.each { pk ->
  def p = modelService.get(pk)
  def cat = p.catalogVersion?.catalog?.id?.toString()
  def ver = p.catalogVersion?.version?.toString()
  if (cat != 'auProductCatalog') return
  def types = new ArrayList(p.externalServiceTypes ?: [])
  def before = types.collect { it.code?.toString() }
  if (!types.any { it.code == tradeCode }) types.add(trade)
  p.externalServiceTypes = types
  modelService.save(p)
  modelService.refresh(p)
  out.updated << [
    pk: pk.toString(),
    catalog: cat,
    version: ver,
    before: before,
    after: (p.externalServiceTypes ?: []).collect { it.code?.toString() }
  ]
}
JsonOutput.toJson(out)
  `, true);

  console.log('RESULT', result);
  const done = JSON.parse(result);
  if (!done.updated?.length) throw new Error('No auProductCatalog rows updated');
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

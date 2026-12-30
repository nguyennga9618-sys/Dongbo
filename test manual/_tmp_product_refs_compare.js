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

def find = { String sku ->
  def q = new FlexibleSearchQuery("""
    SELECT {p.pk} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
  """)
  q.addQueryParameter('c', sku)
  flexibleSearchService.search(q).result[0]
}

def dump = { String sku ->
  def p = find(sku)
  if (!p) return [sku: sku, missing: true]
  def row = [sku: sku, pk: p.pk.toString(), type: p.itemtype?.code?.toString(), approval: p.approvalStatus?.code?.toString()]
  // all refs
  def rq = new FlexibleSearchQuery("""
    SELECT {t.code}, {tp.code}
    FROM {Product AS p JOIN ProductReference AS r ON {r.source}={p.pk} JOIN ProductReferenceTypeEnum AS t ON {r.referenceType}={t.pk} JOIN Product AS tp ON {r.target}={tp.pk}}
    WHERE {p.pk}=?pk
  """)
  rq.addQueryParameter('pk', p.pk)
  rq.setResultClassList([String.class, String.class])
  row.refs = flexibleSearchService.search(rq).result.collect { [t: it[0]?.toString(), target: it[1]?.toString()?.take(60)] }.take(40)
  // key attributes that may relate to trade-in device filter
  def attrs = ['tradeInDeviceTypes','deviceTypes','tradeInTypes','tradeInFilter','tradeInEligibleDeviceTypes','tradeInConfig','categoryCode','productCategory','series','productType','subtype','deviceCategory','category']
  row.attrs = [:]
  attrs.each { a ->
    try {
      def v = modelService.getAttributeValue(p, a)
      if (v != null) row.attrs[a] = v?.toString()?.take(80)
    } catch (Exception e) { }
  }
  // dump ALL non-null attributes containing 'trade' or 'device' or 'type'
  row.tradeLikeAttrs = [:]
  try {
    def descs = flexibleSearchService.search(new FlexibleSearchQuery("SELECT {pk} FROM {AttributeDescriptor}")).result.findAll { d -> (d.qualifier ?: '').toLowerCase() =~ /trade|device|filter|eligib/ }
  } catch (Exception ignore) {}
  return row
}

JsonOutput.toJson([
  a57: dump('SM-A576BZVIATS'),
  buds: dump('SM-R420NZKAASA'),
  s26: dump('SM-S948BZKAATS')
])
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  console.log(JSON.stringify(JSON.parse(data.executionResult || '{}'), null, 2));
})().catch((e) => { console.error(e); process.exit(1); });

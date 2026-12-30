const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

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
    timeout: 180000,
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
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]
def codes = [
  'SMC-AU-MOB-CATB','SMC-AU-MOB-CATC','SMC-AU-MOB-WATCH-CAT-A','SMC-AU-WATCH-2YR',
  'SMC-AU-MONTHLY-WAT-CAT-A','SMC-AU-MONTHLY-WAT-CAT-A-3MF','SMC-AU-MOB-12-A',
  'SMC-AU-MOB-A-1YR','SMC-AU-MOB-A-2YR','SMC-AU-MOB-CATB-FOC'
]

def dumpParams = { p ->
  def raw = p.paymentProviderParameters
  def mapped = null
  try {
    if (raw instanceof Map) mapped = raw.collectEntries { k,v -> [(k?.toString()): v?.toString()] }
    else if (raw != null) mapped = [toString: raw.toString().take(300), class: raw.getClass().name]
  } catch (Exception e) { mapped = [err: e.message?.take(100)] }
  mapped
}

out.products = [:]
codes.each { code ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  out.products[code] = []
  flexibleSearchService.search(q).result.each { pk ->
    def p = modelService.get(pk)
    if (p.catalogVersion?.catalog?.id != 'auProductCatalog') return
    out.products[code] << [
      ver: p.catalogVersion?.version?.toString(),
      pk: pk.toString(),
      name: p.name?.toString()?.take(80),
      params: dumpParams(p),
      ext: (p.externalServiceTypes ?: []).collect{it.code?.toString()},
      getters: p.metaClass.methods.findAll{it.name.startsWith('get') && it.parameterTypes.length==0 && it.name.toLowerCase().contains('payment')}.collect{it.name}
    ]
  }
}

// Find any product with perks in paymentProviderParameters
def fq = new FlexibleSearchQuery("""
SELECT {p.code},{cv.version}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {c.id}='auProductCatalog' AND {p.code} LIKE 'SMC-AU%'
""")
fq.resultClassList = [String.class, String.class]
fq.count = 200
def withPerks = []
flexibleSearchService.search(fq).result.each { row ->
  def code = row[0]
  def ver = row[1]
  try {
    def cv = catalogVersionService.getCatalogVersion('auProductCatalog', ver)
    def p = productService.getProductForCode(cv, code)
    def params = p.paymentProviderParameters
    if (params instanceof Map) {
      def s = params.toString()
      if (s.toLowerCase().contains('perk') || s.contains('ADH') || s.contains('TFT')) {
        withPerks << [code: code, ver: ver, params: params.collectEntries{k,v->[(k?.toString()):v?.toString()]}]
      }
    }
  } catch (Exception ignore) {}
}
out.withPerks = withPerks.take(30)

// Attribute type of paymentProviderParameters on Product
try {
  def ad = typeService.getAttributeDescriptor('Product', 'paymentProviderParameters')
  out.attrType = [
    qualifier: ad.qualifier,
    type: ad.attributeType?.code,
    localized: ad.localized,
    persistence: ad.attributeHandler ?: ad.persistenceClass?.name
  ]
} catch (Exception e) { out.attrTypeErr = e.message?.take(150) }

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

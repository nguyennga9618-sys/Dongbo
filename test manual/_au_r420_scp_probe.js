const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'SM-R420NZKAASA';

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

// current R420 refs + ext
def dumpSku = { code ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  def rows = []
  flexibleSearchService.search(q).result.each { pk ->
    def p = modelService.get(pk)
    if (p.catalogVersion?.catalog?.id != 'auProductCatalog') return
    if (p.catalogVersion?.version != 'Online') return
    rows << [
      pk: pk.toString(),
      ext: (p.externalServiceTypes ?: []).collect { it.code?.toString() },
      scpRefs: (p.productReferences ?: []).findAll {
        it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' && (it.target?.code ?: '').toString().toUpperCase().contains('SMC')
      }.collect { [target: it.target?.code?.toString(), active: it.active, preselected: it.preselected, pk: it.pk?.toString()] },
      allAvail: (p.productReferences ?: []).findAll { it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' }.collect { it.target?.code?.toString() }
    ]
  }
  rows
}
out.r420 = dumpSku('${SKU}')

// sample phone with multiple SMC
out.a57 = dumpSku('SM-A576BZVOATS')
out.s936 = dumpSku('SM-S936BZKAATS')

// list SMC-AU products Online
def sq = new FlexibleSearchQuery("""
SELECT {p.code},{p.name[en]}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {c.id}='auProductCatalog' AND {cv.version}='Online'
  AND {p.code} LIKE 'SMC-AU%'
ORDER BY {p.code}
""")
sq.resultClassList = [String.class, String.class]
sq.count = 80
out.smcProducts = flexibleSearchService.search(sq).result.collect { [code: it[0], name: it[1]?.toString()?.take(100)] }

// Find types/attrs related to payment provider / perks
def attrQ = new FlexibleSearchQuery("""
SELECT {a.qualifier},{t.code}
FROM {AttributeDescriptor AS a JOIN ComposedType AS t ON {a.enclosingType}={t.pk}}
WHERE LOWER({a.qualifier}) LIKE '%perk%' OR LOWER({a.qualifier}) LIKE '%paymentprovider%'
   OR LOWER({a.qualifier}) LIKE '%providerparam%' OR LOWER({a.qualifier}) LIKE '%providerparameter%'
""")
attrQ.resultClassList = [String.class, String.class]
attrQ.count = 80
out.attrs = flexibleSearchService.search(attrQ).result.collect { [q: it[0], type: it[1]] }

// Types containing PaymentProvider
out.types = []
['PaymentProviderParameter','PaymentProviderParameters','TokoPaymentProviderParameter','ProviderParameter','ExternalServicePaymentProvider'].each { tc ->
  try {
    def t = typeService.getComposedTypeForCode(tc)
    out.types << [code: tc, exists: true, attrs: t.declaredattributedescriptors.collect{it.qualifier}.sort()]
  } catch (Exception e) {
    out.types << [code: tc, exists: false]
  }
}

// Search items with perk ADH/TFT in config properties or media
def cq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%perk%' OR LOWER({value}) LIKE '%"ADH"%' OR LOWER({value}) LIKE '%"TFT"%' OR LOWER({key}) LIKE '%payment.provider%'
""")
cq.resultClassList = [String.class, String.class]
cq.count = 40
out.cfg = flexibleSearchService.search(cq).result.collect { [it[0], it[1]?.toString()?.take(120)] }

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

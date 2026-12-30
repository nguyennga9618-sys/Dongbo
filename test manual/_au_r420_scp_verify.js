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
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]
def sq = new FlexibleSearchQuery("""
SELECT {p.code},{p.name[en]}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {c.id}='auProductCatalog' AND {cv.version}='Online'
  AND ({p.code} LIKE '%BUD%' OR LOWER({p.name[en]}) LIKE '%bud%' OR LOWER({p.name[en]}) LIKE '%earbud%' OR {p.code} LIKE 'SMC-AU%AUDIO%' OR {p.code} LIKE 'SMC-AU%WEAR%')
  AND {p.code} LIKE 'SMC%'
""")
sq.resultClassList = [String.class, String.class]
sq.count = 40
out.budsSmc = flexibleSearchService.search(sq).result.collect { [code: it[0], name: it[1]?.toString()?.take(100)] }

def dump = { code ->
  def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
  def p = productService.getProductForCode(cv, code)
  def refs = (p.productReferences ?: []).findAll {
    it.referenceType?.code == 'AVAILABLE_SERVICE' && (it.target?.code ?: '').contains('SMC')
  }
  [
    ext: (p.externalServiceTypes ?: []).collect { it.code?.toString() },
    scp: refs.collect { r ->
      def t = r.target
      def params = t.paymentProviderParameters
      [
        target: t.code,
        active: r.active,
        name: t.name?.toString()?.take(60),
        params: (params instanceof Map ? params.collectEntries { k,v -> [(k.toString()): v.toString()] } : null)
      ]
    }
  ]
}
out.a57 = dump('SM-A576BZVOATS')
out.r420 = dump('SM-R420NZKAASA')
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
    process.exit(1);
  }
  console.log('HAC', data.executionResult);

  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  for (const url of [
    `${OCC}/products/SM-R420NZKAASA/references?referenceType=AVAILABLE_SERVICE&fields=FULL`,
    `${OCC}/products/SM-A576BZVOATS/references?referenceType=AVAILABLE_SERVICE&fields=FULL`,
    `${OCC}/servicesv2/externalService/SM-R420NZKAASA?categoryCode=insurance`,
  ]) {
    const r = await ctx.get(url, { headers: { Accept: 'application/json' } });
    const t = await r.text();
    console.log('\n', url.replace(OCC, ''), r.status(), t.slice(0, 1200));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

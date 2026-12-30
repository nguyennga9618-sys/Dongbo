const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = process.env.SKU || 'SM-L705FZB1XSA';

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

def out = [sku: '${SKU}']

// TokoConfig keys about perks / ADH / TFT / tab / care+ insurance UI
def cq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%perk%'
   OR LOWER({key}) LIKE '%adh%'
   OR LOWER({key}) LIKE '%tft%'
   OR LOWER({key}) LIKE '%theft%'
   OR LOWER({key}) LIKE '%accidental%'
   OR LOWER({key}) LIKE '%addedservice%au%insurance%'
   OR LOWER({key}) LIKE '%care%plus%tab%'
   OR LOWER({key}) LIKE '%smc%perk%'
   OR LOWER({value}) LIKE '%"ADH"%'
   OR LOWER({value}) LIKE '%"TFT"%'
""")
cq.resultClassList = [String.class, String.class]
cq.count = 100
out.cfg = flexibleSearchService.search(cq).result.collect {
  [key: it[0], value: it[1]?.toString()?.take(200)]
}

// AddedServiceConfig for AU INSURANCE
def aq = new FlexibleSearchQuery("""
SELECT {pk},{code},{uid} FROM {AddedServiceConfig}
WHERE LOWER({code}) LIKE '%insur%' OR LOWER({uid}) LIKE '%insur%' OR LOWER({code}) LIKE '%smc%' OR LOWER({uid}) LIKE '%au%'
""")
aq.resultClassList = [String.class, String.class, String.class]
aq.count = 40
out.addedSvcCfg = []
try {
  flexibleSearchService.search(aq).result.each { row ->
    out.addedSvcCfg << [pk: row[0]?.toString(), code: row[1]?.toString(), uid: row[2]?.toString()]
  }
} catch (Exception e) {
  out.addedSvcCfgErr = e.message?.take(150)
}

// Dump L705 SMC refs with full paymentProviderParameters + prices
def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
def p = productService.getProductForCode(cv, '${SKU}')
out.product = [
  name: p.name?.toString(),
  ext: (p.externalServiceTypes ?: []).collect { it.code?.toString() },
  scp: (p.productReferences ?: []).findAll {
    it.referenceType?.code == 'AVAILABLE_SERVICE' && (it.target?.code ?: '').contains('SMC')
  }.collect { r ->
    def t = r.target
    def params = t.paymentProviderParameters
    def price = null
    try {
      def pr = t.europe1Prices ?: t.getEurope1Prices()
      // skip complex
    } catch (Exception ignore) {}
    [
      target: t.code,
      active: r.active,
      name: t.name?.toString()?.take(80),
      params: (params instanceof Map ? params.collectEntries { k,v -> [(k.toString()): v.toString()] } : [raw: params?.toString()?.take(100)]),
      approval: t.approvalStatus?.code?.toString()
    ]
  }
]

// Watch-specific SMC for Watch Ultra
def sq = new FlexibleSearchQuery("""
SELECT {p.code},{p.name[en]}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {c.id}='auProductCatalog' AND {cv.version}='Online'
  AND {p.code} LIKE 'SMC-AU%'
  AND (LOWER({p.name[en]}) LIKE '%watch%' OR {p.code} LIKE '%WATCH%' OR {p.code} LIKE '%WAT%')
ORDER BY {p.code}
""")
sq.resultClassList = [String.class, String.class]
sq.count = 30
out.watchSmc = flexibleSearchService.search(sq).result.collect { [code: it[0], name: it[1]?.toString()?.take(100)] }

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

  // OCC: cart entry services / product available services detail
  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  const urls = [
    `${OCC}/products/${SKU}?fields=FULL`,
    `${OCC}/products/${SKU}/references?referenceType=AVAILABLE_SERVICE&fields=DEFAULT,paymentProviderParameters,target(FULL)`,
  ];
  for (const url of urls) {
    const r = await ctx.get(url, { headers: { Accept: 'application/json' } });
    const j = await r.json().catch(() => null);
    if (!j) {
      console.log('\\nOCC fail', url, r.status(), (await r.text()).slice(0, 300));
      continue;
    }
    const slim = {
      status: r.status(),
      addedServices: j.addedServices,
      availCats: (j.availableServices || []).map((s) => s.serviceCategory || s.category || s),
      // try find SMC in nested
    };
    const text = JSON.stringify(j);
    const smcHits = [...text.matchAll(/SMC-AU[A-Z0-9-]*/g)].map((m) => m[0]);
    const perkHits = [...text.matchAll(/perks|ADH|TFT/g)].map((m) => m[0]);
    console.log('\\nOCC', url.replace(OCC, ''), slim, 'smc', [...new Set(smcHits)].slice(0, 20), 'perk', [...new Set(perkHits)]);
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

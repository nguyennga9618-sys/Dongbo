const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'SM-R420NZKAASA';
const REF_SKU = process.env.TRADEIN_REF || ''; // optional known good phone for cloning refs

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
      console.error(data.stacktraceText.split('\n').slice(0, 60).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  // 1) probe current SKU + clone refs from known trade-in products
  const probe = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import com.samsung.toko.core.enums.ExternalServiceType

def out = [:]
out.enums = ExternalServiceType.values().collect { it.name() }

def dumpProduct = { sku ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}=?c")
  q.addQueryParameter('c', sku)
  q.setResultClassList([PK.class])
  def rows = []
  flexibleSearchService.search(q).result.each { pk ->
    def p = modelService.get(pk)
    def cat = p.catalogVersion?.catalog?.id?.toString()
    def ver = p.catalogVersion?.version?.toString()
    if (cat != 'auProductCatalog') return
    def refs = []
    (p.productReferences ?: []).each { r ->
      refs << [
        type: r.referenceType?.code?.toString(),
        target: r.target?.code?.toString(),
        active: r.active,
        pk: r.pk?.toString()
      ]
    }
    rows << [
      pk: pk.toString(),
      ver: ver,
      ext: (p.externalServiceTypes ?: []).collect { it.code?.toString() },
      refs: refs.findAll { it.type == 'AVAILABLE_SERVICE' || (it.target ?: '').toLowerCase().contains('trade') || (it.target ?: '').toLowerCase().contains('asurion') }
      , allRefs: refs.take(30)
    ]
  }
  rows
}

out.target = dumpProduct('${SKU}')
['SM-A576BZVOATS','SM-A566BZGKATS','SM-S936BZKAATS','SM-F741BLBAATS','SM-R420NZKAASA'].unique().each { s ->
  out[s] = dumpProduct(s)
}

// list trade-related service products
def sq = new FlexibleSearchQuery("""
SELECT DISTINCT {p.code},{p.name[en]}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {c.id}='auProductCatalog' AND {cv.version}='Online'
  AND (LOWER({p.code}) LIKE '%trade%' OR LOWER({p.code}) LIKE '%asurion%' OR LOWER({p.code}) LIKE '%exchange%')
""")
sq.resultClassList = [String.class, String.class]
sq.count = 40
out.serviceProducts = flexibleSearchService.search(sq).result.collect { [code: it[0], name: it[1]?.toString()?.take(80)] }

JsonOutput.toJson(out)
  `, false);

  console.log('PROBE', probe);
  const parsed = JSON.parse(probe);

  // pick trade enum
  const tradeCode =
    (parsed.enums || []).find((c) => /trade.?in/i.test(c)) || 'TRADE_IN';

  // collect trade-related AVAILABLE_SERVICE targets from a working sample
  const refTargets = new Set();
  for (const sample of ['SM-A576BZVOATS', 'SM-A566BZGKATS', 'SM-S936BZKAATS', 'SM-F741BLBAATS']) {
    for (const row of parsed[sample] || []) {
      if (row.ver !== 'Online') continue;
      for (const r of row.allRefs || row.refs || []) {
        if (r.type !== 'AVAILABLE_SERVICE') continue;
        const t = r.target || '';
        if (
          /^T_/i.test(t) ||
          /ASURION|TRADEIN|TRADE.?IN|EXCHANGE/i.test(t)
        ) {
          refTargets.add(t);
        }
      }
    }
  }
  // ensure Asurion at least
  if (parsed.serviceProducts?.some((p) => p.code === 'T-ASURION-TRADEIN')) {
    refTargets.add('T-ASURION-TRADEIN');
  }
  if (!refTargets.size) {
    ['T-ASURION-TRADEIN', 'T_PHONE_SAMSUNG', 'T_WATCH_SAMSUNG', 'T_WATCH_APPLE'].forEach((t) =>
      refTargets.add(t)
    );
  }

  const refList = [...refTargets];
  console.log('tradeCode', tradeCode, 'refTargets', refList);

  if (!parsed.target?.length) {
    throw new Error(SKU + ' not found in auProductCatalog');
  }

  // 2) set externalServiceTypes + clone AVAILABLE_SERVICE trade refs on Online + Staged
  const result = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.catalog.model.ProductReferenceModel

def sku = '${SKU}'
def tradeCode = '${tradeCode}'
def refTargets = [${refList.map((t) => "'" + t + "'").join(',')}]
def trade = enumerationService.getEnumerationValue('ExternalServiceType', tradeCode)
def refType = enumerationService.getEnumerationValue('ProductReferenceTypeEnum', 'AVAILABLE_SERVICE')
def out = [sku: sku, tradeCode: tradeCode, refTargets: refTargets, updated: []]

def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}=?c")
q.addQueryParameter('c', sku)
q.setResultClassList([PK.class])

flexibleSearchService.search(q).result.each { pk ->
  def p = modelService.get(pk)
  def cat = p.catalogVersion?.catalog?.id?.toString()
  def ver = p.catalogVersion?.version?.toString()
  if (cat != 'auProductCatalog') return
  if (!(ver in ['Online','Staged'])) return

  def beforeExt = (p.externalServiceTypes ?: []).collect { it.code?.toString() }
  def types = new ArrayList(p.externalServiceTypes ?: [])
  if (!types.any { it.code == tradeCode }) types.add(trade)
  p.externalServiceTypes = types

  def beforeRefs = (p.productReferences ?: []).findAll { it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' }.collect { it.target?.code?.toString() }
  def created = []
  def missing = []
  refTargets.each { code ->
    def hasRef = (p.productReferences ?: []).any {
      it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' && it.target?.code?.toString() == code
    }
    if (hasRef) return
    def target = null
    try { target = productService.getProductForCode(p.catalogVersion, code) } catch (Exception ignore) {}
    if (target == null) { missing << code; return }
    def ref = modelService.create(ProductReferenceModel.class)
    ref.source = p
    ref.target = target
    ref.referenceType = refType
    ref.active = true
    ref.preselected = false
    modelService.save(ref)
    created << code
  }

  modelService.save(p)
  modelService.refresh(p)

  out.updated << [
    pk: pk.toString(),
    ver: ver,
    beforeExt: beforeExt,
    afterExt: (p.externalServiceTypes ?: []).collect { it.code?.toString() },
    beforeRefs: beforeRefs,
    afterRefs: (p.productReferences ?: []).findAll { it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' }.collect { it.target?.code?.toString() },
    createdRefs: created,
    missingTargets: missing
  ]
}

JsonOutput.toJson(out)
  `, true);

  console.log('RESULT', result);
  const done = JSON.parse(result);
  if (!done.updated?.length) throw new Error('No rows updated');

  // 3) OCC check
  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  const occProd = await ctx.get(`${OCC}/products/${SKU}?fields=code,name,externalServiceTypes,productReferences(FULL)`, {
    headers: { Accept: 'application/json' },
  });
  console.log('OCC product', occProd.status(), (await occProd.text()).slice(0, 800));
  const occSvc = await ctx.get(
    `${OCC}/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=ASURION`,
    { headers: { Accept: 'application/json' } }
  );
  console.log('OCC asurion', occSvc.status(), (await occSvc.text()).slice(0, 500));

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

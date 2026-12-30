const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'SM-A276BZKDATS';
const SAMPLE = 'SM-A576BZVOATS'; // A57 known good trade-in phone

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

  const probe = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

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
    if (!(ver in ['Online','Staged'])) return
    def refs = (p.productReferences ?: []).findAll {
      it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE'
    }.collect { r ->
      [type: r.referenceType?.code?.toString(), target: r.target?.code?.toString(), active: r.active]
    }
    rows << [
      pk: pk.toString(),
      ver: ver,
      name: p.name?.toString()?.take(80),
      ext: (p.externalServiceTypes ?: []).collect { it.code?.toString() },
      tradeRefs: refs.findAll {
        def t = (it.target ?: '')
        t ==~ /(?i)T[_-].*/ || t.toLowerCase().contains('asurion') || t.toLowerCase().contains('trade')
      },
      allAvail: refs.collect { it.target }
    ]
  }
  rows
}

def out = [:]
out.target = dumpProduct('${SKU}')
out.sample = dumpProduct('${SAMPLE}')
JsonOutput.toJson(out)
  `, false);

  console.log('PROBE', probe);
  const parsed = JSON.parse(probe);
  if (!parsed.target?.length) throw new Error(SKU + ' not found in auProductCatalog');

  // Collect trade AVAILABLE_SERVICE targets from sample Online
  const refTargets = new Set();
  for (const row of parsed.sample || []) {
    if (row.ver !== 'Online') continue;
    for (const r of row.tradeRefs || []) {
      if (r.target) refTargets.add(r.target);
    }
  }
  if (!refTargets.size) {
    [
      'T-ASURION-TRADEIN',
      'T_PHONE_SAMSUNG',
      'T_PHONE_APPLE',
      'T_PHONE_GOOGLE',
      'T_PHONE_OPPO',
      'T_PHONE_HUAWEI',
      'T_TABLET_SAMSUNG',
      'T_TABLET_APPLE',
      'T_WATCH_SAMSUNG',
      'T_WATCH_APPLE',
    ].forEach((t) => refTargets.add(t));
  }
  const refList = [...refTargets];
  console.log('refTargets', refList);

  const result = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.catalog.model.ProductReferenceModel

def sku = '${SKU}'
def tradeCode = 'TRADE_IN'
def refTargets = [${refList.map((t) => "'" + t + "'").join(',')}]
def trade = enumerationService.getEnumerationValue('ExternalServiceType', tradeCode)
def refType = enumerationService.getEnumerationValue('ProductReferenceTypeEnum', 'AVAILABLE_SERVICE')
def out = [sku: sku, refTargets: refTargets, updated: []]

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

  def beforeRefs = (p.productReferences ?: []).findAll {
    it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE'
  }.collect { it.target?.code?.toString() }

  def created = []
  def missing = []
  refTargets.each { code ->
    def hasRef = (p.productReferences ?: []).any {
      it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' && it.target?.code?.toString() == code
    }
    if (hasRef) {
      (p.productReferences ?: []).findAll {
        it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' && it.target?.code?.toString() == code
      }.each { r ->
        def dirty = false
        if (!r.active) { r.active = true; dirty = true }
        if (r.preselected == null) { r.preselected = false; dirty = true }
        if (dirty) modelService.save(r)
      }
      return
    }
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
    name: p.name?.toString()?.take(80),
    beforeExt: beforeExt,
    afterExt: (p.externalServiceTypes ?: []).collect { it.code?.toString() },
    beforeRefs: beforeRefs,
    createdRefs: created,
    missingTargets: missing,
    tradeRefs: (p.productReferences ?: []).findAll {
      it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' && it.active && (
        (it.target?.code ?: '').startsWith('T_') ||
        (it.target?.code ?: '').startsWith('T-') ||
        (it.target?.code ?: '').toLowerCase().contains('asurion')
      )
    }.collect { it.target?.code?.toString() }
  ]
}

JsonOutput.toJson(out)
  `, true);

  console.log('RESULT', result);
  const done = JSON.parse(result);
  if (!done.updated?.length) throw new Error('No rows updated');

  // OCC check
  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  const occ = await ctx.get(`${OCC}/products/${SKU}?fields=FULL`, {
    headers: { Accept: 'application/json' },
  });
  const j = await occ.json();
  const trade = (j.availableServices || []).find(
    (s) => (s.serviceCategory?.code || '').toLowerCase().includes('trade')
  );
  console.log('OCC addedServices', j.addedServices);
  console.log(
    'OCC tradein',
    trade
      ? { category: trade.serviceCategory?.code, validity: trade.validity }
      : null
  );

  const asurion = await ctx.get(
    `${OCC}/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=ASURION`,
    { headers: { Accept: 'application/json' } }
  );
  console.log('OCC asurion', asurion.status(), (await asurion.text()).slice(0, 400));

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

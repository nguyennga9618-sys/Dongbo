const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'SM-L705FZB1XSA';
// Care+ A = ADH, Care+ B = TFT — Watch Ultra specific
const SCP_A = 'SMC-AU-WATCH-Ultra-2YR';
const SCP_B = 'SMC-AU-MONTHLY-WAT-CAT-A';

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
    throw new Error('login fail');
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
      console.error(data.stacktraceText.split('\n').slice(0, 80).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  // Probe chosen SMC exist + prices / approval
  const probe = await run(`
import groovy.json.JsonOutput
def out = [:]
['${SCP_A}','${SCP_B}','SMC-AU-MONTHLY-WAT-CAT-A-3MF','SMC-AU-MOB-WATCH-CAT-A','SMC-AU-WATCH-2YR'].each { code ->
  try {
    def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
    def p = productService.getProductForCode(cv, code)
    def params = p.paymentProviderParameters
    out[code] = [
      name: p.name?.toString()?.take(80),
      approval: p.approvalStatus?.code?.toString(),
      params: (params instanceof Map ? params.collectEntries{k,v->[(k.toString()):v.toString()]} : null)
    ]
  } catch (Exception e) { out[code] = [err: e.message?.take(100)] }
}
JsonOutput.toJson(out)
  `, false);
  console.log('PROBE', probe);

  const result = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.catalog.model.ProductReferenceModel

def sku = '${SKU}'
def scpA = '${SCP_A}'
def scpB = '${SCP_B}'
def keepSmc = [scpA, scpB] as Set
def out = [sku: sku, scpA: scpA, scpB: scpB, scpUpdated: [], productUpdated: [], deactivated: []]

def dumpParams = { p ->
  def raw = p.paymentProviderParameters
  if (raw instanceof Map) return raw.collectEntries { k,v -> [(k?.toString()): v?.toString()] }
  [:]
}

def setPerks = { code, perk, extra = [:] ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  flexibleSearchService.search(q).result.each { pk ->
    def p = modelService.get(pk)
    if (p.catalogVersion?.catalog?.id != 'auProductCatalog') return
    if (!(p.catalogVersion?.version in ['Online','Staged'])) return
    def before = dumpParams(p)
    def map = new HashMap()
    // clean rebuild for perks pair
    map.put('perks', perk)
    extra.each { k,v -> map.put(k, v) }
    p.paymentProviderParameters = map
    modelService.save(p)
    modelService.refresh(p)
    out.scpUpdated << [code: code, ver: p.catalogVersion.version, before: before, after: dumpParams(p), name: p.name?.toString()?.take(60)]
  }
}

setPerks(scpA, 'ADH')
setPerks(scpB, 'TFT', [theft: 'true'])

def insurance = enumerationService.getEnumerationValue('ExternalServiceType', 'INSURANCE')
def refType = enumerationService.getEnumerationValue('ProductReferenceTypeEnum', 'AVAILABLE_SERVICE')

def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}=?c")
q.addQueryParameter('c', sku)
q.resultClassList = [PK.class]

flexibleSearchService.search(q).result.each { pk ->
  def p = modelService.get(pk)
  if (p.catalogVersion?.catalog?.id != 'auProductCatalog') return
  if (!(p.catalogVersion?.version in ['Online','Staged'])) return

  def beforeExt = (p.externalServiceTypes ?: []).collect { it.code?.toString() }
  def types = new ArrayList(p.externalServiceTypes ?: [])
  if (!types.any { it.code == 'INSURANCE' }) types.add(insurance)
  p.externalServiceTypes = types

  // deactivate other SMC AVAILABLE_SERVICE refs so UI only sees ADH + TFT pair
  (p.productReferences ?: []).each { r ->
    if (r.referenceType?.code?.toString() != 'AVAILABLE_SERVICE') return
    def tcode = r.target?.code?.toString()
    if (!(tcode ?: '').contains('SMC')) return
    if (keepSmc.contains(tcode)) {
      if (!r.active) { r.active = true; modelService.save(r) }
      return
    }
    if (r.active) {
      r.active = false
      modelService.save(r)
      out.deactivated << [ver: p.catalogVersion.version, target: tcode]
    }
  }

  def created = []
  def missing = []
  [scpA, scpB].each { code ->
    def hasRef = (p.productReferences ?: []).any {
      it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' && it.target?.code?.toString() == code
    }
    if (hasRef) {
      // ensure active
      (p.productReferences ?: []).findAll {
        it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' && it.target?.code?.toString() == code
      }.each { r ->
        if (!r.active || r.preselected == null) {
          r.active = true
          if (r.preselected == null) r.preselected = false
          modelService.save(r)
        }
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

  out.productUpdated << [
    ver: p.catalogVersion.version,
    beforeExt: beforeExt,
    afterExt: (p.externalServiceTypes ?: []).collect { it.code?.toString() },
    createdRefs: created,
    missingTargets: missing,
    activeScp: (p.productReferences ?: []).findAll {
      it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' && it.active && (it.target?.code ?: '').contains('SMC')
    }.collect {
      [target: it.target.code, perks: dumpParams(it.target)?.perks]
    }
  ]
}

JsonOutput.toJson(out)
  `, true);

  console.log('RESULT', result);

  // OCC recheck
  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  const occ = await ctx.get(`${OCC}/products/${SKU}?fields=FULL`, { headers: { Accept: 'application/json' } });
  const j = await occ.json();
  const smc = (j.availableServices || []).find((s) => s.serviceCategory?.code === 'smc');
  console.log('OCC addedServices', j.addedServices);
  console.log('OCC smc validity', smc?.validity, 'provider', smc?.addedServiceConfig?.provider);

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

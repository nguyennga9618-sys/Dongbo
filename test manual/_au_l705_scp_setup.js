const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'SM-L705FZB1XSA';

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
      console.error(data.stacktraceText.split('\n').slice(0, 80).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  // 1) probe product + sample phone SC+ pattern + laptop/tab SMC
  const probe = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]
def dump = { code ->
  try {
    def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
    def p = productService.getProductForCode(cv, code)
    def refs = (p.productReferences ?: []).findAll {
      it.referenceType?.code == 'AVAILABLE_SERVICE' && (it.target?.code ?: '').contains('SMC')
    }
    return [
      found: true,
      name: p.name?.toString()?.take(80),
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
      },
      allAvail: (p.productReferences ?: []).findAll {
        it.referenceType?.code == 'AVAILABLE_SERVICE'
      }.collect { it.target?.code?.toString() }.take(40)
    ]
  } catch (Exception e) {
    return [found: false, err: e.message?.take(120)]
  }
}
out.target = dump('${SKU}')
out.a57 = dump('SM-A576BZVOATS')

def sq = new FlexibleSearchQuery("""
SELECT {p.code},{p.name[en]}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {c.id}='auProductCatalog' AND {cv.version}='Online'
  AND {p.code} LIKE 'SMC-AU%'
  AND (
    LOWER({p.name[en]}) LIKE '%book%' OR LOWER({p.name[en]}) LIKE '%laptop%' OR LOWER({p.name[en]}) LIKE '%tab%'
    OR LOWER({p.name[en]}) LIKE '%pc%' OR LOWER({p.name[en]}) LIKE '%fold%' OR {p.code} LIKE '%CATC%' OR {p.code} LIKE '%CATB%'
    OR {p.code} LIKE '%PC%' OR {p.code} LIKE '%TAB%' OR {p.code} LIKE '%BOOK%'
  )
ORDER BY {p.code}
""")
sq.resultClassList = [String.class, String.class]
sq.count = 50
out.smcCandidates = flexibleSearchService.search(sq).result.collect { [code: it[0], name: it[1]?.toString()?.take(100)] }

JsonOutput.toJson(out)
  `, false);

  console.log('PROBE', probe);
  const parsed = JSON.parse(probe);
  if (!parsed.target?.found) throw new Error(SKU + ' not found: ' + JSON.stringify(parsed.target));

  // Prefer laptop/book SMC if present; else phone CATB/CATC like A57 (both exist with perks)
  let scpA = 'SMC-AU-MOB-CATB';
  let scpB = 'SMC-AU-MOB-CATC';
  const cands = parsed.smcCandidates || [];
  const bookish = cands.filter((c) => /book|laptop|pc|tab/i.test(c.name + ' ' + c.code));
  if (bookish.length >= 2) {
    scpA = bookish[0].code;
    scpB = bookish[1].code;
  } else if (bookish.length === 1) {
    scpA = bookish[0].code;
  }
  // If already has 2+ SMC, reuse those targets and just set perks
  if ((parsed.target.scp || []).length >= 2) {
    scpA = parsed.target.scp[0].target;
    scpB = parsed.target.scp[1].target;
  }

  console.log('chosen', scpA, scpB, 'product', parsed.target.name);

  const result = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.catalog.model.ProductReferenceModel

def sku = '${SKU}'
def scpA = '${scpA}'
def scpB = '${scpB}'
def out = [sku: sku, scpA: scpA, scpB: scpB, scpUpdated: [], productUpdated: []]

def dumpParams = { p ->
  def raw = p.paymentProviderParameters
  if (raw instanceof Map) return raw.collectEntries { k,v -> [(k?.toString()): v?.toString()] }
  if (raw == null) return [:]
  return [toString: raw.toString().take(200)]
}

def setPerks = { code, perk ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  flexibleSearchService.search(q).result.each { pk ->
    def p = modelService.get(pk)
    def cat = p.catalogVersion?.catalog?.id?.toString()
    def ver = p.catalogVersion?.version?.toString()
    if (cat != 'auProductCatalog') return
    if (!(ver in ['Online','Staged'])) return

    def before = dumpParams(p)
    def map = new HashMap()
    if (p.paymentProviderParameters instanceof Map) map.putAll(p.paymentProviderParameters)
    map.put('perks', perk)
    p.paymentProviderParameters = map
    modelService.save(p)
    modelService.refresh(p)
    out.scpUpdated << [
      code: code, ver: ver, pk: pk.toString(),
      before: before, after: dumpParams(p),
      name: p.name?.toString()?.take(80)
    ]
  }
}

setPerks(scpA, 'ADH')
setPerks(scpB, 'TFT')

def insurance = enumerationService.getEnumerationValue('ExternalServiceType', 'INSURANCE')
def refType = enumerationService.getEnumerationValue('ProductReferenceTypeEnum', 'AVAILABLE_SERVICE')
def refTargets = [scpA, scpB]

def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}=?c")
q.addQueryParameter('c', sku)
q.resultClassList = [PK.class]

flexibleSearchService.search(q).result.each { pk ->
  def p = modelService.get(pk)
  def cat = p.catalogVersion?.catalog?.id?.toString()
  def ver = p.catalogVersion?.version?.toString()
  if (cat != 'auProductCatalog') return
  if (!(ver in ['Online','Staged'])) return

  def beforeExt = (p.externalServiceTypes ?: []).collect { it.code?.toString() }
  def types = new ArrayList(p.externalServiceTypes ?: [])
  if (!types.any { it.code == 'INSURANCE' }) types.add(insurance)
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

  def scpRefs = (p.productReferences ?: []).findAll {
    it.referenceType?.code?.toString() == 'AVAILABLE_SERVICE' &&
    (it.target?.code ?: '').toString().toUpperCase().contains('SMC')
  }.collect {
    def t = it.target
    [target: t?.code?.toString(), active: it.active, perks: dumpParams(t)?.perks]
  }

  out.productUpdated << [
    pk: pk.toString(), ver: ver,
    beforeExt: beforeExt,
    afterExt: (p.externalServiceTypes ?: []).collect { it.code?.toString() },
    beforeRefs: beforeRefs,
    createdRefs: created,
    missingTargets: missing,
    scpRefs: scpRefs
  ]
}

JsonOutput.toJson(out)
  `, true);

  console.log('RESULT', result);
  const done = JSON.parse(result);
  if (!done.scpUpdated?.length) throw new Error('No SMC perks updated');
  if (!done.productUpdated?.length) throw new Error('No product updated');

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

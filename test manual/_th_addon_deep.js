const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMS_PASSWORD;
const MAIN = 'SM-S921BZVCTHL';
const ACC = 'SM-R930NZEAASA';
const BENEFIT = 'TH_ADDON_BENEFIT_93RC1_CYCLE1';
const PROMO = 'TH_BS_ADDON_BENEFIT_PROMOTION_93RC1_CYCLE1';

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
import de.hybris.platform.core.PK

def out = [:]

// where are main/acc products
def prodQ = new FlexibleSearchQuery("""
SELECT {p.code},{c.id},{cv.version},{p.pk}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code} IN (?codes)
""")
prodQ.addQueryParameter('codes', ['${MAIN}', '${ACC}'])
prodQ.resultClassList = [String.class, String.class, String.class, String.class]
out.products = flexibleSearchService.search(prodQ).result.collect {
  [code: it[0], catalog: it[1], cv: it[2], pk: it[3]]
}

// all refs from main in any catalog
def rq = new FlexibleSearchQuery("""
SELECT {pr.pk}
FROM {ProductReference AS pr JOIN Product AS sp ON {pr.source}={sp.pk}}
WHERE {sp.code}=?sku
""")
rq.addQueryParameter('sku', '${MAIN}')
rq.resultClassList = [PK.class]
out.allRefsFromMain = flexibleSearchService.search(rq).result.collect { pk ->
  def pr = modelService.get(pk)
  def map = null
  try { map = pr.cartLevelProductPromotionalPrice } catch (Exception e) {
    try { map = pr.getProperty('cartLevelProductPromotionalPrice') } catch (Exception e2) { map = null }
  }
  def mapDump = (map instanceof Map) ? map.collectEntries { k,v -> [(k?.toString()): v?.toString()] } : map?.toString()
  [
    pk: pk.toString(),
    catalog: pr.source?.catalogVersion?.catalog?.id,
    cv: pr.source?.catalogVersion?.version,
    type: pr.referenceType?.code,
    target: pr.target?.code,
    cartLevel: mapDump,
  ]
}

// refs targeting ACC from any source that looks like phone
def tq = new FlexibleSearchQuery("""
SELECT {pr.pk}
FROM {ProductReference AS pr JOIN Product AS tp ON {pr.target}={tp.pk}}
WHERE {tp.code}=?acc
""")
tq.addQueryParameter('acc', '${ACC}')
tq.resultClassList = [PK.class]
tq.setCount(50)
out.refsToAccAny = flexibleSearchService.search(tq).result.collect { pk ->
  def pr = modelService.get(pk)
  def map = null
  try { map = pr.cartLevelProductPromotionalPrice } catch (Exception e) {
    try { map = pr.getProperty('cartLevelProductPromotionalPrice') } catch (Exception e2) { map = null }
  }
  def mapDump = (map instanceof Map) ? map.collectEntries { k,v -> [(k?.toString()): v?.toString()] } : map?.toString()
  [
    source: pr.source?.code,
    catalog: pr.source?.catalogVersion?.catalog?.id,
    cv: pr.source?.catalogVersion?.version,
    type: pr.referenceType?.code,
    cartLevel: mapDump,
  ]
}.findAll { it.source == '${MAIN}' || (it.cartLevel instanceof Map && !it.cartLevel.isEmpty()) || it.type in ['ACCESSORIES','SELECTION_OF_RECOMMEND'] }

// promo details: conditions/actions as strings via rule engine helpers if available
def pq = new FlexibleSearchQuery('SELECT {pk} FROM {PromotionSourceRule} WHERE {code}=?c')
pq.addQueryParameter('c', '${PROMO}')
pq.resultClassList = [PK.class]
out.promo = flexibleSearchService.search(pq).result.collect { pk ->
  def r = modelService.get(pk)
  def conditions = []
  def actions = []
  try {
    // SourceRule has getConditions()/getActions() returning RuleConditionData? or stored as JSON string field
    def rawCond = null
    def rawAct = null
    try { rawCond = r.conditions } catch (Exception e) {}
    try { rawAct = r.actions } catch (Exception e) {}
    // sometimes it's a String field "conditions" in SourceRule
    try {
      if (rawCond == null) rawCond = r.getProperty('conditions')
    } catch (Exception e) {}
    try {
      if (rawAct == null) rawAct = r.getProperty('actions')
    } catch (Exception e) {}
    conditions = rawCond?.toString()?.take(1500)
    actions = rawAct?.toString()?.take(1500)
  } catch (Exception e) {
    conditions = e.message
  }
  [
    code: r.code,
    version: r.version?.toString(),
    status: r.status?.code,
    start: r.startDate?.toString(),
    end: r.endDate?.toString(),
    conditions: conditions,
    actions: actions,
  ]
}

// benefit dump more fields
def bq = new FlexibleSearchQuery('SELECT {pk} FROM {ProductBenefit} WHERE {code}=?c')
bq.addQueryParameter('c', '${BENEFIT}')
bq.resultClassList = [PK.class]
def b = modelService.get(flexibleSearchService.search(bq).result.find())
out.benefit = [
  code: b.code,
  type: b.getProperty('type')?.code ?: b.getProperty('type')?.toString(),
  products: b.getProperty('products')?.toString(),
  offerSkus: b.getProperty('offerSkus')?.toString(),
  promotionCode: b.getProperty('promotionCode')?.toString(),
  promotionVersion: b.getProperty('promotionVersion')?.toString(),
  showOnPDP: b.getProperty('showOnPDP')?.toString(),
  showOnPLP: b.getProperty('showOnPLP')?.toString(),
  showOnCart: b.getProperty('showOnCart')?.toString(),
  showOnEmail: b.getProperty('showOnEmail')?.toString() ?: b.getProperty('showInEmail')?.toString(),
]

// config enable.th variations
def keys = [
  'toko.cart.level.promotional.price.enable.th',
  'toko.cart.level.promotional.price.enable.TH',
  'toko.cart.level.promotional.price.enable',
  'simulated.mbo.pricing.enabled.th',
  'preview.cart.inhybris.call.disabled.th',
]
out.cfgs = [:]
keys.each { k ->
  def q = new FlexibleSearchQuery('SELECT {value} FROM {TokoConfigProperty} WHERE {key}=?k')
  q.addQueryParameter('k', k)
  q.resultClassList = [String.class]
  out.cfgs[k] = flexibleSearchService.search(q).result.find()
}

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
  const parsed = JSON.parse(data.executionResult);
  // trim huge conditions if char-split happened - already string now
  console.log(JSON.stringify(parsed, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

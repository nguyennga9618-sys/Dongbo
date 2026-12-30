const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const targets = [
  {
    name: 'TH',
    hac: 'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMS_PASSWORD,
    site: 'th',
    store: 'th',
    catalog: 'thProductCatalog',
    main: 'SM-S921BZVCTHL',
    acc: 'SM-R930NZEAASA',
    benefit: 'TH_ADDON_BENEFIT_93RC1_CYCLE1',
    promoLike: '%TH_BS_ADDON_BENEFIT_PROMOTION_93RC1_CYCLE1%',
    cronLike: 'th_Toko_UpdateProductCartLevelPromotionPrice%',
  },
  {
    name: 'AU',
    hac: 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMA_PASSWORD,
    site: 'au',
    store: 'au',
    catalog: 'auProductCatalog',
    main: 'SM-S931BZKFATS',
    acc: 'SM-R420NZAAASA',
    benefit: 'AU_Benefit_141226',
    promoLike: '%141226%',
    cronLike: 'au_Toko_UpdateProductCartLevelPromotionPrice%',
  },
];

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function scriptFor(t) {
  return `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def cfg = { String key ->
  def q = new FlexibleSearchQuery('SELECT {pk} FROM {TokoConfigProperty} WHERE {key}=?k')
  q.addQueryParameter('k', key)
  def row = flexibleSearchService.search(q).result.find()
  def live = null
  try { live = configurationService.configuration.getProperty(key)?.toString() } catch (Exception e) {}
  [db: row?.value, live: live]
}

def attr = { obj, name ->
  try {
    def v = obj.getProperty(name)
    if (v == null) return null
    if (v instanceof Map) return v.collectEntries { k, val -> [(k?.toString()): val?.toString()] }
    if (v instanceof Collection) return v.collect { it?.code?.toString() ?: it?.toString() }
    if (v instanceof Number || v instanceof Boolean || v instanceof String) return v.toString()
    return v?.code?.toString() ?: v?.toString()
  } catch (Exception e) {
    try {
      def v = modelService.getAttributeValue(obj, name)
      if (v instanceof Map) return v.collectEntries { k, val -> [(k?.toString()): val?.toString()] }
      return v?.toString()
    } catch (Exception e2) { return 'NO' }
  }
}

def out = [:]
out.configs = [
  enable: cfg('toko.cart.level.promotional.price.enable.${t.site}'),
  simulated: cfg('simulated.mbo.pricing.enabled.${t.store}'),
  preview: cfg('preview.cart.inhybris.call.disabled'),
  previewSite: cfg('preview.cart.inhybris.call.disabled.${t.site}'),
]

// cron
def cq = new FlexibleSearchQuery("SELECT {pk} FROM {CronJob} WHERE {code} LIKE ?c")
cq.addQueryParameter('c', '${t.cronLike}')
cq.resultClassList = [PK.class]
out.crons = flexibleSearchService.search(cq).result.collect { pk ->
  def j = modelService.get(pk)
  [code: j.code, result: j.result?.code, status: j.status?.code, active: j.active, end: j.endTime?.toString(), sessionUser: j.sessionUser?.uid]
}

// benefit
def bq = new FlexibleSearchQuery('SELECT {pk} FROM {ProductBenefit} WHERE {code}=?c')
bq.addQueryParameter('c', '${t.benefit}')
bq.resultClassList = [PK.class]
def bpk = flexibleSearchService.search(bq).result.find()
if (!bpk) {
  out.benefit = 'NOT_FOUND'
} else {
  def b = modelService.get(bpk)
  out.benefit = [
    code: b.code,
    type: attr(b, 'type') ?: attr(b, 'benefitType'),
    showOnPDP: attr(b, 'showOnPDP'),
    showOnPLP: attr(b, 'showOnPLP'),
    showOnCart: attr(b, 'showOnCart'),
    showOnEmail: attr(b, 'showOnEmail') ?: attr(b, 'showInEmail'),
    flag: attr(b, 'flag'),
    promotionCode: attr(b, 'promotionCode'),
    promotionVersion: attr(b, 'promotionVersion'),
    products: attr(b, 'products'),
    offerSkus: attr(b, 'offerSkus') ?: attr(b, 'offerProducts'),
  ]
  // promo rules linked
  try {
    out.benefit.promoRules = (b.promotionSourceRules ?: b.productBenefitForPromoRules ?: []).collect {
      it?.code?.toString() ?: it?.toString()
    }
  } catch (Exception e) { out.benefit.promoRulesErr = e.message?.take(100) }
}

// promotions by code like
def pq = new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {code} LIKE ?c")
pq.addQueryParameter('c', '${t.promoLike}')
pq.resultClassList = [PK.class]
out.rules = flexibleSearchService.search(pq).result.collect { pk ->
  def r = modelService.get(pk)
  [
    code: r.code,
    version: r.version?.toString(),
    status: r.status?.code,
    start: r.startDate?.toString(),
    end: r.endDate?.toString(),
  ]
}

// specifically named promo for TH
def exact = new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {code}=?c")
exact.addQueryParameter('c', 'TH_BS_ADDON_BENEFIT_PROMOTION_93RC1_CYCLE1')
exact.resultClassList = [PK.class]
out.exactPromo = flexibleSearchService.search(exact).result.collect { pk ->
  def r = modelService.get(pk)
  def cond = null
  def act = null
  try { cond = r.conditions?.collect { it?.toString()?.take(120) } } catch (Exception e) {}
  try { act = r.actions?.collect { it?.toString()?.take(120) } } catch (Exception e) {}
  [
    code: r.code,
    version: r.version?.toString(),
    status: r.status?.code,
    uuid: r.uuid,
    conditions: cond,
    actions: act,
  ]
}

// product refs ACCESSORIES + SELECTION_OF_RECOMMEND for main
def rq = new FlexibleSearchQuery("""
SELECT {pr.pk} FROM {ProductReference AS pr
  JOIN Product AS sp ON {pr.source}={sp.pk}
  JOIN CatalogVersion AS cv ON {sp.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}
  JOIN ProductReferenceTypeEnum AS t ON {pr.referenceType}={t.pk}}
WHERE {sp.code}=?sku AND {c.id}='${t.catalog}' AND {t.code} IN ('ACCESSORIES','SELECTION_OF_RECOMMEND')
""")
rq.addQueryParameter('sku', '${t.main}')
rq.resultClassList = [PK.class]
out.refs = flexibleSearchService.search(rq).result.collect { pk ->
  def pr = modelService.get(pk)
  [
    pk: pk.toString(),
    cv: pr.source?.catalogVersion?.version,
    type: pr.referenceType?.code,
    target: pr.target?.code,
    cartLevel: attr(pr, 'cartLevelProductPromotionalPrice'),
  ]
}.findAll { it.target == '${t.acc}' || true }

out.refsToAcc = out.refs.findAll { it.target == '${t.acc}' }
out.refsAccessories = out.refs.findAll { it.type == 'ACCESSORIES' }
out.refsReco = out.refs.findAll { it.type == 'SELECTION_OF_RECOMMEND' }

// externalServiceTypes on main Online
def mq = new FlexibleSearchQuery("""
SELECT {p.pk} FROM {Product AS p
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code}=?sku AND {c.id}='${t.catalog}'
""")
mq.addQueryParameter('sku', '${t.main}')
mq.resultClassList = [PK.class]
out.mainProducts = flexibleSearchService.search(mq).result.collect { pk ->
  def p = modelService.get(pk)
  [
    cv: p.catalogVersion?.version,
    approval: p.approvalStatus?.code,
    externalServiceTypes: attr(p, 'externalServiceTypes'),
  ]
}

JsonOutput.toJson(out)
`;
}

async function check(t) {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  try {
    let token = csrf(await (await ctx.get(t.hac + '/login')).text());
    const login = await ctx.post(t.hac + '/j_spring_security_check', {
      form: { j_username: 'Automation_Reg', j_password: t.pass, _csrf: token },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    const loc = login.headers()['location'] || '';
    if (login.status() !== 302 || loc.includes('login_error')) {
      return { name: t.name, error: `login fail ${login.status()} ${loc}` };
    }
    token = csrf(await (await ctx.get(t.hac + '/console/flexsearch')).text());
    const res = await ctx.post(t.hac + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script: scriptFor(t), scriptType: 'groovy', commit: 'false' },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      return { name: t.name, error: data.stacktraceText.split('\n').slice(0, 35).join('\n') };
    }
    return { name: t.name, result: JSON.parse(data.executionResult) };
  } finally {
    await ctx.dispose();
  }
}

(async () => {
  for (const t of targets) {
    console.log('\n====', t.name, '====');
    console.log(JSON.stringify(await check(t), null, 2));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const sites = [
  {
    name: 'AU',
    hac: 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMA_PASSWORD,
    site: 'au',
    store: 'au',
    catalog: 'auProductCatalog',
    mainSku: 'SM-S931BZKFATS',
    benefitCode: 'AU_Benefit_141226',
    cronLike: '%UpdateProductCartLevelPromotionPrice%',
  },
  {
    name: 'TH',
    hac: 'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMS_PASSWORD,
    site: 'th',
    store: 'th',
    catalog: 'thProductCatalog',
    mainSku: null,
    benefitCode: null,
    cronLike: '%UpdateProductCartLevelPromotionPrice%',
  },
];

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function scriptFor(s) {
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
    if (v instanceof Number || v instanceof Boolean || v instanceof String) return v.toString()
    return v?.code?.toString() ?: v?.toString()
  } catch (Exception e) {
    try {
      def v = modelService.getAttributeValue(obj, name)
      return v?.toString()
    } catch (Exception e2) { return 'NO:' + e2.message?.take(60) }
  }
}

def out = [:]
out.configs = [
  'toko.cart.level.promotional.price.enable.${s.site}': cfg('toko.cart.level.promotional.price.enable.${s.site}'),
  'simulated.mbo.pricing.enabled.${s.store}': cfg('simulated.mbo.pricing.enabled.${s.store}'),
  'preview.cart.inhybris.call.disabled': cfg('preview.cart.inhybris.call.disabled'),
]

def cq = new FlexibleSearchQuery("SELECT {pk} FROM {CronJob} WHERE {code} LIKE ?c")
cq.addQueryParameter('c', '${s.cronLike}')
cq.resultClassList = [PK.class]
out.crons = flexibleSearchService.search(cq).result.collect { pk ->
  def job = modelService.get(pk)
  [
    code: job.code,
    status: job.status?.code,
    result: job.result?.code,
    active: job.active,
    start: job.startTime?.toString(),
    end: job.endTime?.toString(),
  ]
}

def mainSku = ${s.mainSku ? `'${s.mainSku}'` : 'null'}
def benefitCode = ${s.benefitCode ? `'${s.benefitCode}'` : 'null'}

if (benefitCode) {
  def bq = new FlexibleSearchQuery('SELECT {pk} FROM {ProductBenefit} WHERE {code}=?c')
  bq.addQueryParameter('c', benefitCode)
  bq.resultClassList = [PK.class]
  def bpk = flexibleSearchService.search(bq).result.find()
  if (bpk) {
    def b = modelService.get(bpk)
    out.benefit = [
      code: b.code,
      type: attr(b, 'type') ?: attr(b, 'benefitType'),
      showOnPDP: attr(b, 'showOnPDP'),
      showOnPLP: attr(b, 'showOnPLP'),
      showOnCart: attr(b, 'showOnCart'),
      flag: attr(b, 'flag'),
    ]
    try {
      out.benefit.products = (b.products ?: []).collect { it.code }.take(10)
      if (!mainSku && out.benefit.products) mainSku = out.benefit.products[0]
    } catch (Exception e) { out.benefit.productsErr = e.message?.take(80) }
    try {
      out.benefit.offerSkus = (b.offerSkus ?: b.offerProducts ?: []).collect { it.code ?: it.toString() }.take(10)
    } catch (Exception e) { out.benefit.offerErr = e.message?.take(80) }
  } else {
    out.benefit = 'NOT_FOUND'
  }
}

out.mainSku = mainSku
if (mainSku) {
  def rq = new FlexibleSearchQuery("""
SELECT {pr.pk} FROM {ProductReference AS pr
  JOIN Product AS sp ON {pr.source}={sp.pk}
  JOIN CatalogVersion AS cv ON {sp.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}
  JOIN ProductReferenceTypeEnum AS t ON {pr.referenceType}={t.pk}}
WHERE {sp.code}=?sku AND {c.id}='${s.catalog}' AND {t.code} IN ('SELECTION_OF_RECOMMEND','ACCESSORIES')
""")
  rq.addQueryParameter('sku', mainSku)
  rq.resultClassList = [PK.class]
  out.refs = flexibleSearchService.search(rq).result.collect { pk ->
    def pr = modelService.get(pk)
    [
      pk: pk.toString(),
      cv: pr.source?.catalogVersion?.version,
      type: pr.referenceType?.code,
      target: pr.target?.code,
      cartLevelPromoPrice: attr(pr, 'cartLevelProductPromotionalPrice'),
      cartLevelPromoPriceCurrency: attr(pr, 'cartLevelProductPromotionalPriceCurrency'),
    ]
  }
}

// also dump any config keys containing cart.level.promotional or simulated.mbo
def kq = new FlexibleSearchQuery("SELECT {key},{value} FROM {TokoConfigProperty} WHERE {key} LIKE '%cart.level.promotional%' OR {key} LIKE '%simulated.mbo%' OR {key} LIKE '%preview.cart.inhybris%'")
kq.resultClassList = [String.class, String.class]
out.relatedConfigs = flexibleSearchService.search(kq).result.collect { r -> [key: r[0], value: r[1]] }

JsonOutput.toJson(out)
`;
}

async function check(s) {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  try {
    let token = csrf(await (await ctx.get(s.hac + '/login')).text());
    const login = await ctx.post(s.hac + '/j_spring_security_check', {
      form: { j_username: 'Automation_Reg', j_password: s.pass, _csrf: token },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    const loc = login.headers()['location'] || '';
    if (login.status() !== 302 || loc.includes('login_error')) {
      return { name: s.name, error: `login fail status=${login.status()} loc=${loc}` };
    }
    token = csrf(await (await ctx.get(s.hac + '/console/flexsearch')).text());
    const res = await ctx.post(s.hac + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script: scriptFor(s), scriptType: 'groovy', commit: 'false' },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      return { name: s.name, error: data.stacktraceText.split('\n').slice(0, 30).join('\n') };
    }
    return { name: s.name, result: JSON.parse(data.executionResult) };
  } finally {
    await ctx.dispose();
  }
}

(async () => {
  for (const s of sites) {
    console.log('\n====', s.name, '====');
    const r = await check(s);
    console.log(JSON.stringify(r, null, 2));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

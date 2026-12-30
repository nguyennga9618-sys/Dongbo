const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const OCC_SHOP = 'https://stg2.shop.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const MAIN = 'SM-S931BZKFATS';
const BENEFIT = 'AU_BENEFIT_171226';
const PROMO = 'AU_171226_percentage_discount_on_product';

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function pickPrices(p) {
  if (!p) return null;
  const o = { code: p.code || p.modelcode, name: p.name };
  for (const k of Object.keys(p)) {
    if (/price|promo|discount|save|was|rrp|offer|flag|benefit/i.test(k)) o[k] = p[k];
  }
  return o;
}

function findProducts(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    node.forEach((x) => findProducts(x, out));
    return out;
  }
  if (node.code || node.modelcode) out.push(pickPrices(node));
  Object.values(node).forEach((v) => {
    if (v && typeof v === 'object') findProducts(v, out);
  });
  return out;
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  // HAC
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

def attr = { obj, name ->
  try {
    def v = obj.getProperty(name)
    if (v == null) return null
    if (v instanceof Map) return v.collectEntries { k,val -> [(k?.toString()): val?.toString()] }
    if (v instanceof Collection) return v.collect { it?.code?.toString() ?: it?.toString() }
    return v?.code?.toString() ?: v?.toString()
  } catch (Exception e) {
    try { return modelService.getAttributeValue(obj, name)?.toString() } catch (Exception e2) { return 'NO' }
  }
}

def out = [:]

// benefit
def bq = new FlexibleSearchQuery('SELECT {pk} FROM {ProductBenefit} WHERE {code}=?c')
bq.addQueryParameter('c', '${BENEFIT}')
bq.resultClassList = [PK.class]
def bpk = flexibleSearchService.search(bq).result.find()
if (!bpk) out.benefit = 'NOT_FOUND'
else {
  def b = modelService.get(bpk)
  out.benefit = [
    code: b.code,
    type: attr(b, 'type') ?: attr(b, 'benefitType'),
    flag: attr(b, 'flag'),
    title: attr(b, 'title'),
    promotionCode: attr(b, 'promotionCode'),
    promotionVersion: attr(b, 'promotionVersion'),
    products: attr(b, 'products'),
    offerSkus: attr(b, 'offerSkus') ?: attr(b, 'offerProducts'),
    showOnPDP: attr(b, 'showOnPDP'),
    showOnPLP: attr(b, 'showOnPLP'),
    showOnCart: attr(b, 'showOnCart'),
  ]
}

// rules
def rq = new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {code}=?c OR {code} LIKE '%171226%'")
rq.addQueryParameter('c', '${PROMO}')
rq.resultClassList = [PK.class]
out.rules = flexibleSearchService.search(rq).result.collect { pk ->
  def r = modelService.get(pk)
  def cond = null
  def act = null
  try { cond = r.conditions?.toString()?.take(1200) } catch (Exception e) {}
  try { act = r.actions?.toString()?.take(800) } catch (Exception e) {}
  [
    code: r.code,
    version: r.version?.toString(),
    status: r.status?.code,
    start: r.startDate?.toString(),
    end: r.endDate?.toString(),
    conditions: cond,
    actions: act,
  ]
}

// ACCESSORIES refs main -> targets, cartLevel
def refq = new FlexibleSearchQuery("""
SELECT {pr.pk} FROM {ProductReference AS pr
  JOIN Product AS sp ON {pr.source}={sp.pk}
  JOIN CatalogVersion AS cv ON {sp.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}
  JOIN ProductReferenceTypeEnum AS t ON {pr.referenceType}={t.pk}}
WHERE {sp.code}=?sku AND {c.id}='auProductCatalog' AND {t.code} IN ('ACCESSORIES','SELECTION_OF_RECOMMEND')
""")
refq.addQueryParameter('sku', '${MAIN}')
refq.resultClassList = [PK.class]
out.refs = flexibleSearchService.search(refq).result.collect { pk ->
  def pr = modelService.get(pk)
  [
    cv: pr.source?.catalogVersion?.version,
    type: pr.referenceType?.code,
    target: pr.target?.code,
    cartLevel: attr(pr, 'cartLevelProductPromotionalPrice'),
  ]
}

// configs
['toko.cart.level.promotional.price.enable.au','simulated.mbo.pricing.enabled.au','preview.cart.inhybris.call.disabled','preview.cart.inhybris.call.disabled.au'].each { k ->
  def q = new FlexibleSearchQuery('SELECT {value} FROM {TokoConfigProperty} WHERE {key}=?k')
  q.addQueryParameter('k', k)
  q.resultClassList = [String.class]
  out[k] = flexibleSearchService.search(q).result.find()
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
    console.error('HAC ERR', data.stacktraceText.split('\n').slice(0, 25).join('\n'));
  } else {
    console.log('HAC', data.executionResult);
  }

  // OCC related
  const endpoints = [
    `${OCC}/products/${MAIN}/relatedCategorizedProducts?fields=SIMPLE_INFO&queryType=ACCESSORIES&categoryPrefix=AEM_`,
    `${OCC_SHOP}/products/${MAIN}/relatedCategorizedProducts?fields=SIMPLE_INFO&queryType=ACCESSORIES&categoryPrefix=AEM_`,
    `${OCC}/products/${MAIN}/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=AEM_`,
    `${OCC}/products/${MAIN}/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=`,
    `${OCC}/products/${MAIN}/offers?fields=FULL`,
    `${OCC}/products/${MAIN}/offers?getAllOffers=true&fields=FULL`,
  ];

  for (const url of endpoints) {
    const r = await ctx.get(url, { failOnStatusCode: false });
    const t = await r.text();
    console.log('\nOCC', r.status(), url.replace(/https:\/\/[^/]+/, ''));
    try {
      const j = JSON.parse(t);
      if (j.benefits || j.productBenefits) {
        console.log('benefits', JSON.stringify(j.benefits || j.productBenefits, null, 2).slice(0, 1500));
      }
      const products = findProducts(j).filter((p) => p && p.code);
      const interesting = products.filter((p) =>
        ['SM-R420NZAAASA', 'SM-R630NZWAASA', 'GP-FPS947PGAJW'].includes(p.code)
      );
      console.log('offer-ish', JSON.stringify(interesting, null, 2));
      const withPromo = products.filter((p) => p.promotionPrice || p.promotionalPrice);
      console.log(
        'any promotionPrice count',
        withPromo.length,
        JSON.stringify(withPromo.slice(0, 5), null, 2)
      );
      if (j.errors) console.log('errors', JSON.stringify(j.errors));
    } catch (e) {
      console.log(t.slice(0, 400));
    }
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

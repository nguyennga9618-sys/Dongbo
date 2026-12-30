const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const MAIN = 'SM-S931BZKFATS';
const ACC = 'SM-R420NZAAASA';

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

async function groovy(ctx, token, script, commit = true) {
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: commit ? 'true' : 'false' },
    timeout: 300000,
  });
  const data = await res.json();
  if (data.stacktraceText) throw new Error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  return data.executionResult;
}

async function hitOcc(ctx) {
  const url = `${OCC}/products/${MAIN}/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=AEM_&_=${Date.now()}`;
  const j = await (await ctx.get(url)).json();
  let found = null;
  const walk = (n) => {
    if (!n || typeof n !== 'object' || found) return;
    if (Array.isArray(n)) return n.forEach(walk);
    if ((n.code || n.modelcode) === ACC) {
      found = {
        price: n.price?.value,
        promotionPrice: n.promotionPrice?.value ?? n.promotionPrice,
        commercialFlag: n.commercialFlag,
      };
    }
    Object.values(n).forEach((v) => {
      if (v && typeof v === 'object') walk(v);
    });
  };
  walk(j);
  return found;
}

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 300000 });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  console.log('OCC before', await hitOcc(ctx));

  // 1) Force cartLevel on Staged+Online ACCESSORIES refs
  const force = await groovy(
    ctx,
    token,
    `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def rq = new FlexibleSearchQuery("""
SELECT {pr.pk} FROM {ProductReference AS pr
  JOIN Product AS sp ON {pr.source}={sp.pk}
  JOIN Product AS tp ON {pr.target}={tp.pk}
  JOIN CatalogVersion AS cv ON {sp.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}
  JOIN ProductReferenceTypeEnum AS t ON {pr.referenceType}={t.pk}}
WHERE {sp.code}='${MAIN}' AND {tp.code}='${ACC}' AND {c.id}='auProductCatalog' AND {t.code}='ACCESSORIES'
""")
rq.resultClassList = [PK.class]
def out = []
flexibleSearchService.search(rq).result.each { pk ->
  def pr = modelService.get(pk)
  def before = null
  try { before = pr.getProperty('cartLevelProductPromotionalPrice') } catch (Exception e) {}
  def map = new HashMap()
  map.put('au', 204.18d)
  try {
    pr.setProperty('cartLevelProductPromotionalPrice', map)
  } catch (Exception e) {
    try { pr.cartLevelProductPromotionalPrice = map } catch (Exception e2) {
      out << [pk: pk.toString(), err: e2.message?.take(200)]
      return
    }
  }
  modelService.save(pr)
  modelService.refresh(pr)
  def after = null
  try { after = pr.getProperty('cartLevelProductPromotionalPrice') } catch (Exception e) {}
  out << [
    pk: pk.toString(),
    cv: pr.source?.catalogVersion?.version,
    before: before?.toString(),
    after: after?.toString(),
  ]
}
JsonOutput.toJson(out)
`
  );
  console.log('force cartLevel', force);

  console.log('OCC after force', await hitOcc(ctx));

  // 2) Try run cronjob again
  const cron = await groovy(
    ctx,
    token,
    `
import groovy.json.JsonOutput
def job = cronJobService.getCronJob('au_Toko_UpdateProductCartLevelPromotionPrice')
cronJobService.performCronJob(job, true)
modelService.refresh(job)
JsonOutput.toJson([status: job.status?.code, result: job.result?.code, end: job.endTime?.toString()])
`,
    true
  );
  console.log('cron', cron);

  // dump refs after cron
  const refs = await groovy(
    ctx,
    token,
    `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
def rq = new FlexibleSearchQuery("""
SELECT {pr.pk} FROM {ProductReference AS pr
  JOIN Product AS sp ON {pr.source}={sp.pk}
  JOIN Product AS tp ON {pr.target}={tp.pk}
  JOIN CatalogVersion AS cv ON {sp.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}
  JOIN ProductReferenceTypeEnum AS t ON {pr.referenceType}={t.pk}}
WHERE {sp.code}='${MAIN}' AND {tp.code}='${ACC}' AND {c.id}='auProductCatalog' AND {t.code} IN ('ACCESSORIES','SELECTION_OF_RECOMMEND')
""")
rq.resultClassList = [PK.class]
JsonOutput.toJson(flexibleSearchService.search(rq).result.collect { pk ->
  def pr = modelService.get(pk)
  def map = null
  try { map = pr.getProperty('cartLevelProductPromotionalPrice') } catch (Exception e) {}
  [cv: pr.source?.catalogVersion?.version, type: pr.referenceType?.code, cartLevel: map?.toString()]
})
`,
    false
  );
  console.log('refs after cron', refs);
  console.log('OCC after cron', await hitOcc(ctx));

  // 3) Try invoke beans that might populate promotion price for related products
  const beans = await groovy(
    ctx,
    token,
    `
import groovy.json.JsonOutput
def names = [
  'tokoUpdateProductCartLevelPromotionPriceJob',
  'tokoCartLevelPromotionalPriceService',
  'cartLevelPromotionalPriceService',
  'tokoPromotionalPriceService',
  'tokoSimulatedMboPricingService',
  'simulatedMboPricingService',
  'tokoProductReferenceFacade',
  'tokoRelatedProductsFacade',
]
def out = [:]
names.each { n ->
  try {
    def b = spring.getBean(n)
    out[n] = b.getClass().name
  } catch (Exception e) {
    out[n] = 'MISSING'
  }
}
// also search bean names containing cartLevel / simulated / mbo
def matches = []
try {
  def ctxBean = spring.getBean('&applicationContext') // may fail
} catch (Exception e) {}
try {
  org.springframework.beans.factory.ListableBeanFactory bf = spring
  bf.getBeanDefinitionNames().each { String n ->
    def ln = n.toLowerCase()
    if (ln.contains('cartlevel') || ln.contains('simulatedmbo') || ln.contains('mbo.pricing') || ln.contains('promotionalprice') || ln.contains('relatedcategor')) {
      matches << n
    }
  }
} catch (Exception e) {
  matches << ('ERR:'+e.message?.take(120))
}
out.matches = matches.take(80)
JsonOutput.toJson(out)
`,
    false
  );
  console.log('beans', beans);

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

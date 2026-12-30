const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const TH_HAC =
  'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac';
const TH_PASS = process.env.AUTOMATION_REG_SMS_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function scriptFor(benefitCode, siteUid, catalogId) {
  return `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def out = [:]
def jobCls = Class.forName('com.samsung.toko.core.jobs.TokoUpdateProductCartLevelPromotionPriceJob')
['TOKO_CAROUSAL_PAGE_CART_PROMOTION_PRICE','PRODUCT_BENEFIT_TYPES','TOKO_CAROUSAL_PAGE_ELIGIBLE_BUNDLE_PROMOTION_TYPE','PRODUCT_CART_LEVEL_PROMOTIONAL_PRICE_LOG','PERCENTAGE'].each { name ->
  try {
    def f = jobCls.getDeclaredField(name)
    f.accessible = true
    out[name] = f.get(null)?.toString()
  } catch (Exception e) { out[name] = 'ERR:'+e.message?.take(80) }
}

def cfgSvc = spring.getBean('tokoConfigPropertyService')
out.cfgSvcMethods = cfgSvc.getClass().methods.collect{it.name}.unique().sort().take(60)
def cfgKey = out.TOKO_CAROUSAL_PAGE_CART_PROMOTION_PRICE
def tryGet = { String k ->
  def tried = [:]
  cfgSvc.getClass().methods.findAll{ it.parameterTypes.length==1 && it.parameterTypes[0]==String.class && it.name.toLowerCase().contains('get') }.each { m ->
    try { tried[m.name] = m.invoke(cfgSvc, k)?.toString() } catch (Exception e) { tried[m.name] = 'ERR' }
  }
  tried
}
out.cfgProbe = [:]
[cfgKey, 'simulated.mbo.pricing.enabled.${siteUid}', 'toko.cart.level.promotional.price.enable.${siteUid}', 'preview.cart.inhybris.call.disabled', 'preview.cart.inhybris.call.disabled.${siteUid}'].each { k ->
  if (k) out.cfgProbe[k] = tryGet(k)
}

def bq = new FlexibleSearchQuery('SELECT {pk} FROM {ProductBenefit} WHERE {code}=?c')
bq.addQueryParameter('c', '${benefitCode}')
bq.resultClassList = [PK.class]
def bpk = flexibleSearchService.search(bq).result.find()
if (!bpk) { out.benefit = 'NOT_FOUND'; return JsonOutput.toJson(out) }
def b = modelService.get(bpk)
out.benefit = [
  code: b.code,
  type: b.getProperty('type')?.code ?: b.getProperty('type')?.toString(),
  promoCode: b.getProperty('promotionCode')?.toString(),
  promoVer: b.getProperty('promotionVersion')?.toString(),
  products: b.getProperty('products')?.toString(),
  offerSkus: b.getProperty('offerSkus')?.toString(),
]

def jobBean = spring.getBean('tokoUpdateProductCartLevelPromotionPriceJob')
try {
  def m = jobBean.getClass().declaredMethods.find { it.name == 'getReferenceTypes' }
  m.accessible = true
  out.referenceTypes = m.invoke(jobBean, b)?.collect { it?.toString() }
} catch (Exception e) {
  out.referenceTypesErr = e.toString().take(500)
}

// cron attrs safe
try {
  def code = '${siteUid}_Toko_UpdateProductCartLevelPromotionPrice'
  def cj = null
  try { cj = cronJobService.getCronJob(code) } catch (Exception e) {}
  if (cj == null) {
    try { cj = cronJobService.getCronJob('${siteUid}_Toko_UpdateProductCartLevelPromotionPriceJob') } catch (Exception e) {}
  }
  if (cj != null) {
    def attrs = [:]
    typeService.getComposedTypeForClass(cj.class).with { t ->
      for (def x = t; x != null; x = x.superType) {
        x.declaredattributedescriptors.each { d ->
          def q = d.qualifier
          if (q.toLowerCase().contains('site') || q.toLowerCase().contains('catalog') || q.toLowerCase().contains('store') || q.toLowerCase().contains('currenc') || q.toLowerCase().contains('session') || q.toLowerCase().contains('node')) {
            try { attrs[q] = cj.getProperty(q)?.toString() } catch (Exception e) {}
          }
        }
      }
    }
    out.cron = [code: cj.code, attrs: attrs]
  }
} catch (Exception e) { out.cronErr = e.message?.take(200) }

// strategy
try {
  def f = jobBean.getClass().getDeclaredField('productCartLevelPromotionStrategy')
  f.accessible = true
  def strat = f.get(jobBean)
  out.strategyClass = strat?.getClass()?.name
  out.strategyMethods = strat?.getClass()?.declaredMethods?.collect { it.name }?.unique()?.sort()
} catch (Exception e) { out.strategyErr = e.message?.take(200) }

JsonOutput.toJson(out)
`;
}

async function run(name, hac, pass, benefit, site, catalog) {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
  let token = csrf(await (await ctx.get(hac + '/login')).text());
  await ctx.post(hac + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: pass, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(hac + '/console/flexsearch')).text());
  const res = await ctx.post(hac + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script: scriptFor(benefit, site, catalog), scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  console.log('\n====', name, '====');
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  else console.log(JSON.stringify(JSON.parse(data.executionResult), null, 2));
  await ctx.dispose();
}

(async () => {
  await run('AU', HAC, PASS, 'AU_BENEFIT_171226', 'au', 'auProductCatalog');
  await run('TH', TH_HAC, TH_PASS, 'TH_ADDON_BENEFIT_93RC1_CYCLE1', 'th', 'thEstoreProductCatalog');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

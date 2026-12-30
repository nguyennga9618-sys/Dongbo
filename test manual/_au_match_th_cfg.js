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
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) throw new Error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  return data.executionResult;
}

async function hit(ctx) {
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

const setAndInvalidate = (pairs) => `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def cfgSvc = spring.getBean('tokoConfigPropertyService')
def out = [:]
${pairs
    .map(
      ([k, v]) => `
{
  def q = new FlexibleSearchQuery('SELECT {pk} FROM {TokoConfigProperty} WHERE {key}=?k')
  q.addQueryParameter('k', '${k}')
  def p = flexibleSearchService.search(q).result.find()
  def prev = p?.value
  if (p == null) {
    p = modelService.create(de.hybris.platform.core.model.ItemModel) // placeholder wrong
  }
}
`
    )
    .join('\n')}
// proper loop
def changes = [:]
[
${pairs.map(([k, v]) => `['${k}','${v}']`).join(',\n')}
].each { pair ->
  def k = pair[0]; def v = pair[1]
  def q = new FlexibleSearchQuery('SELECT {pk} FROM {TokoConfigProperty} WHERE {key}=?k')
  q.addQueryParameter('k', k)
  def p = flexibleSearchService.search(q).result.find()
  def prev = p?.value
  if (p) {
    p.value = v
    modelService.save(p)
  } else if (v != null && v != '') {
    // create via ImpEx-like model if type available
    try {
      def np = modelService.create(Class.forName('com.samsung.toko.core.model.TokoConfigPropertyModel'))
      np.key = k
      np.value = v
      modelService.save(np)
      p = np
    } catch (Exception e) {
      changes[k] = [prev: prev, err: e.message?.take(120)]
      return
    }
  }
  try { configurationService.configuration.setProperty(k, v) } catch (Exception e) {}
  changes[k] = [prev: prev, now: v]
}
try { cfgSvc.invalidateCache() } catch (Exception e) { changes.invalidate = e.message?.take(100) }
// read back
def read = [:]
changes.keySet().each { k ->
  if (k == 'invalidate') return
  try { read[k] = cfgSvc.getPropertyValueFromDB(k) } catch (Exception e) { read[k] = 'ERR' }
}
JsonOutput.toJson([changes: changes, read: read])
`;

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
  await ctx.get(COOKIE, { failOnStatusCode: false });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  // snapshot originals
  const originals = await groovy(
    ctx,
    token,
    `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def keys = [
  'toko.cart.level.promotional.price.enable.au',
  'preview.cart.inhybris.call.disabled',
  'preview.cart.inhybris.call.disabled.au',
  'simulated.mbo.pricing.enabled.au',
  'toko.carousal.page.cart.promotion.price',
]
def out = [:]
keys.each { k ->
  def q = new FlexibleSearchQuery('SELECT {value} FROM {TokoConfigProperty} WHERE {key}=?k')
  q.addQueryParameter('k', k)
  q.resultClassList = [String.class]
  out[k] = flexibleSearchService.search(q).result.find()
}
JsonOutput.toJson(out)
`,
    false
  );
  console.log('ORIGINAL', originals);
  console.log('OCC before', await hit(ctx));

  // Match TH: enable empty/false, preview disabled true, simulated true, try carousal true
  console.log(
    'APPLY TH-like',
    await groovy(
      ctx,
      token,
      setAndInvalidate([
        ['toko.cart.level.promotional.price.enable.au', ''],
        ['preview.cart.inhybris.call.disabled', 'true'],
        ['preview.cart.inhybris.call.disabled.au', 'true'],
        ['simulated.mbo.pricing.enabled.au', 'true'],
        ['toko.carousal.page.cart.promotion.price', 'true'],
      ])
    )
  );

  await new Promise((r) => setTimeout(r, 5000));
  console.log('OCC after TH-like', await hit(ctx));

  // Also try enable=true + carousal=true (doc path) with preview false
  console.log(
    'APPLY doc-like',
    await groovy(
      ctx,
      token,
      setAndInvalidate([
        ['toko.cart.level.promotional.price.enable.au', 'true'],
        ['preview.cart.inhybris.call.disabled', 'false'],
        ['preview.cart.inhybris.call.disabled.au', 'false'],
        ['simulated.mbo.pricing.enabled.au', 'true'],
        ['toko.carousal.page.cart.promotion.price', 'true'],
      ])
    )
  );
  await new Promise((r) => setTimeout(r, 5000));
  console.log('OCC after doc-like + carousal true', await hit(ctx));

  // Restore originals
  const orig = JSON.parse(originals);
  const restorePairs = Object.entries(orig).map(([k, v]) => [k, v == null ? '' : String(v)]);
  // carousal may not have existed - set empty
  console.log('RESTORE', await groovy(ctx, token, setAndInvalidate(restorePairs)));
  await new Promise((r) => setTimeout(r, 2000));
  console.log('OCC after restore', await hit(ctx));

  // strategy map dump
  console.log(
    'STRATEGY',
    await groovy(
      ctx,
      token,
      `
import groovy.json.JsonOutput
def jobBean = spring.getBean('tokoUpdateProductCartLevelPromotionPriceJob')
def f = jobBean.getClass().getDeclaredField('productCartLevelPromotionStrategy')
f.accessible = true
def strat = f.get(jobBean)
def map = strat.getCartLevelPromotionStrategyMap()
def out = [:]
map?.each { k,v -> out[k?.toString()] = v?.getClass()?.name ?: v?.toString() }
JsonOutput.toJson(out)
`,
      false
    )
  );

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

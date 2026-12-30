const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const sites = [
  {
    name: 'AU',
    hac: 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMA_PASSWORD,
  },
  {
    name: 'TH',
    hac: 'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMS_PASSWORD,
  },
];

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

const script = `
import groovy.json.JsonOutput

def out = [:]

// reflect job class
try {
  def jobBean = spring.getBean('tokoUpdateProductCartLevelPromotionPriceJob')
  def cls = jobBean.getClass()
  out.jobClass = cls.name
  out.jobMethods = cls.declaredMethods.collect { m ->
    m.name + '(' + m.parameterTypes.collect { it.simpleName }.join(',') + ')'
  }.sort().take(80)
  out.jobFields = cls.declaredFields.collect { it.name }.sort()
} catch (Exception e) {
  out.jobErr = e.message?.take(200)
}

// classpath scan-ish via known class names
def candidates = [
  'com.samsung.toko.core.jobs.TokoUpdateProductCartLevelPromotionPriceJob',
  'com.samsung.toko.facades.populators.TokoProductPricePopulator',
  'com.samsung.toko.facades.populators.TokoPromotionPricePopulator',
  'com.samsung.toko.facades.populators.ProductPromotionPricePopulator',
  'com.samsung.toko.facades.populators.CartLevelPromotionalPricePopulator',
  'com.samsung.toko.facades.product.converters.populator.TokoProductPriceDataPopulator',
  'com.samsung.toko.facades.product.converters.populator.TokoProductPromotionalPricePopulator',
  'com.samsung.toko.core.services.impl.DefaultTokoCartLevelPromotionalPriceService',
  'com.samsung.toko.core.services.impl.DefaultTokoSimulatedMboPricingService',
  'com.samsung.toko.core.services.impl.DefaultSimulatedMboPricingService',
  'com.samsung.toko.facades.populators.TokoRelatedProductPopulator',
  'com.samsung.toko.facades.populators.RelatedCategorizedProductPopulator',
]
out.classes = [:]
candidates.each { name ->
  try {
    def c = Class.forName(name)
    out.classes[name] = c.declaredMethods.collect { it.name }.unique().sort().take(40)
  } catch (Exception e) {
    out.classes[name] = 'NO'
  }
}

// list beans containing price/promo/related/mbo via BeanFactory
def beanHits = []
try {
  def names = spring.getBeanDefinitionNames()
  names.each { String n ->
    def ln = n.toLowerCase()
    if (ln.contains('promotional') || ln.contains('cartlevel') || ln.contains('simulated') || (ln.contains('mbo') && ln.contains('price')) || ln.contains('relatedcategor') || ln.contains('relatedproduct')) {
      beanHits << n
    }
  }
} catch (Exception e) {
  beanHits << ('ERR:' + e.message?.take(150))
}
out.beanHits = beanHits.sort().take(100)

// config live values
def cfg = { String k ->
  try { return configurationService.configuration.getProperty(k)?.toString() } catch (Exception e) { return null }
}
out.liveCfg = [
  'simulated.mbo.pricing.enabled.au': cfg('simulated.mbo.pricing.enabled.au'),
  'simulated.mbo.pricing.enabled.th': cfg('simulated.mbo.pricing.enabled.th'),
  'toko.cart.level.promotional.price.enable.au': cfg('toko.cart.level.promotional.price.enable.au'),
  'toko.cart.level.promotional.price.enable.th': cfg('toko.cart.level.promotional.price.enable.th'),
  'preview.cart.inhybris.call.disabled': cfg('preview.cart.inhybris.call.disabled'),
  'preview.cart.inhybris.call.disabled.au': cfg('preview.cart.inhybris.call.disabled.au'),
  'preview.cart.inhybris.call.disabled.th': cfg('preview.cart.inhybris.call.disabled.th'),
  'toko.core.in-memory.preview.cart.disabled': cfg('toko.core.in-memory.preview.cart.disabled'),
]

JsonOutput.toJson(out)
`;

(async () => {
  for (const s of sites) {
    const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
    let token = csrf(await (await ctx.get(s.hac + '/login')).text());
    await ctx.post(s.hac + '/j_spring_security_check', {
      form: { j_username: 'Automation_Reg', j_password: s.pass, _csrf: token },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(s.hac + '/console/flexsearch')).text());
    const res = await ctx.post(s.hac + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: 'false' },
      timeout: 180000,
    });
    const data = await res.json();
    console.log('\n====', s.name, '====');
    if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
    else {
      const parsed = JSON.parse(data.executionResult);
      console.log(JSON.stringify(parsed, null, 2));
    }
    await ctx.dispose();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

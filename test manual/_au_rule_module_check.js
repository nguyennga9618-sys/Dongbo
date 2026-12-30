const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const sites = [
  {
    name: 'AU',
    hac: 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMA_PASSWORD,
    promo: 'AU_171226_percentage_discount_on_product',
  },
  {
    name: 'TH',
    hac: 'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMS_PASSWORD,
    promo: 'TH_BS_ADDON_BENEFIT_PROMOTION_93RC1_CYCLE1',
  },
];

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  for (const s of sites) {
    const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 120000 });
    let token = csrf(await (await ctx.get(s.hac + '/login')).text());
    await ctx.post(s.hac + '/j_spring_security_check', {
      form: { j_username: 'Automation_Reg', j_password: s.pass, _csrf: token },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(s.hac + '/console/flexsearch')).text());
    const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def q = new FlexibleSearchQuery('SELECT {pk} FROM {PromotionSourceRule} WHERE {code}=?c')
q.addQueryParameter('c', '${s.promo}')
q.resultClassList = [PK.class]
def rules = flexibleSearchService.search(q).result.collect { pk ->
  def r = modelService.get(pk)
  def mods = []
  try {
    // rule modules / deployments
    def dq = new FlexibleSearchQuery("""
SELECT {m.name},{d.version},{d.deployed} FROM {RuleEngineRule AS rer
  JOIN DroolsKIEModule AS m ON {rer.kieModule}={m.pk}
  JOIN DroolsKIEModuleVersion AS? }
""")
  } catch (Exception e) {}
  def moduleInfo = null
  try {
    def kie = r.kieModule ?: r.getProperty('kieModule')
    moduleInfo = kie?.name ?: kie?.toString()
  } catch (Exception e) { moduleInfo = 'NO:'+e.message?.take(80) }
  def groups = null
  try { groups = r.ruleGroup?.code ?: r.getProperty('ruleGroup')?.toString() } catch (Exception e) {}
  def website = null
  try { website = r.website?.uid ?: r.getProperty('website')?.toString() } catch (Exception e) {}
  def cond = r.conditions?.toString()
  // extract product list snippet
  def m = (cond =~ /"value":\\[([^\\]]+)\\]/)
  [
    code: r.code,
    version: r.version?.toString(),
    status: r.status?.code,
    module: moduleInfo,
    ruleGroup: groups?.toString(),
    website: website?.toString(),
    condProducts: m.findAll()?.collect { it[1] }?.take(3),
    actions: r.actions?.toString()?.take(300),
  ]
}

// benefit link
def bq = new FlexibleSearchQuery("SELECT {pk} FROM {ProductBenefit} WHERE {promotionCode}=?c OR {code} LIKE '%171226%' OR {code} LIKE '%93RC1_CYCLE1%'")
bq.addQueryParameter('c', '${s.promo}')
bq.resultClassList = [PK.class]
def benefits = []
try {
  benefits = flexibleSearchService.search(bq).result.collect { pk ->
    def b = modelService.get(pk)
    [
      code: b.code,
      type: b.getProperty('type')?.code ?: b.getProperty('type')?.toString(),
      promoCode: b.getProperty('promotionCode')?.toString(),
      promoVer: b.getProperty('promotionVersion')?.toString(),
      products: b.getProperty('products')?.toString(),
      offerSkus: b.getProperty('offerSkus')?.toString(),
      flag: b.getProperty('flag')?.toString(),
      cta: b.getProperty('ctaTitle')?.toString() ?: b.getProperty('title')?.toString(),
    ]
  }
} catch (Exception e) {
  benefits = [[err: e.message?.take(200)]]
}

JsonOutput.toJson([rules: rules, benefits: benefits])
`;
    const res = await ctx.post(s.hac + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: 'false' },
      timeout: 120000,
    });
    const data = await res.json();
    console.log('\n====', s.name, '====');
    if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
    else console.log(data.executionResult);
    await ctx.dispose();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

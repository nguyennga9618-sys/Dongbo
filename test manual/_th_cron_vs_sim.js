const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const TH = {
  name: 'TH',
  hac: 'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac',
  pass: process.env.AUTOMATION_REG_SMS_PASSWORD,
  site: 'th',
  main: 'SM-S921BZVCTHL',
  acc: 'SM-R930NZEAASA',
  cronLike: 'th_Toko_UpdateProductCartLevelPromotionPrice%',
};
const AU = {
  name: 'AU',
  hac: 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac',
  pass: process.env.AUTOMATION_REG_SMA_PASSWORD,
  site: 'au',
  main: 'SM-S931BZKFATS',
  acc: 'SM-R420NZAAASA',
  cronLike: 'au_Toko_UpdateProductCartLevelPromotionPrice%',
};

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

def cfg = { String k ->
  def q = new FlexibleSearchQuery('SELECT {value} FROM {TokoConfigProperty} WHERE {key}=?k')
  q.addQueryParameter('k', k)
  q.resultClassList = [String.class]
  flexibleSearchService.search(q).result.find()
}

def out = [:]
out.configs = [
  enable: cfg('toko.cart.level.promotional.price.enable.${t.site}'),
  simulated: cfg('simulated.mbo.pricing.enabled.${t.site}'),
  preview: cfg('preview.cart.inhybris.call.disabled'),
  previewSite: cfg('preview.cart.inhybris.call.disabled.${t.site}'),
]

def cq = new FlexibleSearchQuery("SELECT {pk} FROM {CronJob} WHERE {code} LIKE ?c")
cq.addQueryParameter('c', '${t.cronLike}')
cq.resultClassList = [PK.class]
out.crons = flexibleSearchService.search(cq).result.collect { pk ->
  def j = modelService.get(pk)
  [code: j.code, result: j.result?.code, end: j.endTime?.toString(), active: j.active]
}

def rq = new FlexibleSearchQuery("""
SELECT {pr.pk} FROM {ProductReference AS pr
  JOIN Product AS sp ON {pr.source}={sp.pk}
  JOIN Product AS tp ON {pr.target}={tp.pk}
  JOIN ProductReferenceTypeEnum AS t ON {pr.referenceType}={t.pk}}
WHERE {sp.code}=?main AND {tp.code}=?acc AND {t.code}='ACCESSORIES'
""")
rq.addQueryParameter('main', '${t.main}')
rq.addQueryParameter('acc', '${t.acc}')
rq.resultClassList = [PK.class]
out.refs = flexibleSearchService.search(rq).result.collect { pk ->
  def pr = modelService.get(pk)
  def map = null
  try { map = pr.getProperty('cartLevelProductPromotionalPrice') } catch (Exception e) {
    try { map = pr.cartLevelProductPromotionalPrice } catch (Exception e2) {}
  }
  [
    catalog: pr.source?.catalogVersion?.catalog?.id,
    cv: pr.source?.catalogVersion?.version,
    cartLevelEmpty: (map instanceof Map) ? map.isEmpty() : (map == null),
    cartLevel: (map instanceof Map) ? map.collectEntries { k,v -> [(k?.toString()): v?.toString()] } : map?.toString(),
  ]
}

JsonOutput.toJson(out)
`;
}

async function check(t) {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 120000 });
  try {
    let token = csrf(await (await ctx.get(t.hac + '/login')).text());
    await ctx.post(t.hac + '/j_spring_security_check', {
      form: { j_username: 'Automation_Reg', j_password: t.pass, _csrf: token },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(t.hac + '/console/flexsearch')).text());
    const res = await ctx.post(t.hac + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script: scriptFor(t), scriptType: 'groovy', commit: 'false' },
      timeout: 120000,
    });
    const data = await res.json();
    if (data.stacktraceText) return { name: t.name, error: data.stacktraceText.split('\n').slice(0, 20).join('\n') };
    return { name: t.name, ...JSON.parse(data.executionResult) };
  } finally {
    await ctx.dispose();
  }
}

(async () => {
  for (const t of [TH, AU]) {
    console.log('\n====', t.name, '====');
    console.log(JSON.stringify(await check(t), null, 2));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

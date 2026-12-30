const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const MAIN = 'SM-S931BZKFATS';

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
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  const endpoints = [
    `/products/${MAIN}/relatedCategorizedProducts?fields=FULL&queryType=SELECTION_OF_RECOMMEND`,
    `/products/${MAIN}/relatedCategorizedGroupProducts?fields=FULL&queryType=SELECTION_OF_RECOMMEND`,
    `/products/${MAIN}/references?referenceType=SELECTION_OF_RECOMMEND&fields=FULL`,
  ];
  for (const ep of endpoints) {
    const r = await ctx.get(OCC + ep, { failOnStatusCode: false });
    const t = await r.text();
    let summary;
    try {
      const j = JSON.parse(t);
      const products =
        j.products ||
        j.productReferences?.map((x) => x.target) ||
        j.productGroups?.flatMap((g) => g.products || []) ||
        [];
      summary = {
        status: r.status(),
        keys: Object.keys(j).slice(0, 30),
        count: Array.isArray(products) ? products.length : 0,
        sample: (Array.isArray(products) ? products : []).slice(0, 5).map((p) => {
          const priceKeys = {};
          for (const k of Object.keys(p || {})) {
            if (/price|promo|discount|save|was|rrp|offer/i.test(k)) priceKeys[k] = p[k];
          }
          return { code: p?.code, name: p?.name, ...priceKeys };
        }),
      };
    } catch {
      summary = { status: r.status(), body: t.slice(0, 300) };
    }
    console.log('\nOCC', ep);
    console.log(JSON.stringify(summary, null, 2));
  }

  // HAC: rule status + dump cartLevel maps more carefully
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
def rq = new FlexibleSearchQuery("SELECT {code},{status},{version} FROM {PromotionSourceRule} WHERE {code} LIKE '%141226%' OR {code} LIKE '%ADD_ON_BENEFIT%'")
rq.resultClassList = [String.class, String.class, String.class]
out.rules = flexibleSearchService.search(rq).result.collect { [code: it[0], status: it[1], version: it[2]] }

def pq = new FlexibleSearchQuery("""
SELECT {pr.pk} FROM {ProductReference AS pr
  JOIN Product AS sp ON {pr.source}={sp.pk}
  JOIN CatalogVersion AS cv ON {sp.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}
  JOIN ProductReferenceTypeEnum AS t ON {pr.referenceType}={t.pk}}
WHERE {sp.code}='SM-S931BZKFATS' AND {c.id}='auProductCatalog' AND {t.code}='SELECTION_OF_RECOMMEND' AND {cv.version}='Online'
""")
pq.resultClassList = [PK.class]
out.onlineReco = flexibleSearchService.search(pq).result.collect { pk ->
  def pr = modelService.get(pk)
  def map = null
  try { map = pr.cartLevelProductPromotionalPrice } catch (Exception e) {
    try { map = pr.getProperty('cartLevelProductPromotionalPrice') } catch (Exception e2) { map = e2.message }
  }
  def mapDump = null
  if (map instanceof Map) mapDump = map.collectEntries { k,v -> [(k?.toString()): v?.toString()] }
  else mapDump = map?.toString()
  [target: pr.target?.code, map: mapDump, mapClass: map?.getClass()?.name]
}

// cron logs last result message if any
try {
  def job = cronJobService.getCronJob('au_Toko_UpdateProductCartLevelPromotionPrice')
  out.cron = [result: job.result?.code, status: job.status?.code, end: job.endTime?.toString()]
  try {
    out.cronLogs = job.logs?.takeRight(3)?.collect { it.message?.take(300) }
  } catch (Exception e) {}
} catch (Exception e) { out.cronErr = e.message }

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 25).join('\n'));
  else console.log('\nHAC', data.executionResult);

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

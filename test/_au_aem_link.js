const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'QA85QN90DAWXXY';

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  // OCC product fields that often carry AEM/PD/BC urls
  for (const fields of ['FULL', 'DEFAULT', 'BASIC,url,name,summary,purchasable']) {
    const r = await ctx.get(`${OCC}/products/${SKU}?fields=${encodeURIComponent(fields)}`, { failOnStatusCode: false });
    const j = await r.json();
    const pick = {
      status: r.status(),
      code: j.code,
      name: j.name,
      url: j.url,
      purchasable: j.purchasable,
      pdUrl: j.pdUrl || j.productDisplayUrl || j.aemUrl,
      buyUrl: j.buyUrl || j.bcUrl,
      categoryUrl: j.categoryUrl,
      classifications: undefined,
    };
    // dump url-ish keys
    const urlKeys = {};
    const walk = (obj, prefix = '') => {
      if (!obj || typeof obj !== 'object') return;
      for (const [k, v] of Object.entries(obj)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (/url|link|path|slug|aem|buy|pd|display/i.test(k)) {
          if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') urlKeys[key] = v;
          else if (Array.isArray(v) && v.every(x => typeof x === 'string')) urlKeys[key] = v;
        }
        if (v && typeof v === 'object' && !Array.isArray(v) && prefix.split('.').length < 2) walk(v, key);
      }
    };
    walk(j);
    console.log('OCC fields=', fields);
    console.log(JSON.stringify({ pick, urlKeys }, null, 2));
  }

  // HAC: common AEM attrs on product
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

def sku = '${SKU}'
def q = new FlexibleSearchQuery("""
  SELECT {p.pk}
  FROM {Product AS p
    JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
    JOIN Catalog AS c ON {cv.catalog}={c.pk}}
  WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
""")
q.addQueryParameter('c', sku)
def p = flexibleSearchService.search(q).result[0]
def attrs = [
  'url','pdUrl','aemUrl','aemPDUrl','productDisplayUrl','pviType','pviSubtype',
  'seoUrl','friendlyURL','modelUrl','modelCode','modelName','displayName'
]
def out = [sku: sku, catalog: p.catalogVersion.catalog.id, approval: p.approvalStatus?.code?.toString()]
attrs.each { a ->
  try { out[a] = modelService.getAttributeValue(p, a)?.toString() } catch (Exception e) { out[a] = 'NOATTR' }
}
// scan all string attrs containing http or /au/
def hits = [:]
p.itemtype.allSubTypes*.attributeDescriptors.flatten().unique().each { ad ->
  try {
    def v = modelService.getAttributeValue(p, ad.qualifier)
    if (v instanceof String && (v.contains('http') || v.contains('/au/') || v.contains('samsung.com') || v.toLowerCase().contains('aem'))) {
      hits[ad.qualifier] = v.take(300)
    }
  } catch (Exception ignore) {}
}
out.stringUrlHits = hits

// categories for AEM path hints
out.categories = (p.supercategories ?: []).collect { [code: it.code, name: it.name?.toString()?.take(80)] }.take(20)

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  console.log('HAC', data.executionResult);

  // Probe common AEM hosts
  const hosts = [
    'https://p6-pre-qa2.samsung.com',
    'https://p6-pre.samsung.com',
    'https://www.samsung.com',
  ];
  const paths = [
    `/au/tvs/neo-qled-tv/qn90d-85-inch-neo-qled-4k-smart-tv-qa85qn90dawxxy/`,
    `/au/tvs/neo-qled-tv/qn90d-85-inch-neo-qled-4k-vision-ai-smart-tv-qa85qn90dawxxy/`,
    `/au/tvs/qled-tv/qn90d-85-inch-neo-qled-4k-smart-tv-qa85qn90dawxxy/`,
    `/au/lifestyle-tvs/`,
  ];
  // also try search API / solr style if shop has product url
  const shop = await ctx.get(`https://stg2.shop.samsung.com/au/search/?searchTerm=${SKU}`, { failOnStatusCode: false, maxRedirects: 0 });
  console.log('shop search', shop.status(), shop.headers()['location']);

  // OCC search
  const search = await ctx.get(`${OCC}/products/search?query=${SKU}&fields=FULL&pageSize=5`, { failOnStatusCode: false });
  const sj = await search.json();
  const products = (sj.products || []).map(p => ({
    code: p.code, name: p.name, url: p.url,
  }));
  console.log('OCC search', search.status(), JSON.stringify(products, null, 2));
})().catch(e => { console.error(e); process.exit(1); });

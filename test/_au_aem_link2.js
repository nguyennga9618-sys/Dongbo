const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'QA85QN90DAWXXY';
const skuLower = SKU.toLowerCase();

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'text/html,application/json',
    },
  });

  // HAC attrs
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

def tryGet = { String a ->
  try { return modelService.getAttributeValue(p, a)?.toString() } catch (Exception e) { return null }
}

def out = [
  code: p.code,
  name: p.name?.toString(),
  url: tryGet('url'),
  seoUrl: tryGet('seoUrl'),
  modelUrlPath: tryGet('modelUrlPath'),
  modelCode: tryGet('modelCode'),
  modelName: tryGet('modelName'),
  displayName: tryGet('displayName'),
  pviType: tryGet('pviType'),
  pviSubtype: tryGet('pviSubtype'),
  sapEAN: tryGet('ean'),
]

// known likely attrs
['aemUrl','pdUrl','productUrl','detailPageUrl','productDetailUrl','canonicalUrl','contentUrl','externalUrl','hybrisUrl'].each { a ->
  def v = tryGet(a)
  if (v) out[a] = v
}

out.categories = (p.supercategories ?: []).collect { [
  code: it.code?.toString(),
  name: it.name?.toString()?.take(100),
  url: (try { modelService.getAttributeValue(it, 'url')?.toString() } catch (Exception e) { null })
] }

// classification / feature that might store AEM path
def featureHits = []
try {
  (p.features ?: []).each { f ->
    def vals = (f.featureValues ?: []).collect { it.value?.toString() }.findAll { it }
    vals.each { v ->
      if (v.contains('samsung.com') || v.contains('/au/') || v.toLowerCase().contains('qn90')) {
        featureHits << [code: f.code?.toString(), value: v.take(250)]
      }
    }
  }
} catch (Exception e) { out.featureErr = e.message.take(120) }
out.featureHits = featureHits.take(30)

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error('STACK', data.stacktraceText.split('\n').slice(0, 25).join('\n'));
  console.log('HAC', data.executionResult);

  // Probe AEM hosts + path candidates from product name patterns used on AU
  const hosts = [
    'https://p6-pre-qa2.samsung.com',
    'https://p6-pre-qa.samsung.com',
    'https://p6-pre.samsung.com',
    'https://www.samsung.com',
  ];
  const pathCandidates = [
    `/au/tvs/neo-qled-tv/qn90d-85-inch-neo-qled-4k-smart-ai-tv-qa85qn90dawxxy/`,
    `/au/tvs/neo-qled-tv/qn90d-85-inch-neo-qled-4k-smart-tv-qa85qn90dawxxy/`,
    `/au/tvs/neo-qled-tv/qn90d-85-inch-neo-qled-4k-vision-ai-smart-tv-qa85qn90dawxxy/`,
    `/au/tvs/neo-qled-tv/qn90d-85-inch-neo-qled-4k-vision-ai-smart-tv-black-qa85qn90dawxxy/`,
    `/au/tvs/qled-tv/qn90d-85-inch-neo-qled-4k-smart-ai-tv-qa85qn90dawxxy/`,
    `/au/tvs/all-tvs/${skuLower}/`,
    `/au/smartphones/`, // sanity
  ];

  // AEM search endpoints sometimes used
  const searchUrls = [
    `https://p6-pre-qa2.samsung.com/au/search/?searchvalue=${SKU}`,
    `https://p6-pre-qa2.samsung.com/au/search/?searchTerm=${SKU}`,
    `https://p6-pre-qa2.samsung.com/content/samsung/au/search.search.json?q=${SKU}`,
    `https://p6-pre-qa2.samsung.com/au/api/v6/search?siteCode=au&searchKeyword=${SKU}`,
    `https://searchapi.samsung.com/v6/front/b2c/product/card/detail/global?siteCode=au&modelList=${SKU}&saleSkuYN=N&onlyRequestSkuYN=N`,
    `https://searchapi.samsung.com/v6/front/b2c/product/card/detail/global?siteCode=au&modelList=${SKU}`,
    `https://p6-pre-qa2.samsung.com/tokocommercewebservices/v2/au/products/${SKU}?fields=FULL`,
  ];

  for (const u of searchUrls) {
    const r = await ctx.get(u, { failOnStatusCode: false });
    const ct = r.headers()['content-type'] || '';
    let snippet = '';
    try {
      if (ct.includes('json')) {
        const j = await r.json();
        snippet = JSON.stringify(j).slice(0, 1500);
      } else {
        const t = await r.text();
        // find hrefs containing sku
        const re = new RegExp(`href=["']([^"']*${skuLower}[^"']*)["']`, 'ig');
        const hrefs = [];
        let m;
        while ((m = re.exec(t)) && hrefs.length < 10) hrefs.push(m[1]);
        const pathRe = new RegExp(`(/au/[^"'\\s]*${skuLower}[^"'\\s]*)`, 'ig');
        while ((m = pathRe.exec(t)) && hrefs.length < 20) hrefs.push(m[1]);
        snippet = hrefs.length ? JSON.stringify([...new Set(hrefs)]) : `html len=${t.length} title=${(t.match(/<title[^>]*>([^<]*)/i) || [])[1]}`;
      }
    } catch (e) {
      snippet = e.message;
    }
    console.log('PROBE', r.status(), u.slice(0, 120), snippet.slice(0, 500));
  }

  for (const host of hosts) {
    for (const p of pathCandidates.slice(0, 5)) {
      const u = host + p;
      const r = await ctx.get(u, { failOnStatusCode: false, maxRedirects: 0 });
      if (r.status() === 200 || (r.status() >= 300 && r.status() < 400)) {
        console.log('HIT', r.status(), u, r.headers()['location'] || '');
      }
    }
  }
})().catch(e => { console.error(e); process.exit(1); });

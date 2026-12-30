const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// Target: A57 256GB Awesome Lilac (user says trade-in is set but not shown on PD)
const TARGET = 'SM-A576BZVIATS';
// References: A57 128GB (previous work) and a known tradeIn:true SKU
const REFS = ['SM-A576BZVOATS', 'SM-S948BZKAATS'];
const SKUS = [TARGET, ...REFS];

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SEARCH = 'https://searchapi-preqa.samsung.com/preqa2/v6/qa/b2c/product';

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function summarizeTrade(j) {
  const trades = (j.availableServices || []).filter((s) => (s.serviceCategory?.code || '').toLowerCase().includes('trade'));
  return {
    purchasable: j.purchasable,
    stock: j.stock?.stockLevelStatus,
    addedServices: j.addedServices,
    trades: trades.map((s) => ({
      cat: s.serviceCategory?.code,
      catUnavailable: s.serviceCategory?.unavailable,
      validity: s.validity,
      unavailable: s.unavailable,
      code: s.code || s.product?.code,
      products: s.serviceProducts?.length || s.serviceProductBranchGroup?.serviceProducts?.length,
    })),
    allCats: (j.availableServices || []).map((s) => s.serviceCategory?.code),
  };
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json',
    },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  // 1) OCC product FULL - trade availableServices
  console.log('===== OCC products FULL =====');
  for (const sku of SKUS) {
    const r = await ctx.get(`${OCC}/products/${sku}?fields=FULL`, { failOnStatusCode: false });
    if (r.status() !== 200) {
      console.log(sku, 'HTTP', r.status(), (await r.text()).slice(0, 150));
      continue;
    }
    console.log(sku, JSON.stringify(summarizeTrade(await r.json())));
  }

  // 2) searchapi buyInfo / card detail (what the PD/buy SPA consumes on preqa2)
  console.log('\n===== searchapi preqa buyInfo/card =====');
  for (const sku of SKUS) {
    for (const u of [
      `${SEARCH}/buyInfo/global?siteCode=au&modelList=${sku}&saleSkuYN=N&onlyRequestSkuYN=N`,
      `${SEARCH}/card/detail/global?siteCode=au&modelList=${sku}&saleSkuYN=N&onlyRequestSkuYN=N`,
    ]) {
      const r = await ctx.get(u, { failOnStatusCode: false });
      const t = await r.text();
      const hits = [];
      const re = /trade[-_ ]?in|tradeIn/i;
      let m;
      while ((m = re.exec(t)) && hits.length < 6) {
        hits.push(t.slice(Math.max(0, m.index - 40), m.index + 90).replace(/\s+/g, ' '));
      }
      console.log(r.status(), u.split('?')[0].replace(SEARCH, ''), sku, 'hits:', hits.length);
      hits.forEach((h) => console.log('   ', h));
    }
  }

  // 3) HAC: per-SKU config + published trade-in promo rules + Asurion service refs
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: {
      commit: 'false',
      scriptType: 'groovy',
      script: `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def dump = { String sku ->
  def q = new FlexibleSearchQuery("""
    SELECT {p.pk}
    FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
  """)
  q.addQueryParameter('c', sku)
  def p = flexibleSearchService.search(q).result[0]
  if (!p) return [sku: sku, missing: true]
  def row = [
    sku: sku,
    type: p.itemtype?.code?.toString(),
    approval: p.approvalStatus?.code?.toString(),
    ext: (p.externalServiceTypes ?: []).collect { it.code?.toString() }
  ]
  // all product references
  def rq = new FlexibleSearchQuery("""
    SELECT {t.code}, {tp.code}, {tp.approvalStatus}
    FROM {
      Product AS p
      JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
      JOIN Catalog AS c ON {cv.catalog}={c.pk}
      JOIN ProductReference AS r ON {r.source}={p.pk}
      JOIN ProductReferenceTypeEnum AS t ON {r.referenceType}={t.pk}
      JOIN Product AS tp ON {r.target}={tp.pk}
    }
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
  """)
  rq.addQueryParameter('c', sku)
  rq.setResultClassList([String.class, String.class, de.hybris.platform.core.enums.ArticleApprovalStatus.class])
  row.refs = flexibleSearchService.search(rq).result.collect {
    [t: it[0]?.toString(), target: it[1]?.toString(), ap: it[2]?.code?.toString()]
  }.take(40)
  row.tradeRefs = row.refs.findAll { (it.target ?: '').toUpperCase().startsWith('T-') || (it.target ?: '').toUpperCase().contains('TRADE') }
  return row
}

// published trade-in offer rules referencing each sku
def published = flexibleSearchService.search(
  new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {actions} LIKE '%y_trade_in_offer_definition%'")
).result.findAll { it.status?.code == 'PUBLISHED' }

def rulesFor = { String sku ->
  published.findAll { ((it.conditions ?: '').toString().contains(sku)) }.collect { r ->
    [code: r.code?.toString(), v: r.version, start: r.startDate?.toString(), end: r.endDate?.toString()]
  }.take(10)
}

def out = [:]
out.skus = ['${SKUS.join("','")}'].collect { dump(it) }
out.rules = ['${SKUS.join("','")}'].collectEntries { [it, rulesFor(it)] }
out.publishedTotal = published.size()
JsonOutput.toJson(out)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  console.log('\n===== HAC =====');
  console.log(JSON.stringify(JSON.parse(data.executionResult || '{}'), null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

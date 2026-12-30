const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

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
  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  for (const u of [
    `${OCC}/catalogs/auProductCatalog/Online/categories/tradein?fields=FULL`,
    `${OCC}/products/search?query=:relevance:allCategories:tradein&pageSize=50&fields=FULL`,
    `${OCC}/products/search?query=T_PHONE&pageSize=20&fields=CODE`,
    `${OCC}/categories/tradein/products?fields=FULL&pageSize=50`,
  ]) {
    const r = await ctx.get(u, { failOnStatusCode: false });
    console.log(r.status(), u.replace(OCC, ''), (await r.text()).slice(0, 400).replace(/\s+/g, ' '));
  }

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

def out = [:]
def cq = new FlexibleSearchQuery("""
  SELECT {c.pk}
  FROM {Category AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
  WHERE {c.code}='tradein' AND {cat.id}='auProductCatalog' AND {cv.version}='Online'
""")
def cat = flexibleSearchService.search(cq).result[0]
out.tradein = [
  pk: cat?.pk?.toString(),
  code: cat?.code,
  name: cat?.name?.toString(),
  subcategories: (cat?.categories ?: []).collect { [code: it.code, name: it.name?.toString()] },
  supercategories: (cat?.supercategories ?: []).collect { it.code?.toString() },
]
try {
  out.productsInCategory = (cat?.products ?: []).collect { it.code?.toString() }.take(40)
  out.productCount = (cat?.products ?: []).size()
} catch (Exception e) {
  out.productsErr = e.message?.take(120)
}

// all categories whose code starts with T_ or trade
def aq = new FlexibleSearchQuery("""
  SELECT {c.code}, {c.name}
  FROM {Category AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
  WHERE {cat.id}='auProductCatalog' AND {cv.version}='Online'
    AND (LOWER({c.code}) LIKE '%trade%' OR LOWER({c.code}) LIKE 't\\_phone%' OR LOWER({c.code}) LIKE 't\\_tablet%' OR LOWER({c.code}) LIKE 't\\_watch%')
""")
aq.setResultClassList([String.class, String.class])
try {
  out.relatedCats = flexibleSearchService.search(aq).result.collect { [code: it[0]?.toString(), name: it[1]?.toString()?.take(60)] }
} catch (Exception e) {
  def aq2 = new FlexibleSearchQuery("""
    SELECT {c.code}, {c.name}
    FROM {Category AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
    WHERE {cat.id}='auProductCatalog' AND {cv.version}='Online' AND LOWER({c.code}) LIKE '%trade%'
  """)
  aq2.setResultClassList([String.class, String.class])
  out.relatedCats = flexibleSearchService.search(aq2).result.collect { [code: it[0]?.toString(), name: it[1]?.toString()?.take(60)] }
  out.relatedCatsErr = e.message?.take(100)
}

JsonOutput.toJson(out)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  console.log('HAC', data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

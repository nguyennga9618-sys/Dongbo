const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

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
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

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

def out = [:]

// CategoryProductRelation into tradein Online
def q = new FlexibleSearchQuery("""
  SELECT {p.code}, {p.name}, {t.code}
  FROM {
    CategoryProductRelation AS r
    JOIN Category AS c ON {r.target}={c.pk} OR {r.source}={c.pk}
    JOIN Product AS p ON {r.source}={p.pk} OR {r.target}={p.pk}
    JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
    JOIN Catalog AS cat ON {cv.catalog}={cat.pk}
    JOIN ProductReferenceTypeEnum AS t ON {r.qualifier}={t.pk}
  }
  WHERE {c.code}='tradein' AND {cat.id}='auProductCatalog' AND {cv.version}='Online'
""")
try {
  // simpler standard pattern: source=Category target=Product OR vice versa depending on type
} catch (Exception ignore) {}

def q2 = new FlexibleSearchQuery("""
  SELECT {p.code}, {p.name}
  FROM {
    Category AS c
    JOIN CategoryProductRelation AS r ON {r.target}={c.pk}
    JOIN Product AS p ON {r.source}={p.pk}
    JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
    JOIN Catalog AS cat ON {cv.catalog}={cat.pk}
  }
  WHERE {c.code}='tradein' AND {cat.id}='auProductCatalog' AND {cv.version}='Online'
""")
q2.setResultClassList([String.class, String.class])
try {
  out.productsViaTargetCat = flexibleSearchService.search(q2).result.collect {
    [code: it[0]?.toString(), name: it[1]?.toString()?.take(60)]
  }
} catch (Exception e) { out.productsViaTargetCat = (e.message?:e.toString()).take(200) }

def q3 = new FlexibleSearchQuery("""
  SELECT {p.code}, {p.name}
  FROM {
    Category AS c
    JOIN CategoryProductRelation AS r ON {r.source}={c.pk}
    JOIN Product AS p ON {r.target}={p.pk}
    JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
    JOIN Catalog AS cat ON {cv.catalog}={cat.pk}
  }
  WHERE {c.code}='tradein' AND {cat.id}='auProductCatalog' AND {cv.version}='Online'
""")
q3.setResultClassList([String.class, String.class])
try {
  out.productsViaSourceCat = flexibleSearchService.search(q3).result.collect {
    [code: it[0]?.toString(), name: it[1]?.toString()?.take(60)]
  }
} catch (Exception e) { out.productsViaSourceCat = (e.message?:e.toString()).take(200) }

// via category.products collection
def cq = new FlexibleSearchQuery("""
  SELECT {c.pk}
  FROM {Category AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
  WHERE {c.code}='tradein' AND {cat.id}='auProductCatalog' AND {cv.version}='Online'
""")
def tradein = flexibleSearchService.search(cq).result[0]
out.categoryProducts = (tradein?.products ?: []).collect { [code: it.code?.toString(), name: it.name?.toString()?.take(60), approval: it.approvalStatus?.code?.toString()] }
out.categoryProductCount = out.categoryProducts.size()

// Staged tradein for comparison
def cqS = new FlexibleSearchQuery("""
  SELECT {c.pk}
  FROM {Category AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
  WHERE {c.code}='tradein' AND {cat.id}='auProductCatalog' AND {cv.version}='Staged'
""")
def staged = flexibleSearchService.search(cqS).result[0]
out.staged = [
  pk: staged?.pk?.toString(),
  subcategories: (staged?.categories ?: []).collect { it.code?.toString() },
  productCount: (staged?.products ?: []).size(),
  productsSample: (staged?.products ?: []).take(15).collect { it.code?.toString() }
]

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  console.log(data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

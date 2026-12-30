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
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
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

def findCat = { String code ->
  def q = new FlexibleSearchQuery("""
    SELECT {c.pk}
    FROM {Category AS c
      JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
      JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
    WHERE {c.code}=?c AND {cat.id}='auProductCatalog' AND {cv.version}='Online'
  """)
  q.addQueryParameter('c', code)
  return flexibleSearchService.search(q).result[0]
}

def tradein = findCat('tradein')
out.tradein = [
  pk: tradein?.pk?.toString(),
  code: tradein?.code,
  name: tradein?.name?.toString(),
  catalog: tradein?.catalogVersion?.catalog?.id,
  version: tradein?.catalogVersion?.version,
]

// supercategories / categories (sub)
out.tradein.supercategories = (tradein?.supercategories ?: []).collect { [code: it.code, name: it.name?.toString(), pk: it.pk.toString()] }
out.tradein.categories = (tradein?.categories ?: []).collect { [code: it.code, name: it.name?.toString(), pk: it.pk.toString()] }

// CategoryCategoryRelation where source or target is tradein
def relQ = new FlexibleSearchQuery("""
  SELECT {r.pk}, {s.code}, {t.code}
  FROM {CategoryCategoryRelation AS r
    JOIN Category AS s ON {r.source}={s.pk}
    JOIN Category AS t ON {r.target}={t.pk}}
  WHERE {s.code}='tradein' OR {t.code}='tradein'
""")
relQ.setResultClassList([String.class, String.class, String.class])
try {
  out.relations = flexibleSearchService.search(relQ).result.collect {
    [pk: it[0]?.toString(), source: it[1]?.toString(), target: it[2]?.toString()]
  }
} catch (Exception e) {
  out.relationsErr = (e.message ?: e.class.simpleName).toString().take(200)
}

// candidate brand categories / products that usually sit under trade-in
def candidates = ['T_PHONE_SAMSUNG','T_PHONE_APPLE','T_PHONE_GOOGLE','T_TABLET_SAMSUNG','T_WATCH_SAMSUNG','phone','PHONE','trade-in','TRADE_IN']
out.candidates = [:]
candidates.each { code ->
  def c = findCat(code)
  if (c) {
    out.candidates[code] = [
      type: 'category',
      pk: c.pk.toString(),
      name: c.name?.toString(),
      supers: (c.supercategories ?: []).collect { it.code?.toString() },
      children: (c.categories ?: []).collect { it.code?.toString() }.take(20)
    ]
  } else {
    // maybe product not category
    def pq = new FlexibleSearchQuery("""
      SELECT {p.pk}
      FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
      WHERE {p.code}=?c AND {cat.id}='auProductCatalog' AND {cv.version}='Online'
    """)
    pq.addQueryParameter('c', code)
    def p = flexibleSearchService.search(pq).result[0]
    if (p) {
      out.candidates[code] = [
        type: 'product',
        pk: p.pk.toString(),
        name: p.name?.toString()?.take(80),
        categories: (p.supercategories ?: []).collect { it.code?.toString() }
      ]
    } else {
      out.candidates[code] = [missing: true]
    }
  }
}

// all categories with trade in code/name under auProductCatalog Online
def allQ = new FlexibleSearchQuery("""
  SELECT {c.code}, {c.name}
  FROM {Category AS c
    JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
    JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
  WHERE {cat.id}='auProductCatalog' AND {cv.version}='Online'
    AND (LOWER({c.code}) LIKE '%trade%' OR LOWER({c.name}) LIKE '%trade%')
""")
allQ.setResultClassList([String.class, String.class])
out.tradeNamedCategories = flexibleSearchService.search(allQ).result.collect {
  [code: it[0]?.toString(), name: it[1]?.toString()?.take(80)]
}

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A576BZVOATS';
const OK = 'SM-S948BZKAATS';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SHOP = 'https://stg2.shop.samsung.com';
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
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json',
    },
  });
  console.log('cookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  // Create cart + add both SKUs in separate carts, then hit selection endpoints
  async function cartWith(sku) {
    const create = await ctx.post(`${OCC}/users/anonymous/carts?fields=BASIC`, { data: {}, failOnStatusCode: false });
    const c = await create.json();
    const id = c.guid || c.code;
    await ctx.post(`${OCC}/users/anonymous/carts/${id}/entries?fields=BASIC`, {
      data: { product: { code: sku }, quantity: 1 },
      failOnStatusCode: false,
    });
    return id;
  }

  for (const sku of [SKU, OK]) {
    const cartId = await cartWith(sku);
    console.log('\n====', sku, 'cart', cartId);

    const endpoints = [
      `${OCC}/users/anonymous/carts/${cartId}/entries/0/services?fields=FULL`,
      `${OCC}/users/anonymous/carts/${cartId}/entries/0/externalservices?fields=FULL`,
      `${OCC}/products/${sku}/availableServices?fields=FULL`,
      `${OCC}/products/${sku}/services?fields=FULL`,
      `${OCC}/products/${sku}/services/tradein?fields=FULL`,
      `${OCC}/products/${sku}/services/TRADE_IN?fields=FULL`,
      `${OCC}/products/${sku}/tradein/selections?fields=FULL`,
      `${OCC}/products/${sku}/tradein/devices?fields=FULL`,
      `${OCC}/products/${sku}/exchanges/devices?fields=FULL`,
      `${OCC}/exchange/products/${sku}/devices`,
      `${OCC}/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION`,
      `${OCC}/servicesv2/externalService/${sku}?categoryCode=tradein&provider=TRADEIN`,
      `${OCC}/servicesv2/externalService/${sku}?categoryCode=tradein&provider=T-ASURION-TRADEIN`,
      `${SHOP}/tokocommercewebservices/v2/au/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION`,
      `${SHOP}/au/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION`,
      `${OCC}/products/${sku}/references?referenceType=AVAILABLE_SERVICE&fields=FULL`,
    ];

    for (const u of endpoints) {
      const r = await ctx.get(u, { failOnStatusCode: false });
      const t = await r.text();
      // skip pure 404 unknown resource noise unless interesting
      if (r.status() === 404 && t.includes('UnknownResourceError')) continue;
      console.log(r.status(), u.replace(OCC, '{OCC}').replace(SHOP, '{SHOP}'), t.slice(0, 220).replace(/\s+/g, ' '));
    }
  }

  // HAC: compare T-ASURION-TRADEIN product + children / variants / prices for both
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

def dumpSvc = { String code ->
  def q = new FlexibleSearchQuery("""
    SELECT {p.pk}
    FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
  """)
  q.addQueryParameter('c', code)
  def p = flexibleSearchService.search(q).result[0]
  if (!p) return [code: code, missing: true]
  def row = [
    code: p.code,
    name: p.name?.toString()?.take(80),
    approval: p.approvalStatus?.code?.toString(),
    type: p.itemtype?.code?.toString()
  ]
  try { row.variants = (p.variants ?: []).collect { it.code?.toString() }.take(20) } catch (Exception e) { row.variants = e.message?.take(80) }
  try {
    def prices = []
    (p.europe1Prices ?: []).each { pr ->
      prices << [currency: pr.currency?.isocode, price: pr.price, net: pr.net]
    }
    row.prices = prices.take(10)
  } catch (Exception e) { row.priceErr = e.message?.take(80) }
  return row
}

def brands = ['T-ASURION-TRADEIN','T_PHONE_SAMSUNG','T_PHONE_APPLE','T_PHONE_GOOGLE']
def out = [services: brands.collect { dumpSvc(it) }]

// for A57, list AVAILABLE_SERVICE targets that look trade-related and whether approved
def sku = 'SM-A576BZVOATS'
def rq = new FlexibleSearchQuery("""
  SELECT {tp.code}, {tp.name}, {tp.approvalStatus}
  FROM {
    Product AS p
    JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
    JOIN Catalog AS c ON {cv.catalog}={c.pk}
    JOIN ProductReference AS r ON {r.source}={p.pk}
    JOIN ProductReferenceTypeEnum AS t ON {r.referenceType}={t.pk}
    JOIN Product AS tp ON {r.target}={tp.pk}
  }
  WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online' AND {t.code}='AVAILABLE_SERVICE'
    AND (LOWER({tp.code}) LIKE '%trade%' OR LOWER({tp.code}) LIKE 't\\_%' OR LOWER({tp.code}) LIKE 't-%')
""")
rq.addQueryParameter('c', sku)
rq.setResultClassList([String.class, String.class, de.hybris.platform.core.enums.ArticleApprovalStatus.class])
try {
  out.a57TradeRefs = flexibleSearchService.search(rq).result.collect {
    [code: it[0]?.toString(), name: it[1]?.toString()?.take(60), approval: it[2]?.code?.toString()]
  }
} catch (Exception e) {
  // fallback without approval class
  def rq2 = new FlexibleSearchQuery("""
    SELECT {tp.code}, {tp.name}
    FROM {
      Product AS p
      JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
      JOIN Catalog AS c ON {cv.catalog}={c.pk}
      JOIN ProductReference AS r ON {r.source}={p.pk}
      JOIN ProductReferenceTypeEnum AS t ON {r.referenceType}={t.pk}
      JOIN Product AS tp ON {r.target}={tp.pk}
    }
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online' AND {t.code}='AVAILABLE_SERVICE'
  """)
  rq2.addQueryParameter('c', sku)
  rq2.setResultClassList([String.class, String.class])
  out.a57TradeRefs = flexibleSearchService.search(rq2).result.collect {
    [code: it[0]?.toString(), name: it[1]?.toString()?.take(60)]
  }
  out.a57TradeRefsNote = e.message?.take(100)
}

JsonOutput.toJson(out)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  console.log('\nHAC', data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

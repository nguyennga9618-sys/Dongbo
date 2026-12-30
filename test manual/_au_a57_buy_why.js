const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const A57 = 'SM-A576BZVOATS';
const OK = 'SM-F741BLBAATS'; // tradeIn:true in data, often used
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SHOP = 'https://stg2.shop.samsung.com';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function pickTrade(j) {
  const trade = (j.availableServices || []).find((s) =>
    (s.serviceCategory?.code || '').toLowerCase().includes('trade')
  );
  return {
    purchasable: j.purchasable,
    addedServices: j.addedServices,
    trade: trade
      ? {
        cat: trade.serviceCategory?.code,
        validity: trade.validity,
        unavailable: trade.unavailable || trade.serviceCategory?.unavailable,
        keys: Object.keys(trade),
      }
      : null,
    serviceCats: (j.availableServices || []).map((s) => ({
      c: s.serviceCategory?.code,
      v: s.validity,
    })),
  };
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json',
    },
  });
  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  // category products still empty?
  const cat = await (
    await ctx.get(`${OCC}/categories/tradein/products?fields=FULL&pageSize=20`, { failOnStatusCode: false })
  ).json();
  console.log('tradein products total=', cat.pagination?.totalResults, 'len=', (cat.products || []).length);

  for (const sku of [A57, OK]) {
    const full = await (await ctx.get(`${OCC}/products/${sku}?fields=FULL`)).json();
    console.log('OCC', sku, JSON.stringify(pickTrade(full)));

    // shop product (what storefront often uses)
    for (const u of [
      `${SHOP}/tokocommercewebservices/v2/au/products/${sku}?fields=FULL`,
      `${SHOP}/au/products/${sku}?fields=FULL`,
      `${OCC}/products/${sku}/offers?fields=FULL`,
    ]) {
      const r = await ctx.get(u, { failOnStatusCode: false });
      const t = await r.text();
      let summary = t.slice(0, 150).replace(/\s+/g, ' ');
      try {
        const j = JSON.parse(t);
        if (j.addedServices || j.availableServices) summary = JSON.stringify(pickTrade(j));
        else if (j.benefits || j.potentialPromotions)
          summary = JSON.stringify({
            benefits: (j.benefits || []).length,
            promos: (j.potentialPromotions || []).length,
          });
        else if (j.errors) summary = JSON.stringify(j.errors).slice(0, 150);
      } catch { }
      console.log(r.status(), u.replace(SHOP, '{SHOP}').replace(OCC, '{OCC}'), summary);
    }
  }

  // HAC: compare aem flags / purchasable / approval / any hide trade-in attrs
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
  if (!p) return [sku:sku, missing:true]
  def row = [
    sku: sku,
    approval: p.approvalStatus?.code?.toString(),
    ext: (p.externalServiceTypes ?: []).collect { it.code?.toString() }
  ]
  def attrs = ['saleProduct','offlineDate','onlineDate','minOrderQuantity','maxOrderQuantity','soldIndividually','isPromotionExcluded']
  attrs.each { a ->
    try { row[a] = modelService.getAttributeValue(p, a)?.toString()?.take(80) } catch (Exception e) {}
  }
  // count AVAILABLE_SERVICE trade-ish
  def rq = new FlexibleSearchQuery("""
    SELECT {tp.code}
    FROM {
      Product AS p
      JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
      JOIN Catalog AS c ON {cv.catalog}={c.pk}
      JOIN ProductReference AS r ON {r.source}={p.pk}
      JOIN ProductReferenceTypeEnum AS t ON {r.referenceType}={t.pk}
      JOIN Product AS tp ON {r.target}={tp.pk}
    }
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online' AND {t.code}='AVAILABLE_SERVICE'
      AND ({tp.code} LIKE 'T\\_%' OR {tp.code} LIKE '%TRADE%' OR {tp.code} LIKE '%ASURION%')
  """)
  rq.addQueryParameter('c', sku)
  rq.setResultClassList([String.class])
  try {
    row.tradeRefs = flexibleSearchService.search(rq).result.collect { it.toString() }
  } catch (Exception e) {
    row.tradeRefsErr = e.message?.take(100)
  }
  return row
}

// cron status
def jobs = ['update-auIndex-cronJob','full-auIndex-cronJob'].collect { code ->
  def j = cronJobService.getCronJob(code)
  [code: code, status: j.status?.toString(), result: j.result?.toString(), end: j.endTime?.toString()]
}

JsonOutput.toJson([a57: dump('${A57}'), ok: dump('${OK}'), jobs: jobs])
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

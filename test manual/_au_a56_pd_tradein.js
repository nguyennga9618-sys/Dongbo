const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A566BZGKATS';
const COMPARE = 'SM-A576BZVOATS';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const BUY =
  'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-a/galaxy-a56-5g-awesome-olive-128gb-sm-a566bzgkats/buy/';

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json,text/html,*/*',
    },
  });
  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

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
  def row = [sku: sku]
  def q = new FlexibleSearchQuery("""
    SELECT {p.pk}
    FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
  """)
  q.addQueryParameter('c', sku)
  def p = flexibleSearchService.search(q).result[0]
  if (!p) return [sku: sku, missing: true]
  row.pk = p.pk.toString()
  row.approval = p.approvalStatus?.code?.toString()
  row.name = p.name?.toString()?.take(80)
  try { row.externalServiceTypes = (p.externalServiceTypes ?: []).collect { it.code?.toString() } } catch (Exception e) { row.extErr = e.message?.take(80) }

  def rq = new FlexibleSearchQuery("""
    SELECT {t.code}, {tp.code}, {tp.name}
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
  rq.addQueryParameter('c', sku)
  rq.setResultClassList([String.class, String.class, String.class])
  row.availableServices = flexibleSearchService.search(rq).result.collect {
    [type: it[0]?.toString(), target: it[1]?.toString(), name: it[2]?.toString()?.take(60)]
  }
  row.hasTradeInType = (row.externalServiceTypes ?: []).contains('TRADE_IN')
  row.hasAsurion = row.availableServices.any { (it.target ?: '').toString().contains('ASURION') || (it.target ?: '').toString().contains('TRADE') }
  row.tradeBrandRefs = row.availableServices.findAll {
    def t = (it.target ?: '').toString()
    t.startsWith('T_PHONE') || t.startsWith('T_TABLET') || t.startsWith('T_WATCH') || t.contains('ASURION') || t.contains('TRADE')
  }
  return row
}

JsonOutput.toJson([a56: dump('${SKU}'), a57: dump('${COMPARE}')])
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  console.log('HAC', data.executionResult);

  for (const sku of [SKU, COMPARE]) {
    const j = await (await ctx.get(`${OCC}/products/${sku}?fields=FULL`, { failOnStatusCode: false })).json();
    const trade = (j.availableServices || []).find((s) =>
      (s.serviceCategory?.code || '').toLowerCase().includes('trade')
    );
    console.log(
      'OCC',
      sku,
      JSON.stringify({
        statusPurchasable: j.purchasable,
        addedServices: j.addedServices,
        trade: trade
          ? { category: trade.serviceCategory?.code, validity: trade.validity }
          : null,
        allCats: (j.availableServices || []).map((s) => s.serviceCategory?.code),
      })
    );
  }

  const page = await ctx.get(BUY, { failOnStatusCode: false });
  const html = await page.text();
  console.log(
    'BUY',
    page.status(),
    'title=',
    (html.match(/<title[^>]*>([^<]+)/i) || [])[1],
    'login?',
    /AEM Sign In|login\.html/i.test(html)
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

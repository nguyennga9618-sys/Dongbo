const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKUS = ['QA85QN90DAWXXY', 'QA50QN90DAWXXY', 'QA75QN90DAWXXY', 'QA65QN90DAWXXY'];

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

  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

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

def skus = ${JSON.stringify(SKUS)}
def out = [:]

skus.each { sku ->
  def row = [sku: sku]

  def pq = new FlexibleSearchQuery("""
    SELECT {p.pk}
    FROM {Product AS p
      JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
      JOIN Catalog AS c ON {cv.catalog}={c.pk}}
    WHERE {p.code}=?c AND {c.id} LIKE 'au%' AND {cv.version}='Online'
  """)
  pq.addQueryParameter('c', sku)
  row.products = flexibleSearchService.search(pq).result.collect { p ->
    [
      pk: p.pk.toString(),
      code: p.code,
      name: p.name?.toString()?.take(80),
      catalog: p.catalogVersion?.catalog?.id,
      version: p.catalogVersion?.version,
      approval: p.approvalStatus?.code?.toString()
    ]
  }

  def rq = new FlexibleSearchQuery("""
    SELECT {c.id}, {cv.version}, {tp.code}, {t.code}
    FROM {
      Product AS p
      JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
      JOIN Catalog AS c ON {cv.catalog}={c.pk}
      JOIN ProductReference AS r ON {r.source}={p.pk}
      JOIN ProductReferenceTypeEnum AS t ON {r.referenceType}={t.pk}
      JOIN Product AS tp ON {r.target}={tp.pk}
    }
    WHERE {p.code}=?c AND {c.id} LIKE 'au%' AND {cv.version}='Online' AND {t.code}='AVAILABLE_SERVICE'
  """)
  rq.addQueryParameter('c', sku)
  rq.setResultClassList([String.class, String.class, String.class, String.class])
  row.availableServices = flexibleSearchService.search(rq).result.collect {
    [catalog: it[0]?.toString(), version: it[1]?.toString(), service: it[2]?.toString(), type: it[3]?.toString()]
  }
  row.hasTradeUpRef = row.availableServices.any { s ->
    def code = (s.service ?: '').toString().toUpperCase()
    code.contains('TRADEUP') || code.contains('TRADE-UP')
  }

  // rules that mention sku
  def ruleQ = new FlexibleSearchQuery('SELECT {pk} FROM {PromotionSourceRule} WHERE {conditions} LIKE ?s OR {actions} LIKE ?s')
  ruleQ.addQueryParameter('s', '%' + sku + '%')
  row.promoHits = flexibleSearchService.search(ruleQ).result.take(20).collect { rule ->
    def act = rule.actions?.toString() ?: ''
    [
      code: rule.code?.toString(),
      version: rule.version,
      status: rule.status?.code?.toString(),
      hasTradeInAction: act.contains('trade_in'),
      start: rule.startDate?.toString(),
      end: rule.endDate?.toString()
    ]
  }

  out[sku] = row
}

def svcQ = new FlexibleSearchQuery("""
  SELECT {p.pk}
  FROM {Product AS p
    JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
    JOIN Catalog AS c ON {cv.catalog}={c.pk}}
  WHERE {p.code}=?c AND {c.id} LIKE 'au%' AND {cv.version}='Online'
""")
svcQ.addQueryParameter('c', 'T-EXCHANGE-TRADEUP')
out.serviceProduct = flexibleSearchService.search(svcQ).result.collect { p ->
  [pk: p.pk.toString(), code: p.code, name: p.name?.toString()?.take(80), catalog: p.catalogVersion?.catalog?.id, approval: p.approvalStatus?.code?.toString()]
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
    console.error('STACK', data.stacktraceText.split('\n').slice(0, 50).join('\n'));
  }
  console.log('HAC', data.executionResult || data.outputText);

  for (const sku of SKUS) {
    const r = await ctx.get(`${OCC}/products/${sku}?fields=FULL`, { failOnStatusCode: false });
    const body = await r.json();
    const services = (body.availableServices || []).map(s => ({
      code: s.code || s.product?.code || s.serviceProduct?.code,
      category: s.serviceCategory?.code,
      name: s.name || s.product?.name || s.serviceProduct?.name,
      addedServiceConfig: s.addedServiceConfig?.code || s.addedServiceConfig?.uid,
      configParams: s.addedServiceConfig?.configParameters?.entry?.slice?.(0, 8) || s.addedServiceConfig?.configParameters,
    }));
    console.log('OCC', sku, 'status', r.status, 'purchasable', body.purchasable, 'stock', body.stock?.stockLevelStatus, JSON.stringify(services, null, 2));
  }
})().catch(e => { console.error(e); process.exit(1); });

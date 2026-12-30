const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A576BZVOATS';
const OK = 'SM-S948BZKAATS'; // known tradeIn:true
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const BUY =
  'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-128gb-sm-a576bzvoats/buy/';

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
  await ctx.get(COOKIE, { failOnStatusCode: false });

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  async function groovy(script, commit = false) {
    const res = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: String(!!commit) },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
      throw new Error('groovy failed');
    }
    return JSON.parse(data.executionResult);
  }

  const hac = await groovy(`
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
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
  row.externalServiceTypes = (p.externalServiceTypes ?: []).collect { it.code?.toString() }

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
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
  """)
  rq.addQueryParameter('c', sku)
  rq.setResultClassList([String.class, String.class, String.class])
  row.refs = flexibleSearchService.search(rq).result.collect {
    [type: it[0]?.toString(), target: it[1]?.toString(), name: it[2]?.toString()?.take(80)]
  }
  row.availableServices = row.refs.findAll { it.type == 'AVAILABLE_SERVICE' }
  row.hasTradeInRef = row.availableServices.any { (it.target ?: '').toUpperCase().contains('TRADE') }

  // trade-in offer promos mentioning sku
  def pq = new FlexibleSearchQuery('SELECT {pk} FROM {PromotionSourceRule} WHERE {conditions} LIKE ?s OR {actions} LIKE ?s')
  pq.addQueryParameter('s', '%' + sku + '%')
  row.promos = flexibleSearchService.search(pq).result.findAll { rule ->
    def act = (rule.actions ?: '').toString()
    act.contains('trade_in') || (rule.code ?: '').toString().toLowerCase().contains('trade')
  }.take(10).collect { rule ->
    [
      code: rule.code?.toString(),
      version: rule.version,
      status: rule.status?.code?.toString(),
      hasTradeInAction: (rule.actions ?: '').toString().contains('trade_in'),
      start: rule.startDate?.toString(),
      end: rule.endDate?.toString()
    ]
  }
  return row
}

JsonOutput.toJson([target: dump('${SKU}'), ok: dump('${OK}')])
  `);
  console.log('HAC', JSON.stringify(hac, null, 2));

  for (const sku of [SKU, OK]) {
    const r = await ctx.get(`${OCC}/products/${sku}?fields=FULL`, { failOnStatusCode: false });
    const j = await r.json();
    console.log(
      'OCC',
      sku,
      JSON.stringify(
        {
          status: r.status(),
          purchasable: j.purchasable,
          availableServices: (j.availableServices || []).map((s) => ({
            category: s.serviceCategory?.code,
            code: s.code || s.product?.code,
          })),
          productReferences: (j.productReferences || [])
            .filter((x) => /trade|exchange|service/i.test(JSON.stringify(x)))
            .slice(0, 10),
        },
        null,
        2
      )
    );
  }

  // Buy SPA / bridge / ecom-data style endpoints often used by AEM
  const probes = [
    `${OCC}/products/${SKU}/offers?fields=FULL`,
    `${OCC}/products/offers?productCodes=${SKU}&getAllOffers=true`,
    `https://p6-pre-qa2.samsung.com/au/gapi/v1/bridge/cacheable/bridge-data?data_type=Offer,ExchangeDevices&group_id=galaxy-a&version=v2`,
    `https://stg2.shop.samsung.com/au/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=TRADEIN`,
    `https://stg2.shop.samsung.com/tokocommercewebservices/v2/au/servicesv2/externalService/${SKU}?categoryCode=trade-in&provider=TRADE_IN`,
    `${OCC}/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=TRADEIN`,
    `${OCC}/servicesv2/externalService/${SKU}?categoryCode=TRADE_IN&provider=TRADE_IN`,
  ];
  for (const u of probes) {
    const r = await ctx.get(u, { failOnStatusCode: false });
    const t = await r.text();
    console.log('PROBE', r.status(), u.slice(0, 140), t.slice(0, 350).replace(/\\s+/g, ' '));
  }

  // PageData from buy page __NEXT_DATA__ if accessible without AEM login
  const page = await ctx.get(BUY, { failOnStatusCode: false });
  const html = await page.text();
  console.log('BUY page', page.status(), 'title=', (html.match(/<title[^>]*>([^<]+)/i) || [])[1]);
  const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (next) {
    try {
      const nd = JSON.parse(next[1]);
      const s = JSON.stringify(nd);
      const hits = [];
      for (const key of ['tradeIn', 'trade-in', 'TRADE_IN', 'isTradeIn', 'exchange', 'availableServices']) {
        const i = s.toLowerCase().indexOf(key.toLowerCase());
        if (i >= 0) hits.push({ key, snip: s.slice(Math.max(0, i - 40), i + 120) });
      }
      console.log('NEXT_DATA hits', hits.slice(0, 15));
    } catch (e) {
      console.log('NEXT parse fail', e.message);
    }
  } else {
    console.log('no __NEXT_DATA__ / login?', html.includes('login') || html.includes('AEM Sign In'));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

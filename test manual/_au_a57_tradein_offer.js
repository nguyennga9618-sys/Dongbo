const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A576BZVOATS';
const OK = 'SM-S948BZKAATS';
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
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  // OCC trade-in / exchange style endpoints
  const urls = [];
  for (const sku of [SKU, OK]) {
    urls.push(
      `${OCC}/products/${sku}?fields=FULL`,
      `${OCC}/products/${sku}/offers?fields=FULL`,
      `${OCC}/exchange/tradein/offers?productCode=${sku}`,
      `${OCC}/tradein/offers?productCode=${sku}`,
      `${OCC}/products/${sku}/tradein`,
      `${OCC}/products/${sku}/exchanges`,
    );
  }

  // MSA-ish hosts used in AU/stg
  const msaHosts = [
    'https://s2-sma-api-cdn.ecom-stg.samsung.com',
    'https://opstools-d1-ap.ecom-qa.samsung.com',
  ];
  for (const host of msaHosts) {
    for (const sku of [SKU, OK]) {
      urls.push(
        `${host}/v1/exchange/api/aus/trade-in/sku-devices/${sku}`,
        `${host}/v1/exchange/api/au/trade-in/sku-devices/${sku}`,
        `${host}/exchange/api/au/trade-in/sku-devices/${sku}`,
      );
    }
  }

  for (const u of urls) {
    const r = await ctx.get(u, { failOnStatusCode: false });
    const t = await r.text();
    if (r.status() === 404 && t.length < 80) continue;
    console.log(r.status(), u.replace(/https?:\/\/[^/]+/, ''), t.slice(0, 280).replace(/\s+/g, ' '));
  }

  // HAC: find published trade_in offer rules and whether A57 is in products condition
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
def q = new FlexibleSearchQuery("""
  SELECT {pk} FROM {PromotionSourceRule}
  WHERE {actions} LIKE '%y_trade_in_offer_definition%'
""")
def rules = flexibleSearchService.search(q).result
out.totalTradeInOfferRules = rules.size()

def published = rules.findAll { it.status?.code == 'PUBLISHED' }
out.publishedCount = published.size()

def match = { String sku ->
  published.findAll { rule ->
    def cond = (rule.conditions ?: '').toString()
    cond.contains(sku)
  }.take(15).collect { rule ->
    [
      code: rule.code?.toString(),
      version: rule.version,
      status: rule.status?.code?.toString(),
      start: rule.startDate?.toString(),
      end: rule.endDate?.toString(),
      condHasSku: true,
      actSnippet: (rule.actions ?: '').toString().take(220)
    ]
  }
}
out.a57 = match('SM-A576BZVOATS')
out.s948 = match('SM-S948BZKAATS')

// also any published trade-in rule recent codes
out.samplePublished = published.take(8).collect { rule ->
  [
    code: rule.code?.toString(),
    version: rule.version,
    start: rule.startDate?.toString(),
    end: rule.endDate?.toString(),
    hasA57: (rule.conditions ?: '').toString().contains('SM-A576BZVOATS'),
    hasS948: (rule.conditions ?: '').toString().contains('SM-S948BZKAATS'),
  ]
}

// AddedServiceConfig TRADEIN params for AU
def cfg = [:]
flexibleSearchService.search('SELECT {pk} FROM {AddedServiceConfig}').result.each { a ->
  try {
    def params = a.configParameters ?: [:]
    def s = params.toString()
    if (s.toLowerCase().contains('trade') || (a.code ?: '').toString().toLowerCase().contains('trade')) {
      cfg[a.code?.toString() ?: a.pk.toString()] = params.findAll { k,v ->
        k.toString().toLowerCase().contains('trade') || k.toString().toLowerCase().contains('disable') || k.toString().toLowerCase().contains('au')
      }.collectEntries { k,v -> [k.toString(), v?.toString()?.take(80)] }
    }
  } catch (Exception ignore) {}
}
out.tradeConfigs = cfg

JsonOutput.toJson(out)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  console.log('HAC_OFFERS', data.executionResult);

  // Parse OCC FULL availableServices detail for tradein on both
  for (const sku of [SKU, OK]) {
    const r = await ctx.get(`${OCC}/products/${sku}?fields=FULL`, { failOnStatusCode: false });
    const j = await r.json();
    const trade = (j.availableServices || []).filter((s) => (s.serviceCategory?.code || '').toLowerCase().includes('trade'));
    console.log(
      'TRADE_SVC',
      sku,
      JSON.stringify(
        trade.map((s) => ({
          category: s.serviceCategory?.code,
          code: s.code || s.product?.code || s.serviceProduct?.code,
          name: s.name || s.product?.name,
          params: s.addedServiceConfig?.configParameters?.entry?.slice?.(0, 12) || s.addedServiceConfig?.configParameters,
        })),
        null,
        2
      )
    );
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

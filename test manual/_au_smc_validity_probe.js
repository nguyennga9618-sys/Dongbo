const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  const skus = ['SM-L705FZB1XSA', 'SM-A576BZVOATS', 'SM-S936BZKAATS', 'SM-R420NZKAASA'];
  for (const sku of skus) {
    const r = await ctx.get(`${OCC}/products/${sku}?fields=FULL`);
    const j = await r.json();
    const smc = (j.availableServices || []).find((s) => s.serviceCategory?.code === 'smc');
    console.log(sku, 'status', r.status(), 'added', j.addedServices, 'smc.validity', smc?.validity);
  }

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
def codes = ['SMC-AU-WATCH-Ultra-2YR','SMC-AU-MONTHLY-WAT-CAT-A','SMC-AU-MOB-CATB','SMC-AU-MOB-CATC']
codes.each { code ->
  def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
  def p = productService.getProductForCode(cv, code)
  def prices = []
  try {
    def q = new FlexibleSearchQuery("""
SELECT {pr.pk},{pr.price},{pr.currency},{pr.ug},{pr.net}
FROM {PriceRow AS pr}
WHERE {pr.product}=?p
""")
    q.addQueryParameter('p', p)
    q.resultClassList = [String.class, Double.class, String.class, String.class, Boolean.class]
    q.count = 20
    // price row link differently
  } catch (Exception e) { prices << e.message?.take(80) }

  // use europe1
  try {
    def rows = p.getEurope1Prices()
    rows?.each { pr ->
      prices << [
        price: pr.price,
        currency: pr.currency?.isocode,
        ug: pr.ug?.code ?: pr.userGroup?.code,
        net: pr.net,
        unit: pr.unit?.code
      ]
    }
  } catch (Exception e) { prices << [err: e.message?.take(100)] }

  out[code] = [
    approval: p.approvalStatus?.code,
    catalog: p.catalogVersion?.version,
    params: (p.paymentProviderParameters instanceof Map ? p.paymentProviderParameters.collectEntries{k,v->[(k.toString()):v.toString()]} : null),
    prices: prices,
    soldIndividually: p.soldIndividually,
  ]
}

// L705 refs active SMC
def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
def p = productService.getProductForCode(cv, 'SM-L705FZB1XSA')
out.l705 = [
  ext: (p.externalServiceTypes ?: []).collect{it.code},
  refs: (p.productReferences ?: []).findAll{it.referenceType?.code=='AVAILABLE_SERVICE'}.collect{[
    target: it.target?.code, active: it.active, preselected: it.preselected,
    targetApproval: it.target?.approvalStatus?.code
  ]}
]

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

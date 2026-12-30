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
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const script = `
import groovy.json.JsonOutput

def out = [:]
def codes = ['SMC-AU-WATCH-Ultra-2YR','SMC-AU-MONTHLY-WAT-CAT-A','SMC-AU-MOB-CATB','SMC-AU-MOB-CATC','SMC-AU-MOB-WATCH-CAT-A','SMC-AU-WATCH-2YR']
codes.each { code ->
  def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
  def p = productService.getProductForCode(cv, code)
  def prices = []
  try {
    p.getEurope1Prices()?.each { pr ->
      prices << [price: pr.price, currency: pr.currency?.isocode, ug: (pr.ug?.code ?: pr.userGroup?.code), unit: pr.unit?.code]
    }
  } catch (Exception e) { prices << [err: e.message?.take(120)] }
  out[code] = [
    name: p.name?.toString()?.take(60),
    approval: p.approvalStatus?.code?.toString(),
    params: (p.paymentProviderParameters instanceof Map ? p.paymentProviderParameters.collectEntries{k,v->[(k.toString()):v.toString()]} : null),
    prices: prices
  ]
}

def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
def p = productService.getProductForCode(cv, 'SM-L705FZB1XSA')
out.l705ActiveScp = (p.productReferences ?: []).findAll {
  it.referenceType?.code == 'AVAILABLE_SERVICE' && it.active && (it.target?.code ?: '').contains('SMC')
}.collect { r ->
  def t = r.target
  def prices = []
  try { t.getEurope1Prices()?.each { pr -> prices << [price: pr.price, currency: pr.currency?.isocode] } } catch (Exception ignore) {}
  [target: t.code, perks: (t.paymentProviderParameters instanceof Map ? t.paymentProviderParameters.perks : null), prices: prices]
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

  // OCC product references with payment params - try cart services endpoint pattern from buy spa
  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  // create anon cart and get service products
  const cart = await ctx.post(`${OCC}/users/anonymous/carts?fields=FULL`, {
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    data: {},
  });
  console.log('cart create', cart.status(), (await cart.text()).slice(0, 300));

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

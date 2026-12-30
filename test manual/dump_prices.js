const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 120000 });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0, failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def q = new FlexibleSearchQuery('SELECT {pr.pk} FROM {PriceRow AS pr JOIN Product AS prod ON {pr.product}={prod.pk}}')
def rows = flexibleSearchService.search(q).result
def out = [:]
rows.each { pr ->
  def code = pr.product?.code?.toString()
  if (!out[code]) out[code] = []
  out[code].add([
    pk      : pr.pk?.toString(),
    price   : pr.price?.toString(),
    currency: pr.currency?.isocode?.toString(),
    type    : pr.priceType?.code?.toString(),
    unit    : pr.unit?.code?.toString(),
    catalog : pr.product?.catalogVersion?.catalog?.id?.toString(),
    version : pr.product?.catalogVersion?.version?.toString()
  ])
}
JsonOutput.toJson(out)
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) { console.error(data.stacktraceText.split('\n').slice(0, 20).join('\n')); process.exit(1); }
  fs.writeFileSync('price_dump.json', data.executionResult, 'utf8');
  console.log('WROTE price_dump.json');
  await ctx.dispose();
})();
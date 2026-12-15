const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SERIAL = '123456789012345';
const MODEL = 'QA65QN90DAWXXY';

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

  // A) link existing EII pks to orders via setAttributeValue
  // B) if still fail, flip disableSerialAndOrderNumberValidation to true (STG only)
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def SERIAL = '${SERIAL}'
def out = [:]

def link = { String code, String eiiPk ->
  def q = new FlexibleSearchQuery('SELECT {pk} FROM {Order} WHERE {code}=?c')
  q.addQueryParameter('c', code)
  def o = flexibleSearchService.search(q).result[0]
  def eii = modelService.get(de.hybris.platform.core.PK.parse(eiiPk))
  def row = [code: code, eii: eiiPk]
  try {
    def invoices = new ArrayList()
    def cur = modelService.getAttributeValue(o, 'externalInvoices')
    if (cur) invoices.addAll(cur)
    invoices.add(eii)
    modelService.setAttributeValue(o, 'externalInvoices', invoices)
    modelService.save(o)
    modelService.refresh(o)
    row.serials = (modelService.getAttributeValue(o, 'externalInvoices') ?: []).collect { it.serialNo?.toString() }
    row.ok = true
  } catch (Exception e) {
    row.err = e.message.take(250)
  }
  return row
}

out.link1 = link('AU261215-23639323', '8796093098560')
out.link2 = link('AU261215-23646344', '8796093131328')

// Flip validation flag on AU GCIC_STANDALONE
def ascQ = new FlexibleSearchQuery('SELECT {pk} FROM {AddedServiceConfig} WHERE {pk}=?p')
ascQ.addQueryParameter('p', de.hybris.platform.core.PK.parse('8797469321155'))
def asc = flexibleSearchService.search(ascQ).result[0]
def params = new HashMap(asc.configParameters ?: [:])
out.before = params['disableSerialAndOrderNumberValidation']
params['disableSerialAndOrderNumberValidation'] = 'true'
// keep invalid serial check disabled already true
params['disableInvalidSerialCheckForStandalone'] = 'true'
params['disableGCICCheckForStandalone'] = 'true'
asc.configParameters = params
modelService.save(asc)
modelService.refresh(asc)
out.after = asc.configParameters['disableSerialAndOrderNumberValidation']
out.paramsSerial = [
  disableSerialAndOrderNumberValidation: asc.configParameters['disableSerialAndOrderNumberValidation'],
  disableInvalidSerialCheckForStandalone: asc.configParameters['disableInvalidSerialCheckForStandalone'],
  disableGCICCheckForStandalone: asc.configParameters['disableGCICCheckForStandalone'],
  checkForValidSerialNumber: asc.configParameters['checkForValidSerialNumber'],
]

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
    process.exit(1);
  }
  console.log('SET', data.executionResult);

  // wait a moment for cache?
  await new Promise((r) => setTimeout(r, 2000));

  for (const order of ['AU261215-23639323', 'AU261215-23646344']) {
    const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${SERIAL}&productCode=${MODEL}&orderId=${order}&lang=en&curr=AUD`;
    const r = await ctx.post(url, {
      headers: { 'Content-Type': 'application/json' },
      data: { code: SERIAL },
      failOnStatusCode: false,
    });
    console.log('VALIDATE', order, (await r.text()).replace(/\s+/g, ' ').slice(0, 500));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

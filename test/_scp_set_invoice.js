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

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def SERIAL = '${SERIAL}'
def out = [:]

// inspect attribute type for order on ExternalInvoiceInfo
def t = typeService.getComposedTypeForCode('ExternalInvoiceInfo')
def ad = typeService.getAttributeDescriptor(t, 'order')
out.orderAttr = [qualifier: ad.qualifier, attributeType: ad.attributeType?.code, localized: ad.localized, partOf: ad.partOf]

['AU261215-23639323', 'AU261215-23646344'].each { code ->
  def q = new FlexibleSearchQuery('SELECT {pk} FROM {Order} WHERE {code}=?c')
  q.addQueryParameter('c', code)
  def o = flexibleSearchService.search(q).result[0]
  def row = [code: code]

  def eii = modelService.create('ExternalInvoiceInfo')
  modelService.setAttributeValue(eii, 'serialNo', SERIAL)
  try { modelService.setAttributeValue(eii, 'invoiceNumber', 'INV-' + SERIAL) } catch (Exception e) { row.invErr = e.message.take(80) }
  try { modelService.setAttributeValue(eii, 'invoiceDate', new Date()) } catch (Exception e) { row.dateErr = e.message.take(80) }
  try {
    modelService.setAttributeValue(eii, 'order', o)
    row.setOrder = 'ok'
  } catch (Exception e) {
    row.setOrder = e.message.take(150)
    // try without order attr; save then FS link?
  }
  try {
    modelService.save(eii)
    row.pk = eii.pk?.toString()
  } catch (Exception e) {
    row.saveErr = e.message.take(200)
  }

  // refresh order invoices
  try {
    o = modelService.get(o.pk)
    row.invoiceSerials = (o.externalInvoices ?: []).collect { it.serialNo?.toString() }
  } catch (Exception e) { row.refreshErr = e.message.take(100) }

  out[code] = row
}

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

  for (const order of ['AU261215-23639323', 'AU261215-23646344']) {
    const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${SERIAL}&productCode=${MODEL}&orderId=${order}&lang=en&curr=AUD`;
    const r = await ctx.post(url, {
      headers: { 'Content-Type': 'application/json' },
      data: { code: SERIAL },
      failOnStatusCode: false,
    });
    console.log('VALIDATE', order, (await r.text()).replace(/\s+/g, ' ').slice(0, 450));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

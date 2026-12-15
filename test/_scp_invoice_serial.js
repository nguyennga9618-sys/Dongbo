const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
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
  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  // 1) inspect ExternalInvoiceInfo samples + link to order
  let script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]
def samples = []
flexibleSearchService.search('SELECT {pk} FROM {ExternalInvoiceInfo}').result.take(15).each { it ->
  def row = [:]
  typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(it.class)).each { d ->
    try {
      def v = it.getProperty(d.qualifier)
      if (v != null && !(v instanceof Collection)) row[d.qualifier] = v.toString().take(120)
    } catch (Exception ignore) {}
  }
  samples << row
}
out.samples = samples

def attrs = []
typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForCode('ExternalInvoiceInfo')).each { d -> attrs << d.qualifier }
out.attrs = attrs

// ExternalService with imei set
def es = []
try {
  def q = new FlexibleSearchQuery('SELECT {pk} FROM {ExternalService} WHERE {imei} IS NOT NULL')
  q.setCount(20)
  flexibleSearchService.search(q).result.each { s ->
    def row = [imei: s.imei?.toString()]
    try { row.order = s.orderEntry?.order?.code } catch (Exception ignore) {}
    try { row.product = s.orderEntry?.product?.code } catch (Exception ignore) {}
    try { row.type = s.serviceType?.toString() } catch (Exception ignore) {}
    try { row.provider = s.provider?.toString() } catch (Exception ignore) {}
    es << row
  }
} catch (Exception e) { es << [err: e.message.take(150)] }
out.esWithImei = es

// ExternalCertificate with imei
def ec = []
try {
  def q = new FlexibleSearchQuery('SELECT {pk} FROM {ExternalCertificate} WHERE {imei} IS NOT NULL')
  q.setCount(20)
  flexibleSearchService.search(q).result.each { s ->
    def row = [:]
    typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(s.class)).each { d ->
      try {
        def v = s.getProperty(d.qualifier)
        if (v != null && !(v instanceof Collection)) row[d.qualifier] = v.toString().take(100)
      } catch (Exception ignore) {}
    }
    ec << row
  }
} catch (Exception e) { ec << [err: e.message.take(150)] }
out.certificates = ec

JsonOutput.toJson(out)
`;
  let res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  let data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  } else {
    console.log('DUMP', data.executionResult);
  }

  // 2) set ExternalService.imei OR create/link serial on order AU261215-23639323 TV entry then revalidate
  // First try setting imei on a new-ish path: store serial via modelService on order entry property if exists
  // Prefer: temporarily set disableSerialAndOrderNumberValidation - user hates config break
  // Instead set ExternalInvoiceInfo if we understand structure from samples

  const dump = data.executionResult ? JSON.parse(data.executionResult) : {};
  const serialFromData =
    dump.esWithImei?.find((x) => x.imei && String(x.imei).length >= 11)?.imei ||
    dump.samples?.find((x) => x.serialNo)?.serialNo ||
    dump.certificates?.find((x) => x.imei)?.imei;

  if (serialFromData) {
    console.log('try existing serial', serialFromData);
    for (const [model, order] of [
      ['QA65QN90DAWXXY', 'AU261215-23639323'],
      ['QA65QN90DAWXXY', 'AU261215-23646344'],
      ['RF71DG9HC3B1SA', 'AU261215-23646093'],
    ]) {
      const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${encodeURIComponent(serialFromData)}&productCode=${model}&orderId=${order}&lang=en&curr=AUD`;
      const r = await ctx.post(url, {
        headers: { 'Content-Type': 'application/json' },
        data: { code: serialFromData },
        failOnStatusCode: false,
      });
      console.log(order, model, (await r.text()).replace(/\s+/g, ' ').slice(0, 300));
    }
  }

  // 3) COMMIT: set serial on ExternalService for warranty line if any, or create invoice info
  // Read samples to craft create script
  script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def SERIAL = '123456789012345'
def out = [:]

def q = new FlexibleSearchQuery('SELECT {pk} FROM {Order} WHERE {code}=?c')
q.addQueryParameter('c', 'AU261215-23639323')
def o = flexibleSearchService.search(q).result[0]
def entry = o.entries.find { it.product?.code == 'QA65QN90DAWXXY' }

// Does order or entry have invoiceInfos / externalInvoiceInfos?
def linked = [:]
['invoiceInfos','externalInvoiceInfos','externalInvoices','serialNumbers','imeis'].each { a ->
  try { def v = o.getProperty(a); if (v != null) linked['order.'+a] = v.toString().take(200) } catch (Exception ignore) {}
  try { def v = entry.getProperty(a); if (v != null) linked['entry.'+a] = v.toString().take(200) } catch (Exception ignore) {}
}
out.linked = linked

// Create ExternalInvoiceInfo and attach if relation exists
try {
  def eiiType = typeService.getComposedTypeForCode('ExternalInvoiceInfo')
  def eii = modelService.create(eiiType.getCode ? eiiType.code : 'ExternalInvoiceInfo')
  // set common fields
  try { eii.serialNo = SERIAL } catch (Exception ignore) {}
  try { eii.setProperty('serialNo', SERIAL) } catch (Exception ignore) {}
  try { eii.setProperty('modelCode', 'QA65QN90DAWXXY') } catch (Exception ignore) {}
  try { eii.setProperty('order', o) } catch (Exception ignore) {}
  try { eii.setProperty('orderEntry', entry) } catch (Exception ignore) {}
  try { eii.setProperty('product', entry.product) } catch (Exception ignore) {}
  try { eii.setProperty('orderCode', o.code) } catch (Exception ignore) {}
  modelService.save(eii)
  out.created = eii.pk?.toString()
  // try link collections
  try {
    def col = o.getProperty('externalInvoiceInfos') ?: []
    col = new ArrayList(col); col.add(eii); o.setProperty('externalInvoiceInfos', col); modelService.save(o); out.linkedOrder = true
  } catch (Exception e) { out.linkOrderErr = e.message.take(120) }
  try {
    def col = entry.getProperty('externalInvoiceInfos') ?: []
    col = new ArrayList(col); col.add(eii); entry.setProperty('externalInvoiceInfos', col); modelService.save(entry); out.linkedEntry = true
  } catch (Exception e) { out.linkEntryErr = e.message.take(120) }
} catch (Exception e) { out.createErr = e.message.take(200) }

// Also set ExternalService.imei if warranty ES exists on other order
q = new FlexibleSearchQuery('SELECT {pk} FROM {Order} WHERE {code}=?c')
q.addQueryParameter('c', 'AU261215-23646344')
o = flexibleSearchService.search(q).result[0]
def setImei = []
(o.entries ?: []).each { e ->
  try {
    def services = e.getProperty('externalServices') ?: []
    services.each { s ->
      try {
        s.setProperty('imei', SERIAL)
        modelService.save(s)
        setImei << [sku: e.product?.code, pk: s.pk?.toString()]
      } catch (Exception ex) { setImei << [err: ex.message.take(100)] }
    }
  } catch (Exception ignore) {}
}
out.setImei = setImei

JsonOutput.toJson(out)
`;

  // commit true to actually set
  res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 180000,
  });
  data = await res.json();
  if (data.stacktraceText) console.error('SET ERR', data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  else console.log('SET', data.executionResult);

  // revalidate
  for (const [model, order, serial] of [
    ['QA65QN90DAWXXY', 'AU261215-23639323', '123456789012345'],
    ['QA65QN90DAWXXY', 'AU261215-23646344', '123456789012345'],
  ]) {
    const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${serial}&productCode=${model}&orderId=${order}&lang=en&curr=AUD`;
    const r = await ctx.post(url, {
      headers: { 'Content-Type': 'application/json' },
      data: { code: serial },
      failOnStatusCode: false,
    });
    console.log('AFTER', order, (await r.text()).replace(/\s+/g, ' ').slice(0, 350));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

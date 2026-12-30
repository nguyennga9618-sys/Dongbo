const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const model = 'QA65QN90DAWXXY';
const order = 'AU261215-23646344';

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });

  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  // try certificate-like serials
  const serials = ['AUUC110177Q', 'AUUC110177Q0000', '0000AUUC110177Q', 'AUUC110177Q1234'];
  for (const serial of serials) {
    const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${encodeURIComponent(serial)}&productCode=${encodeURIComponent(model)}&orderId=${encodeURIComponent(order)}&lang=en&curr=AUD`;
    const r = await ctx.post(url, {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      data: { code: serial },
      failOnStatusCode: false,
    });
    console.log('OCC', serial, r.status(), (await r.text()).slice(0, 250).replace(/\s+/g, ' '));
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
def q = new FlexibleSearchQuery('SELECT {pk} FROM {Order} WHERE {code}=?c')
q.addQueryParameter('c', 'AU261215-23646344')
def o = flexibleSearchService.search(q).result[0]

def dump = []
(o.entries ?: []).each { e ->
  def row = [sku: e.product?.code]
  try {
    def wc = e.getProperty('warrantyCertificate')
    row.warrantyCertificate = wc?.toString()
    if (wc != null && !(wc instanceof String)) {
      def wcd = [:]
      typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(wc.class)).each { d ->
        try {
          def v = wc.getProperty(d.qualifier)
          if (v != null && !(v instanceof Collection)) wcd[d.qualifier] = v.toString().take(150)
        } catch (Exception ignore) {}
      }
      row.wcDump = wcd
    }
  } catch (Exception ex) { row.wcErr = ex.message.take(100) }

  // all attrs containing cert/serial/imei/warranty
  typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(e.class)).each { d ->
    def qn = (d.qualifier ?: '').toString().toLowerCase()
    if (!(qn.contains('cert') || qn.contains('serial') || qn.contains('imei') || qn.contains('warranty') || qn.contains('gcic') || qn.contains('param'))) return
    try {
      def v = e.getProperty(d.qualifier)
      if (v != null) row[d.qualifier] = v.toString().take(200)
    } catch (Exception ignore) {}
  }
  dump << row
}
out.entries = dump

// AddedServiceConfig parameters via getProperty scan
def asc = []
flexibleSearchService.search('SELECT {pk} FROM {AddedServiceConfig}').result.each { a ->
  def site = null
  try { site = a.baseStore?.uid ?: a.cmsSite?.uid } catch (Exception ignore) {}
  if (site != 'au') return
  def provider = null
  try { provider = a.provider?.toString() } catch (Exception ignore) {}
  if (!(provider in ['GCIC_STANDALONE','STANDALONE_SMC'])) return
  def row = [pk: a.pk?.toString(), provider: provider]
  typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(a.class)).each { d ->
    try {
      def v = a.getProperty(d.qualifier)
      if (v == null) return
      if (v instanceof Map) row[d.qualifier] = v.toString().take(2500)
      else if (!(v instanceof Collection)) row[d.qualifier] = v.toString().take(300)
    } catch (Exception ignore) {}
  }
  asc << row
}
out.asc = asc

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
  console.log('\nHAC', data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

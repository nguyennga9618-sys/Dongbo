const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}
(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000, extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' } });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', { form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token }, maxRedirects: 0, failOnStatusCode: false });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]
// Find ALL composed types that have an attribute qualifier containing serialNumber / serialNo / imei
def matches = []
flexibleSearchService.search('SELECT {pk} FROM {ComposedType}').result.each { t ->
  def code = t.code ?: ''
  try {
    typeService.getAttributeDescriptorsForType(t).each { d ->
      def q = (d.qualifier ?: '').toString()
      def ql = q.toLowerCase()
      if (ql == 'serialnumber' || ql == 'serialno' || ql == 'imei' || ql == 'imeinumber' || ql.contains('serialnumber') || ql.contains('deviceserial')) {
        matches << [type: code, attr: q]
      }
    }
  } catch (Exception ignore) {}
}
out.matches = matches

// Also search ExternalService entries for recent AU orders with any param map containing serial
def esHits = []
def eq = new FlexibleSearchQuery('SELECT {pk} FROM {Order} WHERE {code} LIKE ?c ORDER BY {creationtime} DESC')
eq.addQueryParameter('c', 'AU261215%')
eq.setCount(30)
flexibleSearchService.search(eq).result.each { o ->
  (o.entries ?: []).each { e ->
    try {
      def services = null
      try { services = e.getProperty('externalServices') } catch (Exception ignore) {}
      if (!services) try { services = e.getProperty('additionalServices') } catch (Exception ignore) {}
      (services ?: []).each { s ->
        def row = [order: o.code, sku: e.product?.code]
        typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(s.class)).each { d ->
          try {
            def v = s.getProperty(d.qualifier)
            if (v == null) return
            def s2 = v.toString()
            if (d.qualifier.toLowerCase().contains('serial') || d.qualifier.toLowerCase().contains('imei') || d.qualifier.toLowerCase().contains('param') || s2.contains('serial') || s2.contains('IMEI')) {
              row[d.qualifier] = s2.take(250)
            }
          } catch (Exception ignore) {}
        }
        if (row.size() > 2) esHits << row
      }
    } catch (Exception ignore) {}
  }
}
out.esHits = esHits.take(40)

JsonOutput.toJson(out)
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', { headers: { 'X-CSRF-TOKEN': token }, form: { script, scriptType: 'groovy', commit: 'false' }, timeout: 180000 });
  const data = await res.json();
  if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 40).join('\\n')); process.exit(1); }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch(e => { console.error(e); process.exit(1); });

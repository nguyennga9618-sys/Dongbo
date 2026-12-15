const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}
(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36' },
  });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0, failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def q = new FlexibleSearchQuery("SELECT {pk} FROM {Order} WHERE {code}=?c")
q.addQueryParameter('c', 'AU261215-23646344')
def o = flexibleSearchService.search(q).result[0]
def ceAll = []
(o.consignments ?: []).each { c ->
  (c.consignmentEntries ?: []).each { ce ->
    def row = [product: ce.orderEntry?.product?.code]
    typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(ce.class)).each { d ->
      try {
        def v = ce.getProperty(d.qualifier)
        if (v != null) row[d.qualifier] = v.toString().take(200)
      } catch (Exception ignore) {}
    }
    ceAll << row
  }
}

// unique product fields type?
def types = []
flexibleSearchService.search('SELECT {pk} FROM {ComposedType}').result.each { t ->
  def c = t.code ?: ''
  if (c.toLowerCase().contains('unique') || c.toLowerCase().contains('productfield') || c.toLowerCase().contains('serialnumber')) types << c
}

def samples = [:]
types.each { code ->
  try {
    def fs = flexibleSearchService.search('SELECT {pk} FROM {' + code + '}').result.take(5)
    samples[code] = fs.collect { it ->
      def row = [:]
      typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(it.class)).each { d ->
        try {
          def v = it.getProperty(d.qualifier)
          if (v != null) row[d.qualifier] = v.toString().take(150)
        } catch (Exception ignore) {}
      }
      row
    }
  } catch (Exception e) { samples[code] = [[err: e.message.take(100)]] }
}

JsonOutput.toJson([consignmentEntries: ceAll, types: types, samples: samples])
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' }, timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 50).join('\\n')); process.exit(1); }
  console.log(data.executionResult);
  await ctx.dispose();
})();

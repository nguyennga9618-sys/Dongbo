const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/) ||
    html.match(/content="([^"]+)"[^>]*name="_csrf"/);
  if (!m) throw new Error('CSRF not found; title=' + ((html.match(/<title[^>]*>([^<]+)/i) || [])[1] || 'n/a'));
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    },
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
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]

def cfg = []
flexibleSearchService.search("SELECT {pk} FROM {TokoConfigProperty}").result.each { p ->
  def k = (p.key ?: '').toString()
  def kl = k.toLowerCase()
  if ((kl.contains('standalone') || kl.contains('gcic_standalone') || kl.contains('smcstandalone')) &&
      (kl.contains('serial') || kl.contains('order') || kl.contains('pattern') || kl.contains('company') || kl.contains('disable') || kl.contains('valid') || kl.contains('check'))) {
    cfg << [key: k, value: p.value?.toString()]
  }
}
out.cfg = cfg

def orders = ['AU261215-23646344','AU261215-23646093','AU261215-23646275','AU261215-23639323']
def orderDump = []
orders.each { code ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {Order} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  def res = flexibleSearchService.search(q).result
  if (!res) { orderDump << [code: code, missing: true]; return }
  def o = res[0]
  def row = [code: code, status: o.status?.toString()]
  def entries = []
  (o.entries ?: []).each { e ->
    def er = [sku: e.product?.code, qty: e.quantity]
    try {
      typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(e.class)).each { d ->
        def qn = (d.qualifier ?: '').toString()
        def ql = qn.toLowerCase()
        if (ql.contains('serial') || ql.contains('imei') || ql.contains('unique')) {
          try { def v = e.getProperty(qn); if (v != null) er[qn] = v.toString().take(120) } catch (Exception ignore) {}
        }
      }
    } catch (Exception ignore) {}
    entries << er
  }
  row.entries = entries

  def consign = []
  (o.consignments ?: []).each { c ->
    def cr = [code: c.code, status: c.status?.toString()]
    def ces = []
    (c.consignmentEntries ?: []).each { ce ->
      def cer = [product: ce.orderEntry?.product?.code]
      try {
        typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(ce.class)).each { d ->
          try {
            def v = ce.getProperty(d.qualifier)
            if (v == null) return
            if (v instanceof Collection) {
              cer[d.qualifier] = 'col:' + v.size()
              return
            }
            def s = v.toString()
            if (s.length() <= 80) cer[d.qualifier] = s
          } catch (Exception ignore) {}
        }
      } catch (Exception ignore) {}
      ces << cer
    }
    cr.entries = ces
    consign << cr
  }
  row.consignments = consign
  orderDump << row
}
out.orders = orderDump

def types = []
flexibleSearchService.search('SELECT {pk} FROM {ComposedType}').result.each { t ->
  def c = (t.code ?: '').toString()
  def cl = c.toLowerCase()
  if (cl.contains('serial') || cl.contains('uniqueproduct') || cl.contains('productunique') || cl.contains('productfield') || cl == 'imei') types << c
}
out.types = types

def samples = [:]
types.each { code ->
  try {
    def fs = flexibleSearchService.search('SELECT {pk} FROM {' + code + '}').result.take(10)
    samples[code] = fs.collect { it ->
      def row = [:]
      typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(it.class)).each { d ->
        try {
          def v = it.getProperty(d.qualifier)
          if (v != null && !(v instanceof Collection)) row[d.qualifier] = v.toString().take(120)
        } catch (Exception ignore) {}
      }
      row
    }
  } catch (Exception e) { samples[code] = [[err: e.message.take(120)]] }
}
out.samples = samples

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
  const result = data.executionResult;
  fs.writeFileSync(path.join(__dirname, '_scp_serial_hunt.json'), result);
  console.log(result);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

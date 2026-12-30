const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SERIAL = '0A1B2C3D4E5F678'; // 15 alnum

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

  // discover attribute names that can hold serial on UnitSpecificAttributeGroup / ConsignmentEntry / OrderEntry
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]

// unitSpecificAttributeGroups on TV consignment entry
def q = new FlexibleSearchQuery("SELECT {pk} FROM {Order} WHERE {code}=?c")
q.addQueryParameter('c', 'AU261215-23646344')
def o = flexibleSearchService.search(q).result[0]
def groups = []
(o.consignments ?: []).each { c ->
  (c.consignmentEntries ?: []).each { ce ->
    if (ce.orderEntry?.product?.code != 'QA65QN90DAWXXY') return
    def gdump = []
    try {
      (ce.unitSpecificAttributeGroups ?: []).each { g ->
        def gr = [type: g.itemtype?.code ?: g.class.simpleName]
        typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(g.class)).each { d ->
          try {
            def v = g.getProperty(d.qualifier)
            if (v != null && !(v instanceof Collection)) gr[d.qualifier] = v.toString().take(150)
            else if (v instanceof Collection) {
              gr[d.qualifier + 'Count'] = v.size()
              v.take(5).eachWithIndex { it, idx ->
                def ir = [:]
                try {
                  typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(it.class)).each { d2 ->
                    try {
                      def v2 = it.getProperty(d2.qualifier)
                      if (v2 != null && !(v2 instanceof Collection)) ir[d2.qualifier] = v2.toString().take(100)
                    } catch (Exception ignore) {}
                  }
                } catch (Exception ignore) {}
                gr['item'+idx] = ir
              }
            }
          } catch (Exception ignore) {}
        }
        gdump << gr
      }
    } catch (Exception e) { gdump << [err: e.message] }
    groups << [consignment: c.code, groups: gdump]

    // all CE attribute names containing serial/unique/imei even if null
    def attrs = []
    typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(ce.class)).each { d ->
      def qn = d.qualifier ?: ''
      if (qn.toLowerCase().contains('serial') || qn.toLowerCase().contains('imei') || qn.toLowerCase().contains('unique') || qn.toLowerCase().contains('productfield')) {
        def val = null
        try { val = ce.getProperty(qn)?.toString() } catch (Exception ignore) {}
        attrs << [q: qn, v: val]
      }
    }
    groups[-1].serialishAttrs = attrs
  }
}
out.groups = groups

// find types with qualifier serialNumber used by commerce
def typeAttrs = [:]
['ConsignmentEntry','OrderEntry','TokoConsignmentEntry','UniqueItem','ProductSerial','DeviceIdentifier','TokoUnitSpecificAttribute','UnitSpecificAttribute','UnitSpecificAttributeGroup'].each { code ->
  try {
    def t = typeService.getComposedTypeForCode(code)
    def qs = []
    typeService.getAttributeDescriptorsForType(t).each { d ->
      def qn = d.qualifier ?: ''
      if (qn.toLowerCase().contains('serial') || qn.toLowerCase().contains('imei') || qn.toLowerCase().contains('unique') || qn.toLowerCase().contains('value')) qs << qn
    }
    typeAttrs[code] = qs
  } catch (Exception e) { typeAttrs[code] = [err: e.message.take(80)] }
}
out.typeAttrs = typeAttrs

// search any order entry / consignment entry in last 30d with non-null serial-like property via FS if columns exist
def found = []
try {
  def fs = flexibleSearchService.search("SELECT {pk}, {serialNumber} FROM {ConsignmentEntry} WHERE {serialNumber} IS NOT NULL").result.take(10)
  found = fs.collect { it -> [pk: it[0]?.toString(), serial: it[1]?.toString()] }
} catch (Exception e) { found = [[err: e.message.take(120)]] }
out.ceSerialFS = found

try {
  def fs2 = flexibleSearchService.search("SELECT {pk}, {imei} FROM {ConsignmentEntry} WHERE {imei} IS NOT NULL").result.take(10)
  out.ceImeiFS = fs2.collect { it -> [pk: it[0]?.toString(), imei: it[1]?.toString()] }
} catch (Exception e) { out.ceImeiFS = [[err: e.message.take(120)]] }

try {
  def fs3 = flexibleSearchService.search("SELECT {pk}, {serialNumber} FROM {OrderEntry} WHERE {serialNumber} IS NOT NULL").result.take(10)
  out.oeSerialFS = fs3.collect { it -> [pk: it[0]?.toString(), serial: it[1]?.toString()] }
} catch (Exception e) { out.oeSerialFS = [[err: e.message.take(120)]] }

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
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

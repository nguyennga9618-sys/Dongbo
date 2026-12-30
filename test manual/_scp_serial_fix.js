const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function imeiLuhn(base14) {
  const digits = base14.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let d = digits[i];
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return base14 + String((10 - (sum % 10)) % 10);
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  });

  // try a few serial candidates against OCC
  const model = 'QA65QN90DAWXXY';
  const order = 'AU261215-23646344';
  const candidates = [
    '123456789012345',
    imeiLuhn('35693803564380'),
    '0A1B2C3D4E5F678',
    'ABCDEFGHIJKLMNO',
    '000000000000000',
    '111111111111111',
    'R1234567890ABCD',
    // last 14 / first 14 tricks later
  ];

  for (const serial of candidates) {
    const url = `${OCC}/servicesv2/validateSnForExtendedWarranty?code=${encodeURIComponent(serial)}&productCode=${encodeURIComponent(model)}&orderId=${encodeURIComponent(order)}`;
    const r = await ctx.post(url, { data: { code: serial }, failOnStatusCode: false });
    const j = await r.json().catch(() => ({}));
    console.log('OCC', serial, r.status(), j.validity, j.validationKey, j.validationMessage || JSON.stringify(j).slice(0, 120));
  }

  // HAC: find where serial lives + any existing serial-like values on recent AU CE appliance orders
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

// type codes mentioning serial / unique / productinfo / gerp serial
def types = []
flexibleSearchService.search('SELECT {pk} FROM {ComposedType}').result.each { t ->
  def c = (t.code ?: '').toString()
  def cl = c.toLowerCase()
  if (cl.contains('serial') || cl.contains('unique') || cl.contains('productinfo') || cl.contains('deviceid') || cl.contains('imei') || cl.contains('snnumber') || cl.contains('serialno')) types << c
}
out.types = types

// attribute descriptors on ConsignmentEntry / OrderEntry / Consignment containing serial-ish even if FS can't query
def attrs = [:]
['ConsignmentEntry','OrderEntry','Consignment','AbstractOrderEntry','ExternalService'].each { code ->
  try {
    def t = typeService.getComposedTypeForCode(code)
    def list = []
    typeService.getAttributeDescriptorsForType(t).each { d ->
      def q = (d.qualifier ?: '').toString()
      def ql = q.toLowerCase()
      if (ql.contains('serial') || ql.contains('imei') || ql.contains('unique') || ql.contains('productfield') || ql.contains('sn') || ql.contains('gerp')) list << q
    }
    attrs[code] = list
  } catch (Exception e) { attrs[code] = [err: e.message.take(80)] }
}
out.attrs = attrs

// dump ALL non-null properties on OrderEntry for TV line including collections summarized
def q = new FlexibleSearchQuery("SELECT {pk} FROM {Order} WHERE {code}=?c")
q.addQueryParameter('c', 'AU261215-23646344')
def o = flexibleSearchService.search(q).result[0]
def entryDump = []
(o.entries ?: []).each { e ->
  if (!(e.product?.code in ['QA65QN90DAWXXY','P-KT-NM5X72OC'])) return
  def row = [sku: e.product?.code]
  typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(e.class)).each { d ->
    try {
      def v = e.getProperty(d.qualifier)
      if (v == null) return
      if (v instanceof Collection) {
        row[d.qualifier] = 'col:' + v.size()
        if (v && (d.qualifier.toLowerCase().contains('serial') || d.qualifier.toLowerCase().contains('unique') || d.qualifier.toLowerCase().contains('external') || d.qualifier.toLowerCase().contains('service') || d.qualifier.toLowerCase().contains('info') || d.qualifier.toLowerCase().contains('param'))) {
          v.take(3).eachWithIndex { it, idx ->
            def ir = [cls: it.class.simpleName]
            try {
              typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(it.class)).each { d2 ->
                try {
                  def v2 = it.getProperty(d2.qualifier)
                  if (v2 != null && !(v2 instanceof Collection)) ir[d2.qualifier] = v2.toString().take(150)
                } catch (Exception ignore) {}
              }
            } catch (Exception ignore) {}
            row[d.qualifier + '_' + idx] = ir
          }
        }
      } else if (v instanceof Map) {
        row[d.qualifier] = v.toString().take(300)
      } else {
        row[d.qualifier] = v.toString().take(150)
      }
    } catch (Exception ignore) {}
  }
  entryDump << row
}
out.entries = entryDump

// ExternalService on that order
def es = []
(o.entries ?: []).each { e ->
  try {
    def services = e.externalServices ?: e.additionalServices ?: e.services
    (services ?: []).each { s ->
      def row = [entry: e.product?.code, cls: s.class.simpleName]
      typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(s.class)).each { d ->
        try {
          def v = s.getProperty(d.qualifier)
          if (v != null && !(v instanceof Collection)) row[d.qualifier] = v.toString().take(200)
        } catch (Exception ignore) {}
      }
      es << row
    }
  } catch (Exception ignore) {}
}
out.externalOnOrder = es

// search TokoConfig for validateSn / serial validation messages
def cfg = []
flexibleSearchService.search('SELECT {pk} FROM {TokoConfigProperty}').result.each { p ->
  def k = (p.key ?: '').toString().toLowerCase()
  def v = (p.value ?: '').toString()
  if (k.contains('validatesn') || k.contains('serial') && (k.contains('standalone') || k.contains('warranty') || k.contains('pattern') || k.contains('check')) || v.contains('Please input a valid Serial')) {
    cfg << [key: p.key?.toString(), value: v.take(200)]
  }
}
out.cfg = cfg.take(40)

// AddedServiceConfig AU GCIC_STANDALONE full params
def asc = []
flexibleSearchService.search('SELECT {pk} FROM {AddedServiceConfig}').result.each { a ->
  def site = null
  try { site = a.baseStore?.uid ?: a.cmsSite?.uid } catch (Exception ignore) {}
  def provider = null
  try { provider = a.provider?.toString() } catch (Exception ignore) {}
  def st = null
  try { st = a.serviceType?.toString() } catch (Exception ignore) {}
  if (site != 'au') return
  if (!(provider?.contains('STANDALONE') || provider?.contains('GCIC') || st?.contains('WARRANTY') || st?.contains('INSURANCE'))) return
  def row = [site: site, provider: provider, serviceType: st]
  try { row.configParameters = a.configParameters?.toString()?.take(2000) } catch (Exception ignore) {}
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

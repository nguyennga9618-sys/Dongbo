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
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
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

// Full AU GCIC_STANDALONE + STANDALONE_SMC configParameters
def asc = []
flexibleSearchService.search('SELECT {pk} FROM {AddedServiceConfig}').result.each { a ->
  def site = null
  try { site = a.baseStore?.uid ?: a.cmsSite?.uid } catch (Exception ignore) {}
  if (site != 'au') return
  def provider = null; def st = null
  try { provider = a.provider?.toString() } catch (Exception ignore) {}
  try { st = a.serviceType?.toString() } catch (Exception ignore) {}
  if (!(provider in ['GCIC_STANDALONE','STANDALONE_SMC'] || (st == 'WARRANTY' && provider?.contains('GCIC')))) return
  def row = [pk: a.pk?.toString(), provider: provider, serviceType: st]
  try { row.configParameters = a.configParameters?.toString() } catch (Exception e) { row.err = e.message }
  asc << row
}
out.asc = asc

// Search any item type attribute values looking like 15-char serials linked to this order via FlexibleSearch on known tables
def orderCode = 'AU261215-23646344'
def q = new FlexibleSearchQuery('SELECT {pk} FROM {Order} WHERE {code}=?c')
q.addQueryParameter('c', orderCode)
def o = flexibleSearchService.search(q).result[0]

// Try common property names via reflection getProperty on entries/consignments
def hits = []
def checkObj = { obj, path ->
  if (obj == null) return
  try {
    typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(obj.class)).each { d ->
      def qn = d.qualifier ?: ''
      try {
        def v = obj.getProperty(qn)
        if (v == null) return
        def s = v.toString()
        if (qn.toLowerCase().contains('serial') || qn.toLowerCase().contains('imei') || (s ==~ /^[A-Za-z0-9]{11,15}$/ && !(qn in ['code','pk','status','quantity','gerpBillingNr','gerpDOItemNr','secondGI','gerpSalesOrderReqDate','creationtime','modifiedtime']))) {
          hits << [path: path + '.' + qn, value: s.take(80)]
        }
      } catch (Exception ignore) {}
    }
  } catch (Exception ignore) {}
}
(o.entries ?: []).each { e ->
  checkObj(e, 'entry:' + e.product?.code)
  try { (e.externalServices ?: []).each { s -> checkObj(s, 'ext:' + e.product?.code) } } catch (Exception ignore) {}
  try { (e.additionalServices ?: []).each { s -> checkObj(s, 'add:' + e.product?.code) } } catch (Exception ignore) {}
}
(o.consignments ?: []).each { c ->
  checkObj(c, 'cons:' + c.code)
  (c.consignmentEntries ?: []).each { ce ->
    checkObj(ce, 'ce:' + ce.orderEntry?.product?.code)
    try { (ce.unitSpecificAttributeGroups ?: []).eachWithIndex { g, gi ->
      checkObj(g, 'usag:' + gi)
      try {
        // attributes inside group
        def vals = g.attributes ?: g.unitSpecificAttributes ?: g.entries ?: g.values
        (vals ?: []).eachWithIndex { a, ai -> checkObj(a, 'usag:' + gi + ':a' + ai) }
      } catch (Exception ignore) {}
    } } catch (Exception e) { hits << [path: 'usag.err', value: e.message.take(100)] }
  }
}
out.hits = hits

// Find bean method names? skip
// Look for ProductReference / WarrantyCertificate / TokoWarranty with serial
def moreTypes = []
['TokoWarranty','WarrantyCertificate','WarrantyInfo','GCICWarranty','SerialNumber','ProductUniqueId','UniqueProductField','TokoUniqueProductField','ConsignmentEntryProductInfo','ProductConfiguration','ProductFeature'].each { code ->
  try {
    def t = typeService.getComposedTypeForCode(code)
    moreTypes << code
    def sample = flexibleSearchService.search('SELECT {pk} FROM {' + code + '}').result.take(3)
    out['sample_'+code] = sample.collect { it ->
      def row = [:]
      typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(it.class)).each { d ->
        try {
          def v = it.getProperty(d.qualifier)
          if (v != null && !(v instanceof Collection)) row[d.qualifier] = v.toString().take(100)
        } catch (Exception ignore) {}
      }
      row
    }
  } catch (Exception e) { moreTypes << code + ':missing' }
}
out.moreTypes = moreTypes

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

const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PROD = 'https://api.shop.samsung.com/tokocommercewebservices/v2/au';
const STG = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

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
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  // Pull PROD summaries for modes we care about
  const cart = await (await ctx.post(`${PROD}/users/anonymous/carts?fields=code`)).json();
  await ctx.post(`${PROD}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: 'QA98QN90FAWXXY' }, quantity: 1 },
  });
  // also try add more TVs for wallmount modes
  for (const sku of ['QA75QN900FWXXY', 'QA85QN80HAWXXY']) {
    await ctx.post(`${PROD}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
  }
  const prodDm = await (
    await ctx.get(`${PROD}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=2000`)
  ).json();
  const prodModes = {};
  for (const g of prodDm.deliveryGroups || []) {
    for (const m of g.deliveryModes || []) {
      if (m.summary || m.linkText) {
        prodModes[m.code] = {
          linkText: m.linkText,
          summary: m.summary || null,
          allDocuments: m.allDocuments || [],
        };
      }
    }
  }
  console.log('PROD modes', Object.keys(prodModes));

  // HAC: what attribute backs summary? allDocuments type?
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/scripting')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def out = [:]
def t = typeService.getComposedTypeForCode('ZoneDeliveryMode')
out.hasSummaryAttr = (t.declaredattributedescriptors + t.inheritedattributedescriptors)*.qualifier.contains('summary')
out.allAttrsWithSummary = (t.declaredattributedescriptors + t.inheritedattributedescriptors)
  .collect{it.qualifier}.unique().findAll{ it.toLowerCase().contains('summ') || it.toLowerCase().contains('document') || it=='description' || it=='longDescription' || it=='emailContent' }

def codes = ['au-home-appliance-installation','au-wallmount-small-tv-nsw','standard-au-road-CE','au-desktop-installation','au-CE-fixed-date-delivery']
out.modes = []
codes.each { code ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {ZoneDeliveryMode} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  def pk = flexibleSearchService.search(q).result.find()
  if (!pk) { out.modes << [code:code, missing:true]; return }
  def dm = modelService.get(pk)
  def row = [code: code]
  ['summary','description','longDescription','linkText','emailContent','messageToCustomer'].each { a ->
    try {
      def v = dm.getProperty(a)
      row[a] = v == null ? null : (v instanceof String ? [len: v.length(), preview: v.take(120)] : v.toString().take(80))
    } catch (Exception e) { row[a] = 'NOATTR' }
  }
  try {
    def docs = dm.allDocuments
    row.allDocumentsCount = docs?.size() ?: 0
    row.allDocuments = docs?.collect { d ->
      def m = [:]
      try { m.type = d.itemtype?.code ?: d.getClass().simpleName } catch (Exception e1) { m.type = d.getClass().simpleName }
      ['code','name','url','URL','downloadURL','realFileName','mime','location','description','content','htmlContent','text'].each { f ->
        try {
          def v = d.getProperty(f)
          if (v != null) m[f] = v.toString().take(100)
        } catch (Exception e2) {
          try { def v = d."\$f"; if (v != null) m[f] = v.toString().take(100) } catch (Exception e3) {}
        }
      }
      // MediaModel fields
      try { if (d.media) { m.mediaCode = d.media.code; m.mediaUrl = d.media.URL } } catch (Exception e1) {}
      m.str = d.toString().take(100)
      m
    }
  } catch (Exception e) { row.allDocumentsErr = e.message?.take(150) }

  // Attribute descriptor for allDocuments
  try {
    def ad = t.getAttributeDescriptor('allDocuments')
    row.allDocumentsAttrType = ad?.attributeType?.code
    row.allDocumentsLocalized = ad?.localized
  } catch (Exception e) { row.allDocumentsAttrErr = e.message?.take(80) }

  out.modes << row
}

// Find Document / CMS type used elsewhere with content
try {
  def dq = new FlexibleSearchQuery("""
SELECT {d.code} FROM {Document AS d}
""")
  dq.resultClassList = [String.class]
  dq.count = 5
  out.docSample = flexibleSearchService.search(dq).result
} catch (Exception e) { out.docSampleErr = e.message?.take(120) }

['TokoDocument','DeliveryModeDocument','Document','Media','CMSParagraphComponent','CMSLinkComponent'].each { tn ->
  try {
    def ct = typeService.getComposedTypeForCode(tn)
    out['type_'+tn] = true
    out['attrs_'+tn] = (ct.declaredattributedescriptors)*.qualifier.findAll{
      def n=it.toLowerCase(); n.contains('content')||n.contains('html')||n.contains('text')||n.contains('url')||n.contains('media')||n.contains('code')||n.contains('name')
    }
  } catch (Exception e) { out['type_'+tn] = false }
}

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
  } else {
    console.log('HAC', data.executionResult);
  }

  fs.writeFileSync(
    path.join(__dirname, '_au_prod_summaries.json'),
    JSON.stringify(prodModes, null, 2)
  );
  console.log(
    'PROD summary lens',
    Object.fromEntries(Object.entries(prodModes).map(([k, v]) => [k, (v.summary || '').length]))
  );

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

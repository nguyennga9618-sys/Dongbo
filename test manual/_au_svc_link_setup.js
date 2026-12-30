const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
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
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  const login = await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  if (login.status() !== 302 || (login.headers().location || '').includes('login_error')) {
    throw new Error('login fail');
  }
  token = csrf(await (await ctx.get(HAC + '/console/scripting')).text());

  // Inspect DeliveryService attrs + current values for TV services
  const inspect = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def out = [:]
def t = typeService.getComposedTypeForCode('DeliveryService')
out.attrs = (t.declaredattributedescriptors + t.inheritedattributedescriptors)
  .collect{it.qualifier}.unique().sort()
out.infoAttrs = out.attrs.findAll {
  def n = it.toLowerCase()
  n.contains('link') || n.contains('info') || n.contains('document') || n.contains('desc') ||
  n.contains('html') || n.contains('content') || n.contains('media') || n.contains('popup') ||
  n.contains('url') || n.contains('term')
}

def codes = [
  'au-installation-premium-wall-mount-medium-tv',
  'nbd_basic_intstallation',
  'saturday_installation',
  'au-appliances-removal-standard-installation',
  'au-standard-install',
  'au-test-delivery-service'
]
out.services = []
codes.each { code ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {DeliveryService} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  def pk = flexibleSearchService.search(q).result.find()
  if (!pk) { out.services << [code: code, missing: true]; return }
  def s = modelService.get(pk)
  def row = [code: code, pk: pk.toString()]
  out.infoAttrs.each { a ->
    try {
      def v = s.getProperty(a)
      if (v == null) row[a] = null
      else if (v instanceof String) row[a] = [len: v.length(), preview: v.take(200)]
      else if (v instanceof Collection) {
        row[a] = v.collect { x ->
          try { x.code } catch (Exception e1) { x?.toString()?.take(80) }
        }
      }
      else if (v instanceof Map) row[a] = v.collectEntries { k,val -> [(k?.toString()): val?.toString()?.take(120)] }
      else row[a] = [class: v.getClass().simpleName, str: v.toString().take(150)]
    } catch (Exception e) { row[a] = 'ERR ' + e.message?.take(80) }
  }
  try { row.name = s.name } catch (Exception e) {}
  try { row.checkoutName = s.checkoutName } catch (Exception e) {}
  out.services << row
}

def mq = new FlexibleSearchQuery("SELECT {pk} FROM {ZoneDeliveryMode} WHERE {code}=?c")
mq.addQueryParameter('c', 'au-home-appliance-installation')
mq.resultClassList = [PK.class]
def mpk = flexibleSearchService.search(mq).result.find()
if (mpk) {
  def dm = modelService.get(mpk)
  out.modeServices = dm.deliveryServices?.collect { it.code }
  out.modeLinkText = dm.linkText
  try {
    out.modeAllDocuments = dm.allDocuments?.collect { d ->
      try { d.code } catch (Exception e1) { d?.toString()?.take(60) }
    }
  } catch (Exception e) { out.modeAllDocumentsErr = e.message?.take(80) }
}

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script: inspect, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

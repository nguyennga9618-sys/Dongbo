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
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: {
      commit: 'false',
      scriptType: 'groovy',
      script: `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]

// Sample TradeinDevice attrs
def rows = flexibleSearchService.search(new FlexibleSearchQuery("SELECT {pk} FROM {TradeinDevice}")).result
out.count = rows.size()
def sampleRows = rows.take(3)
out.samples = []
sampleRows.each { d ->
  try {
    out.samples << [
      pk: d.pk.toString(),
      mainProduct: (d.mainProduct ?: null)?.code?.toString(),
      deviceType: (d.deviceType ?: null)?.code?.toString(),
      active: d.active?.toString(),
      startDate: d.startDate?.toString(),
      endDate: d.endDate?.toString(),
      code: d.code?.toString()
    ]
  } catch (Exception e) { out.samples << [err: e.message?.take(100)] }
}

// Check S26 and A57 main product entries
out.s26Rows = rows.findAll { (it.mainProduct?.code ?: '') == 'SM-S948BZKAATS' }.collect { d ->
  [dt: (d.deviceType ?: null)?.code?.toString(), active: d.active?.toString(), end: d.endDate?.toString()]
}
out.a57Rows = rows.findAll { (it.mainProduct?.code ?: '').contains('A576') }.collect { d ->
  [main: d.mainProduct?.code, dt: (d.deviceType ?: null)?.code?.toString(), active: d.active?.toString(), end: d.endDate?.toString()]
}

// Check product T-SAMSUNG_SM-A525F_128 etc. structure - what type is it?
def probePk = flexibleSearchService.search(new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code} = 'T_SAMSUNG_SM-A525F_128'")).result[0]
if (probePk) {
  def p = modelService.get(probePk)
  out.tradeDeviceProduct = [code: p.code, type: p.itemtype?.code?.toString(), active: p.approvalStatus?.code?.toString()]
  out.tradeDeviceProductRefs = []
  def refq = new FlexibleSearchQuery("""
    SELECT {r.pk}, {t.code}, {tp.code}, {tp.itemtype}
    FROM {ProductReference AS r JOIN ProductReferenceTypeEnum AS t ON {r.referenceType}={t.pk} JOIN Product AS tp ON {r.target}={tp.pk}}
    WHERE {r.source}=?s
  """)
  refq.addQueryParameter('s', probePk)
  refq.setResultClassList([String.class, String.class, String.class, String.class])
  out.tradeDeviceProductRefs = flexibleSearchService.search(refq).result.collect {
    [type: it[0]?.toString()?.take(40), target: it[1]?.toString()?.take(60)]
  }
}

JsonOutput.toJson(out)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  console.log(JSON.stringify(JSON.parse(data.executionResult || '{}'), null, 2));
})().catch((e) => { console.error(e); process.exit(1); });

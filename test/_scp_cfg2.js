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
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0, failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
  const script = `
import groovy.json.JsonOutput
def rows = []
flexibleSearchService.search("SELECT {pk} FROM {TokoConfigProperty}").result.each { p ->
  def k = (p.key ?: '').toString()
  def kl = k.toLowerCase()
  if (kl.contains('ordernopattern') || kl.contains('ordernopattern') || kl.contains('standaloneorderno') || kl.contains('smcstandaloneorder') || (kl.contains('standalone') && kl.contains('order') && kl.contains('pattern')) || kl.contains('serialnopattern') || kl.contains('imeiserial')) {
    rows << [key: k, value: p.value?.toString()]
  }
}
// also AddedServiceConfig live params
def asc = []
try {
  flexibleSearchService.search("SELECT {pk} FROM {AddedServiceConfig}").result.each { a ->
    def row = [:]
    try { row.code = a.code?.toString() } catch (Exception ignore) {}
    try { row.site = a.baseStore?.uid ?: a.cmsSite?.uid ?: a.site?.uid } catch (Exception ignore) {}
    try {
      typeService.getAttributeDescriptorsForType(typeService.getComposedTypeForClass(a.class)).each { d ->
        def q = d.qualifier ?: ''
        if (q.toLowerCase().contains('param') || q.toLowerCase().contains('config') || q == 'serviceType' || q == 'provider') {
          try {
            def v = a.getProperty(q)
            if (v != null && !(v instanceof Collection)) row[q] = v.toString().take(500)
            else if (v instanceof Map) row[q] = v.toString().take(800)
          } catch (Exception ignore) {}
        }
      }
    } catch (Exception ignore) {}
    if ((row.toString().toLowerCase().contains('standalone') || row.toString().toLowerCase().contains('gcic')) && (row.site?.toString()?.contains('au') || row.code?.toString()?.toLowerCase()?.contains('au') || true)) {
      if (row.toString().toLowerCase().contains('standalone') || row.toString().toLowerCase().contains('smc')) asc << row
    }
  }
} catch (Exception e) { asc << [err: e.message] }
JsonOutput.toJson([patterns: rows, addedServiceConfigs: asc.take(20)])
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 120000,
  });
  const data = await res.json();
  if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 30).join('\\n')); process.exit(1); }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch(e => { console.error(e); process.exit(1); });

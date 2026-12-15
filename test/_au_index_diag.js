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
    const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
    let token = csrf(await (await ctx.get(HAC + '/login')).text());
    await ctx.post(HAC + '/j_spring_security_check', {
        form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
        maxRedirects: 0, failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const script = `
import groovy.json.JsonOutput
def cfg = configurationService.configuration
def keys = []
cfg.keys.each { k ->
  def s = k.toString()
  if (s.toLowerCase().contains('solr')) keys << s
}
def vals = [:]
keys.sort().each { k ->
  try {
    def v = cfg.getString(k)
    if (v && !(k.toLowerCase().contains('password') || k.toLowerCase().contains('secret'))) vals[k] = v.take(300)
  } catch (Exception ignore) {}
}
JsonOutput.toJson([keys: keys.sort(), vals: vals])
`;
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'false' }, timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 40).join('\\n')); process.exit(1); }
    console.log(data.executionResult);
    await ctx.dispose();
})();

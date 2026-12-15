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
def chain = []
try {
  def cfg = facetSearchConfigService.getConfiguration('auIndex')
  indexerService.performFullIndex(cfg)
  chain << [ok: true]
} catch (Throwable e) {
  def c = e
  def n = 0
  while (c != null && n < 12) {
    chain << [cls: c.getClass().name, msg: (c.message ?: '').take(1500)]
    c = c.cause
    n++
  }
}
JsonOutput.toJson(chain)
`;
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'true' }, timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 40).join('\\n')); process.exit(1); }
    console.log(data.executionResult);
    await ctx.dispose();
})();

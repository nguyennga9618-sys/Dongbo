const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def rel = { String query, int n=1 ->
    def rq = new FlexibleSearchQuery(query)
    rq.setResultClassList([String.class] * n)
    try { return flexibleSearchService.search(rq).result } catch (Exception e) { return ['ERR:'+e.message.take(180)] }
}
JsonOutput.toJson([
    drools: rel("SELECT {code},{active},{currentVersion} FROM {DroolsRule} WHERE {code} LIKE '%AU_141226%'", 3),
    drools2: rel("SELECT {r.code},{r.active} FROM {DroolsRule AS r} WHERE {r.kieBase} IS NOT NULL AND {r.code} LIKE '%141226%'", 2),
    engine: rel("SELECT {code},{active} FROM {AbstractRuleEngineRule} WHERE {code} LIKE '%AU_141226%'", 2)
])
`;
function csrf(html) {
    const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/);
    if (!m) throw new Error('CSRF not found');
    return m[1];
}
(async () => {
    const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 120000 });
    let token = csrf(await (await ctx.get(HAC + '/login')).text());
    const login = await ctx.post(HAC + '/j_spring_security_check', {
        form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
        maxRedirects: 0, failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'false' }, timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 12).join('\\n')); process.exit(1); }
    console.log(data.executionResult);
    await ctx.dispose();
})();

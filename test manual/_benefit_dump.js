const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def rel = { String query, int n=1 ->
    def rq = new FlexibleSearchQuery(query)
    rq.setResultClassList([String.class] * n)
    flexibleSearchService.search(rq).result
}

import de.hybris.platform.core.PK
def benefit = enumerationService.getEnumerationValue('ExternalServiceType', 'BENEFIT')
def out = [updated: []]
def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code} = 'SM-A576BZVOATS'")
q.setResultClassList([PK.class])
flexibleSearchService.search(q).result.each { pk ->
    def p = modelService.get(pk)
    def cat = p.catalogVersion?.catalog?.id?.toString()
    def ver = p.catalogVersion?.version?.toString()
    if (cat != 'auProductCatalog') return
    def types = new ArrayList(p.externalServiceTypes ?: [])
    def before = types.collect { it.code?.toString() }
    if (!types.any { it.code == 'BENEFIT' }) types.add(benefit)
    p.externalServiceTypes = types
    modelService.save(p)
    modelService.refresh(p)
    out.updated << [
        pk: pk.toString(),
        catalog: cat,
        version: ver,
        before: before,
        after: (p.externalServiceTypes ?: []).collect { it.code?.toString() }
    ]
}
JsonOutput.toJson(out)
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
    if (login.status() !== 302 || (login.headers()['location'] || '').includes('login_error')) throw new Error('login fail ' + login.status());
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'true' }, timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 12).join('\\n')); process.exit(1); }
    console.log(data.executionResult);
    await ctx.dispose();
})();

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
if (!PASS) throw new Error('AUTOMATION_REG_SMA_PASSWORD missing');

const script = `
import groovy.json.JsonOutput
import de.hybris.platform.core.PK

def p = modelService.get(PK.parse('9358490599422'))
JsonOutput.toJson([
    emailAddress: p.emailAddress?.toString(),
    product: p.product?.code?.toString(),
    language: p.language?.isocode?.toString(),
    site: p.site?.uid?.toString(),
    store: p.store?.uid?.toString(),
    subType: p.stockAlertSubscriptionType?.code?.toString(),
    skipNow: p.skipNow?.toString()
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
    if (login.status() !== 302 || (login.headers()['location'] || '').includes('login_error')) throw new Error('login fail ' + login.status());
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'false' },
        timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
        console.error(data.stacktraceText.split('\\n').slice(0, 20).join('\\n'));
        process.exit(1);
    }
    console.log(data.executionResult);
    await ctx.dispose();
})();

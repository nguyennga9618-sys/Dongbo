const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const USER = 'Automation_Reg';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
if (!PASS) throw new Error('AUTOMATION_REG_SMA_PASSWORD missing');

const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def rel = { String query, int n=1 ->
    def rq = new FlexibleSearchQuery(query)
    rq.setResultClassList([String.class] * n)
    flexibleSearchService.search(rq).result
}
def dump = { String code ->
    rel("SELECT {code},{benefitProducts},{flag},{ctaType},{offerText},{title},{showOnPDP},{showOnPLP},{showOnCart},{imageURL},{media},{type} FROM {ProductBenefit} WHERE {code} = '" + code + "'", 12)
}
JsonOutput.toJson([
    mine: dump('AU_Benefit_131226'),
    other: dump('AU_89RC1_HGE-9365_64_1'),
    other2: dump('AU_HGE-11008_02'),
    types: rel("SELECT {pk},{code} FROM {ProductBenefitType}", 2)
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
        form: { j_username: USER, j_password: PASS, _csrf: token },
        maxRedirects: 0,
        failOnStatusCode: false,
    });
    const loc = login.headers()['location'] || '';
    if (login.status() !== 302 || loc.includes('login_error')) {
        throw new Error('HAC login failed ' + login.status() + ' ' + loc);
    }
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'false' },
        timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
        console.error(data.stacktraceText.split('\n').slice(0, 8).join('\n'));
        process.exit(1);
    }
    console.log(data.executionResult);
    await ctx.dispose();
})();

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
if (!PASS) throw new Error('AUTOMATION_REG_SMA_PASSWORD missing');

const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def rel = { String query, int n=1 ->
    def rq = new FlexibleSearchQuery(query)
    rq.setResultClassList([String.class] * n)
    try { return flexibleSearchService.search(rq).result }
    catch (Exception e) { return ['ERR:' + e.message.take(200)] }
}

def val = { String key ->
    rel("SELECT {key},{value} FROM {TokoConfigProperty} WHERE {key}='" + key + "'", 2)
}

def emailKeys = rel("SELECT {key},{value} FROM {TokoConfigProperty} WHERE {key} LIKE 'toko.email%' AND ({key} LIKE '%url%' OR {key} LIKE '%lang%' OR {key} LIKE '%mapping%' OR {key} LIKE '%stock%')", 2)
def au = baseSiteService.getBaseSiteForUID('au')
def locale = null
try { locale = au.locale?.toString() } catch (Exception e) { locale = e.message }

JsonOutput.toJson([
    locale: locale,
    aemLang: val('toko.dotcomcms.auProductCatalog.aem5.languages'),
    dotcomLang: val('toko.dotcomcms.auProductCatalog.dotcom.languages'),
    jpAem: val('toko.dotcomcms.jpProductCatalog.aem5.languages'),
    emailKeys: emailKeys,
    shoptarget: val('website.shoptarget'),
    auShop: val('website.au.shoptarget')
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

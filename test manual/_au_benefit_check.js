const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const USER = 'Automation_Reg';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
if (!PASS) throw new Error('AUTOMATION_REG_SMA_PASSWORD missing');

const script = `
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def rel = { String query, int n=1 ->
    def rq = new FlexibleSearchQuery(query)
    rq.setResultClassList([String.class] * n)
    try { return flexibleSearchService.search(rq).result }
    catch (Exception e) { return ['ERR:' + e.message.take(180)] }
}

def propsOf = { String pkStr ->
    def b = modelService.get(PK.parse(pkStr))
    def names = ['sites','site','cmsSites','baseStores','baseStore','groups','productBenefitGroups','promotions','promotionSourceRules','productBenefitForPromoRules','benefitDetails','categories','approvalStatus','status','active','enabled','published','flag','ctaType','title','type','showOnPDP','showOnPLP','showOnCart']
    def out = [code: b.code?.toString()]
    names.each { n ->
        try {
            def v = b.getProperty(n)
            if (v == null) { out[n] = null; return }
            if (v instanceof Collection) out[n] = v.collect { it?.uid?.toString() ?: it?.code?.toString() ?: it?.pk?.toString() ?: it.toString() }
            else out[n] = v?.uid?.toString() ?: v?.code?.toString() ?: v.toString()
        } catch (Exception e) { out[n] = 'NO' }
    }
    out
}

JsonOutput.toJson([
    props141: propsOf('8801958570945'),
    props131: propsOf('8801958538177'),
    rules141: rel("SELECT {code},{uuid},{status} FROM {PromotionSourceRule} WHERE {code} LIKE '%141226%' OR {code} LIKE '%Benefit_141226%'", 3),
    rulesBenefit: rel("SELECT {code},{status} FROM {PromotionSourceRule} WHERE {code} LIKE '%AU_Benefit%'", 2),
    actions141: rel("SELECT {pk} FROM {ProductBenefitAction} WHERE {code} LIKE '%141226%'", 1),
    extBenefit: rel("SELECT {pk},{code} FROM {ExternalServiceBenefit} WHERE {code} LIKE '%141226%'", 2),
    sites141: rel("SELECT {s.uid} FROM {ProductBenefit2SiteRel AS r JOIN CMSSite AS s ON {r.target}={s.pk}} WHERE {r.source}=8801958570945", 1),
    hist141: rel("SELECT {pk} FROM {ProductBenefitApprovalHistory} WHERE {code} LIKE '%141226%'", 1)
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
        console.error(data.stacktraceText.split('\n').slice(0, 20).join('\n'));
        process.exit(1);
    }
    console.log(data.executionResult);
    const skus = ['SM-S931BZKFATS', 'SM-S936BZKAATS', 'SM-A576BZVOATS', 'SM-A576BDBIATS', 'SM-R420NZKAASA'];
    const occUrls = [];
    for (const sku of skus) {
        occUrls.push('https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/' + sku + '/offers?fields=FULL');
        occUrls.push('https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/' + sku + '/offers?getAllOffers=true&fields=FULL');
    }
    occUrls.push('https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/offers?getAllOffers=true&productCode=SM-S931BZKFATS');
    for (const u of occUrls) {
        try {
            const r = await ctx.get(u, { timeout: 60000, failOnStatusCode: false });
            const t = await r.text();
            const d = JSON.parse(t);
            const benefits = d.benefits || d.productBenefits || [];
            const codes = Array.isArray(benefits) ? benefits.map(b => b.code || b.title || JSON.stringify(b).slice(0, 80)) : benefits;
            console.log('\\nOCC', r.status(), u.replace('https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/', ''));
            console.log('benefitCount', Array.isArray(benefits) ? benefits.length : typeof benefits, 'codes', JSON.stringify(codes).slice(0, 500));
            if (d.errors) console.log('errors', JSON.stringify(d.errors).slice(0, 400));
        } catch (e) {
            console.log('\\nOCC FAIL', u, e.message);
        }
    }
    const aemUrls = [
        'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKFATS',
        'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S936BZKAATS',
    ];
    for (const u of aemUrls) {
        try {
            const r = await ctx.get(u, { timeout: 60000, failOnStatusCode: false });
            const t = await r.text();
            const hits = [];
            for (const s of ['AU_Benefit_141226', 'AU_Benefit_131226', 'AU2', 'ADD_ON_BENEFIT', 'productBenefits']) {
                if (t.includes(s)) hits.push(s);
            }
            console.log('\\nAEM', r.status(), u, 'hits', hits.join(',') || '(none)');
        } catch (e) {
            console.log('\\nAEM FAIL', u, e.message);
        }
    }
    await ctx.dispose();
})();

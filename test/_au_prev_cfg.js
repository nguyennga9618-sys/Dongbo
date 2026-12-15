const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const script = `
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def rel = { String query, int n=1 ->
    def rq = new FlexibleSearchQuery(query)
    rq.setResultClassList([String.class] * n)
    try { return flexibleSearchService.search(rq).result } catch (Exception e) { return ['ERR:'+e.message.take(160)] }
}

def loadBenefit = { String code ->
    def rq = new FlexibleSearchQuery("SELECT {pk} FROM {ProductBenefit} WHERE {code}='" + code + "'")
    rq.setResultClassList([PK.class])
    flexibleSearchService.search(rq).result.collect { pk ->
        def b = modelService.get(pk)
        [
            code: b.code?.toString(),
            type: b.type?.code?.toString(),
            flag: b.flag?.toString(),
            title: b.title?.toString(),
            showOnPDP: b.showOnPDP?.toString(),
            showOnPLP: b.showOnPLP?.toString(),
            showOnCart: b.showOnCart?.toString(),
            products: b.benefitProducts?.toString(),
            promoRules: (b.promotionSourceRules ?: []).collect { it.code + ' v' + it.version + ' ' + it.status?.code }
        ]
    }
}

def loadRule = { String code ->
    def q = new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {code}='" + code + "'")
    flexibleSearchService.search(q).result.toList().sort { it.version }.findAll { it.status?.code == 'PUBLISHED' || it.version == 0 }.collect { r ->
        def cond = r.conditions ?: ''
        def m = (cond =~ /([A-Z]{2}-[A-Z0-9]+)::auProductCatalog/)
        def products = []
        while (m.find()) products << m.group(1)
        [
            code: r.code,
            version: r.version,
            status: r.status?.code?.toString(),
            actions: r.actions?.toString()?.take(220),
            products: products.unique(),
            condHasS931: cond.contains('SM-S931'),
            condHasR420: cond.contains('SM-R420')
        ]
    }
}

def dumpPub = { String code ->
    def q = new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {code}='" + code + "'")
    def rows = flexibleSearchService.search(q).result.toList().sort { it.version }
    def r = rows.reverse().find { it.status?.code == 'PUBLISHED' } ?: rows.last()
    if (!r) return null
    def cond = r.conditions ?: ''
    def act = r.actions ?: ''
    [
        code: r.code,
        version: r.version,
        status: r.status?.code?.toString(),
        actionIds: (act =~ /definitionId":"([^"]+)/).collect { it[1] }.unique(),
        partner: (act.contains('partner') || cond.contains('partner') || act.contains('y_partner')),
        condHead: cond.take(400)
    ]
}

JsonOutput.toJson([
    b131: loadBenefit('AU_Benefit_131226'),
    lastMbo: [
        dumpPub('AU_BS_2026_MBO_Promotion_89RC1'),
        dumpPub('AU_BS_2025_MBO_Promotion_Jul_29'),
        dumpPub('AU_BS_2025_MBO_Promotion_Aug_28_85RC1_Ngoc'),
        dumpPub('AU_BS_Sep03_order_threshold_percentage_discount_products_MBObenefit'),
        dumpPub('AUTO_AU_BS_MBO_Promotion')
    ]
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
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 16).join('\\n')); process.exit(1); }
    console.log(data.executionResult);
    await ctx.dispose();
})();

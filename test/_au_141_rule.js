const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const script = `
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def q = new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {code} = 'AU_141226_percentage_discount_on_product'")
def versions = flexibleSearchService.search(q).result.toList().sort { it.version }.collect { r ->
    def benefits = []
    try { benefits = (r.productBenefitForPromoRules ?: []).collect { it.code?.toString() + '/' + it.type?.code?.toString() } } catch (Exception e) { benefits = [e.message.take(80)] }
    [
        pk: r.pk.toString(),
        version: r.version,
        status: r.status?.code?.toString(),
        start: r.startDate?.toInstant()?.toString(),
        end: r.endDate?.toInstant()?.toString(),
        ruleGroup: r.ruleGroup?.code?.toString(),
        conditions: r.conditions?.toString()?.take(1500),
        actions: r.actions?.toString()?.take(800),
        productBenefitForPromoRules: benefits
    ]
}
def bq = new FlexibleSearchQuery("SELECT {pk} FROM {ProductBenefit} WHERE {code}='AU_Benefit_141226'")
bq.setResultClassList([PK.class])
def b141 = flexibleSearchService.search(bq).result.collect { pk ->
    def b = modelService.get(pk)
    [
        type: b.type?.code?.toString(),
        flag: b.flag?.toString(),
        showOnPDP: b.showOnPDP?.toString(),
        showOnPLP: b.showOnPLP?.toString(),
        showOnCart: b.showOnCart?.toString(),
        products: b.benefitProducts?.toString(),
        promoRules: (b.promotionSourceRules ?: []).collect { it.code + ' v' + it.version + ' ' + it.status?.code }
    ]
}
JsonOutput.toJson([versions: versions, b141: b141])
`;
function csrf(html) {
    const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/);
    if (!m) throw new Error('CSRF not found');
    return m[1];
}
(async () => {
    const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 60000 });
    let token = csrf(await (await ctx.get(HAC + '/login')).text());
    const login = await ctx.post(HAC + '/j_spring_security_check', {
        form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
        maxRedirects: 0, failOnStatusCode: false,
    });
    if (login.status() !== 302 || (login.headers()['location'] || '').includes('login_error')) throw new Error('login fail');
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'false' }, timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 12).join('\\n')); process.exit(1); }
    console.log(data.executionResult);

    const occ = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
    const sku = 'SM-S931BZKFATS';
    const offers = await (await ctx.get(occ + '/products/' + sku + '/offers?fields=FULL', { timeout: 60000 })).json();
    console.log('OFFERS_BENEFITS', JSON.stringify((offers.benefits || []).map(b => b.code)));
    console.log('OFFERS_PROMOS', JSON.stringify((offers.potentialPromotions || []).map(p => ({ code: p.code, description: p.description, promotionType: p.promotionType })).slice(0, 20)));

    const cart = await (await ctx.post(occ + '/users/anonymous/carts?fields=FULL', { timeout: 60000, failOnStatusCode: false })).json();
    const guid = cart.guid;
    const add = await ctx.post(occ + '/users/anonymous/carts/' + guid + '/entries?fields=FULL', {
        headers: { 'Content-Type': 'application/json' },
        data: { product: { code: sku }, quantity: 1 },
        timeout: 60000, failOnStatusCode: false,
    });
    const added = await add.json();
    const cart2 = await (await ctx.get(occ + '/users/anonymous/carts/' + guid + '?fields=FULL', { timeout: 60000, failOnStatusCode: false })).json();
    const entries = cart2.entries || [];
    console.log('CART_ADD', add.status(), added.statusCode, added.errors);
    console.log('CART_TOTAL', cart2.totalPrice, cart2.subTotal);
    console.log('CART_PROMOS', JSON.stringify((cart2.appliedOrderPromotions || []).concat(cart2.appliedProductPromotions || []).concat(cart2.potentialOrderPromotions || []).concat(cart2.potentialProductPromotions || [])).slice(0, 2000));
    console.log('CART_ENTRY_PROMOS', JSON.stringify(entries.map(e => ({
        sku: e.product?.code,
        price: e.basePrice, total: e.totalPrice,
        discounts: e.discounts, promotions: e.promotions
    }))).slice(0, 1500));
    await ctx.dispose();
})();

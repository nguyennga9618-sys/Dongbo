const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def q = new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {code}='AU_141226_percentage_discount_on_product' AND {version}=1")
def r = flexibleSearchService.search(q).result.find { true }
JsonOutput.toJson([
    status: r.status?.code?.toString(),
    website: r.website?.identifier?.toString(),
    group: r.ruleGroup?.code?.toString(),
    conditions: r.conditions,
    actions: r.actions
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
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 10).join('\\n')); process.exit(1); }
    const parsed = JSON.parse(data.executionResult);
    console.log('status', parsed.status, 'website', parsed.website, 'group', parsed.group);
    console.log('COND', parsed.conditions);
    console.log('ACT', parsed.actions);
    const occ = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
    const sku = 'SM-S931BZKFATS';
    const cart = await (await ctx.post(occ + '/users/anonymous/carts?fields=BASIC', { timeout: 60000 })).json();
    console.log('GUID', cart.guid, cart.errors);
    const add = await ctx.post(occ + '/users/anonymous/carts/' + cart.guid + '/entries?fields=FULL', {
        headers: { 'Content-Type': 'application/json' },
        data: { product: { code: sku }, quantity: 1 }, timeout: 60000, failOnStatusCode: false,
    });
    const added = await add.json();
    console.log('ADD', add.status(), added.statusCode, added.quantityAdded, added.errors);
    const cart2 = await (await ctx.get(occ + '/users/anonymous/carts/' + cart.guid + '?fields=FULL', { timeout: 60000 })).json();
    console.log('CART', JSON.stringify({
        total: cart2.totalPrice,
        appliedP: cart2.appliedProductPromotions,
        appliedO: cart2.appliedOrderPromotions,
        potentialP: cart2.potentialProductPromotions,
        orderDiscounts: cart2.orderDiscounts,
        productDiscounts: cart2.productDiscounts,
        entries: (cart2.entries || []).map(e => ({ sku: e.product?.code, total: e.totalPrice, discounts: e.discounts }))
    }).slice(0, 2500));
    await ctx.dispose();
})();

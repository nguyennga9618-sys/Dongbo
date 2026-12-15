const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const script = `
import groovy.json.JsonOutput
import de.hybris.platform.ruleengineservices.enums.RuleStatus
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def uuid = { java.util.UUID.randomUUID().toString() }
def param = { type, value -> [uuid: uuid(), type: type, value: value] }
def productsCond = { List skus ->
    [
        definitionId: 'y_qualifying_products',
        parameters: [
            products_operator: param('Enum(de.hybris.platform.ruledefinitions.CollectionOperator)', 'CONTAINS_ANY'),
            quantity: param('java.lang.Integer', 1),
            catalog: param('ItemType(Catalog)', 'auProductCatalog'),
            operator: param('Enum(de.hybris.platform.ruledefinitions.AmountOperator)', 'GREATER_THAN_OR_EQUAL'),
            products: param('List(ItemType(Product))', skus.collect { it + '::auProductCatalog' })
        ],
        children: []
    ]
}

def code = 'AU_141226_percentage_discount_on_product'
def module = 'au-promotions-module'
def q = new FlexibleSearchQuery('SELECT {pk} FROM {PromotionSourceRule} WHERE {code} = ?c')
q.addQueryParameter('c', code)
def versions = flexibleSearchService.search(q).result.toList().sort { it.version }
def live = versions.reverse().find { it.status?.code == 'PUBLISHED' } ?: versions.last()

def conditions = [
    [definitionId: 'y_container', parameters: [id: param('java.lang.String', 'SOURCE')], children: [productsCond(['SM-S931BZKFATS'])]],
    [definitionId: 'y_container', parameters: [id: param('java.lang.String', 'TARGET')], children: [productsCond(['SM-R420NZAAASA', 'SM-R630NZWAASA', 'GP-FPS947PGAJW', 'SM-R420NZKAASA'])]]
]
def actions = [[
    definitionId: 'y_partner_order_entry_percentage_discount',
    parameters: [
        selection_strategy: param('Enum(de.hybris.platform.ruleengineservices.enums.OrderEntrySelectionStrategy)', 'CHEAPEST'),
        qualifying_containers: param('Map(java.lang.String,java.lang.Integer)', [SOURCE: 1]),
        target_containers: param('Map(java.lang.String,java.lang.Integer)', [TARGET: 1]),
        value: param('java.math.BigDecimal', 18)
    ]
]]

def next = modelService.create('PromotionSourceRule')
next.code = live.code
next.name = live.name
next.description = live.description
next.uuid = live.uuid
next.version = (versions.last().version as int) + 1
next.status = RuleStatus.UNPUBLISHED
next.priority = live.priority
next.maxAllowedRuns = live.maxAllowedRuns ?: 1
next.ruleGroup = live.ruleGroup
next.website = live.website
next.conditions = JsonOutput.toJson(conditions)
next.actions = JsonOutput.toJson(actions)
next.startDate = live.startDate
next.endDate = live.endDate
modelService.save(next)

def err = null
def pub = null
for (int i = 0; i < 12; i++) {
    try {
        ruleMaintenanceService.undeployRules(versions + [next], module)
        pub = ruleMaintenanceService.compileAndPublishRules([next], module, true)
        err = null
        break
    } catch (Exception e) {
        err = e.message
        if (!err.contains('Kie container swapping') || i == 11) break
        Thread.sleep(15000)
        modelService.refresh(next)
    }
}
modelService.refresh(next)
JsonOutput.toJson([newVersion: next.version, newStatus: next.status?.code?.toString(), publish: pub?.result?.toString(), err: err?.take(200)])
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
        form: { script, scriptType: 'groovy', commit: 'true' }, timeout: 300000,
    });
    const data = await res.json();
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 18).join('\\n')); process.exit(1); }
    console.log('HAC', data.executionResult);

    const waitMs = 20000;
    await new Promise(r => setTimeout(r, waitMs));
    const occ = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
    async function cartOf(skus) {
        const cart = await (await ctx.post(occ + '/users/anonymous/carts?fields=BASIC&lang=en&curr=AUD')).json();
        for (const sku of skus) {
            await ctx.post(occ + '/users/anonymous/carts/' + cart.guid + '/entries?fields=FULL&lang=en&curr=AUD', {
                headers: { 'Content-Type': 'application/json' },
                data: { product: { code: sku }, quantity: 1 },
            });
        }
        const c = await (await ctx.get(occ + '/users/anonymous/carts/' + cart.guid + '?fields=FULL&lang=en&curr=AUD')).json();
        return {
            total: c.totalPrice?.formattedValue,
            pdisc: c.productDiscounts?.formattedValue,
            applied: (c.appliedProductPromotions || []).map(p => p.promotion?.code),
            lines: (c.entries || []).map(e => e.product?.code + '=' + e.totalPrice?.formattedValue)
        };
    }
    console.log('MAIN_ONLY', JSON.stringify(await cartOf(['SM-S931BZKFATS'])));
    console.log('MAIN_PLUS_BUDS', JSON.stringify(await cartOf(['SM-S931BZKFATS', 'SM-R420NZAAASA'])));
    await ctx.dispose();
})();

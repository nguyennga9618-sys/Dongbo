const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const UUID = 'java.util.UUID.randomUUID().toString()';
const script = `
import groovy.json.JsonOutput
import de.hybris.platform.ruleengineservices.enums.RuleStatus
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def code = 'AU_141226_percentage_discount_on_product'
def module = 'au-promotions-module'
def q = new FlexibleSearchQuery('SELECT {pk} FROM {PromotionSourceRule} WHERE {code} = ?c')
q.addQueryParameter('c', code)
def versions = flexibleSearchService.search(q).result.toList().sort { it.version }
def live = versions.reverse().find { it.status?.code == 'PUBLISHED' } ?: versions.last()

def param = { type, value -> [uuid: java.util.UUID.randomUUID().toString(), type: type, value: value] }
def conditions = [[
    definitionId: 'y_qualifying_products',
    parameters: [
        products_operator: param('Enum(de.hybris.platform.ruledefinitions.CollectionOperator)', 'CONTAINS_ANY'),
        quantity: param('java.lang.Integer', 1),
        catalog: param('ItemType(Catalog)', 'auProductCatalog'),
        operator: param('Enum(de.hybris.platform.ruledefinitions.AmountOperator)', 'GREATER_THAN_OR_EQUAL'),
        products: param('List(ItemType(Product))', ['SM-S931BZKFATS::auProductCatalog'])
    ],
    children: []
]]

def next = modelService.create('PromotionSourceRule')
next.code = live.code
next.name = live.name
next.description = live.description
next.uuid = live.uuid
next.version = live.version + 1
next.status = RuleStatus.UNPUBLISHED
next.priority = live.priority
next.maxAllowedRuns = live.maxAllowedRuns ?: 1
next.ruleGroup = live.ruleGroup
next.website = live.website
next.conditions = JsonOutput.toJson(conditions)
next.actions = live.actions
next.startDate = live.startDate
next.endDate = live.endDate
modelService.save(next)

def err = null
for (int i = 0; i < 10; i++) {
    try {
        ruleMaintenanceService.undeployRules(versions + [next], module)
        break
    } catch (Exception e) {
        err = e.message
        if (!err.contains('Kie container swapping') || i == 9) break
        Thread.sleep(15000)
    }
}
def pub = null
for (int i = 0; i < 10; i++) {
    try {
        pub = ruleMaintenanceService.compileAndPublishRules([next], module, true)
        err = null
        break
    } catch (Exception e) {
        err = e.message
        if (!err.contains('Kie container swapping') || i == 9) break
        Thread.sleep(15000)
        modelService.refresh(next)
    }
}
modelService.refresh(next)
JsonOutput.toJson([
    newVersion: next.version,
    newStatus: next.status?.code?.toString(),
    publish: pub?.result?.toString(),
    err: err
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
        form: { script, scriptType: 'groovy', commit: 'true' }, timeout: 300000,
    });
    const data = await res.json();
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 16).join('\\n')); process.exit(1); }
    console.log(data.executionResult);
    await ctx.dispose();
})();

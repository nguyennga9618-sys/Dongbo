const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
if (!PASS) throw new Error('AUTOMATION_REG_SMA_PASSWORD missing');

const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
import de.hybris.platform.catalog.enums.ArticleApprovalStatus

def sku = 'SM-S936BZKEATS'
def approved = enumerationService.getEnumerationValue(ArticleApprovalStatus._TYPECODE, 'approved')
def out = [products: []]

def pq = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code}='" + sku + "'")
pq.setResultClassList([PK.class])
flexibleSearchService.search(pq).result.each { pk ->
    def p = modelService.get(pk)
    def cat = p.catalogVersion?.catalog?.id?.toString()
    def ver = p.catalogVersion?.version?.toString()
    if (cat != 'auProductCatalog') return
    def before = p.approvalStatus?.code?.toString()
    p.approvalStatus = approved
    modelService.save(p)
    modelService.refresh(p)
    out.products << [pk: pk.toString(), catalog: cat, version: ver, before: before, after: p.approvalStatus?.code?.toString()]
}

baseSiteService.setCurrentBaseSite('au', true)
catalogVersionService.setSessionCatalogVersion('auProductCatalog', 'Online')
def store = baseStoreService.getBaseStoreForUid('au')
def online = out.products.find { it.version == 'Online' }
def product = modelService.get(PK.parse(online.pk))
out.stockForCart = commerceStockService.getStockLevelForProductAndBaseStore(product, store)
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
    if (login.status() !== 302 || (login.headers()['location'] || '').includes('login_error')) {
        throw new Error('login fail ' + login.status());
    }
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'true' },
        timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
        console.error(data.stacktraceText.split('\\n').slice(0, 16).join('\\n'));
        process.exit(1);
    }
    console.log(data.executionResult);

    const occ = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
    try {
        const cartRes = await ctx.post(occ + '/users/anonymous/carts?fields=BASIC', { timeout: 60000, failOnStatusCode: false });
        const cart = await cartRes.json();
        const guid = cart.guid;
        const addRes = await ctx.post(occ + '/users/anonymous/carts/' + guid + '/entries?fields=FULL', {
            headers: { 'Content-Type': 'application/json' },
            data: { product: { code: 'SM-S936BZKEATS' }, quantity: 1 },
            timeout: 60000,
            failOnStatusCode: false,
        });
        const add = await addRes.json();
        console.log('OCC_ADD', addRes.status(), JSON.stringify({
            statusCode: add.statusCode,
            quantityAdded: add.quantityAdded,
            isBackOrderEntry: add.entry?.isBackOrderEntry,
            errors: add.errors,
        }));
    } catch (e) {
        console.log('OCC_ADD FAIL', e.message);
    }
    await ctx.dispose();
})();

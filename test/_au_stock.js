const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
function csrf(html) {
    const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/);
    if (!m) throw new Error('CSRF not found');
    return m[1];
}
(async () => {
    const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 120000 });
    let token = csrf(await (await ctx.get(HAC + '/login')).text());
    await ctx.post(HAC + '/j_spring_security_check', {
        form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
        maxRedirects: 0, failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
import de.hybris.platform.basecommerce.enums.InStockStatus
import de.hybris.platform.catalog.enums.ArticleApprovalStatus

def sku = 'QA32LS03CBWXXY'
def log = []
def approve = { p ->
    def before = p.approvalStatus?.code
    if (before != 'approved') {
        p.approvalStatus = ArticleApprovalStatus.APPROVED
        modelService.save(p)
        modelService.refresh(p)
    }
    [pk: p.pk.toString(), code: p.code, cv: p.catalogVersion.version, type: p.itemtype, before: before, after: p.approvalStatus?.code]
}
def pq = new FlexibleSearchQuery("""
SELECT {p.pk} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code}=?sku AND {c.id}='auProductCatalog'
""")
pq.addQueryParameter('sku', sku)
pq.setResultClassList([PK.class])
def approved = []
flexibleSearchService.search(pq).result.each { pk ->
    def p = modelService.get(pk)
    try { if (p.baseProduct) approved << approve(p.baseProduct) } catch (Exception ignore) {}
    approved << approve(p)
}
log << [approval: approved]

def slq = new FlexibleSearchQuery("SELECT {sl.pk} FROM {StockLevel AS sl} WHERE {sl.productCode}=?sku")
slq.addQueryParameter('sku', sku)
slq.setResultClassList([PK.class])
def sls = flexibleSearchService.search(slq).result.collect { modelService.get(it) }
log << [before: sls.collect { [pk: it.pk.toString(), wh: it.warehouse?.code, avail: it.available, status: it.inStockStatus?.code] }]

def site = baseSiteService.getBaseSiteForUID('au')
def whCodes = [] as Set
site?.stores?.each { st -> st.warehouses?.each { if (it.code) whCodes << it.code } }
whCodes << 'VirtualWarehouse-au'

def force = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'forceInStock')
def vwq = new FlexibleSearchQuery("SELECT {pk} FROM {Warehouse} WHERE {code}='VirtualWarehouse-au'")
vwq.setResultClassList([PK.class])
def vwPk = flexibleSearchService.search(vwq).result.find()
if (!vwPk) {
    def vw = modelService.create('Warehouse')
    vw.code = 'VirtualWarehouse-au'
    modelService.save(vw)
    vwPk = vw.pk
}

def ensureSl = { String whCode, int qty ->
    def wq = new FlexibleSearchQuery("SELECT {pk} FROM {Warehouse} WHERE {code}=?c")
    wq.addQueryParameter('c', whCode)
    wq.setResultClassList([PK.class])
    def wpk = flexibleSearchService.search(wq).result.find()
    if (!wpk) { log << [missingWh: whCode]; return }
    def existing = sls.find { it.warehouse?.code == whCode }
    if (!existing) {
        def sl = modelService.create('StockLevel')
        sl.productCode = sku
        sl.warehouse = modelService.get(wpk)
        sl.available = qty
        sl.inStockStatus = force
        try { sl.overSelling = 0 } catch (Exception ignore) {}
        modelService.save(sl)
        sls << sl
        log << [createdSl: [wh: whCode, pk: sl.pk.toString(), avail: qty]]
    } else {
        def beforeA = existing.available
        existing.available = qty
        existing.inStockStatus = force
        modelService.save(existing)
        log << [updatedSl: [wh: whCode, pk: existing.pk.toString(), availBefore: beforeA, avail: existing.available, status: existing.inStockStatus?.code]]
    }
}

ensureSl('VirtualWarehouse-au', 15)
sls.findAll { whCodes.contains(it.warehouse?.code) }.each { sl ->
    sl.available = 15
    sl.inStockStatus = force
    modelService.save(sl)
}

def afterQ = new FlexibleSearchQuery("SELECT {sl.pk} FROM {StockLevel AS sl} WHERE {sl.productCode}=?sku")
afterQ.addQueryParameter('sku', sku)
afterQ.setResultClassList([PK.class])
log << [after: flexibleSearchService.search(afterQ).result.collect { pk ->
    def sl = modelService.get(pk)
    [pk: pk.toString(), wh: sl.warehouse?.code, avail: sl.available, status: sl.inStockStatus?.code]
}]
JsonOutput.toJson(log)
`;
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'true' }, timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 25).join('\\n')); process.exit(1); }
    console.log(data.executionResult);
    await ctx.dispose();
})();

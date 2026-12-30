const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'SM-S931BZKFATS';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

function csrf(html) {
  const m =
    html.match(/name="_csrf"\s+content="([^"]+)"/) ||
    html.match(/name="_csrf"\s+value="([^"]+)"/) ||
    html.match(/name="_csrf"[^a-zA-Z_][^>]*content="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  const login = await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  if (login.status() !== 302 || (login.headers().location || '').includes('login_error')) {
    throw new Error('login fail');
  }
  token = csrf(await (await ctx.get(HAC + '/console/scripting')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
import de.hybris.platform.basecommerce.enums.InStockStatus
import de.hybris.platform.catalog.enums.ArticleApprovalStatus

def sku = '${SKU}'
def log = [:]

def approve = { p ->
  def before = p.approvalStatus?.code
  if (before != 'approved') {
    p.approvalStatus = ArticleApprovalStatus.APPROVED
    modelService.save(p)
    modelService.refresh(p)
  }
  [pk: p.pk.toString(), code: p.code, cv: p.catalogVersion.version, before: before, after: p.approvalStatus?.code]
}

def pq = new FlexibleSearchQuery("""
SELECT {p.pk} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code}=?sku AND {c.id}='auProductCatalog'
""")
pq.addQueryParameter('sku', sku)
pq.resultClassList = [PK.class]
def approved = []
flexibleSearchService.search(pq).result.each { pk ->
  def p = modelService.get(pk)
  try { if (p.baseProduct) approved << approve(p.baseProduct) } catch (Exception ignore) {}
  approved << approve(p)
}
log.approval = approved

def slq = new FlexibleSearchQuery("SELECT {sl.pk} FROM {StockLevel AS sl} WHERE {sl.productCode}=?sku")
slq.addQueryParameter('sku', sku)
slq.resultClassList = [PK.class]
def sls = flexibleSearchService.search(slq).result.collect { modelService.get(it) }
log.before = sls.collect {
  [wh: it.warehouse?.code, avail: it.available, status: it.inStockStatus?.code, reserved: it.reserved]
}

def site = baseSiteService.getBaseSiteForUID('au')
def whCodes = [] as Set
site?.stores?.each { st -> st.warehouses?.each { if (it.code) whCodes << it.code } }
whCodes << 'VirtualWarehouse-au'
log.siteWh = whCodes as List

def force = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'forceInStock')

def ensureSl = { String whCode, int qty ->
  def wq = new FlexibleSearchQuery("SELECT {pk} FROM {Warehouse} WHERE {code}=?c")
  wq.addQueryParameter('c', whCode)
  wq.resultClassList = [PK.class]
  def wpk = flexibleSearchService.search(wq).result.find()
  if (!wpk) { log["missingWh_" + whCode] = true; return }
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
    log["created_" + whCode] = qty
  } else {
    def beforeA = existing.available
    existing.available = qty
    existing.inStockStatus = force
    modelService.save(existing)
    log["updated_" + whCode] = [before: beforeA, after: qty]
  }
}

ensureSl('VirtualWarehouse-au', 50)
sls.findAll { whCodes.contains(it.warehouse?.code) }.each { sl ->
  sl.available = 50
  sl.inStockStatus = force
  modelService.save(sl)
}

def afterQ = new FlexibleSearchQuery("SELECT {sl.pk} FROM {StockLevel AS sl} WHERE {sl.productCode}=?sku")
afterQ.addQueryParameter('sku', sku)
afterQ.resultClassList = [PK.class]
log.after = flexibleSearchService.search(afterQ).result.collect { pk ->
  def sl = modelService.get(pk)
  [wh: sl.warehouse?.code, avail: sl.available, status: sl.inStockStatus?.code, reserved: sl.reserved]
}

try {
  def store = baseStoreService.getBaseStoreForUid('au')
  def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
  def p = productService.getProductForCode(cv, sku)
  log.commerceStock = commerceStockService.getStockLevelForProductAndBaseStore(p, store)
  log.stockStatus = commerceStockService.getStockLevelStatusForProductAndBaseStore(p, store)?.code
  log.unit = p.unit?.code
} catch (Exception e) {
  log.commerceErr = e.message?.take(200)
}

JsonOutput.toJson(log)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
    process.exit(1);
  }
  console.log('HAC', data.executionResult);

  const occ = await ctx.get(`${OCC}/products/${SKU}?fields=code,name,stock,stock(FULL),purchasable`, {
    headers: { Accept: 'application/json' },
  });
  console.log('OCC product', occ.status(), await occ.text());

  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    data: { product: { code: SKU }, quantity: 1 },
  });
  console.log('OCC add', add.status(), (await add.text()).slice(0, 400));

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

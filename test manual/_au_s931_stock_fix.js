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
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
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

  // Same approach as tests/test.test.ts comments + hac/stock_level.ts
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
import de.hybris.platform.basecommerce.enums.InStockStatus
import de.hybris.platform.catalog.enums.ArticleApprovalStatus
import de.hybris.platform.ordersplitting.model.StockLevelModel

def sku = '${SKU}'
def out = [updated: [], created: []]

// Approve Online + Staged
def pq = new FlexibleSearchQuery("""
SELECT {p.pk} FROM {Product AS p
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code}=?sku AND {c.id}='auProductCatalog'
""")
pq.addQueryParameter('sku', sku)
pq.resultClassList = [PK.class]
flexibleSearchService.search(pq).result.each { pk ->
  def p = modelService.get(pk)
  try {
    if (p.baseProduct && p.baseProduct.approvalStatus != ArticleApprovalStatus.APPROVED) {
      p.baseProduct.approvalStatus = ArticleApprovalStatus.APPROVED
      modelService.save(p.baseProduct)
    }
  } catch (Exception e) {}
  if (p.approvalStatus != ArticleApprovalStatus.APPROVED) {
    p.approvalStatus = ArticleApprovalStatus.APPROVED
    modelService.save(p)
  }
}

def notSpec = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'notSpecified')
def force = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'forceInStock')

// Site warehouses
def site = baseSiteService.getBaseSiteForUID('au')
def whCodes = [] as Set
site?.stores?.each { st -> st.warehouses?.each { if (it.code) whCodes << it.code } }
whCodes << 'VirtualWarehouse-au'

// Existing stock levels for sku
def slq = new FlexibleSearchQuery("""
SELECT {sl.pk} FROM {StockLevel AS sl JOIN Warehouse AS w ON {sl.warehouse}={w.pk}}
WHERE {sl.productCode}=?sku
""")
slq.addQueryParameter('sku', sku)
slq.resultClassList = [PK.class]
def byWh = [:]
flexibleSearchService.search(slq).result.each { pk ->
  def sl = modelService.get(pk)
  byWh[sl.warehouse.code] = sl
}

whCodes.each { whCode ->
  def wq = new FlexibleSearchQuery("SELECT {pk} FROM {Warehouse} WHERE {code}=?c")
  wq.addQueryParameter('c', whCode)
  wq.resultClassList = [PK.class]
  def wpk = flexibleSearchService.search(wq).result.find()
  if (!wpk) { out["missing_"+whCode] = true; return }

  def sl = byWh[whCode]
  if (!sl) {
    sl = modelService.create(StockLevelModel.class)
    sl.productCode = sku
    sl.warehouse = modelService.get(wpk)
    out.created << whCode
  }
  def before = [avail: sl.available, status: sl.inStockStatus?.code]
  // Match working manual pattern in test.test.ts: notSpecified + available
  // Also set forceInStock as belt-and-suspenders for ATG quirks
  sl.available = 50
  sl.inStockStatus = force
  try { sl.reserved = 0 } catch (Exception e) {}
  try { sl.maxPreOrder = 0 } catch (Exception e) {}
  modelService.save(sl)
  modelService.refresh(sl)
  out.updated << [wh: whCode, before: before, after: [avail: sl.available, status: sl.inStockStatus?.code]]
}

// Also bump ANY other existing stock rows for this sku (non-site WH)
byWh.each { whCode, sl ->
  if (whCodes.contains(whCode)) return
  sl.available = 50
  sl.inStockStatus = force
  modelService.save(sl)
  out.updated << [wh: whCode, note: 'extra']
}

// Stock check via Online product pk
try {
  def store = baseStoreService.getBaseStoreForUid('au')
  def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
  def p = productService.getProductForCode(cv, sku)
  out.commerceStock = commerceStockService.getStockLevelForProductAndBaseStore(p, store)
  out.stockStatus = commerceStockService.getStockLevelStatusForProductAndBaseStore(p, store)?.code
  out.productPk = p.pk.toString()
  out.unit = p.unit?.code
} catch (Exception e) {
  out.commerceErr = e.class.simpleName + ':' + e.message?.take(250)
}

JsonOutput.toJson(out)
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

  // OCC verify
  for (let i = 0; i < 3; i++) {
    const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      data: { product: { code: SKU }, quantity: 1 },
    });
    const body = await add.text();
    console.log('add try', i + 1, add.status(), body.slice(0, 250));
    if (add.status() < 400) break;
    await new Promise((r) => setTimeout(r, 2000));
  }

  // stock with postal
  const stock = await ctx.get(
    `${OCC}/products/${SKU}/stock?productCode=${SKU}&location=2000&fields=FULL`,
    { headers: { Accept: 'application/json' } }
  );
  console.log('stock@2000', stock.status(), (await stock.text()).slice(0, 500));

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

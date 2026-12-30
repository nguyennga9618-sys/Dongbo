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
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/scripting')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
import de.hybris.platform.basecommerce.enums.InStockStatus
import de.hybris.platform.catalog.enums.ArticleApprovalStatus

def sku = '${SKU}'
def out = [:]
def force = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'forceInStock')
def notSpec = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'notSpecified')

// Update EVERY stock level row for this sku (including duplicates per warehouse)
def slq = new FlexibleSearchQuery("""
SELECT {sl.pk} FROM {StockLevel AS sl} WHERE {sl.productCode}=?sku
""")
slq.addQueryParameter('sku', sku)
slq.resultClassList = [PK.class]
def rows = []
flexibleSearchService.search(slq).result.each { pk ->
  def sl = modelService.get(pk)
  def before = [wh: sl.warehouse?.code, avail: sl.available, status: sl.inStockStatus?.code, reserved: sl.reserved]
  sl.available = 50
  // use notSpecified like working test.test.ts pattern (BC/GPV often expects this)
  sl.inStockStatus = notSpec
  try { sl.reserved = 0 } catch (Exception e) {}
  modelService.save(sl)
  modelService.refresh(sl)
  rows << [before: before, after: [wh: sl.warehouse?.code, avail: sl.available, status: sl.inStockStatus?.code]]
}
out.rows = rows.size()
out.sample = rows.take(10)

// Ensure VirtualWarehouse-au exists with stock
def vwQ = new FlexibleSearchQuery("SELECT {pk} FROM {Warehouse} WHERE {code}='VirtualWarehouse-au'")
vwQ.resultClassList = [PK.class]
def vwPk = flexibleSearchService.search(vwQ).result.find()
if (vwPk) {
  def has = rows.find { it.after.wh == 'VirtualWarehouse-au' }
  if (!has) {
    def sl = modelService.create(typeService.getComposedTypeForCode('StockLevel').jaloclass)
  }
}

// Fix Online product flags that can make BC show OOS
def pq = new FlexibleSearchQuery("""
SELECT {p.pk} FROM {Product AS p
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code}=?sku AND {c.id}='auProductCatalog' AND {cv.version}='Online'
""")
pq.addQueryParameter('sku', sku)
pq.resultClassList = [PK.class]
def pks = flexibleSearchService.search(pq).result
out.onlineCount = pks.size()
pks.each { pk ->
  def p = modelService.get(pk)
  p.approvalStatus = ArticleApprovalStatus.APPROVED
  // clear doNotOrder if present
  try { if (p.doNotOrder) { p.doNotOrder = false } } catch (Exception e) {}
  try {
    // maxOrderQuantity 0 can block buy on some UIs
    if (p.maxOrderQuantity != null && p.maxOrderQuantity == 0) {
      p.maxOrderQuantity = null
      out.clearedMaxOrder = true
    }
  } catch (Exception e) { out.maxOrderErr = e.message?.take(80) }
  modelService.save(p)
  out.productFlags = [
    approval: p.approvalStatus?.code,
    unit: p.unit?.code,
  ]
  ['doNotOrder','maxOrderQuantity','minOrderQuantity','offlineDate','onlineDate'].each { a ->
    try { out.productFlags[a] = p.getProperty(a)?.toString() } catch (Exception e) {}
  }
}

// Stock calculation with FlexibleSearch product (avoid productService ambiguity)
try {
  def store = baseStoreService.getBaseStoreForUid('au')
  def p = modelService.get(pks[0])
  out.stock = [
    level: commerceStockService.getStockLevelForProductAndBaseStore(p, store),
    status: commerceStockService.getStockLevelStatusForProductAndBaseStore(p, store)?.code
  ]
} catch (Exception e) {
  out.stockErr = e.class.simpleName + ':' + e.message?.take(200)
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

  // OCC
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: SKU }, quantity: 1 },
  });
  console.log('add', add.status(), (await add.text()).slice(0, 200));

  const st = await ctx.get(`${OCC}/products/${SKU}/stock?location=2000`);
  console.log('stock', st.status(), (await st.text()).slice(0, 600));

  const full = await (
    await ctx.get(`${OCC}/products/${SKU}?fields=code,name,purchasable,doNotOrder,maxOrderQuantity,stock`)
  ).json().catch(async () => JSON.parse(await (await ctx.get(`${OCC}/products/${SKU}?fields=FULL`)).text()));
  console.log(
    'product',
    JSON.stringify(
      {
        purchasable: full.purchasable,
        doNotOrder: full.doNotOrder,
        maxOrderQuantity: full.maxOrderQuantity,
        stock: full.stock,
      },
      null,
      2
    )
  );

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-S931BZKFATS';
const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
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

  // Front AEM / storedomain
  for (const url of [
    `https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=${SKU}`,
    `https://p6-pre-qa2.samsung.com/aemapi/v6/storedomain/getdata?siteCode=au`,
    `https://stg2.shop.samsung.com/au/products/${SKU}?fields=code,name,stock,purchasable`,
  ]) {
    try {
      const r = await ctx.get(url, { timeout: 60000 });
      const t = await r.text();
      console.log('\nGET', r.status(), url.slice(0, 100));
      console.log(t.slice(0, 500).replace(/\s+/g, ' '));
    } catch (e) {
      console.log('ERR', url, e.message.slice(0, 100));
    }
  }

  // OCC stock-ish endpoints
  for (const pathTry of [
    `/products/${SKU}?fields=FULL`,
    `/products/${SKU}/stock`,
    `/products/${SKU}/stock?fields=FULL`,
    `/stock/${SKU}`,
    `/products/${SKU}?fields=code,name,stock,stockLevelStatus,stock(DEFAULT),purchasable,availability,maxOrderQuantity,minOrderQuantity`,
  ]) {
    const r = await ctx.get(OCC + pathTry);
    const t = await r.text();
    console.log('\nOCC', r.status(), pathTry);
    // extract stock-related
    try {
      const j = JSON.parse(t);
      const keys = Object.keys(j).filter((k) =>
        /stock|avail|purchas|order|invent|oos|force/i.test(k)
      );
      const subset = {};
      for (const k of keys) subset[k] = j[k];
      if (j.stock) subset.stock = j.stock;
      console.log(JSON.stringify(subset, null, 2).slice(0, 800));
      if (pathTry.includes('FULL')) {
        // also dump top-level flags
        console.log(
          'flags',
          JSON.stringify(
            {
              purchasable: j.purchasable,
              doNotOrder: j.doNotOrder,
              stock: j.stock,
              stockLevelStatus: j.stockLevelStatus,
              availableForPickup: j.availableForPickup,
            },
            null,
            2
          )
        );
      }
    } catch {
      console.log(t.slice(0, 300));
    }
  }

  // GPV / aem stock API guesses
  for (const url of [
    `https://p6-pre-qa2.samsung.com/tokocommercewebservices/v2/au/products/${SKU}?fields=code,stock,purchasable`,
    `https://api.shop.samsung.com/tokocommercewebservices/v2/au/products/${SKU}?fields=code,stock,purchasable`,
    `https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/${SKU}/stocklevelstatus`,
  ]) {
    try {
      const r = await ctx.get(url);
      console.log('\nALT', r.status(), url.slice(0, 120), (await r.text()).slice(0, 250));
    } catch (e) {
      console.log('ALT ERR', e.message.slice(0, 80));
    }
  }

  // HAC deeper: why commerceStock null / non-unique; also set ALL warehouses forceInStock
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
import de.hybris.platform.ordersplitting.model.StockLevelModel
import de.hybris.platform.ordersplitting.model.WarehouseModel

def sku = '${SKU}'
def out = [:]
def force = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'forceInStock')

// all product pks for this code
def pq = new FlexibleSearchQuery("""
SELECT {p.pk},{cv.version},{c.id},{p.approvalStatus}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code}=?sku
""")
pq.addQueryParameter('sku', sku)
pq.resultClassList = [PK.class, String.class, String.class, Object.class]
out.products = flexibleSearchService.search(pq).result.collect {
  def p = modelService.get(it[0])
  [
    pk: it[0].toString(),
    cv: it[1],
    cat: it[2],
    approval: p.approvalStatus?.code,
    unit: p.unit?.code,
    catalogVersionPk: p.catalogVersion?.pk?.toString()
  ]
}

// Force ALL stock levels for this sku
def slq = new FlexibleSearchQuery("SELECT {pk} FROM {StockLevel} WHERE {productCode}=?sku")
slq.addQueryParameter('sku', sku)
slq.resultClassList = [PK.class]
def sls = flexibleSearchService.search(slq).result.collect { modelService.get(it) }
sls.each { sl ->
  sl.available = 99
  sl.inStockStatus = force
  try { sl.reserved = 0 } catch (Exception e) {}
  modelService.save(sl)
}

// Ensure site warehouses + VirtualWarehouse-au
def site = baseSiteService.getBaseSiteForUID('au')
def whCodes = [] as Set
site?.stores?.each { st -> st.warehouses?.each { if (it.code) whCodes << it.code } }
['VirtualWarehouse-au','au-production-warehouse','WEC1','WEC2','WEC3','WEC4','WEC6','WF21','WR21','WR20','WC20','WX10','WX20'].each { whCodes << it }

whCodes.each { whCode ->
  def wq = new FlexibleSearchQuery("SELECT {pk} FROM {Warehouse} WHERE {code}=?c")
  wq.addQueryParameter('c', whCode)
  wq.resultClassList = [PK.class]
  def wpk = flexibleSearchService.search(wq).result.find()
  if (!wpk) return
  def existing = sls.find { it.warehouse?.code == whCode }
  if (!existing) {
    def sl = modelService.create(StockLevelModel.class)
    sl.productCode = sku
    sl.warehouse = modelService.get(wpk)
    sl.available = 99
    sl.inStockStatus = force
    modelService.save(sl)
    sls << sl
    out['created_'+whCode] = true
  }
}

// Re-read
def afterQ = new FlexibleSearchQuery("SELECT {pk} FROM {StockLevel} WHERE {productCode}=?sku")
afterQ.addQueryParameter('sku', sku)
afterQ.resultClassList = [PK.class]
out.afterCount = flexibleSearchService.search(afterQ).result.size()
out.afterSample = flexibleSearchService.search(afterQ).result.take(8).collect { pk ->
  def sl = modelService.get(pk)
  [wh: sl.warehouse?.code, avail: sl.available, status: sl.inStockStatus?.code]
}

// stock via pk directly to avoid non-unique
try {
  def store = baseStoreService.getBaseStoreForUid('au')
  def online = out.products.find { it.cat == 'auProductCatalog' && it.cv == 'Online' }
  def p = modelService.get(PK.parse(online.pk))
  out.stockByPk = commerceStockService.getStockLevelForProductAndBaseStore(p, store)
  out.statusByPk = commerceStockService.getStockLevelStatusForProductAndBaseStore(p, store)?.code
} catch (Exception e) { out.stockByPkErr = e.message?.take(200) }

// product flags that can show OOS on BC
try {
  def online = out.products.find { it.cat == 'auProductCatalog' && it.cv == 'Online' }
  def p = modelService.get(PK.parse(online.pk))
  out.flags = [
    approval: p.approvalStatus?.code,
    unit: p.unit?.code,
  ]
  ['doNotOrder','soldIndividually','isGiftProduct','offlineDate','onlineDate','maxOrderQuantity','minOrderQuantity'].each { a ->
    try { out.flags[a] = p.getProperty(a)?.toString() } catch (Exception e) {}
  }
} catch (Exception e) { out.flagsErr = e.message?.take(120) }

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  else console.log('\nHAC', data.executionResult);

  // recheck add + stock
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: SKU }, quantity: 1 },
  });
  console.log('\nadd', add.status());

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

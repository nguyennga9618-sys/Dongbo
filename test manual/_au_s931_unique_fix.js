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
def out = [unapproved: [], kept: [], stockRows: 0]

def pq = new FlexibleSearchQuery("""
SELECT {p.pk},{cv.version},{c.id}
FROM {Product AS p
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code}=?sku
""")
pq.addQueryParameter('sku', sku)
pq.resultClassList = [PK.class, String.class, String.class]

flexibleSearchService.search(pq).result.each { row ->
  def p = modelService.get(row[0])
  def cv = row[1]
  def cat = row[2]
  // Keep only auProductCatalog Online + Staged approved
  if (cat == 'auProductCatalog') {
    p.approvalStatus = ArticleApprovalStatus.APPROVED
    modelService.save(p)
    out.kept << [cat: cat, cv: cv, pk: row[0].toString()]
  } else {
    def before = p.approvalStatus?.code
    if (before != 'unapproved' && before != 'check') {
      p.approvalStatus = ArticleApprovalStatus.UNAPPROVED
      modelService.save(p)
      out.unapproved << [cat: cat, cv: cv, before: before]
    } else {
      out.unapproved << [cat: cat, cv: cv, before: before, skipped: true]
    }
  }
}

// Force ALL stock rows
def force = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'forceInStock')
def slq = new FlexibleSearchQuery("SELECT {pk} FROM {StockLevel} WHERE {productCode}=?sku")
slq.addQueryParameter('sku', sku)
slq.resultClassList = [PK.class]
flexibleSearchService.search(slq).result.each { pk ->
  def sl = modelService.get(pk)
  sl.available = 50
  sl.inStockStatus = force
  try { sl.reserved = 0 } catch (Exception e) {}
  modelService.save(sl)
  out.stockRows++
}

// Verify stock service
try {
  def store = baseStoreService.getBaseStoreForUid('au')
  // set site context
  def site = baseSiteService.getBaseSiteForUID('au')
  sessionService.setAttribute('currentSite', site)
  sessionService.setAttribute('currentBaseStore', store)
  def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
  catalogVersionService.setSessionCatalogVersions([cv] as Set)
  def p = productService.getProductForCode(cv, sku)
  out.stock = [
    pk: p.pk.toString(),
    level: commerceStockService.getStockLevelForProductAndBaseStore(p, store),
    status: commerceStockService.getStockLevelStatusForProductAndBaseStore(p, store)?.code
  ]
} catch (Exception e) {
  out.stockErr = e.class.simpleName + ':' + e.message?.take(250)
}

// Also try getProductForCode without CV after unapprove
try {
  def p2 = productService.getProductForCode(sku)
  out.byCodeOnly = [pk: p2.pk.toString(), cat: p2.catalogVersion?.catalog?.id, cv: p2.catalogVersion?.version]
} catch (Exception e) {
  out.byCodeOnlyErr = e.class.simpleName + ':' + e.message?.take(200)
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

  // OCC checks
  const sls = await ctx.get(`${OCC}/products/${SKU}/stocklevelstatus`);
  console.log('stocklevelstatus', sls.status(), await sls.text());

  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: SKU }, quantity: 1 },
  });
  console.log('add', add.status(), (await add.text()).slice(0, 250));

  const stock = await ctx.get(`${OCC}/products/${SKU}/stock?location=2000`);
  console.log('stock@2000', stock.status(), (await stock.text()).slice(0, 400));

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

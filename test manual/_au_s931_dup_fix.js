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

  // Probe stock APIs BC/AEM might call
  const probes = [
    `${OCC}/products/${SKU}/stocklevelstatus`,
    `${OCC}/products/${SKU}?fields=DEFAULT`,
    `${OCC}/products/${SKU}?fields=BASIC`,
    `https://s2-sma-api-cdn.ecom-stg.samsung.com/v1/au/stock?productCodes=${SKU}`,
    `https://s2-sma-api-cdn.ecom-stg.samsung.com/au/v4/stock?modelList=${SKU}`,
    `https://s2-sma-api-cdn.ecom-stg.samsung.com/v4/au/stock?modelList=${SKU}`,
  ];
  for (const url of probes) {
    try {
      const r = await ctx.get(url);
      console.log('API', r.status(), url.replace(/https?:\/\/[^/]+/, ''), (await r.text()).slice(0, 280));
    } catch (e) {
      console.log('API ERR', e.message.slice(0, 80));
    }
  }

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
import de.hybris.platform.catalog.enums.ArticleApprovalStatus
import de.hybris.platform.basecommerce.enums.InStockStatus

def sku = '${SKU}'
def out = [:]

def pq = new FlexibleSearchQuery("""
SELECT {p.pk},{p.code},{cv.version},{c.id}
FROM {Product AS p
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code}=?sku
ORDER BY {c.id},{cv.version}
""")
pq.addQueryParameter('sku', sku)
pq.resultClassList = [PK.class, String.class, String.class, String.class]
out.all = flexibleSearchService.search(pq).result.collect {
  def p = modelService.get(it[0])
  [
    pk: it[0].toString(),
    code: it[1],
    cv: it[2],
    cat: it[3],
    approval: p.approvalStatus?.code,
    unit: p.unit?.code,
    catalogVersion: p.catalogVersion?.pk?.toString()
  ]
}

// How many in au Online?
out.auOnline = out.all.findAll { it.cat == 'auProductCatalog' && it.cv == 'Online' }
out.auStaged = out.all.findAll { it.cat == 'auProductCatalog' && it.cv == 'Staged' }
out.other = out.all.findAll { it.cat != 'auProductCatalog' }

// Duplicate Online products in same catalog? keep first Online, unapprove/check others
def force = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'forceInStock')
def store = baseStoreService.getBaseStoreForUid('au')

// Stock via catalog-version-aware productService
try {
  def cv = catalogVersionService.getCatalogVersion('auProductCatalog', 'Online')
  sessionService.setAttribute('currentSite', baseSiteService.getBaseSiteForUID('au'))
  def p = productService.getProductForCode(cv, sku)
  out.stock = [
    level: commerceStockService.getStockLevelForProductAndBaseStore(p, store),
    status: commerceStockService.getStockLevelStatusForProductAndBaseStore(p, store)?.code,
    pk: p.pk.toString()
  ]
} catch (Exception e) {
  out.stockErr = e.class.simpleName + ':' + e.message?.take(200)
}

// Check warehouse stock total for site
def site = baseSiteService.getBaseSiteForUID('au')
def whCodes = [] as Set
site?.stores?.each { st -> st.warehouses?.each { if (it.code) whCodes << it.code } }
whCodes << 'VirtualWarehouse-au'
def slq = new FlexibleSearchQuery("""
SELECT {sl.pk} FROM {StockLevel AS sl JOIN Warehouse AS w ON {sl.warehouse}={w.pk}}
WHERE {sl.productCode}=?sku
""")
slq.addQueryParameter('sku', sku)
slq.resultClassList = [PK.class]
out.siteStock = []
flexibleSearchService.search(slq).result.each { pk ->
  def sl = modelService.get(pk)
  if (whCodes.contains(sl.warehouse.code)) {
    out.siteStock << [wh: sl.warehouse.code, avail: sl.available, status: sl.inStockStatus?.code, reserved: sl.reserved]
  }
}

// If multiple Online in auProductCatalog - that's the bug
if (out.auOnline.size() > 1) {
  out.dupOnline = true
  // keep lowest pk Online, check others
  def keep = out.auOnline.sort { it.pk }[0]
  out.keepOnline = keep
}

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  else console.log('HAC', data.executionResult);

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

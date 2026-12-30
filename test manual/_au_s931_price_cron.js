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
    timeout: 300000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  // OCC price
  const p = await (await ctx.get(`${OCC}/products/${SKU}?fields=code,name,price,price(FULL),purchasable`)).json();
  console.log('OCC price', JSON.stringify({ code: p.code, name: p.name, price: p.price, purchasable: p.purchasable }, null, 2));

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
import de.hybris.platform.europe1.model.PriceRowModel
import de.hybris.platform.catalog.enums.ArticleApprovalStatus

def sku = '${SKU}'
def out = [:]
def force = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'forceInStock')

// price rows
def prq = new FlexibleSearchQuery("""
SELECT {pr.pk} FROM {PriceRow AS pr
  JOIN Product AS p ON {pr.product}={p.pk}
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {p.code}=?sku AND {c.id}='auProductCatalog'
""")
prq.addQueryParameter('sku', sku)
prq.resultClassList = [PK.class]
out.prices = flexibleSearchService.search(prq).result.collect { pk ->
  def pr = modelService.get(pk)
  [pk: pk.toString(), price: pr.price, currency: pr.currency?.isocode, net: pr.net, ug: pr.ug?.code, cv: pr.product?.catalogVersion?.version]
}

// force stock ALL rows again
def slq = new FlexibleSearchQuery("SELECT {pk} FROM {StockLevel} WHERE {productCode}=?sku")
slq.addQueryParameter('sku', sku)
slq.resultClassList = [PK.class]
def n = 0
flexibleSearchService.search(slq).result.each { pk ->
  def sl = modelService.get(pk)
  sl.available = 99
  sl.inStockStatus = force
  try { sl.reserved = 0 } catch (Exception e) {}
  modelService.save(sl)
  n++
}
out.stockRows = n

// Trigger stock notification / solr if jobs exist
out.jobs = []
['au-tokoStockNotificationJob','tokoStockNotificationJob','au-solrPartialUpdateJob','auProductIndexJob','au-productIndexJob'].each { code ->
  try {
    def jq = new FlexibleSearchQuery("SELECT {pk} FROM {CronJob} WHERE {code}=?c")
    jq.addQueryParameter('c', code)
    jq.resultClassList = [PK.class]
    def pk = flexibleSearchService.search(jq).result.find()
    if (!pk) { out.jobs << [code: code, missing: true]; return }
    def job = modelService.get(pk)
    cronJobService.performCronJob(job, true)
    out.jobs << [code: code, result: job.result?.code, status: job.status?.code]
  } catch (Exception e) {
    out.jobs << [code: code, err: e.message?.take(120)]
  }
}

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 300000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  else console.log('HAC', data.executionResult);

  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: SKU }, quantity: 1 },
  });
  console.log('add', add.status());

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

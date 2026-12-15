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
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36' },
  });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0, failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.basecommerce.enums.InStockStatus
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import java.util.zip.ZipInputStream
import java.nio.charset.StandardCharsets

def MY = 'nganguyenww123@gmail.com'
def store = baseStoreService.getBaseStoreForUid('au')
def map = new LinkedHashMap(store.getProperty('lowStockAlertEmailRecipients') ?: [:])
def ta = map.keySet().find { it.code == 'TA0201' }
def emailService = spring.getBean('emailService')
def mine = emailService.getOrCreateEmailAddressForEmail(MY, MY)
def taEmails = new ArrayList(map[ta] ?: [])
if (!taEmails.any { it.emailAddress?.equalsIgnoreCase(MY) }) {
  taEmails.add(mine)
  map[ta] = taEmails
  store.setProperty('lowStockAlertEmailRecipients', map)
  modelService.save(store)
}
ta.stockLevelThreshold = 1000
modelService.save(ta)

def sku = 'SM-T670NZKAXSA'
def q = new FlexibleSearchQuery("SELECT {sl.pk} FROM {StockLevel AS sl JOIN Warehouse AS w ON {sl.warehouse}={w.pk}} WHERE {sl.productCode}=?c AND {w.code}=?w")
q.addQueryParameter('c', sku)
q.addQueryParameter('w', 'VirtualWarehouse-au')
def rows = flexibleSearchService.search(q).result
if (!rows) {
  def q2 = new FlexibleSearchQuery("SELECT {sl.pk} FROM {StockLevel AS sl} WHERE {sl.productCode}=?c")
  q2.addQueryParameter('c', sku)
  rows = flexibleSearchService.search(q2).result
}
if (!rows) return JsonOutput.toJson([err: 'no StockLevel rows for ' + sku])

def sl = rows[0]
def before = [pk: sl.pk.toString(), wh: sl.warehouse?.code, avail: sl.available, status: sl.inStockStatus?.code]
sl.available = 5
sl.inStockStatus = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'notSpecified')
modelService.save(sl)
modelService.refresh(sl)

def p = productService.getProductForCode(ta.catalogVersion, sku)
def commerceAfter = commerceStockService.getStockLevelForProductAndBaseStore(p, store)

def job = cronJobService.getCronJob('toko-lowStockAlertEmailJob')
cronJobService.performCronJob(job, true)
modelService.refresh(job)

def logText = ''
try {
  def media = job.logFiles[-1]
  def data = mediaService.getDataFromMedia(media)
  def zis = new ZipInputStream(new ByteArrayInputStream(data))
  def e = zis.nextEntry
  while (e != null) {
    def buf = new ByteArrayOutputStream()
    byte[] tmp = new byte[4096]
    int n
    while ((n = zis.read(tmp)) > 0) buf.write(tmp, 0, n)
    logText += new String(buf.toByteArray(), StandardCharsets.UTF_8)
    e = zis.nextEntry
  }
  zis.close()
} catch (Exception ex) { logText = ex.message }

def lines = (logText ?: '').split('\\n').findAll { l ->
  def x = l.toLowerCase()
  x.contains('ta0201') || x.contains('succes') || x.contains('cannot send') || x.contains('firing') || x.contains('sm-t670') || x.contains('sending email') || x.contains('product list') || x.contains('availability')
}.take(50)

JsonOutput.toJson([
  emails: taEmails.collect { it.emailAddress },
  thr: ta.stockLevelThreshold,
  set: [sku: sku, before: before, afterAvail: sl.available, commerceAfter: commerceAfter?.toString()],
  job: [status: job.status?.code, result: job.result?.code, start: job.startTime?.toString(), end: job.endTime?.toString()],
  lines: lines
])
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' }, timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 60).join('\\n')); process.exit(1); }
  console.log(data.executionResult);
  await ctx.dispose();
})();

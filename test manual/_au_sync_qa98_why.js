const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'QA98QN90FAWXXY';
const JOB = '0007ZYQ2';
const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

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
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  async function groovy(script) {
    const res = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: 'false' },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      console.error(data.stacktraceText.split('\n').slice(0, 100).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  const dig = await groovy(`
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [schedules: [], pending: null]
def jq = new FlexibleSearchQuery('SELECT {pk} FROM {CronJob} WHERE {code}=?c')
jq.addQueryParameter('c', '${JOB}')
def cj = flexibleSearchService.search(jq).result[0]

cj.scheduleMedias.each { m ->
  def row = [pk: m.pk.toString(), type: m.itemtype, code: m.code]
  try {
    def type = typeService.getComposedTypeForClass(m.class)
    row.attrs = type.declaredattributedescriptors.collect { it.qualifier }.sort()
  } catch (Exception ignore) {}
  try {
    def stream = mediaService.getStreamFromMedia(m)
    def text = new String(stream.getBytes(), 'UTF-8')
    row.len = text.length()
    row.text = text.take(2500)
  } catch (Exception e) {
    row.readErr = e.toString().take(250)
    // try getURL / data
    try { row.location = m.location } catch (Exception ignore) {}
    try { row.realFileName = m.realFileName } catch (Exception ignore) {}
  }
  out.schedules << row
}

// pending attrs on ItemSyncTimestamp for staged product
def q = new FlexibleSearchQuery("SELECT {p.pk} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}} WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Staged'")
q.addQueryParameter('c', '${SKU}')
def s = flexibleSearchService.search(q).result[0]
def tq = new FlexibleSearchQuery('SELECT {pk} FROM {ItemSyncTimestamp} WHERE {sourceItem}=?s ORDER BY {lastSyncTime} DESC')
tq.addQueryParameter('s', s)
def t = flexibleSearchService.search(tq).result[0]
out.pending = [
  pendingAttributes: modelService.getAttributeValue(t, 'pendingAttributes')?.toString()?.take(1000),
  pendingAttributeQualifiers: modelService.getAttributeValue(t, 'pendingAttributeQualifiers')?.toString()?.take(1000),
  outdated: modelService.getAttributeValue(t, 'outdated')?.toString(),
  lastSyncTime: t.lastSyncTime?.toString(),
  ownerJob: t.pendingAttributesOwnerJob?.code ?: t.pendingAttributesOwnerJob?.toString()?.take(120),
  scheduledTurn: modelService.getAttributeValue(t, 'pendingAttributesScheduledTurn')?.toString()
]

JsonOutput.toJson(out)
  `);
  console.log(dig);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

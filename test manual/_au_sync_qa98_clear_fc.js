const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'QA98QN90FAWXXY';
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

  async function groovy(script, commit = false) {
    const res = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: String(!!commit) },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      console.error(data.stacktraceText.split('\n').slice(0, 80).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  const result = await groovy(`
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def q = new FlexibleSearchQuery("SELECT {p.pk} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}} WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Staged'")
q.addQueryParameter('c', '${SKU}')
def staged = flexibleSearchService.search(q).result[0]

def before = modelService.getAttributeValue(staged, 'productFeatureComponents')
def beforeCount = before?.size() ?: 0
def toRemove = before ? new ArrayList(before) : []

staged.productFeatureComponents = null
modelService.save(staged)

// remove orphan component items from Staged (optional cleanup so they don't linger)
def removed = 0
toRemove.each { comp ->
  try {
    modelService.remove(comp)
    removed++
  } catch (Exception e) {
    // ignore remove failures; relation already cleared
  }
}

modelService.refresh(staged)
def afterCount = modelService.getAttributeValue(staged, 'productFeatureComponents')?.size() ?: 0

// pending timestamp check
def pending = null
try {
  def tq = new FlexibleSearchQuery('SELECT {pk} FROM {ItemSyncTimestamp} WHERE {sourceItem}=?s ORDER BY {lastSyncTime} DESC')
  tq.addQueryParameter('s', staged)
  def t = flexibleSearchService.search(tq).result[0]
  if (t) {
    pending = [
      qualifiers: modelService.getAttributeValue(t, 'pendingAttributeQualifiers')?.toString(),
      outdated: modelService.getAttributeValue(t, 'outdated')?.toString()
    ]
  }
} catch (Exception ignore) {}

JsonOutput.toJson([
  code: staged.code,
  cv: 'Staged',
  beforeCount: beforeCount,
  afterCount: afterCount,
  componentsRemoved: removed,
  approvalUnchanged: staged.approvalStatus?.code,
  pending: pending
])
  `, true);

  console.log(result);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

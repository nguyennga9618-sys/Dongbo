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

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def q = new FlexibleSearchQuery("SELECT {p.pk} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}} WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}=?v")
q.addQueryParameter('c', '${SKU}')
q.addQueryParameter('v', 'Staged')
def s = flexibleSearchService.search(q).result[0]
q.addQueryParameter('v', 'Online')
def o = flexibleSearchService.search(q).result[0]

def keyOf = { c ->
  def lang = (c.language ?: '-').toString()
  def col = c.columnPosition?.toString() ?: '-'
  def desk = c.desktopImage?.qualifier ?: c.desktopImage?.name ?: '-'
  def desc = (c.longDescription ?: '').take(40)
  lang + '|' + col + '|' + desk + '|' + desc
}

def staged = (modelService.getAttributeValue(s, 'productFeatureComponents') as List).collect { c ->
  [pk: c.pk.toString(), key: keyOf(c), lang: c.language?.toString(), col: c.columnPosition, desk: c.desktopImage?.qualifier ?: c.desktopImage?.name, hasFeatures: (c.features?.size() ?: 0)]
}
def onlineKeys = (modelService.getAttributeValue(o, 'productFeatureComponents') as List).collect { keyOf(it) } as Set
def missing = staged.findAll { !onlineKeys.contains(it.key) }

JsonOutput.toJson([
  staged: staged.size(),
  online: onlineKeys.size(),
  missingOnOnline: missing,
  tip: 'Sync these TokoProductFeatureComponent PKs (Staged) to Online first, then sync product again'
])
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 80).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const CODE = 'QA55S95FAW';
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
      console.error(data.stacktraceText.split('\n').slice(0, 80).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  const dig = await groovy(`
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def load = { ver ->
  def q = new FlexibleSearchQuery("SELECT {p.pk} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}} WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}=?v")
  q.addQueryParameter('c', '${CODE}')
  q.addQueryParameter('v', ver)
  def r = flexibleSearchService.search(q).result
  r ? r[0] : null
}
def s = load('Staged')
def o = load('Online')
def out = [
  code: '${CODE}',
  staged: s ? [pk: s.pk.toString(), type: s.itemtype, approval: s.approvalStatus?.code, modified: s.modifiedtime?.toString()] : null,
  online: o ? [pk: o.pk.toString(), type: o.itemtype, approval: o.approvalStatus?.code, modified: o.modifiedtime?.toString()] : null,
]

if (s) {
  try {
    out.variantsStaged = s.variants?.collect { [code: it.code, approval: it.approvalStatus?.code] }
  } catch (Exception ignore) {}
}
if (o) {
  try {
    out.variantsOnline = o.variants?.collect { [code: it.code, approval: it.approvalStatus?.code] }
  } catch (Exception ignore) {}
}

if (s) {
  def tq = new FlexibleSearchQuery('SELECT {pk} FROM {ItemSyncTimestamp} WHERE {sourceItem}=?s ORDER BY {lastSyncTime} DESC')
  tq.addQueryParameter('s', s)
  def ts = flexibleSearchService.search(tq).result
  out.tsCount = ts.size()
  out.ts = ts.collect { t ->
    [
      lastSync: t.lastSyncTime?.toString(),
      outdated: modelService.getAttributeValue(t, 'outdated')?.toString(),
      pendingQualifiers: modelService.getAttributeValue(t, 'pendingAttributeQualifiers')?.toString(),
      pendingAttrs: modelService.getAttributeValue(t, 'pendingAttributes')?.toString()?.take(300),
      targetPk: t.targetItem?.pk?.toString(),
      targetApproval: t.targetItem?.approvalStatus?.code
    ]
  }
}

JsonOutput.toJson(out)
  `);
  console.log(dig);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

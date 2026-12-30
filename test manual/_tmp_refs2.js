const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: {
      commit: 'false',
      scriptType: 'groovy',
      script: `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def find = { String sku ->
  def q = new FlexibleSearchQuery("""
    SELECT {p.pk} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
  """)
  q.addQueryParameter('c', sku)
  flexibleSearchService.search(q).result[0]
}

def out = [:]

['SM-A576BZVIATS', 'SM-R420NZKAASA', 'SM-S948BZKAATS'].each { sku ->
  def p = find(sku)
  if (!p) { out[sku] = [missing: true]; return }
  def row = [pk: p.pk.toString()]
  try { row.externalServiceTypes = (p.externalServiceTypes ?: []).collect { it.code?.toString() } } catch (e) { row.estErr = e.message?.take(60) }
  try { row.approval = p.approvalStatus?.code?.toString() } catch (e) { row.appErr = e.message?.take(60) }

  // references
  try {
    def rq = new FlexibleSearchQuery("""
      SELECT {t.code}, {tp.code}
      FROM {ProductReference AS r JOIN ProductReferenceTypeEnum AS t ON {r.referenceType}={t.pk} JOIN Product AS tp ON {r.target}={tp.pk}}
      WHERE {r.source}=?pk
    """)
    rq.addQueryParameter('pk', p.pk)
    rq.setResultClassList([String.class, String.class])
    row.refs = flexibleSearchService.search(rq).result.collect { r -> [t: r[0]?.toString(), target: r[1]?.toString()?.take(50)] }.take(30)
  } catch (e) { row.refsErr = e.message?.take(80) }

  out[sku] = row
}

JsonOutput.toJson(out)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  console.log(JSON.stringify(JSON.parse(data.executionResult || '{}'), null, 2));
})().catch((e) => { console.error(e); process.exit(1); });

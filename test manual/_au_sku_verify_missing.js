const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const API = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

const skus = [
  'QA65QN800DWXXY',
  'QA65QN900DWXXY',
  'QA55Q6FAAWXXY',
  'QA65Q6FAAWXXY',
  'QA75Q6FAAWXXY',
  'SM-A576BZVOATS',
  'SM-A576BZKAATS',
  'SM-S938BZKAATS',
  'SM-F966BZKAATS',
  'SM-S936BZKAATS',
  'DV90BB9440GHSA',
  'QA65LS03DAWXXY',
  'QA75Q70DAWXXY',
  'QA65S90DAEXXY',
];

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('csrf');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const lit = skus.map((s) => "'" + s.replace(/'/g, "''") + "'").join(',');
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def codes = [${lit}]
def out = [:]
codes.each { c ->
  def q = new FlexibleSearchQuery("""
SELECT {p.code},{cv.version}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {p.code}=?c AND {cat.id}='auProductCatalog'
""")
  q.addQueryParameter('c', c)
  q.resultClassList = [String.class, String.class]
  out[c] = flexibleSearchService.search(q).result.collect { [code: it[0], ver: it[1]] }
}
JsonOutput.toJson(out)
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
    process.exit(1);
  }
  const bo = JSON.parse(data.executionResult);
  const out = [];
  for (const sku of skus) {
    const occ = await ctx.get(`${API}/products/${encodeURIComponent(sku)}?fields=code,name,purchasable`, {
      headers: { Accept: 'application/json' },
    });
    let name = null;
    let purch = null;
    if (occ.ok()) {
      const j = await occ.json();
      name = j.name;
      purch = j.purchasable;
    }
    // prod searchapi quick check
    const web = await ctx.get(
      `https://searchapi.samsung.com/v6/front/b2c/product/finder/global?type=01010000&siteCode=au&start=1&num=1&onlyFilterInfoYN=N&searchValue=${encodeURIComponent(sku)}`
    );
    out.push({
      sku,
      inBO: (bo[sku] || []).length > 0,
      boVers: bo[sku],
      occStg2: occ.status(),
      name,
      purch,
      webStatus: web.status(),
    });
  }
  console.log(JSON.stringify(out, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

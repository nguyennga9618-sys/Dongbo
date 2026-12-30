const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('csrf');
  return m[1];
}

function collectModels(json) {
  const out = [];
  const walk = (o, path = []) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach((x, i) => walk(x, path.concat(i)));
    const code = o.modelCode || o.sku || o.modelName;
    if (typeof o.modelCode === 'string' && o.modelCode.length > 6) {
      out.push({
        modelCode: o.modelCode,
        name: o.fmyEngName || o.modelName || o.displayName || o.chipLocalName || null,
        family: o.familyId || o.fmyId || null,
        shopYN: o.shopYN || o.ecommerceYN || o.buyYN || null,
      });
    }
    if (Array.isArray(o.modelList)) {
      o.modelList.forEach((m) => {
        if (typeof m === 'string') out.push({ modelCode: m });
        else walk(m, path.concat('modelList'));
      });
    }
    Object.values(o).forEach((v) => walk(v, path));
  };
  walk(json);
  // dedupe by modelCode
  const map = new Map();
  out.forEach((x) => {
    if (!map.has(x.modelCode)) map.set(x.modelCode, x);
  });
  return [...map.values()];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });

  const types = ['01010000', '04010000']; // mobile + tv
  let models = [];
  for (const type of types) {
    const url = `https://searchapi.samsung.com/v6/front/b2c/product/finder/global?type=${type}&siteCode=au&start=1&num=100&sort=newest&onlyFilterInfoYN=N`;
    const json = await (await ctx.get(url)).json();
    models.push(...collectModels(json));
  }
  // unique
  const uniq = new Map();
  models.forEach((m) => uniq.set(m.modelCode, m));
  models = [...uniq.values()];
  console.error('models', models.length);

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const missing = [];
  const batchSize = 50;
  const codes = models.map((m) => m.modelCode);
  for (let i = 0; i < codes.length; i += batchSize) {
    const batch = codes.slice(i, i + batchSize);
    const lit = batch.map((c) => "'" + c.replace(/'/g, "''") + "'").join(',');
    const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def codes=[${lit}]
def found=[] as Set
def q=new FlexibleSearchQuery("""
SELECT DISTINCT {p.code} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {c.id}='auProductCatalog' AND {p.code} IN (?codes)
""")
q.addQueryParameter('codes', codes)
q.resultClassList=[String.class]
q.count=500
flexibleSearchService.search(q).result.each{ found << it }
JsonOutput.toJson([missing: codes.findAll{ !found.contains(it) }])
`;
    const res = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: 'false' },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      console.error(data.stacktraceText.split('\n').slice(0, 20).join('\n'));
      process.exit(1);
    }
    missing.push(...JSON.parse(data.executionResult).missing);
  }

  const missingModels = missing
    .map((code) => uniq.get(code))
    .filter(Boolean)
    // prefer real sellable-looking SKUs
    .filter((m) => /^(SM-|QA|QE|WW|RF|DV)/i.test(m.modelCode) && !m.modelCode.startsWith('F-'));

  // verify first few on prod PD via common buy URL patterns / model API
  const picks = [];
  for (const m of missingModels.slice(0, 25)) {
    const sku = m.modelCode;
    const checks = {};
    // hybris api product family
    const api1 = await ctx.get(
      `https://searchapi.samsung.com/v6/front/b2c/product/card/detail/global?siteCode=au&modelList=${encodeURIComponent(sku)}&commonCodeYN=N`
    );
    checks.cardStatus = api1.status();
    let cardOk = false;
    if (api1.ok()) {
      const t = await api1.text();
      cardOk = t.includes(sku);
      checks.cardHasSku = cardOk;
    }
    // STG2 BO already known missing
    if (cardOk) picks.push({ ...m, ...checks });
    if (picks.length >= 8) break;
  }

  console.log(
    JSON.stringify(
      {
        totalModels: models.length,
        missingFromBO: missing.length,
        missingSellableLike: missingModels.length,
        examples: picks,
        moreMissing: missingModels.slice(0, 20).map((m) => m.modelCode),
      },
      null,
      2
    )
  );
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

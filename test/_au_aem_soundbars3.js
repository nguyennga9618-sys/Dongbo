const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKUS = ['HW-Q990D/XY', 'HW-S801D/XY', 'HW-S61D/XY', 'HW-B750D/XY'];

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  // www site search pages
  for (const q of ['HW-Q990D', 'HW-B750D', 'Q990D', 'B750D']) {
    const u = `https://www.samsung.com/au/search/?searchvalue=${encodeURIComponent(q)}`;
    const r = await ctx.get(u, { failOnStatusCode: false });
    const html = await r.text();
    const hrefs = [...html.matchAll(/href="(\/au\/[^"]*(?:q990d|b750d|soundbar)[^"]*)"/gi)].map((m) => m[1]);
    const uniq = [...new Set(hrefs)].slice(0, 20);
    console.log('www search', q, r.status(), uniq);
  }

  // related model cards - try nearby year models that might share family
  for (const sku of ['HW-Q990C/XY', 'HW-Q990D/XN', 'HW-Q990F/XY', 'HW-B750C/XY', 'HW-B750F/XY', 'HW-Q990D/ZA']) {
    const api =
      'https://searchapi.samsung.com/v6/front/b2c/product/card/detail/global?siteCode=au&modelList=' +
      encodeURIComponent(sku) +
      '&saleSkuYN=N&onlyRequestSkuYN=N';
    const r = await ctx.get(api, { failOnStatusCode: false });
    const j = await r.json();
    const list = j?.response?.resultData?.productList || [];
    const models = [];
    for (const fam of list) {
      for (const m of fam.modelList || []) {
        models.push({ family: fam.fmyMarketingName, code: m.modelCode, pdp: m.pdpUrl });
      }
    }
    console.log('related', sku, models.length ? models : 'empty');
  }

  // HAC existence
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

def skus = ${JSON.stringify(SKUS)}
def out = [:]
skus.each { sku ->
  def q = new FlexibleSearchQuery("""
    SELECT {p.pk}
    FROM {Product AS p
      JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
      JOIN Catalog AS c ON {cv.catalog}={c.pk}}
    WHERE {p.code}=?c AND {c.id} LIKE 'au%' AND {cv.version}='Online'
  """)
  q.addQueryParameter('c', sku)
  out[sku] = flexibleSearchService.search(q).result.collect { p ->
    [
      code: p.code,
      name: p.name?.toString()?.take(100),
      catalog: p.catalogVersion?.catalog?.id,
      approval: p.approvalStatus?.code?.toString(),
      url: (try { modelService.getAttributeValue(p,'url')?.toString() } catch(Exception e){ null })
    ]
  }
}
JsonOutput.toJson(out)
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 20).join('\n'));
  console.log('HAC', data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

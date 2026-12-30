const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const picks = [
  'SM-F976BZKDATS',
  'SM-F971BZKDATS',
  'SM-F776BZKAATS',
  'SM-A576BZKAATS',
  'QA65QN800DWXXY',
  'QA55Q6FAAWXXY',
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

  const lit = picks.map((s) => "'" + s + "'").join(',');
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def out=[:]
[${lit}].each { c ->
  def q=new FlexibleSearchQuery("""
SELECT {cv.version} FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {p.code}=?c AND {cat.id}='auProductCatalog'
""")
  q.addQueryParameter('c', c)
  q.resultClassList=[String.class]
  out[c]=flexibleSearchService.search(q).result
}
JsonOutput.toJson(out)
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 120000,
  });
  const bo = JSON.parse((await res.json()).executionResult);

  const out = [];
  for (const sku of picks) {
    // finder local search
    const finder = await (
      await ctx.get(
        `https://searchapi.samsung.com/v6/front/b2c/product/finder/global?type=01010000&siteCode=au&start=1&num=20&sort=newest&onlyFilterInfoYN=N`
      )
    ).json();
    const blob = JSON.stringify(finder);
    const onFinder = blob.includes(sku);

    // model detail API
    const detailUrl = `https://searchapi.samsung.com/v6/front/b2c/product/card/detail/global?siteCode=au&modelList=${sku}&commonCodeYN=N&saleSkuYN=N`;
    const detailRes = await ctx.get(detailUrl);
    const detailText = await detailRes.text();
    const onDetail = detailText.includes(sku);

    // prod PD guess for fold
    const pages = [
      `https://www.samsung.com/au/smartphones/galaxy-z-fold7/buy/?modelCode=${sku}`,
      `https://www.samsung.com/au/smartphones/galaxy-z-flip7/buy/?modelCode=${sku}`,
      `https://www.samsung.com/au/smartphones/galaxy-a/galaxy-a57-5g/buy/?modelCode=${sku}`,
      `https://www.samsung.com/au/tvs/qled-tv/buy/?modelCode=${sku}`,
    ];
    let pageHit = null;
    for (const p of pages) {
      const r = await ctx.get(p, { maxRedirects: 5 });
      const t = await r.text();
      if (r.status() === 200 && (t.includes(sku) || t.toLowerCase().includes('modelcode'))) {
        // soft check
        if (t.includes(sku) || /buy spa|product-details|model/i.test(t)) {
          pageHit = { url: p, status: r.status(), hasSku: t.includes(sku), len: t.length };
          if (t.includes(sku)) break;
        }
      }
    }

    out.push({
      sku,
      inBO: (bo[sku] || []).length > 0,
      boVers: bo[sku],
      onFinder,
      onDetailApi: onDetail,
      detailStatus: detailRes.status(),
      pageHit,
    });
  }

  console.log(JSON.stringify(out, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

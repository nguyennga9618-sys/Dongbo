const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMS_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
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

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def rq = new FlexibleSearchQuery("""
SELECT {pr.pk}
FROM {ProductReference AS pr
  JOIN Product AS sp ON {pr.source}={sp.pk}
  JOIN Product AS tp ON {pr.target}={tp.pk}
  JOIN CatalogVersion AS cv ON {sp.catalogVersion}={cv.pk}
  JOIN Catalog AS c ON {cv.catalog}={c.pk}
  JOIN ProductReferenceTypeEnum AS t ON {pr.referenceType}={t.pk}}
WHERE {sp.code}='SM-S921BZVCTHL' AND {tp.code}='SM-R930NZEAASA'
  AND {c.id} LIKE 'th%' AND {t.code} IN ('ACCESSORIES','SELECTION_OF_RECOMMEND')
""")
rq.resultClassList = [PK.class]
def rows = flexibleSearchService.search(rq).result.collect { pk ->
  def pr = modelService.get(pk)
  def map = null
  try { map = pr.getProperty('cartLevelProductPromotionalPrice') } catch (Exception e) {
    try { map = pr.cartLevelProductPromotionalPrice } catch (Exception e2) {}
  }
  [
    pk: pk.toString(),
    catalog: pr.source?.catalogVersion?.catalog?.id,
    cv: pr.source?.catalogVersion?.version,
    type: pr.referenceType?.code,
    cartLevel: (map instanceof Map) ? map.collectEntries { k,v -> [(k?.toString()): v?.toString()] } : map?.toString(),
  ]
}

// also dump OCC related for TH add-on price
JsonOutput.toJson([refs: rows])
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 120000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\\n').slice(0, 30).join('\\n'));
    process.exit(1);
  }
  console.log(data.executionResult);

  // OCC TH
  const OCC = 'https://s2-sms-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/th';
  await ctx.get('https://stg2.shop.samsung.com/getcookie.html', { failOnStatusCode: false });
  for (const ep of [
    `/products/SM-S921BZVCTHL/references?referenceType=ACCESSORIES&fields=FULL`,
    `/products/SM-S921BZVCTHL/relatedCategorizedProducts?fields=DEFAULT&queryType=ACCESSORIES`,
    `/products/SM-R930NZEAASA?fields=code,price,price(FULL)`,
  ]) {
    const r = await ctx.get(OCC + ep, { failOnStatusCode: false });
    const t = await r.text();
    let brief;
    try {
      const j = JSON.parse(t);
      if (j.references || j.productReferences) {
        const refs = j.references || j.productReferences || [];
        brief = refs
          .filter((x) => (x.target?.code || x.code) === 'SM-R930NZEAASA' || true)
          .slice(0, 5)
          .map((x) => {
            const p = x.target || x;
            const priceBits = {};
            for (const k of Object.keys(p || {})) if (/price|promo|discount|save|was/i.test(k)) priceBits[k] = p[k];
            return { code: p.code, type: x.referenceType, ...priceBits };
          });
      } else if (j.products) {
        brief = j.products.slice(0, 5).map((p) => {
          const priceBits = {};
          for (const k of Object.keys(p || {})) if (/price|promo|discount|save|was/i.test(k)) priceBits[k] = p[k];
          return { code: p.code, ...priceBits };
        });
      } else {
        brief = { code: j.code, price: j.price };
      }
    } catch {
      brief = t.slice(0, 200);
    }
    console.log('\\nOCC', ep, r.status(), JSON.stringify(brief, null, 2));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

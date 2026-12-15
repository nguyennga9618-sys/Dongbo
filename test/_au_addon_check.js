const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'QA85QN90DAWXXY';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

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
  await ctx.get(COOKIE, { failOnStatusCode: false });

  // OCC FULL — look for addon-ish fields
  const r = await ctx.get(`${OCC}/products/${SKU}?fields=FULL`, { failOnStatusCode: false });
  const j = await r.json();
  const addonish = {
    status: r.status(),
    code: j.code,
    purchasable: j.purchasable,
    availableServices: (j.availableServices || []).map((s) => ({
      category: s.serviceCategory?.code,
      code: s.code || s.product?.code,
    })),
    productReferences: (j.productReferences || []).map((ref) => ({
      type: ref.referenceType,
      code: ref.target?.code,
      name: ref.target?.name,
    })),
    classifications: undefined,
  };
  // related / potential keys
  for (const k of Object.keys(j)) {
    if (/add.?on|partner|bundle|related|accessory|gift|upsell|cross/i.test(k)) {
      addonish[k] = j[k];
    }
  }
  console.log('OCC summary', JSON.stringify(addonish, null, 2));

  // relatedCategorizedProducts common for add-ons
  for (const queryType of ['ADDON', 'ADD_ON', 'T_ADDON', 'PERFECT_PARTNER', 'ACCESSORY', 'CROSSELLING', 'SIMILAR']) {
    for (const categoryPrefix of ['', 'au', 'AU']) {
      const url = `${OCC}/products/${SKU}/relatedCategorizedProducts?fields=SIMPLE_INFO&queryType=${queryType}${categoryPrefix ? `&categoryPrefix=${categoryPrefix}` : ''}`;
      const rr = await ctx.get(url, { failOnStatusCode: false });
      const body = await rr.text();
      if (rr.status() === 200 && body && body !== '{}' && !body.includes('"products":[]')) {
        console.log('related', queryType, categoryPrefix || '-', rr.status(), body.slice(0, 500));
      } else if (rr.status() !== 404 && rr.status() !== 400) {
        console.log('related', queryType, categoryPrefix || '-', rr.status(), body.slice(0, 120));
      }
    }
  }

  // offers
  const offer = await ctx.get(`${OCC}/products/offers?productCodes=${SKU}&getAllOffers=true`, {
    failOnStatusCode: false,
  });
  console.log('offers', offer.status(), (await offer.text()).slice(0, 800));

  // HAC product references of addon types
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

def sku = '${SKU}'
def q = new FlexibleSearchQuery("""
  SELECT {c.id}, {cv.version}, {t.code}, {tp.code}, {tp.name}
  FROM {
    Product AS p
    JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
    JOIN Catalog AS c ON {cv.catalog}={c.pk}
    JOIN ProductReference AS r ON {r.source}={p.pk}
    JOIN ProductReferenceTypeEnum AS t ON {r.referenceType}={t.pk}
    JOIN Product AS tp ON {r.target}={tp.pk}
  }
  WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
""")
q.addQueryParameter('c', sku)
q.setResultClassList([String.class, String.class, String.class, String.class, String.class])
def refs = flexibleSearchService.search(q).result.collect {
  [catalog: it[0], version: it[1], type: it[2], target: it[3], name: it[4]?.toString()?.take(80)]
}

// also promotion rules that look like partner/addon for this sku
def ruleQ = new FlexibleSearchQuery('SELECT {pk} FROM {PromotionSourceRule} WHERE ({conditions} LIKE ?s OR {actions} LIKE ?s) AND ({actions} LIKE ?a OR {code} LIKE ?p OR {code} LIKE ?b)')
ruleQ.addQueryParameter('s', '%' + sku + '%')
ruleQ.addQueryParameter('a', '%partner%')
ruleQ.addQueryParameter('p', '%partner%')
ruleQ.addQueryParameter('b', '%bundle%')
def promos = flexibleSearchService.search(ruleQ).result.take(15).collect { rule ->
  [
    code: rule.code?.toString(),
    version: rule.version,
    status: rule.status?.code?.toString(),
    start: rule.startDate?.toString(),
    end: rule.endDate?.toString()
  ]
}

JsonOutput.toJson([refs: refs, partnerPromos: promos])
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 25).join('\n'));
  console.log('HAC', data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

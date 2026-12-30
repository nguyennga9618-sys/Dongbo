const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A576BZVOATS';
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

  const variants = [
    `${OCC}/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=ASURION&fields=FULL`,
    `${OCC}/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=ASURION&lang=en&curr=AUD`,
    `${OCC}/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=asurion`,
    `${OCC}/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=ASURION&newCXFlow=true`,
    `${OCC}/servicesv2/tradein/${SKU}`,
    `${OCC}/products/${SKU}?fields=availableServices(FULL),addedServices,code`,
  ];

  for (const u of variants) {
    const r = await ctx.get(u, { failOnStatusCode: false });
    const t = await r.text();
    let hint = t.slice(0, 180).replace(/\s+/g, ' ');
    try {
      const j = JSON.parse(t);
      if (j.serviceProductBranchGroup) {
        hint = JSON.stringify({
          validity: j.validity,
          products: j.serviceProductBranchGroup.serviceProducts?.length,
          cat: j.serviceProductBranchGroup.serviceCategory?.code,
          unavailable: j.serviceProductBranchGroup.serviceCategory?.unavailable,
        });
      } else if (j.availableServices) {
        const trade = j.availableServices.find((s) => (s.serviceCategory?.code || '').includes('trade'));
        hint = JSON.stringify({
          validity: trade?.validity,
          products: trade?.serviceProducts?.length || trade?.serviceProductBranchGroup?.serviceProducts?.length,
          unavailable: trade?.serviceCategory?.unavailable || trade?.unavailable,
          keys: trade ? Object.keys(trade) : null,
        });
      }
    } catch { }
    console.log(r.status(), u.replace(OCC, ''), hint);
  }

  // FULL availableServices trade node dump keys
  const full = await (await ctx.get(`${OCC}/products/${SKU}?fields=FULL`)).json();
  const trade = (full.availableServices || []).find((s) => (s.serviceCategory?.code || '').includes('trade'));
  console.log('\nFULL trade keys', trade && Object.keys(trade));
  console.log('FULL trade snippet', JSON.stringify(trade, null, 2).slice(0, 2500));

  // HAC: children under T_PHONE_SAMSUNG / T-ASURION-TRADEIN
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

def dump = { String code ->
  def q = new FlexibleSearchQuery("""
    SELECT {p.pk}
    FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
    WHERE {p.code}=?c AND {c.id}='auProductCatalog' AND {cv.version}='Online'
  """)
  q.addQueryParameter('c', code)
  def p = flexibleSearchService.search(q).result[0]
  if (!p) return [code:code, missing:true]
  def row = [code: code, approval: p.approvalStatus?.code?.toString(), type: p.itemtype?.code?.toString()]
  try { row.variantCount = (p.variants ?: []).size(); row.variantSample = (p.variants ?: []).take(5).collect{it.code} } catch (Exception e) { row.variantErr = e.class.simpleName }
  // product refs from this service product
  def rq = new FlexibleSearchQuery("""
    SELECT {t.code}, {tp.code}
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
  rq.addQueryParameter('c', code)
  rq.setResultClassList([String.class, String.class])
  row.refs = flexibleSearchService.search(rq).result.collect{[type:it[0]?.toString(), target:it[1]?.toString()]}.take(30)
  row.refCount = row.refs.size()
  return row
}

JsonOutput.toJson([
  asurion: dump('T-ASURION-TRADEIN'),
  samsungPhone: dump('T_PHONE_SAMSUNG'),
  applePhone: dump('T_PHONE_APPLE'),
  parkingNote: 'check shop parking separately'
])
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 25).join('\n'));
  console.log('\nHAC', data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

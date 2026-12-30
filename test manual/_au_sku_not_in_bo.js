const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

// category types: phones, tablets, watches, buds, tv, ha samples
const TYPES = [
  '01010000', // mobile
  '01020000', // tablet?
  '01030000',
  '04010000', // tv-ish
  '08010000',
];

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function extractSkus(payload) {
  const skus = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(walk);
    for (const [k, v] of Object.entries(o)) {
      if (
        typeof v === 'string' &&
        /^(SM-|QA|QE|QN|WW|WF|RF|RT|DV|VS|MZ-|MB-|NP|LS)/i.test(v) &&
        v.length >= 8 &&
        v.length <= 24 &&
        !v.includes(' ')
      ) {
        skus.add(v);
      }
      if (
        (k === 'modelCode' || k === 'sku' || k === 'modelList' || k === 'fmyChipList') &&
        typeof v === 'string'
      ) {
        v.split(',').forEach((x) => {
          const t = x.trim();
          if (t) skus.add(t);
        });
      }
      walk(v);
    }
  };
  walk(payload);
  return [...skus];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });

  const webSkus = new Set();
  const meta = [];

  for (const type of TYPES) {
    const url = `https://searchapi.samsung.com/v6/front/b2c/product/finder/global?type=${type}&siteCode=au&start=1&num=100&sort=newest&onlyFilterInfoYN=N`;
    try {
      const res = await ctx.get(url);
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        meta.push({ type, err: 'bad json', status: res.status() });
        continue;
      }
      const skus = extractSkus(json);
      skus.forEach((s) => webSkus.add(s));
      meta.push({ type, status: res.status(), found: skus.length });
    } catch (e) {
      meta.push({ type, err: String(e).slice(0, 120) });
    }
  }

  // also pull a few PD buy pages model codes from shop/aem newest phones
  const pages = [
    'https://www.samsung.com/au/smartphones/galaxy-s25/',
    'https://www.samsung.com/au/smartphones/galaxy-s25-ultra/',
    'https://www.samsung.com/au/smartphones/galaxy-z-fold7/',
    'https://www.samsung.com/au/smartphones/galaxy-a/galaxy-a57-5g/',
    'https://www.samsung.com/au/tvs/all-tvs/',
  ];
  for (const p of pages) {
    try {
      const html = await (await ctx.get(p)).text();
      const re = /SM-[A-Z0-9]+|QA\d+[A-Z0-9]+|WW\d+[A-Z0-9/]+|RF\d+[A-Z0-9]+/gi;
      const hits = html.match(re) || [];
      hits.forEach((s) => webSkus.add(s));
      meta.push({ page: p, hits: hits.length });
    } catch (e) {
      meta.push({ page: p, err: String(e).slice(0, 100) });
    }
  }

  const list = [...webSkus].sort();
  console.error('web sku count', list.length, JSON.stringify(meta));

  // HAC login
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  // check in batches
  const missing = [];
  const present = [];
  const batchSize = 40;
  for (let i = 0; i < list.length; i += batchSize) {
    const batch = list.slice(i, i + batchSize);
    const codesLiteral = batch.map((c) => "'" + c.replace(/'/g, "''") + "'").join(',');
    const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def codes = [${codesLiteral}]
def found = [] as Set
def q = new FlexibleSearchQuery("""
SELECT DISTINCT {p.code}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk} JOIN Catalog AS c ON {cv.catalog}={c.pk}}
WHERE {c.id}='auProductCatalog' AND {p.code} IN (?codes)
""")
q.addQueryParameter('codes', codes)
q.resultClassList = [String.class]
q.count = 500
flexibleSearchService.search(q).result.each { found << it }
def missing = codes.findAll { !found.contains(it) }
JsonOutput.toJson([found: found as List, missing: missing])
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
    const parsed = JSON.parse(data.executionResult);
    present.push(...parsed.found);
    missing.push(...parsed.missing);
  }

  // also confirm missing via OCC STG2
  const confirmed = [];
  for (const sku of missing.slice(0, 30)) {
    const occ = await ctx.get(
      `https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/${encodeURIComponent(sku)}?fields=code`,
      { headers: { Accept: 'application/json' } }
    );
    confirmed.push({
      sku,
      inBO: false,
      occStg2: occ.status(),
    });
  }

  const result = {
    webCount: list.length,
    inBoCount: new Set(present).size,
    missingCount: missing.length,
    missing: missing.slice(0, 40),
    sampleConfirmed: confirmed.filter((x) => x.occStg2 === 400 || x.occStg2 === 404).slice(0, 15),
    stillOnOcc: confirmed.filter((x) => x.occStg2 === 200).slice(0, 10),
  };
  console.log(JSON.stringify(result, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

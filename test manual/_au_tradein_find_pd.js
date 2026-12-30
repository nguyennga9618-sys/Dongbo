const { request } = require('playwright');

const PAGES = [
  'https://www.samsung.com/au/smartphones/galaxy-s25-ultra/buy/',
  'https://www.samsung.com/au/smartphones/galaxy-a56/buy/',
  'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25-ultra/buy/',
  'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-a57/buy/',
  'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-a56/buy/',
  'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s26-ultra/buy/?modelCode=SM-S948BZKAATS',
  'https://stg2.shop.samsung.com/au/shop/buy/SM-A576BZVOATS',
];

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: '*/*' },
  });
  await ctx.get('https://stg2.shop.samsung.com/getcookie.html', { failOnStatusCode: false });

  for (const u of PAGES) {
    try {
      const r = await ctx.get(u, { failOnStatusCode: false, maxRedirects: 5 });
      const html = await r.text();
      const trade = /trade[\s-]?in/i.test(html);
      const login = /AEM Sign In|j_reason/i.test(html);
      console.log(r.status(), trade ? 'TRADE' : 'no', login ? 'LOGIN' : '', u, '->', r.url());
    } catch (e) {
      console.log('ERR', u, e.message);
    }
  }

  await ctx.get('https://shop.samsung.com/getcookie.html', { failOnStatusCode: false }).catch(() => { });
  const occ = 'https://shop.samsung.com/tokocommercewebservices/v2/au';

  const finder = await (
    await ctx.get(
      'https://searchapi.samsung.com/v6/front/b2c/product/finder/global?type=01010000&siteCode=au&start=1&num=50&sort=newest&onlyFilterInfoYN=N',
      { failOnStatusCode: false }
    )
  ).json();
  const codes = [];
  for (const p of finder?.response?.resultData?.productList || []) {
    for (const m of p.modelList || []) {
      if (m.modelCode) {
        codes.push({
          code: m.modelCode,
          pdp: m.pdpUrl,
          tradeInPriceText: m.tradeInPriceText,
          tradeInYN: m.tradeInYN,
        });
      }
    }
  }
  console.log(
    'finder tradeIn signals',
    codes.filter((c) => c.tradeInPriceText || c.tradeInYN === 'Y').slice(0, 8)
  );
  console.log('finder null tradeIn', codes.filter((c) => !c.tradeInPriceText).length, '/', codes.length);

  let hit = 0;
  let withTradeCfg = 0;
  let checked = 0;
  for (const c of codes.slice(0, 40)) {
    checked++;
    const r = await ctx.get(`${occ}/products/${c.code}?fields=FULL`, { failOnStatusCode: false });
    if (r.status() !== 200) continue;
    const j = await r.json();
    const t = (j.availableServices || []).find((s) => (s.serviceCategory?.code || '') === 'tradein');
    if (!t) continue;
    withTradeCfg++;
    const svc = await (
      await ctx.get(`${occ}/servicesv2/externalService/${c.code}?categoryCode=tradein&provider=ASURION`, {
        failOnStatusCode: false,
      })
    )
      .json()
      .catch(() => ({}));
    const sp = svc.serviceProductBranchGroup?.serviceProducts?.length || 0;
    if (t.validity === true || svc.validity === true || sp > 0) {
      hit++;
      console.log('LIVE HIT', c.code, c.pdp, { v: t.validity, asu: svc.validity, sp });
    }
  }
  console.log('live checked', checked, 'withTradeCfg', withTradeCfg, 'hits', hit);

  const solr = await (
    await ctx.get(`${occ}/products/search?query=:relevance:allCategories:tradein&pageSize=3`, {
      failOnStatusCode: false,
    })
  )
    .json()
    .catch(() => ({}));
  console.log('live solr tradein', solr.pagination?.totalResults);

  // stg2: confirm site-wide asurion empty
  const stg = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  await ctx.get('https://stg2.shop.samsung.com/getcookie.html', { failOnStatusCode: false });
  const solr2 = await (
    await ctx.get(`${stg}/products/search?query=:relevance:allCategories:tradein&pageSize=3`, {
      failOnStatusCode: false,
    })
  )
    .json()
    .catch(() => ({}));
  console.log('stg2 solr tradein', solr2.pagination?.totalResults);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

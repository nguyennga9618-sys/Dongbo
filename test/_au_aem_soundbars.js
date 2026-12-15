const { request } = require('playwright');

const SKUS = ['HW-Q990D/XY', 'HW-S801D/XY', 'HW-S61D/XY', 'HW-B750D/XY'];

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  for (const sku of SKUS) {
    const api =
      'https://searchapi.samsung.com/v6/front/b2c/product/card/detail/global?siteCode=au&modelList=' +
      encodeURIComponent(sku) +
      '&saleSkuYN=N&onlyRequestSkuYN=N';
    const r = await ctx.get(api, { failOnStatusCode: false });
    let j;
    try {
      j = await r.json();
    } catch {
      console.log(sku, 'status', r.status(), 'non-json');
      continue;
    }

    const list = j?.response?.resultData?.productList || [];
    if (!list.length) {
      console.log(sku, 'NO_FAMILY status=', r.status(), 'msg=', j?.response?.statusMessage);
      continue;
    }

    let found = null;
    for (const fam of list) {
      for (const m of fam.modelList || []) {
        if ((m.modelCode || '').toUpperCase() === sku.toUpperCase()) {
          found = {
            family: fam.fmyMarketingName,
            group: fam.productGroupId,
            modelCode: m.modelCode,
            displayName: m.displayName,
            pdpUrl: m.pdpUrl,
            originPdpUrl: m.originPdpUrl,
            configuratorUrl: m.configuratorUrl,
          };
        }
      }
    }
    // if exact model not in list, still show first family urls
    if (!found) {
      const fam = list[0];
      const models = (fam.modelList || []).map((m) => ({
        modelCode: m.modelCode,
        pdpUrl: m.pdpUrl,
        displayName: m.displayName,
      }));
      console.log(sku, 'FAMILY_ONLY', fam.fmyMarketingName, JSON.stringify(models, null, 2));
      continue;
    }

    const hosts = ['https://www.samsung.com', 'https://p6-pre-qa2.samsung.com'];
    const checks = [];
    for (const host of hosts) {
      if (!found.pdpUrl) continue;
      const u = host + found.pdpUrl;
      const wr = await ctx.get(u, { failOnStatusCode: false, maxRedirects: 0 });
      checks.push({
        host,
        status: wr.status(),
        location: wr.headers().location || '',
      });
    }
    console.log(sku, JSON.stringify({ ...found, checks }, null, 2));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

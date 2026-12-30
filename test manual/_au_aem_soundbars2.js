const { request } = require('playwright');

const CANDIDATES = {
  'HW-Q990D/XY': [
    'HW-Q990D/XY',
    'HW-Q990DXY',
    'HW-Q990D',
    'HWQ990DXY',
    'QA-HW-Q990D/XY',
  ],
  'HW-B750D/XY': [
    'HW-B750D/XY',
    'HW-B750DXY',
    'HW-B750D',
    'HWB750DXY',
  ],
};

async function card(ctx, sku) {
  const api =
    'https://searchapi.samsung.com/v6/front/b2c/product/card/detail/global?siteCode=au&modelList=' +
    encodeURIComponent(sku) +
    '&saleSkuYN=N&onlyRequestSkuYN=N';
  const r = await ctx.get(api, { failOnStatusCode: false });
  const j = await r.json();
  return j?.response?.resultData?.productList || [];
}

async function finder(ctx, key) {
  const urls = [
    `https://searchapi.samsung.com/v6/front/b2c/product/finder/global?siteCode=au&start=1&num=12&type=01&key=${encodeURIComponent(key)}`,
    `https://searchapi.samsung.com/v6/front/b2c/product/finder/newglobal?siteCode=au&start=1&num=12&type=01&key=${encodeURIComponent(key)}`,
    `https://searchapi.samsung.com/v6/front/b2c/product/finder/global?siteCode=au&start=1&num=20&sort=newest&onlyFilterInfoYN=N&searchKeyword=${encodeURIComponent(key)}`,
  ];
  const out = [];
  for (const u of urls) {
    const r = await ctx.get(u, { failOnStatusCode: false });
    let j;
    try {
      j = await r.json();
    } catch {
      out.push({ u, status: r.status(), err: 'non-json' });
      continue;
    }
    const list = j?.response?.resultData?.productList || j?.response?.resultData?.modelList || [];
    const models = [];
    for (const fam of list) {
      if (fam.modelCode) {
        models.push({ modelCode: fam.modelCode, pdpUrl: fam.pdpUrl, name: fam.displayName || fam.fmyMarketingName });
      }
      for (const m of fam.modelList || []) {
        models.push({
          modelCode: m.modelCode,
          pdpUrl: m.pdpUrl,
          name: m.displayName,
          family: fam.fmyMarketingName,
        });
      }
    }
    out.push({ u: u.slice(0, 90), status: r.status(), count: models.length, models: models.slice(0, 15) });
  }
  return out;
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  for (const [label, codes] of Object.entries(CANDIDATES)) {
    console.log('\n====', label);
    for (const code of codes) {
      const list = await card(ctx, code);
      const hits = [];
      for (const fam of list) {
        for (const m of fam.modelList || []) {
          hits.push({
            req: code,
            family: fam.fmyMarketingName,
            modelCode: m.modelCode,
            pdpUrl: m.pdpUrl,
            name: m.displayName,
          });
        }
      }
      console.log('card', code, hits.length ? JSON.stringify(hits, null, 2) : 'empty');
    }
  }

  for (const key of ['Q990D', 'HW-Q990D', 'B750D', 'HW-B750D', 'S801D', 'S61D']) {
    console.log('\n==== finder', key);
    console.log(JSON.stringify(await finder(ctx, key), null, 2));
  }

  // www path guesses from sibling pattern
  const guesses = [
    '/au/audio-devices/soundbar/q990d-black-hw-q990d-xy/',
    '/au/audio-devices/soundbar/q990d-hw-q990d-xy/',
    '/au/audio-devices/soundbar/hw-q990d-xy/',
    '/au/audio-sound/soundbar/q990d-black-hw-q990d-xy/',
    '/au/audio-devices/soundbar/b750d-black-hw-b750d-xy/',
    '/au/audio-devices/soundbar/b750d-hw-b750d-xy/',
    '/au/audio-devices/soundbar/hw-b750d-xy/',
  ];
  for (const p of guesses) {
    for (const host of ['https://www.samsung.com', 'https://p6-pre-qa2.samsung.com']) {
      const u = host + p;
      const r = await ctx.get(u, { failOnStatusCode: false, maxRedirects: 0 });
      if (r.status() === 200 || (r.status() === 302 && (r.headers().location || '').includes(p.replace(/\/$/, '') + '.html'))) {
        console.log('HIT', r.status(), u);
      } else if (r.status() !== 404) {
        console.log('OTHER', r.status(), u, (r.headers().location || '').slice(0, 120));
      }
    }
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

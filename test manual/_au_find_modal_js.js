const { request } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0' },
  });

  // Get SPA index + find ngsw / asset manifest
  for (const base of ['https://shop.samsung.com/au/', 'https://stg2.shop.samsung.com/au/']) {
    const html = await (await ctx.get(base)).text();
    fs.writeFileSync(
      path.join(__dirname, `_au_shop_index_${base.includes('stg2') ? 'stg2' : 'prod'}.html`),
      html.slice(0, 50000)
    );
    const scripts = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    console.log('\n===', base, '===');
    console.log(
      'interesting',
      scripts.filter((s) => /\.js|main|chunk|delivery|checkout/i.test(s)).slice(0, 40)
    );
  }

  // Try common hybris storefront asset paths
  const candidates = [];
  const origins = [
    'https://shop.samsung.com',
    'https://stg2.shop.samsung.com',
    'https://s2-sma-api-cdn.ecom-stg.samsung.com',
    'https://api.shop.samsung.com',
  ];
  const paths = [
    '/au/main.js',
    '/main.js',
    '/au/assets/main.js',
    '/ngsw.json',
    '/au/ngsw.json',
    '/manifest.webmanifest',
  ];
  for (const o of origins) {
    for (const p of paths) {
      try {
        const r = await ctx.get(o + p, { timeout: 15000 });
        if (r.status() < 400) {
          candidates.push({ url: o + p, status: r.status(), len: (await r.text()).length });
        }
      } catch (_) {}
    }
  }
  console.log('candidates', candidates);

  // From prod index, follow module scripts
  const prodHtml = fs.readFileSync(path.join(__dirname, '_au_shop_index_prod.html'), 'utf8');
  const jsUrls = [...prodHtml.matchAll(/["']([^"']+\.js[^"']*)["']/g)]
    .map((m) => m[1])
    .filter((s) => s.includes('.js'))
    .map((s) => {
      if (s.startsWith('http')) return s;
      if (s.startsWith('//')) return 'https:' + s;
      if (s.startsWith('/')) return 'https://shop.samsung.com' + s;
      return null;
    })
    .filter(Boolean);
  const uniq = [...new Set(jsUrls)];
  console.log('prod js urls sample', uniq.slice(0, 50));

  const hits = [];
  for (const url of uniq.slice(0, 60)) {
    try {
      const t = await (await ctx.get(url, { timeout: 30000 })).text();
      if (
        t.includes('allDocuments') ||
        (t.includes('linkText') && (t.includes('summary') || t.includes('Important')))
      ) {
        for (const key of ['allDocuments', 'linkText', 'summary']) {
          let from = 0;
          let n = 0;
          while (n < 3) {
            const idx = t.indexOf(key, from);
            if (idx < 0) break;
            hits.push({
              url: url.slice(0, 160),
              key,
              ctx: t.slice(Math.max(0, idx - 120), idx + 220).replace(/\s+/g, ' '),
            });
            from = idx + key.length;
            n++;
          }
        }
      }
    } catch (_) {}
  }
  fs.writeFileSync(path.join(__dirname, '_au_fe_modal_hits2.json'), JSON.stringify(hits, null, 2));
  console.log('hits2', hits.length);
  console.log(JSON.stringify(hits.slice(0, 40), null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

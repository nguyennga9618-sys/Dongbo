const { request } = require('playwright');
const fs = require('fs');
const path = require('path');

async function collectScripts(ctx, base) {
  const r = await ctx.get(base);
  const html = await r.text();
  const scripts = [...html.matchAll(/src="([^"]+\.js[^"]*)"/g)].map((m) => {
    const s = m[1];
    if (s.startsWith('http')) return s;
    if (s.startsWith('//')) return 'https:' + s;
    if (s.startsWith('/')) return new URL(base).origin + s;
    return new URL(s, base).href;
  });
  return { status: r.status(), scripts, htmlLen: html.length };
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });

  const targets = [
    'https://shop.samsung.com/au/',
    'https://stg2.shop.samsung.com/au/',
  ];

  const hits = [];
  for (const base of targets) {
    const info = await collectScripts(ctx, base);
    console.log(base, info.status, 'scripts', info.scripts.length);
    // also try common lazy chunk patterns from html
    const chunkRefs = [
      ...info.html?.matchAll?.(/[A-Za-z0-9._/-]*delivery[A-Za-z0-9._/-]*\.js/gi) || [],
    ].map((m) => m[0]);
    console.log('html delivery js refs', chunkRefs.slice(0, 20));

    // Fetch a handful of main scripts and search
    const toFetch = info.scripts.filter((s) => /main|checkout|delivery|runtime|polyfill/i.test(s)).slice(0, 15);
    if (!toFetch.length) toFetch.push(...info.scripts.slice(0, 10));

    for (const url of toFetch) {
      try {
        const t = await (await ctx.get(url)).text();
        for (const key of [
          'allDocuments',
          'linkText',
          'important information',
          'Important Information',
          'delivery-mode-info',
          'deliveryModeInfo',
          'mode.summary',
          'summary',
        ]) {
          if (t.includes(key)) {
            const idx = t.indexOf(key);
            hits.push({
              env: base,
              url: url.slice(0, 120),
              key,
              ctx: t.slice(Math.max(0, idx - 80), idx + 160).replace(/\s+/g, ' '),
            });
          }
        }
      } catch (e) {
        console.log('fail', url, e.message.slice(0, 80));
      }
    }
  }

  // Broader: search CDN for delivery-related bundles via shop page modulepreload
  for (const base of targets) {
    const html = await (await ctx.get(base)).text();
    const preloads = [...html.matchAll(/href="([^"]+\.js[^"]*)"/g)].map((m) => m[1]);
    const abs = preloads.map((s) => {
      if (s.startsWith('http')) return s;
      if (s.startsWith('//')) return 'https:' + s;
      return new URL(base).origin + (s.startsWith('/') ? s : '/' + s);
    });
    for (const url of abs.slice(0, 40)) {
      try {
        const t = await (await ctx.get(url)).text();
        if (t.includes('allDocuments') || (t.includes('linkText') && t.includes('summary'))) {
          const idx = t.indexOf('allDocuments') >= 0 ? t.indexOf('allDocuments') : t.indexOf('linkText');
          hits.push({
            env: base,
            url: url.slice(0, 140),
            key: 'bundle',
            ctx: t.slice(Math.max(0, idx - 100), idx + 200).replace(/\s+/g, ' '),
          });
        }
      } catch (_) {}
    }
  }

  fs.writeFileSync(path.join(__dirname, '_au_fe_modal_hits.json'), JSON.stringify(hits, null, 2));
  console.log('hits', hits.length);
  console.log(JSON.stringify(hits.slice(0, 30), null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

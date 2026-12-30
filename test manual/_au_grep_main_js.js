const { request } = require('playwright');
const fs = require('fs');
const path = require('path');

function contexts(text, key, limit = 5) {
  const out = [];
  let from = 0;
  while (out.length < limit) {
    const idx = text.indexOf(key, from);
    if (idx < 0) break;
    out.push(text.slice(Math.max(0, idx - 150), idx + 250).replace(/\s+/g, ' '));
    from = idx + key.length;
  }
  return out;
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });

  // STG2 main.js
  const stgMain = await (await ctx.get('https://stg2.shop.samsung.com/au/main.js')).text();
  fs.writeFileSync(path.join(__dirname, '_au_stg2_main.js'), stgMain);
  console.log('stg2 main len', stgMain.length);
  for (const key of [
    'allDocuments',
    'linkText',
    'Important Information',
    'importantInformation',
    'delivery-info',
    'DeliveryInfo',
    'mode.summary',
    '.summary',
    'openInfo',
    'infoModal',
    'info-modal',
  ]) {
    const n = (stgMain.match(new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    if (n) console.log('stg2', key, n, contexts(stgMain, key, 2));
  }

  // PROD ngsw asset list -> find delivery chunks
  const ngsw = await (await ctx.get('https://shop.samsung.com/au/ngsw.json')).json();
  const urls = [
    ...(ngsw.assetGroups || []).flatMap((g) => g.urls || []),
    ...Object.keys(ngsw.hashTable || {}),
  ];
  const interesting = [...new Set(urls)].filter((u) =>
    /delivery|checkout|cart|main|runtime|common/i.test(u)
  );
  console.log('prod ngsw interesting', interesting.slice(0, 40));

  const hits = [];
  for (const u of interesting.slice(0, 80)) {
    const url = u.startsWith('http') ? u : 'https://shop.samsung.com' + (u.startsWith('/') ? u : '/au/' + u);
    try {
      const t = await (await ctx.get(url, { timeout: 30000 })).text();
      if (t.includes('allDocuments') || (t.includes('linkText') && t.includes('summary'))) {
        hits.push({
          url,
          allDocuments: contexts(t, 'allDocuments', 3),
          linkText: contexts(t, 'linkText', 2),
          summary: contexts(t, 'summary', 2).filter((c) => /linkText|document|delivery|modal/i.test(c)),
        });
        console.log('HIT', url, 'len', t.length);
      }
    } catch (e) {
      // ignore
    }
  }

  // Also search all hashed js in ngsw for allDocuments (limit)
  const allJs = [...new Set(urls)].filter((u) => /\.js$/i.test(u)).slice(0, 200);
  console.log('scanning js count', allJs.length);
  for (const u of allJs) {
    const url = u.startsWith('http')
      ? u
      : 'https://shop.samsung.com' + (u.startsWith('/') ? u : '/' + u.replace(/^\.\//, ''));
    try {
      const t = await (await ctx.get(url, { timeout: 20000 })).text();
      if (t.includes('allDocuments')) {
        hits.push({ url, ctx: contexts(t, 'allDocuments', 4) });
        console.log('allDocuments HIT', url);
      }
    } catch (_) {}
  }

  fs.writeFileSync(path.join(__dirname, '_au_fe_modal_hits3.json'), JSON.stringify(hits, null, 2));
  console.log('total hits', hits.length);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

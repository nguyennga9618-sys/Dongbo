const { request } = require('playwright');
const fs = require('fs');
const path = require('path');

const PROD = 'https://api.shop.samsung.com/tokocommercewebservices/v2/au';
const SKUS = ['QA75QN90DAWXXY', 'QA65QN90DAWXXY', 'QA85QN90DAWXXY'];
const POST = '2000';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });

  const out = [];
  for (const sku of SKUS) {
    const cart = await (await ctx.post(`${PROD}/users/anonymous/carts?fields=code`)).json();
    const add = await ctx.post(`${PROD}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
    if (add.status() >= 400) {
      out.push({ sku, err: add.status(), body: (await add.text()).slice(0, 200) });
      continue;
    }
    const r = await ctx.get(
      `${PROD}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=${POST}`
    );
    const j = await r.json();
    const modes = [];
    for (const g of j.deliveryGroups || []) {
      for (const m of g.deliveryModes || []) {
        if (!m.linkText && !(m.allDocuments || []).length) continue;
        modes.push({
          code: m.code,
          name: m.name,
          linkText: m.linkText || null,
          allDocuments: m.allDocuments || [],
          // keep raw keys that look like docs
          docKeys: Object.keys(m).filter((k) => /doc|summary|media|content|info/i.test(k)),
        });
      }
    }
    out.push({ sku, modes });
    console.log(sku, 'modes with link/docs:', modes.length);
    for (const m of modes) {
      console.log(
        ' ',
        m.code,
        'docs',
        (m.allDocuments || []).length,
        'linkText',
        !!m.linkText,
        m.allDocuments?.[0] ? Object.keys(m.allDocuments[0]) : []
      );
      if (m.allDocuments?.[0]) {
        console.log('   sample', JSON.stringify(m.allDocuments[0]).slice(0, 400));
      }
    }
  }

  fs.writeFileSync(path.join(__dirname, '_au_prod_docs.json'), JSON.stringify(out, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

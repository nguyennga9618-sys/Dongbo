const { request } = require('playwright');

const OCC = 'https://api.shop.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://shop.samsung.com/getcookie.html';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  for (const q of ['reserve', 'digital reserve', 'SMR', 'knox license', 'samsung care standalone']) {
    const u = `${OCC}/products/search?query=${encodeURIComponent(q)}&pageSize=30&fields=DEFAULT`;
    const r = await ctx.get(u, { failOnStatusCode: false });
    const j = await r.json().catch(async () => ({ raw: (await r.text()).slice(0, 300) }));
    const products = (j.products || []).map((p) => ({
      code: p.code,
      name: (p.name || '').slice(0, 60),
    }));
    const hit = products.filter((p) =>
      /reserv|digital|SMR-|knox|SMC-AU|evoucher|service.?pack|KM\dY/i.test(`${p.code} ${p.name}`),
    );
    console.log('\nsearch', JSON.stringify(q), r.status(), 'total', j.pagination?.totalResults);
    console.log(JSON.stringify(hit.length ? hit : products.slice(0, 8)));
  }

  for (const sku of [
    'SM-AU-KM1Y',
    'SMC-AU-STANDALONE-MOB-1',
    'Ducted-AC-Installation',
    'EF-CN920PWEGWW',
    'P-GT-LCXOS0AW',
    'SMR-AU-R1AU',
    'SMR-DE-R1DE',
  ]) {
    const r = await ctx.get(
      `${OCC}/products/${encodeURIComponent(sku)}?fields=DEFAULT,deliveryModes,code,name,purchasable`,
      { failOnStatusCode: false },
    );
    const t = await r.text();
    let summary = t.slice(0, 350);
    try {
      const j = JSON.parse(t);
      summary = JSON.stringify({
        status: r.status(),
        code: j.code,
        name: j.name,
        purchasable: j.purchasable,
        deliveryModes: (j.deliveryModes || []).map((m) => m.code || m),
        err: j.errors?.[0]?.message,
      });
    } catch { }
    console.log('\nSKU', sku, summary);
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

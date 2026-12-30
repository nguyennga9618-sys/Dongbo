const { request } = require('playwright');

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

function pick(j) {
  const out = {};
  const walk = (obj, prefix = '') => {
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      const path = prefix ? prefix + '.' + k : k;
      if (/stock|avail|oos|purchas|order|invent|force|sold|offline|online|approval/i.test(k)) {
        out[path] = v;
      }
      if (v && typeof v === 'object' && !Array.isArray(v) && path.split('.').length < 3) {
        walk(v, path);
      }
    }
  };
  walk(j);
  return out;
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: { Accept: 'application/json' },
  });

  for (const sku of ['SM-S931BZKFATS', 'SM-S936BZKAATS']) {
    const j = await (await ctx.get(`${OCC}/products/${sku}?fields=FULL`)).json();
    console.log('\n====', sku, '====');
    console.log(JSON.stringify(pick(j), null, 2));

    // cart stock path
    const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
    console.log('add', add.status());
  }

  // Seo / hybris model API used by AEM BC?
  for (const url of [
    `${OCC}/products/search?query=SM-S931BZKFATS&fields=products(code,stock,purchasable,name)`,
    `https://p6-pre-qa2.samsung.com/au/api/v6/product/detail?modelCode=SM-S931BZKFATS`,
    `https://p6-pre-qa2.samsung.com/aemapi/v6/product/stock?modelList=SM-S931BZKFATS`,
    `https://p6-pre-qa2.samsung.com/aemapi/v6/product/stock?siteCode=au&modelList=SM-S931BZKFATS`,
  ]) {
    try {
      const r = await ctx.get(url, { timeout: 30000 });
      console.log('\n', r.status(), url.slice(0, 120));
      console.log((await r.text()).slice(0, 400));
    } catch (e) {
      console.log('ERR', url.slice(0, 80), e.message.slice(0, 80));
    }
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

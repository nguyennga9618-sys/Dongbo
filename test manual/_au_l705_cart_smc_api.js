const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });
  const sku = 'SM-L705FZB1XSA';
  const hosts = [
    'https://s2-sma-api-cdn.ecom-stg.samsung.com',
    'https://stg2.shop.samsung.com',
  ];

  for (const h of hosts) {
    const urls = [
      `${h}/au/servicesv2/getSmcSimpleInfo?productCode=${sku}`,
      `${h}/tokocommercewebservices/v2/au/servicesv2/externalService/${sku}?categoryCode=smc&provider=SMC`,
      `${h}/au/servicesv2/externalService/${sku}?categoryCode=smc&provider=SMC`,
    ];
    for (const url of urls) {
      try {
        const r = await ctx.get(url, { timeout: 30000 });
        const t = await r.text();
        let j = null;
        try {
          j = JSON.parse(t);
        } catch (_) { }
        console.log(r.status(), url.replace(h, ''));
        if (j?.smcs) {
          console.log(
            '  smcs',
            j.smcs.map((s) => ({
              code: s.smcCode,
              perks: s.otherParameters?.perks,
              theft: s.otherParameters?.theft,
              price: s.price,
              cycle: s.paymentCycle,
            }))
          );
        } else if (j?.serviceProductDataGroup) {
          const products = [];
          for (const g of j.serviceProductDataGroup.serviceProducts || []) {
            for (const v of g.serviceProductVariants || []) {
              products.push({
                code: v.code,
                name: v.name?.slice?.(0, 50),
                otherParameters: v.otherParameters,
                paymentProviderParameters: v.paymentProviderParameters,
                price: v.price?.value ?? v.price,
              });
            }
          }
          console.log('  externalService products', JSON.stringify(products, null, 2).slice(0, 3000));
        } else {
          console.log('  body', t.slice(0, 600));
        }
        console.log('====');
      } catch (e) {
        console.log('ERR', url.replace(h, ''), e.message?.slice(0, 120));
      }
    }
  }

  // cart entry path used by Spartacus cart
  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  const c = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  const code = c.code;
  await ctx.post(`${OCC}/users/anonymous/carts/${code}/entries?fields=FULL`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: sku }, quantity: 1 },
  });
  console.log('cart', code);

  for (const url of [
    `${OCC}/users/anonymous/carts/${code}?fields=FULL`,
    `${OCC}/users/anonymous/carts/${code}/entries/0?fields=FULL`,
  ]) {
    const r = await ctx.get(url);
    const t = await r.text();
    const codes = [...new Set([...t.matchAll(/SMC-AU[A-Z0-9-]*/g)].map((m) => m[0]))];
    console.log(url.includes('entries') ? 'entry' : 'cart', r.status(), 'smcRefs', codes.filter((c) => !/MOB-[123]/.test(c)));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

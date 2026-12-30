const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const MAIN = 'SM-S931BZKFATS';
const ACC = 'SM-R420NZAAASA';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  console.log('cart', cart.code);

  for (const code of [MAIN, ACC]) {
    const r = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries?fields=FULL`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code }, quantity: 1 },
      failOnStatusCode: false,
    });
    console.log('add', code, r.status());
  }

  const full = await (await ctx.get(`${OCC}/users/anonymous/carts/${cart.code}?fields=FULL`)).json();
  console.log(
    'entries',
    JSON.stringify(
      (full.entries || []).map((e) => ({
        code: e.product?.code,
        base: e.basePrice,
        total: e.totalPrice,
      })),
      null,
      2
    )
  );
  const promos = [
    ...(full.appliedProductPromotions || []),
    ...(full.appliedOrderPromotions || []),
  ];
  console.log(
    'applied',
    JSON.stringify(
      promos.map((p) => ({
        desc: p.description,
        code: p.promotion?.code,
        consumed: p.consumedEntries,
      })),
      null,
      2
    )
  );

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

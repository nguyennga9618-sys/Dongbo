const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A576BZVOATS';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  console.log('cookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  // anonymous cart create + add
  const create = await ctx.post(`${OCC}/users/anonymous/carts?fields=FULL`, {
    failOnStatusCode: false,
    data: {},
  });
  const cart = await create.json();
  console.log('create', create.status(), cart.code || cart.guid || JSON.stringify(cart).slice(0, 200));
  const cartId = cart.guid || cart.code;
  if (!cartId) return;

  const add = await ctx.post(`${OCC}/users/anonymous/carts/${cartId}/entries?fields=FULL`, {
    failOnStatusCode: false,
    data: { product: { code: SKU }, quantity: 1 },
  });
  const added = await add.json();
  console.log('add', add.status(), JSON.stringify(added).slice(0, 400));

  const get = await ctx.get(`${OCC}/users/anonymous/carts/${cartId}?fields=FULL`, { failOnStatusCode: false });
  const full = await get.json();
  const entry = (full.entries || [])[0];
  console.log(
    'cartEntry',
    JSON.stringify(
      {
        product: entry?.product?.code,
        availableServices: entry?.availableServices?.map((s) => ({
          cat: s.serviceCategory?.code,
          code: s.code || s.product?.code,
        })),
        entryServices: entry?.services,
        addedServices: entry?.product?.addedServices || entry?.addedServices,
      },
      null,
      2
    )
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

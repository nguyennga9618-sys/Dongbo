const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SKU = 'QA75QN90DAWXXY';
const POST = '2000';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });

  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=FULL`)).json();
  const code = cart.code;
  console.log('cart', code);

  const add = await ctx.post(`${OCC}/users/anonymous/carts/${code}/entries?fields=FULL`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: SKU }, quantity: 1 },
  });
  console.log('add', add.status(), (await add.text()).slice(0, 300));

  // try several address shapes
  const addressBodies = [
    {
      firstName: 'Test',
      lastName: 'User',
      line1: '100 George Street',
      town: 'Sydney',
      postalCode: POST,
      country: { isocode: 'AU' },
      region: { isocode: 'AU-NSW' },
      shippingAddress: true,
    },
    {
      firstName: 'Test',
      lastName: 'User',
      line1: '100 George Street',
      town: 'Sydney',
      postalCode: POST,
      country: { isocode: 'AU' },
      district: 'NSW',
      shippingAddress: true,
    },
  ];

  for (const [i, body] of addressBodies.entries()) {
    const addr = await ctx.post(
      `${OCC}/users/anonymous/carts/${code}/addresses/delivery?fields=FULL`,
      { headers: { 'Content-Type': 'application/json' }, data: body }
    );
    console.log('addr POST', i, addr.status(), (await addr.text()).slice(0, 400));

    const put = await ctx.put(
      `${OCC}/users/anonymous/carts/${code}/addresses/delivery?fields=FULL`,
      { headers: { 'Content-Type': 'application/json' }, data: body }
    );
    console.log('addr PUT', i, put.status(), (await put.text()).slice(0, 400));
  }

  // deliverymodes variants
  for (const q of [
    `fields=FULL&postCode=${POST}`,
    `fields=FULL`,
    `fields=DEFAULT,deliveryModes(FULL)&postCode=${POST}`,
    `fields=FULL&postalCode=${POST}`,
  ]) {
    const r = await ctx.get(`${OCC}/users/anonymous/carts/${code}/deliverymodes?${q}`);
    const t = await r.text();
    console.log('\ndm', q, r.status(), t.slice(0, 1500));
  }

  // cart FULL after address
  const full = await ctx.get(`${OCC}/users/anonymous/carts/${code}?fields=FULL`);
  const fj = await full.json();
  fs.writeFileSync(path.join(__dirname, '_au_slot_cart_full.json'), JSON.stringify(fj, null, 2));
  console.log(
    'cart keys',
    Object.keys(fj),
    'deliveryAddress',
    !!fj.deliveryAddress,
    'deliveryMode',
    fj.deliveryMode?.code,
    'entries',
    fj.entries?.length
  );

  // MSA / servicesv2 delivery?
  for (const url of [
    `${OCC}/users/anonymous/carts/${code}/deliverymodes/supported?fields=FULL&postCode=${POST}`,
    `https://s2-sma-api-cdn.ecom-stg.samsung.com/au/users/anonymous/carts/${code}/deliverymodes?fields=FULL&postCode=${POST}`,
  ]) {
    const r = await ctx.get(url);
    console.log('alt', url.replace(/https:\/\/[^/]+/, ''), r.status(), (await r.text()).slice(0, 500));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

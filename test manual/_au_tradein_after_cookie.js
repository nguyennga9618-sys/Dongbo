const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKUS = ['SM-A576BZVOATS', 'SM-S948BZKAATS', 'SM-F741BLBAATS', 'SM-S936BZKAATS'];
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SHOP = 'https://stg2.shop.samsung.com';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json,text/html,*/*',
    },
  });

  // MUST hit getcookie first
  const cookieRes = await ctx.get(COOKIE, { failOnStatusCode: false });
  const cookies = await ctx.storageState();
  console.log(
    'getcookie',
    cookieRes.status(),
    'cookies=',
    cookies.cookies.map((c) => c.name + '=' + c.value).join('; ')
  );

  // shop cart after cookie
  const cartPage = await ctx.get(`${SHOP}/au/cart/`, { failOnStatusCode: false, maxRedirects: 5 });
  const cartHtml = await cartPage.text();
  console.log(
    'cart page',
    cartPage.status(),
    'urlFinal?',
    cartPage.url?.(),
    'parking?',
    /SystemParking|System Maintenance/i.test(cartHtml),
    'title=',
    (cartHtml.match(/<title[^>]*>([^<]+)/i) || [])[1]
  );

  for (const sku of SKUS) {
    const full = await (await ctx.get(`${OCC}/products/${sku}?fields=FULL`, { failOnStatusCode: false })).json();
    const trade = (full.availableServices || []).find((s) =>
      (s.serviceCategory?.code || '').toLowerCase().includes('trade')
    );
    const ext = await (
      await ctx.get(`${OCC}/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION`, {
        failOnStatusCode: false,
      })
    ).json();
    const shopExt = await (
      await ctx.get(`${SHOP}/tokocommercewebservices/v2/au/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION`, {
        failOnStatusCode: false,
      })
    ).json().catch(async () => {
      const r = await ctx.get(
        `${SHOP}/tokocommercewebservices/v2/au/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION`,
        { failOnStatusCode: false }
      );
      return { raw: (await r.text()).slice(0, 200), status: r.status() };
    });

    console.log(
      sku,
      'added=',
      full.addedServices,
      'trade.validity=',
      trade?.validity,
      'occExt.validity=',
      ext.validity,
      'occExt.products=',
      ext.serviceProductBranchGroup?.serviceProducts?.length,
      'shopExt.validity=',
      shopExt.validity,
      'shopExt.products=',
      shopExt.serviceProductBranchGroup?.serviceProducts?.length
    );
  }

  // anonymous cart + entry availableServices after cookie
  const create = await ctx.post(`${OCC}/users/anonymous/carts?fields=FULL`, { data: {}, failOnStatusCode: false });
  const cart = await create.json();
  const cartId = cart.guid || cart.code;
  console.log('createCart', create.status(), cartId);
  if (cartId) {
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${cartId}/entries?fields=FULL`, {
      data: { product: { code: 'SM-A576BZVOATS' }, quantity: 1 },
      failOnStatusCode: false,
    });
    console.log('add', add.status());
    const get = await (await ctx.get(`${OCC}/users/anonymous/carts/${cartId}?fields=FULL`)).json();
    const entry = (get.entries || [])[0];
    console.log(
      'cart services',
      (entry?.availableServices || []).map((s) => ({
        cat: s.serviceCategory?.code,
        validity: s.validity,
        products: s.serviceProducts?.length || s.serviceProductBranchGroup?.serviceProducts?.length,
      }))
    );
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

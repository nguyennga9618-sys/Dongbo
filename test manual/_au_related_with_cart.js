const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

async function probe(site) {
  const OCC =
    site === 'AU'
      ? 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au'
      : 'https://s2-sms-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/th';
  const main = site === 'AU' ? 'SM-S931BZKFATS' : 'SM-S921BZVCTHL';
  const acc = site === 'AU' ? 'SM-R420NZAAASA' : 'SM-R930NZEAASA';

  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  const hit = async (label, url, headers = {}) => {
    const r = await ctx.get(url, { headers, failOnStatusCode: false });
    const j = await r.json();
    let found = null;
    const walk = (n) => {
      if (!n || typeof n !== 'object' || found) return;
      if (Array.isArray(n)) return n.forEach(walk);
      if ((n.code || n.modelcode) === acc) {
        found = {
          price: n.price?.value,
          promotionPrice: n.promotionPrice?.value ?? n.promotionPrice,
          commercialFlag: n.commercialFlag,
        };
      }
      Object.values(n).forEach((v) => {
        if (v && typeof v === 'object') walk(v);
      });
    };
    walk(j);
    console.log(site, label, r.status(), found);
  };

  const base = `${OCC}/products/${main}/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=AEM_`;
  await hit('no-cart', base);

  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code,guid`)).json();
  console.log(site, 'cart', cart.code, cart.guid);

  // related with cart headers commonly used by storefront
  const headerVariants = [
    { 'Cart-Id': cart.code },
    { 'cartId': cart.code },
    { 'x-anonymous-cart': cart.guid || cart.code },
  ];
  for (const h of headerVariants) {
    await hit(`header ${Object.keys(h)[0]} empty-cart`, base, h);
  }

  await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: main }, quantity: 1 },
  });

  for (const h of headerVariants) {
    await hit(`header ${Object.keys(h)[0]} with-main`, base, h);
  }

  // query params
  await hit('query cartId', `${base}&cartId=${cart.code}`);
  await hit('query guid', `${base}&guid=${cart.guid || cart.code}`);

  // calculate-related style endpoints if any
  for (const ep of [
    `/users/anonymous/carts/${cart.code}/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=AEM_&productCode=${main}`,
    `/products/${main}/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=AEM_&userCart=${cart.code}`,
  ]) {
    await hit(ep.split('?')[0], OCC + ep);
  }

  await ctx.dispose();
}

(async () => {
  await probe('TH');
  await probe('AU');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

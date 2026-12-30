const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sms-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/th';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const MAIN = 'SM-S921BZVCTHL';
const ACC = 'SM-R930NZEAASA';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  // create cart, add main, then request related / offers like add-on page
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=FULL`)).json();
  console.log('cart', cart.code);
  const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries?fields=FULL`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: MAIN }, quantity: 1 },
    failOnStatusCode: false,
  });
  console.log('add main', add.status(), (await add.text()).slice(0, 300));

  const endpoints = [
    `/products/${MAIN}/references?referenceType=ACCESSORIES&fields=DEFAULT`,
    `/products/${MAIN}/references?referenceType=SELECTION_OF_RECOMMEND&fields=DEFAULT`,
    `/products/${MAIN}/relatedCategorizedGroupProducts?fields=DEFAULT&queryType=ACCESSORIES`,
    `/products/${MAIN}/relatedCategorizedGroupProducts?fields=DEFAULT&queryType=SELECTION_OF_RECOMMEND`,
    `/products/${MAIN}/relatedCategorizedProducts?fields=DEFAULT&queryType=ACCESSORIES&categoryPrefix=`,
    `/products/offers?productCodes=${MAIN}&getAllOffers=true`,
    `/users/anonymous/carts/${cart.code}?fields=FULL`,
  ];

  for (const ep of endpoints) {
    const r = await ctx.get(OCC + ep, { failOnStatusCode: false });
    const t = await r.text();
    let summary;
    try {
      const j = JSON.parse(t);
      const dumpPrice = (p) => {
        if (!p) return null;
        const o = { code: p.code };
        for (const k of Object.keys(p)) if (/price|promo|discount|save|was|rrp|offer/i.test(k)) o[k] = p[k];
        return o;
      };
      if (Array.isArray(j.references) || Array.isArray(j.productReferences)) {
        const refs = j.references || j.productReferences;
        summary = {
          n: refs.length,
          hit: refs
            .map((x) => dumpPrice(x.target || x))
            .filter((x) => x?.code === ACC || x?.code?.includes('R930')),
          sample: refs.slice(0, 2).map((x) => dumpPrice(x.target || x)),
        };
      } else if (Array.isArray(j.products)) {
        summary = {
          n: j.products.length,
          hit: j.products.map(dumpPrice).filter((x) => x?.code === ACC || x?.code?.includes('R930')),
          sample: j.products.slice(0, 2).map(dumpPrice),
        };
      } else if (Array.isArray(j.productGroups)) {
        const products = j.productGroups.flatMap((g) => g.products || []);
        summary = {
          groups: j.productGroups.length,
          n: products.length,
          hit: products.map(dumpPrice).filter((x) => x?.code === ACC || x?.code?.includes('R930')),
        };
      } else if (j.benefits || j.entries) {
        summary = {
          benefits: (j.benefits || []).map((b) => b.code || b.type || b),
          entries: (j.entries || []).map((e) => ({
            code: e.product?.code,
            price: e.basePrice || e.totalPrice,
            discounts: e.entryDiscounts || e.discounts,
          })),
        };
      } else {
        summary = { keys: Object.keys(j).slice(0, 20), preview: t.slice(0, 400) };
      }
    } catch {
      summary = t.slice(0, 250);
    }
    console.log('\n', ep, r.status());
    console.log(JSON.stringify(summary, null, 2));
  }

  // add ACC and see entry discount
  const add2 = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries?fields=FULL`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: ACC }, quantity: 1 },
    failOnStatusCode: false,
  });
  const add2t = await add2.text();
  console.log('\nadd ACC', add2.status());
  try {
    const j = JSON.parse(add2t);
    console.log(
      JSON.stringify(
        (j.entries || j.cart?.entries || []).map((e) => ({
          code: e.product?.code,
          base: e.basePrice,
          total: e.totalPrice,
          entryTotal: e.entryTotalPrice,
          discounts: e.discounts || e.entryDiscounts || e.appliedPromotions,
        })),
        null,
        2
      )
    );
  } catch {
    console.log(add2t.slice(0, 500));
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

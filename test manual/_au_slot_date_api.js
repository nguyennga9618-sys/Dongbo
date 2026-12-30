const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const SKU = 'QA75QN90DAWXXY';
const POST = '2000';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { Accept: 'application/json' },
  });
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  const code = cart.code;
  await ctx.post(`${OCC}/users/anonymous/carts/${code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: SKU }, quantity: 1 },
  });
  const dm = await (await ctx.get(
    `${OCC}/users/anonymous/carts/${code}/deliverymodes?fields=FULL&postCode=${POST}`
  )).json();
  const mode = (dm.deliveryGroups || [])
    .flatMap((g) => g.deliveryModes || [])
    .find((m) => (m.code || '').includes('fixed-date') || (m.code || '').includes('CE-fixed') || (m.availableDeliveryDates || []).length);
  console.log('picked mode', mode?.code, mode?.name);
  const date = (mode?.availableDeliveryDates || []).find((d) => d.isDateAvailable)?.formattedDate
    || mode?.availableDeliveryDates?.[0]?.formattedDate;
  console.log('date', date);

  const urls = [
    `${OCC}/users/anonymous/carts/${code}/deliverymodes/${mode?.code}/timeslots?fields=FULL&postCode=${POST}&deliveryDate=${date}`,
    `${OCC}/users/anonymous/carts/${code}/deliverymodes/${mode?.code}?fields=FULL&postCode=${POST}&deliveryDate=${date}`,
    `${OCC}/users/anonymous/carts/${code}/deliverymodes?fields=FULL&postCode=${POST}&deliveryDate=${date}&deliveryModeId=${mode?.code}`,
    `${OCC}/users/anonymous/carts/${code}/deliverymodes?fields=FULL&postCode=${POST}&namedDeliveryDate=${date}`,
  ];
  for (const url of urls) {
    const r = await ctx.get(url);
    const t = await r.text();
    console.log('\n', r.status(), url.replace(OCC, '').replace(code, 'CART'));
    console.log(t.slice(0, 800));
  }
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

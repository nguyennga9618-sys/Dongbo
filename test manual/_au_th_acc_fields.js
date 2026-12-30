const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

async function dump(label, url, acc) {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });
  const j = await (await ctx.get(url)).json();
  let found = null;
  const walk = (n) => {
    if (!n || typeof n !== 'object' || found) return;
    if (Array.isArray(n)) return n.forEach(walk);
    if ((n.code || n.modelcode) === acc) {
      found = n;
      return;
    }
    Object.values(n).forEach((v) => {
      if (v && typeof v === 'object') walk(v);
    });
  };
  walk(j);
  if (!found) {
    console.log(label, 'NOT FOUND');
    await ctx.dispose();
    return;
  }
  const keys = Object.keys(found).sort();
  const interesting = {};
  for (const k of keys) {
    if (/price|promo|flag|discount|save|offer|benefit|cart|mbo|commercial/i.test(k)) {
      interesting[k] = found[k];
    }
  }
  console.log('\n====', label, '====');
  console.log('keys', keys.join(', '));
  console.log('interesting', JSON.stringify(interesting, null, 2));
  await ctx.dispose();
}

(async () => {
  await dump(
    'TH',
    'https://s2-sms-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/th/products/SM-S921BZVCTHL/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=AEM_',
    'SM-R930NZEAASA'
  );
  await dump(
    'AU',
    'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/products/SM-S931BZKFATS/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=AEM_',
    'SM-R420NZAAASA'
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

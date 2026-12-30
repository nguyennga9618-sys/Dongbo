const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const MAIN = 'SM-S931BZKFATS';
const ACC = 'SM-R420NZAAASA';
const KEY = 'toko.cart.level.promotional.price.enable.au';

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

async function groovy(ctx, token, script, commit = true) {
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: commit ? 'true' : 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) throw new Error(data.stacktraceText.split('\n').slice(0, 25).join('\n'));
  return data.executionResult;
}

function setKey(value) {
  // value null => set empty / delete-like empty string
  const v = value == null ? '' : String(value);
  return `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def q = new FlexibleSearchQuery('SELECT {pk} FROM {TokoConfigProperty} WHERE {key}=?k')
q.addQueryParameter('k', '${KEY}')
def p = flexibleSearchService.search(q).result.find()
def prev = p?.value
if (p) { p.value = '${v}'; modelService.save(p) }
try { configurationService.configuration.setProperty('${KEY}', '${v}') } catch (Exception e) {}
JsonOutput.toJson([prev: prev, now: '${v}'])
`;
}

async function hit(ctx) {
  const url = `${OCC}/products/${MAIN}/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=AEM_&_=${Date.now()}`;
  const j = await (await ctx.get(url)).json();
  let found = null;
  const walk = (n) => {
    if (!n || typeof n !== 'object' || found) return;
    if (Array.isArray(n)) return n.forEach(walk);
    if ((n.code || n.modelcode) === ACC) {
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
  return found;
}

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
  await ctx.get(COOKIE, { failOnStatusCode: false });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  console.log('1 enable=true', await hit(ctx));

  console.log('set false', await groovy(ctx, token, setKey('false')));
  await new Promise((r) => setTimeout(r, 2500));
  console.log('2 enable=false', await hit(ctx));

  console.log('set empty', await groovy(ctx, token, setKey('')));
  await new Promise((r) => setTimeout(r, 2500));
  console.log('3 enable=empty', await hit(ctx));

  // restore true
  console.log('restore true', await groovy(ctx, token, setKey('true')));
  await new Promise((r) => setTimeout(r, 2500));
  console.log('4 restored true', await hit(ctx));

  await ctx.dispose();
})().catch(async (e) => {
  console.error(e);
  // best-effort restore
  try {
    const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 120000 });
    let token = csrf(await (await ctx.get(HAC + '/login')).text());
    await ctx.post(HAC + '/j_spring_security_check', {
      form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    await groovy(ctx, token, setKey('true'));
    console.log('emergency restored enable=true');
    await ctx.dispose();
  } catch (e2) {
    console.error('restore failed', e2);
  }
  process.exit(1);
});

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

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

async function groovy(ctx, token, script, commit) {
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: commit ? 'true' : 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) throw new Error(data.stacktraceText.split('\n').slice(0, 20).join('\n'));
  return data.executionResult;
}

function setCfgScript(pairs) {
  const lines = pairs
    .map(
      ([k, v]) => `
def q_${k.replace(/[^a-zA-Z0-9]/g, '_')} = new FlexibleSearchQuery('SELECT {pk} FROM {TokoConfigProperty} WHERE {key}=?k')
q_${k.replace(/[^a-zA-Z0-9]/g, '_')}.addQueryParameter('k', '${k}')
def p_${k.replace(/[^a-zA-Z0-9]/g, '_')} = flexibleSearchService.search(q_${k.replace(/[^a-zA-Z0-9]/g, '_')}).result.find()
def prev_${k.replace(/[^a-zA-Z0-9]/g, '_')} = p_${k.replace(/[^a-zA-Z0-9]/g, '_')}?.value
if (p_${k.replace(/[^a-zA-Z0-9]/g, '_')}) {
  p_${k.replace(/[^a-zA-Z0-9]/g, '_')}.value = '${v}'
  modelService.save(p_${k.replace(/[^a-zA-Z0-9]/g, '_')})
}
try { configurationService.configuration.setProperty('${k}', '${v}') } catch (Exception e) {}
out['${k}'] = [prev: prev_${k.replace(/[^a-zA-Z0-9]/g, '_')}, now: '${v}']
`
    )
    .join('\n');
  return `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def out = [:]
${lines}
JsonOutput.toJson(out)
`;
}

function hitAcc(j) {
  let hit = null;
  const walk = (n) => {
    if (!n || typeof n !== 'object' || hit) return;
    if (Array.isArray(n)) return n.forEach(walk);
    if ((n.code || n.modelcode) === ACC) {
      hit = {
        price: n.price?.value,
        promotionPrice: n.promotionPrice?.value ?? n.promotionPrice,
        commercialFlag: n.commercialFlag,
      };
      return;
    }
    Object.values(n).forEach((v) => {
      if (v && typeof v === 'object') walk(v);
    });
  };
  walk(j);
  return hit;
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

  const beforeUrl = `${OCC}/products/${MAIN}/relatedCategorizedProducts?fields=FULL&queryType=ACCESSORIES&categoryPrefix=AEM_`;
  const before = hitAcc(await (await ctx.get(beforeUrl)).json());
  console.log('BEFORE', before);

  // Flip AU preview flags to match TH (true)
  const flipped = await groovy(
    ctx,
    token,
    setCfgScript([
      ['preview.cart.inhybris.call.disabled', 'true'],
      ['preview.cart.inhybris.call.disabled.au', 'true'],
    ]),
    true
  );
  console.log('FLIPPED', flipped);

  // small wait for config cache
  await new Promise((r) => setTimeout(r, 3000));

  const afterFlip = hitAcc(await (await ctx.get(beforeUrl + '&_=' + Date.now())).json());
  console.log('AFTER preview=true', afterFlip);

  // Also try enable.au false? no - restore first path. Try simulated still true.

  // Restore AU preview to false
  const restored = await groovy(
    ctx,
    token,
    setCfgScript([
      ['preview.cart.inhybris.call.disabled', 'false'],
      ['preview.cart.inhybris.call.disabled.au', 'false'],
    ]),
    true
  );
  console.log('RESTORED', restored);

  await new Promise((r) => setTimeout(r, 2000));
  const afterRestore = hitAcc(await (await ctx.get(beforeUrl + '&_=' + Date.now())).json());
  console.log('AFTER restore', afterRestore);

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { Accept: '*/*', 'User-Agent': 'Mozilla/5.0' },
  });
  const sku = 'SM-L705FZB1XSA';

  // Parse cart modal HTML service-data
  const htmlRes = await ctx.get(
    `https://stg2.shop.samsung.com/au/servicesv2/externalService/${sku}?categoryCode=smc&provider=SMC`
  );
  const html = await htmlRes.text();
  const m = html.match(/<script type="text\/json" class="service-data">([\s\S]*?)<\/script>/);
  if (!m) {
    console.log('no service-data, html head', html.slice(0, 500));
  } else {
    const data = JSON.parse(m[1]);
    fs.writeFileSync(path.join(__dirname, '_au_l705_cart_modal_data.json'), JSON.stringify(data, null, 2));
    const variants = [];
    for (const g of data.serviceProductDataGroup?.serviceProducts || []) {
      for (const v of g.serviceProductVariants || []) {
        const params = {};
        (v.otherParameters?.entry || []).forEach((e) => (params[e.key] = e.value));
        variants.push({
          code: v.code,
          name: v.name,
          price: v.price?.value ?? v.price,
          params,
        });
      }
    }
    console.log('modal variants', JSON.stringify(variants, null, 2));
    console.log('has tabs markup?', /role="tab"|perk|ADH|TFT|theft|Roubo|Accidental|ux2-smc/i.test(html));
    // check for tab-related classes in HTML template
    const tabBits = [...html.matchAll(/class="[^"]*tab[^"]*"/gi)].map((x) => x[0]).slice(0, 20);
    console.log('tab classes', tabBits);
  }

  // HAC: flags for cart care v2 / perk tabs on AU
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def cq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%smc%v2%'
   OR LOWER({key}) LIKE '%smc%v3%'
   OR LOWER({key}) LIKE '%care%v2%'
   OR LOWER({key}) LIKE '%care%v3%'
   OR LOWER({key}) LIKE '%ux2%smc%'
   OR LOWER({key}) LIKE '%cart%smc%'
   OR LOWER({key}) LIKE '%smc%tab%'
   OR LOWER({key}) LIKE '%perk%tab%'
   OR LOWER({key}) LIKE '%theft%adh%'
   OR LOWER({key}) LIKE '%addedservice%au%insurance%smc%'
   OR LOWER({key}) LIKE '%samsung.care%'
   OR LOWER({key}) LIKE '%careplus%'
""")
cq.resultClassList = [String.class, String.class]
cq.count = 120
def rows = flexibleSearchService.search(cq).result.collect { [key: it[0], value: it[1]?.toString()?.take(200)] }
JsonOutput.toJson(rows)
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  } else {
    console.log('cfg', data.executionResult);
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

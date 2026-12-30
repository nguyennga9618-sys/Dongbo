const { request } = require('playwright');
const path = require('path');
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
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  // Compare modal validity for L705 vs A57 vs S936
  for (const sku of ['SM-L705FZB1XSA', 'SM-A576BZVOATS', 'SM-S936BZKAATS']) {
    const r = await ctx.get(
      `https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/servicesv2/externalService/${sku}?categoryCode=smc&provider=SMC`
    );
    const j = await r.json();
    const vars = (j.serviceProductDataGroup?.serviceProducts || j.serviceProducts || []).flatMap(
      (p) => p.serviceProductVariants || []
    );
    console.log(
      sku,
      'validity',
      j.validity,
      'variants',
      vars.map((v) => ({
        code: v.code,
        perks: v.otherParameters?.perks || v.otherParameters?.entry,
        price: v.priceData?.value ?? v.price?.value,
      }))
    );
  }

  // flags for care popup perk tabs / type2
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

def keys = [
  '%hubble%care%', '%care%popup%', '%smc%type%', '%type2%care%',
  '%perk%enabled%', '%enable%perk%', '%theft%loss%', '%accidental%damage%',
  '%addedservice%pt%insurance%', '%addedservice%.pt.%',
  '%cart.page%smc%', '%sparta%smc%', '%spartacus%smc%',
  '%smc%redesign%', '%care%redesign%', '%ux2%smc%'
]
def out = []
keys.each { like ->
  def cq = new FlexibleSearchQuery("SELECT {key},{value} FROM {TokoConfigProperty} WHERE LOWER({key}) LIKE ?l")
  cq.addQueryParameter('l', like)
  cq.resultClassList = [String.class, String.class]
  cq.count = 40
  flexibleSearchService.search(cq).result.each { out << [key: it[0], value: it[1]?.toString()?.take(180)] }
}
JsonOutput.toJson(out.unique{it.key})
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 20).join('\n'));
  else console.log('flags', data.executionResult);

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

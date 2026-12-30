const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const sites = [
  {
    name: 'AU',
    hac: 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMA_PASSWORD,
    like: "%' OR {key} LIKE '%au%",
  },
  {
    name: 'TH',
    hac: 'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMS_PASSWORD,
    like: "%' OR {key} LIKE '%th%",
  },
];

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  for (const s of sites) {
    const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 120000 });
    let token = csrf(await (await ctx.get(s.hac + '/login')).text());
    await ctx.post(s.hac + '/j_spring_security_check', {
      form: { j_username: 'Automation_Reg', j_password: s.pass, _csrf: token },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(s.hac + '/console/flexsearch')).text());
    const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def q = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%simulated%mbo%'
   OR LOWER({key}) LIKE '%cart.level.promotional%'
   OR LOWER({key}) LIKE '%preview.cart%'
   OR LOWER({key}) LIKE '%addon%promo%price%'
   OR LOWER({key}) LIKE '%promotional.price%'
   OR LOWER({key}) LIKE '%mbo.pricing%'
""")
q.resultClassList = [String.class, String.class]
def rows = flexibleSearchService.search(q).result.collect { [key: it[0], value: it[1]] }
// filter site-ish
def site = '${s.name}'.toLowerCase()
def filtered = rows.findAll { r ->
  def k = r.key.toLowerCase()
  !(k.endsWith('.jp') || k.endsWith('.uk') || k.endsWith('.us') || k.endsWith('.de') || k.endsWith('.in') || k.endsWith('.cn') || k.endsWith('.mx') || k.endsWith('.ca') || k.endsWith('.br') || k.endsWith('.fr') || k.endsWith('.it') || k.endsWith('.es') || k.endsWith('.pl') || k.contains('.hk') || k.contains('.sg') || k.contains('.my') || k.contains('.id') || k.contains('.vn') || k.contains('.ph') || k.contains('.nz') || k.contains('.tw')) || k.contains('.'+site) || (!k.contains('.') && true)
}
// simpler: keep global + this site
def keep = rows.findAll { r ->
  def k = r.key.toLowerCase()
  def parts = k.tokenize('.')
  def last = parts[-1]
  def siteKeys = ['au','th'] as Set
  if (siteKeys.contains(last)) return last == site
  // multi-segment site keys like disabled.au already covered
  if (k.endsWith('.'+site)) return true
  // globals without country suffix
  def countryish = ['au','th','jp','uk','us','de','in','cn','mx','ca','br','fr','it','es','pl','hk','sg','my','id','vn','ph','nz','tw','kr','ae','sa','eg','tr','ru','se','fi','dk','no','nl','be','at','ch','pt','gr','ro','cz','hu','sk','ie','za','cl','pe','co','ar','tw']
  return !countryish.any { k.endsWith('.'+it) || k.contains('.'+it+'.') }
}
JsonOutput.toJson(keep.sort { it.key })
`;
    const res = await ctx.post(s.hac + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: 'false' },
      timeout: 120000,
    });
    const data = await res.json();
    console.log('\n====', s.name, 'configs ====');
    if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 15).join('\n'));
    else console.log(data.executionResult);
    await ctx.dispose();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

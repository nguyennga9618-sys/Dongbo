const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const targets = [
  {
    name: 'AU',
    hac: 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMA_PASSWORD,
  },
  {
    name: 'AE',
    hac: 'https://backoffice.cnmzsgcaar-samsungel2-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMI_PASSWORD,
  },
];

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

async function probe(hac, pass) {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  let token = csrf(await (await ctx.get(hac + '/login')).text());
  await ctx.post(hac + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: pass, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(hac + '/console/flexsearch')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.model.user.UserGroupModel

def out = [:]

// dump authorities from BackofficeRole via model (avoid FS collection column)
try {
  def q = new FlexibleSearchQuery('SELECT {pk} FROM {BackofficeRole}')
  q.count = 200
  def roles = []
  flexibleSearchService.search(q).result.each { pk ->
    def r = modelService.get(pk)
    def auths = []
    try { auths = (r.authorities ?: []).collect { String.valueOf(it) } } catch (Exception ignore) {}
    def hit = auths.findAll { def x = it.toLowerCase()
      x.contains('voucher') || x.contains('external') || x.contains('serial') || x.contains('upload') || x.contains('marketing') || x.contains('coupon') || x.contains('action')
    }
    if (hit || r.uid?.toLowerCase()?.contains('voucher') || r.uid?.toLowerCase()?.contains('marketing') || r.uid?.toLowerCase()?.contains('promo')) {
      roles << [uid: r.uid, hit: hit, allCount: auths.size(), sample: auths.take(15)]
    }
  }
  out.rolesHit = roles
  out.roleCount = flexibleSearchService.search(q).result.size()
} catch (Exception e) {
  out.rolesErr = e.class.name + ':' + e.message?.take(250)
}

// compare membership: which BackofficeRoles is Automation_Reg in
try {
  def u = userService.getUserForUID('Automation_Reg')
  out.autoBoRoles = (u.allGroups ?: []).findAll {
    String.valueOf(it.itemtype).contains('BackofficeRole')
  }.collect { it.uid }
  out.autoRoles = (u.allGroups ?: []).collect{it.uid}.findAll{ it.toLowerCase().contains('role') }.sort()
} catch (Exception e) { out.autoRolesErr = e.message?.take(200) }

// WidgetPreferences / SavedQuery mentioning External Serial?
['WidgetPreferences','UserProfile','BackofficeSavedQuery','ExplorerTreeConfiguration'].each { tc ->
  try {
    typeService.getComposedTypeForCode(tc)
    out['type_'+tc] = true
  } catch (Exception e) {
    out['type_'+tc] = false
  }
}

// Search media codes / ImpEx for action id strings in configs if Media store backoffice configs
try {
  def q = new FlexibleSearchQuery("""
SELECT {code},{mime} FROM {CatalogUnawareMedia}
WHERE LOWER({code}) LIKE '%external%serial%voucher%' OR LOWER({realFileName}) LIKE '%external%serial%voucher%'
""")
  q.resultClassList = [String.class, String.class]
  q.count = 20
  out.media = flexibleSearchService.search(q).result.collect { [code: it[0], mime: it[1]] }
} catch (Exception e) { out.mediaErr = e.message?.take(150) }

// spring bean exists?
try {
  def names = spring.beanDefinitionNames.findAll {
    def x = it.toLowerCase()
    x.contains('externalserial') || x.contains('external_serial') || (x.contains('voucher') && x.contains('upload'))
  }.sort()
  out.beans = names.take(40)
} catch (Exception e) { out.beansErr = e.message?.take(150) }

JsonOutput.toJson(out)
`;

  const res = await ctx.post(hac + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  await ctx.dispose();
  if (data.stacktraceText) return { error: data.stacktraceText.split('\n').slice(0, 50).join('\n') };
  try { return JSON.parse(data.executionResult); } catch { return { raw: data.executionResult }; }
}

(async () => {
  const out = {};
  for (const t of targets) {
    console.error('probe', t.name);
    out[t.name] = await probe(t.hac, t.pass);
  }
  console.log(JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

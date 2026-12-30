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

def out = [:]
def u = userService.getUserForUID('Automation_Reg')
out.allGroups = (u.allGroups ?: []).collect { it.uid }.sort()

// authorities if available on employee
try {
  out.authorities = (u.allGroups ?: []).collectMany { g ->
    try { (g.authorities ?: []).collect { String.valueOf(it) } } catch (Exception e) { [] }
  }.unique().findAll {
    def x = it.toLowerCase()
    x.contains('voucher') || x.contains('external') || x.contains('serial') || x.contains('upload') || x.contains('marketing') || x.contains('promo') || x.contains('coupon')
  }.sort()
  out.authCount = (u.allGroups ?: []).collectMany { g ->
    try { (g.authorities ?: []).collect { String.valueOf(it) } } catch (Exception e) { [] }
  }.unique().size()
} catch (Exception e) { out.authErr = e.message?.take(200) }

// BackofficeRole items
try {
  def q = new FlexibleSearchQuery('SELECT {uid},{authorities} FROM {BackofficeRole}')
  q.count = 50
  out.boRoles = flexibleSearchService.search(q).result.collect { row ->
    def uid = row[0]
    def auths = row[1]
    def list = []
    try {
      if (auths instanceof Collection) list = auths.collect{String.valueOf(it)}
      else if (auths != null) list = [String.valueOf(auths)]
    } catch (Exception ignore) {}
    def hit = list.findAll { def x=it.toLowerCase(); x.contains('voucher')||x.contains('external')||x.contains('serial')||x.contains('upload')||x.contains('marketing') }
    [uid: String.valueOf(uid), voucherAuths: hit, authSample: list.take(8)]
  }.findAll { it.voucherAuths || String.valueOf(it.uid).toLowerCase().contains('voucher') || String.valueOf(it.uid).toLowerCase().contains('marketing') }
} catch (Exception e) { out.boRolesErr = e.message?.take(250) }

// Type permissions via PermissionManagementService if bean exists
try {
  def pms = spring.getBean('permissionManagementService')
  def type = typeService.getComposedTypeForCode('ExternalSerialVoucher')
  def perms = ['read','change','create','remove','change_perm']
  out.esvPerms = [:]
  perms.each { p ->
    try {
      out.esvPerms[p] = String.valueOf(pms.getTypePermission(u, type, p))
    } catch (Exception e1) {
      try { out.esvPerms[p] = String.valueOf(pms.checkPermission(u, type, p)) } catch (Exception e2) { out.esvPerms[p] = e2.message?.take(60) }
    }
  }
} catch (Exception e) { out.esvPermsErr = e.message?.take(200) }

// aubackofficeadmingroup detail on AU
try {
  def g = userService.getUserGroupForUID('aubackofficeadmingroup')
  out.auBoAdmin = [
    exists: true,
    members: (g.members ?: []).collect{it.uid}.take(20),
    authorities: (g.authorities ?: []).collect{String.valueOf(it)}.findAll{def x=it.toLowerCase(); x.contains('voucher')||x.contains('external')||x.contains('serial')||x.contains('upload')||x.contains('marketing')}.take(40)
  ]
} catch (Exception e) {
  out.auBoAdmin = [exists: false, err: e.message?.take(100)]
}

JsonOutput.toJson(out)
`;

  const res = await ctx.post(hac + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  await ctx.dispose();
  if (data.stacktraceText) return { error: data.stacktraceText.split('\n').slice(0, 40).join('\n') };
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

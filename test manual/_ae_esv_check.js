const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// AE = SMI (el2) from store JWT s2-smi-api
const HAC =
  'https://backoffice.cnmzsgcaar-samsungel2-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMI_PASSWORD;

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
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  const login = await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  console.log('login', login.status());
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]

// sample ExternalSerialVoucher
try {
  def q = new FlexibleSearchQuery('SELECT {pk},{code} FROM {ExternalSerialVoucher} ORDER BY {modifiedtime} DESC')
  q.resultClassList = [String.class, String.class]
  q.count = 15
  out.esv = flexibleSearchService.search(q).result.collect { [pk: it[0], code: it[1]] }
} catch (Exception e) { out.esvErr = e.message?.take(200) }

// type attrs
try {
  def t = typeService.getComposedTypeForCode('ExternalSerialVoucher')
  out.esvAttrs = t.declaredattributedescriptors.collect { it.qualifier + ':' + (it.attributeType?.code ?: '?') }.sort()
} catch (Exception e) { out.esvAttrsErr = e.message?.take(200) }

// import cronjobs
try {
  def q = new FlexibleSearchQuery("""
SELECT {code},{active},{status},{result},{nodeGroup}
FROM {CronJob}
WHERE LOWER({code}) LIKE '%external%serial%voucher%' OR LOWER({code}) LIKE '%externaserial%' OR LOWER({code}) LIKE '%esv%import%'
""")
  q.resultClassList = [String.class, Boolean.class, String.class, String.class, String.class]
  q.count = 30
  out.jobs = flexibleSearchService.search(q).result.collect {
    [code: it[0], active: it[1], status: String.valueOf(it[2]), result: String.valueOf(it[3]), node: it[4]]
  }
} catch (Exception e) { out.jobsErr = e.message?.take(200) }

// Automation_Reg groups / backoffice roles
try {
  def u = userService.getUserForUID('Automation_Reg')
  out.autoReg = [
    uid: u.uid,
    active: u.loginDisabled != null ? !u.loginDisabled : null,
    groups: (u.allGroups ?: []).collect { it.uid }.sort()
  ]
} catch (Exception e) { out.autoRegErr = e.message?.take(200) }

// search groups related to voucher / marketing / external
try {
  def q = new FlexibleSearchQuery("""
SELECT {uid},{name}
FROM {UserGroup}
WHERE LOWER({uid}) LIKE '%voucher%' OR LOWER({uid}) LIKE '%marketing%' OR LOWER({uid}) LIKE '%external%serial%'
   OR LOWER({uid}) LIKE '%backofficeadmin%' OR LOWER({uid}) LIKE '%employeerole%'
""")
  q.resultClassList = [String.class, String.class]
  q.count = 80
  out.voucherGroups = flexibleSearchService.search(q).result.collect { [uid: it[0], name: it[1]] }
} catch (Exception e) { out.voucherGroupsErr = e.message?.take(200) }

// AccessRights for ExternalSerialVoucher if exists
try {
  def q = new FlexibleSearchQuery("""
SELECT {ug.uid},{ar.typeCode},{ar.read},{ar.change},{ar.create},{ar.remove}
FROM {AccessRight AS ar JOIN UserGroup AS ug ON {ar.principal}={ug.pk}}
WHERE LOWER({ar.typeCode}) LIKE '%external%serial%voucher%' OR LOWER({ar.typeCode}) LIKE '%serialvoucher%'
""")
  q.resultClassList = [String.class, String.class, Boolean.class, Boolean.class, Boolean.class, Boolean.class]
  q.count = 100
  out.access = flexibleSearchService.search(q).result.collect {
    [group: it[0], type: it[1], read: it[2], change: it[3], create: it[4], remove: it[5]]
  }
} catch (Exception e) { out.accessErr = e.message?.take(250) }

// TokoConfig related
try {
  def q = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%external%serial%voucher%' OR LOWER({key}) LIKE '%externaserial%' OR LOWER({key}) LIKE '%esv%'
""")
  q.resultClassList = [String.class, String.class]
  q.count = 50
  out.cfg = flexibleSearchService.search(q).result.collect { [it[0], it[1]?.toString()?.take(100)] }
} catch (Exception e) { out.cfgErr = e.message?.take(200) }

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

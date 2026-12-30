const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const targets = [
  {
    name: 'AU_SMA_el5',
    hac: 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac',
    pass: process.env.AUTOMATION_REG_SMA_PASSWORD,
  },
  {
    name: 'AE_SMI_el2',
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

// type exists?
try {
  def t = typeService.getComposedTypeForCode('ExternalSerialVoucher')
  out.type = [code: t.code, abstract: t.abstract]
  out.attrs = t.declaredattributedescriptors.collect { it.qualifier }.sort()
} catch (Exception e) {
  out.typeErr = e.message?.take(200)
}

// count ESV
try {
  def q = new FlexibleSearchQuery('SELECT COUNT({pk}) FROM {ExternalSerialVoucher}')
  q.resultClassList = [Long.class]
  out.esvCount = flexibleSearchService.search(q).result[0]
} catch (Exception e) { out.esvCountErr = e.message?.take(150) }

// import jobs presence
try {
  def q = new FlexibleSearchQuery("""
SELECT {code},{active} FROM {CronJob}
WHERE LOWER({code}) LIKE '%externalserialvoucherimport%'
""")
  q.resultClassList = [String.class, Boolean.class]
  q.count = 10
  out.importJobs = flexibleSearchService.search(q).result.collect { [code: it[0], active: it[1]] }
  out.importJobCount = out.importJobs.size()
} catch (Exception e) { out.importJobsErr = e.message?.take(150) }

// Automation_Reg groups relevant
try {
  def u = userService.getUserForUID('Automation_Reg')
  def all = (u.allGroups ?: []).collect { it.uid }
  out.autoReg = [
    hasBackofficeAdmin: all.contains('backofficeadmingroup') || all.contains('backofficeadministratorrole'),
    hasAdmin: all.contains('admingroup'),
    voucherLike: all.findAll { def x=it.toLowerCase(); x.contains('voucher') || x.contains('marketing') || x.contains('promo') || x.contains('coupon') },
    backoffice: all.findAll { it.toLowerCase().contains('backoffice') }.sort(),
  ]
} catch (Exception e) { out.autoRegErr = e.message?.take(200) }

// BackofficeAction / Widget preference / StoredConfig mentioning upload?
try {
  def q = new FlexibleSearchQuery("""
SELECT {code},{extensionName} FROM {Script}
WHERE LOWER({code}) LIKE '%external%serial%voucher%' OR LOWER({content}) LIKE '%ExternalSerialVoucher%Upload%' OR LOWER({content}) LIKE '%externalserialvoucher%upload%'
""")
  q.resultClassList = [String.class, String.class]
  q.count = 20
  out.scripts = flexibleSearchService.search(q).result.collect { [code: it[0], ext: it[1]] }
} catch (Exception e) { out.scriptsErr = e.message?.take(120) }

// search Media/Job spring beans via ServicelayerJob
try {
  def q = new FlexibleSearchQuery("""
SELECT {code},{springId} FROM {ServicelayerJob}
WHERE LOWER({springId}) LIKE '%external%serial%voucher%' OR LOWER({code}) LIKE '%external%serial%voucher%'
""")
  q.resultClassList = [String.class, String.class]
  q.count = 30
  out.jobs = flexibleSearchService.search(q).result.collect { [code: it[0], spring: it[1]] }
} catch (Exception e) { out.jobsErr = e.message?.take(150) }

// CockpitItemTemplate / ExplorerType related if present
['ExplorerType','CockpitItemTemplate','BackofficeRole'].each { typeCode ->
  try {
    typeService.getComposedTypeForCode(typeCode)
    out["has_"+typeCode] = true
  } catch (Exception e) {
    out["has_"+typeCode] = false
  }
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
  if (data.stacktraceText) return { error: data.stacktraceText.split('\n').slice(0, 25).join('\n') };
  try {
    return JSON.parse(data.executionResult);
  } catch {
    return { raw: data.executionResult };
  }
}

(async () => {
  const out = {};
  for (const t of targets) {
    console.error('probing', t.name);
    out[t.name] = await probe(t.hac, t.pass);
  }
  console.log(JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

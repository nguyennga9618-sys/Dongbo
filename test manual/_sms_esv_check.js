const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMS_PASSWORD;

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
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
  const script = `
import groovy.json.JsonOutput
def out = [:]
try {
  def u = userService.getUserForUID('Automation_Reg')
  out.groups = (u.allGroups ?: []).collect { it.uid }.findAll {
    def x = it.toLowerCase()
    x.contains('backoffice') || x.contains('admin') || x.contains('voucher') || x.contains('marketing') || x.contains('promo')
  }.sort()
  out.hasAdminRole = (u.allGroups ?: []).any { it.uid == 'backofficeadministratorrole' || it.uid == 'backofficeadmingroup' }
} catch (Exception e) { out.err = e.message?.take(200) }
try {
  def q = new de.hybris.platform.servicelayer.search.FlexibleSearchQuery('SELECT {pk},{code} FROM {ExternalSerialVoucher}')
  q.resultClassList = [String.class, String.class]
  q.count = 5
  out.esv = flexibleSearchService.search(q).result.collect { [pk: it[0], code: it[1]] }
} catch (Exception e) { out.esvErr = e.message?.take(150) }
JsonOutput.toJson(out)
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 30).join('\n'));
  else console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

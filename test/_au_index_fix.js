const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}
(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36' },
  });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0, failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.jalo.JaloSession
import java.util.zip.ZipInputStream
import java.nio.charset.StandardCharsets

def cj = cronJobService.getCronJob('toko-au-tokoSalesReportJob')
try { cj.sessionUser = userService.getUserForUID('admin.chris.han') } catch (Exception ignore) {}
modelService.save(cj)

def jalo = JaloSession.getCurrentSession().getItem(cj.pk)
def recs = new ArrayList(jalo.getAttribute('recepients') ?: [])
def mine = recs.find { 
  def em = it.getAttribute('emailaddress') ?: it.getAttribute('emailAddress')
  (em ?: '').toString().equalsIgnoreCase('nganguyenww123@gmail.com')
}
def bcc = new ArrayList(jalo.getAttribute('recepientsbcc') ?: [])
if (mine && !bcc.contains(mine)) {
  bcc.add(mine)
  jalo.setAttribute('recepientsbcc', bcc)
}

JsonOutput.toJson([
  sessionUser: cj.sessionUser?.uid,
  to: recs.collect { it.getAttribute('emailaddress') ?: it.getAttribute('emailAddress') },
  bcc: new ArrayList(jalo.getAttribute('recepientsbcc') ?: []).collect { it.getAttribute('emailaddress') ?: it.getAttribute('emailAddress') }
])
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' }, timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 40).join('\\n')); process.exit(1); }
  console.log(data.executionResult);
  await ctx.dispose();
})();

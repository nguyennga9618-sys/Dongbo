const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const UID = 'Automation_Reg';
const GROUP = 'au-storeagentgroup';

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
  if (login.status() !== 302 || (login.headers().location || '').includes('login_error')) {
    throw new Error('login fail');
  }
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  async function run(script, commit) {
    const res = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: String(!!commit) },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  const before = await run(`
import groovy.json.JsonOutput
def u = userService.getUserForUID('${UID}')
def g = userService.getUserGroupForUID('${GROUP}')
JsonOutput.toJson([
  uid: u.uid,
  inGroup: (u.allGroups ?: []).any { it.uid == '${GROUP}' },
  directGroups: (u.groups ?: []).collect { it.uid }.findAll { it.toLowerCase().contains('store') || it.toLowerCase().contains('agent') }.sort(),
  groupExists: g != null,
  groupMembersSample: g ? (g.members ?: []).collect{it.uid}.findAll{it=='${UID}'}: []
])
  `, false);
  console.log('BEFORE', before);

  const result = await run(`
import groovy.json.JsonOutput
def u = userService.getUserForUID('${UID}')
def g = userService.getUserGroupForUID('${GROUP}')
def out = [uid: u.uid, group: '${GROUP}']
if (g == null) {
  out.error = 'group not found'
  return JsonOutput.toJson(out)
}
def beforeDirect = (u.groups ?: []).collect { it.uid }
def wasDirect = beforeDirect.contains('${GROUP}')
def wasAll = (u.allGroups ?: []).any { it.uid == '${GROUP}' }
out.beforeDirect = beforeDirect.findAll { it.toLowerCase().contains('store') || it == '${GROUP}' }
out.wasDirectMember = wasDirect
out.wasInAllGroups = wasAll

if (wasDirect) {
  def groups = new HashSet(u.groups ?: [])
  groups.remove(g)
  u.groups = groups
  modelService.save(u)
  modelService.refresh(u)
  out.removedDirect = true
} else {
  out.removedDirect = false
  // maybe nested via another group — try remove from group.members if Employee listed there
  try {
    def members = new HashSet(g.members ?: [])
    def hit = members.find { it.uid == '${UID}' }
    if (hit) {
      members.remove(hit)
      g.members = members
      modelService.save(g)
      out.removedFromGroupMembers = true
    }
  } catch (Exception e) {
    out.membersErr = e.message?.take(120)
  }
}

modelService.refresh(u)
out.afterDirect = (u.groups ?: []).collect { it.uid }.findAll { it.toLowerCase().contains('store') || it == '${GROUP}' }
out.afterInAllGroups = (u.allGroups ?: []).any { it.uid == '${GROUP}' }
out.stillIn = (u.allGroups ?: []).collect{it.uid}.findAll{ it == '${GROUP}' || it.toLowerCase().contains('storeagent') }
JsonOutput.toJson(out)
  `, true);

  console.log('RESULT', result);

  // verify Solr search no longer NPE
  const search = await run(`
import groovy.json.JsonOutput
userService.setCurrentUser(userService.getUserForUID('${UID}'))
def out = [:]
out.inStoreAgent = (userService.currentUser.allGroups ?: []).any { it.uid == '${GROUP}' }
try {
  def facetSearchConfigService = spring.getBean('facetSearchConfigService')
  def facetSearchService = spring.getBean('facetSearchService')
  def cfg = facetSearchConfigService.getConfiguration('Solr Config for Backoffice Order')
  def indexedType = cfg.indexConfig.indexedTypes.values().iterator().next()
  def fsq = facetSearchService.createPopulatedSearchQuery(cfg, indexedType)
  fsq.setCurrency('AUD'); fsq.setLanguage('en')
  fsq.setUserQuery('AU261216')
  def sr = facetSearchService.search(fsq)
  def total
  try { total = sr.numberOfResults } catch (Exception e) { total = sr.totalNumberOfResults }
  out.search = [ok:true, total: total]
} catch (Throwable t) {
  out.search = [ok:false, err: t.message?.take(180)]
}
JsonOutput.toJson(out)
  `, false);
  console.log('SEARCH', search);

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

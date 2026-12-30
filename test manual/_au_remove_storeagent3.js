const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const UID = 'Automation_Reg';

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

  async function run(script, commit) {
    const res = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: String(!!commit) },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  const pathInfo = await run(`
import groovy.json.JsonOutput

def u = userService.getUserForUID('${UID}')
def targets = ['au-storeagentgroup','storeagentgroup','au-storeagentrole'] as Set
def paths = []
def directHits = []

(u.groups ?: []).each { dg ->
  def stack = new ArrayDeque()
  stack.push([g: dg, trail: [dg.uid] as List])
  def seen = [] as Set
  while (!stack.isEmpty()) {
    def cur = stack.pop()
    def g = cur.g
    if (g == null || seen.contains(g.uid)) continue
    seen << g.uid
    if (targets.contains(g.uid) || g.uid.toLowerCase().contains('storeagent')) {
      paths << (cur.trail + (targets.contains(g.uid) || g.uid.toLowerCase().contains('storeagent') ? [] : []))
      // trail already ends at current if we push properly
      if (!(cur.trail[-1] == g.uid)) paths[-1] = cur.trail + [g.uid]
      else paths << cur.trail
    }
    (g.groups ?: []).each { parent ->
      def trail2 = new ArrayList(cur.trail)
      trail2 << parent.uid
      stack.push([g: parent, trail: trail2])
    }
  }
  def expanded = ([dg] as List) + ((dg.allGroups ?: []) as List)
  def hit = expanded.collect { it.uid }.findAll { targets.contains(it) || it.toLowerCase().contains('storeagent') }
  if (hit) directHits << [direct: dg.uid, hits: hit.unique().sort()]
}

JsonOutput.toJson([
  direct: (u.groups ?: []).collect { it.uid }.sort(),
  allStore: (u.allGroups ?: []).collect { it.uid }.findAll { it.toLowerCase().contains('storeagent') }.sort(),
  paths: paths.unique().take(40),
  directHits: directHits
])
  `, false);
  console.log('PATH', pathInfo);
  const parsed = JSON.parse(pathInfo);

  // Candidates to remove from Automation_Reg.direct groups: any direct group whose expanded hits include storeagent
  // BUT skip dangerous groups: admingroup, backoffice*, employeegroup, customersupport*, webservice*
  const skip = /^(admin|backoffice|employee|customersupport|csagent|webservice|integration|datahub|audit|cockpit|itemLocking|asagent)/i;
  const removable = (parsed.directHits || [])
    .map((x) => x.direct)
    .filter((uid) => /storeagent/i.test(uid) || (!skip.test(uid) && /store|o2o|pos/i.test(uid)));

  // Prefer removing only groups that are themselves storeagent*
  let removeList = (parsed.direct || []).filter((uid) => /storeagent/i.test(uid));
  if (!removeList.length) {
    // remove direct groups that ONLY exist to pull storeagent — from directHits where direct name contains store/o2o
    removeList = (parsed.directHits || [])
      .filter((x) => /storeagent|storeagentrole|o2o|pos/i.test(x.direct))
      .map((x) => x.direct);
  }
  // Still empty? list all directHits for decision — remove au-storeagentrole if somehow nested display; 
  // Actually if storeagent comes via admingroup/employeegroup we must NOT remove those.
  // Instead detach: for each direct group that inherits storeagent, remove the storeagent parent from THAT group's .groups — TOO GLOBAL.

  // Best one-user fix when inheritance is through a shared employee group:
  // add user to a custom exclusion is not possible.
  // Alternative: remove Automation_Reg from au-storeagentrole if it's a BackofficeRole assigned somehow.

  console.log('removeList candidate', removeList);
  console.log('directHits', JSON.stringify(parsed.directHits, null, 2));

  // Commit: remove storeagent* from user.groups if present; also remove from group.members of those groups.
  // Additionally, if au-storeagentrole is in allGroups via Backoffice role assignment on user, remove that role from user.groups.
  const commitScript = `
import groovy.json.JsonOutput

def u = userService.getUserForUID('${UID}')
def out = [uid: u.uid, removed: [], notes: []]
def want = ['au-storeagentgroup','storeagentgroup','au-storeagentrole','storeagentrole'] as Set

// Remove any direct membership matching want or *storeagent*
def ugs = new HashSet(u.groups ?: [])
def before = ugs.collect { it.uid }.sort()
def toDrop = ugs.findAll { g -> want.contains(g.uid) || g.uid.toLowerCase().contains('storeagent') }
toDrop.each { g ->
  ugs.remove(g)
  out.removed << [uid: g.uid, how: 'user.groups']
}
u.groups = ugs
modelService.save(u)

// Also purge user from those groups' members collections
want.each { guid ->
  try {
    def g = userService.getUserGroupForUID(guid)
    if (!g) return
    def members = new HashSet(g.members ?: [])
    def hit = members.find { it.uid == '${UID}' }
    if (hit) {
      members.remove(hit)
      g.members = members
      modelService.save(g)
      out.removed << [uid: guid, how: 'group.members']
    }
  } catch (Exception e) {
    out.notes << (guid + ':' + e.message?.take(60))
  }
}

modelService.refresh(u)
out.beforeDirectStore = before.findAll { it.toLowerCase().contains('storeagent') || want.contains(it) }
out.afterDirect = (u.groups ?: []).collect { it.uid }.sort()
out.afterStoreAll = (u.allGroups ?: []).collect { it.uid }.findAll { it.toLowerCase().contains('storeagent') || want.contains(it) }.sort()

// If still inherited, find direct parents introducing it and report — then try removing ONLY roles named *storeagent*
if (out.afterStoreAll) {
  def still = []
  (u.groups ?: []).each { dg ->
    def exp = ([dg] as List) + ((dg.allGroups ?: []) as List)
    def hit = exp.collect{it.uid}.findAll{ it.toLowerCase().contains('storeagent') || want.contains(it) }
    if (hit) still << [direct: dg.uid, via: hit.unique().sort()]
  }
  out.stillVia = still
}
JsonOutput.toJson(out)
`;

  // First dry-run analysis already printed; now commit removal of direct storeagent* 
  const committed = await run(commitScript, true);
  console.log('COMMIT', committed);

  const search = await run(`
import groovy.json.JsonOutput
userService.setCurrentUser(userService.getUserForUID('${UID}'))
def out = [:]
out.storeAll = (userService.currentUser.allGroups ?: []).collect{it.uid}.findAll{ it.toLowerCase().contains('storeagent') }.sort()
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

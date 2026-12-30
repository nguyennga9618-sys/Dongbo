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

  // Find inheritance path to au-storeagentgroup / storeagentgroup
  const pathInfo = await run(`
import groovy.json.JsonOutput

def u = userService.getUserForUID('${UID}')
def targetUids = ['au-storeagentgroup','storeagentgroup','au-storeagentrole'] as Set
def direct = (u.groups ?: []).collect { it.uid }.sort()
def all = (u.allGroups ?: []).collect { it.uid }.sort()

// For each direct group, see if it (transitively) contains target
def containsTarget = { g, seen=[] as Set ->
  if (!g || seen.contains(g.uid)) return false
  seen << g.uid
  if (targetUids.contains(g.uid)) return true
  def kids = []
  try { kids.addAll(g.groups ?: []) } catch (Exception ignore) {}
  try { kids.addAll(g.members?.findAll{ it instanceof de.hybris.platform.core.model.user.UserGroupModel } ?: []) } catch (Exception ignore) {}
  // groups relation: subgroup membership often via g.groups (parent groups of this group) OR members that are groups
  kids.any { containsTarget(it, seen) }
}

// Actually in Hybris, user.groups are direct groups; group.groups are groups this group belongs to (parents)
def parentsOf = { g ->
  try { return (g.groups ?: []) as List } catch (Exception e) { return [] }
}

def paths = []
def walk = { g, trail ->
  def uid = g.uid
  def nextTrail = trail + [uid]
  if (targetUids.contains(uid)) {
    paths << nextTrail
    return
  }
  parentsOf(g).each { p ->
    if (!nextTrail.contains(p.uid)) walk(p, nextTrail)
  }
}
(u.groups ?: []).each { g -> walk(g, []) }

// Also check which direct group has storeagent in allGroups expansion
def directHits = []
(u.groups ?: []).each { g ->
  def expanded = ([g] + (g.allGroups ?: [])) 
  def hit = expanded.collect{it.uid}.findAll{ targetUids.contains(it) }
  if (hit) directHits << [direct: g.uid, hits: hit]
}

JsonOutput.toJson([
  direct: direct,
  allTargets: all.findAll{ targetUids.contains(it) || it.toLowerCase().contains('storeagent') },
  paths: paths,
  directHits: directHits
])
  `, false);
  console.log('PATH', pathInfo);

  // Remove storeagentgroup / au-storeagentgroup / au-storeagentrole from direct membership if present,
  // else remove the direct parent that pulls them in (prefer removing storeagent* only, not CS groups)
  const parsed = JSON.parse(pathInfo);
  const toRemove = new Set();
  // If direct membership includes storeagent* remove those
  for (const d of parsed.direct || []) {
    if (/storeagent/i.test(d)) toRemove.add(d);
  }
  // From paths: path[0] is direct group — if path ends at storeagent and path[0] itself is storeagent-ish, remove it.
  // If path[0] is something like auemployeegroup that contains storeagent, we should NOT remove whole employee group.
  // Better: remove every group in the chain that is storeagent* from whoever holds it as member.

  const result = await run(`
import groovy.json.JsonOutput

def u = userService.getUserForUID('${UID}')
def out = [uid: u.uid, actions: []]

def removeUserFromGroup = { groupUid ->
  def g = userService.getUserGroupForUID(groupUid)
  if (!g) { out.actions << [group: groupUid, ok:false, err:'missing']; return }
  def changed = false
  // remove from user's groups
  def ugs = new HashSet(u.groups ?: [])
  if (ugs.contains(g)) {
    ugs.remove(g)
    u.groups = ugs
    modelService.save(u)
    modelService.refresh(u)
    changed = true
    out.actions << [group: groupUid, via:'user.groups', ok:true]
  }
  // also remove user from group.members
  try {
    def members = new HashSet(g.members ?: [])
    def hit = members.find { it.uid == '${UID}' }
    if (hit) {
      members.remove(hit)
      g.members = members
      modelService.save(g)
      changed = true
      out.actions << [group: groupUid, via:'group.members', ok:true]
    }
  } catch (Exception e) {
    out.actions << [group: groupUid, via:'group.members', ok:false, err:e.message?.take(80)]
  }
  if (!changed) out.actions << [group: groupUid, ok:false, err:'not direct member']
}

// Break inheritance: remove storeagent* groups from parent groups that Automation_Reg belongs to,
// but ONLY remove the link parent->storeagent if parent is AU employee/CS related? Safer approach for Automation_Reg:
// remove storeagentgroup and au-storeagentgroup and au-storeagentrole from ANY of Automation_Reg's group graph by detaching those groups from the direct groups' .groups (parents) — wait, groups relation is "groups this belongs to".

// Correct Hybris model:
// - Principal.groups = groups this principal is a member of
// So User.groups = direct groups of user
// UserGroup.groups = groups that this group is a member of (super-groups)

// Inheritance: user in A, A.groups contains B means A is member of B, user gets B.
// To stop user getting au-storeagentgroup, either:
// 1) remove user from A, or
// 2) remove A from au-storeagentgroup (A.groups remove au-storeagentgroup)

def targets = ['au-storeagentgroup','storeagentgroup','au-storeagentrole']
def direct = new ArrayList(u.groups ?: [])

// First try remove if direct
targets.each { removeUserFromGroup(it) }

// Then for each direct group, if that group's parent chain includes targets, remove the membership link at the nearest storeagent edge
direct.each { dg ->
  def stack = [[g: dg, trail: [dg.uid]]]
  def seen = [] as Set
  while (stack) {
    def cur = stack.pop()
    def g = cur.g
    if (!g || seen.contains(g.uid)) continue
    seen << g.uid
    (g.groups ?: []).each { parent ->
      if (targets.contains(parent.uid)) {
        // remove g from being member of parent: g.groups remove parent
        def pgs = new HashSet(g.groups ?: [])
        if (pgs.contains(parent)) {
          // Don't break global AU structure if this would affect all employees.
          // Only do it when direct group itself is Automation-specific? 
          // User asked to remove for search — for Automation_Reg only.
          // Safest for one user: create no structural break; instead remove Automation_Reg from the direct group that causes inheritance IF that direct group is only used for storeagent.
          out.actions << [note: 'inheritance', from: g.uid, to: parent.uid, trail: cur.trail]
        }
      } else if (!targets.contains(parent.uid)) {
        stack << [g: parent, trail: cur.trail + [parent.uid]]
      }
    }
  }
}

modelService.refresh(u)
out.afterTargets = (u.allGroups ?: []).collect{it.uid}.findAll{ targets.contains(it) || it.toLowerCase().contains('storeagent') }
out.afterDirect = (u.groups ?: []).collect{it.uid}.sort()
JsonOutput.toJson(out)
  `, false);

  console.log('DRY', result);

  // Based on paths, remove Automation_Reg from the direct group that introduces storeagent,
  // OR remove storeagent parent link only on groups that are exclusive — let's see paths first then commit.

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

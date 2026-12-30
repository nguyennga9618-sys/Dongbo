const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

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
    timeout: 300000,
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
userService.setCurrentUser(userService.getUserForUID('Automation_Reg'))

def facetSearchConfigService = spring.getBean('facetSearchConfigService')
def facetSearchService = spring.getBean('facetSearchService')
def cfg = facetSearchConfigService.getConfiguration('Solr Config for Backoffice Order')
def indexedType = cfg.indexConfig.indexedTypes.values().iterator().next()

def search = { label ->
  try {
    def fsq = facetSearchService.createPopulatedSearchQuery(cfg, indexedType)
    fsq.setCurrency('AUD'); fsq.setLanguage('en')
    fsq.setUserQuery('AU261216-23649251')
    def sr = facetSearchService.search(fsq)
    def total
    try { total = sr.numberOfResults } catch (Exception e) { total = sr.totalNumberOfResults }
    out[label] = [ok:true, total: total]
  } catch (Throwable t) {
    out[label] = [ok:false, err: t.message?.take(120)]
  }
}

search('before')

// Set pointOfServices to empty list vs wildcard-ish value
sessionService.setAttribute('pointOfServices', '*')
search('withStar')

sessionService.setAttribute('pointOfServices', '')
search('withEmpty')

// deactivate-like: remove user from storeagent temporarily? just set a fake POS code
sessionService.setAttribute('pointOfServices', 'DUMMY_POS')
search('withDummyPos')

// Search without storeagent restriction effect: switch to a user path - use admin already known OK
userService.setCurrentUser(userService.getUserForUID('admin'))
search('asAdmin')

// Back to Automation_Reg but clear storeagent from effective groups? can't easily.
// Instead document which groups trigger POS filter
out.triggerGroups = ['au-storeagentgroup','jp-storeagentgroup','jp-o2o-externalstoreagentgroup','jp-trustedstoreagentgroup']
out.autoInTrigger = userService.getUserForUID('Automation_Reg').allGroups.collect{it.uid}.findAll{ out.triggerGroups.contains(it) }

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 300000,
  });
  const data = await res.json();
  require('fs').writeFileSync(
    path.resolve(__dirname, '_au_order_search_out.json'),
    data.executionResult || JSON.stringify(data, null, 2)
  );
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  console.log(data.executionResult || '(no result)');
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

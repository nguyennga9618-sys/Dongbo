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
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]
def rq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%survey%' OR LOWER({key}) LIKE '%nps%' OR LOWER({key}) LIKE '%qualtrics%' OR LOWER({key}) LIKE '%medallia%' OR LOWER({key}) LIKE '%feedback%' OR LOWER({key}) LIKE '%order.confirm%survey%' OR LOWER({key}) LIKE '%confirmation%survey%'
""")
rq.resultClassList = [String.class, String.class]
rq.count = 200
out.configs = flexibleSearchService.search(rq).result

// AU-specific runtime probes
def keys = [
  'toko.nps.survey.enabled',
  'toko.nps.survey.enabled.au',
  'toko.order.confirmation.survey.enabled',
  'toko.order.confirmation.survey.enabled.au',
  'toko.survey.enabled',
  'toko.survey.enabled.au',
  'qualtrics.survey.enabled',
  'qualtrics.survey.enabled.au',
  'toko.qualtrics.enabled',
  'toko.qualtrics.enabled.au'
]
out.probed = [:]
keys.each { k ->
  try {
    def v = configurationService.configuration.getProperty(k)
    if (v != null) out.probed[k] = String.valueOf(v)
  } catch (Exception ignore) {}
}

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

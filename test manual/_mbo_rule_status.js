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
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 120000 });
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
import de.hybris.platform.core.PK

def enumCodes = [:]
['8796946727003','8796109930587'].each { pk ->
  try { enumCodes[pk] = modelService.get(PK.parse(pk)).code } catch (Exception e) { enumCodes[pk] = e.message }
}

def q = new FlexibleSearchQuery("SELECT {pk} FROM {PromotionSourceRule} WHERE {code} LIKE 'AU_141226%' OR {code} LIKE '%ADD_ON_BENEFIT%'")
q.resultClassList = [PK.class]
def rules = flexibleSearchService.search(q).result.collect { pk ->
  def r = modelService.get(pk)
  [
    code: r.code,
    version: r.version?.toString(),
    status: r.status?.code,
    start: r.startDate?.toString(),
    end: r.endDate?.toString(),
  ]
}

JsonOutput.toJson([enumCodes: enumCodes, rules: rules])
`;
  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 120000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 20).join('\n'));
  else console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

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
def cq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%perk%'
   OR LOWER({key}) LIKE '%adh%'
   OR LOWER({key}) LIKE '%tft%'
   OR LOWER({key}) LIKE '%theft%loss%'
   OR LOWER({key}) LIKE '%accidental%damage%'
   OR LOWER({key}) LIKE '%dual%smc%'
   OR LOWER({key}) LIKE '%smc%tab%'
   OR LOWER({key}) LIKE '%careplus%tab%'
   OR LOWER({key}) LIKE '%insurance%tab%'
   OR LOWER({key}) LIKE '%showperk%'
   OR LOWER({key}) LIKE '%payment.provider%'
   OR LOWER({key}) LIKE '%paymentprovider%'
   OR LOWER({key}) LIKE '%addedservice%pt%'
   OR LOWER({key}) LIKE '%addedservice%.pt.%'
""")
cq.resultClassList = [String.class, String.class]
cq.count = 200
out.cfg = flexibleSearchService.search(cq).result.collect {
  [key: it[0], value: it[1]?.toString()?.take(250)]
}

// also search by value containing ADH/TFT near insurance
def vq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE {value} LIKE '%perks%' OR {value} LIKE '%ADH%' OR {value} LIKE '%TFT%'
""")
vq.resultClassList = [String.class, String.class]
vq.count = 80
out.byValue = flexibleSearchService.search(vq).result.collect {
  [key: it[0], value: it[1]?.toString()?.take(250)]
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

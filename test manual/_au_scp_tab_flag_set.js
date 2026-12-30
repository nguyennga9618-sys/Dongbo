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

  // Broad search for anything that gates theft/ADH tabs or care v2/v3 on sites
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]
def cq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%theft%'
   OR LOWER({key}) LIKE '%adh%'
   OR LOWER({key}) LIKE '%tft%'
   OR LOWER({key}) LIKE '%perk%'
   OR LOWER({key}) LIKE '%smc%tab%'
   OR LOWER({key}) LIKE '%care%tab%'
   OR LOWER({key}) LIKE '%smcv2%'
   OR LOWER({key}) LIKE '%smc.v2%'
   OR LOWER({key}) LIKE '%smc_v2%'
   OR LOWER({key}) LIKE '%care.v2%'
   OR LOWER({key}) LIKE '%carev2%'
   OR LOWER({key}) LIKE '%careplus.v%'
   OR LOWER({key}) LIKE '%hubble.care%'
   OR LOWER({key}) LIKE '%ux2.smc%'
   OR LOWER({key}) LIKE '%ux2-smc%'
   OR LOWER({value}) LIKE '%ADH%'
   OR LOWER({value}) LIKE '%TFT%'
""")
cq.resultClassList = [String.class, String.class]
cq.count = 300
out.cfg = flexibleSearchService.search(cq).result.collect { [key: it[0], value: it[1]?.toString()?.take(220)] }

// Also look at media/cms components for care popup
def mq = new FlexibleSearchQuery("""
SELECT {uid},{name} FROM {CMSComponent}
WHERE LOWER({uid}) LIKE '%care%' OR LOWER({name}) LIKE '%care%plus%' OR LOWER({uid}) LIKE '%smc%'
""")
mq.resultClassList = [String.class, String.class]
mq.count = 40
try {
  out.cms = flexibleSearchService.search(mq).result.collect { [uid: it[0], name: it[1]?.toString()?.take(80)] }
} catch (Exception e) { out.cmsErr = e.message?.take(100) }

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
  const parsed = JSON.parse(data.executionResult);
  // filter interesting
  const interesting = (parsed.cfg || []).filter((r) =>
    /perk|adh|tft|theft|tab|v2|v3|hubble|ux2|careplus|smc\.|popup/i.test(r.key) &&
    !/p1archive|erpTradeIn|samsung_perks_au\.(show|saved|share|hide|block|allow|wishlist|watermark|discount|aem|checkout\.sso|tagging)/i.test(r.key)
  );
  console.log(JSON.stringify({ count: interesting.length, interesting, cms: parsed.cms?.slice(0, 20) }, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

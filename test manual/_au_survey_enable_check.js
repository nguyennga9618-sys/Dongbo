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
WHERE LOWER({key}) LIKE '%medallia%' OR LOWER({key}) LIKE '%kampyle%' OR LOWER({key}) LIKE '%nebula%'
""")
rq.resultClassList = [String.class, String.class]
rq.count = 200
out.medalliaAll = flexibleSearchService.search(rq).result.collect { [it[0], it[1]?.toString()?.take(80)] }

// compare sites that have guest survey in tests: AE, IT, DE keys
def rq2 = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%medallia%' OR LOWER({key}) LIKE '%kampyle%' OR (LOWER({key}) LIKE '%nps%' AND LOWER({key}) LIKE '%enable%')
""")
rq2.resultClassList = [String.class, String.class]
rq2.count = 300
out.allRelated = flexibleSearchService.search(rq2).result.collect { [it[0], it[1]?.toString()?.take(100)] }

// EmailOrderConfirmationSurveyLinkComponent content
try {
  def rq3 = new FlexibleSearchQuery("""
SELECT {c.uid},{c.content},{cv.version}
FROM {CMSParagraphComponent AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {c.uid}='EmailOrderConfirmationSurveyLinkComponent' AND {cat.id}='auContentCatalog' AND {cv.version}='Online'
""")
  rq3.resultClassList = [String.class, String.class, String.class]
  out.emailSurveyContent = flexibleSearchService.search(rq3).result.collect{ [it[0], it[1]?.take(300), it[2]] }
} catch (Exception e) {
  out.emailSurveyContent = e.message?.take(200)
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

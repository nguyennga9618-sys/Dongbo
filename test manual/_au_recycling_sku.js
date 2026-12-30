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

// Delivery modes with recycling in code/name for AU store
def rq = new FlexibleSearchQuery("""
SELECT {dm.code},{dm.name[en]},{dm.active}
FROM {DeliveryMode AS dm}
WHERE LOWER({dm.code}) LIKE '%recycl%' OR LOWER({dm.name[en]}) LIKE '%recycl%'
   OR LOWER({dm.code}) LIKE '%install%' OR LOWER({dm.name[en]}) LIKE '%install%recycl%'
""")
rq.resultClassList = [String.class, String.class, Boolean.class]
rq.count = 80
out.recyclModes = flexibleSearchService.search(rq).result.collect { [code: it[0], name: it[1], active: it[2]] }

// ZoneDeliveryMode / Toko delivery that mention recycling
try {
  def rq2 = new FlexibleSearchQuery("""
SELECT {dm.code},{dm.name[en]},{dm.active}
FROM {ZoneDeliveryMode AS dm}
WHERE LOWER({dm.code}) LIKE '%recycl%' OR LOWER({dm.name[en]}) LIKE '%recycl%'
   OR LOWER({dm.name[en]}) LIKE '%delivery%install%'
""")
  rq2.resultClassList = [String.class, String.class, Boolean.class]
  rq2.count = 80
  out.zoneRecycl = flexibleSearchService.search(rq2).result.collect { [code: it[0], name: it[1], active: it[2]] }
} catch (Exception e) { out.zoneRecyclErr = e.message?.take(150) }

// All AU-ish delivery mode names containing Recycling
try {
  def rq3 = new FlexibleSearchQuery("""
SELECT {dm.code},{dm.name[en]},{dm.active}
FROM {DeliveryMode AS dm}
WHERE LOWER({dm.name[en]}) LIKE '%recycling%'
""")
  rq3.resultClassList = [String.class, String.class, Boolean.class]
  rq3.count = 50
  out.byName = flexibleSearchService.search(rq3).result.collect { [code: it[0], name: it[1], active: it[2]] }
} catch (Exception e) { out.byNameErr = e.message?.take(150) }

// Config keys recycling
try {
  def cq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%recycl%' OR LOWER({value}) LIKE '%recycl%information%'
""")
  cq.resultClassList = [String.class, String.class]
  cq.count = 50
  out.cfg = flexibleSearchService.search(cq).result.collect { [it[0], it[1]?.toString()?.take(120)] }
} catch (Exception e) { out.cfgErr = e.message?.take(150) }

// CMS link / content recycling information
try {
  def cq2 = new FlexibleSearchQuery("""
SELECT {c.uid},{c.name},{cv.version}
FROM {CMSLinkComponent AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND (LOWER({c.uid}) LIKE '%recycl%' OR LOWER({c.name}) LIKE '%recycl%' OR LOWER({c.linkName[en]}) LIKE '%recycl%')
""")
  cq2.resultClassList = [String.class, String.class, String.class]
  cq2.count = 30
  out.cmsLinks = flexibleSearchService.search(cq2).result.collect { [uid: it[0], name: it[1], ver: it[2]] }
} catch (Exception e) { out.cmsLinksErr = e.message?.take(200) }

try {
  def cq3 = new FlexibleSearchQuery("""
SELECT {c.uid},{c.name},{cv.version}
FROM {CMSParagraphComponent AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND (LOWER({c.uid}) LIKE '%recycl%' OR LOWER({c.name}) LIKE '%recycl%')
""")
  cq3.resultClassList = [String.class, String.class, String.class]
  cq3.count = 30
  out.cmsPara = flexibleSearchService.search(cq3).result.collect { [uid: it[0], name: it[1], ver: it[2]] }
} catch (Exception e) { out.cmsParaErr = e.message?.take(200) }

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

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
  token = csrf(await (await ctx.get(HAC + '/console/scripting')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def out = [:]

// Find *-contents CMS related to delivery modes
def cq = new FlexibleSearchQuery("""
SELECT {c.uid},{t.code},{c.name}
FROM {CMSItem AS c JOIN ComposedType AS t ON {c.itemtype}={t.pk}
  JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version}='Online'
AND (
  LOWER({c.uid}) LIKE '%-contents'
  OR LOWER({c.uid}) LIKE '%delivery%info%'
  OR LOWER({c.uid}) LIKE '%important%'
  OR LOWER({c.uid}) LIKE 'au-home%'
  OR LOWER({c.uid}) LIKE 'au-wall%'
  OR LOWER({c.uid}) LIKE 'standard-au%'
)
""")
cq.resultClassList = [String.class, String.class, String.class]
cq.count = 80
out.cmsItems = flexibleSearchService.search(cq).result.collect { [uid: it[0], type: it[1], name: it[2]] }

// TokoCMSHtmlComponent attrs + sample content for aircon + our modes
def uids = [
  'standard-au-CE-aircon-installation-large-contents',
  'au-home-appliance-installation-contents',
  'au-wallmount-small-tv-nsw-contents',
  'au-wallmount-medium-tv-nsw-contents',
  'au-desktop-installation-contents',
  'standard-au-road-CE-contents',
  'au-CE-fixed-date-delivery-contents'
]
out.components = []
uids.each { uid ->
  def q = new FlexibleSearchQuery("""
SELECT {pk} FROM {CMSItem AS c
  JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version}='Online' AND {c.uid}=?u
""")
  q.addQueryParameter('u', uid)
  q.resultClassList = [PK.class]
  def pk = flexibleSearchService.search(q).result.find()
  if (!pk) { out.components << [uid: uid, missing: true]; return }
  def c = modelService.get(pk)
  def it = c.itemtype
  def row = [uid: uid, type: (it instanceof String) ? it : (it?.code ?: c.getClass().simpleName)]
  ['content','htmlContent','appContent','summary','description','name'].each { a ->
    try {
      def v = c.getProperty(a)
      if (v instanceof String) row[a] = [len: v.length(), preview: v.take(200)]
      else if (v != null) row[a] = v.toString().take(100)
    } catch (Exception e) {}
  }
  out.components << row
}

// type attrs for TokoCMSHtmlComponent
try {
  def t = typeService.getComposedTypeForCode('TokoCMSHtmlComponent')
  out.tokoHtmlAttrs = (t.declaredattributedescriptors)*.qualifier
} catch (Exception e) { out.tokoHtmlErr = e.message?.take(100) }

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  else console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

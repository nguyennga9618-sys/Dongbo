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

def q = new FlexibleSearchQuery("SELECT {pk} FROM {ZoneDeliveryMode} WHERE {code}='au-home-appliance-installation'")
q.resultClassList = [PK.class]
def dm = modelService.get(flexibleSearchService.search(q).result.find())
out.className = dm.getClass().getName()
try {
  def it = dm.itemtype
  out.itemtype = (it instanceof String) ? it : it.code
} catch (Exception e) { out.itemtypeErr = e.message?.take(80) }

def t = typeService.getComposedTypeForCode(out.itemtype ?: 'ZoneDeliveryMode')
def ads = (t.declaredattributedescriptors + t.inheritedattributedescriptors)
out.docAttrs = ads.findAll { it.qualifier.toLowerCase().contains('doc') || it.qualifier.toLowerCase().contains('summ') }.collect {
  def at = it.attributeType
  [
    q: it.qualifier,
    type: (at instanceof String) ? at : at?.code,
    localized: it.localized,
    writable: it.writable
  ]
}

// try getters
['getSummary','getAllDocuments','getDocuments','getDeliveryModeDocuments'].each { m ->
  try {
    def meth = dm.getClass().getMethod(m)
    def v = meth.invoke(dm)
    if (v == null) out[m] = null
    else if (v instanceof String) out[m] = [len: v.length(), preview: v.take(100)]
    else if (v instanceof Collection) out[m] = [size: v.size(), sample: v.take(3)*.toString()]
    else out[m] = v.toString().take(120)
  } catch (Exception e) { out[m] = 'ERR ' + e.class.simpleName + ' ' + e.message?.take(80) }
}

// Search any delivery mode that has documents via FS relation table guess
['DeliveryMode2DocumentRelation','TokoDeliveryModeDocument','DeliveryModeDocument','Document'].each { tn ->
  try {
    typeService.getComposedTypeForCode(tn)
    out['type_'+tn] = true
    def ct = typeService.getComposedTypeForCode(tn)
    out['attrs_'+tn] = (ct.declaredattributedescriptors)*.qualifier.take(40)
  } catch (Exception e) { out['type_'+tn] = false }
}

try {
  def rels = ads.findAll {
    def qn = it.qualifier.toLowerCase()
    qn.contains('document') || qn.contains('media')
  }
  out.rels = rels.collect { [q: it.qualifier, t: (it.attributeType instanceof String) ? it.attributeType : it.attributeType?.code] }
} catch (Exception e) { out.relsErr = e.message?.take(100) }

// Dump OCC-like: does summary map from localized?
out.summaryDirect = dm.summary?.take(80)
try { out.summaryEn = dm.getSummary(Locale.ENGLISH)?.take(80) } catch (Exception e) {}

// Search Media linked by code pattern for delivery info
try {
  def mq = new FlexibleSearchQuery("""
SELECT {m.code},{m.realFileName},{m.mime}
FROM {Media AS m JOIN CatalogVersion AS cv ON {m.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version}='Online'
AND (LOWER({m.code}) LIKE '%important%' OR LOWER({m.code}) LIKE '%wall%mount%' OR LOWER({m.code}) LIKE '%delivery%info%'
 OR LOWER({m.code}) LIKE '%installation%info%' OR LOWER({m.realFileName}) LIKE '%important%')
""")
  mq.resultClassList = [String.class, String.class, String.class]
  mq.count = 30
  out.media = flexibleSearchService.search(mq).result.collect { [code: it[0], file: it[1], mime: it[2]] }
} catch (Exception e) { out.mediaErr = e.message?.take(120) }

// CMS paragraphs with delivery info
try {
  def cq = new FlexibleSearchQuery("""
SELECT {c.uid},{c.name}
FROM {CMSParagraphComponent AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version}='Online'
AND (LOWER({c.uid}) LIKE '%deliver%' OR LOWER({c.uid}) LIKE '%install%' OR LOWER({c.name}) LIKE '%important%information%')
""")
  cq.resultClassList = [String.class, String.class]
  cq.count = 30
  out.cms = flexibleSearchService.search(cq).result.collect { [uid: it[0], name: it[1]] }
} catch (Exception e) { out.cmsErr = e.message?.take(120) }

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

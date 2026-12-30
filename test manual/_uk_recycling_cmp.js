const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

async function probe(label, hac, pass, store, api) {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  function csrf(html) {
    const m =
      html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
      html.match(/name="_csrf"[^>]*value="([^"]+)"/);
    if (!m) throw new Error('CSRF');
    return m[1];
  }
  let token = csrf(await (await ctx.get(hac + '/login')).text());
  await ctx.post(hac + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: pass, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(hac + '/console/flexsearch')).text());
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
def out=[:]
def cat='${store}ContentCatalog'
try {
  def cq=new FlexibleSearchQuery("""
SELECT {c.uid},{c.name},{t.code}
FROM {CMSItem AS c JOIN ComposedType AS t ON {c.itemtype}={t.pk}
 JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
 JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}=?cat AND {cv.version}='Online'
 AND (LOWER({c.uid}) LIKE '%recycl%' OR LOWER({c.name}) LIKE '%recycl%' OR LOWER({c.uid}) LIKE '%weee%')
""")
  cq.addQueryParameter('cat', cat)
  cq.resultClassList=[String.class,String.class,String.class]
  cq.count=40
  out.cms=flexibleSearchService.search(cq).result.collect{[uid:it[0],name:it[1],type:it[2]]}
} catch(Exception e){ out.cmsErr=e.message?.take(200) }
try {
  def dq=new FlexibleSearchQuery("""
SELECT {code},{name[en]},{active} FROM {DeliveryMode}
WHERE LOWER({name[en]}) LIKE '%recycl%' OR LOWER({code}) LIKE '%recycl%'
""")
  dq.resultClassList=[String.class,String.class,Boolean.class]
  dq.count=40
  out.dms=flexibleSearchService.search(dq).result.collect{[code:it[0],name:it[1],active:it[2]]}
} catch(Exception e){ out.dmsErr=e.message?.take(150) }
try {
  def kq=new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%recycl%' OR LOWER({key}) LIKE '%weee%'
""")
  kq.resultClassList=[String.class,String.class]
  kq.count=40
  out.cfg=flexibleSearchService.search(kq).result.collect{[it[0], it[1]?.toString()?.take(120)]}
} catch(Exception e){ out.cfgErr=e.message?.take(120) }
JsonOutput.toJson(out)
`;
  const res = await ctx.post(hac + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  await ctx.dispose();
  if (data.stacktraceText) return { error: data.stacktraceText.split('\n').slice(0, 20).join('\n') };
  return JSON.parse(data.executionResult);
}

(async () => {
  const out = {
    AU: await probe(
      'AU',
      'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac',
      process.env.AUTOMATION_REG_SMA_PASSWORD,
      'au',
      null
    ),
    UK: await probe(
      'UK',
      'https://backoffice.cnmzsgcaar-samsungel3-s2-public.model-t.cc.commerce.ondemand.com/hac',
      process.env.AUTOMATION_REG_SMS_PASSWORD,
      'uk',
      null
    ),
  };
  console.log(JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const STG = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const PROD = 'https://api.shop.samsung.com/tokocommercewebservices/v2/au';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function groovyTriple(s) {
  return "'''" + String(s).replace(/'''/g, "''' + \"'''\" + '''") + "'''";
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  // 1) Inspect existing aircon fragment structure on STG2
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/scripting')).text());

  const inspect = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def out = [:]

// dump aircon content page + component
def loadByUid = { uid ->
  def q = new FlexibleSearchQuery("""
SELECT {pk} FROM {CMSItem AS c
  JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version} IN ('Online','Staged') AND {c.uid}=?u
""")
  q.addQueryParameter('u', uid)
  q.resultClassList = [PK.class]
  q.count = 5
  flexibleSearchService.search(q).result.collect { pk ->
    def c = modelService.get(pk)
    def it = c.itemtype
    def row = [
      uid: uid,
      pk: pk.toString(),
      type: (it instanceof String) ? it : it?.code,
      cv: c.catalogVersion?.version
    ]
    (c.getClass().methods.findAll{it.name.startsWith('get') && it.parameterTypes.length==0}*.name).findAll{
      def n=it.toLowerCase()
      n.contains('content')||n.contains('html')||n.contains('title')||n.contains('label')||n.contains('master')||n.contains('template')||n.contains('slot')||n.contains('component')||n.contains('name')||n.contains('page')
    }.unique().each { g ->
      try {
        def v = c."\$g"()
        if (v == null) return
        if (v instanceof String) row[g] = v.take(180)
        else if (v instanceof Collection) row[g] = v.collect{ x ->
          try { x.uid ?: x.code ?: x.toString().take(60) } catch (Exception e1) { x.toString().take(60) }
        }.take(10)
        else row[g] = v.toString().take(100)
      } catch (Exception e) {}
    }
    // property content
    ['content','htmlContent','appContent'].each { a ->
      try {
        def v = c.getProperty(a)
        if (v instanceof String) row['prop_'+a] = [len:v.length(), preview:v.take(200)]
      } catch (Exception e) {}
    }
    row
  }
}

out.airconPage = loadByUid('standard-au-CE-aircon-installation-large')
out.airconContents = loadByUid('standard-au-CE-aircon-installation-large-contents')
out.airconContents2 = loadByUid('AIRCON-contents')
out.xlTv = loadByUid('au-xl-tv-contents')

// TokoCMSHtmlComponent attribute descriptors
try {
  def t = typeService.getComposedTypeForCode('TokoCMSHtmlComponent')
  out.htmlAttrs = (t.declaredattributedescriptors + t.inheritedattributedescriptors)*.qualifier.findAll{
    def n=it.toLowerCase(); n.contains('content')||n.contains('html')||n.contains('uid')||n.contains('name')||n.contains('catalog')
  }.unique().sort()
} catch (Exception e) { out.htmlAttrsErr = e.message?.take(100) }

try {
  def t = typeService.getComposedTypeForCode('ContentPage')
  out.pageAttrs = (t.declaredattributedescriptors)*.qualifier.findAll{
    def n=it.toLowerCase(); n.contains('label')||n.contains('title')||n.contains('template')||n.contains('master')||n.contains('uid')||n.contains('name')
  }
} catch (Exception e) {}

JsonOutput.toJson(out)
`;

  let res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script: inspect, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  let data = await res.json();
  if (data.stacktraceText) {
    console.error('inspect fail', data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  } else {
    console.log('INSPECT', data.executionResult);
    fs.writeFileSync(path.join(__dirname, '_au_cms_inspect.json'), data.executionResult);
  }

  // 2) Try OCC CMS pages on PROD/STG for mode codes
  const modes = [
    'au-home-appliance-installation',
    'au-wallmount-small-tv-nsw',
    'au-wallmount-medium-tv-nsw',
    'au-desktop-installation',
    'standard-au-road-CE',
    'standard-au-CE-aircon-installation-large',
  ];
  for (const env of [
    ['PROD', PROD],
    ['STG', STG],
  ]) {
    console.log('\nCMS pages', env[0]);
    for (const mode of modes) {
      for (const pathTry of [
        `/cms/pages?pageType=ContentPage&pageLabelOrId=${mode}&fields=FULL`,
        `/cms/pages?pageType=ContentPage&code=${mode}&fields=FULL`,
        `/cms/components?componentIds=${mode}-contents&fields=FULL`,
        `/cms/components?componentIds=${mode}&fields=FULL`,
      ]) {
        const r = await ctx.get(env[1] + pathTry, { timeout: 30000 });
        if (r.status() === 200) {
          const j = await r.json();
          const preview = JSON.stringify(j).slice(0, 300);
          console.log(mode, pathTry.split('?')[0], preview);
        }
      }
    }
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

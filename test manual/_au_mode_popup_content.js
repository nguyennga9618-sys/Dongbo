const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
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
  const login = await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  if (login.status() !== 302 || (login.headers().location || '').includes('login_error')) {
    throw new Error('login fail');
  }
  token = csrf(await (await ctx.get(HAC + '/console/scripting')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def out = [:]

// attrs that could feed popup on ZoneDeliveryMode
def t = typeService.getComposedTypeForCode('ZoneDeliveryMode')
out.infoAttrs = (t.declaredattributedescriptors + t.inheritedattributedescriptors)
  .collect{it.qualifier}.unique().findAll {
    def n = it.toLowerCase()
    n.contains('link') || n.contains('info') || n.contains('document') || n.contains('desc') ||
    n.contains('html') || n.contains('content') || n.contains('media') || n.contains('popup') ||
    n.contains('message') || n.contains('term') || n.contains('additional')
  }.sort()

// All modes with non-empty linkText — dump content fields
def dq = new FlexibleSearchQuery("""
SELECT {pk} FROM {ZoneDeliveryMode}
WHERE {linkText} IS NOT NULL AND {linkText} <> ''
""")
dq.resultClassList = [PK.class]
dq.count = 80
out.modes = []
out.withDocs = []
out.withDesc = []
out.withAnyContent = []

flexibleSearchService.search(dq).result.each { pk ->
  def dm = modelService.get(pk)
  def row = [code: dm.code, linkText: dm.linkText?.take(100)]
  out.infoAttrs.each { a ->
    try {
      def v = dm.getProperty(a)
      if (v == null) return
      if (v instanceof String && v.trim()) {
        row[a] = [len: v.length(), preview: v.take(180)]
      } else if (v instanceof Collection && v.size() > 0) {
        row[a] = v.collect { x ->
          def m = [str: x?.toString()?.take(80)]
          try { m.code = x.code } catch (Exception e1) {}
          try { m.realFileName = x.realFileName } catch (Exception e1) {}
          try { m.url = x.URL ?: x.url } catch (Exception e1) {}
          try { m.downloadUrl = x.downloadURL } catch (Exception e1) {}
          try {
            if (x.media != null) {
              m.media = x.media.code
              try { m.mediaUrl = x.media.URL } catch (Exception e2) {}
            }
          } catch (Exception e1) {}
          try { m.mime = x.mime } catch (Exception e1) {}
          m
        }
      } else if (!(v instanceof String) && !(v instanceof Collection) && !(v instanceof Boolean)) {
        row[a] = [class: v.getClass().simpleName, str: v.toString().take(100)]
      } else if (v instanceof Boolean) {
        row[a] = v
      }
    } catch (Exception e) {}
  }
  out.modes << row
  def hasDocs = row.allDocuments instanceof List && row.allDocuments.size() > 0
  def hasDesc = row.description?.len > 0 || row.longDescription?.len > 0 || row.additionalMessage?.len > 0
  if (hasDocs) out.withDocs << row.code
  if (hasDesc) out.withDesc << [code: row.code, keys: row.keySet().findAll{it != 'code' && it != 'linkText'}]
  if (hasDocs || hasDesc) out.withAnyContent << row.code
}

// What is allDocuments type / sample any DeliveryMode or DeliveryService with docs
try {
  def aq = new FlexibleSearchQuery("""
SELECT {pk} FROM {ZoneDeliveryMode} WHERE {allDocuments} IS NOT NULL
""")
  // may not work for collections
} catch (Exception e) {}

// Search Media / Document with delivery-ish codes
try {
  def mq = new FlexibleSearchQuery("""
SELECT {m.code},{m.realFileName},{m.mime}
FROM {Media AS m
  JOIN CatalogVersion AS cv ON {m.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version}='Online'
  AND (
    LOWER({m.code}) LIKE '%deliver%' OR LOWER({m.code}) LIKE '%install%' OR
    LOWER({m.code}) LIKE '%wall%mount%' OR LOWER({m.realFileName}) LIKE '%deliver%' OR
    LOWER({m.code}) LIKE '%important%' OR LOWER({m.code}) LIKE '%information%'
  )
""")
  mq.resultClassList = [String.class, String.class, String.class]
  mq.count = 40
  out.deliveryMedia = flexibleSearchService.search(mq).result.collect {
    [code: it[0], file: it[1], mime: it[2]]
  }
} catch (Exception e) { out.deliveryMediaErr = e.message?.take(200) }

// Document type?
['Document','MediaContainer','CMSParagraphComponent','TokoDocument','ContentPage'].each { tn ->
  try { typeService.getComposedTypeForCode(tn); out['type_'+tn]=true } catch (Exception e) { out['type_'+tn]=false }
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
    console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
    process.exit(1);
  }
  const parsed = JSON.parse(data.executionResult);
  console.log('infoAttrs', parsed.infoAttrs);
  console.log('withDocs', parsed.withDocs);
  console.log('withDesc', JSON.stringify(parsed.withDesc, null, 2));
  console.log('withAnyContent', parsed.withAnyContent);
  console.log('deliveryMedia', JSON.stringify(parsed.deliveryMedia, null, 2));
  console.log(
    'modes detail (content fields only):',
    JSON.stringify(
      parsed.modes.map((m) => {
        const copy = { ...m };
        // drop null-ish
        Object.keys(copy).forEach((k) => {
          if (copy[k] == null || copy[k] === false) delete copy[k];
        });
        return copy;
      }),
      null,
      2
    ).slice(0, 12000)
  );

  // OCC: check allDocuments / description on QA75 modes
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: 'QA75QN90DAWXXY' }, quantity: 1 },
  });
  const r = await ctx.get(
    `${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=2000`
  );
  const j = await r.json();
  const occRows = [];
  for (const g of j.deliveryGroups || []) {
    for (const m of g.deliveryModes || []) {
      if (!m.linkText) continue;
      occRows.push({
        code: m.code,
        linkText: m.linkText,
        allDocuments: m.allDocuments,
        description: (m.description || '').slice(0, 150),
        longDescription: (m.longDescription || '').slice(0, 150),
        keys: Object.keys(m).filter((k) =>
          /doc|desc|info|link|content|html|message|term|media/i.test(k)
        ),
        docRelated: Object.fromEntries(
          Object.entries(m).filter(([k]) =>
            /doc|desc|info|content|html|message|term|media|popup/i.test(k)
          )
        ),
      });
    }
  }
  console.log('\nOCC linkText modes:', JSON.stringify(occRows, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

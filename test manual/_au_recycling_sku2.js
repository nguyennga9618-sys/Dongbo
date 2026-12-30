const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SHOP = 'https://stg2.shop.samsung.com/au';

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

  // 1) HAC: find CE TVs / HA with installation DMs + any recycling-related product attr / category
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]

// product attributes containing recycl
try {
  def aq = new FlexibleSearchQuery("""
SELECT {a.qualifier},{a.name[en]} FROM {AttributeDescriptor AS a JOIN ComposedType AS t ON {a.enclosingType}={t.pk}}
WHERE LOWER({a.qualifier}) LIKE '%recycl%' OR LOWER({a.name[en]}) LIKE '%recycl%'
""")
  aq.resultClassList = [String.class, String.class]
  aq.count = 50
  out.attrs = flexibleSearchService.search(aq).result.collect { [it[0], it[1]] }
} catch (Exception e) { out.attrsErr = e.message?.take(150) }

// messages / properties
try {
  def mq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%weee%' OR LOWER({key}) LIKE '%takeback%' OR LOWER({key}) LIKE '%take-back%'
   OR LOWER({key}) LIKE '%recycl%' OR LOWER({key}) LIKE '%packaging%recycl%'
""")
  mq.resultClassList = [String.class, String.class]
  mq.count = 80
  out.cfg = flexibleSearchService.search(mq).result.collect { [it[0], it[1]?.toString()?.take(150)] }
} catch (Exception e) { out.cfgErr = e.message?.take(150) }

// CMS anywhere au with recycl / weee
try {
  def cq = new FlexibleSearchQuery("""
SELECT {c.uid},{c.itemtype},{cv.version}
FROM {CMSItem AS c JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk} JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version}='Online'
  AND (LOWER({c.uid}) LIKE '%recycl%' OR LOWER({c.uid}) LIKE '%weee%' OR LOWER({c.name}) LIKE '%recycl%' OR LOWER({c.name}) LIKE '%weee%')
""")
  cq.count = 40
  out.cms = flexibleSearchService.search(cq).result.collect { [uid: String.valueOf(it[0]), type: String.valueOf(it[1]), ver: String.valueOf(it[2])] }
} catch (Exception e) { out.cmsErr = e.message?.take(200) }

// ZoneDeliveryModeValue / products linked to au-ce-standard-installation or au-home-appliance-installation with stock
def modes = ['au-ce-standard-installation','au-home-appliance-installation','au-installation-standard','au-installation-premium']
out.modeProducts = [:]
modes.each { code ->
  try {
    def dm = flexibleSearchService.search("SELECT {pk} FROM {DeliveryMode} WHERE {code}='" + code + "'").result
    if (!dm) { out.modeProducts[code] = 'missing'; return }
    // products that have this delivery mode via Product.deliveryModes or TokoProductDeliveryMode
    def pq = new FlexibleSearchQuery("""
SELECT {p.code}
FROM {Product AS p JOIN ProductDeliveryModeRelation AS rel ON {rel.source}={p.pk} JOIN DeliveryMode AS dm ON {rel.target}={dm.pk}}
WHERE {dm.code}=?c
""")
    pq.addQueryParameter('c', code)
    pq.resultClassList = [String.class]
    pq.count = 15
    def list = flexibleSearchService.search(pq).result
    if (!list) {
      // try opposite relation naming
      def pq2 = new FlexibleSearchQuery("""
SELECT {p.code} FROM {Product AS p} WHERE {p.deliveryModes} LIKE ?c
""")
      // won't work; try ZoneDeliveryMode
      out.modeProducts[code] = []
    } else {
      out.modeProducts[code] = list
    }
  } catch (Exception e) {
    out.modeProducts[code] = e.message?.take(180)
  }
}

// fallback: products in TV / HA categories with stock on au
try {
  def pq = new FlexibleSearchQuery("""
SELECT DISTINCT {p.code},{p.name[en]}
FROM {Product AS p
  JOIN CategoryProductRelation AS rel ON {rel.target}={p.pk}
  JOIN Category AS c ON {rel.source}={c.pk}
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}
  JOIN StockLevel AS sl ON {sl.productCode}={p.code}}
WHERE {cat.id}='auProductCatalog' AND {cv.version}='Online'
  AND {sl.available}>0
  AND (LOWER({c.code}) LIKE '%tv%' OR LOWER({c.code}) LIKE '%washer%' OR LOWER({c.code}) LIKE '%fridge%' OR LOWER({c.code}) LIKE '%refrigerator%' OR LOWER({p.code}) LIKE 'QA%' OR LOWER({p.code}) LIKE 'WW%' OR LOWER({p.code}) LIKE 'RF%')
""")
  pq.resultClassList = [String.class, String.class]
  pq.count = 20
  out.stockedCE = flexibleSearchService.search(pq).result.collect { [sku: it[0], name: it[1]?.toString()?.take(80)] }
} catch (Exception e) { out.stockedCEErr = e.message?.take(250) }

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error('HAC', data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  } else {
    console.log('HAC', data.executionResult);
  }

  // 2) OCC: try a few AU CE SKUs delivery modes for current cart/product
  const skus = [
    'QA65QN90DAWXXY',
    'QA55QN90DAWXXY',
    'QA65S85FAEXXY',
    'QA65LS03FAWXXY',
    'WW80T554DAN1A1',
    'RF85DB960012A1',
  ];
  const occ = {};
  for (const sku of skus) {
    try {
      const url =
        SHOP.replace('https://stg2.shop.samsung.com/au', 'https://s2-sma-api-cdn.ecom-stg.samsung.com') +
        `/tokocommercewebservices/v2/au/products/${sku}?fields=FULL`;
      // try known AU api domain from env/context
    } catch (e) { }
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

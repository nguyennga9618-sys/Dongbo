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

  // 1) Find ZoneDeliveryModeValue for au-mx-* and which warehouses; find SM products in those WHs
  // Also dump deliveryServices relation attribute on ZoneDeliveryMode
  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
import de.hybris.platform.basecommerce.enums.InStockStatus
import de.hybris.platform.catalog.enums.ArticleApprovalStatus

def out = [:]

// attrs on ZoneDeliveryMode related to services
try {
  def t = typeService.getComposedTypeForCode('ZoneDeliveryMode')
  out.dmServiceAttrs = (t.declaredattributedescriptors + t.inheritedattributedescriptors)
    .collect{it.qualifier}.unique().findAll {
      def n = it.toLowerCase()
      n.contains('service') || n.contains('link') || n.contains('document') || n.contains('info')
    }.sort()
} catch (Exception e) { out.dmServiceAttrsErr = e.message?.take(120) }

// sample mx modes detail
out.mxModes = []
['au-mx-batterypack','au-mx-o2o-pre-order','au-mx-pre-order','standard-au-gross','standard-au-road'].each { code ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {ZoneDeliveryMode} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  def pk = flexibleSearchService.search(q).result.find()
  if (!pk) { out.mxModes << [code:code, missing:true]; return }
  def dm = modelService.get(pk)
  def row = [code: code, linkText: dm.linkText?.take(100)]
  out.dmServiceAttrs.each { a ->
    try {
      def v = dm.getProperty(a)
      if (v == null) return
      if (v instanceof Collection) row[a] = v.collect { it?.code ?: it?.toString()?.take(60) }
      else if (v instanceof String) row[a] = v.take(120)
      else row[a] = v.toString().take(120)
    } catch (Exception e) {}
  }
  out.mxModes << row
}

// Zone values for mx modes
try {
  def zq = new FlexibleSearchQuery("""
SELECT {dm.code}, {z.code}, {zdm.value}
FROM {ZoneDeliveryModeValue AS zdm
  JOIN ZoneDeliveryMode AS dm ON {zdm.deliveryMode}={dm.pk}
  JOIN Zone AS z ON {zdm.zone}={z.pk}}
WHERE {dm.code} LIKE 'au-mx%'
""")
  zq.resultClassList = [String.class, String.class, Object.class]
  zq.count = 40
  out.mxZones = flexibleSearchService.search(zq).result.collect {
    [mode: it[0], zone: it[1], value: it[2]?.toString()]
  }
} catch (Exception e) { out.mxZonesErr = e.message?.take(200) }

// Force stock + approve a few IM SKUs then we'll OCC-check
def force = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, 'forceInStock')
out.stocked = []
['SM-S936BZKAATS','SM-S938BZKAATS','SM-A576BZVOATS','SM-A276BZKDATS','SM-F956BZKAATS','SM-X910NZAAXSA','SM-L705FZB1XSA','SM-R420NZKAASA'].each { sku ->
  def q = new FlexibleSearchQuery("""
SELECT {p.pk} FROM {Product AS p
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auProductCatalog' AND {cv.version}='Online' AND {p.code}=?c
""")
  q.addQueryParameter('c', sku)
  q.resultClassList = [PK.class]
  def pk = flexibleSearchService.search(q).result.find()
  if (!pk) { out.stocked << [sku:sku, missing:true]; return }
  def p = modelService.get(pk)
  p.approvalStatus = ArticleApprovalStatus.APPROVED
  modelService.save(p)
  def sq = new FlexibleSearchQuery("SELECT {pk} FROM {StockLevel} WHERE {productCode}=?c")
  sq.addQueryParameter('c', sku)
  sq.resultClassList = [PK.class]
  sq.count = 5
  def levels = flexibleSearchService.search(sq).result
  if (!levels) {
    // create minimal stock if possible skip
    out.stocked << [sku:sku, noStockLevel:true]
    return
  }
  levels.each { spk ->
    def sl = modelService.get(spk)
    sl.inStockStatus = force
    sl.available = Math.max(sl.available ?: 0, 10)
    modelService.save(sl)
  }
  out.stocked << [sku:sku, levels: levels.size()]
}

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error('HAC ERR', data.stacktraceText.split('\n').slice(0, 40).join('\n'));
  } else {
    console.log('HAC', data.executionResult);
  }

  // OCC recheck IM SKUs
  const skus = [
    'SM-S936BZKAATS',
    'SM-S938BZKAATS',
    'SM-A576BZVOATS',
    'SM-A276BZKDATS',
    'SM-F956BZKAATS',
    'SM-X910NZAAXSA',
    'SM-L705FZB1XSA',
    'SM-R420NZKAASA',
  ];
  console.log('\n=== OCC deliverymodes ===');
  for (const sku of skus) {
    const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
    const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
      headers: { 'Content-Type': 'application/json' },
      data: { product: { code: sku }, quantity: 1 },
    });
    if (add.status() >= 400) {
      console.log(sku, 'add fail', add.status(), (await add.text()).slice(0, 120));
      continue;
    }
    for (const postCode of ['2000', '3000']) {
      const r = await ctx.get(
        `${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=${postCode}`
      );
      if (r.status() !== 200) {
        console.log(sku, postCode, 'dm', r.status());
        continue;
      }
      const j = await r.json();
      const modes = [];
      for (const g of j.deliveryGroups || []) {
        for (const m of g.deliveryModes || []) {
          modes.push({
            code: m.code,
            name: m.name,
            linkText: m.linkText || null,
            services: (m.deliveryServices || []).map((s) => ({
              code: s.code,
              name: s.name || s.checkoutName,
              linkText: s.linkText || null,
            })),
          });
        }
      }
      const interesting = modes.filter(
        (m) => m.linkText || (m.services && m.services.length) || /mx|pos|install/i.test(m.code)
      );
      console.log(
        sku,
        postCode,
        'modes',
        modes.map((m) => m.code),
        interesting.length ? JSON.stringify(interesting) : ''
      );
    }
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

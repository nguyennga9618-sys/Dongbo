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

def out = [:]

try {
  def dq = new FlexibleSearchQuery("""
SELECT {d.code},{d.name[en]},{d.linkText}
FROM {ZoneDeliveryMode AS d}
WHERE {d.linkText} IS NOT NULL AND {d.linkText} <> ''
""")
  dq.resultClassList = [String.class, String.class, String.class]
  dq.count = 80
  out.modesWithLinkText = flexibleSearchService.search(dq).result.collect {
    [code: it[0], name: it[1]?.toString()?.take(80), linkText: it[2]?.toString()?.take(120)]
  }
} catch (Exception e) { out.modesWithLinkTextErr = e.message?.take(250) }

try {
  def sq = new FlexibleSearchQuery("""
SELECT {s.code},{s.name[en]},{s.linkText}
FROM {DeliveryService AS s}
WHERE {s.linkText} IS NOT NULL AND {s.linkText} <> ''
""")
  sq.resultClassList = [String.class, String.class, String.class]
  sq.count = 80
  out.servicesWithLinkText = flexibleSearchService.search(sq).result.collect {
    [code: it[0], name: it[1]?.toString()?.take(80), linkText: it[2]?.toString()?.take(120)]
  }
} catch (Exception e) { out.servicesWithLinkTextErr = e.message?.take(250) }

try {
  def sq2 = new FlexibleSearchQuery("SELECT {s.code},{s.name[en]} FROM {DeliveryService AS s}")
  sq2.resultClassList = [String.class, String.class]
  sq2.count = 80
  out.allServices = flexibleSearchService.search(sq2).result.collect {
    [code: it[0], name: it[1]?.toString()?.take(60)]
  }
} catch (Exception e) { out.allServicesErr = e.message?.take(250) }

// IM products that share warehouse/zone with a mode that has linkText
try {
  def mq2 = new FlexibleSearchQuery("""
SELECT DISTINCT {dm.code}, {p.code}
FROM {ZoneDeliveryModeValue AS zdm
  JOIN ZoneDeliveryMode AS dm ON {zdm.deliveryMode}={dm.pk}
  JOIN Zone AS z ON {zdm.zone}={z.pk}
  JOIN Zone2WarehouseRelation AS zw ON {zw.source}={z.pk}
  JOIN Warehouse AS w ON {zw.target}={w.pk}
  JOIN StockLevel AS sl ON {sl.warehouse}={w.pk}
  JOIN Product AS p ON {sl.productCode}={p.code}
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auProductCatalog' AND {cv.version}='Online'
  AND {dm.linkText} IS NOT NULL AND {dm.linkText} <> ''
  AND (
    {p.code} LIKE 'SM-S%' OR {p.code} LIKE 'SM-A%' OR {p.code} LIKE 'SM-F%'
    OR {p.code} LIKE 'SM-X%' OR {p.code} LIKE 'SM-R%' OR {p.code} LIKE 'SM-L%'
  )
""")
  mq2.resultClassList = [String.class, String.class]
  mq2.count = 50
  out.imOnLinkedModes = flexibleSearchService.search(mq2).result.collect {
    [mode: it[0], sku: it[1]]
  }
} catch (Exception e) { out.imOnLinkedModesErr = e.message?.take(300) }

// Mode -> DeliveryService relation type probe + dump
['DeliveryMode2DeliveryServiceRelation','TokoDeliveryMode2DeliveryService','DeliveryModeDeliveryService'].each { t ->
  try { typeService.getComposedTypeForCode(t); out['type_'+t]=true } catch (Exception e) { out['type_'+t]=false }
}
try {
  def relQ = new FlexibleSearchQuery("""
SELECT {dm.code}, {ds.code}
FROM {DeliveryMode2DeliveryServiceRelation AS r
  JOIN ZoneDeliveryMode AS dm ON {r.source}={dm.pk}
  JOIN DeliveryService AS ds ON {r.target}={ds.pk}}
""")
  relQ.resultClassList = [String.class, String.class]
  relQ.count = 100
  out.modeServiceRel = flexibleSearchService.search(relQ).result.collect { [mode: it[0], service: it[1]] }
} catch (Exception e) { out.modeServiceRelErr = e.message?.take(250) }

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

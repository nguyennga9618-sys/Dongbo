const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const ORDER = process.argv[2] || 'AU261216-23647813';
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
import de.hybris.platform.core.PK

def st = flexibleSearchService.search("""
SELECT {s.code} FROM {Order AS o JOIN OrderStatus AS s ON {o.status}={s.pk}}
WHERE {o.code}='${ORDER}' AND {o.versionID} IS NULL""").result[0]?.toString()

def cq = """
SELECT {c.pk},{c.code},{cs.code},{c.gerpSalesOrderNr},{w.code},{dm.code},{p.code},{p.name}
FROM {Consignment AS c
  JOIN Order AS o ON {c.order}={o.pk}
  JOIN ConsignmentStatus AS cs ON {c.status}={cs.pk}
  LEFT JOIN Warehouse AS w ON {c.warehouse}={w.pk}
  LEFT JOIN DeliveryMode AS dm ON {c.deliveryMode}={dm.pk}
  JOIN ConsignmentEntry AS ce ON {ce.consignment}={c.pk}
  JOIN OrderEntry AS oe ON {ce.orderEntry}={oe.pk}
  JOIN Product AS p ON {oe.product}={p.pk}}
WHERE {o.code}='${ORDER}' AND {o.versionID} IS NULL
"""
def consRows = []
try {
  consRows = flexibleSearchService.search(cq).result.collect {
    [cpk: it[0]?.toString(), code: it[1]?.toString(), status: it[2]?.toString(), so: it[3]?.toString(),
     wh: it[4]?.toString(), dm: it[5]?.toString(), sku: it[6]?.toString(), name: it[7]?.toString()?.take(80)]
  }
} catch (Exception e) {
  consRows = [[error: e.message]]
}

def eq = """
SELECT {oe.entryNumber},{p.code},{p.name},{oe.quantity}
FROM {Order AS o JOIN OrderEntry AS oe ON {oe.order}={o.pk} JOIN Product AS p ON {oe.product}={p.pk}}
WHERE {o.code}='${ORDER}' AND {o.versionID} IS NULL
"""
def entries = flexibleSearchService.search(eq).result.collect {
  [n: it[0]?.toString(), sku: it[1]?.toString(), name: it[2]?.toString()?.take(80), qty: it[3]?.toString()]
}

// also try modelService via PK string from FS
def opk = flexibleSearchService.search("SELECT {o.pk} FROM {Order AS o} WHERE {o.code}='${ORDER}' AND {o.versionID} IS NULL").result[0]
def viaModel = null
try {
  def order = modelService.get(PK.parse(opk.toString()))
  viaModel = order.consignments.collect { c ->
    [
      code: c.code,
      status: c.status?.code,
      so: c.gerpSalesOrderNr,
      wh: c.warehouse?.code,
      entries: c.consignmentEntries.collect { ce ->
        [sku: ce.orderEntry?.product?.code, name: ce.orderEntry?.product?.name?.toString()?.take(60), qty: ce.quantity]
      }
    ]
  }
} catch (Exception e) {
  viaModel = e.message
}

println JsonOutput.toJson([orderStatus: st, consRows: consRows, orderEntries: entries, viaModel: viaModel])
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 50).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

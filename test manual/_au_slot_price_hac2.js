const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m =
    html.match(/name="_csrf"\s+content="([^"]+)"/) ||
    html.match(/name="_csrf"\s+value="([^"]+)"/);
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
import de.hybris.platform.core.PK

def out = [:]

// DeliveryTimeSlot with deliveryCost > 0
def sq = new FlexibleSearchQuery("""
SELECT {ts.pk},{ts.slotCode},{ts.timeSlotCode},{ts.startTime},{ts.endTime},{ts.deliveryCost},{ts.productCode},{ts.serviceCode},{ts.description}
FROM {DeliveryTimeSlot AS ts}
WHERE {ts.deliveryCost} IS NOT NULL AND {ts.deliveryCost} > 0
ORDER BY {ts.deliveryCost} DESC
""")
sq.resultClassList = [PK.class, String.class, String.class, String.class, String.class, Double.class, String.class, String.class, String.class]
sq.count = 50
try {
  out.paidSlots = flexibleSearchService.search(sq).result.collect {
    [pk: it[0]?.toString(), slotCode: it[1], timeSlotCode: it[2], start: it[3]?.toString()?.take(30), end: it[4]?.toString()?.take(30),
     cost: it[5], productCode: it[6], serviceCode: it[7], desc: it[8]?.toString()?.take(60)]
  }
} catch (Exception e) { out.paidSlotsErr = e.message?.take(200) }

// Any slots (incl 0) sample
def sq0 = new FlexibleSearchQuery("""
SELECT {ts.slotCode},{ts.timeSlotCode},{ts.deliveryCost},{ts.productCode},{ts.serviceCode},{ts.startTime},{ts.endTime}
FROM {DeliveryTimeSlot AS ts}
ORDER BY {ts.deliveryCost} DESC
""")
sq0.resultClassList = [String.class, String.class, Double.class, String.class, String.class, String.class, String.class]
sq0.count = 30
try {
  out.anySlots = flexibleSearchService.search(sq0).result.collect {
    [slotCode: it[0], timeSlotCode: it[1], cost: it[2], productCode: it[3], serviceCode: it[4], start: it[5]?.toString()?.take(25), end: it[6]?.toString()?.take(25)]
  }
} catch (Exception e) { out.anySlotsErr = e.message?.take(200) }

// Count by cost
def cq = new FlexibleSearchQuery("""
SELECT COUNT({pk}), {deliveryCost} FROM {DeliveryTimeSlot} GROUP BY {deliveryCost}
""")
cq.resultClassList = [Long.class, Double.class]
cq.count = 40
try {
  out.costBuckets = flexibleSearchService.search(cq).result.collect { [count: it[0], cost: it[1]] }
} catch (Exception e) { out.costBucketsErr = e.message?.take(150) }

// ZoneDeliveryModeValue where timeSlotDeliveryMode true and value > 0
def zq = new FlexibleSearchQuery("""
SELECT {dm.code},{dm.name[en]},{v.value},{v.timeSlotDeliveryMode},{v.fromTime},{v.toTime}
FROM {ZoneDeliveryModeValue AS v JOIN ZoneDeliveryMode AS dm ON {v.deliveryMode}={dm.pk} JOIN Currency AS c ON {v.currency}={c.pk}}
WHERE {c.isocode}='AUD' AND {v.timeSlotDeliveryMode}=1
""")
zq.resultClassList = [String.class, String.class, Double.class, Boolean.class, String.class, String.class]
zq.count = 40
try {
  out.timeSlotModeValues = flexibleSearchService.search(zq).result.collect {
    [dm: it[0], name: it[1]?.toString()?.take(50), value: it[2], tsFlag: it[3], from: it[4]?.toString()?.take(20), to: it[5]?.toString()?.take(20)]
  }
} catch (Exception e) { out.timeSlotModeValuesErr = e.message?.take(200) }

// TokoDeliveryTimeSlot sample
try {
  def tq = new FlexibleSearchQuery("""
SELECT {pk},{capacity} FROM {TokoDeliveryTimeSlot}
""")
  tq.resultClassList = [PK.class, Integer.class]
  tq.count = 5
  out.tokoSlots = flexibleSearchService.search(tq).result.collect { [pk: it[0]?.toString(), capacity: it[1]] }
  // dump one
  if (out.tokoSlots) {
    def p = modelService.get(de.hybris.platform.core.PK.parse(out.tokoSlots[0].pk))
    out.tokoSlotSample = [
      attrs: p.metaClass.methods.findAll{it.name.startsWith('get') && it.parameterTypes.length==0}.collect{it.name}.findAll{it.toLowerCase().contains('cost') || it.toLowerCase().contains('slot') || it.toLowerCase().contains('price') || it.toLowerCase().contains('code') || it.toLowerCase().contains('time')}.take(30)
    ]
    try { out.tokoSlotSample.deliveryCost = p.deliveryCost } catch (Exception ignore) {}
    try { out.tokoSlotSample.deliverySlotParameters = p.deliverySlotParameters?.toString()?.take(200) } catch (Exception ignore) {}
  }
} catch (Exception e) { out.tokoSlotsErr = e.message?.take(150) }

// TimeSlotConfig for AU store / modes
def tsc = new FlexibleSearchQuery("""
SELECT {c.code},{dm.code},{bs.uid}
FROM {TimeSlotConfig AS c
  LEFT JOIN ZoneDeliveryMode AS dm ON {c.deliveryMode}={dm.pk}
  LEFT JOIN BaseStore AS bs ON {c.baseStore}={bs.pk}}
WHERE {bs.uid}='au' OR {dm.code} LIKE 'au%'
""")
tsc.resultClassList = [String.class, String.class, String.class]
tsc.count = 40
try {
  out.timeSlotConfigs = flexibleSearchService.search(tsc).result.collect { [code: it[0], dm: it[1], store: it[2]] }
} catch (Exception e) { out.timeSlotConfigsErr = e.message?.take(200) }

// Delivery modes that are calendar / have deliverySlotServiceCode
def dmq = new FlexibleSearchQuery("""
SELECT {dm.code},{dm.name[en]},{dm.deliverySlotServiceCode}
FROM {ZoneDeliveryMode AS dm}
WHERE {dm.code} LIKE 'au%' AND {dm.deliverySlotServiceCode} IS NOT NULL
""")
dmq.resultClassList = [String.class, String.class, String.class]
dmq.count = 40
try {
  out.calendarDMs = flexibleSearchService.search(dmq).result.collect { [code: it[0], name: it[1]?.toString()?.take(60), serviceCode: it[2]?.toString()] }
} catch (Exception e) { out.calendarDMsErr = e.message?.take(200) }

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
  console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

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

// ZoneDeliveryModeValue attrs + all rows for wallmount / fixed-date / calendar-ish
def codes = [
  'au-wallmount-small-tv-nsw','au-CE-fixed-date-delivery','standard-au-road-CE',
  'au-ce-saturday-delivery','au-home-appliance-installation'
]
def q = new FlexibleSearchQuery("""
SELECT {v.pk}
FROM {ZoneDeliveryModeValue AS v JOIN ZoneDeliveryMode AS dm ON {v.deliveryMode}={dm.pk}
  JOIN Currency AS c ON {v.currency}={c.pk}}
WHERE {c.isocode}='AUD' AND {dm.code} IN (?codes)
""")
q.addQueryParameter('codes', codes)
q.resultClassList = [PK.class]
q.count = 50
out.modeValues = []
flexibleSearchService.search(q).result.each { pk ->
  def v = modelService.get(pk)
  out.modeValues << [
    pk: pk.toString(),
    dm: v.deliveryMode?.code,
    value: v.value,
    min: v.minimum,
    zone: v.zone?.code,
    tsFlag: v.timeSlotDeliveryMode,
    fromTime: v.fromTime?.toString(),
    toTime: v.toTime?.toString(),
    daysOfWeek: v.daysOfWeek?.collect{it.toString()},
    postCodeRangeList: v.postCodeRangeList?.toString()?.take(80),
    code: v.code
  ]
}

// ModeTimeSlotValuesRelation
try {
  def rq = new FlexibleSearchQuery("SELECT {pk} FROM {ModeTimeSlotValuesRelation}")
  rq.resultClassList = [PK.class]
  rq.count = 20
  out.modeTsRel = []
  flexibleSearchService.search(rq).result.each { pk ->
    def r = modelService.get(pk)
    def getters = r.metaClass.methods.findAll{it.name.startsWith('get') && it.parameterTypes.length==0}.collect{it.name}
    def row = [pk: pk.toString(), getters: getters.findAll{it.toLowerCase().contains('mode')||it.toLowerCase().contains('slot')||it.toLowerCase().contains('value')||it.toLowerCase().contains('source')||it.toLowerCase().contains('target')}]
    try { row.source = r.source?.code ?: r.source?.pk?.toString() } catch (Exception ignore) {}
    try { row.target = r.target?.pk?.toString() } catch (Exception ignore) {}
    try { row.deliveryMode = r.deliveryMode?.code } catch (Exception ignore) {}
    try { row.timeSlot = r.timeSlot?.toString()?.take(80) } catch (Exception ignore) {}
    try { row.value = r.value } catch (Exception ignore) {}
    out.modeTsRel << row
  }
} catch (Exception e) { out.modeTsRelErr = e.message?.take(150) }

// TimeSlotConfig for wallmount / au modes
try {
  def tq = new FlexibleSearchQuery("""
SELECT {c.pk},{c.code}
FROM {TimeSlotConfig AS c}
""")
  tq.resultClassList = [PK.class, String.class]
  tq.count = 40
  out.tsc = []
  flexibleSearchService.search(tq).result.each { row ->
    def c = modelService.get(row[0])
    def item = [pk: row[0].toString(), code: c.code]
    try { item.dm = c.deliveryMode?.code } catch (Exception ignore) {}
    try { item.store = c.baseStore?.uid } catch (Exception ignore) {}
    try {
      def dates = c.deliveryDateSlot
      item.dateSlotType = dates?.getClass()?.name
      item.dateSlotSize = dates instanceof Collection ? dates.size() : (dates != null ? 1 : 0)
    } catch (Exception e) { item.dateSlotErr = e.message?.take(60) }
    out.tsc << item
  }
} catch (Exception e) { out.tscErr = e.message?.take(150) }

// DeliveryTimeSlot for au product/service codes with cost settable
def sq = new FlexibleSearchQuery("""
SELECT {ts.pk},{ts.slotCode},{ts.productCode},{ts.serviceCode},{ts.deliveryCost},{ts.startTime},{ts.endTime}
FROM {DeliveryTimeSlot AS ts}
WHERE LOWER({ts.productCode}) LIKE '%au%' OR LOWER({ts.serviceCode}) LIKE '%au%' OR LOWER({ts.slotCode}) LIKE '%au%' OR LOWER({ts.slotCode}) LIKE '%saturday%'
""")
sq.resultClassList = [PK.class, String.class, String.class, String.class, Double.class, String.class, String.class]
sq.count = 40
out.auSlots = flexibleSearchService.search(sq).result.collect {
  [pk: it[0]?.toString(), slotCode: it[1], productCode: it[2], serviceCode: it[3], cost: it[4], start: it[5]?.toString()?.take(25), end: it[6]?.toString()?.take(25)]
}

// TokoConfig about slot price / cheapest / earliest
def cq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%timeslot%price%'
   OR LOWER({key}) LIKE '%slot%price%'
   OR LOWER({key}) LIKE '%cheapest%'
   OR LOWER({key}) LIKE '%earliest%'
   OR LOWER({key}) LIKE '%delivery%slot%cost%'
   OR LOWER({key}) LIKE '%default%timeslot%'
   OR LOWER({key}) LIKE '%au%timeslot%'
""")
cq.resultClassList = [String.class, String.class]
cq.count = 60
out.cfg = flexibleSearchService.search(cq).result.collect { [key: it[0], value: it[1]?.toString()?.take(180)] }

// ZoneDeliveryModeValue type attrs
try {
  def t = typeService.getComposedTypeForCode('ZoneDeliveryModeValue')
  out.zdmvAttrs = t.declaredattributedescriptors.collect{it.qualifier}.sort()
} catch (Exception e) { out.zdmvAttrsErr = e.message?.take(80) }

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

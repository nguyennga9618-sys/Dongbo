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

def out = [:]

// Types related to time slot
out.types = []
['TimeSlot','DeliveryTimeSlot','NamedDeliveryDate','ZoneDeliveryModeValue','TokoTimeSlot','DeliverySlot','TimeSlotValue'].each { tc ->
  try {
    def t = typeService.getComposedTypeForCode(tc)
    out.types << [code: tc, exists: true, attrs: t.declaredattributedescriptors.collect{it.qualifier}.sort().take(40)]
  } catch (Exception e) {
    out.types << [code: tc, exists: false]
  }
}

// Delivery modes AU with value > 0
def dq = new FlexibleSearchQuery("""
SELECT {dm.code},{dm.name[en]},{v.value},{c.isocode},{z.code}
FROM {ZoneDeliveryModeValue AS v
  JOIN ZoneDeliveryMode AS dm ON {v.deliveryMode}={dm.pk}
  JOIN Currency AS c ON {v.currency}={c.pk}
  JOIN Zone AS z ON {v.zone}={z.pk}}
WHERE {c.isocode}='AUD' AND {v.value} > 0
ORDER BY {v.value} DESC
""")
dq.resultClassList = [String.class, String.class, Double.class, String.class, String.class]
dq.count = 40
try {
  out.paidModes = flexibleSearchService.search(dq).result.collect {
    [dm: it[0], name: it[1]?.toString()?.take(60), value: it[2], curr: it[3], zone: it[4]]
  }
} catch (Exception e) { out.paidModesErr = e.message?.take(150) }

// Search attrs containing timeslot / slot price
def aq = new FlexibleSearchQuery("""
SELECT {a.qualifier},{t.code}
FROM {AttributeDescriptor AS a JOIN ComposedType AS t ON {a.enclosingType}={t.pk}}
WHERE LOWER({a.qualifier}) LIKE '%timeslot%' OR LOWER({a.qualifier}) LIKE '%time_slot%'
   OR LOWER({a.qualifier}) LIKE '%slotprice%' OR LOWER({a.qualifier}) LIKE '%delivery%slot%'
   OR LOWER({t.code}) LIKE '%timeslot%' OR LOWER({t.code}) LIKE '%deliveryslot%'
""")
aq.resultClassList = [String.class, String.class]
aq.count = 80
out.attrs = flexibleSearchService.search(aq).result.collect { [q: it[0], type: it[1]] }

// Sample TimeSlot rows if type exists
try {
  def tq = new FlexibleSearchQuery("SELECT {pk} FROM {TimeSlot}")
  tq.count = 1
  def has = flexibleSearchService.search(tq).result
  out.timeSlotCountProbe = has?.size()
} catch (Exception e) { out.timeSlotProbe = e.message?.take(80) }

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

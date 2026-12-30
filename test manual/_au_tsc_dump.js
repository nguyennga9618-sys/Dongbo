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
def q = new FlexibleSearchQuery("SELECT {pk} FROM {TimeSlotConfig}")
q.resultClassList = [PK.class]
q.count = 10
out.configs = []
flexibleSearchService.search(q).result.each { pk ->
  def c = modelService.get(pk)
  def cfg = [pk: pk.toString()]
  try { cfg.store = c.baseStore?.uid } catch (Exception ignore) {}
  try { cfg.dm = c.deliveryMode?.code } catch (Exception ignore) {}
  try { cfg.code = c.code } catch (Exception ignore) {}
  cfg.slots = []
  try {
    (c.deliveryDateSlot ?: []).each { ds ->
      def row = [type: ds.itemtype ?: ds.getClass().simpleName, pk: ds.pk?.toString()]
      // dump interesting getters
      def names = ds.metaClass.methods.findAll{it.name.startsWith('get') && it.parameterTypes.length==0}.collect{it.name}
      ['Code','Name','DeliveryCost','Cost','Price','StartTime','EndTime','TimeSlotCode','SlotCode','Capacity','DeliverySlotParameters','Value'].each { suf ->
        def g = 'get' + suf
        if (names.contains(g)) {
          try {
            def v = ds."\$g"()
            if (v instanceof Map) row[suf] = v.collectEntries{k,x->[(k.toString()):x?.toString()]}
            else row[suf] = v?.toString()?.take(120)
          } catch (Exception ignore) {}
        }
      }
      // nested time slots
      try {
        def nested = ds.deliveryTimeSlots ?: ds.timeSlots ?: ds.slots
        if (nested) {
          row.nested = []
          nested.each { ts ->
            def n = [pk: ts.pk?.toString()]
            try { n.cost = ts.deliveryCost } catch (Exception ignore) {}
            try { n.start = ts.startTime?.toString() } catch (Exception ignore) {}
            try { n.end = ts.endTime?.toString() } catch (Exception ignore) {}
            try { n.code = ts.timeSlotCode ?: ts.slotCode } catch (Exception ignore) {}
            row.nested << n
          }
        }
      } catch (Exception e) { row.nestedErr = e.message?.take(60) }
      cfg.slots << row
    }
  } catch (Exception e) { cfg.slotsErr = e.message?.take(150) }
  out.configs << cfg
}

// Can we create multiple ZoneDeliveryModeValue for same mode with different daysOfWeek / from-to?
out.zdmvCanMulti = true
JsonOutput.toJson(out)
`;

  // fix groovy string - the \$g was wrong in template. rewrite simpler
  const script2 = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def out = [:]
def q = new FlexibleSearchQuery("SELECT {pk} FROM {TimeSlotConfig}")
q.resultClassList = [PK.class]
q.count = 10
out.configs = []
flexibleSearchService.search(q).result.each { pk ->
  def c = modelService.get(pk)
  def cfg = [pk: pk.toString()]
  try { cfg.store = c.baseStore?.uid } catch (Exception ignore) {}
  try { cfg.dm = c.deliveryMode?.code } catch (Exception ignore) {}
  cfg.slots = []
  try {
    (c.deliveryDateSlot ?: []).each { ds ->
      def row = [type: ds.itemtype, pk: ds.pk?.toString()]
      try { row.code = ds.code } catch (Exception ignore) {}
      try { row.timeSlotCode = ds.timeSlotCode } catch (Exception ignore) {}
      try { row.slotCode = ds.slotCode } catch (Exception ignore) {}
      try { row.deliveryCost = ds.deliveryCost } catch (Exception ignore) {}
      try { row.startTime = ds.startTime?.toString() } catch (Exception ignore) {}
      try { row.endTime = ds.endTime?.toString() } catch (Exception ignore) {}
      try { row.capacity = ds.capacity } catch (Exception ignore) {}
      try { row.params = ds.deliverySlotParameters?.toString()?.take(200) } catch (Exception ignore) {}
      try {
        def nested = null
        try { nested = ds.deliveryTimeSlots } catch (Exception ignore) {}
        if (nested == null) try { nested = ds.timeSlots } catch (Exception ignore) {}
        if (nested) {
          row.nested = nested.collect { ts ->
            def n = [pk: ts.pk?.toString()]
            try { n.cost = ts.deliveryCost } catch (Exception ignore) {}
            try { n.start = ts.startTime?.toString()?.take(30) } catch (Exception ignore) {}
            try { n.end = ts.endTime?.toString()?.take(30) } catch (Exception ignore) {}
            try { n.code = ts.timeSlotCode ?: ts.slotCode } catch (Exception ignore) {}
            n
          }
        }
      } catch (Exception e) { row.nestedErr = e.message?.take(80) }
      cfg.slots << row
    }
  } catch (Exception e) { cfg.slotsErr = e.message?.take(150) }
  out.configs << cfg
}
JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script: script2, scriptType: 'groovy', commit: 'false' },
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

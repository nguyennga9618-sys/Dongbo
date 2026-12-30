const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
// Target: change $199 wallmount / related slot-facing costs so dates show different prices
const NEW_PRICE = Number(process.env.SLOT_PRICE || '49');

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
  const login = await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  if (login.status() !== 302 || (login.headers().location || '').includes('login_error')) {
    throw new Error('login fail');
  }
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  async function run(script, commit) {
    const res = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: String(!!commit) },
      timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      console.error(data.stacktraceText.split('\n').slice(0, 60).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  // 1) Probe values for wallmount $199 and modes that show on date list
  const probe = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]
def codes = [
  'au-wallmount-small-tv-nsw','au-wallmount-medium-tv-nsw',
  'au-ce-saturday-delivery','au-CE-fixed-date-delivery','standard-au-road-CE',
  'au-home-appliance-installation','au-installation-premium-wall-mount-medium-tv'
]
def q = new FlexibleSearchQuery("""
SELECT {dm.code},{v.pk},{v.value},{c.isocode},{z.code},{v.timeSlotDeliveryMode},{v.fromTime},{v.toTime},{v.minimum}
FROM {ZoneDeliveryModeValue AS v
  JOIN ZoneDeliveryMode AS dm ON {v.deliveryMode}={dm.pk}
  JOIN Currency AS c ON {v.currency}={c.pk}
  JOIN Zone AS z ON {v.zone}={z.pk}}
WHERE {c.isocode}='AUD' AND {dm.code} IN (?codes)
ORDER BY {dm.code},{v.value}
""")
q.addQueryParameter('codes', codes)
q.resultClassList = [String.class, String.class, Double.class, String.class, String.class, Boolean.class, String.class, String.class, Double.class]
q.count = 80
out.values = flexibleSearchService.search(q).result.collect {
  [dm: it[0], pk: it[1]?.toString(), value: it[2], curr: it[3], zone: it[4], tsFlag: it[5], from: it[6]?.toString()?.take(20), to: it[7]?.toString()?.take(20), min: it[8]]
}

// any value exactly 199
def q199 = new FlexibleSearchQuery("""
SELECT {dm.code},{v.pk},{v.value},{z.code}
FROM {ZoneDeliveryModeValue AS v
  JOIN ZoneDeliveryMode AS dm ON {v.deliveryMode}={dm.pk}
  JOIN Currency AS c ON {v.currency}={c.pk}
  JOIN Zone AS z ON {v.zone}={z.pk}}
WHERE {c.isocode}='AUD' AND {v.value}=199
""")
q199.resultClassList = [String.class, String.class, Double.class, String.class]
q199.count = 40
out.exact199 = flexibleSearchService.search(q199).result.collect {
  [dm: it[0], pk: it[1]?.toString(), value: it[2], zone: it[3]]
}

JsonOutput.toJson(out)
  `, false);
  console.log('PROBE', probe);

  // 2) Update all AUD ZoneDeliveryModeValue with value=199 for wallmount-related (and exact 199) to NEW_PRICE
  // Also set a second cheaper value path if multiple rows — vary by dm for earliest/cheapest testing
  const result = await run(`
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def newPrice = ${NEW_PRICE}d
def out = [updated: [], skipped: []]

def q = new FlexibleSearchQuery("""
SELECT {v.pk}
FROM {ZoneDeliveryModeValue AS v
  JOIN ZoneDeliveryMode AS dm ON {v.deliveryMode}={dm.pk}
  JOIN Currency AS c ON {v.currency}={c.pk}}
WHERE {c.isocode}='AUD' AND (
  {v.value}=199 OR {dm.code} LIKE '%wallmount%nsw%' OR {dm.code} LIKE '%wall-mount%'
)
""")
q.resultClassList = [PK.class]
q.count = 100

flexibleSearchService.search(q).result.each { pk ->
  def v = modelService.get(pk)
  def dm = v.deliveryMode?.code?.toString()
  def before = v.value
  // Keep wallmount at newPrice; if multiple rows for same mode keep same
  v.value = newPrice
  modelService.save(v)
  out.updated << [pk: pk.toString(), dm: dm, before: before, after: v.value, zone: v.zone?.code]
}

JsonOutput.toJson(out)
  `, true);

  console.log('RESULT', result);

  // 3) OCC verify
  const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: 'QA75QN90DAWXXY' }, quantity: 1 },
  });
  const dm = await ctx.get(
    `${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=2000`
  );
  const j = await dm.json();
  const modes = (j.deliveryGroups || []).flatMap((g) => g.deliveryModes || []);
  const interesting = modes
    .filter((m) => /wallmount|saturday|fixed-date|road-CE/i.test(m.code || ''))
    .map((m) => ({ code: m.code, name: m.name, cost: m.deliveryCost?.formattedValue || m.deliveryCost?.value }));
  console.log('OCC modes', JSON.stringify(interesting, null, 2));

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

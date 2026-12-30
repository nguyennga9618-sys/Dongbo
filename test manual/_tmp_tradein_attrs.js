const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: {
      commit: 'false',
      scriptType: 'groovy',
      script: `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

// Probe TradeInRestrictionComuna attributes
def q1 = new FlexibleSearchQuery("""
  SELECT {at.qualifier}, {at.itemtype}
  FROM {AttributeDescriptor AS at JOIN ItemType AS it ON {at.itemtype}={it.pk}}
  WHERE {it.code} IN ('TradeInRestrictionComuna','TradeinDevice','TradeInInfo','AddedServiceConfig','TokoTradeInComponent','TokoTradeInOfferComponent','TokoTradeInIMEIComponent','TokoTradeInValidation')
""")
q1.setResultClassList([String.class, String.class])
def attrs1 = flexibleSearchService.search(q1).result.collect { [attr: it[0]?.toString(), type: it[1]?.toString()] }.sort { a,b -> (a.type+'/'+a.attr).compareTo(b.type+'/'+b.attr) }
JsonOutput.toJson(attrs1)
`,
    },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) console.error(data.stacktraceText.split('\n').slice(0, 20).join('\n'));
  console.log('ATTRS:', data.executionResult);
})().catch((e) => { console.error(e); process.exit(1); });

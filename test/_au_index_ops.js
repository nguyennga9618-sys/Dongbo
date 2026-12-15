const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
function csrf(html) {
    const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/);
    if (!m) throw new Error('CSRF not found');
    return m[1];
}
(async () => {
    const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 180000 });
    let token = csrf(await (await ctx.get(HAC + '/login')).text());
    await ctx.post(HAC + '/j_spring_security_check', {
        form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
        maxRedirects: 0, failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
def ix = modelService.get(PK.parse('8796781185201'))
def q = new FlexibleSearchQuery("SELECT {pk} FROM {SolrIndexOperation} WHERE {index}=?ix ORDER BY {startTime} DESC")
q.addQueryParameter('ix', ix)
q.setCount(15)
q.setResultClassList([PK.class])
def ops = flexibleSearchService.search(q).result.collect { pk ->
  def itm = modelService.get(pk)
  def m = [pk: pk.toString()]
  itm.class.methods.findAll { it.name.startsWith('get') && it.parameterCount==0 }.take(80).each { meth ->
    // skip
  }
  ['id','operation','status','startTime','endTime','failedItems','itemsProcessed','error'].each { n ->
    try { def v = itm.getProperty(n); if (v!=null) m[n]=v.toString().take(300) } catch (Exception ignore) {}
  }
  try { m.statusCode = itm.status?.code } catch (Exception ignore) {}
  try { m.opCode = itm.operation?.code } catch (Exception ignore) {}
  m
}
JsonOutput.toJson(ops)
`;
    const res = await ctx.post(HAC + '/console/scripting/execute', {
        headers: { 'X-CSRF-TOKEN': token },
        form: { script, scriptType: 'groovy', commit: 'false' }, timeout: 180000,
    });
    const data = await res.json();
    if (data.stacktraceText) { console.error(data.stacktraceText.split('\\n').slice(0, 40).join('\\n')); process.exit(1); }
    console.log(data.executionResult);
    await ctx.dispose();
})();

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
    const ctx = await request.newContext({
        ignoreHTTPSErrors: true,
        timeout: 180000,
        extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36' },
    });
    let token = csrf(await (await ctx.get(HAC + '/login')).text());
    await ctx.post(HAC + '/j_spring_security_check', {
        form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
        maxRedirects: 0, failOnStatusCode: false,
    });
    token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());
    const script = `
import groovy.json.JsonOutput
import de.hybris.platform.core.PK
def cfg = facetSearchConfigService.getConfiguration('auIndex')
def out = [:]
try { out.cfgListeners = cfg.listeners?.collect { it.toString() } } catch (Exception e) { out.cfgL = e.message }
try { out.icListeners = cfg.indexConfig?.listeners?.collect { it.toString() } } catch (Exception e) { out.icL = e.message }
def itype = cfg.indexConfig.indexedTypes.values().iterator().next()
try { out.typeId = itype.uniqueIndexedTypeCode ?: itype.identifier ?: itype.toString().take(200) } catch (Exception ignore) {}
try { out.typeListeners = itype.listeners?.collect { it.toString() } } catch (Exception e) { out.tl = e.message }
try { out.typeCvs = itype.catalogs?.collect { it.toString() } } catch (Exception e) { out.tc = e.message }
def cfgM = modelService.get(PK.parse('8796093057176'))
try { out.modelListeners = cfgM.listeners?.collect { it.toString() } } catch (Exception e) { out.ml = e.message }
try {
  def t = cfgM.solrIndexedTypes.iterator().next()
  out.idxTypeListeners = t.listeners
  out.idxQueries = t.solrIndexerQueries?.collect { q ->
    def m = [pk: q.pk.toString()]
    try { m.type = q.type?.toString() } catch (Exception ignore) {}
    try { m.user = q.user?.uid } catch (Exception ignore) {}
    try { m.query = q.query?.take(400) } catch (Exception ignore) {}
    m
  }
} catch (Exception e) { out.tq = e.message }
try {
  def ic = cfgM.solrIndexConfig
  out.indexConfig = [pk: ic.pk.toString()]
  ['batchSize','numberOfThreads','indexMode','commitMode','ignoreError'].each { n ->
    try { out.indexConfig[n] = ic.getProperty(n)?.toString() } catch (Exception ignore) {}
  }
} catch (Exception e) { out.icfg = e.message }
JsonOutput.toJson(out)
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

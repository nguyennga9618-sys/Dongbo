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
import java.util.zip.ZipInputStream
import de.hybris.platform.core.Registry

def cj = cronJobService.getCronJob('full-auIndex-cronJob')
modelService.refresh(cj)
def out = [
  status: cj.status?.code,
  result: cj.result?.code,
  start: cj.startTime?.toString(),
  end: cj.endTime?.toString(),
  nodeGroup: cj.nodeGroup,
  nodeID: cj.nodeID,
  runningOn: (cj.runningOnClusterNode ?: '').toString()
]
try { out.clusterId = Registry.getClusterID() } catch (Exception e) { out.clusterId = e.message }
try {
  def nodes = []
  Registry.getClusterNodes().each { n ->
    try { nodes << n.toString() } catch (Exception ignore) { nodes << String.valueOf(n) }
  }
  out.nodes = nodes
} catch (Exception e) { out.nodesErr = e.message }

def lq = new FlexibleSearchQuery("SELECT {pk} FROM {LogFile} WHERE {owner}=?o ORDER BY {modifiedtime} DESC")
lq.addQueryParameter('o', cj)
lq.setCount(3)
lq.setResultClassList([PK.class])
out.logs = flexibleSearchService.search(lq).result.collect { pk ->
  def lf = modelService.get(pk)
  def entry = [pk: pk.toString(), code: lf.code, size: lf.size]
  try {
    def zis = new ZipInputStream(mediaService.getStreamFromMedia(lf))
    def texts = []
    def ze
    while ((ze = zis.nextEntry) != null) {
      def buf = new ByteArrayOutputStream()
      def b = new byte[2048]
      int n
      while ((n = zis.read(b)) > 0) buf.write(b, 0, n)
      texts << buf.toString('UTF-8').take(4000)
      zis.closeEntry()
    }
    zis.close()
    entry.text = texts
  } catch (Exception e) { entry.err = e.message }
  entry
}

def jobs = []
['full-auIndex-cronJob','update-auIndex-cronJob'].each { code ->
  def j = cronJobService.getCronJob(code)
  jobs << [code: code, status: j.status?.code, result: j.result?.code, start: j.startTime?.toString(), end: j.endTime?.toString(), nodeGroup: j.nodeGroup]
}
out.jobs = jobs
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

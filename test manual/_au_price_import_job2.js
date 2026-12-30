const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const CODE = 'toko-au-tokoPriceImportUpdateJob';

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
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.cronjob.enums.CronJobStatus
import de.hybris.platform.cronjob.enums.CronJobResult

def out = [:]
def cj = cronJobService.getCronJob('${CODE}')
modelService.refresh(cj)

def start = cj.startTime
out.snapshot = [
  status: String.valueOf(cj.status),
  result: String.valueOf(cj.result),
  start: start?.toInstant()?.toString(),
  runningMin: start ? Math.round((System.currentTimeMillis()-start.time)/60000d*10)/10d : null,
  nodeID: cj.nodeID,
  nodeGroup: String.valueOf(cj.nodeGroup),
  requestAbort: cj.requestAbort,
  singleExecutable: cj.singleExecutable,
  changeRecordingEnabled: cj.changeRecordingEnabled,
]

// Trigger details
def tq = new FlexibleSearchQuery('''
SELECT {t.pk},{t.active},{t.cronExpression},{t.activationTime},{t.relative},{t.hour},{t.minute},{t.second},{t.maxAcceptableDelay}
FROM {Trigger AS t} WHERE {t.cronJob}=?cj
''')
tq.addQueryParameter('cj', cj)
tq.resultClassList = [String.class, Boolean.class, String.class, Date.class, Boolean.class, Integer.class, Integer.class, Integer.class, Integer.class]
out.triggers = flexibleSearchService.search(tq).result.collect { row ->
  [
    pk: String.valueOf(row[0]),
    active: row[1],
    cronExpression: row[2],
    activationTime: row[3]?.toInstant()?.toString(),
    relative: row[4],
    hour: row[5],
    minute: row[6],
    second: row[7],
    maxAcceptableDelay: row[8],
  ]
}

// LogFile owners
try {
  def lq = new FlexibleSearchQuery('''
SELECT {lf.pk},{lf.creationtime},{lf.code},{lf.realFileName},{lf.location},{lf.size}
FROM {LogFile AS lf} WHERE {lf.owner}=?cj ORDER BY {lf.pk} DESC
''')
  lq.addQueryParameter('cj', cj)
  lq.count = 5
  lq.resultClassList = [String.class, Date.class, String.class, String.class, String.class, Long.class]
  out.logs = flexibleSearchService.search(lq).result.collect { row ->
    [
      pk: String.valueOf(row[0]),
      created: row[1]?.toInstant()?.toString(),
      code: row[2],
      realFileName: row[3],
      location: row[4]?.toString()?.take(200),
      size: row[5],
    ]
  }
} catch (Exception e) {
  out.logsErr = e.message?.take(250)
}

// Running cronjobs on backgroundProcessing (stuck suspects)
def rq = new FlexibleSearchQuery('''
SELECT {code},{startTime},{nodeID},{nodeGroup}
FROM {CronJob}
WHERE {status}=?st
ORDER BY {startTime} ASC
''')
rq.addQueryParameter('st', CronJobStatus.RUNNING)
rq.resultClassList = [String.class, Date.class, Integer.class, String.class]
rq.count = 50
out.runningJobs = flexibleSearchService.search(rq).result.collect { row ->
  def st = row[1]
  [
    code: row[0],
    start: st?.toInstant()?.toString(),
    runningMin: st ? Math.round((System.currentTimeMillis()-st.time)/60000d*10)/10d : null,
    nodeID: row[2],
    nodeGroup: row[3],
  ]
}

// Other AU price import siblings status decode
['toko-au-tokoPriceImportUpdateJob','au-asurion-product-price-imports','toko-au-tokoPriceImportJob','toko-au-priceImportJob'].each { c ->
  try {
    def j = cronJobService.getCronJob(c)
    modelService.refresh(j)
    if (!out.siblings) out.siblings = [:]
    out.siblings[c] = [
      status: String.valueOf(j.status),
      result: String.valueOf(j.result),
      active: j.active,
      start: j.startTime?.toInstant()?.toString(),
      end: j.endTime?.toInstant()?.toString(),
      runningMin: (j.startTime && String.valueOf(j.status).contains('RUNNING')) ? Math.round((System.currentTimeMillis()-j.startTime.time)/60000d*10)/10d : null,
      springId: j.job?.springId,
    ]
  } catch (Exception e) {
    if (!out.siblings) out.siblings = [:]
    out.siblings[c] = e.message?.take(120)
  }
}

// Try read last log text if media/stream available
try {
  if (out.logs && out.logs[0]) {
    def lf = modelService.get(de.hybris.platform.core.PK.parse(out.logs[0].pk))
    def data = null
    try { data = mediaService.getDataFromMedia(lf) } catch (Exception ignore) {}
    if (data != null) {
      def txt = new String(data, 'UTF-8')
      def lines = txt.readLines()
      out.logTail = lines.takeRight(40)
      out.logHead = lines.take(20)
      out.logLines = lines.size()
    }
  }
} catch (Exception e) {
  out.logReadErr = e.message?.take(250)
}

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 100).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

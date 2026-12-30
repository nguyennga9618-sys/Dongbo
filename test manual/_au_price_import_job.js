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

def out = [:]
def cj = cronJobService.getCronJob('${CODE}')
modelService.refresh(cj)

def start = cj.startTime
def status = String.valueOf(cj.status)
def runningMin = null
if (start != null && status.contains('RUNNING')) {
  runningMin = Math.round((System.currentTimeMillis() - start.time) / 60000d * 10) / 10d
}

out.job = [
  code: String.valueOf(cj.code),
  active: cj.active,
  status: status,
  result: String.valueOf(cj.result),
  startTime: start == null ? null : start.toInstant().toString(),
  endTime: cj.endTime == null ? null : cj.endTime.toInstant().toString(),
  runningMinutes: runningMin,
  nodeID: cj.nodeID,
  nodeGroup: String.valueOf(cj.nodeGroup),
  requestAbort: cj.requestAbort,
  springId: cj.job == null ? null : cj.job.springId,
]

out.attrs = [:]
['getImportFile','getHotFolder','getMedia','getProcessedFolder','getErrorFolder','getFiles','getFileNamePattern','getImpex','getSessionLanguage','getSessionCurrency','getLogToDatabase','getLogToFile','getSingleExecutable','getChangeRecordingEnabled'].each { mn ->
  try {
    if (cj.metaClass.respondsTo(cj, mn)) {
      def v = cj."$mn"()
      if (v != null) out.attrs[mn] = String.valueOf(v).take(300)
    }
  } catch (Exception e) {
    out.attrs[mn] = 'ERR:' + e.message.take(80)
  }
}

def tq = new FlexibleSearchQuery('SELECT {t.cronExpression},{t.active} FROM {Trigger AS t} WHERE {t.cronJob}=?cj')
tq.addQueryParameter('cj', cj)
tq.resultClassList = [String.class, Boolean.class]
out.triggers = flexibleSearchService.search(tq).result.collect { [cron: it[0], active: it[1]] }

out.history = []
try {
  def histories = (cj.histories ?: []).sort { a, b -> (b.startTime?.time ?: 0L) <=> (a.startTime?.time ?: 0L) }.take(10)
  histories.each { h ->
    def s = h.startTime
    def e = h.endTime
    def mins = null
    if (s != null && e != null) mins = Math.round((e.time - s.time) / 60000d * 10) / 10d
    else if (s != null && e == null) mins = Math.round((System.currentTimeMillis() - s.time) / 60000d * 10) / 10d
    out.history << [
      start: s == null ? null : s.toInstant().toString(),
      end: e == null ? null : e.toInstant().toString(),
      status: String.valueOf(h.status),
      result: String.valueOf(h.result),
      fail: h.failureMessage == null ? null : String.valueOf(h.failureMessage).take(400),
      minutes: mins
    ]
  }
} catch (Exception e) {
  out.historyErr = e.message?.take(300)
}

def rq = new FlexibleSearchQuery('''
SELECT {code},{active},{status},{result},{startTime},{endTime}
FROM {CronJob}
WHERE LOWER({code}) LIKE '%price%import%' AND LOWER({code}) LIKE '%au%'
ORDER BY {code}
''')
rq.resultClassList = [String.class, Boolean.class, String.class, String.class, Date.class, Date.class]
rq.count = 40
out.related = flexibleSearchService.search(rq).result.collect { row ->
  def st = row[4]
  def stStr = String.valueOf(row[2])
  def runMin = (st != null && stStr.contains('RUNNING')) ? Math.round((System.currentTimeMillis()-st.time)/60000d*10)/10d : null
  [
    code: row[0],
    active: row[1],
    status: stStr,
    result: String.valueOf(row[3]),
    start: st == null ? null : st.toInstant().toString(),
    end: row[5] == null ? null : row[5].toInstant().toString(),
    runningMin: runMin
  ]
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

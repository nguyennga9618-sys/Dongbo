const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const MEDIA = process.argv[2] || '0007ZYQR_auProductCatalog.xlsx';
const CODE = process.argv[3] || 'AU_161226_BENEFIT';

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
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def rel = { String q, int n=1 ->
  def rq = new FlexibleSearchQuery(q)
  rq.setResultClassList([String.class] * n)
  flexibleSearchService.search(rq).result
}

def benefit = rel("SELECT {code},{type} FROM {ProductBenefit} WHERE {code}='${CODE}'", 2)
def media = rel("SELECT {m.code},{m.realFileName},{m.mime},{m.location},{m.pk} FROM {Media AS m} WHERE {m.code}='${MEDIA}'", 5)

// latest bulk import cronjob logs mentioning the code
def logs = rel("""SELECT {cj.code},{h.startTime},{h.endTime},{h.result},{h.status}
FROM {CronJobHistory AS h JOIN CronJob AS cj ON {h.cronJob}={cj.pk}}
WHERE {cj.code} LIKE '%Bulk%' OR {cj.code} LIKE '%bulk%' OR {cj.code} LIKE '%ProductBenefit%'
ORDER BY {h.startTime} DESC""", 5)

JsonOutput.toJson([benefit: benefit, media: media, recentBulk: logs.take(8)])
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
    process.exit(1);
  }
  console.log('HAC', data.executionResult);

  // try download media via media servlet / BO if location available
  const parsed = JSON.parse(data.executionResult);
  const loc = parsed.media?.[0]?.[3];
  const pk = parsed.media?.[0]?.[4];
  console.log('media location', loc, 'pk', pk);

  if (pk) {
    // groovy: stream bytes to base64 tip of file / or write nothing — instead export first sheet headers via POI if available
    const readScript = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
import org.apache.poi.ss.usermodel.WorkbookFactory

def rq = new FlexibleSearchQuery("SELECT {pk} FROM {Media} WHERE {code}='${MEDIA}'")
rq.setResultClassList([PK.class])
def m = modelService.get(flexibleSearchService.search(rq).result[0])
def is = mediaService.getStreamFromMedia(m)
def wb = WorkbookFactory.create(is)
def sheet = wb.getSheetAt(0)
def header = []
def row0 = sheet.getRow(0)
for (int i=0; i < row0.getLastCellNum(); i++) {
  def cell = row0.getCell(i)
  header << (cell == null ? null : cell.toString())
}
def row1 = []
def r1 = sheet.getRow(1)
if (r1 != null) {
  for (int i=0; i < header.size(); i++) {
    def cell = r1.getCell(i)
    row1 << (cell == null ? null : cell.toString()?.take(200))
  }
}
wb.close()
def map = [:]
header.eachWithIndex { h, i -> map[h ?: ('COL'+i)] = row1[i] }
JsonOutput.toJson([sheet: sheet.getSheetName(), headers: header, row1: map])
`;
    const r2 = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script: readScript, scriptType: 'groovy', commit: 'false' },
      timeout: 180000,
    });
    const d2 = await r2.json();
    if (d2.stacktraceText) {
      console.error('XLSX_ERR', d2.stacktraceText.split('\n').slice(0, 50).join('\n'));
    } else {
      console.log('XLSX', d2.executionResult);
    }
  }
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// AL5 from user's BO URL
const HAC =
  'https://backoffice.cnmzsgcaar-samsungal5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS =
  process.env.AUTOMATION_REG_SMN_PASSWORD ||
  process.env.AUTOMATION_REG_SMA_PASSWORD;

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
  const login = await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  console.log('login', login.status());
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def out = [:]

// AOU external serial voucher
try {
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {ExternalSerialVoucher} WHERE {code}=?c")
  q.addQueryParameter('c', 'AOU')
  def pks = flexibleSearchService.search(q).result
  out.aouFound = pks.size()
  if (pks) {
    def v = modelService.get(pks[0])
    out.aou = [
      pk: v.pk.toString(),
      code: v.code,
      type: v.itemtype?.toString(),
      attrs: [:]
    ]
    v.metaClass.methods.findAll { it.name.startsWith('get') && it.parameterTypes.length==0 }.each { m ->
      def n = m.name
      def low = n.toLowerCase()
      if (low.contains('file') || low.contains('media') || low.contains('code') || low.contains('import') || low.contains('s3') || low.contains('sent') || low.contains('name')) {
        try {
          def val = v."$n"()
          if (val != null) out.aou.attrs[n] = String.valueOf(val).take(200)
        } catch (Exception ignore) {}
      }
    }
  }
} catch (Exception e) {
  out.aouErr = e.message?.take(300)
}

// import cronjobs
out.importJobs = []
['ExternalSerialVoucherImportCronJob','externalSerialVoucherImport','tokoExternalSerialVoucher'].each { pat ->
  try {
    def q = new FlexibleSearchQuery("SELECT {code},{active},{status},{result} FROM {CronJob} WHERE LOWER({code}) LIKE ?p")
    q.addQueryParameter('p', '%' + pat.toLowerCase() + '%')
    q.resultClassList = [String.class, Boolean.class, String.class, String.class]
    q.count = 20
    flexibleSearchService.search(q).result.each { row ->
      out.importJobs << [code: row[0], active: row[1], status: String.valueOf(row[2]), result: String.valueOf(row[3])]
    }
  } catch (Exception e) {
    out.importJobs << [pat: pat, err: e.message?.take(120)]
  }
}

// type attributes for ExternalSerialVoucher
try {
  def t = typeService.getComposedTypeForCode('ExternalSerialVoucher')
  out.esvAttrs = t.declaredattributedescriptors.collect { it.qualifier + ':' + it.attributeType?.code }.sort()
} catch (Exception e) {
  out.esvAttrsErr = e.message?.take(200)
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
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

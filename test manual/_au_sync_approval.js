const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const JOB_PK = '8796094759412';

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
def jq = new FlexibleSearchQuery('SELECT {pk} FROM {SyncItemJob} WHERE {pk}=?pk')
jq.addQueryParameter('pk', de.hybris.platform.core.PK.parse('${JOB_PK}'))
def job = flexibleSearchService.search(jq).result[0]
out.job = job.code

def cfgs = job.syncAttributeConfigurations
out.total = cfgs?.size()

def approval = []
def productRelated = []
cfgs.each { cfg ->
  def qn = null
  try { qn = cfg.attributeDescriptor?.qualifier } catch (Exception ignore) {}
  if (!qn) return
  if (qn == 'approvalStatus' || qn.toLowerCase().contains('approval')) {
    def row = [qualifier: qn]
    ['includedInSync','copyByValue','untranslatable','partiallyTranslatable','translate','presetValue','attributeDescriptor'].each { a ->
      try {
        def v = modelService.getAttributeValue(cfg, a)
        if (v != null) row[a] = v.toString().take(120)
      } catch (Exception ignore) {}
    }
    try {
      def type = typeService.getComposedTypeForClass(cfg.class)
      type.declaredattributedescriptors.collect { it.qualifier }.each { a ->
        try {
          def v = modelService.getAttributeValue(cfg, a)
          if (v != null && a != 'syncJob' && a != 'attributeDescriptor') row[a] = v.toString().take(100)
        } catch (Exception ignore) {}
      }
    } catch (Exception ignore) {}
    try { row.enclosingType = cfg.attributeDescriptor?.enclosingType?.code } catch (Exception ignore) {}
    approval << row
  }
}
out.approvalCfgs = approval

// also check if Product type has approvalStatus included=false
def includedFalse = []
cfgs.each { cfg ->
  try {
    if (cfg.includedInSync == false) {
      def qn = cfg.attributeDescriptor?.qualifier
      def et = cfg.attributeDescriptor?.enclosingType?.code
      if (qn && (et?.contains('Product') || qn == 'approvalStatus')) {
        includedFalse << [qualifier: qn, enclosingType: et]
      }
    }
  } catch (Exception ignore) {}
}
out.productExcludedSample = includedFalse.findAll { it.qualifier == 'approvalStatus' || it.qualifier?.toLowerCase()?.contains('approv') }
out.excludedApprovalOnly = includedFalse.findAll { it.qualifier == 'approvalStatus' }

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 80).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

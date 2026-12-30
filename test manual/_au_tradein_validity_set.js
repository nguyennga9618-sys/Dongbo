const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'SM-A576BZVOATS';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const HAC = 'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

function csrf(html) {
  const m = html.match(/name="_csrf"[^>]*content="([^"]+)"/) || html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  console.log('getcookie', (await ctx.get(COOKIE, { failOnStatusCode: false })).status());

  let token = csrf(await (await ctx.get(HAC + '/login')).text());
  await ctx.post(HAC + '/j_spring_security_check', {
    form: { j_username: 'Automation_Reg', j_password: PASS, _csrf: token },
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  token = csrf(await (await ctx.get(HAC + '/console/flexsearch')).text());

  async function groovy(script, commit = false) {
    const res = await ctx.post(HAC + '/console/scripting/execute', {
      headers: { 'X-CSRF-TOKEN': token },
      form: { script, scriptType: 'groovy', commit: String(!!commit) },
      timeout: 600000,
    });
    const data = await res.json();
    if (data.stacktraceText) {
      console.error(data.stacktraceText.split('\n').slice(0, 100).join('\n'));
      throw new Error('groovy failed');
    }
    return data.executionResult;
  }

  const cron = await groovy(`
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

def cjQ = new FlexibleSearchQuery("SELECT {pk} FROM {CronJob} WHERE {code}=?c")
cjQ.addQueryParameter('c', 'update-auIndex-cronJob')
def cj = flexibleSearchService.search(cjQ).result[0]
modelService.refresh(cj)
def out = [status: cj.status?.code, result: cj.result?.code, start: cj.startTime?.toString(), end: cj.endTime?.toString()]

// Run sync update again and capture new end time
cronJobService.performCronJob(cj, true)
modelService.refresh(cj)
out.after = [status: cj.status?.code, result: cj.result?.code, start: cj.startTime?.toString(), end: cj.endTime?.toString()]
JsonOutput.toJson(out)
  `, true);
  console.log('CRON', cron);

  const solr = await (await ctx.get(`${OCC}/products/search?query=:relevance:allCategories:tradein&pageSize=5&fields=DEFAULT&_=${Date.now()}`)).json();
  console.log('SOLR', { total: solr.pagination?.totalResults, samples: (solr.products || []).slice(0, 5).map((p) => p.code) });

  const j = await (await ctx.get(`${OCC}/products/${SKU}?fields=FULL&_=${Date.now()}`)).json();
  const t = (j.availableServices || []).find((s) => (s.serviceCategory?.code || '') === 'tradein');
  console.log('OCC', {
    validity: t?.validity,
    sel: t?.addedServiceConfig?.configParameters?.entry?.find((e) => e.key === 'selectionUnavailableByDefault')?.value,
  });

  const svc = await (await ctx.get(`${OCC}/servicesv2/externalService/${SKU}?categoryCode=tradein&provider=ASURION&_=${Date.now()}`)).json();
  console.log('ASURION', { validity: svc.validity, sp: svc.serviceProductBranchGroup?.serviceProducts?.length });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

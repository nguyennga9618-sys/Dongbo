const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKU = 'QA98QN90FAWXXY';
const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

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
    timeout: 120000,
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
import de.hybris.platform.catalog.enums.ArticleApprovalStatus

def q = new FlexibleSearchQuery('''
  SELECT {p.pk}
  FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
        JOIN Catalog AS c ON {cv.catalog}={c.pk}}
  WHERE {p.code}=?code AND {c.id}='auProductCatalog' AND {cv.version}='Online'
''')
q.addQueryParameter('code', '${SKU}')
def online = flexibleSearchService.search(q).result[0]
def before = online.approvalStatus?.code
online.approvalStatus = ArticleApprovalStatus.UNAPPROVED
modelService.save(online)
modelService.refresh(online)
JsonOutput.toJson([code: online.code, cv: 'Online', before: before, after: online.approvalStatus?.code])
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 120000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

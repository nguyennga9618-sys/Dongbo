const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const SKU = 'QA75QN90DAWXXY';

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
  if (login.status() !== 302 || (login.headers().location || '').includes('login_error')) {
    throw new Error('login fail');
  }
  token = csrf(await (await ctx.get(HAC + '/console/scripting')).text());

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def updates = [
  'au-installation-premium-wall-mount-medium-tv': 'Read Important Information on Delivery and Wall Mount Installation',
  'nbd_basic_intstallation': 'Read Important Information on Standard Installation',
  'saturday_installation': 'Read Important Information on Saturday Installation',
  'au-removal': 'Read Important Information on Appliance Removal',
  'au-appliances-removal-standard-installation': 'Read Important Information on Appliance Removal'
]

def out = [updated: [], missing: []]
updates.each { code, linkText ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {DeliveryService} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  def pk = flexibleSearchService.search(q).result.find()
  if (!pk) { out.missing << code; return }
  def s = modelService.get(pk)
  def before = s.linkText
  s.linkText = linkText
  // localized if supported
  try {
    def loc = s.localizedLinkText
    if (loc == null) {
      // some locales use setLinkText(Locale)
      try { s.setLinkText(linkText) } catch (Exception e1) {}
    }
  } catch (Exception e) {}
  modelService.save(s)
  out.updated << [code: code, before: before, after: s.linkText]
}

JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
    process.exit(1);
  }
  console.log('HAC', data.executionResult);

  // OCC verify on QA75
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  const add = await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: SKU }, quantity: 1 },
  });
  console.log('add', add.status());
  const r = await ctx.get(
    `${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=2000`
  );
  const j = await r.json();
  const rows = [];
  for (const g of j.deliveryGroups || []) {
    for (const m of g.deliveryModes || []) {
      if (!(m.deliveryServices || []).length && !m.linkText) continue;
      rows.push({
        mode: m.code,
        modeLinkText: m.linkText || null,
        services: (m.deliveryServices || []).map((s) => ({
          code: s.code,
          name: s.name || s.checkoutName,
          linkText: s.linkText || null,
        })),
      });
    }
  }
  console.log('OCC', JSON.stringify(rows, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const API = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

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

// attrs recycl
try {
  def aq = new FlexibleSearchQuery("""
SELECT {a.qualifier} FROM {AttributeDescriptor AS a}
WHERE LOWER({a.qualifier}) LIKE '%recycl%' OR LOWER({a.qualifier}) LIKE '%weee%'
""")
  aq.resultClassList = [String.class]
  aq.count = 40
  out.attrs = flexibleSearchService.search(aq).result
} catch (Exception e) { out.attrsErr = e.message?.take(120) }

out.cfg = []
try {
  def mq = new FlexibleSearchQuery("""
SELECT {key},{value} FROM {TokoConfigProperty}
WHERE LOWER({key}) LIKE '%weee%' OR LOWER({key}) LIKE '%recycl%' OR LOWER({key}) LIKE '%takeback%'
""")
  mq.resultClassList = [String.class, String.class]
  mq.count = 40
  out.cfg = flexibleSearchService.search(mq).result.collect { [it[0], it[1]?.toString()?.take(100)] }
} catch (Exception e) { out.cfgErr = e.message?.take(120) }

out.cms = []
try {
  def cq = new FlexibleSearchQuery("""
SELECT {c.uid},{t.code}
FROM {CMSItem AS c JOIN ComposedType AS t ON {c.itemtype}={t.pk}
  JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version}='Online'
  AND (LOWER({c.uid}) LIKE '%recycl%' OR LOWER({c.uid}) LIKE '%weee%' OR LOWER({c.name}) LIKE '%recycl%')
""")
  cq.resultClassList = [String.class, String.class]
  cq.count = 30
  out.cms = flexibleSearchService.search(cq).result.collect { [it[0], it[1]] }
} catch (Exception e) { out.cmsErr = e.message?.take(180) }

// products with au-home-appliance-installation or au-ce-standard-installation via ZoneDeliveryMode / warehouse
// Use DeliveryMode -> products through toko product delivery modes if type exists
['TokoProduct2DeliveryMode','Product2DeliveryMode','DeliveryMode2Product'].each { rel ->
  try {
    typeService.getComposedTypeForCode(rel)
    out['rel_'+rel] = true
  } catch (Exception e) { out['rel_'+rel] = false }
}

// sample stocked TV / washer / fridge SKUs AU Online
try {
  def pq = new FlexibleSearchQuery("""
SELECT {p.code}, {sl.available}, {sl.warehouse}
FROM {Product AS p JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}
  JOIN StockLevel AS sl ON {sl.productCode}={p.code}}
WHERE {cat.id}='auProductCatalog' AND {cv.version}='Online' AND {sl.available} > 0
  AND (
    {p.code} LIKE 'QA%' OR {p.code} LIKE 'QE%' OR {p.code} LIKE 'WW%' OR {p.code} LIKE 'WF%'
    OR {p.code} LIKE 'RF%' OR {p.code} LIKE 'RT%' OR {p.code} LIKE 'DV%' OR {p.code} LIKE 'VS%'
  )
ORDER BY {sl.available} DESC
""")
  pq.resultClassList = [String.class, Integer.class, String.class]
  pq.count = 25
  out.stocked = flexibleSearchService.search(pq).result.collect { [sku: it[0], avail: it[1], wh: String.valueOf(it[2])] }
} catch (Exception e) { out.stockedErr = e.message?.take(250) }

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
  } else {
    console.log('HAC', data.executionResult);
  }

  const hacOut = data.executionResult ? JSON.parse(data.executionResult) : {};
  const skus = (hacOut.stocked || []).map((x) => x.sku);
  // dedupe keep order
  const uniq = [...new Set(skus)].slice(0, 8);
  if (!uniq.length) {
    uniq.push('QA65QN90DAWXXY', 'QA65S85FAEXXY', 'WW80T554DAN1A1', 'RF85DB960012A1');
  }

  const out = { candidates: [] };
  for (const sku of uniq) {
    const item = { sku };
    try {
      const pr = await ctx.get(`${API}/products/${sku}?fields=code,name,stock,purchasable,categories(FULL)`, {
        headers: { Accept: 'application/json' },
      });
      item.productStatus = pr.status();
      if (pr.ok()) {
        const j = await pr.json();
        item.name = j.name;
        item.purchasable = j.purchasable;
        item.stock = j.stock;
      } else {
        item.productBody = (await pr.text()).slice(0, 120);
      }
    } catch (e) {
      item.productErr = String(e).slice(0, 120);
    }

    // create cart + add + get delivery modes (anonymous)
    try {
      const cartRes = await ctx.post(`${API}/users/anonymous/carts?fields=FULL`, {
        headers: { Accept: 'application/json' },
      });
      const cart = await cartRes.json();
      const guid = cart.guid || cart.code;
      item.cart = guid;
      const add = await ctx.post(
        `${API}/users/anonymous/carts/${guid}/entries?code=${encodeURIComponent(sku)}&qty=1&fields=FULL`,
        { headers: { Accept: 'application/json' } }
      );
      item.addStatus = add.status();
      if (!add.ok()) item.addBody = (await add.text()).slice(0, 200);

      // set postal code common AU
      await ctx.put(`${API}/users/anonymous/carts/${guid}/addresses/delivery?fields=FULL`, {
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        data: {
          firstName: 'Test',
          lastName: 'User',
          line1: '1 Samsung St',
          town: 'Sydney',
          postalCode: '2000',
          country: { isocode: 'AU' },
          shippingAddress: true,
          visibleInAddressBook: false,
        },
      });

      const dm = await ctx.get(
        `${API}/users/anonymous/carts/${guid}/deliverymodes?fields=FULL`,
        { headers: { Accept: 'application/json' } }
      );
      item.dmStatus = dm.status();
      if (dm.ok()) {
        const d = await dm.json();
        const modes = d.deliveryModes || d || [];
        const list = Array.isArray(modes) ? modes : modes.deliveryModes || [];
        item.modes = list.map((m) => ({
          code: m.code,
          name: m.name,
          description: (m.description || '').slice(0, 120),
        }));
        item.hasRecycl = JSON.stringify(list).toLowerCase().includes('recycl');
      } else {
        item.dmBody = (await dm.text()).slice(0, 200);
      }
    } catch (e) {
      item.cartErr = String(e).slice(0, 200);
    }
    out.candidates.push(item);
  }

  console.log('OCC', JSON.stringify(out, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

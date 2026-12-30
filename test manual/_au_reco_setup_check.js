const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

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

// productRecommendationOrderConfirmationPage per catalog version
def rq = new FlexibleSearchQuery("""
SELECT {c.uid},{c.visible},{c.pk},{cv.version},{cat.id}
FROM {ProductRecommendationComponent AS c
  JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {c.uid}='productRecommendationOrderConfirmationPage'
""")
rq.resultClassList = [String.class, Boolean.class, String.class, String.class, String.class]
out.orderConfirmReco = flexibleSearchService.search(rq).result

// MarketingRecommendationComponentOrder
def rq2 = new FlexibleSearchQuery("""
SELECT {c.uid},{c.visible},{cv.version},{cat.id}
FROM {AbstractCMSComponent AS c
  JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {c.uid}='MarketingRecommendationComponentOrder'
""")
rq2.resultClassList = [String.class, Boolean.class, String.class, String.class]
out.marketingOrder = flexibleSearchService.search(rq2).result

// ProductRecommendationV2 / CartUpsellit on AU content catalog
def rq3 = new FlexibleSearchQuery("""
SELECT {c.uid},{c.visible},{ct.code},{cv.version},{cat.id}
FROM {AbstractCMSComponent AS c
  JOIN ComposedType AS ct ON {c.itemtype}={ct.pk}
  JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE ({c.uid} IN ('ProductRecommendationV2Component','CartUpsellitRecommendedComponentV2','productRecommendationOrderConfirmationPage','productRecommendationcartPageV2')
  OR LOWER({c.uid}) LIKE '%order%recommend%' OR LOWER({c.uid}) LIKE '%recommend%order%')
AND LOWER({cat.id}) LIKE '%au%'
""")
rq3.resultClassList = [String.class, Boolean.class, String.class, String.class, String.class]
out.auRecoComponents = flexibleSearchService.search(rq3).result

// Content slots on orderConfirmationPage for AU
try {
  def rq4 = new FlexibleSearchQuery("""
SELECT {p.uid},{s.uid},{s.position},{c.uid},{c.visible},{cv.version},{cat.id}
FROM {ContentPage AS p
  JOIN ContentSlotForPage AS rel ON {rel.page}={p.pk}
  JOIN ContentSlot AS s ON {rel.contentSlot}={s.pk}
  LEFT JOIN ElementsForSlot AS efs ON {efs.source}={s.pk}
  LEFT JOIN AbstractCMSComponent AS c ON {efs.target}={c.pk}
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {p.uid}='orderConfirmationPage' AND LOWER({cat.id}) LIKE '%au%'
AND (LOWER({c.uid}) LIKE '%recommend%' OR LOWER({s.uid}) LIKE '%recommend%' OR LOWER({s.position}) LIKE '%recommend%' OR LOWER({s.uid}) LIKE '%body%' OR LOWER({s.position}) LIKE '%body%')
""")
  rq4.resultClassList = [String.class, String.class, String.class, String.class, Boolean.class, String.class, String.class]
  rq4.count = 80
  out.auSlots = flexibleSearchService.search(rq4).result
} catch (Exception e) {
  out.auSlots = e.message?.take(300)
}

// Attribute dump of ProductRecommendationComponent for AU Online
try {
  def rq5 = new FlexibleSearchQuery("""
SELECT {c.pk}
FROM {ProductRecommendationComponent AS c
  JOIN CatalogVersion AS cv ON {c.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {c.uid}='productRecommendationOrderConfirmationPage'
AND LOWER({cat.id}) LIKE '%au%' AND {cv.version}='Online'
""")
  rq5.resultClassList = [de.hybris.platform.core.PK.class]
  def pk = flexibleSearchService.search(rq5).result.find()
  if (pk) {
    def m = modelService.get(pk)
    out.auOnlineAttrs = [
      visible: m.visible,
      uid: m.uid,
      name: m.name,
    ]
    ['title','recommendationType','productCodes','maxNumber','numberOfProducts','strategy','type','display','enabled'].each { a ->
      try { out.auOnlineAttrs[a] = String.valueOf(m."$a").take(200) } catch (Exception ignore) {}
    }
    try {
      def props = m.itemtype.attributeDescriptors.findAll{true}.collect{it.qualifier}
      // skip - may fail
    } catch (Exception ignore) {}
    m.class.methods.findAll{it.name.startsWith('get') && it.parameterCount==0}.collect{it.name}.sort().each { g ->
      def key = g.substring(3,4).toLowerCase() + g.substring(4)
      if (['class','pk','itemtype','catalogVersion','owner','creationtime','modifiedtime'].contains(key)) return
      try {
        def v = m."$g"()
        if (v != null && !(v instanceof Collection && v.isEmpty())) {
          out.auOnlineAttrs[key] = String.valueOf(v).take(180)
        }
      } catch (Exception ignore) {}
    }
  } else {
    out.auOnlineAttrs = 'NOT FOUND Online AU'
  }
} catch (Exception e) {
  out.auOnlineAttrs = e.message?.take(250)
}

// Relevant toko configs summary
out.keyConfigs = [
  'toko.recommendation.enabled.guest',
  'toko.recommended.product.selected',
  'toko.recommended.products.defaultdisplay',
  'toko.recommended.products.defaultsearch',
  'toko.recommended.products.displaycount',
  'toko.recommended.products.relateddisplay'
].collectEntries { k ->
  def q = new FlexibleSearchQuery('SELECT {value} FROM {TokoConfigProperty} WHERE {key}=?k')
  q.addQueryParameter('k', k)
  q.resultClassList = [String.class]
  [(k): flexibleSearchService.search(q).result.find()]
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
    console.error(data.stacktraceText.split('\n').slice(0, 60).join('\n'));
    process.exit(1);
  }
  console.log(data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

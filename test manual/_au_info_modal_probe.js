const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';

function csrf(html) {
  const m =
    html.match(/name="_csrf"\s+content="([^"]+)"/) ||
    html.match(/name="_csrf"\s+value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 180000,
    extraHTTPHeaders: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });

  // OCC: dump info-related fields on each mode
  const cart = await (await ctx.post(`${OCC}/users/anonymous/carts?fields=code`)).json();
  await ctx.post(`${OCC}/users/anonymous/carts/${cart.code}/entries`, {
    headers: { 'Content-Type': 'application/json' },
    data: { product: { code: 'QA75QN90DAWXXY' }, quantity: 1 },
  });
  const dm = await (
    await ctx.get(`${OCC}/users/anonymous/carts/${cart.code}/deliverymodes?fields=FULL&postCode=2000`)
  ).json();

  for (const g of dm.deliveryGroups || []) {
    for (const m of g.deliveryModes || []) {
      const keys = Object.keys(m).filter((k) =>
        /link|info|desc|content|modal|popup|url|media|document|tnc|term|html/i.test(k)
      );
      const subset = {};
      for (const k of keys) subset[k] = m[k];
      // also always include linkText + longDescription full
      console.log(
        '\n===',
        m.code,
        '===\n',
        JSON.stringify(
          {
            linkText: m.linkText,
            description: m.description,
            longDescription: m.longDescription,
            infoKeys: subset,
          },
          null,
          2
        ).slice(0, 3000)
      );
    }
  }

  // HAC: delivery mode info content / media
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
import de.hybris.platform.core.PK

def out = [:]
def codes = [
  'au-wallmount-small-tv-nsw','au-ce-saturday-delivery','standard-au-road-CE',
  'au-home-appliance-installation','au-CE-fixed-date-delivery'
]
out.modes = []
codes.each { code ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {ZoneDeliveryMode} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  flexibleSearchService.search(q).result.each { pk ->
    def dm = modelService.get(pk)
    def row = [code: code, pk: pk.toString()]
    def getters = dm.metaClass.methods.findAll{it.name.startsWith('get') && it.parameterTypes.length==0}.collect{it.name}
    def interesting = getters.findAll {
      def n = it.toLowerCase()
      n.contains('link') || n.contains('info') || n.contains('desc') || n.contains('content') ||
      n.contains('popup') || n.contains('modal') || n.contains('media') || n.contains('document') ||
      n.contains('tnc') || n.contains('term') || n.contains('html') || n.contains('message')
    }
    row.getters = interesting
    interesting.each { g ->
      try {
        def v = dm."\$g"()
        if (v == null) row[g] = null
        else if (v instanceof String) row[g] = v.take(300)
        else if (v instanceof Collection) row[g] = v.collect{ it?.toString()?.take(80) }.take(5)
        else row[g] = [class: v.getClass().name, str: v.toString().take(200)]
      } catch (Exception e) { row[g] = 'err:' + e.message?.take(60) }
    }
    // localized name/description common fields
    try { row.name = dm.name } catch (Exception ignore) {}
    try { row.description = dm.description?.toString()?.take(200) } catch (Exception ignore) {}
    out.modes << row
  }
}

// attrs on ZoneDeliveryMode / DeliveryMode with link/info
def aq = new FlexibleSearchQuery("""
SELECT {a.qualifier},{t.code}
FROM {AttributeDescriptor AS a JOIN ComposedType AS t ON {a.enclosingType}={t.pk}}
WHERE ({t.code}='ZoneDeliveryMode' OR {t.code}='DeliveryMode')
  AND (LOWER({a.qualifier}) LIKE '%link%' OR LOWER({a.qualifier}) LIKE '%info%'
    OR LOWER({a.qualifier}) LIKE '%popup%' OR LOWER({a.qualifier}) LIKE '%content%'
    OR LOWER({a.qualifier}) LIKE '%message%' OR LOWER({a.qualifier}) LIKE '%html%')
""")
aq.resultClassList = [String.class, String.class]
aq.count = 80
out.attrs = flexibleSearchService.search(aq).result.collect { [q: it[0], type: it[1]] }

JsonOutput.toJson(out)
`;

  // Fix groovy - can't use \$g in JS template easily. rewrite
  const script2 = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def out = [:]
def codes = [
  'au-wallmount-small-tv-nsw','au-ce-saturday-delivery','standard-au-road-CE',
  'au-home-appliance-installation','au-CE-fixed-date-delivery'
]
out.modes = []
codes.each { code ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {ZoneDeliveryMode} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  flexibleSearchService.search(q).result.each { pk ->
    def dm = modelService.get(pk)
    def row = [code: code, pk: pk.toString()]
    [
      'linkText','informationLink','infoLink','infoContent','informationContent',
      'popupContent','modalContent','longDescription','description','content',
      'importantInformation','deliveryInformation','informationHtml','infoHtml',
      'message','html','document','media','termsAndConditions'
    ].each { attr ->
      try {
        if (dm.hasProperty(attr) || dm.metaClass.hasProperty(dm, attr)) {
          def v = dm.getProperty(attr)
          if (v instanceof Map) {
            // localized
            row[attr] = v.collectEntries { k, val -> [(k?.toString()): val?.toString()?.take(200)] }
          } else if (v instanceof String) row[attr] = v.take(400)
          else if (v != null) row[attr] = v.toString().take(200)
          else row[attr] = null
        }
      } catch (Exception e) {
        try {
          def v = dm."\$attr"
          row[attr] = v?.toString()?.take(200)
        } catch (Exception ignore) {}
      }
    }
    // try localized getters via locale
    try {
      def loc = new Locale('en')
      row.name_en = dm.getName(loc)
      row.desc_en = dm.getDescription(loc)?.toString()?.take(200)
    } catch (Exception ignore) {}
    out.modes << row
  }
}

def aq = new FlexibleSearchQuery("""
SELECT {a.qualifier},{t.code},{a.localized}
FROM {AttributeDescriptor AS a JOIN ComposedType AS t ON {a.enclosingType}={t.pk}}
WHERE ({t.code}='ZoneDeliveryMode' OR {t.code}='DeliveryMode' OR {t.code} LIKE '%DeliveryMode%')
  AND (LOWER({a.qualifier}) LIKE '%link%' OR LOWER({a.qualifier}) LIKE '%info%'
    OR LOWER({a.qualifier}) LIKE '%popup%' OR LOWER({a.qualifier}) LIKE '%content%'
    OR LOWER({a.qualifier}) LIKE '%message%' OR LOWER({a.qualifier}) LIKE '%html%'
    OR LOWER({a.qualifier}) LIKE '%desc%')
""")
aq.resultClassList = [String.class, String.class, Boolean.class]
aq.count = 100
out.attrs = flexibleSearchService.search(aq).result.collect { [q: it[0], type: it[1], loc: it[2]] }

JsonOutput.toJson(out)
`;

  // even simpler - use typeService attribute list and read each
  const script3 = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK

def out = [:]
def t = typeService.getComposedTypeForCode('ZoneDeliveryMode')
out.allAttrs = (t.declaredattributedescriptors + t.inheritedattributedescriptors).collect{it.qualifier}.unique().sort()
out.infoAttrs = out.allAttrs.findAll {
  def n = it.toLowerCase()
  n.contains('link') || n.contains('info') || n.contains('popup') || n.contains('content') ||
  n.contains('desc') || n.contains('html') || n.contains('message') || n.contains('media') || n.contains('document')
}

def codes = [
  'au-wallmount-small-tv-nsw','au-ce-saturday-delivery','standard-au-road-CE',
  'au-home-appliance-installation','au-CE-fixed-date-delivery'
]
out.modes = []
codes.each { code ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {ZoneDeliveryMode} WHERE {code}=?c")
  q.addQueryParameter('c', code)
  q.resultClassList = [PK.class]
  def pk = flexibleSearchService.search(q).result.find()
  if (!pk) { out.modes << [code: code, missing: true]; return }
  def dm = modelService.get(pk)
  def row = [code: code, pk: pk.toString()]
  out.infoAttrs.each { attr ->
    try {
      def v = dm.getProperty(attr)
      if (v == null) row[attr] = null
      else if (v instanceof String) row[attr] = [len: v.length(), preview: v.take(250)]
      else if (v instanceof Map) row[attr] = v.collectEntries { k,val -> [(k?.toString()): (val?.toString()?.take(150))] }
      else row[attr] = [class: v.getClass().simpleName, str: v.toString().take(150)]
    } catch (Exception e) { row[attr] = 'ERR ' + e.message?.take(80) }
  }
  out.modes << row
}
JsonOutput.toJson(out)
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script: script3, scriptType: 'groovy', commit: 'false' },
    timeout: 180000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 40).join('\n'));
    process.exit(1);
  }
  console.log('\nHAC', data.executionResult);
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

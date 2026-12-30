const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const HAC =
  'https://backoffice.cnmzsgcaar-samsungel5-s2-public.model-t.cc.commerce.ondemand.com/hac';
const PROD = 'https://api.shop.samsung.com/tokocommercewebservices/v2/au';
const STG = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const PASS = process.env.AUTOMATION_REG_SMA_PASSWORD;

const MODES = [
  'au-home-appliance-installation',
  'au-wallmount-small-tv-nsw',
  'au-wallmount-medium-tv-nsw',
  'au-desktop-installation',
  'standard-au-road-CE',
  'au-CE-fixed-date-delivery',
];

function csrf(html) {
  const m =
    html.match(/name="_csrf"[^>]*content="([^"]+)"/) ||
    html.match(/name="_csrf"[^>]*value="([^"]+)"/);
  if (!m) throw new Error('CSRF not found');
  return m[1];
}

function groovyTriple(s) {
  return "'''" + String(s).replace(/'''/g, "''' + \"'''\" + '''") + "'''";
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 300000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  const prodContents = {};
  for (const mode of MODES) {
    const r = await ctx.get(
      `${PROD}/cms/components?componentIds=${encodeURIComponent(mode + '-contents')}&fields=DEFAULT,FULL`
    );
    if (r.status() !== 200) {
      console.log('PROD fail', mode, r.status());
      continue;
    }
    const j = await r.json();
    const c = (j.component || [])[0];
    if (c?.content) {
      prodContents[mode] = c.content;
      console.log('PROD', mode, 'len', c.content.length);
    } else {
      console.log('PROD no content', mode);
    }
  }
  fs.writeFileSync(path.join(__dirname, '_au_prod_cms_contents.json'), JSON.stringify(prodContents, null, 2));
  if (!Object.keys(prodContents).length) throw new Error('No PROD contents fetched');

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

  const modesLiteral = Object.entries(prodContents)
    .map(([mode, html]) => `  [${groovyTriple(mode)}, ${groovyTriple(html)}]`)
    .join(',\n');

  const script = `
import groovy.json.JsonOutput
import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
import de.hybris.platform.core.PK
import de.hybris.platform.catalog.model.CatalogVersionModel
import de.hybris.platform.cms2.enums.CmsPageStatus
import de.hybris.platform.cms2.model.pages.ContentPageModel
import de.hybris.platform.cms2.model.contents.contentslot.ContentSlotModel
import de.hybris.platform.cms2.model.relations.ContentSlotForPageModel

def updated = []
def errors = []

def getCv = { String ver ->
  def cvQ = new FlexibleSearchQuery("""
SELECT {cv.pk} FROM {CatalogVersion AS cv JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version}=?v
""")
  cvQ.addQueryParameter('v', ver)
  cvQ.resultClassList = [PK.class]
  def pk = flexibleSearchService.search(cvQ).result.find()
  pk ? modelService.get(pk) : null
}

def findItem = { String uid, CatalogVersionModel cv ->
  def q = new FlexibleSearchQuery("SELECT {pk} FROM {CMSItem AS c} WHERE {c.uid}=?u AND {c.catalogVersion}=?cv")
  q.addQueryParameter('u', uid)
  q.addQueryParameter('cv', cv.pk)
  q.resultClassList = [PK.class]
  def pk = flexibleSearchService.search(q).result.find()
  pk ? modelService.get(pk) : null
}

def existing = findItem('AIRCON-contents', getCv('Online'))
if (!existing) {
  print JsonOutput.toJson([error: 'AIRCON-contents missing on Online'])
  return
}
def CompClass = existing.getClass()

def modes = [
${modesLiteral}
]

modes.each { pair ->
  def mode = pair[0]
  def html = pair[1]
  def compUid = mode + '-contents'
  def pageUid = mode + '-fragment'
  def pageLabel = '/' + mode + '-fragment'
  def slotUid = 'BodyContent-' + mode
  def cfsUid = 'BodyContent-' + mode + '-page'

  ['Online','Staged'].each { ver ->
    try {
      def cv = getCv(ver)
      def refQ = new FlexibleSearchQuery("""
SELECT {pk} FROM {ContentPage AS p
  JOIN CatalogVersion AS cv ON {p.catalogVersion}={cv.pk}
  JOIN Catalog AS cat ON {cv.catalog}={cat.pk}}
WHERE {cat.id}='auContentCatalog' AND {cv.version}=?v
AND {p.uid}='standard-au-CE-aircon-installation-large'
""")
      refQ.addQueryParameter('v', ver)
      refQ.resultClassList = [PK.class]
      def refPk = flexibleSearchService.search(refQ).result.find()
      if (!refPk) { errors << [mode: mode, ver: ver, err: 'no ref page']; return }
      def refPage = modelService.get(refPk)
      def tmpl = refPage.masterTemplate

      def comp = findItem(compUid, cv)
      if (!comp) {
        comp = modelService.create(CompClass)
        comp.uid = compUid
        comp.catalogVersion = cv
        comp.name = 'TokoCMSHtmlComponent'
      }
      comp.content = html
      try { comp.appContent = html } catch (Exception ignore) {}
      modelService.save(comp)

      def slot = findItem(slotUid, cv)
      if (!slot) {
        slot = modelService.create(ContentSlotModel.class)
        slot.uid = slotUid
        slot.catalogVersion = cv
        slot.name = slotUid
        slot.active = Boolean.TRUE
      }
      slot.cmsComponents = [comp]
      modelService.save(slot)

      def page = findItem(pageUid, cv)
      if (!page) {
        page = modelService.create(ContentPageModel.class)
        page.uid = pageUid
        page.catalogVersion = cv
        page.name = 'Fragment for ' + mode
        page.masterTemplate = tmpl
        page.defaultPage = Boolean.TRUE
        try { page.pageStatus = CmsPageStatus.ACTIVE } catch (Exception ignore) {}
      }
      page.label = pageLabel
      modelService.save(page)

      def relQ = new FlexibleSearchQuery("SELECT {pk} FROM {ContentSlotForPage} WHERE {uid}=?u AND {catalogVersion}=?cv")
      relQ.addQueryParameter('u', cfsUid)
      relQ.addQueryParameter('cv', cv.pk)
      relQ.resultClassList = [PK.class]
      def relPk = flexibleSearchService.search(relQ).result.find()
      def rel = relPk ? modelService.get(relPk) : modelService.create(ContentSlotForPageModel.class)
      if (!relPk) {
        rel.uid = cfsUid
        rel.catalogVersion = cv
      }
      rel.page = page
      rel.contentSlot = slot
      rel.position = 'BodyContentSlot'
      modelService.save(rel)

      updated << [mode: mode, ver: ver, contentLen: html.length()]
    } catch (Exception e) {
      errors << [mode: mode, ver: ver, err: e.class.simpleName + ':' + e.message?.take(300)]
    }
  }
}

JsonOutput.toJson([compClass: CompClass.name, updated: updated, errors: errors])
`;

  const res = await ctx.post(HAC + '/console/scripting/execute', {
    headers: { 'X-CSRF-TOKEN': token },
    form: { script, scriptType: 'groovy', commit: 'true' },
    timeout: 300000,
  });
  const data = await res.json();
  if (data.stacktraceText) {
    console.error(data.stacktraceText.split('\n').slice(0, 60).join('\n'));
    process.exit(1);
  }
  console.log('HAC', data.executionResult);

  console.log('\nVerify STG:');
  for (const mode of MODES) {
    const r = await ctx.get(
      `${STG}/cms/components?componentIds=${encodeURIComponent(mode + '-contents')}&fields=DEFAULT,FULL`
    );
    const j = await r.json();
    const c = (j.component || [])[0];
    if (c?.content) {
      console.log(mode, 'OK', c.content.length, c.content.replace(/<[^>]+>/g, ' ').trim().slice(0, 70));
    } else {
      console.log(mode, 'MISSING', r.status());
    }
  }

  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

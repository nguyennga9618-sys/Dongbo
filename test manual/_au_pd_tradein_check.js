const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const AEM = 'https://p6-pre-qa2.samsung.com';
const CANDIDATES = [
  '/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-128gb-sm-a576bzvoats/buy/',
  '/au/smartphones/galaxy-a57/buy/',
  '/au/smartphones/galaxy-a56/buy/',
  '/au/smartphones/galaxy-s25/buy/',
  '/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKFATS',
  '/au/smartphones/galaxy-s25-ultra/buy/',
  '/au/smartphones/galaxy-s25-ultra/buy/?modelCode=SM-S938BZKFATS',
  '/au/smartphones/galaxy-s26-ultra/buy/?modelCode=SM-S948BZKAATS',
  '/au/smartphones/galaxy-z-flip6/buy/',
  '/au/smartphones/galaxy-z-fold6/buy/',
  '/au/tablets/galaxy-tab-s10/buy/',
  '/au/smartphones/galaxy-z-flip6/buy/?modelCode=SM-F741BLBAATS',
  '/au/smartphones/galaxy-z-fold6/buy/?modelCode=SM-F956BLIFATS',
];

async function openPreqa2(context) {
  const page = await context.newPage();
  await page.goto('https://wds.samsung.com', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.addLocatorHandler(page.locator('[name="wmcNotice"]'), async (l) => {
    await l.locator('[name="close"]').click().catch(() => { });
  });
  const popupPromise = context.waitForEvent('page', { timeout: 20000 });
  await page.locator('.employees img[alt="login"]').click({ timeout: 15000 });
  const popup = await popupPromise;
  await popup.locator('#userNameInput').waitFor({ timeout: 20000 });
  await popup.locator('#userNameInput').fill(process.env.WDS_ID);
  await popup.locator('#passwordInput').fill(process.env.WDS_PASSWORD);
  await popup.locator('.submitMargin .submit').click();
  await popup.waitForEvent('close', { timeout: 30000 }).catch(() => popup.close().catch(() => { }));
  await page.locator('[name="wmcNotice"] [name="close"]').click({ timeout: 5000 }).catch(() => { });

  const aemPromise = context.waitForEvent('page', { timeout: 30000 });
  await page.evaluate(() => {
    if (typeof goLink === 'function') goLink('p6-preqa2');
  });
  const aem = await aemPromise;
  await aem.waitForLoadState('domcontentloaded');
  await aem.waitForTimeout(2000);
  // ensure not on login
  if (/AEM Sign In|login\.html/i.test(await aem.title()) || /login\.html/i.test(aem.url())) {
    throw new Error('Still on AEM login after WDS: ' + aem.url());
  }
  await page.close().catch(() => { });
  return aem;
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await openPreqa2(context);

  const profile = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data/AU.json'), 'utf8'));
  const params = new URLSearchParams({
    siteCode: 'au',
    storeWebDomain: 'https://stg2.shop.samsung.com',
    cart: 'https://stg2.shop.samsung.com/au/cart',
  });
  if (profile.storeDomains?.stg2) params.set('storeDomain', profile.storeDomains.stg2);
  if (profile.storeNewHybDomains?.stg2) params.set('storeNewHybDomain', profile.storeNewHybDomains.stg2);
  await page
    .goto(`https://p6-pre-qa2.samsung.com/aemapi/v6/storedomain/setdata?${params}`, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    })
    .catch(() => { });

  const results = [];
  for (const p of CANDIDATES) {
    const url = AEM + p;
    try {
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.waitForTimeout(6000);
      // dismiss cookies if any
      await page.locator('#truste-consent-button, button:has-text("Accept")').first().click({ timeout: 2000 }).catch(() => { });

      const info = await page.evaluate(() => {
        const trade = document.querySelector('#trade-in, [id="#tradeIn"], .trade-in-option');
        const yes = [...document.querySelectorAll('[an-la],[data-an-la]')].find((el) =>
          ((el.getAttribute('an-la') || '') + (el.getAttribute('data-an-la') || '')).toLowerCase().includes('trade-in:yes')
        );
        const htmlHas = /id=["']?#?trade-in["']|trade-in:yes/i.test(document.documentElement.innerHTML);
        let defaultModelCode = null;
        const next = document.querySelector('#__NEXT_DATA__');
        if (next) {
          try {
            const nd = JSON.parse(next.textContent || '{}');
            const walk = (o) => {
              if (!o || typeof o !== 'object') return;
              if (o.defaultModelCode && !defaultModelCode) defaultModelCode = o.defaultModelCode;
              for (const v of Object.values(o)) walk(v);
            };
            walk(nd);
          } catch { }
        }
        const visible = !!(trade && trade.getClientRects().length) || !!(yes && yes.getClientRects().length);
        return {
          title: document.title,
          url: location.href,
          hasNode: !!trade || !!yes || htmlHas,
          visible,
          defaultModelCode,
          loginWall: /AEM Sign In|login through WMC/i.test(document.title + document.body.innerText.slice(0, 200)),
        };
      });

      results.push({ path: p, status: res?.status(), ...info });
      console.log(
        info.loginWall ? 'LOGIN' : info.visible || info.hasNode ? 'YES' : 'no ',
        info.defaultModelCode || '-',
        p
      );
    } catch (e) {
      results.push({ path: p, error: e.message.slice(0, 120) });
      console.log('ERR', p, e.message.slice(0, 80));
    }
  }

  const hits = results.filter((r) => (r.visible || r.hasNode) && !r.loginWall);
  fs.writeFileSync(path.resolve(__dirname, '_au_pd_tradein_out.json'), JSON.stringify({ hits, results }, null, 2));
  console.log('\nHITS\n' + JSON.stringify(hits, null, 2));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

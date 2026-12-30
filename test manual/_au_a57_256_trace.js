const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const AEM = 'https://p6-pre-qa2.samsung.com';
const PAGES = [
  { name: 'A57-256-LILAC', url: '/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-256gb-sm-a576bzviats/buy/' },
  { name: 'A57-128-LILAC', url: '/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-128gb-sm-a576bzvoats/buy/' },
  { name: 'S26-ULTRA-OK', url: '/au/smartphones/galaxy-s26-ultra/buy/?modelCode=SM-S948BZKAATS' },
  { name: 'FLIP6-OK', url: '/au/smartphones/galaxy-z-flip6/buy/?modelCode=SM-F741BLBAATS' },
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

  const out = [];
  for (const p of PAGES) {
    const url = AEM + p.url;
    const netHits = [];
    const onResp = (resp) => {
      const u = resp.url();
      if (/trade|exchange|asurion|service/i.test(u)) {
        netHits.push({ status: resp.status(), url: u.slice(0, 220) });
      }
    };
    page.on('response', onResp);
    try {
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.waitForTimeout(9000);
      await page.locator('#truste-consent-button, button:has-text("Accept")').first().click({ timeout: 2000 }).catch(() => { });

      const info = await page.evaluate(() => {
        const trade = document.querySelector('#trade-in, [id="#tradeIn"], .trade-in-option, [id="#tradein"]');
        const yes = [...document.querySelectorAll('[an-la],[data-an-la]')].find((el) =>
          ((el.getAttribute('an-la') || '') + (el.getAttribute('data-an-la') || '')).toLowerCase().includes('trade-in:yes')
        );
        let defaultModelCode = null;
        let nextTrade = null;
        const next = document.querySelector('#__NEXT_DATA__');
        if (next) {
          try {
            const nd = JSON.parse(next.textContent || '{}');
            const walk = (o) => {
              if (!o || typeof o !== 'object') return;
              if (o.defaultModelCode && !defaultModelCode) defaultModelCode = o.defaultModelCode;
              for (const [k, v] of Object.entries(o)) {
                if (/trade/i.test(k) && nextTrade === null && (typeof v === 'boolean' || typeof v === 'string' || typeof v === 'number')) {
                  nextTrade = k + '=' + String(v).slice(0, 80);
                }
                walk(v);
              }
            };
            walk(nd);
          } catch { }
        }
        const html = document.documentElement.innerHTML;
        const htmlHits = [];
        for (const key of ['id="#tradeIn"', 'trade-in:yes', 'isTradeIn', '"tradeIn"', 'tradeInPromo', 'instantCredit', 'instant credit']) {
          const cnt = (html.match(new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')) || []).length;
          if (cnt) htmlHits.push(key + ' x' + cnt);
        }
        return {
          title: document.title.slice(0, 80),
          url: location.href.slice(0, 150),
          hasNode: !!(trade || yes),
          visible: !!((trade && trade.getClientRects().length) || (yes && yes.getClientRects().length)),
          defaultModelCode,
          nextTrade,
          htmlHits,
        };
      });
      out.push({ name: p.name, status: res?.status(), ...info, netHits });
      console.log('\n=====', p.name, res?.status());
      console.log(' visible:', info.visible, 'hasNode:', info.hasNode, 'model:', info.defaultModelCode);
      console.log(' nextTrade:', info.nextTrade);
      console.log(' htmlHits:', info.htmlHits.join(' | '));
      console.log(' net:', netHits.length);
      netHits.slice(0, 12).forEach((h) => console.log('   ', h.status, h.url));
    } catch (e) {
      console.log('ERR', p.name, e.message.slice(0, 100));
    }
    page.off('response', onResp);
  }

  fs.writeFileSync(path.resolve(__dirname, '_au_a57_256_trace_out.json'), JSON.stringify(out, null, 2));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

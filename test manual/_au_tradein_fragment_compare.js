const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const AEM = 'https://p6-pre-qa2.samsung.com';
const PAGES = [
  { name: 'A57-128 (user page)', url: '/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-128gb-sm-a576bzvoats/buy/' },
  { name: 'A57-256', url: '/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-256gb-sm-a576bzviats/buy/' },
  { name: 'S26-ULTRA (OK)', url: '/au/smartphones/galaxy-s26-ultra/buy/?modelCode=SM-S948BZKAATS' },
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
  await page.evaluate(() => { if (typeof goLink === 'function') goLink('p6-preqa2'); });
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
  await page.goto(`https://p6-pre-qa2.samsung.com/aemapi/v6/storedomain/setdata?${params}`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => { });

  for (const p of PAGES) {
    const url = AEM + p.url;
    const bodies = {};
    const recorder = async (resp) => {
      const u = resp.url();
      if (/commontradein|getTradeInSimpleInfo|filterDevices|getSimpleProductsInfo/i.test(u)) {
        try { bodies[u.split('?')[0].slice(-60) + (u.includes('commontradein') ? '.async' : '')] = await resp.text(); } catch { }
      }
    };
    page.on('response', recorder);
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.waitForTimeout(9000);
      await page.locator('#truste-consent-button, button:has-text("Accept")').first().click({ timeout: 2000 }).catch(() => { });

      console.log('\n\n############', p.name);
      for (const [k, v] of Object.entries(bodies)) {
        console.log('\n--- RESP:', k, 'len', v.length);
        if (/commontradein/.test(k)) {
          // print snippets around trade-in
          const idx = v.toLowerCase().indexOf('trade');
          console.log(v.slice(0, 1500).replace(/\s+/g, ' '));
        } else if (/filterDevices/.test(k)) {
          console.log(v.slice(0, 600).replace(/\s+/g, ' '));
        } else {
          console.log(v.slice(0, 400).replace(/\s+/g, ' '));
        }
      }

      // Inspect the page's server-rendered trade-in config flags
      const flags = await page.evaluate(() => {
        const html = document.documentElement.innerHTML;
        const res = {};
        for (const key of ['isTradeIn', 'tradeInPromo', 'tradeInYN', 'tradeIn', 'exchangeDevices']) {
          const positions = [];
          let i = html.indexOf(key);
          while (i >= 0 && positions.length < 3) {
            positions.push(html.slice(Math.max(0, i - 80), i + 100).replace(/\s+/g, ' '));
            i = html.indexOf(key, i + 1);
          }
          if (positions.length) res[key] = positions;
        }
        return res;
      });
      console.log('\nFLAGS:', JSON.stringify(flags, null, 2).slice(0, 2500));
    } catch (e) {
      console.log('ERR', p.name, e.message.slice(0, 100));
    }
    page.off('response', recorder);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

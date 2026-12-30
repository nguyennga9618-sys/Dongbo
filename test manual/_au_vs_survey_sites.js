const { chromium } = require('playwright');

const sites = [
  { code: 'au', url: 'https://p6-pre-qa2.samsung.com/au/' },
  { code: 'us', url: 'https://p6-pre-qa2.samsung.com/us/' },
  { code: 'it', url: 'https://p6-pre-qa2.samsung.com/it/' },
  { code: 'ae', url: 'https://p6-pre-qa2.samsung.com/ae/' },
  { code: 'sg', url: 'https://p6-pre-qa2.samsung.com/sg/' },
  { code: 'de', url: 'https://p6-pre-qa2.samsung.com/de/' },
];

(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
  });
  const out = {};

  for (const s of sites) {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();
    const scripts = [];
    page.on('response', (r) => {
      const u = r.url();
      if (/kampyle|medallia|nebula/i.test(u)) scripts.push(u.slice(0, 220));
    });
    try {
      await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(8000);
      const info = await page.evaluate(() => {
        const tags = [...document.querySelectorAll('script[src]')].map((x) => x.src).filter((u) =>
          /kampyle|medallia|nebula/i.test(u)
        );
        const inline = [...document.querySelectorAll('script:not([src])')]
          .map((x) => x.textContent || '')
          .filter((t) => /kampyle|medallia|nebula|MDigital|KAMPYLE/i.test(t))
          .map((t) => t.replace(/\s+/g, ' ').slice(0, 250));
        return {
          scriptSrc: tags.slice(0, 10),
          inlineHits: inline.slice(0, 5),
          hasKampyleCookie: document.cookie.includes('kampyle'),
          title: document.title,
        };
      });
      out[s.code] = { ...info, network: [...new Set(scripts)].slice(0, 15) };
    } catch (e) {
      out[s.code] = { error: String(e).slice(0, 200) };
    }
    await context.close();
  }

  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

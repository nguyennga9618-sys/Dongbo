const { request } = require('playwright');
(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 30000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36' },
    maxRedirects: 0,
  });
  const paths = [
    '/au/offer/extended-warranty/',
    '/au/offer/extended-warranty',
    '/au/offer/warranty/',
    '/au/offer/warranty-campaign/',
    '/au/offer/samsung-care-plus/',
    '/au/offer/samsung-care-plus/appliances/',
    '/au/offer/samsung-care-plus/mobile/',
    '/au/support/warranty/',
    '/au/warranty/',
    '/au/offer/ew/',
    '/au/campaigns/extended-warranty/',
  ];
  for (const host of ['https://p6-pre-qa2.samsung.com', 'https://www.samsung.com']) {
    for (const p of paths) {
      const url = host + p;
      const res = await ctx.get(url, { failOnStatusCode: false });
      const loc = res.headers()['location'];
      console.log(res.status(), url, loc || '');
    }
  }
  await ctx.dispose();
})();

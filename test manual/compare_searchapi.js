const { request } = require('playwright');
const skus = ['UA98U9000HWXXY', 'QA40Q5FAAWXXY', 'QA55QN1EHAWXXY', 'QA65LS03FAWXXY', 'QA65QN900FWXXY', 'UA43M60HAWXXY'];

(async () => {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, timeout: 60000 });
  for (const sku of skus) {
    const u = `https://searchapi-preqa.samsung.com/preqa2/v6/qa/b2c/product/finder/global?type=04010000&siteCode=au&start=1&num=10&onlyFilterInfoYN=N&searchValue=${encodeURIComponent(sku)}`;
    try {
      const r = await ctx.get(u);
      const j = await r.json();
      const list = j.response?.resultData?.productList || [];
      for (const p of list) {
        for (const m of p.modelList || []) {
          if (m.modelCode === sku) {
            console.log('SKU', sku);
            console.log(JSON.stringify({
              modelCode: m.modelCode,
              price: m.price,
              priceDisplay: m.priceDisplay,
              promotionPrice: m.promotionPrice,
              afterTaxPrice: m.afterTaxPrice,
              afterTaxPriceDisplay: m.afterTaxPriceDisplay,
              rrpPriceDisplay: m.rrpPriceDisplay,
              lowestWasPrice: m.lowestWasPrice,
              lowestWasPriceDisplay: m.lowestWasPriceDisplay,
              formattedPriceSave: m.formattedPriceSave,
            }, null, 1));
          }
        }
      }
    } catch (e) {
      console.log('ERR', sku, e.message);
    }
  }
  await ctx.dispose();
})();
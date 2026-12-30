const { request } = require('playwright');
const sku = 'SM-F976BZKDATS';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  const finder = await (
    await ctx.get(
      'https://searchapi.samsung.com/v6/front/b2c/product/finder/global?type=01010000&siteCode=au&start=1&num=100&sort=newest&onlyFilterInfoYN=N'
    )
  ).json();

  let parent = null;
  const findParent = (o) => {
    if (!o || typeof o !== 'object' || parent) return;
    if (Array.isArray(o)) return o.forEach(findParent);
    const has =
      Array.isArray(o.modelList) &&
      o.modelList.some((m) => (typeof m === 'string' ? m : m.modelCode) === sku);
    if (has) parent = o;
    Object.values(o).forEach(findParent);
  };
  findParent(finder);

  const model = (parent.modelList || []).find(
    (m) => (typeof m === 'string' ? m : m.modelCode) === sku
  );

  console.log(
    JSON.stringify(
      {
        sku,
        familyName: parent.fmyEngName,
        fmyMarketingName: parent.fmyMarketingName,
        familyId: parent.familyId,
        productGroupId: parent.productGroupId,
        categorySubTypeEngName: parent.categorySubTypeEngName,
        // Samsung model: SM-F976B is typically the base model code stem
        inferredBaseModel: sku.replace(/([A-Z]{2,3}ATS|[A-Z]{2,3}XSA)$/i, '').replace(/[A-Z]{2,3}$/i, '') || null,
        baseStem: 'SM-F976B',
        modelDetail:
          typeof model === 'object'
            ? {
              modelCode: model.modelCode,
              displayName: model.displayName || model.modelName,
              fmyMarketingName: model.fmyMarketingName,
              shopSKU: model.shopSKU || model.sku,
              memory: model.fmyChipList || model.memory,
            }
            : model,
        variantCount: (parent.modelList || []).length,
        variants: (parent.modelList || []).map((m) =>
          typeof m === 'string' ? m : m.modelCode
        ),
      },
      null,
      2
    )
  );
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

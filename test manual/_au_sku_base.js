const { request } = require('playwright');

const sku = 'SM-F976BZKDATS';

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 90000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0' },
  });
  const out = { sku };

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
      o.modelCode === sku ||
      (Array.isArray(o.modelList) &&
        o.modelList.some((m) => (typeof m === 'string' ? m : m.modelCode) === sku));
    if (has && (o.fmyEngName || o.familyId || o.grpName || o.categorySubTypeEngName)) {
      parent = o;
      return;
    }
    Object.values(o).forEach(findParent);
  };
  findParent(finder);

  if (parent) {
    out.fromFinder = {
      fmyEngName: parent.fmyEngName,
      familyId: parent.familyId || parent.fmyId,
      familyRecord: parent.familyRecord,
      grpName: parent.grpName || parent.groupName,
      categorySubTypeEngName: parent.categorySubTypeEngName,
      categorySubTypeCode: parent.categorySubTypeCode,
      modelCode: parent.modelCode,
      modelList: (parent.modelList || [])
        .slice(0, 30)
        .map((m) => (typeof m === 'string' ? m : m.modelCode || m)),
      keys: Object.keys(parent).slice(0, 50),
    };
  }

  const page = await (
    await ctx.get(
      `https://www.samsung.com/au/smartphones/galaxy-z-fold7/buy/?modelCode=${sku}`
    )
  ).text();

  const m = page.match(
    /<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s
  );
  if (m) {
    const nd = JSON.parse(m[1]);
    const s = JSON.stringify(nd);
    const pick = (re) => {
      const x = s.match(re);
      return x ? x[1] : null;
    };
    out.fromNext = {
      groupId: pick(/"groupId":"([^"]+)"/),
      familyId: pick(/"familyId":"([^"]+)"/) || pick(/"fmyId":"([^"]+)"/),
      baseModelCode: pick(/"baseModelCode":"([^"]+)"/),
      baseProduct: pick(/"baseProduct":"([^"]+)"/),
      baseCode: pick(/"baseCode":"([^"]+)"/),
      modelName: pick(/"modelName":"([^"]+)"/),
      displayName: pick(/"displayName":"([^"]+)"/),
      productName: pick(/"productName":"([^"]*Fold[^"]*)"/i),
    };
    // collect all base* fields near this sku
    const idx = s.indexOf(sku);
    if (idx >= 0) {
      const window = s.slice(Math.max(0, idx - 1500), idx + 1500);
      out.nearSku = {
        baseModelCode: (window.match(/"baseModelCode":"([^"]+)"/) || [])[1] || null,
        baseProduct: (window.match(/"baseProduct":"([^"]+)"/) || [])[1] || null,
        groupId: (window.match(/"groupId":"([^"]+)"/) || [])[1] || null,
        familyName: (window.match(/"familyName":"([^"]+)"/) || [])[1] || null,
        fmyEngName: (window.match(/"fmyEngName":"([^"]+)"/) || [])[1] || null,
        modelName: (window.match(/"modelName":"([^"]+)"/) || [])[1] || null,
      };
    }
  } else {
    out.nextErr = 'no __NEXT_DATA__';
    out.hasFold7 = /Galaxy Z Fold\s*7/i.test(page);
  }

  // also try shop hybris-style: not in BO, skip

  console.log(JSON.stringify(out, null, 2));
  await ctx.dispose();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

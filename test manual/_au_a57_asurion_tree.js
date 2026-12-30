const { request } = require('playwright');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SKUS = ['SM-A576BZVOATS', 'SM-S948BZKAATS', 'SM-F741BLBAATS'];
const OCC = 'https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au';
const COOKIE = 'https://stg2.shop.samsung.com/getcookie.html';

function summarize(node, depth = 0, acc = []) {
  if (!node || depth > 6) return acc;
  const code = node.code || node.product?.code || node.serviceProduct?.code;
  const name = node.name || node.product?.name || node.serviceProduct?.name;
  const type = node.type || node.itemType || node.nodeType;
  const children =
    node.serviceProductBranchGroup ||
    node.children ||
    node.products ||
    node.serviceProducts ||
    node.entries ||
    node.options ||
    [];
  const list = Array.isArray(children) ? children : children ? [children] : [];
  acc.push({
    depth,
    code,
    name: name?.toString?.()?.slice?.(0, 60),
    type,
    childCount: list.length,
    keys: Object.keys(node).slice(0, 20),
  });
  for (const c of list.slice(0, 30)) summarize(c, depth + 1, acc);
  return acc;
}

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });
  await ctx.get(COOKIE, { failOnStatusCode: false });

  for (const sku of SKUS) {
    const url = `${OCC}/servicesv2/externalService/${sku}?categoryCode=tradein&provider=ASURION`;
    const r = await ctx.get(url, { failOnStatusCode: false });
    const j = await r.json();
    const file = path.join(__dirname, `_au_asurion_${sku.replace(/[^A-Z0-9]/gi, '_')}.json`);
    fs.writeFileSync(file, JSON.stringify(j, null, 2));

    const branch = j.serviceProductBranchGroup;
    const summary = summarize(branch);
    const brands = summary.filter((x) => x.depth <= 2);
    console.log('\n====', sku, 'status', r.status());
    console.log('topKeys', Object.keys(j));
    console.log('branchKeys', branch ? Object.keys(branch) : null);
    console.log('summaryCount', summary.length);
    console.log('top', JSON.stringify(brands.slice(0, 25), null, 2));

    // look for empty children / errors
    const empty = summary.filter((x) => x.childCount === 0 && x.depth < 3);
    console.log(
      'leafOrEmptyDepth<3',
      empty.slice(0, 15).map((x) => `${x.code}|${x.name}|d${x.depth}`)
    );
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

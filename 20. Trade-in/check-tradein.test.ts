import path from 'path';
import { test } from 'fixtures';
import { allSites } from 'sites';

const title = 'Mark products that have a Trade-in service';

// Author: nga.nguyen@wisewires.com

for (const site of allSites) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.setTimeout(600000);

        test(site, { tag: `@${site}` }, async ({ products, hac }) => {
            for (const item of products) {
                const { hasTradeIn } = await hac.product.hasTradeInService(item.sku);
                console.log(site, item.sku, hasTradeIn);
                if (hasTradeIn) item.tradeIn = true;
            }
        });
    });
}

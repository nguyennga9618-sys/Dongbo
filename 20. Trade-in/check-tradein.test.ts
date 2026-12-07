import path from 'path';
import { test } from 'fixtures';
import { allSitesExclude } from 'sites';

const title = 'Mark products that have a Trade-in service';

// Author: nga.nguyen@wisewires.com

const excludedSites = ['BH', 'BH_AR', 'EG', 'IQ_AR', 'IQ_KU', 'JO', 'JO_AR', 'MA', 'OM', 'OM_AR', 'QA', 'QA_AR', 'RU', 'ZA'];

for (const site of allSitesExclude(...excludedSites)) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });

        test.setTimeout(600000);

        test(site, { tag: `@${site}` }, async ({ products, hac }) => {
            const prods = products.filter(item => item.canBuy);
            for (const item of prods) {
                const { hasTradeIn } = await hac.product.hasTradeInService(item.sku);
                console.log(site, item.sku, hasTradeIn);
                if (hasTradeIn) {
                    item.tradeIn = true;
                }
            }
        });
    });
}

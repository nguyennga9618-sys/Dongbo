import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSitesExclude } from 'sites';
import { writeFileSync } from 'fs';

const title = 'Verify the vouchers/coupons section when the voucher/coupon code max limit is exceeded.';

// Author: nga.nguyen@wisewires.com

for (const site of allSitesExclude('RU', 'US')) {
    test.describe(title, () => {
        test.use({ site });
        const dir = process.cwd();
        test.use({ workingDir: path.join(dir, 'tests', 'Data', site) });
        test.use({ product: product.any.canCheckout });
        test.setTimeout(360000);


        test(site, { tag: `@${site} ` }, async ({ env, hac }) => {
            const modules = await hac.promotions.findModulesAndRules('ca');
            console.log(JSON.stringify(modules, null, 2));
        });
    });
}
import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSites } from 'sites';

const title = '';

// Author: nga.nguyen@wisewires.com

for (const site of allSites) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(__dirname, '../../../Data', site) });
        test.use({ product: product.any.canCheckout });

        test.beforeEach(async ({ page, cart }) => {

        });

        test(site, { tag: `@${site}` }, async ({ context, page, cart, expects, capture }) => {
            const product = context.product!;


        });

        test.afterEach(async ({ page, cart }) => {

        });

    });
}
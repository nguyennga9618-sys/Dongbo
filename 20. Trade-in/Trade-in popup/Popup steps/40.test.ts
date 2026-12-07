import { test, expect } from 'fixtures';
import path from 'path';
import product from 'product';
import { allSitesExclude } from 'sites';

const title = 'Verify "Trade-in Device selection" popup on Cart page';

// Author: nga.nguyen@wisewires.com

const excludedSites = ['BH', 'BH_AR', 'EG', 'IQ_AR', 'IQ_KU', 'JO', 'JO_AR', 'MA', 'OM', 'OM_AR', 'QA', 'QA_AR', 'RU', 'ZA'];

for (const site of allSitesExclude(...excludedSites)) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.use({ product: product.any.tradeIn.canBuy });

        test.beforeEach(async ({ context, page, cart, capture }) => {
            // - Test data:
            // + Trade -in service is available for product
            const product = context.product!;

            // - Pre - condition:
            // + "Trade-in Device selection" popup is opened
            await page.goto(context.cartURL);
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);
            await expect(cart.cartItem(product.sku).addTradeInBtn).toBeVisible();
            await cart.cartItem(product.sku).addTradeInBtn.click();
            await expect(cart.tradeIn.modal).toBeVisible();
            await cart.tradeIn.process({}, { skipDeviceSelection: true });
            await capture('Trade-in Device popup is opened', cart.main);
        });

        test(site, { tag: `@${site}` }, async ({ context, page, cart, expects, capture }) => {

            // 1. Verify "Trade-in Device selection" popup
            await expect(cart.tradeIn.categories).not.toHaveCount(0);

            // 1. Trade -in popup Device selection shown as designed.
            //  Detail refer to https://confluence.secext.samsung.net/spaces/SEPOE/pages/710541599/20+Trade-in
            await expect(cart.tradeIn.modal).toMatchAriaSnapshot(expects.deviceSelection);
            await capture('Verify Trade -in popup Device selection');
        });
    });
}

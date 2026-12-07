import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSitesExclude } from 'sites';

const title = 'Verify "Trade-in Device conditions selection" popup on Cart page';

// Author: nga.nguyen@wisewires.com

const excludedSites = ['AU', 'BH', 'BH_AR', 'DE', 'EG', 'IQ_AR', 'IQ_KU', 'JO', 'JO_AR', 'MA', 'OM', 'OM_AR', 'QA', 'QA_AR', 'RU', 'ZA'];

for (const site of allSitesExclude(...excludedSites)) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.use({ product: product.any.tradeIn.canBuy });

        test.beforeEach(async ({ context, page, cart, capture }) => {
            const product = context.product!;
            // - Test data:
            //  + Trade-in service is available for product

            //  - Pre-condition:
            //  + Cart with eligible product
            //  + Trade-in Device conditions selection" popup is opened
            await page.goto(context.cartURL);
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);
            await expect(cart.cartItem(product.sku).addTradeInBtn).toBeVisible();
            await cart.cartItem(product.sku).addTradeInBtn.click();
            await expect(cart.tradeIn.modal).toBeVisible();
            await cart.tradeIn.process({}, { skipDeviceConditions: true });
            await capture('Trade-in Device popup is opened', cart.main);
        });

        test(site, { tag: `@${site}` }, async ({ cart, expects, capture }) => {

            // 1. Verify Trade-in Device conditions selection" popup
            await expect(cart.tradeIn.deviceConditions.getByRole('radio')).not.toHaveCount(0);

            // 1. Trade-in Device conditions selection Popup is shown correctly
            await expect(cart.tradeIn.modal).toMatchAriaSnapshot(expects.tradeInDeviceConditions);
            // Detail refer to https://confluence.secext.samsung.net/spaces/SEPOE/pages/710541599/20+Trade-in
        });
    })
}

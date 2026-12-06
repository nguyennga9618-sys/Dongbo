import { test, expect } from 'fixtures';
import path from 'path';
import product from 'product';
import { allSites } from 'sites';

const title = 'Verify Trade-in section layout on cart page by default';

// Author: nga.nguyen@wisewires.com

for (const site of allSites) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(__dirname, '../../../Data', site) });
        test.use({ product: product.any.tradeIn.canBuy });

        test.beforeEach(async ({ context, page, cart }) => {
            // - Test data:
            // + Trade-in service is available for product

            // '- Pre-condition:
            // + Cat with eligible product
        });

        test(site, { tag: `@${site}` }, async ({ context, page, cart, expects, capture }) => {
            const product = context.product!;

            // 1. Navigate to cart page
            await page.goto(context.cartURL);
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);

            // 2. Verify Trade-in section under product
            await expect(cart.cartItem(product.sku).tradeIn.section).toBeVisible();

            // 2. Trade -in section is shown correctly
            //  Detail refer on: https://confluence.secext.samsung.net/spaces/SEPOE/pages/710541599/20+Trade-in
            await expect(cart.cartItem(product.sku).tradeIn.section).toMatchAriaSnapshot(expects.tradeInSection.default);
            await capture('Verify Trade-in section layout on cart page by default', cart.main);
        });
    });
}
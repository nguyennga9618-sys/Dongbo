import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSitesExclude } from 'sites';

const title = 'Verify Add Trade-in successfully on cart page';

// Author: nga.nguyen@wisewires.com

const excludedSites = ['BH', 'BH_AR', 'EG', 'IQ_AR', 'IQ_KU', 'JO', 'JO_AR', 'MA', 'OM', 'OM_AR', 'QA', 'QA_AR', 'RU', 'TR', 'ZA'];

for (const site of allSitesExclude(...excludedSites)) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.use({ product: product.any.tradeIn.canBuy });

        test.beforeEach(async ({ context, page, cart, capture }) => {
            // - Test data:
            // + Trade-in service is available for product
            // - Pre-condition:
            // + Cart with eligible product

        });

        test(site, { tag: `@${site}` }, async ({ context, page, cart, expects, capture }) => {
            const product = context.product!;

            // 1. Navigate to Cart page
            await page.goto(context.cartURL);
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);
            await capture('Cart page', cart.main);

            // 2. Click Add Trade-in button
            await expect(cart.cartItem(product.sku).addTradeInBtn).toBeVisible();

            // 3. Complete all Trade-in popup flows and verify
            await cart.addTradeIn(product.sku);
            await capture('Trade-in added', cart.main);

            // 3. Trade-in is successfully added to cart.
            // - Trade-in section: Success message, Trade-in value, selected Trade-in device summary, Edit CTA and Remove CTA are shown correctly.
            // - RHS: Trade-in line with estimate price, total saving, total amount are shown correctly
            // Detail refer to: https://confluence.secext.samsung.net/spaces/SEPOE/pages/710541599/20+Trade-in
            await expect(cart.cartItem(product.sku).tradeIn.section).toMatchAriaSnapshot(expects.applyTradeInSuccessfully);
            await capture('Trade-in added', cart.main);
        });
    });
}

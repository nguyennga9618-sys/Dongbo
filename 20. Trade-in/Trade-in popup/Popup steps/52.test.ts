import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSites } from 'sites';

const title = 'Verify Edit Trade-in on cart page';

// Author: nga.nguyen@wisewires.com

for (const site of allSites) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(__dirname, '../../../Data', site) });
        test.use({ product: product.any.tradeIn.canBuy });

        test.beforeEach(async ({ context, page, cart, capture }) => {
            const product = context.product!;
            // - Test data:
            //  + Trade-in service is available for product

            //  - Pre-condition:
            //  + Cart with eligible product and Trade-in
            await page.goto(context.cartURL);
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);
            await capture('Cart page', cart.main);
            await expect(cart.cartItem(product.sku).addTradeInBtn).toBeVisible();
            await cart.addTradeIn(product.sku);
            await capture('Trade-in added', cart.main);
        });

        test(site, { tag: `@${site}` }, async ({ context, page, cart, capture }) => {
            const product = context.product!;

            // 1. Click Edit icon on Trade-in section
            await cart.cartItem(product.sku).tradeIn.editBtn.click();

            // 2. Complete all Trade-in popup flows with new values and verify

            // 2. Able to edit Trade-in
            // - Trade-in information is updated correctly with new value in Trade-in section and RHS
            // - The main product price's and total cart price is correctly shown
            await cart.tradeIn.imeiInput.fill('123456789012345');
            await expect(cart.tradeIn.imeiInput).toHaveClass(/error/);
            await capture('Trade In popup', cart.main);
        });
    });
}
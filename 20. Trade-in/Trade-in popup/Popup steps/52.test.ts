import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSitesExclude } from 'sites';

const title = 'Verify Edit Trade-in on cart page';

// Author: nga.nguyen@wisewires.com

const excludedSites = ['AU', 'BH', 'BH_AR', 'CL', 'CO', 'DK', 'EG', 'FI', 'HK', 'HK_EN', 'IN', 'IQ_AR', 'IQ_KU', 'JO', 'JO_AR',
    'JP', 'MA', 'NO', 'OM', 'OM_AR', 'PH', 'QA', 'QA_AR', 'RU', 'SE', 'SG', 'TR', 'UK', 'ZA'];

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
            //  + Cart with eligible product and Trade-in
            await page.goto(context.cartURL);
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);
            await capture('Cart page', cart.main);
            await expect(cart.cartItem(product.sku).addTradeInBtn).toBeVisible();
            await cart.addTradeIn(product.sku);
            await capture('Trade-in added', cart.main);
        });

        test(site, { tag: `@${site}` }, async ({ context, page, cart, expects, capture }) => {
            const product = context.product!;

            // 1. Click Edit icon on Trade-in section
            await cart.cartItem(product.sku).tradeIn.editBtn.click();

            // 2. Complete all Trade-in popup flows with new values and verify
            await cart.tradeIn.process(expects.newTradeInData);

            // 2. Able to edit Trade-in
            // - Trade-in information is updated correctly with new value in Trade-in section and RHS
            // - The main product price's and total cart price is correctly shown
            await expect(cart.cartItem(product.sku).tradeIn.section).toMatchAriaSnapshot(expects.applyNewTradeInSuccessfully);
            await capture('Trade In popup', cart.main);
        });
    });
}
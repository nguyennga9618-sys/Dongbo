import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSitesExclude } from 'sites';

const title = 'Verify Trade-in value is updated based on questionnaire answers on Cart page';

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

            // 1. Answer all the questions and see the Trade-in value
            await cart.tradeIn.process({ deviceConditions: 'first' }, { singleStep: true });
            await cart.tradeIn.nextBtn.click();
            await expect(cart.tradeIn.estimatedValue).toBeVisible();
            const estimatedValueOld = await cart.tradeIn.estimatedValue.innerHTML();
            await capture('Estimated value is displayed', cart.tradeIn.estimatedValue);

            // 2. Update the answer with a different value
            await cart.tradeIn.backBtn.click();
            await expect(cart.tradeIn.deviceConditions).not.toHaveCount(0);
            await cart.tradeIn.process({ deviceConditions: 'last' }, { singleStep: true });
            await cart.tradeIn.nextBtn.click();

            // 3. Verify estimated Trade-in value
            await expect(cart.tradeIn.estimatedValue).toBeVisible();

            // 3. Trade-in value is recalculated according to the selected answers.
            await expect(cart.tradeIn.estimatedValue).not.toHaveText(estimatedValueOld);
            await capture('Estimated value is updated', cart.tradeIn.estimatedValue);
        });
    })
}
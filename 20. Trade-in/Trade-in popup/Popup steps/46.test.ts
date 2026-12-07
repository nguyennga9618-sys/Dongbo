import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSitesExclude } from 'sites';

const title = 'Verify user can submit a valid IMEI/Serial number on Cart page';

// Author: nga.nguyen@wisewires.com

const excludedSites = ['AU', 'BH', 'BH_AR', 'CN', 'EG', 'IL', 'IQ_AR', 'IQ_KU', 'JO', 'JO_AR',
    'JP', 'MA', 'OM', 'OM_AR', 'QA', 'QA_AR', 'RU', 'SA', 'SA_EN', 'US', 'ZA'];

for (const site of allSitesExclude(...excludedSites)) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.use({ product: product.any.tradeIn.canBuy });

        test.beforeEach(async ({ context, page, cart, expects, capture }) => {
            const product = context.product!;
            // - Pre-condition:
            // + Cart with eligible product
            // + "Trade-in device IMEI" popup is opened
            await page.goto(context.cartURL);
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);
            await expect(cart.cartItem(product.sku).addTradeInBtn).toBeVisible();
            await cart.cartItem(product.sku).addTradeInBtn.click();
            await expect(cart.tradeIn.modal).toBeVisible();
            await cart.tradeIn.process({ category: expects.category }, { skipInputIMEI: true });
            await capture('Trade-in device IMEI popup is opened', cart.main);
        });

        test(site, { tag: `@${site}` }, async ({ cart, expects, capture }) => {

            // 1. Enter a valid 15-digit IMEI/Serial number and verify
            await cart.tradeIn.process({}, { singleStep: true });

            // 2. Success message is shown correctly in blue and user can proceed with the next steps
            //  Detail refer on https://confluence.secext.samsung.net/spaces/SEPOE/pages/710541599/20+Trade-in
            await expect(cart.tradeIn.imeiSuccessMessage).toBeVisible();
            await expect(cart.tradeIn.imeiSuccessMessage).toHaveText(expects.imeiSuccessMessage);
            await capture('Trade In popup', cart.main);
        });
    });
}

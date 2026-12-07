import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSitesExclude } from 'sites';

const title = 'Verify "Trade-in device IMEI" popup on Cart page';

// Author: nga.nguyen@wisewires.com

const excludedSites = ['AU', 'BH', 'BH_AR', 'CN', 'EG', 'IN', 'IL', 'IQ_AR', 'IQ_KU', 'JO', 'JO_AR',
    'MA', 'OM', 'OM_AR', 'QA', 'QA_AR', 'RU', 'SA', 'SA_EN', 'US', 'ZA'];

for (const site of allSitesExclude(...excludedSites)) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.use({ product: product.any.tradeIn.canBuy });

        test.beforeEach(async ({ context, page, cart, expects, capture }) => {
            const product = context.product!;
            // - Test data:
            // + Trade-in service is available for product
            // + Domain pointed to STG2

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

            // 1. Verify "Trade-in device IMEI" popup
            await expect(cart.tradeIn.imeiInput).toBeVisible();

            // 1. Trade-in Popup Device IMEI/Serial is shown as designed.
            //  Detail refer to https://confluence.secext.samsung.net/spaces/SEPOE/pages/710541599/20+Trade-in
            await expect(cart.tradeIn.modal).toMatchAriaSnapshot(expects.tradeInDeviceIMEI);
            await capture('Trade-in device IMEI popup is opened', cart.main);
        })
    })
}

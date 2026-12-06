import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSites } from 'sites';

const title = 'Verify IMEI/Serial validation in "Trade-in device IMEI" popup on Cart page';

// Author: nga.nguyen@wisewires.com

for (const site of allSites) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(__dirname, '../../../Data', site) });
        test.use({ product: product.any.tradeIn.canBuy });

        test.beforeEach(async ({ context, page, cart, capture }) => {
            const product = context.product!;
            // - Pre-condition:
            //  + Cart with eligible product
            //  + "Trade-in device IMEI" popup is opened
            await page.goto(context.cartURL);
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);
            await expect(cart.cartItem(product.sku).addTradeInBtn).toBeVisible();
            await cart.cartItem(product.sku).addTradeInBtn.click();
            await expect(cart.tradeIn.modal).toBeVisible();
            await cart.tradeIn.process({}, { skipIMEI: true });
            await capture('Trade-in device IMEI popup is opened', cart.main);
        });

        test(site, { tag: `@${site}` }, async ({ cart, capture }) => {
            // 1. Enter a invalid 15-digit IMEI/Serial number and verify
            await cart.tradeIn.imeiInput.fill('123456789012345');

            // 1. Error message is shown in Red.
            // Detail refer to: https://confluence.secext.samsung.net/spaces/SEPOE/pages/710541599/20+Trade-in
            await expect(cart.tradeIn.imeiInput).toHaveClass(/error/);
            await capture('Trade In popup', cart.main);
        });
    });
}
import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';

const title = 'AU guest OC survey check';

// Author: nga.nguyen@wisewires.com

test.use({ channel: 'chrome' });

for (const site of ['AU']) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ asRegistered: false });
        test.use({ product: product.any.canCheckout });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.setTimeout(15 * 60 * 1000);

        test(site, { tag: `@${site}` }, async ({ page, context, profile, cart, checkout, payment, orderConfirmation }) => {
            const product = context.product!;

            await page.goto(context.cartURL);
            await cart.waitForLoad();
            await cart.clearCart();
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);
            await cart.continueToCheckout();
            await checkout.waitForLoad();
            await checkout.continueToPayment();
            await payment.waitForLoad();
            await payment.payWith(profile.defaultPaymentMethod);

            await expect(page).toHaveURL(/orderConfirmation/i, { timeout: 120000 });
            console.log('OC URL', page.url());

            // wait past the usual 5s auto-popup window (+ buffer)
            const shown = await orderConfirmation.surveyPopup
                .waitFor({ state: 'visible', timeout: 20000 })
                .then(() => true, () => false);
            console.log('guest survey visible=', shown);

            // also log any survey/qualtrics iframes in DOM
            const iframes = await page.evaluate(() =>
                [...document.querySelectorAll('iframe')].map((f) => ({
                    title: f.title,
                    src: (f.src || '').slice(0, 180),
                    visible: !!(f.offsetWidth || f.offsetHeight),
                }))
            );
            console.log('iframes', JSON.stringify(iframes, null, 2));

            expect(shown, 'Guest AU should not show feedback survey popup').toBe(false);
        });
    });
}

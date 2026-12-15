import path from 'path';
import { test, expect } from 'fixtures';
import { completeOrder } from '../hac/orderFlow';

const title = 'Place order and complete in HAC';

for (const site of ['AU']) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ asRegistered: true });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.setTimeout(3 * 60 * 60 * 1000);

        test(site, { tag: `@${site}` }, async ({ page, context, cart, api, checkout, payment, orderConfirmation, hac }) => {
            // const price = await hac.price.addPrice('SM-S931BZKEATS', '500');
            const price = await hac.price.removePrice('8850620449823');
            console.log(price);
            // await page.goto(context.cartURL);
            // await cart.waitForLoad();
            // await cart.clearCart();
            // await api.addToCart('SM-S936BZKAATS');
            // await page.reload();
            // await cart.waitForLoad();
            // await cart.addSCP('SM-S936BZKAATS', 3);
            // await cart.continueToCheckout();
            // await checkout.waitForLoad();
            // await checkout.continueToPayment();
            // await payment.waitForLoad();
            // await payment.payWith(context.profile.defaultPaymentMethod);
            // await expect(page).toHaveURL(/orderConfirmation/i, { timeout: 120000 });
            // if (await orderConfirmation.surveyPopup.isVisible()) await orderConfirmation.ensureCloseSurveyPopup();

            // const orderNumber = (await orderConfirmation.orderNumber.innerText()).trim();
            // console.log(orderNumber);
            // await completeOrder(hac, page, 'AU261214-23644273');
        });
    });
}

import { test, expect } from 'fixtures';
import product from 'product';
import path from 'path';

// Author: nga.nguyen@wisewires.com

const title = 'Submit Brity then finish order later';
const orderNumber = 'AU261216-23647813';

for (const site of ['AU']) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ asRegistered: true });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.use({ product: product.any.canCheckout });
        // test.setTimeout(60 * 60 * 1000);

        test('Add SCP to cart', { tag: `@${site}` }, async ({ page, context, api, profile, cart, checkout, payment, hac }) => {
            const product = context.product!;

            await page.goto(context.cartURL);
            await cart.waitForLoad();
            await cart.clearCart();
            await api.addToCart('SM-A576BZVOATS');

            // await api.addToCart('SM-S931BDBFATS', 5);
            // await api.addToCart(product.sku, 5);
            // await api.addToCart('SM-S926BLBAATS', 2);
            await page.reload();
            await cart.waitForLoad();
            // await cart.applyCoupon('AUTO_A4248P');
            // await cart.addSCP('SM-S931BDBFATS', { hasText: /SMC-AU-MONTHLY-CAT-S/i });
            // await cart.addSCP('SM-S926BLBAATS', { hasText: /monthly/i });
            // await cart.continueToCheckout();
            // await checkout.continueToDelivery();
            // await checkout.waitForLoad();
            // await checkout.continueToPayment();
            // await payment.waitForLoad();
            // await payment.payWith(profile.defaultPaymentMethod);
        });
        // nganguyenww123@gmail.com 
        // Order number: AU261225-23697419
        // AUTO_AU_Percent_Discount_On_Cart_20261225155039_UUZ4

        // AU261217-23639754
        // AU261223-23688727
        // AU261224-23689235
        // AU261223-23683721
        // AU261225-23693778
        // AU261225-23697126
        // AU261225-23697419
        // Full Normal Brity (CreateDO + ship…)
        test(`push Brity ${site}`, { tag: `@${site}` }, async ({ page, hac }) => {
            const result = await hac.order.submitOrderToBrity(page, 'AU261225-23697419');
            console.log(result);
        });

        // List all Brity processes
        test(`list Brity processes ${site}`, { tag: `@${site}` }, async ({ page }) => {
            const res = await page.request.get('https://bwrpa.samsungsds.com:8777/asset/api/v1/objects/type/process', {
                headers: { 'Authorization': 'Bearer ' + process.env.BRITY_TOKEN },
            });
            expect(res.ok()).toBeTruthy();
            const processes: any[] = await res.json();
            console.log(`\n=== Total Brity processes: ${processes.length} ===\n`);
            for (const p of processes) {
                console.log(`- ${p.name} (id=${p.id})`);
            }
        });

        // Re-run later — log status; complete if WAITING_FOR_FINANCIAL
        test(`complete ${site}`, { tag: `@${site}` }, async ({ page, hac }) => {
            console.log('status before', await hac.order.getOrderStatus(''));
            const result = await hac.order.finishOrder(page, 'AU261225-23693778');
            console.log(result);
        });

        // SO → DO only (Normal_DO2_Process)
        test(`createDO ${site}`, { tag: `@${site}` }, async ({ page, hac }) => {
            const result = await hac.order.submitOrderToCreateDO(page, 'AU261224-23689235');
            console.log(result);
        });
    });
}

import path from 'path';
import { test, expect } from 'fixtures';

const title = 'Place AU Care+ eligible TV order';
const sku = 'QA43QN90DAWXXY';

// Author: nga.nguyen@wisewires.com

for (const site of ['AU']) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ asRegistered: true });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.setTimeout(3 * 60 * 60 * 1000);

        test(site, { tag: `@${site}` }, async ({ page, context, cart, api, checkout, payment, orderConfirmation, hac }) => {
            const stockLevels = await hac.stockLevel.getStockLevels(sku, site);
            for (const stockLevel of stockLevels) {
                await hac.stockLevel.setInStockStatus(sku, 'notSpecified', stockLevel.warehouse);
                await hac.stockLevel.setAvailable(sku, stockLevel.warehouse, Math.max(stockLevel.available || 0, 15));
            }

            // fixtures already hit getcookie on first goto; retry if STG HTTP2 flakes
            for (let attempt = 1; attempt <= 5; attempt++) {
                try {
                    (context as any).cookieRequested = false;
                    await page.goto(context.cartURL);
                    break;
                } catch (e: any) {
                    const msg = String(e?.message || e);
                    console.log('goto cart attempt', attempt, msg.slice(0, 120));
                    if (attempt === 5 || (!/HTTP2|closed|TIMEOUT|net::/i.test(msg))) throw e;
                    await page.waitForTimeout(2500 * attempt);
                }
            }
            await cart.waitForLoad();
            await cart.clearCart();
            await api.addToCart(sku);
            await page.reload();
            await cart.waitForLoad();
            await expect(cart, `cart has ${sku}`).containSKU(sku);

            // keep profile address (2000 / BARANGAROO) — mismatched town+postcode loops autofill forever
            await cart.continueToCheckout();
            await checkout.waitForLoad();
            await checkout.continueToDeliveryOptions();
            await checkout.waitForLoad();

            const dm = await api.getDeliveryInfo(context.profile.customerAddress.postalCode);
            const modes = dm?.deliveryGroups?.[0]?.deliveryModes || dm?.deliveryModes || [];
            console.log('modes', modes.map((m: any) => ({
                code: m.code,
                calendar: m.displayCalendar,
                dates: (m.availableDeliveryDates || []).length,
                active: m.active,
            })));

            // prefer non-calendar CE mode (e.g. au-CE-fixed-date-delivery) when calendar dates are empty
            const preferred =
                modes.find((m: any) => m.active && !m.clickAndCollect && m.displayCalendar === false) ||
                modes.find((m: any) => m.active && !m.clickAndCollect && (m.availableDeliveryDates || []).length) ||
                modes.find((m: any) => m.active && !m.clickAndCollect);
            const modeCode = preferred?.code;
            console.log('preferred mode', modeCode, 'calendar', preferred?.displayCalendar, 'dates', (preferred?.availableDeliveryDates || []).length);

            if (modeCode) {
                await checkout.delivery.selectDeliveryOption(1, modeCode);
                await checkout.waitForLoad();
            } else {
                await checkout.delivery.selectDeliveryOption(1, 1);
                await checkout.waitForLoad();
            }

            const consignment = checkout.delivery.consignment(1);
            if (await consignment.deliverySlotList.isVisible().catch(() => false)) {
                await checkout.delivery.selectDeliverySlot(1, 1);
                await checkout.waitForLoad();
            }
            const calendar = checkout.delivery.calendar;
            if (await calendar.isVisible().catch(() => false)) {
                if (!await calendar.applyBtn.isEnabled()) {
                    await calendar.datePicker.first().click();
                    if (await calendar.timeSlots.count()) await calendar.timeSlots.first().check({ force: true });
                }
                await calendar.applyBtn.click();
                await calendar.waitFor({ state: 'hidden' });
                await checkout.waitForLoad();
            }

            if (modeCode) {
                const endpoint = context.apiEndpoint;
                const put = await page.evaluate(async ({ endpoint, modeCode }) => {
                    const curr = JSON.parse(window.localStorage[`spartacus⚿⚿currency`] || '""');
                    const lang = JSON.parse(window.localStorage[`spartacus⚿⚿language`] || '""');
                    const res = await fetch(`${endpoint}/users/current/carts/current/deliverymode?deliveryModeId=${encodeURIComponent(modeCode)}&lang=${lang}&curr=${curr}`, {
                        method: 'PUT',
                        credentials: 'include',
                        headers: { accept: 'application/json' },
                    });
                    return { status: res.status, text: (await res.text()).slice(0, 400) };
                }, { endpoint, modeCode });
                console.log('PUT deliverymode', modeCode, put);
            }

            await checkout.continueToPayment();
            await expect(page.locator('app-payment-modes, app-payment-modes-us')).toBeVisible({ timeout: 60000 });
            await payment.payWith(context.profile.defaultPaymentMethod);
            await expect(page).toHaveURL(/orderConfirmation/i, { timeout: 180000 });
            if (await orderConfirmation.surveyPopup.isVisible()) await orderConfirmation.ensureCloseSurveyPopup();

            const orderNumber = (await orderConfirmation.orderNumber.innerText()).trim();
            console.log('ORDER', orderNumber, 'SKU', sku);
        });
    });
}

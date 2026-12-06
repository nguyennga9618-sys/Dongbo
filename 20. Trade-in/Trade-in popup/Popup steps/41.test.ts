import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSites } from 'sites';
import { testContext } from 'context';

const title = 'Verify able to select "Trade-in Device selection" on Cart page';

// Author: nga.nguyen@wisewires.com

for (const site of allSites) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(__dirname, '../../../Data', site) });
        test.use({ product: product.any.tradeIn.canBuy });

        test.beforeEach(async ({ context, page, cart, capture }) => {
            const product = context.product!;
            // - Pre-condition:
            // + Cart with eligible product
            // + "Trade-in Device selection" popup is opened
            await page.goto(context.cartURL);
            await cart.addToCart(product);
            await expect(cart).containSKU(product.sku);
            await expect(cart.cartItem(product.sku).addTradeInBtn).toBeVisible();
            await cart.cartItem(product.sku).addTradeInBtn.click();
            await expect(cart.tradeIn.modal).toBeVisible();
            if (await cart.tradeIn.nextBtn.isEnabled()) {
                await cart.tradeIn.acceptTermsAndConditions();
                await cart.tradeIn.nextBtn.click();
            }
            await capture('Trade-in Device popup is opened', cart.main);
        });

        test(site, { tag: `@${site}` }, async ({ cart, expects, capture }) => {

            // 1. Select a device type
            await cart.tradeIn.categories.first().click();
            const category = await cart.tradeIn.categories.first().locator('.box__label').innerText();

            // 2. Select a brand
            if (await cart.tradeIn.brands.first().isVisible()) {
                await cart.tradeIn.brands.first().click();
            }

            // 3. Select any Model and other options if have then verify
            if (await cart.tradeIn.models.first().isVisible()) {
                await cart.tradeIn.models.first().click();
            }
            await cart.tradeIn.process({}, { singleStep: true });

            // 3. The device/ brand/ model... are selected successfully and highlighted. The Estimated Trade-in value is shown
            const selected = cart.tradeIn.modal.locator('mat-expansion-panel').visible();
            const summary = await selected.evaluateAll(panels => panels.map(panel => {
                const input = panel.querySelector<HTMLInputElement>('input, textarea');
                return input ? input.value : (panel as HTMLElement).innerText;
            }));
            const price = await selected.last().evaluate((panel) => {
                const el = panel.querySelector('[class*="price"]');
                return el?.textContent;
            });
            await expect(cart.tradeIn.summary).toBeVisible();
            const text = `${category} | ${summary.join(' | ')} ${expects.estimatedTradein} ${price!}`;
            await expect(cart.tradeIn.summary).toContainText(text);
            await capture('Trade In popup');
        });
    })
}
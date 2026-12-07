import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { addExpect, isMissingExpect } from 'expect-file';
import { allSitesExclude } from 'sites';

const title = 'Verify able to select "Trade-in Device selection" on Cart page';

// Author: nga.nguyen@wisewires.com

const excludedSites = ['BH', 'BH_AR', 'EG', 'IQ_AR', 'IQ_KU', 'JO', 'JO_AR', 'MA', 'OM', 'OM_AR', 'QA', 'QA_AR', 'RU', 'ZA'];

for (const site of allSitesExclude(...excludedSites)) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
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
            await cart.tradeIn.process({}, { skipDeviceSelection: true });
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
                return el?.textContent.replace('-', '').trim();
            });
            const stored = expects.estimatedTradein;
            const summaryText = await cart.tradeIn.summary.evaluate(el =>
                (el.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim());
            const head = `${category} | ${summary.join(' | ')}`.replace(/\s+/g, ' ').trim();
            const at = summaryText.indexOf(head);
            const rest = (at >= 0 ? summaryText.slice(at + head.length) : '').trim();
            const phrase = isMissingExpect(stored) ? (price ? rest.split(price).join('{amount}') : rest) : stored;
            const estimated = phrase.replace('{amount}', price!);
            const text = `${category} | ${summary.join(' | ')}  ${estimated}`;
            if (isMissingExpect(stored) && phrase.includes('{amount}')) await addExpect(stored.file, stored.path, stored.site, phrase);
            await expect(cart.tradeIn.summary).toContainText(isMissingExpect(stored) ? estimated : text);
            await capture('Trade In popup');
        });
    })
}
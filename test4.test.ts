import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSitesExclude } from 'sites';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'fs';

const title = 'Verify the vouchers/coupons section when the voucher/coupon code max limit is exceeded.';

// Author: nga.nguyen@wisewires.com

for (const site of allSitesExclude('RU', 'US')) {
    test.describe(title, () => {
        test.use({ site });
        const dir = process.cwd();
        test.use
        test.use({ product: product.any.canCheckout });
        test.setTimeout(12000000);

        test(site, { tag: `@${site}` }, async ({ context, hac, page, cart, api, promotions }) => {
            const cookieDir = path.join(dir, 'tests', 'Data', site);
            const cookieFile = path.join(cookieDir, 'queue-cookie.json');
            try {
                const saved = JSON.parse(readFileSync(cookieFile, 'utf-8'));
                console.log('saved', saved);
                if (Array.isArray(saved) && saved.length) await context.addCookies(saved);
            } catch { }

            // 1. Go to cart page
            const defaultProduct = context.product!;
            await page.goto(context.cartURL);
            await cart.waitForLoad();
            const queueCookie = (await context.cookies()).find(
                c => c.name.startsWith('QueueITAccepted-') && c.domain.includes('samsung.com')
            );
            console.log('queueCookie', queueCookie);
            if (queueCookie) {
                mkdirSync(cookieDir, { recursive: true });
                writeFileSync(cookieFile, JSON.stringify([queueCookie], null, 2));
            }

            const outputDir = path.join(dir, 'tests', 'Data', 'UUA');
            mkdirSync(outputDir, { recursive: true });
            const outputPath = path.join(outputDir, `${site.toLowerCase()}_promotions.json`);
            const validPromotions: any[] = []; // hoặc khai báo theo type của promotion nếu có
            const indexes = promotions.map((p, idx) => (p.couponCode ? idx : -1)).filter(idx => idx !== -1);
            let count = 0;
            const limit = Number(await hac.config.get(`toko.voucher.apply.limit.${site.split('_')[0].toLowerCase()}`));
            console.log(limit)
            couponLoop: for (const index of indexes) {
                if (count > limit + 1) break;
                let prods = [promotions[index].product, promotions[index].product2, promotions[index].product3].filter(Boolean);
                await api.removeAllVouchers();
                await cart.clearCart();
                if (!prods.length) prods = [defaultProduct];
                for (const prod of prods) {
                    try {
                        if (await cart.cartItem(prod!.sku).section.first().isVisible()) continue;
                        await cart.addToCart(prod!);
                        await expect(cart).containSKU(prod!.sku);
                    } catch {
                        continue couponLoop;
                    }
                }
                await cart.applyCoupon(promotions[index].couponCode! || promotions[index].voucherCode!);
                if (await cart.rhs.applyErrorMessage.isVisible()) {
                    continue couponLoop;
                }
                try {
                    await expect(cart.rhs.applySuccessMessage).toBeVisible({ timeout: 8000 });
                } catch {
                    continue couponLoop;
                }

                const formattedPromo = {
                    ...promotions[index],
                    ...(promotions[index].product && typeof promotions[index].product === 'object' ? { product: promotions[index].product.sku } : {}),
                    ...(promotions[index].product2 && typeof promotions[index].product2 === 'object' ? { product2: promotions[index].product2.sku } : {}),
                    ...(promotions[index].product3 && typeof promotions[index].product3 === 'object' ? { product3: promotions[index].product3.sku } : {}),
                    canApply: true,
                };
                validPromotions.push(formattedPromo);
                writeFileSync(outputPath, JSON.stringify(validPromotions, null, 2));
                count++;
            }
        });
    });
}
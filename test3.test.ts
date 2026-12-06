import path from 'path';
import { test, expect } from 'fixtures';
import { allSitesExclude } from 'sites';

const title = 'Verify the vouchers/coupons section when the voucher/coupon code max limit is exceeded.';

// Author: nga.nguyen@wisewires.com

for (const site of allSitesExclude('RU', 'US')) {
    test.describe(title, () => {
        test.use({ site });
        const dir = process.cwd();
        test.use({ workingDir: path.join(dir, 'tests', 'Data', site) });
        test.setTimeout(360000);

        test(site, { tag: `@${site} ` }, async ({ env, promotions, hac }) => {
            const limit = Number(await hac.config.get(`toko.voucher.apply.limit.${site.split('_')[0].toLowerCase()}`));
            console.log('limit', limit);

            for (let i = 0; i > limit; i++) {
                const promotion = await hac.promotions.createOrderPercentageDiscountOnCart({
                    conditions: {
                        totalCart: 100 + i * 10,
                        couponCode: true
                    },
                    actions: { percentage: 10 + i * 2 },
                });
                console.log(promotion);
                const entry = {
                    type: 'Percentage discount on the cart',
                    actions: 'Percentage discount on cart',
                    promotionCode: promotion.code,
                    ...(promotion.couponCode ? { couponCode: promotion.couponCode } : {}),
                    ...(promotion.voucherCode ? { voucherCode: promotion.voucherCode } : {}),
                    percentage: promotion.percentage,
                    canApply: true
                } as Record<string, unknown>;
            }

        });
    });
}
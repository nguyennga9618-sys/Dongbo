import path from 'path';
import { test, expect } from 'fixtures';
import { allSitesExclude } from 'sites';
import { readFileSync } from 'fs';

const title = 'createOrderPercentageDiscountOnCart';

// Author: nga.nguyen@wisewires.com
const notVoucherCode = ['AE', 'AE_AR', 'AU', 'CL', 'CN', 'CO', 'IN', 'JP', 'KZ_KZ', 'KZ_RU', 'MX', 'PE', 'RU', 'SA', 'SA_EN', 'UA', 'US'];
const excludeSameSite = ['AE_AR', 'BE_FR', 'BH_AR', 'CA_FR', 'CH_FR', 'HK_EN', 'IQ_AR', 'JO_AR', 'KW_AR', 'KZ_KZ', 'OM_AR', 'QA_AR', 'SA_EN'];
const sites = ['CA', 'CN', 'CO', 'ES', 'FI', 'GR', 'HK', 'HU', 'ID', 'IL', 'IT', 'JO', 'MA', 'PH', 'RO', 'SA', 'SG', 'SK']
// for (const site of allSitesExclude(...excludeSameSite, ...notVoucherCode)) {
for (const site of ['AU']) {

    test.describe(title, () => {
        test.use({ site });
        const dir = process.cwd();
        test.use({ workingDir: path.join(dir, 'tests', 'Data', site) });
        test.setTimeout(360000);

        test(site, { tag: `@${site} ` }, async ({ env, promotions, hac }) => {
            // const coupon = await hac.promotions.createMultiCodeCoupon({ code: 'AMMXYVXQ', quantity: 1 });
            // console.log(coupon);

            const promotion = await hac.promotions.createProductFixedDiscountOnCart({
                startDate: new Date('2026-12-24'),
                endDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
                conditions: {
                    products: ['SM-S931BDBFATS'],
                    couponCode: true
                },
                actions: { discount: 15 }

            });
            console.log(promotion);
            const entry = {
                type: promotion.type,
                promotionCode: promotion.code,
                promoMessage: promotion.message,
                totalCart: promotion.totalCart,
                ...(promotion.couponCode ? { couponCode: promotion.couponCode } : {}),
                ...(promotion.voucherCode ? { voucherCode: promotion.voucherCode } : {}),
                percentage: promotion.percentage,
                ruleGroup: promotion.ruleGroup,
            } as any;
            // promotions.push(entry);
        });
        test(site + '1', { tag: `@${site} ` }, async ({ env, promotions, hac }) => {
            const coupon = await hac.promotions.createSingleCoupon({
                startDate: new Date('2026-12-23'),
                endDate: new Date('2026-12-24'),
            });
            console.log(coupon);
            const promotion = await hac.promotions.createOrderPercentageDiscountOnCart({
                startDate: new Date('2026-12-24'),
                endDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
                ruleGroup: 'exclusiveorderPromotionRuleGroup',
                conditions: {
                    totalCart: Math.floor(Math.random() * (40 - 10 + 1)) + 500,
                    couponCode: true
                },
                actions: { percentage: Math.floor(Math.random() * (40 - 10 + 1)) + 10, },
            });
            console.log(promotion);
            const entry = {
                type: promotion.type,
                promotionCode: promotion.code,
                promoMessage: promotion.message,
                totalCart: promotion.totalCart,
                ...(promotion.couponCode ? { couponCode: promotion.couponCode } : {}),
                ...(promotion.voucherCode ? { voucherCode: promotion.voucherCode } : {}),
                percentage: promotion.percentage,
                ruleGroup: promotion.ruleGroup,
            } as any;
            // promotions.push(entry);
        });
    });
}
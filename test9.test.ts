import path from 'path';
import { test, expect } from 'fixtures';
import { allSitesExclude } from 'sites';
import { readFileSync } from 'fs';
import account from 'account';
const title = 'createPersonalizedVoucherPromotion';

// Author: nga.nguyen@wisewires.com
const notVoucherCode = ['AE', 'AE_AR', 'AU', 'CL', 'CN', 'CO', 'IN', 'JP', 'KZ_KZ', 'KZ_RU', 'MX', 'PE', 'RU', 'SA', 'SA_EN', 'UA', 'US'];
const excludeSameSite = ['AE_AR', 'BE_FR', 'BH_AR', 'CA_FR', 'CH_FR', 'HK_EN', 'IQ_AR', 'JO_AR', 'KW_AR', 'KZ_KZ', 'OM_AR', 'QA_AR', 'SA_EN'];
const sites = ['CA', 'CN', 'CO', 'ES', 'FI', 'GR', 'HK', 'HU', 'ID', 'IL', 'IT', 'JO', 'MA', 'PH', 'RO', 'SA', 'SG', 'SK']
for (const site of sites) {

    test.describe(title, () => {
        test.use({ site });
        const dir = process.cwd();
        test.use({ workingDir: path.join(dir, 'tests', 'Data', site) });
        test.use({ account: account.any });
        test.setTimeout(360000);

        test(site, { tag: `@${site} ` }, async ({ context, promotions, hac }) => {
            const account = context.account;
            const promotion = await hac.promotions.createPersonalizedVoucherPromotion({
                email: account!.email,   // user A
                percentDiscountOnCart: {
                    conditions: { totalCart: 100 },           // không bắt buộc
                    actions: { percentage: 10 },
                },
            }); console.log(promotion);
            const entry = {
                type: promotion.type,
                promotionCode: promotion.code,
                promoMessage: promotion.message,
                totalCart: promotion.totalCart,
                ...(promotion.couponCode ? { couponCode: promotion.couponCode } : {}),
                ...(promotion.voucherCode ? { voucherCode: promotion.voucherCode } : {}),
                percentage: promotion.percentage,
                account: promotion.account,   // voucher owner (user A), read by 3.2.1.3.06
            } as any;
            promotions.push(entry);
        });
    });
}
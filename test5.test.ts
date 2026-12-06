import path from 'path';
import { test } from 'fixtures';
import { allSitesExclude } from 'sites';

const title = 'createOrderPercentageDiscountOnCart';

// Author: nga.nguyen@wisewires.com
const notVoucherCode = ['AE', 'AE_AR', 'AU', 'CL', 'CN', 'CO', 'IN', 'JP', 'KZ_KZ', 'KZ_RU', 'MX', 'PE', 'RU', 'SA', 'SA_EN', 'UA', 'US'];
const excludeSameSite = ['AE_AR', 'BE_FR', 'BH_AR', 'CA_FR', 'CH_FR', 'HK_EN', 'IQ_AR', 'JO_AR', 'KW_AR', 'KZ_KZ', 'OM_AR', 'QA_AR', 'SA_EN'];

// EPP (multistore) site per country: the promotion is created on this site's promotion group, so
// its voucher does not apply on the main site. Countries not listed pick one from HAC at run time.
const EPP_SITE: Record<string, string> = {
    CA: 'cal3epp',
    CN: 'cntestingepp',
    CO: 'test_co_epp',
    ES: 'prueba_acceso',
    FI: 'eppfi',
    GR: 'gr_testing',
    HK: 'samsungtest',
    HU: 'huepp_template_epp',
    ID: 'epp',
    IL: 'il_epp',
    IT: 'test_epp',
    JO: 'jo_test',
    MA: 'ma_samsung_employees',
    PH: 'test_epp_sa_email_ph',
    RO: 'testrav',
    SA: 'saepptest',
    SG: 'sg_test1',
    SK: 'skeppmultistore',
};

for (const site of allSitesExclude(...notVoucherCode, ...excludeSameSite)) {

    test.describe(title, () => {
        test.use({ site });
        const dir = process.cwd();
        test.use({ workingDir: path.join(dir, 'tests', 'Data', site) });
        test.setTimeout(360000);

        test(site, { tag: `@${site} ` }, async ({ promotions, hac }) => {
            const limit = 1;
            const country = site.split('_')[0];
            const mainGroup = `${country.toLowerCase()}PromotionGroup`;

            // Only sites with their own promotion group: one that shares the main site's group
            // would make the voucher valid on the main site too.
            const eppSites = (await hac.promotions.getMultistoreSites(country)).filter(s => s.promotionGroup != mainGroup);
            const wanted = EPP_SITE[country];
            const eppSite = wanted
                ? eppSites.find(s => s.uid == wanted)
                : eppSites.find(s => /test/i.test(s.uid)) || eppSites.find(s => /epp/i.test(`${s.uid} ${s.name}`)) || eppSites[0];
            test.skip(!eppSite, wanted ? `EPP site ${wanted} not found on HAC for ${site}` : `No EPP (multistore) site on HAC for ${site}`);
            console.log(`[${site}] EPP site ${eppSite!.uid} (${eppSite!.path}) -> ${eppSite!.promotionGroup}`);

            for (let i = 0; i < limit; i++) {
                const promotion = await hac.promotions.createOrderPercentageDiscountOnCart({
                    website: eppSite!.promotionGroup,
                    conditions: {
                        totalCart: Math.floor(Math.random() * (1000 - 500 + 1)) + 500,
                        voucherCode: true
                    },
                    actions: { percentage: Math.floor(Math.random() * (40 - 10 + 1)) + 10, },
                });
                console.log(promotion);
                const entry = {
                    type: promotion.type,
                    promotionCode: promotion.code,
                    promoMessage: promotion.message,
                    ...(promotion.couponCode ? { couponCode: promotion.couponCode } : {}),
                    ...(promotion.voucherCode ? { voucherCode: promotion.voucherCode } : {}),
                    percentage: promotion.percentage,
                    site: 'EPP',
                    eppSite: eppSite!.uid,
                } as any;
                promotions.push(entry);
            }
        });
    });
}

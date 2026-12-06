import path from 'path';
import { test, expect } from 'fixtures';
import { allSitesExclude } from 'sites';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';

const title = 'getPromotionGroupByWebsite';

// Author: nga.nguyen@wisewires.com

for (const site of allSitesExclude('AE_AR', 'BE_FR', 'BH_AR', 'CA_FR', 'CH_FR', 'HK_EN', 'IQ_AR', 'JO_AR', 'KW_AR', 'KZ_KZ', 'OM_AR', 'QA_AR', 'SA_EN',)) {

    test.describe(title, () => {
        test.use({ site });
        const dir = process.cwd();
        test.use({ workingDir: path.join(dir, 'tests', 'Data', site) });
        test.setTimeout(360000);

        test(site, { tag: `@${site} ` }, async ({ env, promotions, hac }) => {
            const baseSite = site.split('_')[0].toLowerCase(); // 'ae'
            const filePath = path.join(dir, 'tests', 'Data', site, `${site.toLowerCase()}_website.json`);
            const websites: string[] = JSON.parse(readFileSync(filePath, 'utf-8'));
            const otherWebsites = websites.filter(w => w.toLowerCase() !== baseSite);
            const firstOther = otherWebsites[0];
            const randomOther = otherWebsites[Math.floor(Math.random() * otherWebsites.length)];
            if (!randomOther) {
                throw new Error(`No other website found for ${site}`);
            }
            console.log('other website', randomOther);
            const promoGroup = await hac.promotions.getPromotionGroupByWebsite(firstOther);
            const outputDir = path.join(dir, 'tests', 'Data', site);
            mkdirSync(outputDir, { recursive: true });
            const outputPath = path.join(outputDir, `${site.toLowerCase()}_promoGroup.json`);
            writeFileSync(outputPath, JSON.stringify(promoGroup, null, 2));
        });
    });
}
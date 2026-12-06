import path from 'path';
import { test, expect } from 'fixtures';
import { allSitesExclude } from 'sites';
import { mkdirSync, writeFileSync } from 'fs';

const title = 'getWebsiteGroupByBaseSite';

// Author: nga.nguyen@wisewires.com

for (const site of allSitesExclude('AE_AR', 'BE_FR', 'BH_AR', 'CA_FR', 'CH_FR', 'HK_EN', 'IQ_AR', 'JO_AR', 'KW_AR', 'KZ_KZ', 'OM_AR', 'QA_AR', 'SA_EN',)) {
    test.describe(title, () => {
        test.use({ site });
        const dir = process.cwd();
        test.use({ workingDir: path.join(dir, 'tests', 'Data', site) });
        test.setTimeout(360000);

        test(site, { tag: `@${site} ` }, async ({ env, promotions, hac }) => {
            const website = await hac.promotions.getWebsitesByBaseSite(site.split('_')[0].toLowerCase());
            console.log('limit', website);
            const outputDir = path.join(dir, 'tests', 'Data', site);
            mkdirSync(outputDir, { recursive: true });
            const outputPath = path.join(outputDir, `${site.toLowerCase()}_website.json`);
            writeFileSync(outputPath, JSON.stringify(website, null, 2));
        });
    });
}
// Author: nga.nguyen@wisewires.com

import { test, expect } from 'fixtures';
import path from 'path';

for (const site of ['AU']) {
    test.describe('List Brity processes', () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.setTimeout(3 * 60 * 1000);

        test(`list all Brity processes on ${site}`, { tag: `@${site}` }, async ({ page, api }) => {
            const res = await page.request.get('https://bwrpa.samsungsds.com:8777/asset/api/v1/objects/type/process', {
                headers: { 'Authorization': 'Bearer ' + process.env.BRITY_TOKEN },
            });
            expect(res.ok()).toBeTruthy();
            const processes: any[] = await res.json();
            console.log(`\n=== Total Brity processes: ${processes.length} ===\n`);
            for (const p of processes) {
                console.log(`- ${p.name} (id=${p.id})`);
            }
        });
    });
}

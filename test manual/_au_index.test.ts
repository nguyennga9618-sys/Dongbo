import path from 'path';
import { test } from 'fixtures';

// Author: nga.nguyen@wisewires.com

test.use({ site: 'AU' });
test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', 'AU') });
test.setTimeout(3 * 60 * 1000);

test('read AU PF Buds price', async ({ page }) => {
    await page.goto('https://p6-pre-qa2.samsung.com/au/audio-sound/all-audio-sound/?galaxy-buds-fe');
    await page.waitForTimeout(8000);
    const text = await page.locator('body').innerText();
    const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
    const hits = lines.filter(line => /buds|\$|AUD|SM-R4/i.test(line));
    console.log(hits.slice(0, 80).join('\n'));
    console.log('URL ' + page.url());
});

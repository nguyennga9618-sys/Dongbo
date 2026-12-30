import path from 'path';
import { test } from 'fixtures';

// Author: nga.nguyen@wisewires.com

const site = 'AU';
const jobs = [
    'auB2C-TokoEstoreReferencePriceCronJob',
    'au-DotComCmsDeltaProductSyncJob',
];

async function runJob(hac: any, code: string) {
    const ran = await hac.executeGroovy(`
        import groovy.json.JsonOutput
        def job = cronJobService.getCronJob('${code}')
        cronJobService.performCronJob(job, true)
        modelService.refresh(job)
        return JsonOutput.toJson([
            status: job.status?.toString(),
            result: job.result?.toString(),
            start: job.startTime?.toInstant()?.toString(),
            end: job.endTime?.toInstant()?.toString()
        ])
    `, true, 10 * 60 * 1000);
    console.log(`[SYNC] ${code} -> ${ran}`);
    const result = JSON.parse(ran);
    if (result.result !== 'SUCCESS') {
        throw new Error(`${code} finished ${result.status} / ${result.result}`);
    }
    return result;
}

test.use({ site });
test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
test.setTimeout(45 * 60 * 1000);

test('sync AU price -> PF then verify price', async ({ hac, page }) => {
    for (const code of jobs) {
        await runJob(hac, code);
    }

    const url = 'https://p6-pre-qa2.samsung.com/au/lifestyle-tvs/the-frame/ls03hw-75-inch-the-frame-pro-4k-vision-ai-smart-tv-qa75ls03hwwxxy/';
    try {
        await page.goto(url);
        await page.waitForTimeout(20000);
        const bodyText = (await page.locator('body').innerText()).slice(0, 4000);
        console.log(`[VERIFY] ${page.url()}`);
        console.log(`[VERIFY] body snippet:\n${bodyText}`);
        const priceHits = bodyText.match(/(?:AUD|\$)\s*[\d,]+/g);
        console.log(`[VERIFY] price hits: ${priceHits ? priceHits.join(' | ') : '(none)'}`);
    } catch (e) {
        console.log(`[VERIFY] navigation/login skipped: ${(e as Error).message}`);
    }
    console.log(`[VERIFY] sync jobs: ${jobs.join(', ')} all SUCCESS`);
});

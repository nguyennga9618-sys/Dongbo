import path from 'path';
import { test } from 'fixtures';

// Author: nga.nguyen@wisewires.com

const jobCode = 'au-DotComCmsDeltaProductSyncJob';

test.use({ site: 'AU' });
test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', 'AU') });
test.setTimeout(12 * 60 * 1000);

test('sync AU PF after BO setup', async ({ hac }) => {
    const ran = await hac.executeGroovy(`
        import groovy.json.JsonOutput
        def job = cronJobService.getCronJob('${jobCode}')
        cronJobService.performCronJob(job, true)
        modelService.refresh(job)
        return JsonOutput.toJson([
            status: job.status?.toString(),
            result: job.result?.toString(),
            start: job.startTime?.toInstant()?.toString(),
            end: job.endTime?.toInstant()?.toString()
        ])
    `, true, 10 * 60 * 1000);
    console.log(ran);
    const result = JSON.parse(ran);
    if (result.result !== 'SUCCESS') {
        throw new Error(`${jobCode} finished ${result.status} / ${result.result}`);
    }
});

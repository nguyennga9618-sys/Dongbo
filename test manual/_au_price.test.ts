import path from 'path';
import { test } from 'fixtures';

// Author: nga.nguyen@wisewires.com

test.use({ site: 'AU' });
test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', 'AU') });
test.setTimeout(12 * 60 * 1000);

test('publish AU B2C reference price', async ({ hac }) => {
    // Activate the job first (it's inactive by default)
    const activated = await hac.executeGroovy(`
        import groovy.json.JsonOutput
        def job = cronJobService.getCronJob('auB2C-TokoEstoreReferencePriceCronJob')
        job.active = true
        modelService.save(job)
        modelService.refresh(job)
        return JsonOutput.toJson([active: job.active, status: job.status?.toString()])
    `, true);
    console.log('ACTIVATED ' + activated);

    const ran = await hac.executeGroovy(`
        import groovy.json.JsonOutput
        def job = cronJobService.getCronJob('auB2C-TokoEstoreReferencePriceCronJob')
        cronJobService.performCronJob(job, true)
        modelService.refresh(job)
        return JsonOutput.toJson([
            status: job.status?.toString(),
            result: job.result?.toString(),
            start: job.startTime?.toInstant()?.toString(),
            end: job.endTime?.toInstant()?.toString()
        ])
    `, true, 10 * 60 * 1000);
    console.log('AFTER ' + ran);
});

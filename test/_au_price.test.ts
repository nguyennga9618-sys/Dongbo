import path from 'path';
import { test } from 'fixtures';

// Author: nga.nguyen@wisewires.com

test.use({ site: 'AU' });
test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', 'AU') });
test.setTimeout(12 * 60 * 1000);

test('publish AU B2C reference price', async ({ hac }) => {
    const before = await hac.executeGroovy(`
        import groovy.json.JsonOutput
        def job = cronJobService.getCronJob('auB2C-TokoEstoreReferencePriceCronJob')
        modelService.refresh(job)
        def info = job.properties.findAll { k, v ->
            v != null && !(v instanceof Collection) && !(v instanceof Map)
        }.collect { k, v -> k.toString() + '=' + v.toString() }
        return JsonOutput.toJson([
            active: job.active,
            status: job.status?.toString(),
            info: info
        ])
    `, false);
    console.log('BEFORE ' + before);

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

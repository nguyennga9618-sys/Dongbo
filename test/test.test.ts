import path from 'path';
import { test, expect } from 'fixtures';
import { completeOrder } from '../hac/orderFlow';

const title = 'Place order and complete in HAC';

// Author: nga.nguyen@wisewires.com

for (const site of ['AU']) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.setTimeout(3 * 60 * 60 * 1000);

        test(site, { tag: `@${site}` }, async ({ page, context, pd, api, bc, cart, checkout, payment, orderConfirmation, hac }) => {
            const sku = 'SM-S936BZKAATS';
            const pdURL = 'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/';
            const bcURL = `https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=${sku}`;
            // await hac.runCronjob('au-tokoStockNotificationJob');
            // await hac.runCronjob('toko-abandonedCartJob');

            // const bcURL = `https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKEATS`;
            // let stockLevels = await hac.stockLevel.getStockLevels('RF48A4010B4/SA', site);
            // console.log(stockLevels);
            // for (const stockLevel of stockLevels) {
            //     await hac.stockLevel.setInStockStatus('RF48A4010B4/SA', 'notSpecified', stockLevel.warehouse);
            //     await hac.stockLevel.setAvailable('RF48A4010B4/SA', stockLevel.warehouse, 15);
            // }
            // let stockLevels = await hac.stockLevel.getStockLevels('QA32LS03CBWXXY', site);
            // console.log(stockLevels);
            // for (const stockLevel of stockLevels) {
            //     await hac.stockLevel.setInStockStatus('QA32LS03CBWXXY', 'notSpecified', stockLevel.warehouse);
            //     // await hac.stockLevel.setMaxPreOrder('QA32LS03CBWXXY', stockLevel.warehouse, 0);
            //     await hac.stockLevel.setAvailable('QA32LS03CBWXXY', stockLevel.warehouse, 15);
            // }
            // await hac.price.addPrice('QA65LS03FAWXXY', 1000);
            // await hac.price.addPrice('SM-A576BZVOATS', 1000);
            // await page.goto('https://p6-pre-qa2.samsung.com/au/lifestyle-tvs/the-frame/ls03f-65-inch-the-frame-4k-vision-ai-smart-tv-black-qa65ls03fawxxy/');
            await page.goto(context.homeURL);
            await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/tvs/qled-tv/qn90d-85-inch-neo-qled-4k-smart-tv-qa85qn90dawxxy/');
            // await api.addToCart('QA85QN90DAWXXY');
            // await page.reload();
            // await page.goto('https://p6-pre-qa2.samsung.com/au/lifestyle-tvs/the-frame/32ls03c-32-inch-the-frame-qled-smart-tv-black-qa32ls03cbwxxy/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/tvs/oled-tv/s85f-65-inch-oled-4k-vision-ai-smart-tv-qa65s85faexxy/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/watches/galaxy-watch-ultra-2025/buy/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKFATS');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKEATS');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKFATS');
            //  SM - R420NZKAASA


            // await page.goto('https://p6-pre-qa2.samsung.com/au/audio-sound/all-audio-sound/?galaxy-buds-fe');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/tvs/all-tvs/');

        });

        const jobCode = 'au-DotComCmsDeltaProductSyncJob';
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
    });
}

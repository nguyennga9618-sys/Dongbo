import path from 'path';
import { test, expect } from '../../../web/fixtures';
import product from '../../../web/product';

const title = 'Place order and complete in HAC';

// Author: nga.nguyen@wisewires.com

for (const site of ['AU']) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ product: product.any.canCheckout });
        test.use({ asRegistered: false });

        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.setTimeout(3 * 60 * 60 * 1000);

        test(site + 'hac', { tag: `@${site}` }, async ({ page, context, pd, api, bc, cart, checkout, payment, orderConfirmation, hac }) => {
            await page.goto(context.cartURL);
            // const data = await api.getCoupons();
            // const codes = (data.availableCoupons || data).map((c: any) => c.couponCode);
            await hac.config.setHideInVouchersPage(['Auto1235',
                'Auto1235',
                'AUTO_COUPON_I6ASWQ',
                'ISU202611SU',
                'OPS',
                'JESSICA',
                'AUTO_A4248P',
                'AUTO_COUPON_B5XH1D',
                'AUTO_IREDYV',
                'ANNABELLA_MEOMEO',
                'AUTO_COUPON_BJ1HZ0',
                'AUTO_COUPON_T5RXXD',
                'AUTO_COUPON_2A1BRV'], false);
            // console.log(codes);
            await page.waitForTimeout(5000);
        });

        test(site, { tag: `@${site}` }, async ({ page, context, pd, api, bc, cart, checkout, payment, orderConfirmation, hac }) => {
            const sku = 'SM-S936BZKAATS';
            const pdURL = 'https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/';
            const bcURL = `https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=${sku}`;
            // await page.goto(context.cartURL)
            // await page.goto(context.myVoucherURL) 2147483647
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKEATS');
            await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s26/buy/?modelCode=SM-S942BZDEATS')

            // await page.goto('https://p6-pre-qa2.samsung.com/au/lifestyle-tvs/the-frame/ls03f-55-inch-the-frame-4k-vision-ai-smart-tv-black-qa55ls03fawxxy/');
            // await page.goto(context.myOrdersURL);
            // await page.goto('https://p6-pre-qa2.samsung.com/au/lifestyle-tvs/the-frame/ls03f-65-inch-the-frame-4k-vision-ai-smart-tv-black-qa65ls03fawxxy/')
            // await page.goto('https://p6-pre-qa2.samsung.com/au/watches/galaxy-watch-ultra-2025/buy/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-128gb-sm-a576bzvoats/buy/')
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s26/buy/?modelCode=SM-S741BLGAATS')
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25-ultra/buy/?modelCode=SM-S938BAKEATS');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25-ultra/buy/?modelCode=SM-S938BAKAATS')
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-128gb-sm-a576bzvoats/buy/');
            // SM-L705FZB1XSA
            // await hac.runCronjob('au-tokoStockNotificationJob');
            // await hac.runCronjob('toko-abandonedCartJob');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKFATS');
            // const bcURL = `https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKEATS`;
            // await page.goto('https://p6-pre-qa2.samsung.com/jp/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/tvs/neo-qled-tv/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/all-smartphones/')
            // await page.goto('https://p6-pre-qa2.samsung.com/au/watches/galaxy-watch-ultra-2025/buy/');



            // let stockLevels = await hac.stockLevel.getStockLevels('SM-F741BLGAATS', site);
            // console.log(stockLevels);
            // for (const stockLevel of stockLevels) {
            //     await hac.stockLevel.setInStockStatus('SM-F741BLGAATS', 'notSpecified', stockLevel.warehouse);
            //     await hac.stockLevel.setMaxPreOrder('SM-F741BLGAATS', stockLevel.warehouse, 15);
            //     await hac.stockLevel.setAvailable('SM-F741BLGAATS', stockLevel.warehouse, 15);
            // }
            // await hac.price.addPrice('QA65LS03FAWXXY', 1000);
            // await hac.price.addPrice('SM-A576BZVOATS', 1000);
            // await page.goto('https://p6-pre-qa2.samsung.com/au/lifestyle-tvs/the-frame/ls03f-65-inch-the-frame-4k-vision-ai-smart-tv-black-qa65ls03fawxxy/');
            // await page.goto(context.cartURL);
            // await page.goto(pdURL);
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-a/galaxy-a57-5g-awesome-lilac-128gb-sm-a576bzvoats/buy/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/audio-sound/galaxy-buds/galaxy-buds3-fe-black-sm-r420nzkaasa/');
            // https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-a/galaxy-a27-5g-black-128gb-sm-a276bzkdats/buy/
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/tvs/qled-tv/qn90d-85-inch-neo-qled-4k-smart-tv-qa85qn90dawxxy/');
            // await api.addToCart('QA85QN90DAWXXY');
            // await page.reload();
            // await page.goto('https://p6-pre-qa2.samsung.com/au/lifestyle-tvs/the-frame/32ls03c-32-inch-the-frame-qled-smart-tv-black-qa32ls03cbwxxy/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/tvs/oled-tv/s85f-65-inch-oled-4k-vision-ai-smart-tv-qa65s85faexxy/');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKFATS');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKEATS');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-s25/buy/?modelCode=SM-S931BZKFATS');
            //  SM - R420NZKAASA
            // Order number: AU261216-23639547

            // await page.goto('https://p6-pre-qa2.samsung.com/au/audio-sound/all-audio-sound/?galaxy-buds-fe');
            // await page.goto('https://p6-pre-qa2.samsung.com/au/tvs/all-tvs/');

        });

        test('po' + site, { tag: `@${site}` }, async ({ page, context, pd, api, bc, cart, checkout, payment, orderConfirmation, hac }) => {

            const product = context.product!;

            await page.goto(context.cartURL);
            await cart.waitForLoad();
            await cart.clearCart();
            // await cart.addToCart(product);
            // await api.addToCart('SM-L705FZB1XSA');
            await api.addToCart('QA75QN90DAWXXY');
            // await api.addToCart('QA65QN90DAWXXY');
            // await api.addToCart('QA85QN90DAWXXY');
            // await api.addToCart('QA43QN90DAWXXY');
            await page.reload();
            await cart.continueToCheckout();
            await checkout.waitForLoad();
            await checkout.continueToDelivery();
        });

        const jobCode = 'au-DotComCmsDeltaProductSyncJob';

        test('sync AU PF after BOp' + site, async ({ hac }) => {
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

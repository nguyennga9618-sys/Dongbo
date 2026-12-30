import path from 'path';
import { test, expect } from '../../../web/fixtures';
import product from '../../../web/product';

const title = 'Place order and complete in HAC';
test.use({ channel: 'msedge' })

// Author: nga.nguyen@wisewires.com

for (const site of ['AU']) {
    test.describe(title, () => {
        test.use({ site });
        test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', site) });
        test.setTimeout(3 * 60 * 60 * 1000);

        test(site, { tag: `@${site}` }, async ({ page, context, pd, api, bc, cart, checkout, payment, orderConfirmation, hac }) => {
            // await page.goto('https://p6-pre-qa2.samsung.com/au/tvs/neo-qled-tv/');
            // await page.goto(context.homeURL);
            await hac.price.getPrice('SM-S942BZDEATS')
            // await hac.price.addPrice('SM-S942BZDEATS', 500);
            // await page.goto('https://p6-pre-qa2.samsung.com/au/smartphones/galaxy-a/');
            // let stockLevels = await hac.stockLevel.getStockLevels('SM-S721BZKAATS', site);
            // // await hac.price.addPrice('SM-S721BZKAATS', 1200, { type: 'RRP' });
            // console.log(stockLevels);
            // for (const stockLevel of stockLevels) {
            //     //     await hac.stockLevel.setInStockStatus('SM-S721BZKAATS', 'notSpecified', stockLevel.warehouse);
            //     await hac.stockLevel.setAvailable('SM-S721BZKAATS', 'WEC2', 100);
            //     //     // await hac.stockLevel.setMaxPreOrder('SM-S721BZKAATS', stockLevel.warehouse, 10);
            // }
        });
    });
}

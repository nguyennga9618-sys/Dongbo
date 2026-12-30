import path from 'path';
import { test } from 'fixtures';

// Author: user

test.use({ site: 'AU' });
test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', 'AU') });
test.setTimeout(10 * 60 * 1000);

test('show what enumerationService.getEnumerationValue returns', async ({ hac }) => {
    // Test 1: BENEFIT
    const benefit = await hac.executeGroovy(`
        def benefit = enumerationService.getEnumerationValue('ExternalServiceType', 'BENEFIT')
        [name: benefit?.name(), code: benefit?.code(), toString: benefit?.toString()]
    `, false);
    console.log('BENEFIT enum:', benefit);

    // Test 2: TRADE_IN
    const trade = await hac.executeGroovy(`
        def trade = enumerationService.getEnumerationValue('ExternalServiceType', 'TRADE_IN')
        [name: trade?.name(), code: trade?.code(), toString: trade?.toString()]
    `, false);
    console.log('TRADE_IN enum:', trade);

    // Test 3: INSURANCE
    const insurance = await hac.executeGroovy(`
        def insurance = enumerationService.getEnumerationValue('ExternalServiceType', 'INSURANCE')
        [name: insurance?.name(), code: insurance?.code(), toString: insurance?.toString()]
    `, false);
    console.log('INSURANCE enum:', insurance);
});

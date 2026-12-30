import path from 'path';
import { test } from 'fixtures';

// Author: user

test.use({ site: 'AU' });
test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', 'AU') });
test.setTimeout(10 * 60 * 1000);

test('dump ExternalServiceType enum values', async ({ hac }) => {
    const result = await hac.executeGroovy(`
        import com.samsung.toko.core.enums.ExternalServiceType
        def out = ExternalServiceType.values().collect { it.name() }
        out
    `, false);
    console.log('ExternalServiceType enum values:', result);
    // Parse manually
    const lines = result.split('\n');
    for (const line of lines) {
        console.log('  ' + line.trim());
    }
});

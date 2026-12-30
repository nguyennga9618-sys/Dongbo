import { test } from 'fixtures';

test.use({ site: 'AE' });

test('list HAC units', async ({ hac }) => {
    const result = await hac.executeGroovy(`
        import groovy.json.JsonOutput
        def units = flexibleSearchService.search('SELECT {pk} FROM {Unit}').result.collect { u ->
            [
                code    : u.code?.toString(),
                name    : u.name?.toString(),
                unitType: u.unitType?.toString()
            ]
        }.sort { it.code }
        JsonOutput.toJson(units)
    `, false);
    console.log(result);
});

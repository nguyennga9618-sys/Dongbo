import path from 'path';
import { test } from 'fixtures';

// Author: nga.nguyen@wisewires.com
// Usage: đổi sku bên dưới rồi chạy
// npx playwright test tests/_au_tradein_extsvc_set.test.ts --project=regression --reporter=line

const sku = 'SM-A576BZVOATS';
const serviceType = 'TRADE_IN'; // ExternalServiceType
const catalog = 'auProductCatalog'; // estore
const version = 'Online';

test.use({ site: 'AU' });
test.use({ workingDir: path.join(process.cwd(), 'tests', 'Data', 'AU') });
test.setTimeout(5 * 60 * 1000);

test(`set AU product externalServiceTypes ${serviceType}`, async ({ hac }) => {
    const ran = await hac.executeGroovy(`
        import groovy.json.JsonOutput
        import de.hybris.platform.core.PK
        import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

        def serviceType = '${serviceType}'
        def catalog = '${catalog}'
        def version = '${version}'
        def type = enumerationService.getEnumerationValue('ExternalServiceType', serviceType)
        def out = [sku: '${sku}', serviceType: serviceType, catalog: catalog, version: version, updated: []]

        def q = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code} = '${sku}'")
        q.setResultClassList([PK.class])
        flexibleSearchService.search(q).result.each { pk ->
            def p = modelService.get(pk)
            def cat = p.catalogVersion?.catalog?.id?.toString()
            def ver = p.catalogVersion?.version?.toString()
            if (cat != catalog || ver != version) return

            def types = new ArrayList(p.externalServiceTypes ?: [])
            def before = types.collect { it.code?.toString() }
            if (!types.any { it.code == serviceType }) types.add(type)
            p.externalServiceTypes = types
            modelService.save(p)
            modelService.refresh(p)
            out.updated << [
                pk: pk.toString(),
                catalog: cat,
                version: ver,
                before: before,
                after: (p.externalServiceTypes ?: []).collect { it.code?.toString() }
            ]
        }
        JsonOutput.toJson(out)
    `, true);
    console.log(ran);
    const result = JSON.parse(ran);
    if (!result.updated?.length) {
        throw new Error(`No ${catalog} ${version} rows updated for ${sku}`);
    }
});

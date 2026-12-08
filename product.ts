import HAC from './hac';

export type CatalogVersion = 'Online' | 'Staged';

export type Product = {
    pk: string;
    sku: string;
    name: string;
    catalog?: string;
    version?: string;
    currency?: string;
    price?: string;
    approvalStatus?: string;
};

export class ProductCollection {
    constructor(private readonly hac: HAC) { }

    private query(sku: string, { catalog, version }: { catalog?: string; version?: CatalogVersion } = {}) {
        const conditions = [`{p.code} = '${sku}'`];
        if (catalog) conditions.push(`{c.id} = '${catalog}'`);
        if (version) conditions.push(`{cv.version} = '${version}'`);
        return `SELECT {p.pk}, {p.code}, {p.name}, {c.id}, {cv.version} 
                FROM {Product AS p 
                JOIN CatalogVersion AS cv ON {p.catalogVersion} = {cv.pk} 
                JOIN Catalog AS c ON {cv.catalog} = {c.pk}}
                WHERE ${conditions.join(' AND ')}`;
    }

    async getProduct(sku: string, catalog?: string, version?: CatalogVersion): Promise<Product[]> {
        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            import groovy.json.JsonOutput
            def q = new FlexibleSearchQuery("""${this.query(sku, { catalog, version })}""")
            def rows = flexibleSearchService.search(q).result.collect {
                [
                    pk            : it.pk?.toString(),
                    sku           : it.code?.toString(),
                    name          : it.name?.toString(),
                    catalog       : it.catalogVersion?.catalog?.id?.toString(),
                    version       : it.catalogVersion?.version?.toString(),
                    approvalStatus: it.approvalStatus?.code?.toString()
                ]
            }
            JsonOutput.toJson(rows)
        `, true);
        return JSON.parse(result);
    }

    async getCatalog(site?: string) {
        const uid = (site || this.hac.context.site).split('_')[0].toLowerCase();
        if (!uid) throw new Error('[HAC] site is required');
        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            import groovy.json.JsonOutput

            def q = new FlexibleSearchQuery("""SELECT {pk} FROM {CMSSite} WHERE {uid} = '${uid}'""")
            def catalogs = flexibleSearchService.search(q).result.find()
            def row = {[
                        id: it?.id,
                        name: it?.name,
                        versions: it?.catalogVersions.collect { it?.version }
                    ]}
            JsonOutput.toJson([
                productCatalogs: (catalogs?.productCatalogs).collect(row),
                contentCatalogs: (catalogs?.contentCatalogs).collect(row)
            ])
        `, true);
        return JSON.parse(result);
    }
}
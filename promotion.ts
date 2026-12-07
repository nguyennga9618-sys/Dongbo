import HAC from './hac';
import { quote } from './promotion';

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
        const conditions = [`{p.code} = ${quote(sku, 'sku')}`];
        if (catalog) conditions.push(`{c.id} = ${quote(catalog, 'catalog')}`);
        if (version) conditions.push(`{cv.version} = ${quote(version, 'version')}`);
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
            def query = """${this.query(sku, { catalog, version })}"""
            def q = new FlexibleSearchQuery(query)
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

    /**
     * Hybris side of cart trade-in: AVAILABLE_SERVICE whose target code matches the pattern.
     * US/MY/UK use TRADEIN, ID uses T_EZTRADE, NZ uses T_PHONE. FlexibleSearch has no regex,
     * so each alternative becomes its own LIKE. Does not prove MSA has an offer.
     */
    async hasTradeInService(sku: string, {
        catalog,
        version = 'Online',
        service = /TRADEIN|T_EZTRADE|T_PHONE/,
    }: { catalog?: string; version?: CatalogVersion; service?: RegExp } = {}) {
        const tokens = service.source.split('|');
        if (!tokens.length || tokens.some(token => !/^[A-Za-z0-9._/-]+$/.test(token))) {
            throw new Error(`[HAC] Trade-in service pattern must be a simple alternation: ${service}`);
        }
        const serviceMatch = tokens.map(token => `{tp.code} LIKE '%${token}%'`).join(' OR ');
        const conditions = [
            `{p.code} = ${quote(sku, 'sku')}`,
            `{t.code} = 'AVAILABLE_SERVICE'`,
            `(${serviceMatch})`,
        ];
        if (catalog) conditions.push(`{c.id} = ${quote(catalog, 'catalog')}`);
        if (version) conditions.push(`{cv.version} = ${quote(version, 'version')}`);

        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            import groovy.json.JsonOutput
            def q = new FlexibleSearchQuery("""
                SELECT {c.id}, {cv.version}, {tp.code}
                FROM {
                    Product AS p
                    JOIN CatalogVersion AS cv ON {p.catalogVersion} = {cv.pk}
                    JOIN Catalog AS c ON {cv.catalog} = {c.pk}
                    JOIN ProductReference AS r ON {r.source} = {p.pk}
                    JOIN ProductReferenceTypeEnum AS t ON {r.referenceType} = {t.pk}
                    JOIN Product AS tp ON {r.target} = {tp.pk}
                }
                WHERE ${conditions.join(' AND ')}
            """.stripIndent())
            q.setResultClassList([String.class, String.class, String.class])
            def services = flexibleSearchService.search(q).result.collect {
                [catalog: it[0]?.toString(), version: it[1]?.toString(), service: it[2]?.toString()]
            }
            JsonOutput.toJson([
               sku: ${quote(sku, 'sku')},
               hasTradeIn: !services.isEmpty(),
               services: services
            ])
        `, false);
        return JSON.parse(result);
    }
}
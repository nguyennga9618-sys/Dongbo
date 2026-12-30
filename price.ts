
import HAC from './hac';
import { CatalogVersion } from './product';

type PriceType =
    | 'RRP'
    | 'SPECIAL'
    | 'PREMIUM'
    | 'RANGE_INCREMENT'
    | 'RANGE_MAX'
    | 'RANGE_MIN'
    | 'TOKEN'
    | (string & {});

type Unit = 'pieces' | 'Pieces (Old)' | 'Months';

export type PriceRowInfo = {
    pk?: string;
    price?: string;
    currency?: string;
    unit?: Unit;
    net?: boolean;
    minqtd?: number;
    type: PriceType;
    startDate?: string | Date | null;
    endDate?: string | Date | null;
    userGroup?: string;
};

export class PriceCollection {
    constructor(private readonly hac: HAC) { }

    private query(sku: string, { catalog, version }: { catalog?: string; version?: CatalogVersion } = {}) {
        const conditions = [`{p.code} = '${sku}'`];
        if (catalog) conditions.push(`{c.id} = '${catalog}'`);
        if (version) conditions.push(`{cv.version} = '${version}'`);
        return `SELECT {pr.pk}
                FROM {PriceRow AS pr
                JOIN Product AS p ON {pr.product} = {p.pk}
                JOIN CatalogVersion AS cv ON {p.catalogVersion} = {cv.pk}
                JOIN Catalog AS c ON {cv.catalog} = {c.pk}}
                WHERE ${conditions.join(' AND ')}
        `;
    }

    async getPrice(sku: string, catalog?: string, version?: CatalogVersion): Promise<PriceRowInfo[]> {
        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            import groovy.json.JsonOutput
            def q = new FlexibleSearchQuery('''${this.query(sku, { catalog, version })}''')
            def rows = flexibleSearchService.search(q).result.collect { pr ->
                [
                    pk       : pr.pk?.toString(),
                    price    : pr.price?.toString(),
                    currency : pr.currency?.isocode?.toString(),
                    unit     : pr.unit?.code?.toString(),
                    net      : pr.net as boolean,
                    minqtd   : pr.minqtd as int,
                    type     : pr.priceType?.code?.toString(),
                    startDate: pr.startTime?.toInstant()?.toString(),
                    endDate  : pr.endTime?.toInstant()?.toString(),
                    userGroup: pr.ug?.code?.toString()
                ]
            }
            JsonOutput.toJson(rows)
        `, true);
        console.log(JSON.parse(result));
        return JSON.parse(result);
    }

    /**
     * Call getPrice to get the pk, then call changePrice.
     * Currency defaults to the site profile when omitted.
     * Returns { updated, before, after }.
     */
    async changePrice(
        pk: string,
        newPrice: string | number,
        options: {
            currency?: string;
            unit?: string;
            net?: boolean;
            minqtd?: number;
            type?: PriceType;
            userGroup?: string | null;
            startDate?: string | Date | null;
            endDate?: string | Date | null;
        } = {}
    ) {
        const { currency = this.hac.context.profile.currencyCode, unit, net = false, minqtd = 1, type, userGroup, startDate, endDate } = options;
        const setCurrency = `priceRow.setCurrency(commonI18NService.getCurrency('${currency}'))`;
        const setUnit = unit ? `priceRow.setUnit(unitService.getUnitForCode('${unit}'))` : '';
        const setNet = `priceRow.setNet(${net})`;
        const setMinqtd = `priceRow.setMinqtd(${Number(minqtd)})`;
        const setType = type ? `priceRow.setPriceType(enumerationService.getEnumerationValue('PriceType', '${type}'))` : '';
        const setUg = userGroup == undefined ? '' : userGroup == null ? 'priceRow.setUg(null)' : `priceRow.setUg(enumerationService.getEnumerationValue('UserPriceGroup', '${userGroup}'))`;
        const setStart = startDate == undefined ? '' : startDate == null ? 'priceRow.setStartTime(null)' : `priceRow.setStartTime(new Date(${new Date(startDate).getTime()}L))`;
        const setEnd = endDate == undefined ? '' : endDate == null ? 'priceRow.setEndTime(null)' : `priceRow.setEndTime(new Date(${new Date(endDate).getTime()}L))`;

        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.core.PK
            import groovy.json.JsonOutput
            def priceRow = modelService.get(PK.parse('${pk}'))
            def before = [:]
            def after = [:]
            def updated = false
            if (priceRow) {
                before = [
                    pk       : priceRow.pk?.toString(),
                    price    : priceRow.price?.toString(),
                    currency : priceRow.currency?.isocode?.toString(),
                    unit     : priceRow.unit?.code?.toString(),
                    net      : priceRow.net as boolean,
                    minqtd   : priceRow.minqtd as int,
                    type     : priceRow.priceType?.code?.toString(),
                    startDate: priceRow.startTime?.toInstant()?.toString(),
                    endDate  : priceRow.endTime?.toInstant()?.toString(),
                    userGroup: priceRow.ug?.code?.toString()
                ]
                priceRow.setPrice(${Number(newPrice)}d)
                ${setCurrency}
                ${setUnit}
                ${setNet}
                ${setMinqtd}
                ${setType}
                ${setUg}
                ${setStart}
                ${setEnd}
                modelService.save(priceRow)
                updated = true
                after = [
                    pk       : priceRow.pk?.toString(),
                    price    : priceRow.price?.toString(),
                    currency : priceRow.currency?.isocode?.toString(),
                    unit     : priceRow.unit?.code?.toString(),
                    net      : priceRow.net as boolean,
                    minqtd   : priceRow.minqtd as int,
                    type     : priceRow.priceType?.code?.toString(),
                    startDate: priceRow.startTime?.toInstant()?.toString(),
                    endDate  : priceRow.endTime?.toInstant()?.toString(),
                    userGroup: priceRow.ug?.code?.toString()
                ]
            }
            JsonOutput.toJson([
                updated: updated,
                before : before,
                after  : after
            ])
        `, true);
        return JSON.parse(result);
    }

    /**
     * Call getPrice to get the pk, then call removePrice.
     * Returns { removed, data }.
     */
    async removePrice(pk: string) {
        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.core.PK
            import de.hybris.platform.europe1.model.PriceRowModel
            import groovy.json.JsonOutput
            def priceRow = modelService.get(PK.parse('${pk}'))
            def removed = false
            def data = [:]
            if (priceRow instanceof PriceRowModel) {
                data = [
                    pk       : priceRow.pk?.toString(),
                    sku      : priceRow.product?.code?.toString(),
                    catalog  : priceRow.product?.catalogVersion?.catalog?.id?.toString(),
                    version  : priceRow.product?.catalogVersion?.version?.toString(),
                    price    : priceRow.price?.toString(),
                    currency : priceRow.currency?.isocode?.toString(),
                    unit     : priceRow.unit?.code?.toString(),
                    net      : priceRow.net as boolean,
                    minqtd   : priceRow.minqtd as int,
                    type     : priceRow.priceType?.code?.toString(),
                    startDate: priceRow.startTime?.toInstant()?.toString(),
                    endDate  : priceRow.endTime?.toInstant()?.toString(),
                    userGroup: priceRow.ug?.code?.toString()
                ]
                modelService.remove(priceRow)
                removed = true
            }
            JsonOutput.toJson([
                removed: removed,
                data   : data
            ])
        `, true);
        return JSON.parse(result);
    }

    /**
     * Delete every PriceRow of one type (RRP, SPECIAL, ...). Other types stay.
     * Returns { removed, data }.
     */
    async removePriceByType(sku: string, catalog: string, version: CatalogVersion, type: PriceType) {
        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            import groovy.json.JsonOutput
            def q = new FlexibleSearchQuery('''${this.query(sku, { catalog, version })}''')
            def rows = flexibleSearchService.search(q).result.findAll {
                it.priceType?.code?.toString() == '${type}'
            }
            def data = rows.collect { priceRow ->
                def row = [
                    pk       : priceRow.pk?.toString(),
                    sku      : priceRow.product?.code?.toString(),
                    catalog  : priceRow.product?.catalogVersion?.catalog?.id?.toString(),
                    version  : priceRow.product?.catalogVersion?.version?.toString(),
                    price    : priceRow.price?.toString(),
                    currency : priceRow.currency?.isocode?.toString(),
                    unit     : priceRow.unit?.code?.toString(),
                    net      : priceRow.net as boolean,
                    minqtd   : priceRow.minqtd as int,
                    type     : priceRow.priceType?.code?.toString(),
                    startDate: priceRow.startTime?.toInstant()?.toString(),
                    endDate  : priceRow.endTime?.toInstant()?.toString(),
                    userGroup: priceRow.ug?.code?.toString()
                ]
                modelService.remove(priceRow)
                row
            }
            JsonOutput.toJson([
                removed: data.size(),
                data   : data
            ])
        `, true);
        return JSON.parse(result);
    }

    /**
     * Create a PriceRow for the SKU.
     * Currency defaults to the site profile when omitted.
     * Unit pieces, type RRP, net false, minqtd 1.
     * Returns { created, data }.
     */
    async addPrice(
        sku: string,
        price: string | number,
        options: {
            catalog?: string;
            version?: CatalogVersion;
            currency?: string;
            unit?: Unit;
            type?: PriceType;
            net?: boolean;
            minqtd?: number;
            userGroup?: string;
            startDate?: string | Date | null;
            endDate?: string | Date | null;
        } = {}
    ): Promise<{ created: boolean; data: PriceRowInfo | Record<string, never> }> {
        const getCatalog = await this.hac.product.getCatalog();
        const currencyCode = this.hac.context.profile.currencyCode;
        const { catalog, currency = currencyCode, unit = 'pieces', type = 'SPECIAL', net = false, minqtd = 1, userGroup, startDate, endDate, version = 'Online' } = options;
        const catalogId = getCatalog.productCatalogs.find((c: any) => catalog ? [c.id, c.name].includes(catalog) : /estore/i.test(c.id + c.name))?.id;
        const setUg = userGroup ? `priceRow.setUg(enumerationService.getEnumerationValue('UserPriceGroup', '${userGroup}'))` : '';
        const setStart = startDate ? `priceRow.setStartTime(new Date(${new Date(startDate).getTime()}L))` : 'priceRow.setStartTime(null)';
        const setEnd = endDate ? `priceRow.setEndTime(new Date(${new Date(endDate).getTime()}L))` : 'priceRow.setEndTime(null)';

        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.europe1.model.PriceRowModel
            import groovy.json.JsonOutput

            def cv = catalogVersionService.getCatalogVersion('${catalogId}', '${version}')
            def product = productService.getProductForCode(cv, '${sku}')
            def created = false
            def data = [:]
            if (product) {
                def priceRow = modelService.create(PriceRowModel.class)
                priceRow.setProduct(product)
                priceRow.setCurrency(commonI18NService.getCurrency('${currency}'))
                priceRow.setUnit(unitService.getUnitForCode('${unit}'))
                priceRow.setPrice(${Number(price)}d)
                priceRow.setPriceType(enumerationService.getEnumerationValue('PriceType', '${type}'))
                priceRow.setNet(${Boolean(net)})
                priceRow.setMinqtd(${Number(minqtd)})
                ${setUg}
                ${setStart}
                ${setEnd}
                modelService.save(priceRow)
                created = true
                data = [
                    pk       : priceRow.pk?.toString(),
                    sku      : product.code?.toString(),
                    catalogId  : cv?.catalog?.id?.toString(),
                    catalogName: cv?.catalog?.name?.toString(),
                    version  : cv?.version?.toString(),
                    price    : priceRow.price?.toString(),
                    currency : priceRow.currency?.isocode?.toString(),
                    unit     : priceRow.unit?.code?.toString(),
                    type     : priceRow.priceType?.code?.toString(),
                    net      : priceRow.net as boolean,
                    minqtd   : priceRow.minqtd as int,
                    userGroup: priceRow.ug?.code?.toString(),
                    startDate: priceRow.startTime?.toInstant()?.toString(),
                    endDate  : priceRow.endTime?.toInstant()?.toString()
                ]
            }
            JsonOutput.toJson([
                created: created,
                data   : data
            ])
        `, true);
        console.log(JSON.parse(result));
        return JSON.parse(result);
    }
}
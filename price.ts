
import HAC from './hac';
import { quote } from './promotion';

type CatalogVersion = 'Online' | 'Staged';

type PriceType =
    | 'PREMIUM'
    | 'RANGE_INCREMENT'
    | 'RANGE_MAX'
    | 'RANGE_MIN'
    | 'RRP'
    | 'SPECIAL'
    | 'TOKEN'
    | (string & {});

type currency =
    | 'USD'
    | 'EUR'
    | 'GBP'
    | 'AED'
    | 'JOD'
    | 'THB'
    | 'VND'
    | 'SGD'
    | 'MYR'
    | 'IDR'
    | 'PHP'
    | 'AUD'
    | 'KRW'
    | (string & {});

type Unit = 'pieces' | 'unit' | (string & {});

export type PriceRowInfo = {
    pk?: string;
    price?: string;
    currency?: currency;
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
        const conditions = [`{p.code} = ${quote(sku, 'sku')}`];
        if (catalog) conditions.push(`{c.id} = ${quote(catalog, 'catalog')}`);
        if (version) conditions.push(`{cv.version} = ${quote(version, 'version')}`);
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
                    userGroup: pr.ug?.uid?.toString()
                ]
            }
            JsonOutput.toJson(rows)
        `, true);
        return JSON.parse(result);
    }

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
        const { currency, unit, net = false, minqtd = 1, type, userGroup, startDate, endDate } = options;
        const setCurrency = currency ? `priceRow.setCurrency(commonI18NService.getCurrency(${quote(currency, 'currency')}))` : '';
        const setUnit = unit ? `priceRow.setUnit(productService.getUnitForCode(${quote(unit, 'unit')}))` : '';
        const setNet = net != undefined ? `priceRow.setNet(${net})` : '';
        const setMinqtd = minqtd != undefined ? `priceRow.setMinqtd(${Number(minqtd)})` : '';
        const setType = type ? `priceRow.setPriceType(enumerationService.getEnumerationValue('PriceType', ${quote(type, 'type')}))` : '';
        const setUg = userGroup ? `priceRow.setUg(userService.getUserGroupForUID(${quote(userGroup, 'userGroup')}))` : '';
        const setStart = startDate == undefined ? '' : startDate == null ? 'priceRow.setStartTime(null)' : `priceRow.setStartTime(new Date(${new Date(startDate).getTime()}L))`;
        const setEnd = endDate == undefined ? '' : endDate == null ? 'priceRow.setEndTime(null)' : `priceRow.setEndTime(new Date(${new Date(endDate).getTime()}L))`;

        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.core.PK
            import groovy.json.JsonOutput
            def priceRow = modelService.get(PK.parse(${quote(pk, 'pk')}))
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
                    userGroup: priceRow.ug?.uid?.toString()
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
                    userGroup: priceRow.ug?.uid?.toString()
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
     * Delete one PriceRow by pk.
     * Call getPrice(sku, catalog, version) first, then use the pk from that result.
     * Removes the row only when the pk is a PriceRow.
     * Returns { removed: boolean, data } for that row.
     */
    async removePrice(pk: string) {
        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.core.PK
            import de.hybris.platform.europe1.model.PriceRowModel
            import groovy.json.JsonOutput
            def item = modelService.get(PK.parse(${quote(pk, 'pk')}))
            def removed = false
            def data = [:]
            if (item instanceof PriceRowModel) {
                def priceRow = item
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
                    userGroup: priceRow.ug?.uid?.toString()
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
     * Delete every PriceRow of one price type.
     * Arguments: sku, catalog, version, and type (RRP, SPECIAL, ...).
     * Call getPrice first if you need to see which rows match before deleting.
     * Rows with a different price type are left in place.
     * Returns { removed: number, data: rows }.
     */
    async removePriceByType(sku: string, catalog: string, version: CatalogVersion, type: PriceType) {
        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            import groovy.json.JsonOutput
            def q = new FlexibleSearchQuery('''${this.query(sku, { catalog, version })}''')
            def rows = flexibleSearchService.search(q).result.findAll { pr ->
                pr.priceType?.code?.toString() == ${quote(type, 'type')}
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
                    userGroup: priceRow.ug?.uid?.toString()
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

    async addPrice(
        sku: string,
        price: string | number,
        currency: currency,
        catalog: string,
        version: CatalogVersion = 'Online',
        options: {
            unit?: Unit;
            type?: PriceType;
            net?: boolean;
            minqtd?: number;
            userGroup?: string;
            startDate?: string | Date | null;
            endDate?: string | Date | null;
        } = {}
    ): Promise<{ created: boolean; data: PriceRowInfo | Record<string, never> }> {
        const { unit = 'pieces', type = 'RRP', net = false, minqtd = 1, userGroup, startDate, endDate } = options;
        const setUg = userGroup ? `priceRow.setUg(userService.getUserGroupForUID(${quote(userGroup, 'userGroup')}))` : '';
        const setStart = startDate == null ? 'priceRow.setStartTime(null)' : startDate ? `priceRow.setStartTime(new Date(${new Date(startDate).getTime()}L))` : '';
        const setEnd = endDate == null ? 'priceRow.setEndTime(null)' : endDate ? `priceRow.setEndTime(new Date(${new Date(endDate).getTime()}L))` : '';

        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.europe1.model.PriceRowModel
            import groovy.json.JsonOutput

            def cv = catalogVersionService.getCatalogVersion(${quote(catalog, 'catalog')}, ${quote(version, 'version')})
            def product = productService.getProductForCode(cv, ${quote(sku, 'sku')})
            def created = false
            def data = [:]
            if (product) {
                def priceRow = modelService.create(PriceRowModel.class)
                priceRow.setProduct(product)
                priceRow.setCurrency(commonI18NService.getCurrency(${quote(currency, 'currency')}))
                priceRow.setUnit(unitService.getUnitForCode(${quote(unit, 'unit')}))
                priceRow.setPrice(${Number(price)})
                priceRow.setPriceType(enumerationService.getEnumerationValue('PriceType', ${quote(type, 'type')}))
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
                    catalog  : cv?.catalog?.id?.toString(),
                    version  : cv?.version?.toString(),
                    price    : priceRow.price?.toString(),
                    currency : priceRow.currency?.isocode?.toString(),
                    unit     : priceRow.unit?.code?.toString(),
                    type     : priceRow.priceType?.code?.toString(),
                    net      : priceRow.net as boolean,
                    minqtd   : priceRow.minqtd as int,
                    userGroup: priceRow.ug?.uid?.toString(),
                    startDate: priceRow.startTime?.toInstant()?.toString(),
                    endDate  : priceRow.endTime?.toInstant()?.toString()
                ]
            }
            JsonOutput.toJson([
                created: created,
                data   : data
            ])
        `, true);
        return JSON.parse(result);
    }
}
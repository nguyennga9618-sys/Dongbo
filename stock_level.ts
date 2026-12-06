import HAC from './hac';

export class StockLevelCollection {
    constructor(private readonly hac: HAC) { }

    private query(sku: string, warehouse?: string) {
        const conditions = [`{sl.productCode} = '${sku}'`];
        if (warehouse) conditions.push(`{w.code} = '${warehouse}'`);
        return `SELECT {sl.pk} FROM {StockLevel AS sl JOIN Warehouse AS w ON {sl.warehouse}={w.pk}}`
            + ` WHERE ${conditions.join(' AND ')}`;
    }

    async setAvailable(sku: string, warehouse: string, available: number): Promise<any[]> {
        if (!Number.isInteger(available) || available < 0) {
            throw new Error(`[HAC] available must be a non-negative integer, got ${available}`);
        }
        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            def q = new FlexibleSearchQuery("${this.query(sku, warehouse)}")
            def log = []
            flexibleSearchService.search(q).result.each {
                def before = it.available
                it.setAvailable(${available})
                modelService.save(it)
                modelService.refresh(it)
                log << [
                    pk: it.pk.toString(),
                    sku: it.productCode,
                    warehouse: it.warehouse?.code,
                    before: before,
                    available: it.available,
                    reserved: it.reserved,
                ]
            }
            return JsonOutput.toJson(log)
        `, true);
        return JSON.parse(result);
    }

    async getStockLevels(sku: string, site?: string): Promise<any[]> {
        const uid = site ? site.trim().toLowerCase() : '';
        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

            def site = "${uid}"
            def query = new FlexibleSearchQuery("${this.query(sku)}")
            def siteWarehouses = [] as Set
            def log = []
            if (site) {
                def baseSite = baseSiteService.getBaseSiteForUID(site)
                for (def store : baseSite?.stores ?: []) {
                    for (def wh : store?.warehouses ?: []) {
                        if (wh.code) {
                            siteWarehouses.add(wh.code)
                        }
                    }
                }
            }
            flexibleSearchService.search(query).result.each {
                def whCode = it.warehouse?.code
                if (!site || siteWarehouses.contains(whCode)) {
                    log << [
                        pk: it.pk.toString(),
                        sku: it.productCode,
                        warehouse: whCode,
                        available: it.available,
                        reserved: it.reserved,
                        inStockStatus: it.inStockStatus?.code,
                    ]
                }
            }
            return JsonOutput.toJson(log)
        `, true);
        return JSON.parse(result);
    }

    async setInStockStatus(
        sku: string,
        status: 'notSpecified' | 'inStock' | 'forceInStock' | 'forceOutOfStock',
        warehouse: string
    ): Promise<any[]> {

        const result = await this.hac.executeGroovy(`
                import groovy.json.JsonOutput
                import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
                import de.hybris.platform.basecommerce.enums.InStockStatus
    
                def enumVal = enumerationService.getEnumerationValue(InStockStatus._TYPECODE, "${status}")
                def q = new FlexibleSearchQuery("${this.query(sku, warehouse)}")
                def log = []
    
                flexibleSearchService.search(q).result.each {
                    def before = it.inStockStatus?.code
                    it.setInStockStatus(enumVal)
                    modelService.save(it)
                    modelService.refresh(it)
                    log << [
                        pk: it.pk.toString(),
                        sku: it.productCode,
                        warehouse: it.warehouse?.code,
                        before: before,
                        inStockStatus: it.inStockStatus?.code,
                    ]
                }
                return JsonOutput.toJson(log)
            `, true);
        return JSON.parse(result);
    }

    async checkForecastAndGscm(sku: string, site?: string): Promise<any> {
        const siteUid = site ? site.trim().toLowerCase() : '';

        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
    
            def targetSku = "${sku}"
            def siteUid = "${siteUid}"
            def siteWarehouses = [] as Set
            def pattern = /(?i).*(forecast|gscm|order|pre|back|sell|stock|qty|limit|max).*/
    
            if (siteUid) {
                def baseSite = baseSiteService.getBaseSiteForUID(siteUid)
                for (def store : baseSite?.stores ?: []) {
                    for (def wh : store.warehouses) {
                        if (wh.code) {
                            siteWarehouses.add(wh.code)
                        }
                    }
                }
            }
    
            def dumpAttrs = { model, typeCode ->
                def out = [:]
                def ct = typeService.getComposedTypeForCode(typeCode)
                for (def attr : typeService.getAttributeDescriptorsForType(ct)) {
                    def qName = attr.qualifier
                    if (qName ==~ pattern) {
                        try {
                            def val = modelService.getAttributeValue(model, qName)
                            if (val != null) {
                                if (val instanceof de.hybris.platform.core.model.ItemModel) {
                                    out[qName] = val.itemtype.toString() + ":" + val.pk.toString()
                                } else if (!(val instanceof Collection)) {
                                    out[qName] = val.toString()
                                }
                            }
                        } catch (Exception ignored) {
                        }
                    }
                }
                return out
            }
    
            def qStock = new FlexibleSearchQuery("SELECT {pk} FROM {StockLevel} WHERE {productCode} = ?sku")
            qStock.addQueryParameter("sku", targetSku)
    
            def stocks = []
            flexibleSearchService.search(qStock).result.each { sl ->
                def whCode = sl.warehouse?.code
                if (siteWarehouses.isEmpty() || siteWarehouses.contains(whCode)) {
                    stocks << [
                        pk: sl.pk.toString(),
                        warehouse: whCode,
                        available: sl.available,
                        reserved: sl.reserved,
                        attrs: dumpAttrs(sl, "StockLevel")
                    ]
                }
            }
    
            def qProd = new FlexibleSearchQuery("SELECT {pk} FROM {Product} WHERE {code} = ?sku")
            qProd.addQueryParameter("sku", targetSku)
    
            def products = flexibleSearchService.search(qProd).result.collect { p ->
                [
                    pk: p.pk.toString(),
                    itemtype: p.itemtype,
                    attrs: dumpAttrs(p, p.itemtype)
                ]
            }
    
            return JsonOutput.toJson([
                sku: targetSku,
                site: siteUid ?: null,
                stockLevels: stocks,
                products: products
            ])
        `, true);

        return JSON.parse(result);
    }

}

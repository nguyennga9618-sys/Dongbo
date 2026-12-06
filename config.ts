import HAC from './hac';
import { quote } from './promotion';

/** Toko config properties (`TokoConfigProperty`) through the HAC Groovy console. */
export class ConfigCollection {
    constructor(private readonly hac: HAC) { }

    /**
     * Sets a property in the DB row (when it exists) and in the running configuration, and returns
     * the previous DB value ('' when there is no row), so the caller can restore it.
     */
    async set(key: string, value: string): Promise<string> {
        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            def q = new FlexibleSearchQuery('SELECT {pk} FROM {TokoConfigProperty} WHERE {key} = ?k')
            q.addQueryParameter('k', ${quote(key, 'config key')})
            def p = flexibleSearchService.search(q).result.find()
            def prev = p?.value
            if (p && p.value != ${quote(value, 'config value')}) { p.value = ${quote(value, 'config value')}; modelService.save(p) }
            configurationService.configuration.setProperty(${quote(key, 'config key')}, ${quote(value, 'config value')})
            return prev ?: ''
        `);
        return result.trim();
    }

    async setHideInVouchersPage(codes: string[], value: boolean) {
        const codesLiteral = codes.map(c => quote(c.toLowerCase(), 'code')).join(',');
        const raw = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.interceptor.impl.InterceptorExecutionPolicy as P
            import de.hybris.platform.servicelayer.session.SessionExecutionBody
    
            codes = [${codesLiteral}] as Set
            results = [:]
            def skipValidation = [(P.DISABLED_INTERCEPTOR_TYPES): [P.InterceptorType.VALIDATE] as Set]
            def itemTypes = [
                [name: 'Voucher',          codeColumn: 'code'],
                [name: 'PromotionVoucher', codeColumn: 'voucherCode'],
                [name: 'AbstractCoupon',   codeColumn: 'couponId'],
            ]
            List findItems(Map itemType) {
                def query = 'SELECT {pk} FROM {' + itemType.name + '} WHERE LOWER({' + itemType.codeColumn + '}) IN (?codes)'
                return flexibleSearchService.search(query, [codes: codes.toList()]).result
            }
            def setHideFlag(item) {
                modelService.setAttributeValue(item, 'hideInVouchersPage', ${value})
                modelService.save(item)
                modelService.refresh(item)
                return modelService.getAttributeValue(item, 'hideInVouchersPage')
            }
            void processItemType(Map itemType) {
                def items = findItems(itemType)
                items.each { item ->
                    def code = modelService.getAttributeValue(item, itemType.codeColumn)?.toString()?.trim()?.toLowerCase()
                    try {
                        results[code] = setHideFlag(item)
                    } catch (error) {
                        modelService.detach(item)
                        results[code] = 'ERROR: ' + error.message?.split('\\n')[0]
                    }
                }
            }
            def session = new SessionExecutionBody() { void executeWithoutResult() { itemTypes.each(this.&processItemType)}}
            sessionService.executeInLocalViewWithParams(skipValidation, session)
            codes.each { results.putIfAbsent(it, 'NOT FOUND') }
            return JsonOutput.toJson(results)
        `);
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
    }

}

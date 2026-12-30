import HAC from './hac';

export type RuleVersion = {
    code: string;
    version: number;
    status: string;
    conditions: string;
    actions: string;
};

export type VoucherType = 'PromotionVoucher'
    | 'SerialVoucher'
    | 'EmailRestrictedSerialVoucher'
    | 'CampaignVoucher'
    | 'CRMIntegratedVoucher';

export type CouponType =
    | 'SingleCodeCoupon'
    | 'MultiCodeCoupon'
    | 'CustomerCoupon';

export type RuleRef = string | { code: string, version: number };

export type RuleGroup =
    | 'orderPromotionRuleGroup'
    | 'productPromotionRuleGroup'
    | 'exclusiveorderPromotionRuleGroup'
    | (string & {});

export type ActionType =
    | 'y_order_percentage_discount'
    | 'y_order_entry_percentage_discount'
    | 'y_order_entry_maximum_percentage_discount'
    | 'y_partner_order_entry_percentage_discount'
    | 'y_order_fixed_discount'
    | 'y_order_entry_fixed_discount'
    | 'y_partner_order_entry_fixed_discount'
    | 'y_partner_order_entry_rrp_fixed_discount'
    | 'y_order_bundle_product_fixed_discount'
    | 'y_order_buy_more_save_more_discount'
    | 'y_order_entry_fixed_price'
    | 'y_partner_order_entry_fixed_price'
    | 'y_target_bundle_price'
    | 'y_order_bundle_product_promotion_type'
    | 'y_stock_check_free_gift'
    | 'y_free_gift_based_on_stock_availability_and_priority'
    | 'y_quantity_based_free_gift'
    | 'y_free_gifts'
    | 'toko_delivery_services_fixed_discount'
    | 'toko_delivery_services_percentage_discount'
    | 'toko_deliveryMode_percentage_discount'
    | 'y_externalApplicationVoucher_definition'
    | 'y_external_service_order_entry_fixed_discount'
    | 'y_trade_in_offer_definition'
    | 'y_apply_voucher__discount'
    | 'y_subset_order_entry_fixed_discount'
    | (string & {});

export type LocaleCode =
    | 'en'
    | 'en_AE'
    | 'ar_AE'
    | 'en_JO'
    | 'ar_JO'
    | 'en_SG'
    | 'en_CA'
    | 'fr_CA'
    | 'hr_HR'
    | 'es_MX'
    | (string & {});

const SAFE = /^[A-Za-z0-9._/-]+$/;

export function quote(value: string, label: string) {
    if (!SAFE.test(value)) throw new Error(`[HAC] Unsafe ${label}: ${value}`);
    return `'${value}'`;
}

const FIND = `
    def find = { String ruleCode ->
        def q = new FlexibleSearchQuery('SELECT {pk} FROM {PromotionSourceRule} WHERE {code} = ?c')
        q.addQueryParameter('c', ruleCode)
        return flexibleSearchService.search(q).result.toList().sort { it.version }
    }
`;

const MODULE_BY_SITE: Record<string, string> = {
    bh: 'ae-promotions-module',
    om: 'ae-promotions-module',
    qa: 'ae-promotions-module',
    kw: 'ae-promotions-module',
    ca: 'promotions-module',
};

const UUID = 'java.util.UUID.randomUUID().toString()';

function groovyDate(value?: Date | string) {
    return value ? `new java.util.Date(${new Date(value).getTime()}L)` : 'null';
}

function groovyParam(type: string, value: string | number) {
    return `[uuid: ${UUID}, type: '${type}', value: ${value}]`;
}

function checkQuantity(quantity: number) {
    if (!Number.isInteger(quantity) || quantity < 1) {
        throw new Error(`[HAC] quantity must be a positive integer, got ${quantity}`);
    }
}

type PromoDates = { startDate?: Date | string; endDate?: Date | string };
type PromoCodeResult = { code?: string; codeToApply?: string };

export type PromoOptions = {
    code?: string;
    name?: string;
    website?: string;
    ruleGroup?: RuleGroup;
    module?: string;
    priority?: number;
    description?: string;
    startDate?: Date | string;
    endDate?: Date | string;
    message?: { text?: string | boolean; locales?: string[] };
    publish?: boolean;
    timeout?: number;
};

export type PromoConditions = {
    totalCart?: number;
    voucherCode?: string | boolean;
    voucherType?: 'single' | 'serial';
    couponCode?: string | boolean;
    couponType?: 'single' | 'multi';
};

export type PercentDiscountOptions = PromoOptions & {
    conditions?: PromoConditions;
    actions: { percentage: number };
};

export type ProductFixedDiscountOptions = PromoOptions & {
    catalog?: string,
    conditions: PromoConditions & {
        products: string[];
        quantity?: number;
    };
    actions: { discount: number };
};

export type PersonalizedVoucherOptions = {
    email: string;
    percentDiscountOnCart?: PercentDiscountOptions;
    productFixedDiscountOnCart?: ProductFixedDiscountOptions;
};

export class PromotionCollection {
    constructor(private readonly hac: HAC) { }

    async find(code: string): Promise<RuleVersion[]> {
        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            ${FIND}
            return JsonOutput.toJson(find(${quote(code, 'rule code')}).collect {
                [code: it.code, version: it.version, status: it.status?.code, conditions: it.conditions, actions: it.actions]
            })
        `, false);
        return JSON.parse(result);
    }

    private async withKieRetry<T>(fn: () => Promise<T>, maxRetries = 12, delayMs = 15000): Promise<T> {
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                return await fn();
            } catch (e: any) {
                const msg = String(e?.message || e);
                const swapping = msg.includes('Kie container swapping is in progress');
                if (!swapping || attempt === maxRetries) throw e;
                console.log(`Kie swapping, retry ${attempt}/${maxRetries} sau ${delayMs / 1000}s`);
                await new Promise(r => setTimeout(r, delayMs));
            }
        }
        throw new Error('unreachable');
    }

    async publish(rules: RuleRef[], module: string, timeout = 300000): Promise<RuleVersion[]> {
        const refs = rules.map(rule => typeof rule === 'string' ? { code: rule, version: null } : rule);
        const codes = refs.map(ref => quote(ref.code, 'rule code') && ref.code);
        const live = (await Promise.all(codes.map(code => this.find(code)))).flat()
            .filter(rule => rule.status === 'PUBLISHED')
            .map(rule => rule.code);

        if (live.length) {
            await this.withKieRetry(() => this.undeploy([...new Set(live)], module, timeout));
        }

        const requested = await this.withKieRetry(() => this.hac.executeGroovy(`
        import groovy.json.JsonSlurper
        import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
        ${FIND}
        def refs = new JsonSlurper().parseText('''${JSON.stringify(refs)}''')
        def result = ruleMaintenanceService.compileAndPublishRules(refs.collect { ref ->
            def versions = find(ref.code)
            def rule = ref.version == null ? versions.last() : versions.find { it.version == ref.version }
            if (rule == null) { throw new IllegalStateException("No \${ref.code} v\${ref.version}") }
            return rule
        }, ${quote(module, 'module')}, true)
        def problems = (result?.compilerResults ?: []).collect { c -> c.properties.findAll { k, v -> k in ['result', 'problems'] }.toString().take(300) }
        return groovy.json.JsonOutput.toJson([result: result?.result?.toString(), compiler: problems])
    `));

        console.log(`[HAC] Publish requested: ${requested}`);
        if (/"result":"(?!SUCCESS)/.test(requested)) throw new Error(`[HAC] Publish was not accepted: ${requested}`);

        return this.waitFor(codes, versions => versions.some(v => v.status === 'PUBLISHED'), timeout,
            `Rules did not reach PUBLISHED: ${codes.join(', ')}`);
    }

    async undeploy(codes: string[], module: string, timeout = 300000): Promise<RuleVersion[]> {
        const list = codes.map(code => quote(code, 'rule code')).join(', ');
        await this.hac.executeGroovy(`
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            ${FIND}
            [${list}].each { ruleMaintenanceService.undeployRules(find(it), ${quote(module, 'module')}) }
            return 'undeploy requested'
        `);
        return this.waitFor(codes, versions => versions.every(v => v.status !== 'PUBLISHED'), timeout,
            `Rules are still PUBLISHED: ${codes.join(', ')}`);
    }

    private async waitFor(codes: string[], done: (versions: RuleVersion[]) => boolean, timeout: number, error: string) {
        const deadline = Date.now() + timeout;
        while (true) {
            const rules = (await Promise.all(codes.map(code => this.find(code)))).flat();
            if (codes.every(code => done(rules.filter(r => r.code === code)))) {
                console.log('[HAC] ' + rules.map(r => `${r.code} v${r.version}=${r.status}`).join(', '));
                return rules;
            }
            if (Date.now() > deadline) throw new Error(`[HAC] ${error}`);
            console.log('[HAC] waiting for status ' + codes.join(', '));
            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }

    async findModulesAndRules(keyword: string): Promise<{
        modules: string[];
        rules: { code: string; version: number; status: string; website: string }[];
    }> {
        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            JsonOutput.toJson(flexibleSearchService.search('SELECT {pk} FROM {DroolsKIEModule}').result.collect { it.name }.sort())
        `, false);
        return JSON.parse(result);
    }

    randomCode(prefix: string): string {
        return `${prefix}_${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    }

    private siteCode(): string {
        return String(this.hac.context.site || '').split('_')[0].toLowerCase();
    }

    private currencyCode(): string {
        const currency = String(this.hac.context.profile?.currencyCode || '').trim();
        if (!currency) throw new Error(`Missing currencyCode in profile for site ${this.hac.context.site}`);
        return currency;
    }

    async createPromotionVoucher(options?: {
        code?: string;
        voucherCode?: string;
        totalRedeemable?: number;
        perCustomer?: number;
        startDate?: Date | string;
        endDate?: Date | string;
        email?: string;
    }) {
        const email = options?.email?.trim();
        if (email && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$/.test(email)) throw new Error(`[HAC] Unsafe email: ${email}`);
        const promoCode = options?.code?.trim() || this.randomCode('AUTO');
        const voucherCodeStr = options?.voucherCode?.trim() || promoCode;
        const totalRedeemable = options?.totalRedeemable ?? 100;
        const perCustomer = options?.perCustomer ?? 100;
        const currencyCode = this.currencyCode();

        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

            def promoCodeStr = ${quote(promoCode, 'promotion code')}
            def vCodeStr = ${quote(voucherCodeStr, 'voucher code')}
            def emailStr = ${email ? `'${email}'` : 'null'}
            def customer = null
            if (emailStr) {
                try { customer = userService.getUserForUID(emailStr) }
                catch (de.hybris.platform.servicelayer.exceptions.UnknownIdentifierException e) { throw new IllegalArgumentException('Customer not found: ' + emailStr) }
            }
            def voucher = flexibleSearchService.search(
                new FlexibleSearchQuery('SELECT {pk} FROM {PromotionVoucher} WHERE {code} = ?c').tap { addQueryParameter('c', promoCodeStr) }
            ).result.find { true }

            if (!voucher) {
                def curr = flexibleSearchService.search(
                    new FlexibleSearchQuery('SELECT {pk} FROM {Currency} WHERE {isocode} = ?iso').tap { addQueryParameter('iso', ${quote(currencyCode, 'currency')}) }
                ).result.find { true }

                def startVal = ${groovyDate(options?.startDate)}
                def endVal = ${groovyDate(options?.endDate)}

                voucher = modelService.create('PromotionVoucher').tap {
                    it.code = promoCodeStr
                    it.name = 'New Promotional Voucher'
                    if (it.metaClass.hasProperty(it, 'voucherCode')) it.voucherCode = vCodeStr
                    if (it.metaClass.hasProperty(it, 'discount')) it.discount = false
                    if (it.metaClass.hasProperty(it, 'value')) it.value = 0d
                    if (curr && it.metaClass.hasProperty(it, 'currency')) it.currency = curr
                    if (it.metaClass.hasProperty(it, 'redemptionQuantity')) it.redemptionQuantity = ${totalRedeemable}
                    if (it.metaClass.hasProperty(it, 'redemptionsPerCustomer')) it.redemptionsPerCustomer = ${perCustomer}
                    if (startVal && it.metaClass.hasProperty(it, 'startDate')) it.startDate = startVal
                    if (endVal && it.metaClass.hasProperty(it, 'endDate')) it.endDate = endVal
                }
                modelService.save(voucher)
                if (customer) {
                    modelService.save(modelService.create('UserRestriction').tap {
                        it.voucher = voucher
                        it.positive = true
                        it.users = [customer]
                        it.description = 'Only valid for users: ' + emailStr
                    })
                    modelService.refresh(voucher)
                }
            } else if (customer && !voucher.restrictions.any { it.itemtype == 'UserRestriction' && it.positive && it.users*.pk == [customer.pk] }) {
                throw new IllegalStateException('Voucher ' + promoCodeStr + ' already exists and is not restricted to ' + emailStr)
            }

            return JsonOutput.toJson([
                code: voucher.code,
                users: voucher.restrictions.findAll { it.itemtype == 'UserRestriction' && it.positive }.collectMany { it.users*.uid },
                voucherCode: voucher.metaClass.hasProperty(voucher, 'voucherCode') ? voucher.voucherCode : null,
                name: voucher.name,
                currencyCode: voucher.metaClass.hasProperty(voucher, 'currency') ? voucher.currency?.isocode : null,
                redemptionQuantity: voucher.metaClass.hasProperty(voucher, 'redemptionQuantity') ? voucher.redemptionQuantity : null,
                redemptionsPerCustomer: voucher.metaClass.hasProperty(voucher, 'redemptionsPerCustomer') ? voucher.redemptionsPerCustomer : null,
                startDate: voucher.metaClass.hasProperty(voucher, 'startDate') ? voucher.startDate?.toString() : null,
                endDate: voucher.metaClass.hasProperty(voucher, 'endDate') ? voucher.endDate?.toString() : null
            ])
        `);

        return JSON.parse(result);
    }

    async createSingleCoupon(options?: {
        code?: string;
        maxRedemptionsPerCustomer?: number;
        maxTotalRedemptions?: number;
        startDate?: Date | string;
        endDate?: Date | string;
        active?: boolean;
        hideInVouchersPage?: boolean;
    }) {
        const couponCode = options?.code?.trim() || this.randomCode('AUTO');
        const maxRedemptionsPerCustomer = options?.maxRedemptionsPerCustomer ?? 1;
        const maxTotalRedemptions = options?.maxTotalRedemptions ?? 100;
        const active = options?.active ?? true;
        const hideInVouchersPage = options?.hideInVouchersPage ?? false;
        // Hybris validation rejects past end dates: bump 1 minute into the future when needed
        let endDate = options?.endDate as Date | string | undefined;
        if (endDate && new Date(endDate).getTime() <= Date.now()) endDate = new Date(Date.now() + 60 * 1000);
        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

            def codeStr = ${quote(couponCode, 'coupon code')}
            def isActive = ${Boolean(active)}
            def hideFlag = ${Boolean(hideInVouchersPage)}
            def coupon = flexibleSearchService.search(
                new FlexibleSearchQuery('SELECT {pk} FROM {SingleCodeCoupon} WHERE {couponId} = ?id').tap { addQueryParameter('id', codeStr) }
            ).result.find { true }

            if (!coupon) {
                def startVal = ${groovyDate(options?.startDate)}
                def endVal = ${groovyDate(endDate)}

                coupon = modelService.create('SingleCodeCoupon').tap {
                    couponId = codeStr
                    name = 'Single Coupon'
                    try {
                        it.active = isActive
                    } catch (ignored) {
                        modelService.setAttributeValue(it, 'active', isActive)
                    }
                    modelService.setAttributeValue(it,'maxRedemptionsPerCustomer',${maxRedemptionsPerCustomer})
                    modelService.setAttributeValue(it,'maxTotalRedemptions', ${maxTotalRedemptions})
                    if (startVal) modelService.setAttributeValue(it, 'startDate', startVal)
                    if (endVal) modelService.setAttributeValue(it, 'endDate', endVal)
                    modelService.setAttributeValue(it, 'hideInVouchersPage', hideFlag)
                }
                modelService.save(coupon)
            }

            return JsonOutput.toJson([
                couponId: coupon.couponId,
                name: coupon.name,
                active: coupon.metaClass.hasProperty(coupon, 'active') ? coupon.active : null,
                hideInVouchersPage: coupon.metaClass.hasProperty(coupon, 'hideInVouchersPage') ? coupon.hideInVouchersPage : null,
                maxRedemptionsPerCustomer: coupon.metaClass.hasProperty(coupon, 'maxRedemptionsPerCustomer') ? coupon.maxRedemptionsPerCustomer : null,
                maxTotalRedemptions: coupon.metaClass.hasProperty(coupon, 'maxTotalRedemptions') ? coupon.maxTotalRedemptions : null,
                startDate: coupon.metaClass.hasProperty(coupon, 'startDate') ? coupon.startDate?.toString() : null,
                endDate: coupon.metaClass.hasProperty(coupon, 'endDate') ? coupon.endDate?.toString() : null
            ])
        `);

        return JSON.parse(result);
    }

    async createSerialVoucher(options?: {
        code?: string;
        quantity?: number;
    }): Promise<{ code: string; codes: string[] }> {
        const code = options?.code?.trim();
        const quantity = options?.quantity ?? 1;
        checkQuantity(quantity);
        const currencyCode = this.currencyCode();

        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

            def findVoucher = { String c ->
                flexibleSearchService.search(
                    new FlexibleSearchQuery('SELECT {pk} FROM {Voucher} WHERE {code} = ?c').tap { addQueryParameter('c', c) }
                ).result.find { true }
            }

            def codeStr = ${code ? quote(code, 'voucher code') : 'null'}
            def voucher = codeStr ? findVoucher(codeStr) : null
            if (voucher && voucher.itemtype != 'SerialVoucher') throw new IllegalStateException('Voucher ' + codeStr + ' already exists as ' + voucher.itemtype)

            if (!voucher) {
                // New SerialVoucher codes must be exactly 3 characters.
                if (codeStr && !(codeStr ==~ /^[A-Za-z0-9]{3}$/)) {
                    throw new IllegalArgumentException("SerialVoucher code must be exactly 3 letters or digits, got '" + codeStr + "'")
                }
                if (!codeStr) {
                    def chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
                    def random = new java.security.SecureRandom()
                    for (int i = 0; i < 200 && !codeStr; i++) {
                        def candidate = (1..3).collect { chars[random.nextInt(chars.length())] }.join()
                        if (!findVoucher(candidate)) codeStr = candidate
                    }
                    if (!codeStr) throw new IllegalStateException('No unused 3-character voucher code found')
                }

                def curr = flexibleSearchService.search(
                    new FlexibleSearchQuery('SELECT {pk} FROM {Currency} WHERE {isocode} = ?iso').tap { addQueryParameter('iso', ${quote(currencyCode, 'currency')}) }
                ).result.find { true }
                voucher = modelService.create('SerialVoucher').tap {
                    it.code = codeStr
                    it.name = 'Serial Voucher'
                    it.value = 0d
                    it.currency = curr
                }
                modelService.save(voucher)
            }

            def service = spring.getBean('voucherModelService')
            return JsonOutput.toJson([code: voucher.code, codes: (1..${quantity}).collect { service.generateVoucherCode(voucher) }])
        `);

        return JSON.parse(result);
    }

    async createMultiCodeCoupon(options?: {
        code?: string;
        quantity?: number;
        codeGenerationConfiguration?: string;
        startDate?: Date | string;
        endDate?: Date | string;
        active?: boolean;
        hideInVouchersPage?: boolean;
    }): Promise<{ couponId: string; codes: string[]; codeGenerationConfiguration: string }> {
        const couponId = options?.code?.trim() || this.randomCode('AM').replace('_', '');
        const quantity = options?.quantity ?? 1;
        checkQuantity(quantity);
        const config = options?.codeGenerationConfiguration?.trim() || 'AUTO_TEST';
        const active = options?.active ?? true;
        const hideInVouchersPage = options?.hideInVouchersPage ?? false;
        // Hybris validation rejects past end dates: bump 1 minute into the future when needed
        let endDate = options?.endDate as Date | string | undefined;
        if (endDate && new Date(endDate).getTime() <= Date.now()) endDate = new Date(Date.now() + 60 * 1000);
        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

            def idStr = ${quote(couponId, 'coupon id')}
            def coupon = flexibleSearchService.search(
                new FlexibleSearchQuery('SELECT {pk} FROM {AbstractCoupon} WHERE {couponId} = ?id').tap { addQueryParameter('id', idStr) }
            ).result.find { true }
            if (coupon && coupon.itemtype != 'MultiCodeCoupon') throw new IllegalStateException('Coupon ' + idStr + ' already exists as ' + coupon.itemtype)

            def generator = spring.getBean('couponCodeGenerationService')
            if (!coupon) {
                def configName = ${config ? `'${config.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` : 'null'}
                def configs = flexibleSearchService.search('SELECT {pk} FROM {CodeGenerationConfiguration} ORDER BY {creationtime}').result
                def configObj = configs.find { it.name == configName }
                if (!configObj) {
                    configObj = modelService.create('CodeGenerationConfiguration').tap {
                        it.name = configName
                        it.codeSeparator = '-'
                        it.couponPartCount = 2
                        it.couponPartLength = 4
                    }
                    modelService.save(configObj)
                }
                if (!configObj) throw new IllegalArgumentException('No Code Generation Configuration available')
                def startVal = ${groovyDate(options?.startDate)}
                def endVal = ${groovyDate(endDate)}
                def hideFlag = ${Boolean(hideInVouchersPage)}
                coupon = modelService.create('MultiCodeCoupon').tap {
                    it.couponId = idStr
                    it.name = 'Multi Code Coupon'
                    it.codeGenerationConfiguration = configObj
                    // Luôn set active (tùy chọn options), bất kể model có field active hay không
                    try {
                        it.active = ${Boolean(active)}
                    } catch (ignored) {
                        modelService.setAttributeValue(it, 'active', ${Boolean(active)})
                    }
                    if (!it.alphabet) it.alphabet = generator.generateCouponAlphabet()
                    if (!it.signature) it.signature = generator.generateCouponSignature()
                    if (it.couponCodeNumber == null) it.couponCodeNumber = 0L
                    if (startVal) modelService.setAttributeValue(it, 'startDate', startVal)
                    if (endVal) modelService.setAttributeValue(it, 'endDate', endVal)
                    modelService.setAttributeValue(it, 'hideInVouchersPage', hideFlag)
                }
                modelService.save(coupon)
            }

            def before = (coupon.generatedCodes ?: []) as Set
            generator.generateCouponCodes(coupon, ${quantity})
            modelService.refresh(coupon)

            def media = coupon.generatedCodes.find { !before.contains(it) }
            if (!media) throw new IllegalStateException('No generated codes file for coupon ' + idStr)
            def codes = new String(mediaService.getDataFromMedia(media), 'UTF-8').readLines().findAll { it.trim() }
            return JsonOutput.toJson([couponId: coupon.couponId, codes: codes, codeGenerationConfiguration: coupon.codeGenerationConfiguration?.name])
        `);

        return JSON.parse(result);
    }

    private buildPromoCode(promoType = 'Percent_Discount_On_Cart') {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const site = String(this.hac?.context?.site || '').toUpperCase();
        return `AUTO_${site ? site + '_' : ''}${promoType}_${stamp}_${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    }

    async createOrderPercentageDiscountOnCart(options: PercentDiscountOptions) {
        const percentage = Number(options.actions?.percentage ?? 0);
        const created = await this.createDiscountRule(options, {
            promoType: 'Percent_Discount_On_Cart',
            ruleGroup: 'orderPromotionRuleGroup',
            action: `[definitionId: 'y_order_percentage_discount', parameters: [value: ${groovyParam('java.math.BigDecimal', percentage)}]]`,
            result: `percentage: ${percentage},`,
        });
        return { type: 'y_order_percentage_discount', ...created };
    }

    async createProductFixedDiscountOnCart(options: ProductFixedDiscountOptions) {
        const products = (options.conditions?.products || []).map(sku => String(sku).trim()).filter(Boolean);
        if (!products.length) throw new Error('conditions.products needs at least one SKU');
        const discount = Number(options.actions?.discount ?? 0);
        if (!(discount > 0)) throw new Error('actions.discount must be greater than 0');

        const quantity = Math.max(1, Math.floor(Number(options.conditions.quantity ?? 1)) || 1);
        const currency = quote(this.currencyCode(), 'currency');
        const getCatalog = await this.hac.product.getCatalog();
        const catalogId = getCatalog.productCatalogs.find((c: any) =>
            options.catalog ? [c.id, c.name].includes(options.catalog) : /estore/i.test(c.id + c.name),
        )?.id;
        if (!catalogId) throw new Error(`Product catalog not found: ${options.catalog ?? 'estore'}`);

        const found = await Promise.all(
            products.map((sku) => this.hac.product.getProduct(sku, catalogId, 'Online')),
        );
        const missing = products.filter((_, i) => found[i].length === 0);
        if (missing.length) throw new Error(`Products not in ${catalogId} (Online): ${missing.join(', ')}`);

        const skuList = products.map((sku) => quote(sku, 'sku')).join(', ');
        const created = await this.createDiscountRule(options, {
            promoType: 'Product_Fixed_Discount_On_Cart',
            ruleGroup: 'productPromotionRuleGroup',
            prepare: `
                def catalogId = ${quote(catalogId, 'catalog id')}
                def skus = [${skuList}]
            `,
            conditions: `
            conditions << [definitionId: 'y_qualifying_products', parameters: [
                products_operator: ${groovyParam('Enum(de.hybris.platform.ruledefinitions.CollectionOperator)', "'CONTAINS_ANY'")},
                quantity: ${groovyParam('java.lang.Integer', quantity)},
                catalog: ${groovyParam('ItemType(Catalog)', 'catalogId')},
                operator: ${groovyParam('Enum(de.hybris.platform.ruledefinitions.AmountOperator)', "'GREATER_THAN_OR_EQUAL'")},
                products: ${groovyParam('List(ItemType(Product))', "skus.collect { it + '::' + catalogId }")}
            ], children: []]`,
            action: `[definitionId: 'y_order_entry_fixed_discount', parameters: [
                value: ${groovyParam('Map(ItemType(Currency),java.math.BigDecimal)', `[(${currency}): ${discount}]`)}
            ]]`,
            result: `discount: ${discount}, currency: ${currency}, products: skus, quantity: ${quantity}, catalog: catalogId,`,
        });
        return { type: 'y_order_entry_fixed_discount', ...created };
    }

    private async createDiscountRule(options: PromoOptions & { conditions?: PromoConditions }, spec: {
        promoType: string;
        ruleGroup: RuleGroup;
        prepare?: string;
        conditions?: string;
        action: string;
        result?: string;
    }) {
        const site = this.siteCode();
        const code = options.code || this.buildPromoCode(spec.promoType);
        const name = options.name || code;
        const website = options.website || `${site}PromotionGroup`;
        const ruleGroup = String(options.ruleGroup || spec.ruleGroup);
        const moduleName = options.module || MODULE_BY_SITE[site] || `${site}-promotions-module`;
        const priority = options.priority || 100;
        const timeout = options.timeout ?? 900000;
        const description = options.description?.trim();

        const messageText = options.message?.text;
        let msg = code;
        if (typeof messageText === 'string' && messageText) msg = messageText;
        else if (messageText === true) msg = this.buildPromoCode(spec.promoType);
        const messageLocales = options.message?.locales?.length ? options.message.locales : ['en'];
        const locales = messageLocales.map(locale => quote(locale, 'locale')).join(', ');

        const conditions = options.conditions || {};
        const totalCart = Number(conditions.totalCart ?? 0);
        const dates = { startDate: options.startDate, endDate: options.endDate };
        const coupon = await this.resolveCoupon(conditions, dates);
        const voucher = await this.resolveVoucher(conditions, dates);
        const promoCode = voucher.codeToApply || coupon.codeToApply || voucher.code || coupon.code;

        const ruleConditions = [spec.conditions || ''];
        if (totalCart > 0) {
            const amount = `[(${quote(this.currencyCode(), 'currency')}): ${totalCart}]`;
            ruleConditions.push(`
            conditions << [definitionId: 'y_cart_total', parameters: [
                value: ${groovyParam('Map(ItemType(Currency),java.math.BigDecimal)', amount)},
                operator: ${groovyParam('Enum(de.hybris.platform.ruledefinitions.AmountOperator)', "'GREATER_THAN_OR_EQUAL'")}
            ], children: []]`);
        }
        if (coupon.code) {
            ruleConditions.push(`
            conditions << [definitionId: 'y_qualifying_coupons', parameters: [
                coupons: ${groovyParam('List(ItemType(AbstractCoupon))', `[${quote(coupon.code, 'coupon')}]`)}
            ], children: []]`);
        }
        if (voucher.code) {
            ruleConditions.push(`
            conditions << [definitionId: 'yes_qualifying_AppliedVouchers', parameters: [
                value: ${groovyParam('List(ItemType(Voucher))', `[${quote(voucher.code, 'voucher')}]`)}
            ], children: []]`);
        }

        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.ruleengineservices.enums.RuleStatus
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            ${FIND}

            def findOne = { String type, String attr, String val ->
                if (!val) return null
                def q = new FlexibleSearchQuery("SELECT {pk} FROM {\${type}} WHERE {\${attr}} = ?v")
                q.addQueryParameter('v', val)
                return flexibleSearchService.search(q).result.find { true }
            }

            def findPromoGroup = { String val ->
                if (!val) return null
                def group = findOne('PromotionGroup', 'identifier', val)
                if (!group) throw new IllegalArgumentException("PromotionGroup '" + val + "' not found")
                return group
            }

            ${spec.prepare || ''}

            def conditions = []
            ${ruleConditions.join('\n')}

            def groupObj = findOne('RuleGroup', 'code', ${quote(ruleGroup, 'ruleGroup')})
            def siteObj = findPromoGroup(${quote(website, 'website')})
            def versions = find(${quote(code, 'rule code')})

            def rule = modelService.create('PromotionSourceRule').tap {
                it.code = ${quote(code, 'code')}
                it.name = ${quote(name, 'name')}
                it.description = ${description ? quote(description, 'desc') : 'null'}
                it.uuid = java.util.UUID.randomUUID().toString()
                it.version = versions ? versions.last().version + 1 : 0
                it.status = RuleStatus.UNPUBLISHED
                it.priority = ${priority}
                it.maxAllowedRuns = 1
                it.ruleGroup = groupObj
                it.website = siteObj
                it.conditions = JsonOutput.toJson(conditions)
                it.actions = JsonOutput.toJson([${spec.action}])
            }

            modelService.setAttributeValue(rule, 'startDate', ${groovyDate(options.startDate)})
            modelService.setAttributeValue(rule, 'endDate', ${groovyDate(options.endDate)})

            def m = ${quote(msg, 'msg')}
            rule.setMessageFired(m)
            [${locales}].each { loc ->
                def p = loc.split('_')
                rule.setMessageFired(m, p.length > 1 ? new Locale(p[0], p[1]) : new Locale(p[0]))
            }
            ${voucher.code ? `
            def voucherObj = findOne('Voucher', 'code', ${quote(voucher.code, 'voucher')})
            if (!voucherObj) throw new IllegalArgumentException('Voucher does not exist: ${voucher.code}')
            rule.vouchers = [voucherObj]
            ` : ''}

            modelService.save(rule)
            return JsonOutput.toJson([
                code: rule.code,
                name: rule.name,
                description: rule.description,
                version: rule.version,
                status: rule.status?.code,
                priority: rule.priority,
                ${spec.result || ''}
                totalCart: ${totalCart},
                voucherCode: ${voucher.code ? quote(voucher.code, 'voucher') : 'null'},
                couponCode: ${coupon.code ? quote(coupon.code, 'coupon') : 'null'},
                promoCode: ${promoCode ? quote(promoCode, 'promo code') : 'null'},
                startDate: rule.startDate?.time,
                endDate: rule.endDate?.time,
                message: m,
                locales: [${locales}],
                ruleGroup: rule.ruleGroup?.code,
                website: rule.website?.identifier
            ])
        `);

        const created = JSON.parse(String(result));
        console.log('[HAC] Rule created (chưa publish):', created); // thêm dòng này
        if (options.publish !== false) {
            await this.publish([{ code: created.code, version: created.version }], moduleName, timeout);
            created.status = 'PUBLISHED';
        }

        return created;
    }

    private async resolveCoupon(conditions: PromoConditions, dates: PromoDates): Promise<PromoCodeResult> {
        const { couponCode, couponType = 'single' } = conditions;
        if (typeof couponCode === 'string' && couponCode.trim()) return { code: couponCode.trim() };
        if (couponCode !== true) return {};

        if (couponType === 'multi') {
            const coupon = await this.createMultiCodeCoupon(dates);
            return { code: coupon.couponId, codeToApply: coupon.codes[0] };
        }
        const coupon = await this.createSingleCoupon({ code: this.randomCode('AUTO_COUPON'), ...dates });
        return { code: coupon.couponId };
    }

    private async resolveVoucher(conditions: PromoConditions, dates: PromoDates): Promise<PromoCodeResult> {
        const { voucherCode, voucherType = 'single' } = conditions;
        if (typeof voucherCode === 'string' && voucherCode.trim()) return { code: voucherCode.trim() };
        if (voucherCode !== true) return {};

        if (voucherType === 'serial') {
            const voucher = await this.createSerialVoucher();
            return { code: voucher.code, codeToApply: voucher.codes[0] };
        }
        const voucher = await this.createPromotionVoucher({ code: this.randomCode('AUTO_VOUCHER'), ...dates });
        return { code: voucher.code };
    }

    async createPersonalizedVoucherPromotion(options: PersonalizedVoucherOptions) {
        const email = options.email?.trim();
        if (!email) throw new Error('email is required for a personalized voucher');

        const percent = options.percentDiscountOnCart;
        const productFixed = options.productFixedDiscountOnCart;

        const chosen = [percent, productFixed].filter(promo => promo !== undefined);
        if (chosen.length !== 1) {
            throw new Error(`Pass exactly one promotion (percentDiscountOnCart, productFixedDiscountOnCart), got ${chosen.length}`);
        }
        const promo = chosen[0];
        if (productFixed && !productFixed.conditions?.products?.length) {
            throw new Error('productFixedDiscountOnCart needs conditions.products');
        }

        const wantedCode = promo.conditions?.voucherCode;
        const voucher = await this.createPromotionVoucher({
            code: typeof wantedCode === 'string' && wantedCode.trim() ? wantedCode.trim() : this.randomCode('AUTO_VOUCHER'),
            startDate: promo.startDate,
            endDate: promo.endDate,
            email,
        });

        const code = promo.code || this.buildPromoCode('Personalized_Voucher');
        const voucherCode: string = voucher.code;
        let promotion;
        if (percent) {
            promotion = await this.createOrderPercentageDiscountOnCart({
                ...percent,
                code,
                conditions: { ...percent.conditions, voucherCode },
            });
        } else if (productFixed) {
            promotion = await this.createProductFixedDiscountOnCart({
                ...productFixed,
                code,
                conditions: { ...productFixed.conditions, voucherCode },
            });
        }

        return { ...promotion, account: email };
    }

    async getPromotionGroupByWebsite(uid: string) {
        const target = String(uid || '').trim().toLowerCase();
        if (!target) return null;

        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery

            def q = new FlexibleSearchQuery("SELECT {pk} FROM {CMSSite} WHERE {active} = ?active")
            q.addQueryParameter("active", Boolean.TRUE)
            def s = flexibleSearchService.search(q).result.find {
                it.uid?.toLowerCase() == ${JSON.stringify(target)} &&
                it.hasProperty("defaultCatalog") && (it.defaultCatalog?.name ?: it.defaultCatalog?.id)
            }
            if (!s) return JsonOutput.toJson(null)

            return JsonOutput.toJson([
                uid: s.uid,
                defaultCatalog: s.defaultCatalog?.name ?: s.defaultCatalog?.id ?: "",
                defaultPromotionGroup: s.hasProperty("defaultPromotionGroup") ? (s.defaultPromotionGroup?.identifier ?: "") : ""
            ])
        `, false);

        return JSON.parse(result);
    }

    async getMultistoreSites(country: string): Promise<{ uid: string; name: string | null; path: string | null; promotionGroup: string }[]> {
        const cc = String(country || '').split('_')[0].trim().toLowerCase();
        if (!cc) return [];

        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput

            def prefix = ${JSON.stringify(`/${cc}/multistore/`)}
            def rows = flexibleSearchService.search('SELECT {pk} FROM {CMSSite} WHERE {tokoMultiStore} IS NOT NULL').result
                .findAll { s -> s.active == true && s.defaultPromotionGroup != null && s.urlPatterns?.any { it.toLowerCase().contains(prefix) } }
                .collect { s -> [uid: s.uid, name: s.name, urlPatterns: s.urlPatterns, promotionGroup: s.defaultPromotionGroup.identifier] }
            return JsonOutput.toJson(rows)
        `, false);

        const pathOf = (urlPatterns: string[]) =>
            urlPatterns.map(pattern => pattern.match(/\/multistore\/([^/()]+\/[^/()]+)/)?.[1]).find(Boolean) || null;

        return JSON.parse(result)
            .map((s: any) => ({ uid: s.uid, name: s.name, path: pathOf(s.urlPatterns), promotionGroup: s.promotionGroup }))
            .sort((a: any, b: any) => a.uid.localeCompare(b.uid));
    }

    async getWebsitesByBaseSite(baseStore: string): Promise<string[]> {
        const target = String(baseStore || '').trim().toLowerCase();
        if (!target) return [];

        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput

            def targetId = ${JSON.stringify(target)}
            def uids = cmsSiteService.getSites()?.findAll { site ->
                def hasStore = site.stores?.any { it.uid?.toLowerCase() == targetId }
                return site.active == true && (site.uid?.toLowerCase() == targetId || hasStore)
            }?.collect { it.uid }?.findAll { it }?.unique()?.sort() ?: []

            return JsonOutput.toJson(uids)
        `, false);

        return JSON.parse(result);
    }
}
export default PromotionCollection;
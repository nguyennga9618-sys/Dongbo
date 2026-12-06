import path from 'path';
import { test, expect } from 'fixtures';
import product from 'product';
import { allSitesExclude } from 'sites';
import { writeFileSync } from 'fs';

const title = 'Verify the vouchers/coupons section when the voucher/coupon code max limit is exceeded.';

// Author: nga.nguyen@wisewires.com

for (const site of allSitesExclude('RU', 'US')) {
    test.describe(title, () => {
        test.use({ site });
        const dir = process.cwd();
        test.use({ workingDir: path.join(dir, 'tests', 'Data', site) });
        test.use({ product: product.any.canCheckout });
        test.setTimeout(360000);

        const ACTIONS: Record<string, [string, string?]> = {
            y_order_percentage_discount: ['Percentage discount on the cart', 'percentage'],
            y_order_entry_percentage_discount: ['Percentage discount on the product', 'percentage'],
            y_order_entry_maximum_percentage_discount: ['Maximum percentage discount on the product', 'percentage'],
            y_partner_order_entry_percentage_discount: ['Percentage discount on partner products', 'percentage'],
            y_order_fixed_discount: ['Fixed discount on the cart', 'discount'],
            y_order_entry_fixed_discount: ['Fixed discount on product', 'discount'],
            y_partner_order_entry_fixed_discount: ['Distributed discount on partner products', 'discount'],
            y_partner_order_entry_rrp_fixed_discount: ['Distributed RRP discount on partner products', 'discount'],
            y_order_bundle_product_fixed_discount: ['Distributed discount on bundle products', 'discount'],
            y_order_buy_more_save_more_discount: ['Buy more save more discount', 'discount'],
            y_order_entry_fixed_price: ['Fixed price on product', 'price'],
            y_partner_order_entry_fixed_price: ['Fixed price on partner products', 'price'],
            y_target_bundle_price: ['Fixed price on bundle products', 'price'],
            y_order_bundle_product_promotion_type: ['Bundle promotion'],
            y_stock_check_free_gift: ['FOC'],
            y_free_gift_based_on_stock_availability_and_priority: ['FOC'],
            y_quantity_based_free_gift: ['FOC'],
            y_free_gifts: ['FOC'],
            toko_delivery_services_fixed_discount: ['Fixed discount on delivery service', 'discount'],
            toko_delivery_services_percentage_discount: ['Percentage discount on delivery mode', 'percentage'],
            toko_deliveryMode_percentage_discount: ['Percentage discount on delivery mode', 'percentage'],
            y_externalApplicationVoucher_definition: ['External application voucher'],
            y_external_service_order_entry_fixed_discount: ['External service fixed discount', 'discount'],
            y_trade_in_offer_definition: ['Trade-in offer', 'tradeInOffer'],
            y_apply_voucher__discount: ['External serial voucher', 'externalVoucherCode'],
            y_subset_order_entry_fixed_discount: ['Fixed discount on subset products', 'discount'],
        };

        test(site, { tag: `@${site} ` }, async ({ env, hac }) => {
            const result = await hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            def queryStr = '''
                SELECT { r.pk }
                FROM {PromotionSourceRule AS r JOIN PromotionGroup AS g ON { r.website } = { g.pk } }
                WHERE { g.identifier } = ?g
                AND { r.status } = ?status
                AND({ r.startDate } IS NULL OR { r.startDate } <= ?now)
                AND({ r.endDate } IS NULL OR { r.endDate } > ?now)
            '''.stripIndent()
            def q = new FlexibleSearchQuery(queryStr)
            def enumService = spring.getBean('enumerationService')
            def publishedStatus = enumService.getEnumerationValue('RuleStatus', 'PUBLISHED')
            q.addQueryParameter('g', '${site.toLowerCase()}PromotionGroup')
            q.addQueryParameter('status', publishedStatus)
            q.addQueryParameter('now', new Date())
            return JsonOutput.toJson(flexibleSearchService.search(q).result.collect {
                [
                promotionCode: it.code,
                version: it.version,
                code: it.vouchers ? it.vouchers *.code.join(',') : null,
                conditions: it.conditions,
                actions: it.actions
                ]
            })`, false);

            function parseJsonArray(raw: unknown): any[] {
                if (typeof raw !== 'string' || !raw.trim()) return [];
                try {
                    const parsed = JSON.parse(raw);
                    return Array.isArray(parsed) ? parsed : [];
                } catch {
                    return [];
                }
            }

            function actionsFormat(action: any) {
                if (!ACTIONS[action.definitionId]) return [];
                const [type, key] = ACTIONS[action.definitionId];
                const p = action.parameters ?? {};
                const raw = p.value?.value ?? p.trade_in_offer?.value ?? p.externalVoucherCode?.value ?? p.discount?.value;
                if (!key || raw === undefined) return { type };
                const [value] = typeof raw === 'object' && raw ? Object.values(raw) : [raw];
                return value !== undefined ? { type, [key]: value } : { type };
            }

            function extractCondition(condition: any, key: 'products' | 'vouchers'): string[] {
                if (!condition || typeof condition !== 'object') return [];
                const list =
                    key === 'products'
                        ? condition.parameters?.products?.value
                        : condition.definitionId === 'y_qualifying_coupons'
                            ? condition.parameters?.coupons?.value
                            : condition.definitionId === 'yes_qualifying_AppliedVouchers'
                                ? condition.parameters?.value?.value
                                : [];
                const current = Array.isArray(list)
                    ? list.map((v: unknown) => String(v ?? '').split('::')[0].trim()).filter(Boolean)
                    : [];
                const children = Array.isArray(condition.children)
                    ? condition.children.flatMap((c: any) => extractCondition(c, key))
                    : [];
                return [...current, ...children];
            }

            const rawPromotions = JSON.parse(result);
            const formatPromotions = rawPromotions.map((promotion: any) => {
                const conditions = parseJsonArray(promotion.conditions).flat(Infinity);
                const skus = [...new Set(conditions.flatMap((c: any) => extractCondition(c, 'products')))];
                const couponCode = promotion.code || [...new Set(conditions.flatMap((c: any) => extractCondition(c, 'vouchers')))].join(',');
                return {
                    promotionCode: promotion.promotionCode,
                    ...(couponCode && { couponCode }),
                    ...Object.assign({}, ...parseJsonArray(promotion.actions).flatMap(actionsFormat)),
                    ...Object.fromEntries(skus.map((sku, i) => [i ? `product${i + 1}` : 'product', sku])),
                };
            });

            const outputPath = path.join(dir, 'tests', 'Data', 'UU', `${site.toLowerCase()}_promotions.json`);
            writeFileSync(outputPath, JSON.stringify(formatPromotions, null, 2));
            console.log('Đã ghi', formatPromotions.length, 'promotions vào file', outputPath);
        });
    });
}
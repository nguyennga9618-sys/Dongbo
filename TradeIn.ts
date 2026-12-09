import { expect, Locator } from 'playwright/test';
import type { Page } from 'fixtures';
import { generateIMEI, randomIMEI } from './imei';

const noop = () => { };

export default class TradeIn {
    readonly modal: Locator;
    readonly title: Locator;
    readonly steps: Locator;
    readonly body: Locator;
    readonly xButton: Locator;
    readonly intro: Locator;
    readonly introTitle: Locator;
    readonly introLineItems: Locator;
    readonly customer: Locator;
    readonly postalCodeInput: Locator;
    readonly instantDiscount: Locator;
    readonly cashbackDiscount: Locator;
    readonly tradeInType: Locator;
    readonly categories: Locator;
    readonly brands: Locator;
    readonly models: Locator;
    readonly subseries: Locator;
    readonly devices: Locator;
    readonly screenSizes: Locator;
    readonly storages: Locator;
    readonly colors: Locator;
    readonly variants: Locator;
    readonly caseTypes: Locator;
    readonly purchasedFrom: Locator;
    readonly selectedBrand: Locator;
    readonly selectedModel: Locator;
    readonly selectedDevice: Locator;
    readonly selectedScreenSize: Locator;
    readonly selectedSubseries: Locator;
    readonly selectedStorage: Locator;
    readonly selectedColor: Locator;
    readonly selectedPurchasedFrom: Locator;
    readonly estimatedTradeInValueInitial: Locator;
    readonly estimatedTradeInValueFinal: Locator;
    readonly selectedTradeInProductModel: Locator;
    readonly deviceConditions: Locator;
    readonly deviceConditionTitles: Locator;
    readonly howItWorks: Locator;
    readonly imeiInput: Locator;
    readonly imeiResultItems: Locator;
    readonly imeiSuccessMessage: Locator;
    readonly imeiErrorMessage: Locator;
    readonly termsAndConditions: Locator;
    readonly summary: Locator;
    readonly nextBtn: Locator;
    readonly backBtn: Locator;
    readonly estimatedValue: Locator;
    readonly confirmationSummary: Locator;
    private listItems: Locator;

    constructor(private page: Page) {
        this.modal = this.page.locator(`
            .trade-in-popup,
            .trade-in-popup-v3,
            .trade-in-popup-v4,
            [class^='trade-in-steps'],
            .standalone-trade-in-popup__container,
            [id="#tradeIn"] [class*="Modal_content"]
        `).filter({ visible: true }).first();

        this.title = this.modal.locator('[class$="_title"]:visible, .modal__title, .standalone-trade-in-popup__headline');
        this.steps = this.modal.locator('[class*="__step-fill"]').visible();
        this.body = this.modal.locator('.modal__body');
        this.xButton = this.modal.locator('[class$="_close"]:not(.dialog__close), .modal__close, [class*="Modal_close"]');

        this.intro = this.modal.locator(`
            [class$="_intro"],
            [class$="__discount-list"],
            [class$="v4__tradeIn-note"],
            [class$="__tradeIn-note"],
            [class*="__tradeIn-works "]
        `).filter({ visible: true });
        this.introTitle = this.intro.locator('[class$="__tradeIn-note-title"], [class$="__tradeIn-works-title"]').visible();
        this.introLineItems = this.intro.locator('[class$="__tradeIn-note-list-item"], [class$="__tradeIn-works-list"] [role="listitem"]').visible();
        this.customer = this.modal.locator('[class$="_customer"]');
        this.postalCodeInput = this.modal.locator('#tradeInZipCode, [formcontrolname="postCodeControl"], #standaloneTradeinPopupPostCode');
        this.instantDiscount = this.modal.locator('[class$="__option-radio-list"]:has([name="instant-discount"])');
        this.cashbackDiscount = this.modal.locator('[value="cashback"], [data-role-instantdiscount="N"]');
        this.tradeInType = this.modal.locator('.trade-in-types');

        this.categories = this.modal.locator(`
            .deviceType :has(> input),
            #category mat-radio-button,
            mat-radio-button:has(.category-icon)
        `);

        this.brands = this.modal.locator(`
            #brandName li, #brand li, #manufacturer li, #brand-dropdown,
            li.brandName, li.brand, li.manufacturer,
            [formcontrolname="brandFormControl"]:visible,
            .list_form_fields:has-text("ブランド名") + * mat-accordion li,
            .list_form_fields:has-text("Merk") + * mat-accordion li,
            [class*="choose-title"]:has-text("Избери производител") + * li[role="listitem"],
            .js-trade-in-dropbox-brandName .js-dropbox-item
        `).or(this.modal.locator('.trade-in__dropdown-header').filter({
            hasText: /Brand|Manufacturer|Fabricant|Producent|Hersteller|Marque|Marca|Marke|Značka|Bränd|Tuotemerkki|品牌|選擇品牌|Gyártó|Gamintojas|Ražotājs|Produsent|Tillverkare|แบรนด์|Nhà sản xuất|Proizvođač|Producător|Бренд|Избери производител/i
        }).locator('+ mat-accordion li'));

        this.models = this.modal.locator(`
            #modelName li, #model li, #stockModel li,
            li.modelName, li.model, li.stockModel,
            [formcontrolname="modelFormControl"]:visible,
            [formcontrolname="productFormControl"],
            [class*="choose-title"]:has-text("Избери модел") + * li[role="listitem"],
            .js-trade-in-dropbox-modelName .js-dropbox-item
        `).or(this.modal.locator('.trade-in__dropdown-header').filter({
            hasText: /Model|Modèle|Mudel|モデル名|รุ่น|型號|Модель|Συσκευή|Избери модел/i
        }).locator('+ mat-accordion li'));

        this.subseries = this.modal.locator('#Subseries li, li.Subseries');

        this.devices = this.modal.locator(`
            #device li, #Model li, #device-dropdown,
            li.device, li.Model:visible
        `).or(this.modal.locator('.trade-in__dropdown-header').filter({
            hasText: /Device|Zařízení|Laite|裝置|Készülék|Įrenginys|Ierīce|Dispositivo|Zariadenia|Thiết bị/i
        }).locator('+ mat-accordion li'));

        this.screenSizes = this.modal.locator('#Screen_Size li, li.Screen.Size');

        this.storages = this.modal.locator(`
            #storage li, #Storage li, #capacity li, #memory li,
            li.storage, li.Storage, li.capacity, li.memory,
            [formcontrolname="storageFormControl"]:visible,
            .list_form_fields:has-text("ストレージ") + * mat-accordion li,
            .list_form_fields:has-text("Geheugen") + * mat-accordion li
        `).or(this.modal.locator('.trade-in__dropdown-header, .list_form_fields').filter({
            hasText: /Storage|Stockage|Capacité|Memoria|Capacidad|Speichergrösse|Speichergröße|Kapasitas|儲存容量|ความจุ|Dung lượng|Пам'ять/i
        }).locator('+ mat-accordion li'));

        this.colors = this.modal.locator('#color li, li.color').or(this.modal.locator('.trade-in__dropdown-header').filter({
            hasText: /Color|Couleur|колір/i
        }).locator('+ mat-accordion li'));

        this.variants = this.modal.locator('li.Variant');
        this.caseTypes = this.modal.locator('li.Case.Type');

        this.purchasedFrom = this.modal.locator(`
            #purchaseChannel li,
            li.purchaseChannel
        `).or(this.modal.locator('.trade-in__dropdown-header').filter({
            hasText: /Purchased from|購買地點/i
        }).locator('+ mat-accordion li'));

        this.selectedBrand = this.modal.locator('.brand [class$="__placeholder-name"]');
        this.selectedModel = this.modal.locator('.model [class$="__placeholder-name"]');
        this.selectedDevice = this.modal.locator('.device [class$="__placeholder-name"]');
        this.selectedScreenSize = this.modal.locator('.screen-size [class$="__placeholder-name"]');
        this.selectedSubseries = this.modal.locator('.subseries [class$="__placeholder-name"]');
        this.selectedStorage = this.modal.locator(`
            .storage [class$="__placeholder-name"],
            .capacity [class$="__placeholder-name"],
            .memory [class$="__placeholder-name"]
             `);
        this.selectedColor = this.modal.locator('.color [class$="__placeholder-name"]');
        this.selectedPurchasedFrom = this.modal.locator('.purchased-from [class$="__placeholder-name"]');

        this.estimatedTradeInValueInitial = this.modal.locator('[class$="__tradeIn-select-summary-dis"] .price').first();
        this.estimatedTradeInValueFinal = this.modal.locator('[class$="__summary-price-num"]').last();
        this.selectedTradeInProductModel = this.modal.locator('[class$="__summary-product-model"]').visible();

        this.deviceConditions = this.modal.locator(`
            ul[class*="summary-accept-list"],
            li[class*="condition-list-item"]:not(.is-disabled),
            [class*="tradein__conditions__container"],
            .trade-in-question-button-container,
            .trade-in-questionnaire,
            .condition-button-container,
            .condition-radio,
            .question-entry
        `).filter({ visible: true });
        this.deviceConditionTitles = this.deviceConditions.locator('[class$="__condition-list-item-option-title"]');

        this.howItWorks = this.modal.locator('.how-trade-in-works').filter({ visible: true });

        this.imeiInput = this.modal.locator(`
            [type="text"][id*="imei"i], [type="text"][name*="imei"],
            [type="text"][id*="serie"], [type="text"][name*="serie"],
            [placeholder*="IMEI"i],
            [type="text"][class*="imei"i],
            mat-form-field[class*="imei"] input
        `).filter({ visible: true }).first();
        this.imeiResultItems = this.modal.locator(`
            [class$="__brand-item"],
            .trade-in-devices__device-list-option,
            .trade-in-devices-radio__button
        `);
        this.imeiSuccessMessage = this.modal.locator(`
            .trade-in-summary__imei-success
        `);
        this.imeiErrorMessage = this.modal.locator(`
            .trade-in-summary__imei-error
        `);
        this.termsAndConditions = this.modal.locator(`
            [class*="terms"] :has(> [type="checkbox"]),
            [class*="tnc"] :has(> [type="checkbox"]),
            [formcontrolname="tnc"]
        `).filter({ visible: true });

        this.summary = this.modal.locator('[class$="__summary"], .summary-product-card');

        this.nextBtn = this.modal.locator(`
            [an-la^="trade-in:"][an-la$=":start"],
            [data-an-la^="trade-in:"][data-an-la$=":start"],
            [an-la^="trade-in:"][an-la$=":next"],
            [an-la^="trade-in:"][an-la$=":yes, i agree"],
            [an-la^="trade-in popup:"][an-la$=":next"],
            [data-an-la^="trade-in:"][data-an-la$=":next"],
            [an-la^="trade-in:"][an-la$=":continue"],
            [an-la^="trade-in popup:"][an-la$=":continue"],
            [data-an-la^="trade-in:"][data-an-la$=":continue"],
            [data-an-la="trade-in:enter imei:add discount"],
            [an-la^="trade-in:"][an-la*="apply"]:not([an-la$=":close"]):not([an-la$=":back"]),
            [data-an-la^="trade-in:"][data-an-la*="apply"]:not([data-an-la$=":close"]):not([an-la$=":back"]),
            button[form="tradeInIdForm"],
            .modal__footer .view-more,
            .modal__footer .primary,
            [class*="__btn-continue"],
            [class*="__btn-apply"]
        `).or(this.modal.getByRole('button', { name: /^(继续|下一步)$/ })).filter({ visible: true }).last();

        this.backBtn = this.modal.locator('.modal__footer').locator(`
            [data-an-la^="trade-in:"][data-an-la$=":close"],
            [data-an-la^="trade-in:"][data-an-la$=":back"]
        `).filter({ visible: true });
        this.estimatedValue = this.modal.locator(`
            .option-price,
            .trade-in-summary__price-num
        `).filter({ visible: true });
        this.listItems = this.modal.locator(`
            mat-option,
            mat-accordion li,
            [class*="dropdownitem"],
            .trade-in__dropdown-option,
            .trade-in-select__options li,
            .trade-in__dropdown-list li,
            button[aria-expanded="true"] ~ [role="region"] [role="listitem"]
        `).or(this.page.locator('.cdk-overlay-container mat-option, .cdk-overlay-container [role="option"]')).visible();

        this.confirmationSummary = this.modal.locator(`
            app-step-five-at,
            app-step-five-ch,
            app-step-five-hk,
            app-step-five-hr,
            app-step-five-jp,
            app-step-five-ro,
            app-step-five-si,
            app-step-five-ua,
            app-step-four-bg,
            app-step-four-ca,
            app-step-four-cl,
            app-step-four-cl-v2,
            app-step-four-co,
            app-step-four-de,
            app-step-four-es,
            app-step-four-fr,
            app-step-four-id,
            app-step-four-it,
            app-step-four-mx,
            app-step-four-my,
            app-step-four-nz,
            app-step-four-pe,
            app-step-four-ph,
            app-step-four-pl,
            app-step-four-pt,
            app-step-four-th,
            app-step-four-tw,
            app-step-four-vn,
            app-step-four,
            app-step-three-ae,
            app-step-three-au,
            app-step-three-be,
            app-step-three-be-v2,
            app-step-three-bg-v2,
            app-step-three-cn,
            app-step-three-cz,
            app-step-three-dk,
            app-step-three-ee,
            app-step-three-fi,
            app-step-three-gr,
            app-step-three-hu,
            app-step-three-il,
            app-step-three-in,
            app-step-three-jp-v2,
            app-step-three-lt,
            app-step-three-lv,
            app-step-three-mx-assurant,
            app-step-three-nl,
            app-step-three-nl-v2,
            app-step-three-no,
            app-step-three-pk,
            app-step-three-ro-v2,
            app-step-three-sa,
            app-step-three-se,
            app-step-three-sg,
            app-step-three-sg-v2,
            app-step-three-sk,
            app-step-three-tr,
            app-step-one-kz
        `).filter({ visible: true }).first();
    }

    category(name: string): Locator {
        return this.categories.filter({ hasText: name }).first();
    }

    brand(name: string): Locator {
        return this.brands.filter({ hasText: name }).first();
    }

    model(name: string): Locator {
        return this.models.filter({ hasText: name }).first();
    }

    device(name: string): Locator {
        return this.devices.filter({ hasText: name }).first();
    }

    screenSize(name: string): Locator {
        return this.screenSizes.filter({ hasText: name }).first();
    }

    storage(name: string): Locator {
        return this.storages.filter({ hasText: name }).first();
    }

    color(name: string): Locator {
        return this.colors.filter({ hasText: name }).first();
    }

    button(name: string): Locator {
        return this.modal.getByRole('button', { name, exact: true }).last();
    }

    text(name: string): Locator {
        return this.modal.getByText(name, { exact: true }).last();
    }

    option(text: string): Locator {
        return this.listItems.filter({ hasText: text }).first();
    }

    async acceptTermsAndConditions() {
        for (const term of await this.termsAndConditions.all()) {
            await term.evaluate(e => e.scrollIntoView({ block: 'center' })).catch(noop);
            await term.locator('[type="checkbox"]').check({ force: true });
        }
    }

    private async _process(tradeInData?: TradeInData) {
        const context = this.page.context();
        const data = { ...context.profile.tradeIn, ...tradeInData };

        await this.nextBtn.waitFor({ timeout: 10000 });
        // AU, IT
        if (await this.customer.isVisible()) {
            await this.customer.locator('label').first().click();
        }
        // PL
        if (await this.instantDiscount.isVisible()) {
            await this.instantDiscount.locator('label').first().click();
        }
        // IT, CZ
        if (await this.tradeInType.isVisible()) {
            switch (data!.type) {
                case 'instant':
                    await this.modal.locator('[value="instantDiscount"], [data-role-instantdiscount="Y"]').first().click({ force: true, position: { x: 8, y: 8 } });
                    break;
                case 'cashback':
                    await this.cashbackDiscount.first().click({ force: true, position: { x: 8, y: 8 } });
                    break;
                default:
                    await this.tradeInType.locator('[class$="button"]:not(:has(input)), [type="radio"]').first().click();
                    break;
            }
        }
        if (await this.postalCodeInput.isVisible()) {
            await this.postalCodeInput.fill(data!.postalCode!);
            await this.postalCodeInput.press('Enter');
        }
        const deviceOptions = this.modal.locator('.trade-in-select__options:visible, .trade-in__dropdown-list:visible');
        const categoryChoice = this.modal.locator('[role="radiogroup"] [role="radio"], [role="radiogroup"] mat-radio-button, [role="radiogroup"] label').first();
        const busy = this.modal.locator('.circular-progress:visible, mat-spinner:visible, mat-progress-spinner:visible').first();
        if (await busy.isVisible() && !await categoryChoice.isVisible()) {
            const filter = this.modal.getByRole('checkbox').first();
            if (await filter.isVisible() && !await filter.isChecked()) await filter.click({ force: true });
            await busy.waitFor({ state: 'hidden', timeout: 20000 }).catch(noop);
            if (await busy.isVisible() && !await categoryChoice.isVisible()) throw new Error('Unable to process to next step');
        }
        if (await this.categories.first().isVisible()) {
            const category = data!.category ? this.category(data!.category) : this.categories.first();
            if (!await category.evaluate(e => e.className.includes('checked') || e.querySelector('input:checked'))) {
                await category.click();
                await deviceOptions.waitFor({ timeout: 3000 }).catch(noop);
            }
        }
        const expanded = this.modal.locator('button[aria-expanded="true"] + [role="region"] [role="listitem"]:visible');
        if (await expanded.first().isVisible()) {
            const wanted = [data!.brand, data!.model, data!.storage, data!.device].filter(Boolean) as string[];
            let option = expanded.filter({ hasNotText: /<script|alert\s*\(/i }).first();
            for (const text of wanted) {
                const match = expanded.filter({ hasText: text }).first();
                if (await match.isVisible()) { option = match; break; }
            }
            await option.click({ force: true });
            await option.waitFor({ state: 'hidden', timeout: 5000 }).catch(noop);
        }
        if (await this.nextBtn.isVisible() && await this.nextBtn.isDisabled()) {
            for (const group of await this.modal.locator('[role="radiogroup"]:visible').all()) {
                const taken = await group.evaluate(el => !!el.querySelector('[aria-checked="true"], input:checked, [class*="checked"], [class*="selected"], [class*="active"]'));
                if (taken) continue;
                const choice = group.locator('[role="radio"], mat-radio-button, label, > *').first();
                if (await choice.isVisible()) await choice.click();
            }
        }
        const junk = /<script|alert\s*\(/i;
        const openList = this.modal.locator(`
            .trade-in-select__options:visible li,
            .trade-in__dropdown-list:visible li,
            .trade-in__dropdown-option:visible,
            button[aria-expanded="true"] ~ [role="region"] [role="listitem"],
            [role="listbox"]:visible [role="option"],
            mat-expansion-panel.mat-expanded li
        `).or(this.page.locator('.cdk-overlay-container mat-option:visible, .cdk-overlay-container [role="option"]:visible')).filter({ hasNotText: junk });
        const pick = async (label?: string) => {
            const pool = await openList.first().isVisible() ? openList : this.listItems.filter({ hasNotText: junk });
            if (label?.toLowerCase() === 'second') return pool.nth(1);
            if (label) {
                const named = pool.filter({ hasText: label }).first();
                if (await named.isVisible()) return named;
            }
            return pool.first();
        };
        const selectListItem = async (locator: Locator, label?: string) => {
            const control = locator.first();
            if (await control.isDisabled()) return;
            const expanded = await control.getAttribute('aria-expanded');
            const dropdown = !!(await control.getAttribute('formcontrolname'))
                || await locator.locator('[class*="dropdownbutton"]').first().isVisible()
                || (await control.getAttribute('role')) === 'combobox'
                || expanded !== null;
            if ((await control.getAttribute('role')) === 'combobox') {
                await control.click({ force: true });
                const overlay = this.page.locator('.cdk-overlay-pane:visible [role="option"], .cdk-overlay-pane:visible li, .cdk-overlay-pane:visible [class*="option"]').first();
                await overlay.waitFor({ timeout: 3000 }).catch(noop);
                if (await overlay.isVisible()) {
                    await overlay.click({ force: true });
                } else {
                    await this.page.keyboard.press('ArrowDown');
                    await this.page.keyboard.press('Enter');
                }
                await this.page.waitForTimeout(500);
                return;
            }
            if (dropdown && expanded !== 'true') {
                await control.click({ force: true });
                await openList.first().waitFor({ timeout: 3000 }).catch(noop);
            }
            const direct = label?.toLowerCase() === 'second'
                ? locator.filter({ hasNotText: junk }).nth(1)
                : label
                    ? locator.filter({ hasText: label }).first()
                    : locator.filter({ hasNotText: junk }).first();
            const option = dropdown || !await direct.isVisible() ? await pick(label) : direct;
            await option.click({ force: true, timeout: 5000 });
            await option.waitFor({ state: 'hidden', timeout: 5000 }).catch(noop);
        };
        if (!await this.brands.first().isVisible() && !await this.models.first().isVisible()
            && !await this.devices.first().isVisible() && !await this.storages.first().isVisible()
            && await openList.first().isVisible()) {
            await option.click({ force: true, timeout: 5000 });
            await option.waitFor({ state: 'hidden', timeout: 5000 }).catch(noop);
        }
        if (await this.brands.first().isVisible()) {
            await selectListItem(this.brands, data!.brand);
        }
        if (await this.models.first().isVisible()) {
            await selectListItem(this.models, data!.model);
        }
        if (await this.subseries.first().isVisible()) {
            await selectListItem(this.subseries, data!.subseries);
        }
        if (await this.devices.first().isVisible()) {
            await selectListItem(this.devices, data!.device);
        }
        if (await this.screenSizes.first().isVisible()) {
            await selectListItem(this.screenSizes, data!.screenSize);
        }
        if (await this.storages.first().isVisible()) {
            await selectListItem(this.storages, data!.storage);
        }
        if (await this.colors.first().isVisible()) {
            await selectListItem(this.colors, data!.color);
        }
        if (await this.variants.first().isVisible()) {
            await selectListItem(this.variants, data!.variant);
        }
        if (await this.caseTypes.first().isVisible()) {
            await selectListItem(this.caseTypes, data!.caseType);
        }
        if (await this.purchasedFrom.first().isVisible()) {
            await selectListItem(this.purchasedFrom);
        }
        const combo = this.modal.locator('[role="combobox"]:visible:not([disabled])').filter({ hasText: /请选择|选择品牌|选择系列|选择产品|Select/ }).first();
        if (await combo.isVisible()) await selectListItem(combo, data!.brand || data!.model || data!.device);
        if (await this.nextBtn.isDisabled()) {
            const collapsed = this.modal.locator('button[aria-expanded="false"]:has(+ [role="region"]):visible').first();
            if (await collapsed.isVisible()) await selectListItem(collapsed, data!.brand || data!.model || data!.storage || data!.device);
        }
        let { deviceConditions } = data!;
        for (const condition of await this.deviceConditions.all()) {
            const options = condition.locator(':has(> input), button[value], [role="button"], .condition-item-button');
            if (deviceConditions === 'last') {
                await options.last().click({ timeout: 3000 }).catch(noop);
            } else {
                await options.first().click({ timeout: 3000 }).catch(noop);
                if (deviceConditions?.includes('then-skip')) break;
                if (deviceConditions?.includes('then-last')) deviceConditions = 'last';
            }
        }
        if (await this.modal.locator('mat-spinner').isVisible()) {
            await this.modal.locator('mat-spinner').waitFor({ state: 'hidden', timeout: 15000 }).catch(noop);
        }
        if (await this.imeiInput.isVisible()) {
            if (['BG', 'CA', 'CA_FR', 'DE', 'HK', 'HK_EN', 'IT', 'JP', 'MY', 'RO', 'UK', 'NL'].includes(this.page.context().site)) {
                const imei = data!.imei || await randomIMEI(this.page.context(), data!.brand!, data!.model || data!.device);
                await this.imeiInput.fill(imei);
            } else {
                await this.imeiInput.fill(data!.imei || generateIMEI());
            }
            await this.imeiInput.press('Enter');
            const loading = this.modal.locator('.circular-progress:visible, mat-spinner:visible').first();
            await loading.waitFor({ timeout: 5000 }).catch(noop);
            await loading.waitFor({ state: 'hidden', timeout: 15000 }).catch(noop);
            if (await this.imeiResultItems.count()) {
                await this.imeiResultItems.first().click();
            }
        }
        await this.acceptTermsAndConditions();

        await expect(this.nextBtn).not.toHaveAttribute('disabled');
        const before = (await this.modal.locator('h1').first().innerText().catch(() => '')).trim();
        const btn = await this.nextBtn.elementHandle({ timeout: 5000 });
        await btn!.click({ force: true });
        await btn!.waitForElementState('hidden', { timeout: 10000 }).catch((e) => {
            if (e.message?.includes('not attached to the DOM')) return;
            throw new Error('Unable to process to next step');
        });
        await this.page.waitForTimeout(1000);
        if (await btn!.isVisible().catch(() => false)) {
            const after = (await this.modal.locator('h1').first().innerText().catch(() => '')).trim();
            if (before === after) throw new Error('Unable to process to next step');
        } else if (await this.modal.isVisible() && await this.nextBtn.isDisabled()) {
            const after = (await this.modal.locator('h1').first().innerText().catch(() => '')).trim();
            if (before === after) throw new Error('Unable to process to next step');
        }
    }

    async process(tradeInData?: TradeInData) {
        for (let tries = 1; tries <= 6; tries++) {
            try {
                if (await this.modal.isHidden()) break;
                await this._process(tradeInData);
                tries = 0;
            } catch (error) {
                if (tries == 6) throw error;
            }
        }
    }

    async processSingleStep(tradeInData?: TradeInData) {
        for (let tries = 1; tries <= 6; tries++) {
            try {
                if (await this.modal.isHidden()) return;
                await this._process(tradeInData);
                return;
            } catch { }
        }
        throw new Error('Unable to process current Trade-in modal step');
    }

    async waitLoading() {
        const loading = this.modal.locator('.circular-progress:visible, mat-spinner:visible').first();
        await loading.waitFor({ timeout: 2000 }).catch(noop);
        await loading.waitFor({ state: 'hidden', timeout: 3000 }).catch(noop);
    }

    async continueToStep(locator: Locator, tradeInData?: TradeInData) {
        for (let tries = 1; tries <= 6; tries++) {
            try {
                if (await this.modal.isHidden()) throw new Error('Trade-in modal close unexpected');
                await this.waitLoading();
                if (await locator.isVisible()) return;
                await this._process(tradeInData);
                tries = 0;
            } catch (error) {
                if (tries == 6) throw error;
            }
        }
    }

    async continueToDeviceSelection(tradeInData?: TradeInData) {
        return this.continueToStep(this.categories.first(), tradeInData);
    }

    async continueToDeviceIMEI(tradeInData?: TradeInData) {
        return this.continueToStep(this.imeiInput, tradeInData);
    }

    async continueToDeviceConditions(tradeInData?: TradeInData) {
        return this.continueToStep(this.deviceConditions.first(), tradeInData);
    }

    async continueToHowItWorks(tradeInData?: TradeInData) {
        return this.continueToStep(this.howItWorks.first(), tradeInData);
    }

    async continueToConfirmation(tradeInData?: TradeInData) {
        return this.continueToStep(this.confirmationSummary.first(), tradeInData);
    }
}
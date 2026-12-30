import fs from 'fs';
import path from 'path';
import { test, Page } from 'fixtures';
import Backoffice from '../backoffice/Backoffice';
import { Context } from '../web/context';
import { PromotionCollection } from './promotion';
import { ConfigCollection } from './config';
import { StockLevelCollection } from './stock_level';
import { ProductCollection } from './product';
import { PriceCollection } from './price';
import { OrderCollection } from '../.cursor/Dongbo/order';

/**
 * HAC (Hybris Administration Console) client - runs Groovy scripts with the Backoffice account.
 * Ported from shareland `hac/hac.ts` (promotions only).
 */
export default class HAC {
    private url: string;
    private csrf?: string;
    private loggingIn?: Promise<void>;

    promotions: PromotionCollection;
    config: ConfigCollection;
    stockLevel: StockLevelCollection;
    product: ProductCollection;
    price: PriceCollection;
    order: OrderCollection;

    constructor(readonly context: Context) {
        this.url = context.boURL.replace(/\/backoffice$/, '/hac');
        this.promotions = new PromotionCollection(this);
        this.config = new ConfigCollection(this);
        this.stockLevel = new StockLevelCollection(this);
        this.product = new ProductCollection(this);
        this.price = new PriceCollection(this);
        this.order = new OrderCollection(this);
    }

    /** HAC answers well past the project's 20s actionTimeout when the node is cold. */
    private static readonly LOGIN_TIMEOUT = 120000;

    private async fetchCSRF(path: string): Promise<string> {
        const res = await this.context.request.get(this.url + path, { timeout: HAC.LOGIN_TIMEOUT });
        if (!res.ok()) throw new Error(`[HAC] Failed to fetch CSRF token at ${path} (status ${res.status()})`);
        const csrf = (await res.text()).match(/name="_csrf"[^>]*content="([^"]+)"/);
        if (!csrf) throw new Error(`[HAC] CSRF token not found at ${path} (status ${res.status()})`);
        return csrf[1];
    }

    /**
     * One login at a time: callers running in parallel (`publish()` looks up several rules with
     * Promise.all) share it, because two concurrent login POSTs make HAC answer 405.
     */
    private login() {
        this.loggingIn ??= this.loginWithRetry().finally(() => this.loggingIn = undefined);
        return this.loggingIn;
    }

    private async loginWithRetry() {
        for (let attempt = 1; ; attempt++) {
            try {
                return await this.loginOnce();
            } catch (e) {
                if (attempt == 3) throw e;
                console.log(`[HAC] Login attempt ${attempt} failed, retrying: ${(e as Error).message}`);
            }
        }
    }

    private async loginOnce() {
        // US: the host needs the MatterMost devops_jwt cookie first (saved for 12 hours by Backoffice.loginMatterMost)
        if (this.context.site == 'US') {
            const devopsJwtFile = path.join(this.context.workingDir || path.dirname(test.info().file), '.auth', 'devops_jwt.json');
            const jwt = fs.existsSync(devopsJwtFile) ? JSON.parse(fs.readFileSync(devopsJwtFile, 'utf8')) : undefined;
            if (jwt?.expires > Math.floor(Date.now() / 1000)) {
                await this.context.addCookies([jwt]);
            } else {
                const page = await this.context.newPage() as Page;
                await new Backoffice(page).loginMatterMost(this.url);
                await page.close();
            }
        }
        const csrf = await this.fetchCSRF('/login');
        const res = await this.context.request.post(this.url + '/j_spring_security_check', {
            form: {
                j_username: this.context.boInfo.account,
                j_password: this.context.boPassword,
                _csrf: csrf,
            },
            maxRedirects: 0,
            timeout: HAC.LOGIN_TIMEOUT,
        });
        // maxRedirects is 0, so a successful Spring Security form login answers 302
        const location = res.headers()['location'] || '';
        if (res.status() != 302 || location.includes('login_error')) {
            throw new Error(`[HAC] Failed to login for ${this.context.boInfo.account} (status ${res.status()} location ${location || '(none)'})`);
        }
        this.csrf = await this.fetchCSRF('/console/flexsearch');
    }

    /** `timeout` covers scripts that publish rules, which run for minutes. */
    async executeGroovy(script: string, commit = true, timeout = 300000): Promise<string> {
        if (!this.csrf) await this.login();
        const res = await this.context.request.post(this.url + '/console/scripting/execute', {
            headers: { 'X-CSRF-TOKEN': this.csrf! },
            form: { script, scriptType: 'groovy', commit: String(commit) },
            timeout,
        });
        if (!res.ok()) throw new Error(`[HAC] Failed to execute Groovy (status ${res.status()})`);
        if (!res.headers()['content-type']?.includes('json')) {
            this.csrf = undefined;
            return this.executeGroovy(script, commit, timeout);
        }
        const data = await res.json();
        if (data.stacktraceText) throw new Error(`[HAC] Groovy execution error: ${data.stacktraceText.split('\n', 2).join('\n')}`);
        return data.executionResult;
    }

    private cronjobStatusScript(code: string) {
        return `
            import groovy.json.JsonOutput
            def cronJob = cronJobService.getCronJob("${code}")
            if (cronJob == null) throw new IllegalArgumentException("Cronjob not found: ${code}")
            modelService.refresh(cronJob)
            def fmt = new java.text.SimpleDateFormat("MMM d, yyyy, h:mm:ss a", java.util.Locale.US)
            return JsonOutput.toJson([
                status: cronJob.status?.toString(),
                result: cronJob.result?.toString(),
                started: cronJob.startTime?.time ?: 0,
                lastStartTime: cronJob.startTime ? fmt.format(cronJob.startTime) : null,
                lastEndTime: cronJob.endTime ? fmt.format(cronJob.endTime) : null
            ])
        `;
    }

    async runCronjob(code: string) {
        console.log(`[HAC] Running cronjob ${code}`);
        const before = JSON.parse(await this.executeGroovy(this.cronjobStatusScript(code))) as { started: number };
        await this.executeGroovy(`
            def cronJob = cronJobService.getCronJob("${code}")
            cronJobService.performCronJob(cronJob, false)
        `);
        const deadline = Date.now() + 300000;
        let result: { status: string; result: string; started: number; lastStartTime?: string; lastEndTime?: string } | undefined;
        while (Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 5000));
            const current = JSON.parse(await this.executeGroovy(this.cronjobStatusScript(code))) as typeof result;
            if (Number(current!.started) > Number(before.started) && current!.status !== 'RUNNING') {
                result = current;
                break;
            }
        }
        if (!result) throw new Error(`[HAC] Cronjob ${code} did not finish within 5 minutes`);
        console.log(`[HAC] Cronjob ${code} finished: ${result.status} / ${result.result} (${result.lastStartTime} - ${result.lastEndTime})`);
        return result;
    }
    /** Single-column flexible search through the Groovy console. The query sits in a Groovy `'''...'''` literal. */
    async searchColumn(query: string, maxCount = 20): Promise<(string | null)[]> {
        const result = await this.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            def query = new FlexibleSearchQuery('''${query}''')
            query.resultClassList = [String.class]
            query.count = ${maxCount}
            return JsonOutput.toJson(flexibleSearchService.search(query).result)
        `, false);
        return JSON.parse(result);
    }
}

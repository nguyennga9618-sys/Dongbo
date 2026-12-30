import { test, expect } from 'fixtures';
import type { Page } from 'fixtures';
import HAC from '../../hac/hac';
import API from '../../web/API';

export type Order = {
    pk: string;
    code: string;
    customerType: string;
    orderType: string;
    status: string;
};

export type ConsignmentInfo = { code: string; status: string; so: string | null };

/** Order statuses that mean the consignment already left a given step behind. */
// SHIPPING_PREPARATION comes after the SO is posted and before Brity ships the order (seen on US 2026-11-12)
const PAST_SPLIT = ['ORDER_SPLIT', 'SHIPPING_REQUESTED', 'SHIPPING_PREPARATION', 'SHIPPED', 'WAITING_FOR_FINANCIAL', 'COMPLETED'];
const PAST_TRANSFER = ['SHIPPING_REQUESTED', 'SHIPPING_PREPARATION', 'SHIPPED', 'WAITING_FOR_FINANCIAL', 'COMPLETED'];
const PAST_BRITY = ['SHIPPED', 'WAITING_FOR_FINANCIAL', 'COMPLETED'];

/** Consignments already past Brity — do not re-submit. */
const PAST_BRITY_CONS = ['SHIPPED', 'WAITING_FOR_FINANCIAL', 'COMPLETED'];
/** SC+ waits here with no SO until the device ships — do not force SO/Brity. */
const SKIP_NO_SO = ['WAITING_FOR_HW_DELIVERY_SECOND_GI'];

export class OrderCollection {
    constructor(private readonly hac: HAC) { }

    private tokoJob(name: string) {
        return `${this.hac.context.site.toLowerCase()}-toko${name}`;
    }

    private query(filters: Record<string, any> = {}) {
        const conditions = Object.entries(filters).map(([key, value]) => `{o.${key}} = '${value}'`);
        return `SELECT {o.pk}, {o.code}, {o.customerType}, {o.ordertype}, {s.code} AS status
                FROM {Order AS o JOIN EnumerationValue AS s ON {o.status} = {s.pk}}
                ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}`;
    }

    async getOrders(filters: Record<string, any> = {}): Promise<Order[]> {
        const result = await this.hac.executeGroovy(`
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            import groovy.json.JsonOutput
            def q = new FlexibleSearchQuery('''${this.query(filters)}''')
            def rows = flexibleSearchService.search(q).result.collect {
                [
                    pk            : it[0]?.toString(),
                    code          : it[1]?.toString(),
                    customerType  : it[2]?.toString(),
                    orderType     : it[3]?.toString(),
                    status        : it[4]?.toString(),
                ]
            }
            JsonOutput.toJson(rows)
        `, true);
        return JSON.parse(result);
    }

    async getOrderStatus(orderNumber: string): Promise<string | undefined> {
        const [status] = await this.hac.searchColumn(
            `SELECT {s.code} FROM {Order AS o JOIN OrderStatus AS s ON {o.status} = {s.pk}}
             WHERE {o.code} = '${orderNumber}' AND {o.versionID} IS NULL`,
            1,
        );
        return status ?? undefined;
    }

    async waitForStatusIn(page: Page, orderNumber: string, statuses: string[], timeout = 1800): Promise<string> {
        for (let waited = 0; ; waited += 10) {
            const status = await this.getOrderStatus(orderNumber);
            if (status && statuses.includes(status)) {
                console.log(`[HAC] ${orderNumber}: ${status} -> matched`);
                return status;
            }
            console.log(`[HAC] ${orderNumber}: ${status} -> waiting for ${statuses.join('|')}`);
            if (waited >= timeout) {
                throw new Error(`Order ${orderNumber} not moved to ${statuses.join('/')} after ${timeout}s, current status: ${status}`);
            }
            await page.waitForTimeout(10000);
        }
    }

    /** The order status can differ from its consignments' (e.g. order SHIPPING_REQUESTED, Ring placeholder WAITING_FOR_CUSTOMER_INPUT). */
    async waitForConsignmentStatusIn(orderNumber: string, sku: string, statuses: string[], timeout = 1800) {
        const status = async () => {
            const [status] = await this.hac.searchColumn(
                `SELECT {s.code} FROM {ConsignmentEntry AS ce JOIN Consignment AS c ON {ce.consignment} = {c.pk}
                    JOIN Order AS o ON {c.order} = {o.pk} JOIN OrderEntry AS oe ON {ce.orderEntry} = {oe.pk}
                    JOIN Product AS p ON {oe.product} = {p.pk} JOIN ConsignmentStatus AS s ON {c.status} = {s.pk}}
                 WHERE {o.code} = '${orderNumber}' AND {o.versionID} IS NULL AND {p.code} = '${sku}'`, 1);
            return status;
        };
        await expect.poll(status, { message: `${sku} consignment of ${orderNumber}`, timeout: timeout * 1000, intervals: [10000] }).toMatch(new RegExp(`^(${statuses.join('|')})$`));
    }

    /**
     * Run a cronjob and wait for the order to leave its current step.
     *
     * Re-running only helps where the job can still pick the order up - measured on 2026-08-19, the
     * transfer job needed a second run (the first left the order on ORDER_SPLIT past 60s), while the
     * completion job did not: five runs all returned FINISHED/SUCCESS with startTime == endTime, i.e.
     * they selected nothing, and the order sat on WAITING_FOR_FINANCIAL for another six hours. That
     * step waits on the ERP financial update coming in, which no cronjob here can pull, so callers give
     * it one run and a long window instead of hammering it.
     *
     * On SG (2026-08-25) the transfer job took three runs before the consignment left
     * WAITING_FOR_TRANSFER and the SO was posted, so the retry budget is wider than CA needed.
     *
     * The whole run is slow by nature: a Brity job takes 15-20 minutes when the queue is healthy, and
     * an order needs upwards of half an hour end to end. The waits below are sized for that, not for
     * how long a cronjob itself runs.
     */
    private async runCronjobUntilStatus(
        page: Page, orderNumber: string, cronjob: string, targets: string[],
        { maxTries = 4, timeout = 240 } = {},
    ) {
        for (let tries = 1; tries <= maxTries; tries++) {
            const info = await this.hac.runCronjob(cronjob);
            console.log(`[HAC] ${cronjob}: ${info.status}/${info.result} | ${info.lastStartTime} -> ${info.lastEndTime}`);
            const status = await this.waitForStatusIn(page, orderNumber, targets, timeout).catch(() => undefined);
            if (status) return status;
            if (tries < maxTries) console.log(`[HAC] ${orderNumber}: retry ${tries}/${maxTries - 1} ${cronjob}`);
        }
        return this.getOrderStatus(orderNumber);
    }

    async getConsignments(orderNumber: string): Promise<ConsignmentInfo[]> {
        const result = await this.hac.executeGroovy(`
            import groovy.json.JsonOutput
            import de.hybris.platform.servicelayer.search.FlexibleSearchQuery
            def query = new FlexibleSearchQuery('''
                SELECT {c.code}, {s.code}, {c.gerpSalesOrderNr}
                FROM {Consignment AS c JOIN Order AS o ON {c.order} = {o.pk}
                  JOIN ConsignmentStatus AS s ON {c.status} = {s.pk}}
                WHERE {o.code} = '${orderNumber}' AND {o.versionID} IS NULL
            ''')
            query.resultClassList = [String.class, String.class, String.class]
            query.count = 50
            def rows = flexibleSearchService.search(query).result.collect {
                [code: it[0], status: it[1], so: (it[2] ? it[2].toString().trim() : null)]
            }
            return JsonOutput.toJson(rows)
        `, false);
        return JSON.parse(result);
    }

    async getSONumbers(page: Page, orderNumber: string, timeout = 900): Promise<string[]> {
        // a Samsung Care+ consignment gets no SO until the device ships (WAITING_FOR_HW_DELIVERY_SECOND_GI)
        const query = `SELECT {c.gerpSalesOrderNr} FROM {Consignment AS c JOIN Order AS o ON {c.order} = {o.pk}}
                       JOIN ConsignmentStatus AS s ON {c.status} = {s.pk}}
                       WHERE {o.code} = '${orderNumber}' AND {s.code} != 'WAITING_FOR_HW_DELIVERY_SECOND_GI'`;
        for (let waited = 0; ; waited += 10) {
            const values = await this.hac.searchColumn(query);
            console.log(`[HAC] ${orderNumber} SO: ${values.filter(Boolean).join(', ') || '(empty)'}`);
            if (values.length && values.every(v => v && v.trim() != '')) return values as string[];
            if (waited >= timeout) throw new Error(`Unable to get SO numbers for ${orderNumber} after ${timeout}s`);
            await page.waitForTimeout(10000);
        }
    }

    /** Create Brity jobs for the SOs and return immediately — does not poll Brity. */
    async submitBrityJobs(
        api: API,
        soNumbers: string[],
        processName = 'D2C_eStore_NERP_Normal_Process',
    ) {
        const proc = await api.getBrityProcess(processName);
        const jobs: { soNumber: string; jobId: string }[] = [];
        for (const soNumber of soNumbers) {
            const createJobRes = await api.createBrityJob(proc.id, { inNormalSaleOrder: soNumber });
            console.log(`Brity [${processName}] SO=${soNumber} jobId=${createJobRes.jobId}`, new Date().toLocaleString());
            jobs.push({ soNumber, jobId: createJobRes.jobId });
        }
        return jobs;
    }

    /** @deprecated Prefer submitBrityJobs (no wait). Kept for callers that still want to block on Brity. */
    async runBrityJobs(api: API, soNumbers: string[]) {
        const jobs = await this.submitBrityJobs(api, soNumbers);
        for (const { soNumber, jobId } of jobs) {
            await api.waitForBrityJobDone(jobId, 3600);
            console.log(`Brity job done for ${soNumber}:`, new Date().toLocaleString());
        }
    }

    private async runInitialAndTransfer(page: Page, orderNumber: string) {
        const initialJob = this.tokoJob('FinancialInitialUpdateJob');
        const transferJob = this.tokoJob('TransferConsignmentToWarehouseJob');

        await test.step(`Run ${initialJob} cronjob`, async (step) => {
            const status = await this.waitForStatusIn(page, orderNumber, ['WAITING_FOR_SEND_FINANCIAL', ...PAST_SPLIT]);
            if (status != 'WAITING_FOR_SEND_FINANCIAL') return step.skip();
            await this.runCronjobUntilStatus(page, orderNumber, initialJob, PAST_SPLIT);
        });
        await test.step(`Run ${transferJob} cronjob`, async (step) => {
            const status = await this.waitForStatusIn(page, orderNumber, ['ORDER_SPLIT', ...PAST_TRANSFER]);
            if (status != 'ORDER_SPLIT') return step.skip();
            await this.runCronjobUntilStatus(page, orderNumber, transferJob, PAST_TRANSFER);
        });
    }

    private async waitForConsignmentSO(page: Page, orderNumber: string, consignmentCode: string, timeout = 900) {
        for (let waited = 0; ; waited += 10) {
            const cons = (await this.getConsignments(orderNumber)).find(c => c.code === consignmentCode);
            console.log(`[HAC] ${orderNumber} consignment ${consignmentCode}: status=${cons?.status} SO=${cons?.so || '(empty)'}`);
            if (cons?.so) return cons.so;
            if (cons && SKIP_NO_SO.includes(cons.status)) {
                throw new Error(
                    `Consignment ${consignmentCode} is ${cons.status} (no SO until device ships) — skip Brity for now`,
                );
            }
            if (waited >= timeout) {
                throw new Error(`Consignment ${consignmentCode} of ${orderNumber} has no SO after ${timeout}s`);
            }
            await page.waitForTimeout(10000);
        }
    }

    /**
     * Đợi cho đến khi có ít nhất một consignment (chưa past Brity, không phải SKIP_NO_SO) đã có SO.
     * Nếu chưa có → chạy FI + transfer cronjob, kiểm tra lại cho đến khi timeout.
     */
    private async waitForConsignmentWithSO(page: Page, orderNumber: string, timeout = 900) {
        const deadline = Date.now() + timeout * 1000;
        while (Date.now() < deadline) {
            const consignments = await this.getConsignments(orderNumber);
            const ready = consignments.some(c =>
                !PAST_BRITY_CONS.includes(c.status) && !SKIP_NO_SO.includes(c.status) && c.so,
            );
            if (ready) return;
            console.log(`[HAC] ${orderNumber}: no consignment with SO yet → run FI/transfer`);
            await this.runInitialAndTransfer(page, orderNumber);
            await new Promise(resolve => setTimeout(resolve, 10000));
        }
        throw new Error(`Order ${orderNumber} has no consignment with SO after ${timeout}s`);
    }

    /**
     * Phase 1 per consignment (not whole-order SO dump):
     * - already past Brity (SHIPPED / COMPLETED / …) → skip
     * - WAITING_FOR_HW_DELIVERY_SECOND_GI → skip (SC+ waits for device)
     * - SHIPPING_REQUESTED → take that consignment's SO → put Brity
     * - other status without SO → FI + transfer → wait for this consignment's SO → put Brity
     * Dedupes by SO (phone + SC+ monthly can share one). Does not wait for Brity.
     *
     * Default process = full Normal ship. Pass `processName: 'Normal_DO2_Process'` (or use
     * {@link submitOrderToCreateDO}) to only drive SO → DO.
     */
    async submitOrderToBrity(
        page: Page,
        orderNumber: string,
        { processName = 'D2C_eStore_NERP_Normal_Process' }: { processName?: string } = {},
    ) {
        const status = await this.getOrderStatus(orderNumber);
        console.log(`[HAC] ${orderNumber}: ${status}`);
        if (status == 'COMPLETED') {
            return { orderNumber, status, soNumbers: [] as string[], brityJobs: [] as { soNumber: string; jobId: string }[] };
        }

        await this.waitForConsignmentWithSO(page, orderNumber);

        let consignments = await this.getConsignments(orderNumber);
        for (const c of consignments) {
            console.log(`[HAC] ${orderNumber} consignment ${c.code}: ${c.status} SO=${c.so || '(none)'}`);
        }

        const needSO = consignments.filter(c =>
            !PAST_BRITY_CONS.includes(c.status) && !SKIP_NO_SO.includes(c.status) && !c.so,
        );
        if (needSO.length) {
            console.log(`[HAC] ${orderNumber}: ${needSO.length} consignment(s) missing SO → run FI/transfer`);
            await this.runInitialAndTransfer(page, orderNumber);
            consignments = await this.getConsignments(orderNumber);
        }

        const soNumbers: string[] = [];
        const seen = new Set<string>();
        for (const c of consignments) {
            if (PAST_BRITY_CONS.includes(c.status) || SKIP_NO_SO.includes(c.status)) {
                console.log(`[HAC] ${orderNumber} consignment ${c.code}: skip Brity (${c.status})`);
                continue;
            }

            // SHIPPING_REQUESTED → use SO; otherwise (just came from cron) wait until this consignment has SO
            const so = c.status == 'SHIPPING_REQUESTED' && c.so
                ? c.so
                : await this.waitForConsignmentSO(page, orderNumber, c.code);

            if (seen.has(so)) {
                console.log(`[HAC] ${orderNumber} consignment ${c.code}: SO ${so} already queued`);
                continue;
            }
            seen.add(so);
            soNumbers.push(so);
            console.log(`[HAC] ${orderNumber} consignment ${c.code}: queue Brity SO=${so} (${c.status}) → ${processName}`);
        }

        let brityJobs: { soNumber: string; jobId: string }[] = [];
        if (soNumbers.length) {
            brityJobs = await this.submitBrityJobs(new API(page), soNumbers, processName);
        } else {
            console.log(`[HAC] ${orderNumber}: no consignments need Brity submit`);
        }

        const after = await this.getOrderStatus(orderNumber);
        console.log(`[HAC] ${orderNumber}: ${after} after Brity submit (not waiting)`);
        return { orderNumber, status: after, soNumbers, brityJobs };
    }

    /** Put order SOs into Brity `Normal_DO2_Process` only (SO → create DO). Does not wait. */
    async submitOrderToCreateDO(page: Page, orderNumber: string) {
        return this.submitOrderToBrity(page, orderNumber, { processName: 'Normal_DO2_Process' });
    }

    /**
     * Phase 2 (re-run later): print order status; if WAITING_FOR_FINANCIAL run completion cronjob.
     * If Brity has not shipped yet, returns current status without blocking.
     */
    async finishOrder(page: Page, orderNumber: string) {
        const completionJob = this.tokoJob('FinancialCompletionJob');
        let status = await this.getOrderStatus(orderNumber);
        console.log(`[HAC] ${orderNumber}: ${status}`);

        if (status == 'COMPLETED') return { orderNumber, status };

        if (!status || !PAST_BRITY.includes(status)) {
            console.log(`[HAC] ${orderNumber}: Brity/ship not done yet (${status}) — run finishOrder again later`);
            return { orderNumber, status };
        }

        // if (status == 'SHIPPED') {
        //     // ERP moves SHIPPED → WAITING_FOR_FINANCIAL; no local cronjob pulls that.
        //     console.log(`[HAC] ${orderNumber}: SHIPPED — waiting on ERP financial update; re-run finishOrder later`);
        //     return { orderNumber, status };
        // }

        // WAITING_FOR_FINANCIAL
        status = await test.step(`Run ${completionJob} cronjob`, async () => {
            return this.runCronjobUntilStatus(page, orderNumber, completionJob, ['COMPLETED'], {
                maxTries: 4, timeout: 300,
            });
        }) as string | undefined;

        console.log(`[HAC] ${orderNumber}: ${status}`);
        if (status != 'COMPLETED') {
            throw new Error(
                `Order not moved to Completed: ${orderNumber} / ${status}` +
                (status == 'WAITING_FOR_FINANCIAL' ? ' - the ERP financial update never arrived' : ''),
            );
        }
        return { orderNumber, status };
    }

    /**
     * Full path: submit to Brity (no Brity poll), then optionally block until COMPLETED.
     * Default `waitForBrity: false` — use {@link finishOrder} later instead of sitting on Brity.
     */
    async completeOrder(
        page: Page,
        orderNumber: string,
        { waitForBrity = false }: { waitForBrity?: boolean } = {},
    ) {
        const submitted = await this.submitOrderToBrity(page, orderNumber);
        if (submitted.status == 'COMPLETED') return;

        if (!waitForBrity) {
            console.log(`[HAC] ${orderNumber}: Brity submitted — re-run finishOrder('${orderNumber}') later`);
            return;
        }

        // Legacy blocking path
        if (submitted.brityJobs.length) {
            const api = new API(page);
            for (const { soNumber, jobId } of submitted.brityJobs) {
                await api.waitForBrityJobDone(jobId, 3600);
                console.log(`Brity job done for ${soNumber}:`, new Date().toLocaleString());
            }
        }
        await this.waitForStatusIn(page, orderNumber, ['WAITING_FOR_FINANCIAL', 'COMPLETED'], 1200);
        await this.finishOrder(page, orderNumber);
    }
}
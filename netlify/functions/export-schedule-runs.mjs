// export-schedule-runs.mjs — every org's scheduled exports (state §0.342; OPEN_ITEMS §1 item 7.4 part 4e; Jeff, 8 Dec:
// "Like Backups", "Stored, emailed link", "At most once", "Next slot after save", "It stops", "7 days"). Every 15 minutes
// (netlify.toml), on the one site whose JOBS_ENABLED is "true": this file's handler is the trigger — it signs its tick
// for THIS job (_jobTrigger.mjs JOB_TRIGGERS) and hands it to export-schedule-runs-background.mjs, which checks it, takes
// the lease and runs runExportSchedules, stamped by withHeartbeat there.
//
// The read: one cross-tenant statement — each enabled Email schedule's cadence, active_since and last counted slot
// (_exportRun.mjs countedSlotRow), and each org holding a run left 'running', a failure notice queued, a failed slot
// that may be stranded or a file past 7 days — each then handled by its own org id alone. Visited in this order: orgs
// with a due schedule or work a run left, the oldest due slot first; then orgs with files to delete, the oldest first.
// Per org (exportOrg): queued notices first; stranded slots made final; the stale sweep; each due schedule
// (runScheduleExport, oldest slot first, deferred while its worst case does not fit — never cut off half done); the 7-day
// sweep. A read or write that fails fails the org (the run a 500 — Netlify retries; the claims keep a slot from being
// taken twice). What the schedule refuses (its maker left, no Admin to email, a setup it cannot run) is said on the
// schedule, once — a 200.
import { db } from '../../db/index.js';
import { sql } from 'drizzle-orm';
import { dispatchJob } from './_jobDispatch.mjs';
import { DISPATCH_TIMEOUT_MS, BACKGROUND_BUDGET_MS, ORG_CEILING_MS, DB_STEP_MS, RECORD_MS, STORE_PUT_TIMEOUT_MS } from './backup-runs.mjs';
import {
    runScheduleExport, sweepStaleRuns, sweepExportFiles, finalizeStrandedRuns, sendRunNotices, countedSlotRow, STALE_MINUTES,
} from './_exportRun.mjs';
import { readExportCadence, exportDueSlot, exportSlotDue, EXPORT_FILE_DAYS } from '../../src/utils/exportSchedule.js';
import { EXPORT_JOB_MAKER, EXPORT_MAX_ATTEMPTS } from '../../src/utils/exportRun.js';
import { instantOfText } from '../../src/utils/backupRestore.js';
import { dayInZone } from '../../src/utils/dateLocal.js';
import { faultOf } from './_faults.mjs';

export const EXPORT_JOB = 'export-schedule-runs';
export const COUNT_KEYS = Object.freeze(['due', 'deferred', 'taken', 'changed', 'sent', 'partial', 'failed', 'retrying', 'stopped',
    'noRecipients', 'setup', 'swept', 'sweepDeferred', 'stranded', 'notified', 'expired', 'kept', 'retentionDeferred']);

const flag = (v) => v === true || v === 't';
const msOf = (text) => { const iso = instantOfText(text); const v = iso ? Date.parse(iso) : NaN; return Number.isFinite(v) ? v : null; };

/**
 * The orgs to visit and their due schedules: one statement across tenants (timing and flags only — no record).
 * @param {string[]|null} orgIds  limit to these (a test); null is every org
 * @param {Date} now
 * @returns {Promise<{ orgId: string, due: { scheduleId: string, slot: Date }[], pending: boolean, filesAt: number|null }[]>}
 */
export async function schedulesToVisit(orgIds = null, now = new Date()) {
    if (Array.isArray(orgIds) && !orgIds.length) return [];
    const only = Array.isArray(orgIds) ? sql` where org_id in (${sql.join(orgIds.map((id) => sql`${String(id)}`), sql`, `)})` : sql``;
    const res = await db.execute(sql`select org_id, schedule_id, frequency, weekday, day_of_month, time_utc, active_since, failure_kind, last_slot, pending, oldest_file from (
        select s.org_id, s.id as schedule_id, s.frequency, s.weekday, s.day_of_month, s.time_utc, s.active_since::text as active_since, s.failure_kind,
            (select max(r.slot_at) from export_runs r where r.org_id = s.org_id and r.schedule_id = s.id and ${countedSlotRow('r')})::text as last_slot,
            false as pending, null::text as oldest_file
        from export_schedules s
        where s.enabled and s.destination = 'email' and s.frequency is not null and s.active_since is not null
            and s.failure_kind is distinct from 'maker'
        union all
        select org_id, null, null, null, null, null, null, null, null,
            bool_or((status = 'running' and created_at < localtimestamp - ${sql.raw(`interval '${STALE_MINUTES} minutes'`)})
                or notice_state = 'queued'
                or (triggered_by = ${EXPORT_JOB_MAKER} and status = 'failed' and mail_state is null and coalesce(attempts, 0) < ${sql.raw(String(EXPORT_MAX_ATTEMPTS))})),
            (min(created_at) filter (where object_key is not null and status <> 'running' and created_at < localtimestamp - ${sql.raw(`interval '${EXPORT_FILE_DAYS} days'`)}))::text
        from export_runs group by org_id
    ) as visited${only} order by org_id`);
    const rows = Array.isArray(res) ? res : res?.rows || [];
    const at = now instanceof Date ? now : new Date(now);
    const orgs = new Map();
    const orgOf = (id) => { if (!orgs.has(id)) orgs.set(id, { orgId: id, due: [], pending: false, filesAt: null, oldestSlot: null }); return orgs.get(id); };
    for (const r of rows) {
        if (typeof r.org_id !== 'string' || !r.org_id) continue;
        if (r.schedule_id == null) {
            const o = orgOf(r.org_id);
            o.pending = o.pending || flag(r.pending);
            const f = msOf(r.oldest_file);
            if (f != null && (o.filesAt == null || f < o.filesAt)) o.filesAt = f;
            continue;
        }
        const cadence = readExportCadence({ frequency: r.frequency, weekday: r.weekday == null ? null : Number(r.weekday), dayOfMonth: r.day_of_month == null ? null : Number(r.day_of_month), timeUtc: r.time_utc }).cadence;
        const slot = cadence ? exportDueSlot(cadence, at) : null;
        // U13: one stopped for its recipients or its setup, or whose cadence cannot be read (a run stops it — runScheduleExport's
        // setup), only writes a stop: visited after every runnable one, in its org and across orgs.
        const stopped = r.failure_kind === 'recipients' || r.failure_kind === 'setup';
        if (!cadence) { orgOf(r.org_id).due.push({ scheduleId: r.schedule_id, slot: null, stopped: true }); continue; }
        if (slot && exportSlotDue(slot, instantOfText(r.active_since), r.last_slot == null ? null : instantOfText(r.last_slot))) {
            const o = orgOf(r.org_id);
            o.due.push({ scheduleId: r.schedule_id, slot, stopped });
            if (!stopped && (o.oldestSlot == null || slot.getTime() < o.oldestSlot)) o.oldestSlot = slot.getTime();
        }
    }
    const visits = [...orgs.values()].filter((o) => o.due.length || o.pending || o.filesAt != null);
    for (const o of visits) o.due.sort((a, b) => (a.stopped - b.stopped) || ((a.slot?.getTime() ?? 0) - (b.slot?.getTime() ?? 0)));
    // 0: a runnable due schedule or a stale row; 1: stops alone; 2: files alone.
    const rank = (o) => (o.pending || o.due.some((d) => !d.stopped) ? 0 : o.due.length ? 1 : 2);
    const nullsLast = (x, y) => (x === y ? 0 : x == null ? 1 : y == null ? -1 : x - y);
    visits.sort((a, b) => (rank(a) - rank(b))
        || (rank(a) === 0 ? nullsLast(a.oldestSlot, b.oldestSlot) : rank(a) === 2 ? nullsLast(a.filesAt, b.filesAt) : 0)
        || (a.orgId < b.orgId ? -1 : a.orgId > b.orgId ? 1 : 0));
    return visits.map(({ orgId, due, pending, filesAt }) => ({ orgId, due: due.map(({ scheduleId, slot }) => ({ scheduleId, slot })), pending, filesAt }));
}

/**
 * One org's pass. A read or write that fails throws (the org failed); a run's own infrastructure failure (its read,
 * store or record) is answered as `failure`.
 * @returns {Promise<{ counts: object, failure: Error|null }>}
 */
export async function exportOrg(orgId, { due = [], now = new Date(), deadline = Infinity, clock = Date.now, putTimeoutMs = STORE_PUT_TIMEOUT_MS } = {}) {
    const left = () => deadline - clock();
    const counts = Object.fromEntries(COUNT_KEYS.map((k) => [k, 0]));
    let failure = null;
    counts.notified += await sendRunNotices(orgId, { left });
    counts.stranded += await finalizeStrandedRuns(orgId, { left, now });
    counts.notified += await sendRunNotices(orgId, { left });
    const swept = await sweepStaleRuns(orgId, { left });
    counts.swept = swept.swept;
    counts.sweepDeferred = swept.deferred ? 1 : 0;
    for (const { scheduleId, slot } of due) {
        counts.due++;
        // Before its first statement: the read, the roster and a stop's record fit, or it is left for the next run.
        if (left() < 3 * DB_STEP_MS + RECORD_MS) { counts.deferred++; continue; }
        const r = await runScheduleExport(orgId, scheduleId, { trigger: 'slot', slot: slot || new Date(NaN), now, deadline, clock, putTimeoutMs });
        if (r.outcome === 'gone') continue;
        if (Object.prototype.hasOwnProperty.call(counts, r.outcome)) counts[r.outcome]++;
        if (r.outcome === 'failed' && r.error && !failure) failure = r.error;
        if (r.outcome === 'retrying' && !failure) failure = new Error(r.words || 'a run failed and is tried again');
    }
    const files = await sweepExportFiles(orgId, { left, today: dayInZone(now, 'UTC') });
    counts.expired = files.expired;
    counts.kept = files.kept;
    counts.retentionDeferred = files.deferred ? 1 : 0;
    if (!failure && files.kept && !files.expired) failure = new Error(`retention: ${files.kept} export file(s) past ${EXPORT_FILE_DAYS} days would not be removed`);
    return { counts, failure };
}

/**
 * One run over every org (or `orgIds`), each settled on its own, inside `budgetMs` of `started`.
 * @returns {Promise<{ statusCode: number, body: string }>}  500 when any org failed
 */
export async function runExportSchedules({ now = new Date(), orgIds = null, clock = Date.now, started = clock(), budgetMs = BACKGROUND_BUDGET_MS, putTimeoutMs = STORE_PUT_TIMEOUT_MS } = {}) {
    if (!Number.isFinite(started) || !Number.isFinite(budgetMs)) throw new Error('export-schedule-runs: the run has no deadline — started and budgetMs must be numbers.');
    const deadline = started + budgetMs;
    const orgs = await schedulesToVisit(orgIds, now);
    const total = { orgs: orgs.length, visited: 0, orgsDeferred: 0, ...Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])), orgsFailed: 0 };
    for (const { orgId, due } of orgs) {
        if (deadline - clock() < ORG_CEILING_MS) { total.orgsDeferred++; continue; }
        total.visited++;
        try {
            const { counts, failure } = await exportOrg(orgId, { due, now, deadline, clock, putTimeoutMs });
            for (const k of COUNT_KEYS) total[k] += counts[k];
            if (failure) { total.orgsFailed++; console.error(`${EXPORT_JOB}: org ${orgId}: failed —`, faultOf(failure)); }
        } catch (e) {
            total.orgsFailed++;
            console.error(`${EXPORT_JOB}: org ${orgId} failed —`, faultOf(e));
        }
    }
    if (total.orgsFailed) return { statusCode: 500, body: JSON.stringify({ ...total, error: `${total.orgsFailed} org(s) failed — each is tried again on the next run` }) };
    return { statusCode: 200, body: JSON.stringify(total) };
}

export const handler = async () => dispatchJob(EXPORT_JOB, { timeoutMs: DISPATCH_TIMEOUT_MS });

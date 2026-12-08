// backup-runs.mjs — every org's scheduled snapshot (state §0.340, batch 4d; Jeff, 7 Dec: a scheduled function takes each
// org's snapshot at its saved time, deletes past retention, mails its failure address, each org settled on its own;
// every org is backed up — no saved schedule is Daily, 03:00 UTC, kept 30 days). Every 15 minutes (netlify.toml), on the
// one site whose JOBS_ENABLED is "true" — since §0.341 D its background run (below), stamped by withHeartbeat there.
//
// The orgs: one cross-tenant statement — the distinct org ids of the 19 tables a snapshot holds, of backups and of
// backup_schedule (revision 3), with each org's schedule, its newest scheduled snapshot that did not fail and its oldest
// row past its own retention (what retention would delete) — each then handled by its own id alone. Visited in this
// order: the orgs whose slot is due and not taken, or with a stale row or a queued mail (the second review's #3, the
// fifth's #1: an org a run left for the next is first in it), then the orgs with a row past retention, the oldest such row first (the fourth review's #1: an org whose
// retention a run had no time for is ahead of every org with nothing to delete, so each comes in turn), then the rest —
// the oldest newest snapshot, none first (the review's #5). Per org, in order:
//   0. a failure whose mail is queued and not yet tried is mailed now, first (the second review's #2): its audit row
//      says "failure mail queued", and no 'backup.failure_mailed' row names it yet — each one marked by that row BEFORE
//      its mail is tried (the third review's #3: a mark that is not written fails the org and sends nothing; a mark
//      written is never sent again, whatever the mail did);
//   1. its schedule (src/utils/backupSchedule.js readSchedule: a stored value it cannot read runs on its fallback);
//   2. the stale sweep: a 'running' row of any type — a snapshot's or a restore's — older than 15 minutes on the
//      database's clock is set 'failed' (revision 11; the review's #6/#23), at most SWEEP_CAP a pass — in one batch with
//      its rows' audit rows (the fourth review's #2: a batch that fails leaves every row 'running' for the next sweep);
//   3. the due slot (dueSlot), due while no scheduled snapshot of the org that has not failed — or that failed on its
//      last try (the fifth review's #2) — stands at or after it;
//   4. the claim: the slot's row, its id the slot's hash — a second run's insert is a no-op; a failed slot is claimed
//      again while under 3 attempts (revision 11);
//   5. the snapshot (_backupStore.mjs takeSnapshot);
//   6. retention, on every visit (an org left by one pass is swept on the next — the review's #4): rows older than the
//      retention, never the newest stored ready snapshot nor a row still running; the files removed first, then the rows by
//      id AND org in one batch with their one record (the sixth review's #2); at most RETENTION_CAP rows a pass, oldest first. An unreadable retention deletes nothing and records
//      why, on a visit whose slot is due. An org holding only backups rows is swept each run. A pass whose files would
//      not go and that deleted nothing is said ('backup.retention_failed' — one row a UTC day while it lasts, naming
//      every file past retention still stored; the third review's #2) and fails the org, so the run is a 500 (the second
//      review's #1). A pass that tried no row for lack of time is deferred (retentionDeferred), not a pass that ran — and
//      an org whose oldest row past retention is more than a day past it fails when its retention is deferred, its pass
//      started or not (the fourth review's #1), so the heartbeat shows a backlog no run is clearing.
// A failure — swept or in the run — writes 'backup.failed' in the same batch that sets its row 'failed' (the fourth
// review's #2: the row is the mail's queue, so a row is never failed without it — a batch that fails leaves the row
// 'running', said by the stale sweep; a row the update did not set refuses the batch, nothing said — the sixth
// review's #1) and, for a scheduled snapshot, its mail is queued in it ("failure mail queued"):
// marked and mailed at once while the time covers it, else by step 0 on a later visit — once per failed attempt, naming
// its slot. Any org that failed makes the run a 500 (state §0.292); the claims keep Netlify's retry from taking a slot
// twice.
//
// The run's time (revision 12; the review's #4; the third review's #1, #6), as first written for a scheduled function,
// which Netlify ends at 30 s. The deadline is `budgetMs` from `started` — BUDGET_MS (25 s) from the run's own start when
// none is given; since §0.341 D the background run hands it the signed tick and BACKGROUND_BUDGET_MS (below). After the
// deadline only the finish stamp runs (HEARTBEAT_MS, 2 s): in 30 s, 25 + 2 = 27 s, 3 s to spare, and a start stamp of
// DB_STEP_MS before the run's start still ends by 1 + 25 + 2 = 28 s. The allowances: a statement DB_STEP_MS (no statement has a timeout of its own, so this is an
// allowance, not a bound), an audit row RECORD_MS (its insert, the destinations' read, their delivery bounded by
// DELIVERY_TIMEOUT_MS, its record), a mail MAIL_MS (the org's name, then the send, each bounded), a snapshot SNAPSHOT_MS,
// a retention row RETENTION_ROW_MS (two store calls, each bounded by STORE_TIMEOUT_MS, and the row's delete). An org is
// started only while ORG_CEILING_MS is left; its schedule read is the one statement it makes whatever the time. Every
// later step starts only while the time left covers its worst case, the record it then owes (a mark and its mail, a swept
// row's audit row and mail, a claim's failure row) and, before the due read, that read's DB_STEP_MS too (`beforeDue`):
// so no org's pass ends past the deadline (tests/backup-store.test.mjs BS27, every org started from 10 s to 25 s left).
// A step without the time is left for the next run and counted (sweepDeferred, notMailed — mailed on the next visit,
// snapshotDeferred, retentionWaiting, retentionDeferred) — never a step cut off half done with nothing recorded.
//
// The arithmetic. A claim needs SNAPSHOT_MS + RECORD_MS = 10 s + 7 s = 17 s left — the snapshot's worst case (the claim,
// the read, a put that times out at 6 s, the failed settle) and the audit row its failure owes — so every claim starts in
// the first 25 - 17 = 8 s after the run's start. At about 2 s an org with a snapshot (K6's 2,400 rows, UKG's size,
// took 1.3-1.4 s on the test database, 8 Dec) that is about 4 snapshots a run, 16 an hour: orgs sharing one slot are all
// taken inside the health check's 2 h grace (backupSchedule.js HEALTH_GRACE_MS) up to about 2 x 16 = 32 of them; past that
// the last read as not running until their turn — a slot left is first in the next run, never lost. The failure mail is
// not in the claim's reserve (with MAIL_MS too, 25 - 24 = 1 s would be left: about one snapshot a run): a failure the run
// has no time to mail is mailed first on the org's next visit. A retention row needs RETENTION_ROW_MS + RECORD_MS = 20 s
// left, so retention starts in a run's first 5 s: the visit order above hands those seconds to the orgs with rows past
// retention, oldest first, each leaving the order once its rows are gone (tests/backup-store.test.mjs BS29, 40 orgs).
//
// The background run (state §0.341 D; Jeff, 8 Dec: "raise the time limit"). The arithmetic above is the run's within a
// scheduled function's 30 s; the job now runs in a background function, 15 minutes. This file's handler is the trigger:
// on the site whose JOBS_ENABLED is "true" it signs the tick (_jobTrigger.mjs) and POSTs it to
// backup-runs-background.mjs, which checks it, takes the lease (_heartbeat.mjs takeLease — one run a tick, never two at
// once) and runs runBackups with BACKGROUND_BUDGET_MS counted from the signed tick, its snapshots' puts bounded by
// STORE_PUT_TIMEOUT_MS. Netlify's 202 says only that it took the call. A call that was refused or answered nothing else
// is stamped on the job's heartbeat (stampTriggerError) — "was not started" and a 500, which Netlify retries with a new
// tick; one that went unanswered "may not have started" and a 200, never a retry that could start a second run beside
// it. The same arithmetic holds with the larger numbers: a claim needs snapshotMs(STORE_PUT_TIMEOUT_MS) + RECORD_MS
// = 71 s left, so claims start through the run's first 12 min - 71 s.
import { db } from '../../db/index.js';
import { backups, backupSchedule, auditLog } from '../../db/schema.js';
import { and, eq, inArray, asc, desc, ne, like, or, sql } from 'drizzle-orm';
import { stampTriggerError } from './_heartbeat.mjs';
import { signTrigger, TRIGGER_HEADER } from './_jobTrigger.mjs';
import { jobsEnabled, siteKey } from '../../src/utils/jobHealth.js';
import { writeAudit } from './_lib.mjs';
import { streamAudit } from './_auditStream.mjs';
import { randomUUID } from 'node:crypto';
import { DELIVERY_TIMEOUT_MS } from './_auditPayload.mjs';
import { sendEmail, emailTemplates } from './send-email.mjs';
import { orgIdentityFor } from './_orgIdentity.mjs';
import { takeSnapshot, slotBackupId, keyOf, storeRemove, SNAPSHOT_TABLES, JOB_MAKER, STORE_TIMEOUT_MS } from './_backupStore.mjs';
import { readSchedule, dueSlot, slotIsDue, notifyAddressOk, RETENTION_CEILING_DAYS, retentionHeldWords } from '../../src/utils/backupSchedule.js';
import { instantOfText } from '../../src/utils/backupRestore.js';
import { dayInZone } from '../../src/utils/dateLocal.js';

export const HARD_LIMIT_MS = 30_000;    // Netlify ends a scheduled function at 30 s
export const HEARTBEAT_MS = 2_000;      // the heartbeat's finish stamp, after the run (_heartbeat.mjs stampFinish)
export const BUDGET_MS = 25_000;        // from the run's start (`started`) in a 30 s function; the background's is BACKGROUND_BUDGET_MS
export const ORG_CEILING_MS = 10_000;   // an org is started only with this much left: its schedule, the sweep's read, the due read
export const MAIL_TIMEOUT_MS = 5_000;
export const IDENTITY_TIMEOUT_MS = 2_000;   // the mail's org name (orgIdentityFor — Clerk unbounded): none after this
export const MAX_ATTEMPTS = 3;
// Each step's worst case (the review's #4). DB_STEP_MS: one statement's allowance (no statement has a timeout of its own).
export const DB_STEP_MS = 1_000;
export const RECORD_MS = 3 * DB_STEP_MS + DELIVERY_TIMEOUT_MS;          // writeAudit: its insert, the destinations' read, their delivery and its record
export const MAIL_MS = IDENTITY_TIMEOUT_MS + MAIL_TIMEOUT_MS;           // the org's name, then the send
export const snapshotMs = (putMs) => 4 * DB_STEP_MS + putMs;           // the claim, the read, the put, the settle (or the failed one)
export const SNAPSHOT_MS = snapshotMs(STORE_TIMEOUT_MS);
// The background run (§0.341 D4): its budget counted from the signed tick, settled before the next */15 tick; a
// snapshot's put waits up to a minute there; Netlify ends a background function 15 minutes after its entry, and the
// entry is at most the trigger's window (2 minutes) after the tick.
export const BACKGROUND_BUDGET_MS = 720_000;
export const BACKGROUND_HARD_LIMIT_MS = 900_000;
export const STORE_PUT_TIMEOUT_MS = 60_000;
export const DISPATCH_TIMEOUT_MS = 8_000;   // the trigger's call to the background function: Netlify answers 202 at once
export const BACKGROUND_PATH = '/.netlify/functions/backup-runs-background';
export const RETENTION_ROW_MS = 2 * STORE_TIMEOUT_MS + DB_STEP_MS;     // storeRemove's delete and its check, then the row's delete
export const SWEEP_CAP = 5;             // stale rows set failed a pass
export const RETENTION_CAP = 25;        // retention rows a pass
const JOB_NAME = 'Backup job';

// "2026-12-07 03:00 UTC": a slot or a row's time, for the audit row and the mail.
const whenUtc = (iso) => (typeof iso === 'string' && iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : 'an unknown time');
const listed = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const DAY_MS = 24 * 3600e3;
const QUEUED = ' · failure mail queued';
const MAILED_LATER = 'backup.failure_mailed';
const FAILED_FIELDS = { id: backups.id, type: backups.type, attempts: backups.attempts, createdAt: sql`${backups.createdAt}::text` };
const STALE = () => sql`${backups.createdAt} < localtimestamp - interval '15 minutes'`;
// The ceiling (§0.341): the newest stored snapshot is spared only while younger than this — no parameter (BS14's stand).
const YOUNG = () => sql`${backups.createdAt} >= localtimestamp - ${sql.raw(`interval '${RETENTION_CEILING_DAYS} days'`)}`;

/**
 * The orgs to visit: one statement across tenants (revision 3) — the distinct org ids of the 19 tables, of backup_schedule
 * (each `data`: a snapshot is taken; the schedule's own frequency, weekday, time, retention and failure address), of
 * backups (`data` false where it is all an org holds: retention only; its newest scheduled snapshot that did not fail, or
 * that used its last try — backUpOrg's own due read; its oldest row that is not running and not the newest stored ready
 * snapshot — sweepRetention's own rows, the one it keeps left out; whether a row of it is running past 15 minutes — the
 * stale sweep's) and of audit_log (a failure whose mail is queued and that no mark names — step 0's). Ordered here: an
 * org with data whose slot is due and not taken, or with work a run left — a stale row or a queued mail its schedule can
 * send (the fifth review's #1) — first (the second review's #3); then an org whose oldest such row is past its own
 * retention, the oldest first (the fourth review's #1); then the oldest newest snapshot, none first (the review's #5);
 * then by id. Within the first, the oldest newest snapshot first too — after the orgs whose own scheduled claim hung, each
 * of those last (§0.341 D5).
 * @param {string[]|null} orgIds  limit to these (a test, or a hand run on Jeff's go); null is every org
 * @param {Date} now  the run's instant, for the slots and the retention
 * @returns {Promise<{ orgId: string, data: boolean, due: boolean, pending: boolean, overdue: boolean }[]>}  pending: a
 *   stale row or a queued mail; overdue: a row more than a day past the org's retention
 */
export async function orgsToVisit(orgIds = null, now = new Date()) {
    if (Array.isArray(orgIds) && !orgIds.length) return [];
    const NO_TIMES = sql`null::timestamp as last_at, null::timestamp as oldest_at, false as stale, false as queued, false as hung`;
    const NO_SCHEDULE = sql`null::varchar as frequency, null::integer as weekday, null::varchar as time_utc, null::integer as retention_days, null::varchar as notify`;
    const parts = [
        ...SNAPSHOT_TABLES.map(({ table }) => sql`select distinct ${table.orgId} as org_id, true as data, ${NO_TIMES}, ${NO_SCHEDULE} from ${table}`),
        sql`select ${backupSchedule.orgId} as org_id, true as data, ${NO_TIMES}, ${backupSchedule.frequency} as frequency, ${backupSchedule.weekday} as weekday, ${backupSchedule.timeUtc} as time_utc, ${backupSchedule.retentionDays} as retention_days, ${backupSchedule.notifyOnFailure} as notify from ${backupSchedule}`,
        sql`select ${backups.orgId} as org_id, false as data, max(${backups.createdAt}) filter (where ${backups.type} in ('scheduled', 'automated') and (${backups.status} <> 'failed' or coalesce(${backups.attempts}, 0) >= ${sql.raw(String(MAX_ATTEMPTS))})) as last_at, min(${backups.createdAt}) filter (where ${backups.status} <> 'running' and ${backups.id} is distinct from "kept"."id") as oldest_at, bool_or(${backups.status} = 'running' and ${STALE()}) as stale, false as queued, bool_or(${backups.type} in ('scheduled', 'automated') and ${backups.status} = 'running' and ${STALE()}) as hung, ${NO_SCHEDULE} from ${backups} left join (select distinct on (${backups.orgId}) ${backups.orgId} as org_id, ${backups.id} as id from ${backups} where ${backups.status} = 'ready' and ${backups.type} <> 'import' and ${backups.objectKey} is not null and ${YOUNG()} order by ${backups.orgId}, ${backups.createdAt} desc) as "kept" on "kept"."org_id" = ${backups.orgId} group by ${backups.orgId}`,
        sql`select distinct ${auditLog.orgId} as org_id, false as data, null::timestamp as last_at, null::timestamp as oldest_at, false as stale, true as queued, false as hung, ${NO_SCHEDULE} from ${auditLog} where ${auditLog.action} = ${'backup.failed'} and ${auditLog.detail} like ${`%${QUEUED}`} and not exists (select 1 from ${auditLog} as "mailed" where "mailed"."org_id" = ${auditLog.orgId} and "mailed"."action" = ${MAILED_LATER} and "mailed"."entity_id" = ${auditLog.id})`,
    ];
    const only = Array.isArray(orgIds) ? sql` where org_id in (${sql.join(orgIds.map((id) => sql`${String(id)}`), sql`, `)})` : sql``;
    const res = await db.execute(sql`select org_id, bool_or(data) as data, max(last_at)::text as last_at, min(oldest_at)::text as oldest_at, bool_or(stale) as stale, bool_or(queued) as queued, bool_or(hung) as hung, max(frequency) as frequency, max(weekday) as weekday, max(time_utc) as time_utc, max(retention_days) as retention_days, max(notify) as notify from (${sql.join(parts, sql` union all `)}) as visited${only} group by org_id order by org_id`);
    const rows = Array.isArray(res) ? res : res?.rows || [];
    const at = now instanceof Date ? now : new Date(now);
    const msOf = (text) => { const iso = instantOfText(text); const v = iso ? Date.parse(iso) : NaN; return Number.isFinite(v) ? v : null; };
    const flag = (v) => v === true || v === 't';
    const visits = rows.filter((r) => typeof r.org_id === 'string' && r.org_id).map((r) => {
        const data = flag(r.data);
        const held = r.frequency != null || r.weekday != null || r.time_utc != null || r.retention_days != null || r.notify != null;
        const stored = held ? { frequency: r.frequency, weekday: r.weekday == null ? null : Number(r.weekday), timeUtc: r.time_utc, retentionDays: r.retention_days == null ? null : Number(r.retention_days), notifyOnFailure: r.notify } : null;
        const { schedule } = readSchedule(stored);
        const lastMs = msOf(r.last_at);
        const slot = data ? dueSlot(stored, at) : null;
        const due = !!slot && slotIsDue(slot, lastMs == null ? null : new Date(lastMs).toISOString());
        // Work a run left (the fifth review's #1): a row the stale sweep fails, a queued mail step 0 can send.
        const pending = flag(r.stale) || (flag(r.queued) && !!schedule.notifyOnFailure && notifyAddressOk(schedule.notifyOnFailure));
        // Past retention by the schedule as read (a retention it cannot read runs at the 90-day ceiling — §0.341).
        const days = schedule.retentionDays;
        const oldestMs = msOf(r.oldest_at);
        const pastMs = oldestMs != null && oldestMs < at.getTime() - days * DAY_MS ? oldestMs : null;
        const overdue = pastMs != null && pastMs < at.getTime() - (days + 1) * DAY_MS;
        // A scheduled claim of its own still running past 15 minutes: an earlier attempt that hung (§0.341 D5).
        const hung = flag(r.hung);
        return { orgId: r.org_id, data, due, pending, overdue, lastMs, pastMs, hung };
    });
    const rank = (v) => (v.due || v.pending ? 0 : v.pastMs != null ? 1 : 2);
    const nullsFirst = (x, y) => (x === y ? 0 : x == null ? -1 : y == null ? 1 : x - y);
    // Within the first rank, an org whose own scheduled claim hung goes after the orgs with none (§0.341 D5): a snapshot
    // that hangs again holds the run until its end, so the others are taken first.
    visits.sort((a, b) => (rank(a) - rank(b))
        || (rank(a) === 0 ? Number(a.hung) - Number(b.hung) : 0)
        || (rank(a) === 1 ? a.pastMs - b.pastMs : nullsFirst(a.lastMs, b.lastMs))
        || (a.orgId < b.orgId ? -1 : a.orgId > b.orgId ? 1 : 0));
    return visits.map(({ orgId, data, due, pending, overdue }) => ({ orgId, data, due, pending, overdue }));
}

/**
 * The slot a swept scheduled row was claimed for (the review's #7/#22): the slot due at its start under the schedule as
 * stored, when the row's id is that slot's hash (slotBackupId) — else null (the schedule changed since: no slot of it).
 */
export function slotOfRow(orgId, stored, startedIso, id) {
    if (!startedIso) return null;
    const slot = dueSlot(stored || null, startedIso);
    if (!slot) return null;
    try { return slotBackupId(orgId, slot) === id ? slot : null; } catch { return null; }
}

// The org's name for the mail, bounded (IDENTITY_TIMEOUT_MS): a label — none on a failure or a slow read.
async function orgNameBounded(orgId) {
    let timer;
    try {
        return await Promise.race([
            orgIdentityFor(orgId).then((x) => x?.name || '', () => ''),
            new Promise((done) => { timer = setTimeout(() => done(''), IDENTITY_TIMEOUT_MS); }),
        ]);
    } finally { clearTimeout(timer); }
}

// The failure mail (revision 16): the org named by its identity, the slot in UTC — else when the try started — and
// whether it is tried again; no error text. Only to one address that reaches someone (readSchedule left none otherwise).
// Bounded by MAIL_MS. A mail that fails is logged — never the org's failure: the audit row is the record.
async function mailFailure(orgId, schedule, { slotWhen, startedWhen, attempt }) {
    const to = schedule.notifyOnFailure;
    if (!to || !notifyAddressOk(to)) return false;
    const orgName = await orgNameBounded(orgId);
    try {
        await sendEmail({ to, ...emailTemplates.backupFailed({ orgName, slotWhen, startedWhen, attempt, maxAttempts: MAX_ATTEMPTS, orgId }), signal: AbortSignal.timeout(MAIL_TIMEOUT_MS) });
        return true;
    } catch (e) {
        console.error(`backup-runs: org ${orgId}: the failure mail did not go —`, e?.message);
        return false;
    }
}

// An audit row a later run reads as its record (the third review's #3) — a failure's row (the mail's queue) and a mail's
// mark: its insert throws, so the org fails — never writeAudit's swallow. Its delivery to the org's destinations stays
// best-effort (streamAudit's own catch). Within RECORD_MS, as writeAudit.
async function recordAudit(orgId, fields) {
    const [row] = await auditInsert(auditRow(orgId, fields));
    await streamAudit(orgId, row);
}
// The job's one audit_log insert (each row then streamed by its caller), and the row it writes.
const auditInsert = (values) => db.insert(auditLog).values(values).returning();
const auditRow = (orgId, { action, entityType, entityId, entityName, detail }) => ({
    id: 'audit_' + randomUUID(), orgId, action, entityType, entityId: String(entityId || ''), entityName, detail,
    userId: null, userName: JOB_NAME, timestamp: new Date(),
});

/**
 * What a failed row's audit row says (failureRecord's own words, the second review's #2): when it started, the slot a
 * run's own failure names ("Failed: …Z slot"), its try — each null where the words do not say it.
 */
export function failureOfDetail(detail) {
    const text = typeof detail === 'string' ? detail : '';
    const started = / · started (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC/.exec(text);
    const slot = /^Failed: (\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})Z slot/.exec(text);
    const attempt = / · attempt (\d+) of \d+/.exec(text);
    return {
        startedIso: started ? `${started[1]}T${started[2]}:00.000Z` : null,
        slotIso: slot ? `${slot[1]}T${slot[2]}:00.000Z` : null,
        attempt: attempt ? Number(attempt[1]) : null,
    };
}

// Queued failure mails, each marked BEFORE its mail (the third review's #3): a mark not written throws — the org fails,
// nothing sent; a mark written is never read again, so a mail is never sent twice (one that did not go is in the function
// log). One while the time left covers its mark and its mail; the rest stay queued for step 0 on a later visit.
// `items`: { auditId, rowId, startedIso, slotIso, attempt }. Answers how many were tried.
async function mailQueued(orgId, items, { schedule, stored, left, onSent }) {
    let tried = 0;
    for (const it of items) {
        if (left() < RECORD_MS + MAIL_MS) break;
        const slotAt = it.slotIso ? new Date(it.slotIso) : slotOfRow(orgId, stored, it.startedIso, it.rowId);
        const startedWhen = whenUtc(it.startedIso);
        await recordAudit(orgId, {
            action: MAILED_LATER, entityType: 'audit', entityId: it.auditId, entityName: 'Backup failure mail',
            detail: `Failure mail tried — the failure of ${startedWhen}`,
        });
        tried++;
        if (await mailFailure(orgId, schedule, { slotWhen: slotAt ? whenUtc(slotAt.toISOString()) : null, startedWhen, attempt: it.attempt })) onSent();
    }
    return tried;
}

// Step 0 (the second review's #2): this org's 'backup.failed' rows whose mail is queued and that no
// 'backup.failure_mailed' row names yet, oldest first, as many as the time left can mark and mail.
async function mailPending(orgId, { schedule, stored, left, counts }) {
    const to = schedule.notifyOnFailure;
    if (!to || !notifyAddressOk(to)) return;
    const room = Math.min(SWEEP_CAP, Math.floor((left() - DB_STEP_MS) / (RECORD_MS + MAIL_MS)));
    if (room < 1) return;
    const pending = await db.select({ id: auditLog.id, entityId: auditLog.entityId, detail: auditLog.detail }).from(auditLog)
        .where(and(eq(auditLog.orgId, orgId), eq(auditLog.action, 'backup.failed'), like(auditLog.detail, `%${QUEUED}`),
            sql`not exists (select 1 from ${auditLog} as "mailed" where "mailed"."org_id" = ${orgId} and "mailed"."action" = ${MAILED_LATER} and "mailed"."entity_id" = ${auditLog.id})`))
        .orderBy(asc(auditLog.timestamp)).limit(room);
    const items = pending.map((p) => { const f = failureOfDetail(p.detail); return { auditId: p.id, rowId: p.entityId, startedIso: f.startedIso, slotIso: f.slotIso, attempt: f.attempt }; });
    await mailQueued(orgId, items, { schedule, stored, left, onSent: () => { counts.mailedLater++; } });
}
const ENTITY_OF = { scheduled: 'Scheduled snapshot', automated: 'Scheduled snapshot', import: 'Restore' };

// A failed row's audit row, built for the batch that sets the row failed (the fourth review's #2): its id minted here so
// the mail's mark can name it; a scheduled row's mail queued in its words while the org has an address that reaches
// someone. `slot`: the run's own slot (named in `why`); a swept row's is found by its id later (slotOfRow).
function failureRecord(orgId, r, { why, mailable, slot = null }) {
    const started = instantOfText(r.createdAt);
    const mails = r.type === 'scheduled' && mailable;
    return {
        mails,
        item: { auditId: 'audit_' + randomUUID(), rowId: r.id, startedIso: started, slotIso: slot ? slot.toISOString() : null, attempt: r.attempts ?? null },
        values(item) {
            return {
                id: item.auditId, orgId, action: 'backup.failed', entityType: 'backup', entityId: String(r.id || ''),
                entityName: ENTITY_OF[r.type] || 'Manual snapshot',
                detail: `${why} · started ${whenUtc(started)}${r.attempts ? ` · attempt ${r.attempts} of ${MAX_ATTEMPTS}` : ''}${mails ? QUEUED : ''}`,
                userId: null, userName: JOB_NAME, timestamp: new Date(),
            };
        },
    };
}

// The failed rows' check (the sixth review's #1): after the batch's update, in its transaction, a division by zero —
// the transaction refused — unless every row the records name is now failed. The rows were read 'running' (a sweep's
// past 15 minutes, a claim's this run's own), so a row failed here is one this update set.
const EVERY_SET = '22012';   // Postgres's division_by_zero
const codeOf = (e) => e?.code ?? e?.cause?.code;
function everySet(orgId, ids) {
    return db.execute(sql`select 1 / (case when count(*) = ${ids.length} then 1 else 0 end) as every_set from ${backups} where ${backups.id} in (${sql.join(ids.map((id) => sql`${String(id)}`), sql`, `)}) and ${backups.orgId} = ${orgId} and ${backups.status} = 'failed'`);
}

// Rows set failed and their audit rows, in one batch — one transaction: an insert that fails leaves every row as it was
// ('running'), for the next sweep (the fourth review's #2); and a row the update did not set — it finished, or went,
// since it was read — refuses the batch (everySet): nothing set, said or mailed, the rest set on the next sweep, the
// snapshot's own row left as it stands (the sixth review's #1). Then each audit row to the org's destinations
// (best-effort, as writeAudit), and the queued mails while the time covers them. `setFailed`: the update, re-checking
// what it reads. Answers the rows it set — none when refused.
async function failWithRecords(orgId, records, setFailed, { schedule, stored, left, counts }) {
    let results;
    try {
        results = await db.batch([setFailed, everySet(orgId, records.map((x) => x.item.rowId)), ...records.map((x) => auditInsert(x.values(x.item)))]);
    } catch (e) {
        if (codeOf(e) !== EVERY_SET) throw e;
        console.warn(`backup-runs: org ${orgId}: a row finished or went before it could be set failed — none set or said this pass`);
        return [];
    }
    for (const [row] of results.slice(2)) if (row) await streamAudit(orgId, row);
    const queued = records.filter((x) => x.mails).map((x) => x.item);
    const tried = await mailQueued(orgId, queued, { schedule, stored, left, onSent: () => { counts.mailed++; } });
    counts.notMailed += queued.length - tried;
    return results[0] || [];
}

/**
 * Retention (design "Scheduled job"; Jeff: "Age out too" — a restore's row ages out with the rest): this org's rows older
 * than retentionDays on the database's clock, oldest first, but the newest stored ready snapshot — while it is younger than
 * the 90-day ceiling, or on a due visit whose snapshot was deferred (`keepNewest`; §0.341 B1, B4) — and any row still
 * running; each file removed first (a file that would not go keeps its row for the next pass), then the row by id AND
 * org. Bounded (the review's #4): a row starts only while the time left covers its worst case and the audit row then
 * owed, at most RETENTION_CAP a pass — the rest wait for the next. One 'backup.expired' row for the pass names each
 * snapshot deleted by its time, written before a failure is thrown — by an insert that throws (recordAudit; the fifth
 * review's #3: a deletion it cannot record fails the org, what went named in the function log). A pass whose files would not go and that deleted
 * nothing writes 'backup.retention_failed' naming every file past retention still stored (the second review's #1) —
 * one row a UTC day: none when the newest such row is today's (the third review's #2). A pass that started no row for
 * lack of time is `deferred`.
 * A held retention the job cannot read (`unread`: { held }) runs at the ceiling and is said first, before the time gate
 * (B-13), when `sayUnread` and the record's time is left — its action 'backup.retention_skipped' kept (audit-coverage).
 * @param {number} retentionDays  a whole number of days, 1 to 90 — anything else throws (fail closed; §0.341 B-2)
 * @param {{ left?: () => number, sayUnread?: boolean, today?: string, unread?: { held: unknown }|null, keepNewest?: boolean }} opts
 *   the time left in the run; whether an unreadable retention is said; the run's UTC day (YYYY-MM-DD); the held
 *   retention it could not read; whether the newest stored is kept whatever its age (a deferred due snapshot)
 * @returns {Promise<{ expired: number, kept: number, waiting: number, deferred: boolean }>}
 */
export async function sweepRetention(orgId, retentionDays, { left = () => Infinity, sayUnread = true, today = dayInZone(new Date(), 'UTC'), unread = null, keepNewest = false } = {}) {
    if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > RETENTION_CEILING_DAYS) {
        throw new Error(`retention: ${String(retentionDays)} days is not a whole number from 1 to ${RETENTION_CEILING_DAYS}`);
    }
    if (unread && sayUnread && left() >= RECORD_MS) {
        await writeAudit(orgId, {
            action: 'backup.retention_skipped', entityType: 'backup', entityId: `sched_${orgId}`, entityName: 'Backup schedule',
            detail: `${retentionHeldWords(unread.held)} — backups older than ${RETENTION_CEILING_DAYS} days are deleted until one is picked. Pick one in Settings → Data → Backup & restore.`,
            userId: null, userName: JOB_NAME,
        });
    }
    if (left() < 2 * DB_STEP_MS) return { expired: 0, kept: 0, waiting: 0, deferred: true };
    const [newest] = await db.select({ id: backups.id }).from(backups)
        .where(and(eq(backups.orgId, orgId), eq(backups.status, 'ready'), ne(backups.type, 'import'), sql`${backups.objectKey} is not null`,
            keepNewest ? undefined : YOUNG()))
        .orderBy(desc(backups.createdAt)).limit(1);
    const old = (await db.select({ id: backups.id, objectKey: backups.objectKey, createdAt: sql`${backups.createdAt}::text` }).from(backups)
        .where(and(eq(backups.orgId, orgId), ne(backups.status, 'running'),
            sql`${backups.createdAt} < localtimestamp - make_interval(days => ${retentionDays}::int)`))
        .orderBy(asc(backups.createdAt)))
        .filter((r) => !(newest && r.id === newest.id));
    const gone = [];          // the rows to delete: each file removed, or none held
    let kept = 0;             // files that would not go: their rows kept for the next pass
    const removed = new Set();   // the rows whose file this pass removed
    let done = 0;
    for (const r of old) {
        if (done >= RETENTION_CAP || left() < RETENTION_ROW_MS + RECORD_MS) break;
        done++;
        if (r.objectKey) {
            try { await storeRemove(orgId, r.id, r.objectKey); removed.add(r.id); }
            catch (e) { kept++; console.warn(`backup-runs: org ${orgId}: ${r.id}'s file was not removed —`, e?.message); continue; }
        }
        gone.push(r);
    }
    const waiting = old.length - done;
    if (gone.length) {
        const taken = listed(gone.map((r) => whenUtc(instantOfText(r.createdAt))));
        const detail = [
            `${plural(gone.length, 'backup', 'backups')} older than ${retentionDays} days deleted — taken ${taken}`,
            kept ? `${plural(kept, 'file', 'files')} not removed — kept for the next run` : '',
            waiting ? `${waiting} more wait${waiting === 1 ? 's' : ''} for the next pass` : '',
            // The ceiling took the newest stored file (§0.341 B-9): said, so the record shows none was kept.
            !newest && gone.some((r) => r.objectKey) ? `no snapshot younger than ${RETENTION_CEILING_DAYS} days is stored — none was kept` : '',
        ].filter(Boolean).join(' · ');
        // The rows and their one record in one batch — one transaction (the sixth review's #2): a batch that fails deletes
        // no row, so none goes unsaid; each, its file already gone, is deleted with its record on the next pass (storeRemove
        // reads a file not there as removed). The org fails; what this pass removed is in the function log.
        let said;
        try {
            [, [said]] = await db.batch([
                db.delete(backups).where(and(inArray(backups.id, gone.map((r) => r.id)), eq(backups.orgId, orgId))),
                auditInsert(auditRow(orgId, { action: 'backup.expired', entityType: 'backup', entityId: `sched_${orgId}`, entityName: 'Backup schedule', detail })),
            ]);
        } catch (e) {
            console.error(`backup-runs: org ${orgId}: retention removed the files of ${taken}; their rows and record were not written — kept for the next pass —`, e?.message);
            throw e;
        }
        await streamAudit(orgId, said);
    }
    if (!gone.length && kept && left() >= DB_STEP_MS + RECORD_MS) {
        const [last] = await db.select({ at: sql`${auditLog.timestamp}::text` }).from(auditLog)
            .where(and(eq(auditLog.orgId, orgId), eq(auditLog.action, 'backup.retention_failed')))
            .orderBy(desc(auditLog.timestamp)).limit(1);
        if (!last || dayInZone(instantOfText(last.at), 'UTC') !== today) {
            const stored = old.filter((r) => r.objectKey && !removed.has(r.id)).map((r) => whenUtc(instantOfText(r.createdAt)));
            await writeAudit(orgId, {
                action: 'backup.retention_failed', entityType: 'backup', entityId: `sched_${orgId}`, entityName: 'Backup schedule',
                detail: `${plural(kept, 'backup file', 'backup files')} older than ${retentionDays} days would not be removed this run · ${plural(stored.length, 'file', 'files')} past retention still stored — taken ${listed(stored)} · ${stored.length === 1 ? 'its row is' : 'their rows are'} kept, and tried again on every run`,
                userId: null, userName: JOB_NAME,
            });
        }
    }
    // Rows past retention and none started for lack of time: deferred, not a pass that ran (the third review's #2).
    return { expired: gone.length, kept, waiting, deferred: done === 0 && old.length > 0 };
}

export const COUNT_KEYS = Object.freeze(['swept', 'sweepDeferred', 'due', 'snapshotDeferred', 'taken', 'failed', 'expired', 'kept', 'retentionWaiting', 'retentionDeferred', 'mailed', 'notMailed', 'mailedLater', 'retentionSkipped']);

/**
 * One org's pass. A read or write that fails throws (the org failed); a snapshot that failed is answered as `failure`,
 * after its retention ran — the org failed too; so is a retention pass whose files would not go and that deleted none,
 * and a retention deferred while a row is more than a day past it (`overdue`, from orgsToVisit; the fourth review's #1).
 * @param {{ now?: Date, data?: boolean, overdue?: boolean, deadline?: number, clock?: () => number, putTimeoutMs?: number }} opts
 *   deadline: the run's end, on `clock`; putTimeoutMs: its snapshot's put bound (the background's STORE_PUT_TIMEOUT_MS)
 * @returns {Promise<{ counts: object, failure: Error|null }>}
 */
export async function backUpOrg(orgId, { now = new Date(), data = true, overdue = false, deadline = Infinity, clock = Date.now, putTimeoutMs = STORE_TIMEOUT_MS } = {}) {
    const left = () => deadline - clock();
    const counts = Object.fromEntries(COUNT_KEYS.map((k) => [k, 0]));
    const [stored] = await db.select().from(backupSchedule).where(eq(backupSchedule.orgId, orgId)).limit(1);
    const { schedule, notes, fallbacks } = readSchedule(stored || null);
    const mailable = !!schedule.notifyOnFailure && notifyAddressOk(schedule.notifyOnFailure);
    // The steps before the due read keep its statement's time (the third review's #1): they see the time left less it.
    const beforeDue = () => left() - (data ? DB_STEP_MS : 0);

    // A failure an earlier run had no time to mail, first (the second review's #2).
    await mailPending(orgId, { schedule, stored, left: beforeDue, counts });

    // The stale sweep (revision 11; the review's #6/#23 — every type, a restore's row too): compared on the database's
    // clock, this org's rows alone, at most as many as the time left can say; each row set failed in one batch with its
    // audit row (the fourth review's #2). A row 'running' past 15 minutes belongs to a run Netlify has ended (30 s), so
    // nothing finishes it between the read and the batch; the update re-checks it all the same.
    const room = Math.min(SWEEP_CAP, Math.floor((beforeDue() - 2 * DB_STEP_MS) / RECORD_MS));
    if (room < 1) counts.sweepDeferred = 1;
    else {
        const stale = await db.select(FAILED_FIELDS).from(backups)
            .where(and(eq(backups.orgId, orgId), eq(backups.status, 'running'), STALE()))
            .orderBy(asc(backups.createdAt)).limit(room);
        if (stale.length) {
            const records = stale.map((r) => failureRecord(orgId, r, { why: 'Did not finish within 15 minutes', mailable }));
            const swept = await failWithRecords(orgId, records, db.update(backups).set({ status: 'failed' })
                .where(and(inArray(backups.id, stale.map((r) => r.id)), eq(backups.orgId, orgId), eq(backups.status, 'running'), STALE()))
                .returning({ id: backups.id }), { schedule, stored, left: beforeDue, counts });
            counts.swept = swept.length;
        }
    }

    let failure = null;
    if (data) {
        const slot = dueSlot(stored || null, now);
        const [newest] = await db.select({ createdAt: sql`${backups.createdAt}::text` }).from(backups)
            .where(and(eq(backups.orgId, orgId), inArray(backups.type, ['scheduled', 'automated']),
                or(ne(backups.status, 'failed'), sql`coalesce(${backups.attempts}, 0) >= ${MAX_ATTEMPTS}`)))   // a slot that used its last try is taken (review5 #2)
            .orderBy(desc(backups.createdAt)).limit(1);
        if (slot && slotIsDue(slot, newest ? instantOfText(newest.createdAt) : null)) {
            counts.due = 1;
            if (left() < snapshotMs(putTimeoutMs) + RECORD_MS) counts.snapshotDeferred = 1;   // unclaimed: the next run takes it, first
            else failure = await claimAndTake(orgId, { slot, schedule, stored, notes, left, deadline, clock, counts, mailable, putTimeoutMs });
        }
    }
    // Nothing of the org's own left to back up, or its pass done: its backups age out. An unreadable retention runs at
    // the 90-day ceiling (§0.341) and is said on a visit whose slot is due (an org with no data of its own: each visit,
    // as before) — not on every visit. A due visit whose snapshot was deferred keeps the newest stored, whatever its age,
    // until the next visit takes the slot (B4).
    const unreadable = fallbacks.includes('retentionDays');
    const r = await sweepRetention(orgId, schedule.retentionDays, {
        left, sayUnread: !data || counts.due === 1, today: dayInZone(now, 'UTC'),
        unread: unreadable ? { held: stored?.retentionDays ?? null } : null, keepNewest: counts.snapshotDeferred === 1,
    });
    counts.expired = r.expired;
    counts.kept = r.kept;
    // Files that would not go and none deleted: retention has stopped — the org failed, so the heartbeat shows it.
    if (!failure && r.kept && !r.expired) failure = new Error(`retention: ${plural(r.kept, 'backup file', 'backup files')} past ${schedule.retentionDays} days would not be removed`);
    // A backlog more than a day old and no time for it this run: the org failed, so the heartbeat shows it (review4 #1).
    if (!failure && r.deferred && overdue) failure = new Error('retention: a backup more than a day past retention waits — this run had no time for it');
    counts.retentionWaiting = r.waiting;
    counts.retentionDeferred = r.deferred ? 1 : 0;
    counts.retentionSkipped = unreadable ? 1 : 0;
    return { counts, failure };
}

// The claim: its id the slot's hash, so a second run's — or Netlify's retry's — insert writes nothing; a failed slot
// claimed again while under MAX_ATTEMPTS, by this org alone. Then the snapshot; a failure set failed in one batch with its
// audit row (the fourth review's #2 — a batch that fails leaves the row 'running', said by a later sweep). Answers the
// failure.
async function claimAndTake(orgId, { slot, schedule, stored, notes, left, deadline, clock, counts, mailable, putTimeoutMs }) {
    const id = slotBackupId(orgId, slot);
    const claimed = await db.insert(backups)
        .values({ id, orgId, type: 'scheduled', status: 'running', recordCount: 0, sizeBytes: 0, durationMs: 0, triggeredBy: JOB_MAKER, objectKey: keyOf(orgId, id), attempts: 1 })
        .onConflictDoUpdate({
            target: backups.id,
            set: { status: 'running', attempts: sql`coalesce(${backups.attempts}, 0) + 1`, createdAt: sql`localtimestamp`, objectKey: sql`excluded.object_key`, recordCount: 0, sizeBytes: 0, durationMs: 0 },
            setWhere: sql`${backups.status} = 'failed' and ${backups.orgId} = ${orgId} and coalesce(${backups.attempts}, 0) < ${MAX_ATTEMPTS}`,
        })
        .returning({ id: backups.id, attempts: backups.attempts, createdAt: sql`${backups.createdAt}::text` });
    if (!claimed.length) return null;
    try {
        // A failed snapshot's stored file is removed only while the time left still covers its audit row after it.
        await takeSnapshot(orgId, { id, type: 'scheduled', by: JOB_MAKER, claimed: true, cleanupBy: deadline - RECORD_MS, clock, settleFailed: false, putTimeoutMs });
        counts.taken = 1;
        return null;
    } catch (e) {
        const record = failureRecord(orgId, { id, type: 'scheduled', attempts: claimed[0].attempts, createdAt: claimed[0].createdAt },
            { mailable, slot, why: `Failed: ${slot.toISOString().slice(0, 16)}Z slot${notes.length ? ` · ${notes.join(' ')}` : ''}` });
        const set = await failWithRecords(orgId, [record], db.update(backups).set({ status: 'failed' })
            .where(and(eq(backups.id, id), eq(backups.orgId, orgId), eq(backups.status, 'running')))
            .returning({ id: backups.id }), { schedule, stored, left, counts });
        // Not running when set failed: its settle landed though its answer was lost (the sixth review's #1) — not a
        // failure; its row stands as stored, its file with it.
        if (!set.length) { console.warn(`backup-runs: org ${orgId}: the slot's snapshot answered "${e?.message}" but its row was no longer running — not said as failed`); return null; }
        counts.failed = 1;
        return e;
    }
}

/**
 * One run over every org (or `orgIds`), each settled on its own, inside `budgetMs` of `started`.
 * @param {{ now?: Date, orgIds?: string[]|null, clock?: () => number, started?: number, budgetMs?: number, putTimeoutMs?: number }} opts
 *   started: when the run's time counts from, on `clock` — the signed tick in the background run (§0.341 D-4), the run's
 *   own start when none is given; budgetMs: BUDGET_MS, or BACKGROUND_BUDGET_MS there; putTimeoutMs: a snapshot's put bound.
 *   A `started` or `budgetMs` that is no finite number throws (D-a): no run without a deadline.
 * @returns {Promise<{ statusCode: number, body: string }>}  500 when any org failed
 */
export async function runBackups({ now = new Date(), orgIds = null, clock = Date.now, started = clock(), budgetMs = BUDGET_MS, putTimeoutMs = STORE_TIMEOUT_MS } = {}) {
    if (!Number.isFinite(started) || !Number.isFinite(budgetMs)) throw new Error('backup-runs: the run has no deadline — started and budgetMs must be numbers.');
    const deadline = started + budgetMs;
    const orgs = await orgsToVisit(orgIds, now);
    const total = { orgs: orgs.length, visited: 0, deferred: 0, ...Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])), orgsFailed: 0 };
    for (const { orgId, data, overdue } of orgs) {
        if (deadline - clock() < ORG_CEILING_MS) {
            total.deferred++;
            // A backlog more than a day old and no time to start the org: failed, so the heartbeat shows it (review4 #1).
            if (overdue) { total.orgsFailed++; console.error(`backup-runs: org ${orgId}: a backup more than a day past retention waits — not started this run`); }
            continue;
        }
        total.visited++;
        try {
            const { counts, failure } = await backUpOrg(orgId, { now, data, overdue, deadline, clock, putTimeoutMs });
            for (const k of COUNT_KEYS) total[k] += counts[k];
            if (failure) { total.orgsFailed++; console.error(`backup-runs: org ${orgId}: failed —`, failure?.message); }
        } catch (e) {
            total.orgsFailed++;
            console.error(`backup-runs: org ${orgId} failed —`, e?.message);
        }
    }
    if (total.orgsFailed) return { statusCode: 500, body: JSON.stringify({ ...total, error: `${total.orgsFailed} org(s) failed — each is tried again on the next run` }) };
    return { statusCode: 200, body: JSON.stringify(total) };
}

/**
 * The trigger (§0.341 D1): the scheduled function hands its tick to the background run. Off where JOBS_ENABLED is not
 * "true" — the wrapper's own words, no stamp. Else ONE instant: signed as its ISO, handed to the stamp as a Date.
 * Exactly 202 is Netlify taking the call (not that the run started or passed its check) — 200 `{ dispatched: true }`.
 * Any other answer, a redirect, no URL or no key: nothing started — stamped "was not started" and a 500 (Netlify retries
 * with a new tick). No answer (the timeout, a throw): stamped "may not have started" and a 200 `{ dispatched: 'unknown' }`
 * — a 500 would buy a retry that signs a new tick and may start a second run (D-d). A stamp that fails is logged.
 * @param {{ env?: object, fetchFn?: typeof fetch, now?: Date }} opts
 */
export async function dispatchRun({ env = process.env, fetchFn = fetch, now = new Date() } = {}) {
    if (!jobsEnabled(env)) {
        console.log('backup-runs: skipped — JOBS_ENABLED is not "true" on this site');
        return { statusCode: 200, body: JSON.stringify({ skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' }) };
    }
    const site = siteKey(env);
    const stamp = async (words) => {
        try { await stampTriggerError(site, 'backup-runs', now, words); }
        catch (e) { console.error(`backup-runs@${site}: the trigger's error stamp failed —`, e?.message); }
    };
    const notStarted = async (why) => {
        const error = `The background run was not started: ${why}`;
        await stamp(error);
        return { statusCode: 500, body: JSON.stringify({ dispatched: false, error }) };
    };
    const base = typeof env.URL === 'string' ? env.URL.trim().replace(/\/+$/, '') : '';
    if (!base) return notStarted('the site has no URL (URL is not set)');
    let signed;
    try { signed = signTrigger({ at: now.toISOString(), site }, env); }
    catch { return notStarted('no signing key (SETTINGS_ENCRYPTION_KEY is not set)'); }
    let res;
    try {
        res = await fetchFn(base + BACKGROUND_PATH, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', [TRIGGER_HEADER]: signed.signature },
            body: signed.body,
            redirect: 'manual',
            signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS),
        });
    } catch (e) {
        const why = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? `no answer within ${DISPATCH_TIMEOUT_MS / 1000} s` : `the call failed (${e?.message || 'no reason given'})`;
        const error = `The background run may not have started: ${why}`;
        await stamp(error);
        return { statusCode: 200, body: JSON.stringify({ dispatched: 'unknown', error }) };
    }
    if (res.status === 202) return { statusCode: 200, body: JSON.stringify({ dispatched: true }) };
    const redirected = res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400);
    return notStarted(redirected ? `the call was redirected (status ${res.status})` : `the call was answered ${res.status}`);
}

export const handler = async () => dispatchRun();

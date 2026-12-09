// _exportRun.mjs — an export's file and a scheduled export's run (state §0.342; OPEN_ITEMS §1 item 7.4 part 4e; Jeff,
// 8 Dec: "Stored, emailed link", "Every export", "At most once", "It stops", "7 days", "Its recipients", "Yes, once",
// "Skip the presser", "Accept all").
//
//   buildExportFile        the one file rule — the ad-hoc Download now, a schedule's Run now and its slot: the scope's
//                          table and the five person tables read in one read-only moment, an erased person and what is
//                          theirs left out (exportRun.js exportPlan, the backups' rule), every column but the org id
//   runScheduleExport      a slot's run (the job) and a Run now (export-schedules.mjs ?run=1), every step shared:
//     1. the schedule re-read by id AND org;  2. what stops it (the maker — only a save ends that; a slot no longer
//     due; a setup it cannot run);  3. one roster read: the maker and each recipient checked again now;  4. the claim —
//     a slot's id is its hash (a second claim writes nothing; a failed slot claimed again only before its send mark,
//     under EXPORT_MAX_ATTEMPTS), in one batch with a guard that the schedule still runs it; a Run now's id is the
//     screen's;  5. the file read, built and stored (exports/<org>/<run>.<ext>);  6. THE RECORD, before any mail: the
//     run marked ('marked') with its audit row in one batch — from here the slot is never claimed again;  7. the mails,
//     one address each, concurrently, each bounded;  8. the settle — the run, the schedule's stamp and its audit row in
//     one statement; a send whose answer never came is "may have been sent", never sent again;  9. a final failure's
//     notice to its recipients, queued in the statement that made it final, marked before it is sent, sent once.
//   stopSchedule           "It stops": a schedule whose maker left, whose recipients are gone, or whose setup cannot
//                          run is said once (one audit row while the stop stands); no mail
//   sweeps                 a run left 'running' (stale), a failed slot the claim can no longer retry (stranded), files
//                          past 7 days (retention), queued notices
//
// No statement reads or writes another org: every one names the org. A read that fails throws (state §0.292).
import { db } from '../../db/index.js';
import {
    exportRuns, exportSchedules, users, auditLog,
    accounts, contacts, opportunities, tasks, activities, leads, dispatchTechnicians, dispatchCustomers,
} from '../../db/schema.js';
import { and, or, eq, sql, asc, desc, inArray, getTableColumns } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import { auditValues, recordAudit } from './_lib.mjs';
import { streamAudit } from './_auditStream.mjs';
import { sendEmail, emailTemplates } from './send-email.mjs';
import { orgNameWithin } from './_orgIdentity.mjs';
import { exportKeyOf, exportPut, exportRemove, readOrgRows, ERASURES, STORE_TIMEOUT_MS } from './_backupStore.mjs';
import { DB_STEP_MS, RECORD_MS, MAIL_TIMEOUT_MS, IDENTITY_TIMEOUT_MS, RETENTION_ROW_MS, SWEEP_CAP, RETENTION_CAP } from './backup-runs.mjs';
import { csvText, BYTE_ORDER_MARK } from '../../src/utils/csvCells.js';
import { instantOfText } from '../../src/utils/backupRestore.js';
import { dayInZone } from '../../src/utils/dateLocal.js';
import {
    RUN_FORMATS, EXPORT_FILE_DAYS, readExportCadence, exportDueSlot, exportSlotDue, exportRunRefusal,
    makerOf, makerStanding, recipientStanding,
} from '../../src/utils/exportSchedule.js';
import {
    READ_PLAN, exportPlan, erasedRunWords, exportRunnersOf, skippedWords, outcomeOfSend, settleOf, FAILURE_WHY,
    exportRunName, EXPORT_JOB_MAKER, EXPORT_JOB_NAME, EXPORT_MAX_ATTEMPTS, RUN_NOW_ID_RE,
} from '../../src/utils/exportRun.js';

export const READ_MS = 10_000;            // an export's read: its transaction's own statement timeout (8 Dec: 1,576 rows in 199 ms)
export const RUN_NOW_BUDGET_MS = 50_000;  // a Run now, inside Netlify's 60-second function (Jeff: "Accept all" (6))
export const STALE_MINUTES = 15;          // a run still 'running' after this belongs to a function Netlify has ended
export const TOO_OLD_DAYS = 1;            // a run left unfinished longer than this gets no late notice (Jeff: "Accept all" (4))

/** A run's worst case, from its claim to its notice: the claim, the read, the put, the mark, the org's name, the mails,
 *  the settle and the notice (the sends concurrent, each bounded by MAIL_TIMEOUT_MS). */
export const exportRunMs = (putMs) => 5 * DB_STEP_MS + READ_MS + putMs + IDENTITY_TIMEOUT_MS + 2 * RECORD_MS + 2 * MAIL_TIMEOUT_MS;

const left0 = () => Infinity;
const codeOf = (e) => e?.code ?? e?.cause?.code;
const GUARD_TRIPPED = '22012';   // Postgres's division_by_zero: a batch's guard refused it — the batch wrote nothing
const rowsOf = (res) => (Array.isArray(res) ? res : Array.isArray(res?.rows) ? res.rows : []);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const listed = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const whenUtc = (iso) => (typeof iso === 'string' && iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : 'an unknown time');
const why = (e, key) => Object.assign(e instanceof Error ? e : new Error(String(e)), { why: e?.why || key });

// ── The file ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Scope → its table (the ad-hoc POST's map, moved here; EXPORT_SCOPES holds the same keys — PARITY). */
export const SCOPE_TABLE = Object.freeze({ accounts, contacts, opportunities, tasks, activities, leads });
const PERSON_ENTRY = Object.freeze({ contacts, leads, users, technicians: dispatchTechnicians, customers: dispatchCustomers });
const tableOf = (key) => SCOPE_TABLE[key] || PERSON_ENTRY[key];

// Every column but the org's id (state §0.337) — "a full dump of every column" (Jeff: "Accept all"; tests/export-columns).
export const SKIP_COLS = new Set(['orgId']);

/** An array of rows as a CSV string, every column but the org's id, each cell by the one rule (src/utils/csvCells.js). */
export function rowsToCsv(rows) {
    if (!rows || rows.length === 0) return '';
    const allKeys = Object.keys(rows[0]).filter((k) => !SKIP_COLS.has(k));
    return csvText(allKeys, rows.map((r) => allKeys.map((k) => r[k])));
}

/** The JSON file's rows: every column but the org's id, as the CSV leaves it out. */
export const rowsForJson = (rows) => (rows || []).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !SKIP_COLS.has(k))));

/** A size in words: "512 B", "1.5 KB", "2.0 MB". */
export function fmtSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

/** The keys of a table's date columns — read as text (`::text`), each turned back into its instant here. */
export const dateKeysOf = (table) => Object.entries(getTableColumns(table)).filter(([, c]) => c.dataType === 'date').map(([k]) => k);

/**
 * Each date column's text as its instant (the database's clock is UTC; instantOfText): a Date, as the driver's select
 * handed the ad-hoc file before — never one read on the process's own clock (state §0.91). Text it cannot read throws:
 * the run fails ('dates') rather than write a wrong date.
 */
export function instantsOf(rows, keys) {
    return rows.map((r) => {
        const out = { ...r };
        for (const k of keys) {
            const v = out[k];
            if (v == null) continue;
            const iso = instantOfText(v);
            if (!iso) throw why(new Error(`a ${k} could not be read`), 'dates');
            out[k] = new Date(iso);
        }
        return out;
    });
}

/**
 * The one file rule (all three paths): the scope's table and the person tables read in one read-only moment, the
 * erasure plan, the dates, the file. Throws with `why` 'read' or 'dates' (FAILURE_WHY's keys).
 * @returns {Promise<{ payload: string, contentType: string, ext: string, rowCount: number, sizeBytes: number, counts: object|null, notes: string[] }>}
 */
export async function buildExportFile(orgId, scope, format) {
    if (typeof scope !== 'string' || !Object.prototype.hasOwnProperty.call(SCOPE_TABLE, scope)) throw why(new Error('not a scope'), 'setup');
    if (!RUN_FORMATS.includes(format)) throw why(new Error('not a format'), 'setup');
    const plan = READ_PLAN[scope];
    let read;
    try {
        read = await readOrgRows(orgId, plan.tables.map((key) => ({ key, table: tableOf(key) })), { erasures: plan.erasures, statementTimeoutMs: READ_MS });
    } catch (e) { throw why(e, 'read'); }
    const tables = { dispatch: {} };
    for (const key of plan.tables) {
        if (key === 'technicians' || key === 'customers') tables.dispatch[key] = read.get(key);
        else tables[key] = read.get(key);
    }
    if (plan.erasures) tables.erasures = read.get(ERASURES);
    let planned;
    try { planned = exportPlan(scope, tables); } catch (e) { throw why(e, 'read'); }
    const rows = instantsOf(planned.rows, dateKeysOf(SCOPE_TABLE[scope]));
    const payload = format === 'JSON' ? JSON.stringify(rowsForJson(rows), null, 2) : BYTE_ORDER_MARK + rowsToCsv(rows);
    return {
        payload,
        contentType: format === 'JSON' ? 'application/json' : 'text/csv',
        ext: format === 'JSON' ? 'json' : 'csv',
        rowCount: rows.length,
        sizeBytes: Buffer.byteLength(payload, 'utf8'),
        counts: planned.counts,
        notes: erasedRunWords(planned.counts),
    };
}

// ── Ids and the counted slot ──────────────────────────────────────────────────────────────────────────────────────────

/** A slot's run id: 'xr_' + the first 24 hex of sha256(org|schedule|slot ISO) — the slot's claim (a second is a no-op). */
export function slotRunId(orgId, scheduleId, slot) {
    const at = slot instanceof Date ? slot : new Date(slot);
    if (Number.isNaN(at.getTime())) throw new Error('_exportRun.slotRunId: the slot cannot be read.');
    return `xr_${createHash('sha256').update(`${orgId}|${scheduleId}|${at.toISOString()}`).digest('hex').slice(0, 24)}`;
}

// A slot is TAKEN by a job row that holds it, unless that row failed before its send mark with a try left — the claim's
// own setWhere is this fragment's negation (U17): one rule for the job's due read, the GET's lastSlotAt and the claim.
const MAX = sql.raw(String(EXPORT_MAX_ATTEMPTS));
export const countedSlotRow = (r = 'export_runs') => sql`(${sql.raw(r)}.triggered_by = ${EXPORT_JOB_MAKER} and ${sql.raw(r)}.slot_at is not null and not (${sql.raw(r)}.status = 'failed' and ${sql.raw(r)}.mail_state is null and coalesce(${sql.raw(r)}.attempts, 0) < ${MAX}))`;
/** The schedule's last counted slot as text — `s` the schedule's alias in the outer statement. */
export const lastSlotOf = (s) => sql`(select max(r.slot_at)::text from export_runs r where r.org_id = ${sql.raw(s)}.org_id and r.schedule_id = ${sql.raw(s)}.id and ${countedSlotRow('r')})`;

// ── What an answer holds (U3) ─────────────────────────────────────────────────────────────────────────────────────────
// Every answer carrying a schedule or a run reads it through these, after its write: each instant as the database's
// text, turned into its ISO instant here (never through the process's clock, state §0.91), and never a file's key.

const isoOf = (t) => (t == null ? null : instantOfText(String(t)));
const truthy = (v) => v === true || v === 't' || v === 'true';

/** A schedule's columns as answered: its instants as text, its last counted slot, and a slot being tried again. */
export const SCHEDULE_OUT = {
    id: exportSchedules.id, name: exportSchedules.name, scope: exportSchedules.scope, cadence: exportSchedules.cadence,
    destination: exportSchedules.destination, format: exportSchedules.format, enabled: exportSchedules.enabled,
    status: exportSchedules.status, lastError: exportSchedules.lastError, lastSize: exportSchedules.lastSize,
    createdBy: exportSchedules.createdBy, frequency: exportSchedules.frequency, weekday: exportSchedules.weekday,
    dayOfMonth: exportSchedules.dayOfMonth, timeUtc: exportSchedules.timeUtc, recipientIds: exportSchedules.recipientIds,
    failureKind: exportSchedules.failureKind,
    lastRunAt: sql`${exportSchedules.lastRunAt}::text`, createdAt: sql`${exportSchedules.createdAt}::text`,
    updatedAt: sql`${exportSchedules.updatedAt}::text`, activeSince: sql`${exportSchedules.activeSince}::text`,
    lastSlotAt: lastSlotOf('export_schedules'),
    // U17: the latest slot that failed before its send mark with a try left — the job tries it again on its next pass.
    retryAttempt: sql`(select r.attempts from export_runs r where r.org_id = export_schedules.org_id and r.schedule_id = export_schedules.id
        and r.triggered_by = ${EXPORT_JOB_MAKER} and r.status = 'failed' and r.mail_state is null and coalesce(r.attempts, 0) < ${MAX}
        order by r.slot_at desc limit 1)`,
};

/** A schedule row as answered (pure): ISO instants, its cadence's notes, its retry, and its maker's name and standing
 *  when the roster was read (`roster` null: the label read failed — both keys left out, the screen says "not known"). */
export function scheduleOut(r, roster) {
    const { retryAttempt, ...row } = r;
    const out = {
        ...row,
        lastRunAt: isoOf(row.lastRunAt), createdAt: isoOf(row.createdAt), updatedAt: isoOf(row.updatedAt),
        activeSince: isoOf(row.activeSince), lastSlotAt: isoOf(row.lastSlotAt),
        cadenceNotes: readExportCadence(row).notes,
        retrying: retryAttempt == null ? null : { attempt: Number(retryAttempt), of: EXPORT_MAX_ATTEMPTS },
    };
    if (Array.isArray(roster)) {
        const maker = makerOf(roster, row.createdBy);
        out.makerName = maker?.name || null;
        out.makerStanding = makerStanding(maker, row.createdBy);
    }
    return out;
}

/** This org's schedules (or `ids`), newest first, as answered. The makers' names are a label (§0.292): a roster read
 *  that fails leaves them out, never the schedules. */
export async function schedulesOut(orgId, ids = null) {
    const rows = await db.select(SCHEDULE_OUT).from(exportSchedules)
        .where(and(eq(exportSchedules.orgId, orgId), Array.isArray(ids) ? inArray(exportSchedules.id, ids.length ? ids : ['']) : undefined))
        .orderBy(desc(exportSchedules.createdAt));
    let roster = null;
    if (rows.length) {
        try {
            roster = await db.select({ id: users.id, clerkUserId: users.clerkUserId, name: users.name, role: users.role, active: users.active })
                .from(users).where(eq(users.orgId, orgId));
        } catch (e) { console.warn('export-schedules: the makers could not be read:', e?.message); }
    }
    return rows.map((r) => scheduleOut(r, roster));
}

// A run holds a file the page offers: stored, sent and under 7 days.
const HOLDS_FILE = sql`(${exportRuns.objectKey} is not null and ${exportRuns.mailState} is not null
        and ${exportRuns.createdAt} >= localtimestamp - ${sql.raw(`interval '${EXPORT_FILE_DAYS} days'`)})`;

/** A run's columns as answered: never its file's key — whether it has one (`hasFile`: stored, sent and under 7 days). */
export const RUN_OUT = {
    id: exportRuns.id, scheduleId: exportRuns.scheduleId, name: exportRuns.name, scope: exportRuns.scope, format: exportRuns.format,
    triggeredBy: exportRuns.triggeredBy, rowCount: exportRuns.rowCount, sizeBytes: exportRuns.sizeBytes, durationMs: exportRuns.durationMs,
    status: exportRuns.status, errorMsg: exportRuns.errorMsg, attempts: exportRuns.attempts, mailState: exportRuns.mailState,
    recipients: exportRuns.recipients,
    createdAt: sql`${exportRuns.createdAt}::text`, slotAt: sql`${exportRuns.slotAt}::text`,
    hasFile: HOLDS_FILE,
};

const namesWith = (recipients, outcomes) => (Array.isArray(recipients) ? recipients : [])
    .filter((x) => x && outcomes.includes(x.outcome)).map((x) => (typeof x.name === 'string' && x.name) || 'A member');

/** A run row as answered (pure): ISO instants, its file's standing, and whom it reached by name. */
export function runOut(r) {
    const hasFile = truthy(r.hasFile);
    return {
        ...r,
        createdAt: isoOf(r.createdAt), slotAt: isoOf(r.slotAt), hasFile,
        fileGone: r.mailState != null && !hasFile,
        sentNames: namesWith(r.recipients, ['sent']),
        unsureNames: namesWith(r.recipients, ['unknown']),
        missedNames: namesWith(r.recipients, ['refused', 'notTried']),
    };
}

/** This org's runs (or `ids`), newest first, as answered — at most `limit`; `withFiles` the newest `limit` and every run
 *  whose file is still kept (review #10: the 7 days the page and the email promise), at most WITH_FILES_CAP. */
const WITH_FILES_CAP = 500;
export async function runsOut(orgId, { ids = null, limit = 20, withFiles = false } = {}) {
    const newest = sql`${exportRuns.id} in (select r.id from export_runs r where r.org_id = ${orgId} order by r.created_at desc limit ${limit})`;
    const rows = await db.select(RUN_OUT).from(exportRuns)
        .where(and(eq(exportRuns.orgId, orgId), Array.isArray(ids) ? inArray(exportRuns.id, ids.length ? ids : ['']) : undefined,
            withFiles ? or(newest, HOLDS_FILE) : undefined))
        .orderBy(desc(exportRuns.createdAt)).limit(withFiles ? WITH_FILES_CAP : limit);
    return rows.map(runOut);
}

// Who ran each export, by member name (state §0.337; CLAUDE.md: a message names who acted by member name, never a
// Clerk id): `byName` the member of THIS org whose Clerk id ran it, null when none is (a member since removed). A slot's
// run is the job's — named by its schedule on the screen (runByWords), never looked up. One read of this org's roster,
// names and Clerk ids only. A read that fails throws — never a list naming no one; each caller catches it and answers
// its runs unnamed (the name a label, §0.292), the screen saying "Not known" (src/utils/runMaker.js).
const ranByMember = (r) => !!r.triggeredBy && r.triggeredBy !== EXPORT_JOB_MAKER;
export async function runsNamed(rows, orgId) {
    if (!rows.some(ranByMember)) return rows;
    const roster = await db.select({ clerkUserId: users.clerkUserId, name: users.name }).from(users).where(eq(users.orgId, orgId));
    return namedRuns(rows, roster);
}

/** Each run with its maker's name from the roster read (pure; the unit suite runs it): null for a maker no member is. */
export function namedRuns(rows, roster) {
    const named = new Map((roster || []).filter((m) => m.clerkUserId).map((m) => [m.clerkUserId, m.name || null]));
    return rows.map((r) => (ranByMember(r) ? { ...r, byName: named.get(r.triggeredBy) ?? null } : r));
}

// ── Writes that carry their own record ────────────────────────────────────────────────────────────────────────────────

const AUDIT_RETURNING = sql.raw(`returning id, org_id as "orgId", action, entity_type as "entityType", entity_id as "entityId",
    entity_name as "entityName", detail, user_id as "userId", user_name as "userName", "timestamp"`);

// One statement: a CTE `changed` (an update returning id and name), then the audit row for each row it changed — a row
// the update did not touch is never said (U9). `extra` CTEs may follow `changed` (a schedule stamp naming it).
async function writeWithAudit(orgId, update, { action, entityType, detail, userId = null, userName = EXPORT_JOB_NAME, extra = [] }) {
    const more = sql.join(extra.map((x) => sql`, ${x}`), sql``);
    const res = await db.execute(sql`with changed as (${update})${more}
        insert into audit_log (id, org_id, action, entity_type, entity_id, entity_name, detail, user_id, user_name, "timestamp")
        select ${'audit_' + randomUUID()}, ${orgId}, ${action}, ${entityType}, changed.id, changed.name, ${detail}, ${userId}, ${userName}, localtimestamp
        from changed ${AUDIT_RETURNING}`);
    const rows = rowsOf(res);
    for (const row of rows) await streamAudit(orgId, row);
    return rows;
}

// The schedule's stamp after a run settles or fails — never over a newer run's (its start compared, U8), never past a
// 'maker' stop (only a save ends one, U5): last run, size, status, why. `kind` null: a good run — every failure but the
// maker's cleared.
function scheduleStamp({ orgId, scheduleId, runCreatedText, size = null, kind, words }) {
    const keep = sql.raw(`failure_kind = 'maker'`);
    return sql`stamped as (update export_schedules set
            last_run_at = ${runCreatedText}::timestamp,
            last_size = coalesce(${size}, last_size),
            status = case when ${keep} then status else ${kind ? 'failing' : 'ok'} end,
            failure_kind = case when ${keep} then failure_kind else ${kind}::varchar end,
            last_error = case when ${keep} then last_error else ${words}::text end
        where id = ${scheduleId} and org_id = ${orgId} and (last_run_at is null or last_run_at <= ${runCreatedText}::timestamp)
            and exists (select 1 from changed)
        returning id)`;
}

/**
 * "It stops" (and no recipients, and a setup it cannot run): the schedule failing with `kind` and the words, in one
 * statement with its 'export.schedule_failing' row — written only when the stamp changed, so a stop that stands writes
 * nothing on later ticks; a 'maker' stop is never written over by another kind (only a save ends it). No mail.
 */
export async function stopSchedule(orgId, scheduleId, kind, words) {
    const rows = await writeWithAudit(orgId, sql`update export_schedules set status = 'failing', failure_kind = ${kind}, last_error = ${words}
        where id = ${scheduleId} and org_id = ${orgId}
            and (failure_kind is distinct from ${kind} or last_error is distinct from ${words})
            and (failure_kind is distinct from 'maker' or ${kind} = 'maker')
        returning id, name`, { action: 'export.schedule_failing', entityType: 'export_schedule', detail: words });
    return rows.length > 0;
}

// ── The run ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const SCHEDULE_READ = {
    id: exportSchedules.id, name: exportSchedules.name, scope: exportSchedules.scope, format: exportSchedules.format,
    destination: exportSchedules.destination, enabled: exportSchedules.enabled, cadence: exportSchedules.cadence,
    frequency: exportSchedules.frequency, weekday: exportSchedules.weekday, dayOfMonth: exportSchedules.dayOfMonth,
    timeUtc: exportSchedules.timeUtc, recipientIds: exportSchedules.recipientIds, createdBy: exportSchedules.createdBy,
    failureKind: exportSchedules.failureKind, lastError: exportSchedules.lastError,
    activeSince: sql`${exportSchedules.activeSince}::text`, lastSlotAt: lastSlotOf('export_schedules'),
};

/** This org's members a run names: its recipients, its maker and (Run now) its presser — one read, which throws. */
export async function rosterFor(orgId, { ids = [], clerkIds = [] }) {
    const idList = [...new Set(ids.filter((x) => typeof x === 'string' && x))];
    const clerkList = [...new Set(clerkIds.filter((x) => typeof x === 'string' && x))];
    if (!idList.length && !clerkList.length) return [];
    const named = [];
    if (idList.length) named.push(inArray(users.id, idList));
    if (clerkList.length) named.push(inArray(users.clerkUserId, clerkList));
    return db.select({ id: users.id, clerkUserId: users.clerkUserId, name: users.name, role: users.role, active: users.active, email: users.email })
        .from(users).where(and(eq(users.orgId, orgId), named.length === 1 ? named[0] : sql`(${named[0]} or ${named[1]})`));
}

const stoppedWords = (maker) => `Stopped: ${maker.name ? `${maker.name}, who made it,` : 'it'} ${maker.why} — it runs again once an Admin saves it.`;
const noOneWords = (skipped) => `Stopped: no Admin it emails can be reached${skipped.length ? ` — ${skipped.map((s) => `${s.name} (${s.why})`).join('; ')}` : ''}. Pick an Admin to email.`;
const refusedBody = (status, code, error) => ({ refusal: { status, code, error } });

/**
 * One run of a schedule: a slot's (the job) or a Run now's (export-schedules.mjs). Never throws for what the schedule
 * itself refuses — answered as an outcome; a read or write that fails throws (the org failed).
 * @param {string} orgId
 * @param {string} scheduleId
 * @param {{ trigger: 'slot'|'runNow', slot?: Date, runId?: string, by?: string, byName?: string|null, now?: Date,
 *           deadline?: number, clock?: () => number, putTimeoutMs?: number }} opts
 * @returns {Promise<{ outcome: string, runId?: string, refusal?: object, words?: string }>}
 *   outcome: sent | partial | failed | stopped | noRecipients | setup | changed | deferred | taken | gone | refused
 */
export async function runScheduleExport(orgId, scheduleId, opts) {
    const { trigger, slot = null, runId = null, by = null, byName = null, now = new Date(), deadline = Infinity, clock = Date.now, putTimeoutMs = STORE_TIMEOUT_MS } = opts || {};
    const isSlot = trigger === 'slot';
    const left = () => deadline - clock();

    // 1. The schedule, by id AND org.
    const [s] = await db.select(SCHEDULE_READ).from(exportSchedules).where(and(eq(exportSchedules.id, scheduleId), eq(exportSchedules.orgId, orgId))).limit(1);
    if (!s) return isSlot ? { outcome: 'gone' } : { outcome: 'gone', ...refusedBody(404, 'gone', 'This schedule is gone — it was deleted.') };

    // 2. What stops it: the maker's stop (only a save ends it); a slot no longer due; a setup it cannot run.
    if (s.failureKind === 'maker') {
        return isSlot ? { outcome: 'stopped' } : { outcome: 'stopped', ...refusedBody(409, 'stopped', `${s.lastError || 'This schedule stopped: its maker is no longer an active Admin.'} Save it to take it over, then run it.`) };
    }
    const cadence = readExportCadence(s).cadence;
    if (isSlot) {
        if (!s.enabled || s.destination !== 'email') return { outcome: 'changed' };
        // A cadence it cannot read stops the schedule once, said (U6(3); review #2) — the due check needs one.
        if (!cadence) {
            await stopSchedule(orgId, s.id, 'setup', `Stopped: ${readExportCadence(s).notes.join(' ') || 'when it runs cannot be read.'}`);
            return { outcome: 'setup' };
        }
        const due = exportDueSlot(cadence, now);
        if (!due || due.getTime() !== slot?.getTime()) return { outcome: 'changed' };
        if (!exportSlotDue(slot, instantOfText(s.activeSince), s.lastSlotAt == null ? null : instantOfText(s.lastSlotAt))) return { outcome: 'changed' };
    }
    const setup = exportRunRefusal(s);
    if (setup) {
        const words = setup.words;
        if (!isSlot) return { outcome: 'setup', ...refusedBody(409, 'notRunnable', words) };
        await stopSchedule(orgId, s.id, 'setup', `Stopped: ${words}`);
        return { outcome: 'setup' };
    }
    const format = String(s.format).toUpperCase();

    // 3. Who it reaches, checked again now — one read in this org, which throws.
    const roster = await rosterFor(orgId, { ids: Array.isArray(s.recipientIds) ? s.recipientIds : [], clerkIds: [s.createdBy, isSlot ? null : by] });
    const presser = isSlot ? null : (makerOf(roster, by)?.id || null);
    const runners = exportRunnersOf(roster, s, { presser });
    if (!runners.maker.ok) {
        const words = stoppedWords(runners.maker);
        if (!isSlot) return { outcome: 'stopped', ...refusedBody(409, 'stopped', `This schedule stopped: ${runners.maker.name ? `${runners.maker.name}, who made it,` : 'it'} ${runners.maker.why}. Save it to take it over, then run it.`) };
        await stopSchedule(orgId, s.id, 'maker', words);
        return { outcome: 'stopped' };
    }
    const presserOnly = !isSlot && !runners.to.length && runners.skipped.some((x) => x.why === 'pressed Run now');
    if (!runners.to.length && !presserOnly) {
        const words = noOneWords(runners.skipped);
        if (!isSlot) return { outcome: 'noRecipients', ...refusedBody(409, 'noRecipients', words.replace(/^Stopped: /, '')) };
        await stopSchedule(orgId, s.id, 'recipients', words);
        return { outcome: 'noRecipients' };
    }

    // 4. Time: a claim starts only while the run's worst case fits.
    if (isSlot && left() < exportRunMs(putTimeoutMs)) return { outcome: 'deferred' };

    // 5. The claim, with its guard: a pause, a cadence edit, a stop since the read rolls it back (22012).
    const sent = runners.to.map((m) => ({ id: m.id, name: m.name, outcome: 'notTried' }));
    let claim;
    try {
        claim = isSlot ? await claimSlot(orgId, s, slot, sent) : await claimRunNow(orgId, s, runId, by, sent, now);
    } catch (e) {
        if (codeOf(e) === GUARD_TRIPPED) return isSlot ? { outcome: 'changed' } : { outcome: 'changed', ...refusedBody(409, 'stopped', 'This schedule stopped or was deleted just now — reload to see it.') };
        throw e;
    }
    if (claim.refusal) return { outcome: 'refused', ...claim };
    if (!claim.row) return { outcome: 'taken' };
    const run = claim.row;   // U14: everything from here reads the claim's own RETURNING
    const runFormat = String(run.format).toUpperCase();
    if (run.objectKey !== exportKeyOf(orgId, run.id, runFormat)) throw new Error('_exportRun: the claimed run\'s key is not its own.');
    const ctx = { orgId, s, run, trigger, runners, by, byName, left, clock, started: clock(), final: !isSlot || run.attempts >= EXPORT_MAX_ATTEMPTS };

    // 6. The file: read, built, stored.
    let file;
    try { file = await buildExportFile(orgId, run.scope, runFormat); }
    catch (e) { return settleFailed(ctx, FAILURE_WHY[e.why] ? e.why : 'read', e); }
    try { await exportPut(orgId, run.id, runFormat, file.payload, { timeoutMs: putTimeoutMs }); }
    catch (e) { return settleFailed(ctx, 'store', e); }
    // U11: the mark only while its record, the org's name, a mail and the settle fit — else nothing leaves the app.
    if (left() < RECORD_MS + IDENTITY_TIMEOUT_MS + MAIL_TIMEOUT_MS + RECORD_MS) {
        await removeBounded(ctx);
        return settleFailed(ctx, 'deadline', null);
    }

    // 7. THE RECORD, before any mail.
    const marked = await markRun(ctx, file);
    if (!marked) { await removeBounded(ctx); return settleFailed(ctx, 'record', null); }

    // 8. The mails: one address each, concurrently, each bounded; one the time does not reach is not tried.
    const orgName = await orgNameWithin(orgId, IDENTITY_TIMEOUT_MS);
    const runWhen = whenUtc(instantOfText(run.createdAt));
    const outcomes = await Promise.all(runners.to.map(async (m) => {
        if (left() < MAIL_TIMEOUT_MS + RECORD_MS) return { id: m.id, name: m.name, outcome: 'notTried' };
        try {
            await sendEmail({
                to: m.email,
                ...emailTemplates.exportReady({
                    orgName, scheduleName: s.name, scopeWords: run.scope, format: runFormat, rowCount: file.rowCount,
                    sizeLabel: fmtSize(file.sizeBytes), runWhen, runNow: !isSlot, keptDays: EXPORT_FILE_DAYS, orgId,
                }),
                signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
            });
            return { id: m.id, name: m.name, outcome: 'sent' };
        } catch (e) {
            console.warn(`export: org ${orgId}: run ${run.id}: a mail did not go —`, e?.message);
            return { id: m.id, name: m.name, outcome: outcomeOfSend(e) };
        }
    }));

    // 9. The settle, then the notice when it is final and failed.
    const settle = presserOnly ? { status: 'ok', mailState: 'sent', words: null } : settleOf(outcomes);
    const skipped = skippedWords(runners.skipped);
    const words = [settle.words, skipped].filter(Boolean).join(' · ') || null;
    const failed = settle.status === 'failed';
    const toNames = listed(runners.to.map((m) => m.name));
    const settled = await writeWithAudit(orgId, sql`update export_runs set status = ${settle.status}, mail_state = ${settle.mailState},
            recipients = ${JSON.stringify(outcomes)}::jsonb, error_msg = ${words}, duration_ms = ${clock() - ctx.started},
            notice_state = ${failed ? 'queued' : null}
        where id = ${run.id} and org_id = ${orgId} and status = 'running' and mail_state = 'marked'
        returning id, name`, {
        action: failed ? 'export.failed' : 'export.sent', entityType: 'export',
        detail: `${run.scope} · ${runFormat} · ${plural(file.rowCount, 'row', 'rows')}${words ? ` · ${words}` : ''}${failed && toNames ? ` · failure notice queued for ${toNames}` : ''}`,
        extra: [scheduleStamp({ orgId, scheduleId: s.id, runCreatedText: run.createdAt, size: fmtSize(file.sizeBytes), kind: failed ? 'mail' : null, words: failed ? settle.words : null })],
    });
    if (failed && settled.length) await sendRunNotices(orgId, { left, ids: [run.id] });
    return { outcome: failed ? 'failed' : settle.mailState === 'partial' ? 'partial' : 'sent', runId: run.id, words };
}

// The slot's claim: its id the slot's hash, in one batch with the guard that the schedule still runs this slot.
async function claimSlot(orgId, s, slot, recipients) {
    const id = slotRunId(orgId, s.id, slot);
    const format = String(s.format).toUpperCase();
    const slotText = `${dayInZone(slot, 'UTC')} ${slot.toISOString().slice(11, 23)}`;
    const [claimed] = await db.batch([
        db.insert(exportRuns).values({
            id, orgId, scheduleId: s.id, name: exportRunName(s.name, slot, 'slot'), scope: s.scope, format,
            triggeredBy: EXPORT_JOB_MAKER, status: 'running', attempts: 1, slotAt: sql`${slotText}::timestamp`,
            objectKey: exportKeyOf(orgId, id, format), recipients, rowCount: 0, sizeBytes: 0, durationMs: 0,
        }).onConflictDoUpdate({
            target: exportRuns.id,
            set: { status: 'running', attempts: sql`coalesce(${exportRuns.attempts}, 0) + 1`, createdAt: sql`localtimestamp`, errorMsg: null, rowCount: 0, sizeBytes: 0, durationMs: 0, recipients,
                // Its key, format and scope written anew (review #3): one retention cleared, or a format changed since, never
                // answers a key that is not the run's own.
                objectKey: sql`excluded.object_key`, format: sql`excluded.format`, scope: sql`excluded.scope` },
            setWhere: sql`${exportRuns.status} = 'failed' and ${exportRuns.orgId} = ${orgId} and ${exportRuns.triggeredBy} = ${EXPORT_JOB_MAKER}
                and ${exportRuns.scheduleId} = ${s.id} and ${exportRuns.slotAt} = ${slotText}::timestamp
                and ${exportRuns.mailState} is null and coalesce(${exportRuns.attempts}, 0) < ${MAX}`,
        }).returning(CLAIM_FIELDS),
        db.execute(sql`select 1 / (case when exists (select 1 from export_schedules where id = ${s.id} and org_id = ${orgId}
            and enabled and destination = 'email' and active_since < ${slotText}::timestamp
            and failure_kind is distinct from 'maker') then 1 else 0 end) as still_due`),
    ]);
    if (claimed.length) return { row: claimed[0] };
    // U1: taken only when the id is this org's run of this schedule and slot; else a failure, said.
    const [held] = await db.select({ id: exportRuns.id }).from(exportRuns)
        .where(and(eq(exportRuns.id, id), eq(exportRuns.orgId, orgId), eq(exportRuns.scheduleId, s.id), eq(exportRuns.triggeredBy, EXPORT_JOB_MAKER), sql`${exportRuns.slotAt} = ${slotText}::timestamp`)).limit(1);
    if (held) return { row: null };
    await recordAudit(orgId, { action: 'export.failed', entityType: 'export', entityId: id, entityName: s.name, detail: `The slot ${whenUtc(slot.toISOString())} could not be claimed: its run id is held by no run of this schedule.`, userName: EXPORT_JOB_NAME });
    throw new Error('_exportRun: the slot\'s claim id is held by no run of this schedule');
}

const CLAIM_FIELDS = {
    id: exportRuns.id, scope: exportRuns.scope, format: exportRuns.format, objectKey: exportRuns.objectKey,
    attempts: exportRuns.attempts, name: exportRuns.name, createdAt: sql`${exportRuns.createdAt}::text`,
};

// Run now's claim: the screen's id (`run_<uuid>`), no slot ("never counts as the slot"), on a paused schedule too.
async function claimRunNow(orgId, s, runId, by, recipients, now) {
    if (typeof runId !== 'string' || !RUN_NOW_ID_RE.test(runId)) return { refusal: { status: 400, field: 'runId', error: 'A Run now names its run by an id the screen makes (run_ and a UUID).' } };
    const format = String(s.format).toUpperCase();
    const [claimed] = await db.batch([
        db.insert(exportRuns).values({
            id: runId, orgId, scheduleId: s.id, name: exportRunName(s.name, now, 'runNow'), scope: s.scope, format,
            triggeredBy: by, status: 'running', slotAt: null, attempts: null, objectKey: exportKeyOf(orgId, runId, format),
            recipients, rowCount: 0, sizeBytes: 0, durationMs: 0,
        }).onConflictDoNothing({ target: exportRuns.id }).returning(CLAIM_FIELDS),
        db.execute(sql`select 1 / (case when exists (select 1 from export_schedules where id = ${s.id} and org_id = ${orgId}
            and failure_kind is distinct from 'maker') then 1 else 0 end) as still_runs`),
    ]);
    if (claimed.length) return { row: claimed[0] };
    const [mine] = await db.select({ id: exportRuns.id }).from(exportRuns).where(and(eq(exportRuns.id, runId), eq(exportRuns.orgId, orgId))).limit(1);
    if (mine) return { refusal: { status: 409, code: 'idInUse', error: 'That export run id is already in use.' } };
    return { refusal: { status: 409, error: 'That export run id is already in use.' } };
}

// THE RECORD (U7): the run marked — its counts, 'marked', every recipient 'unknown' (nothing known until a send answers)
// — with its audit row in one batch, the guard refusing it unless this run was the one marked. Answers whether the run
// is marked: a batch whose answer was lost is read back by id AND org.
async function markRun(ctx, file) {
    const { orgId, s, run, trigger, runners, by, byName } = ctx;
    const unknown = runners.to.map((m) => ({ id: m.id, name: m.name, outcome: 'unknown' }));
    const audit = auditValues(orgId, {
        action: trigger === 'slot' ? 'export.scheduled' : 'export.run_now', entityType: 'export', entityId: run.id, entityName: run.name,
        detail: [
            `${run.scope} · ${String(run.format).toUpperCase()} · ${plural(file.rowCount, 'row', 'rows')} · ${Math.round(file.sizeBytes / 1024)} KB`,
            runners.to.length ? `emailing ${listed(runners.to.map((m) => m.name))}` : '',
            skippedWords(runners.skipped) || '',
            ...file.notes,
        ].filter(Boolean).join(' · '),
        userId: trigger === 'slot' ? null : by, userName: trigger === 'slot' ? EXPORT_JOB_NAME : (byName || null),
    });
    try {
        const [, , [row]] = await db.batch([
            db.update(exportRuns).set({
                rowCount: file.rowCount, sizeBytes: file.sizeBytes, durationMs: ctx.clock() - ctx.started, mailState: 'marked', recipients: unknown,
            }).where(and(eq(exportRuns.id, run.id), eq(exportRuns.orgId, orgId), eq(exportRuns.status, 'running'), sql`${exportRuns.mailState} is null`)),
            db.execute(sql`select 1 / (case when exists (select 1 from export_runs where id = ${run.id} and org_id = ${orgId} and mail_state = 'marked' and status = 'running') then 1 else 0 end) as marked`),
            db.insert(auditLog).values(audit).returning(),
        ]);
        if (row) await streamAudit(orgId, row);
        return true;
    } catch (e) {
        if (codeOf(e) === GUARD_TRIPPED) return false;   // rolled back: not this run's mark
        // The batch's answer was lost: read whether it landed (a read that fails throws — the org fails, the row left
        // 'running' for the stale sweep, which says "may have been sent" only of a marked row).
        const [now] = await db.select({ mailState: exportRuns.mailState }).from(exportRuns).where(and(eq(exportRuns.id, run.id), eq(exportRuns.orgId, orgId))).limit(1);
        if (now?.mailState !== 'marked') return false;
        const [said] = await db.select().from(auditLog).where(and(eq(auditLog.id, audit.id), eq(auditLog.orgId, orgId))).limit(1);
        if (said) await streamAudit(orgId, said);
        return true;
    }
}

// A failed run's stored file removed, bounded: best effort — retention removes one left behind.
async function removeBounded({ orgId, run, left }) {
    if (left() < 2 * STORE_TIMEOUT_MS) return;
    try { await exportRemove(orgId, run.id, String(run.format).toUpperCase(), run.objectKey); }
    catch (e) { console.warn(`export: org ${orgId}: run ${run.id}: its file was not removed — retention removes it —`, e?.message); }
}

/**
 * A run failed before its send mark (U7, U12): the run failed with FAILURE_WHY's words — only while it is still running
 * and unmarked (a no-op is not a failure: someone else settled it) — the schedule stamped failing ('run'), its record,
 * and the notice queued when the failure is final (Run now; a slot's last try). Answers the outcome.
 */
async function settleFailed(ctx, key, err) {
    const { orgId, s, run, final, left, clock } = ctx;
    if (err) console.error(`export: org ${orgId}: run ${run.id} failed (${key}) —`, err?.message);
    const toNames = listed(ctx.runners.to.map((m) => m.name));
    const words = FAILURE_WHY[key];
    const rows = await writeWithAudit(orgId, sql`update export_runs set status = 'failed', error_msg = ${words}, duration_ms = ${clock() - ctx.started},
            notice_state = ${final ? 'queued' : null}
        where id = ${run.id} and org_id = ${orgId} and status = 'running' and mail_state is null
        returning id, name`, {
        action: 'export.failed', entityType: 'export',
        detail: `${words}${final ? (toNames ? ` · failure notice queued for ${toNames}` : '') : ` · tried again at the job's next pass (attempt ${run.attempts} of ${EXPORT_MAX_ATTEMPTS})`}`,
        extra: [scheduleStamp({ orgId, scheduleId: s.id, runCreatedText: run.createdAt, kind: 'run', words })],
    });
    if (!rows.length) return { outcome: 'changed', runId: run.id };
    if (final) await sendRunNotices(orgId, { left, ids: [run.id] });
    if (!final) return { outcome: 'retrying', runId: run.id, words };
    return { outcome: 'failed', runId: run.id, words, error: err || new Error(words) };
}

// ── The failure notice ("Its recipients", once) ───────────────────────────────────────────────────────────────────────

/**
 * Queued failure notices of this org (or `ids`), oldest first: each MARKED before it is sent ('queued' → 'marked', a
 * throwing write — a mark another run took is skipped), its recipients read again now (the run's list, else its
 * schedule's), each checked, the presser of a Run now skipped; one mail each, bounded. A notice that does not go is
 * logged, never sent again. Answers how many were marked.
 */
export async function sendRunNotices(orgId, { left = left0, ids = null } = {}) {
    if (left() < DB_STEP_MS + RECORD_MS) return 0;
    const queued = await db.select({ id: exportRuns.id }).from(exportRuns)
        .where(and(eq(exportRuns.orgId, orgId), eq(exportRuns.noticeState, 'queued'), Array.isArray(ids) ? inArray(exportRuns.id, ids.length ? ids : ['']) : undefined))
        .orderBy(asc(exportRuns.createdAt)).limit(SWEEP_CAP);
    let marked = 0;
    for (const { id } of queued) {
        if (left() < DB_STEP_MS + IDENTITY_TIMEOUT_MS + MAIL_TIMEOUT_MS + 2 * DB_STEP_MS) break;
        const [r] = await db.update(exportRuns).set({ noticeState: 'marked' })
            .where(and(eq(exportRuns.id, id), eq(exportRuns.orgId, orgId), eq(exportRuns.noticeState, 'queued')))
            .returning({ id: exportRuns.id, name: exportRuns.name, scheduleId: exportRuns.scheduleId, recipients: exportRuns.recipients,
                createdAt: sql`${exportRuns.createdAt}::text`, errorMsg: exportRuns.errorMsg, mailState: exportRuns.mailState, triggeredBy: exportRuns.triggeredBy });
        if (!r) continue;
        marked++;
        let ids2 = Array.isArray(r.recipients) ? r.recipients.map((x) => x?.id).filter((x) => typeof x === 'string') : [];
        let scheduleName = null;
        if (r.scheduleId) {
            const [sch] = await db.select({ name: exportSchedules.name, recipientIds: exportSchedules.recipientIds }).from(exportSchedules)
                .where(and(eq(exportSchedules.id, r.scheduleId), eq(exportSchedules.orgId, orgId))).limit(1);
            scheduleName = sch?.name || null;
            if (!ids2.length && Array.isArray(sch?.recipientIds)) ids2 = sch.recipientIds;
        }
        if (!ids2.length) { console.warn(`export: org ${orgId}: run ${r.id}: its failure notice names no one — not sent`); continue; }
        const runNow = r.triggeredBy !== EXPORT_JOB_MAKER;
        const roster = await rosterFor(orgId, { ids: ids2, clerkIds: runNow ? [r.triggeredBy] : [] });
        const presser = runNow ? makerOf(roster, r.triggeredBy)?.id || null : null;
        const to = roster.filter((m) => ids2.includes(m.id) && m.id !== presser && recipientStanding(m) === null);
        if (!to.length) continue;
        const orgName = await orgNameWithin(orgId, IDENTITY_TIMEOUT_MS);
        const mail = emailTemplates.exportFailed({
            orgName, scheduleName: scheduleName || r.name, runWhen: whenUtc(instantOfText(r.createdAt)), why: r.errorMsg,
            mayHaveBeenSent: r.mailState === 'unknown' || r.mailState === 'partial', orgId,
        });
        await Promise.all(to.map(async (m) => {
            try { await sendEmail({ to: String(m.email).trim(), ...mail, signal: AbortSignal.timeout(MAIL_TIMEOUT_MS) }); }
            catch (e) { console.warn(`export: org ${orgId}: run ${r.id}: a failure notice did not go —`, e?.message); }
        }));
    }
    return marked;
}

// ── Sweeps ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const STALE = sql.raw(`created_at < localtimestamp - interval '${STALE_MINUTES} minutes'`);
const TOO_OLD = sql.raw(`created_at < localtimestamp - interval '${TOO_OLD_DAYS} day'`);

/**
 * Runs left 'running' past STALE_MINUTES (their function has ended), oldest first, as many as the time says: a marked
 * run "may have been sent" (failed, 'unknown' — final, never sent again); an unmarked slot with a try left is tried
 * again; any other final. Each in one statement with its record and the schedule's stamp; a final run's notice queued —
 * none for a run older than TOO_OLD_DAYS (said "too old to notify").
 */
export async function sweepStaleRuns(orgId, { left = left0 } = {}) {
    const room = Math.min(SWEEP_CAP, Math.floor((left() - DB_STEP_MS) / RECORD_MS));
    if (room < 1) return { swept: 0, deferred: true };
    const stale = await db.select({
        id: exportRuns.id, scheduleId: exportRuns.scheduleId, mailState: exportRuns.mailState, attempts: exportRuns.attempts,
        triggeredBy: exportRuns.triggeredBy, createdAt: sql`${exportRuns.createdAt}::text`, tooOld: sql`(${TOO_OLD})`,
    }).from(exportRuns).where(and(eq(exportRuns.orgId, orgId), eq(exportRuns.status, 'running'), sql`${STALE}`))
        .orderBy(asc(exportRuns.createdAt)).limit(room);
    let swept = 0;
    for (const r of stale) {
        const marked = r.mailState === 'marked';
        const slotRun = r.triggeredBy === EXPORT_JOB_MAKER;
        const tooOld = r.tooOld === true || r.tooOld === 't';
        // Too old is final too (review #1): an unmarked slot's attempts set to the last, so the claim and the stranded
        // sweep never take it again and no late notice is queued (Jeff: "Accept all" (4)).
        const ends = slotRun && !marked && tooOld && (r.attempts ?? 0) < EXPORT_MAX_ATTEMPTS;
        const final = marked || !slotRun || tooOld || (r.attempts ?? 0) >= EXPORT_MAX_ATTEMPTS;
        const words = marked ? 'Did not finish — it may have been sent, so it is not sent again.' : 'Did not finish before anything was sent.';
        const notice = final && !tooOld;
        const rows = await writeWithAudit(orgId, sql`update export_runs set status = 'failed', error_msg = ${words},
                mail_state = case when mail_state = 'marked' then 'unknown' else mail_state end,
                attempts = ${ends ? MAX : sql.raw('attempts')},
                notice_state = ${notice ? 'queued' : null}
            where id = ${r.id} and org_id = ${orgId} and status = 'running' and ${STALE}
            returning id, name`, {
            action: 'export.failed', entityType: 'export',
            detail: `${words}${!final ? ` · tried again at the job's next pass (attempt ${r.attempts ?? 1} of ${EXPORT_MAX_ATTEMPTS})` : notice ? ' · failure notice queued' : ' · too old to notify — no failure notice sent'}`,
            extra: r.scheduleId ? [scheduleStamp({ orgId, scheduleId: r.scheduleId, runCreatedText: r.createdAt, kind: marked ? 'mail' : 'run', words })] : [],
        });
        swept += rows.length;
    }
    return { swept, deferred: false };
}

/**
 * Failed slot runs the claim can no longer try again (U15): the schedule gone, paused, not Email, stopped by its maker,
 * or the slot no longer the one due (or not after active_since) — made final (attempts = EXPORT_MAX_ATTEMPTS), said,
 * the notice queued. Answers how many.
 */
export async function finalizeStrandedRuns(orgId, { left = left0, now = new Date() } = {}) {
    if (left() < 2 * DB_STEP_MS + RECORD_MS) return 0;
    const rows = await db.execute(sql`select r.id, r.slot_at::text as slot_at, s.id as schedule_id, s.enabled, s.destination, s.failure_kind,
            s.frequency, s.weekday, s.day_of_month, s.time_utc, s.active_since::text as active_since
        from export_runs r left join export_schedules s on s.id = r.schedule_id and s.org_id = r.org_id
        where r.org_id = ${orgId} and r.triggered_by = ${EXPORT_JOB_MAKER} and r.status = 'failed' and r.mail_state is null
            and coalesce(r.attempts, 0) < ${MAX}
        order by r.created_at asc limit ${SWEEP_CAP}`);
    let n = 0;
    for (const r of rowsOf(rows)) {
        if (left() < RECORD_MS) break;
        const slotIso = instantOfText(r.slot_at);
        // Compared as instants: the database prints a whole-minute slot with no fraction ("…21:00:00Z"), toISOString with
        // one ("…21:00:00.000Z") — as text they never matched, and every slot failed before its record was made final.
        const cadence = r.schedule_id ? readExportCadence({ frequency: r.frequency, weekday: r.weekday, dayOfMonth: r.day_of_month, timeUtc: r.time_utc }).cadence : null;
        const due = cadence ? exportDueSlot(cadence, now) : null;
        const reason = !r.schedule_id ? 'its schedule was deleted'
            : !(r.enabled === true || r.enabled === 't') ? 'its schedule was paused'
            : r.destination !== 'email' ? 'its schedule does not email'
            : r.failure_kind === 'maker' ? 'its schedule stopped'
            : !due || !slotIso || due.getTime() !== Date.parse(slotIso) || !exportSlotDue(slotIso, instantOfText(r.active_since), null) ? 'its schedule\'s next time has come since'
            : null;
        if (!reason) continue;
        const rows2 = await writeWithAudit(orgId, sql`update export_runs set attempts = ${MAX}, notice_state = 'queued'
            where id = ${r.id} and org_id = ${orgId} and status = 'failed' and mail_state is null and coalesce(attempts, 0) < ${MAX}
            returning id, name`, { action: 'export.failed', entityType: 'export', detail: `Not tried again — ${reason} · failure notice queued` });
        n += rows2.length;
    }
    return n;
}

/**
 * "7 days": this org's stored files older than EXPORT_FILE_DAYS on the database's clock, oldest first, at most
 * RETENTION_CAP a pass while the time covers each; each file removed first, then the keys cleared by id AND org in one
 * statement with its record. Files that would not go keep their keys; said at most once a UTC day
 * ('export.retention_failed'), and the org fails. The rows stay, as history.
 * @returns {Promise<{ expired: number, kept: number, deferred: boolean }>}
 */
export async function sweepExportFiles(orgId, { left = left0, today = dayInZone(new Date(), 'UTC') } = {}) {
    if (left() < 2 * DB_STEP_MS) return { expired: 0, kept: 0, deferred: true };
    const old = await db.select({ id: exportRuns.id, name: exportRuns.name, format: exportRuns.format, objectKey: exportRuns.objectKey })
        .from(exportRuns)
        .where(and(eq(exportRuns.orgId, orgId), sql`${exportRuns.objectKey} is not null`, sql`${exportRuns.status} <> 'running'`,
            sql`${exportRuns.createdAt} < localtimestamp - ${sql.raw(`interval '${EXPORT_FILE_DAYS} days'`)}`))
        .orderBy(asc(exportRuns.createdAt)).limit(RETENTION_CAP);
    const gone = [];
    let kept = 0;
    for (const r of old) {
        if (left() < RETENTION_ROW_MS + RECORD_MS) break;
        try { await exportRemove(orgId, r.id, String(r.format).toUpperCase(), r.objectKey); gone.push(r); }
        catch (e) { kept++; console.warn(`export: org ${orgId}: run ${r.id}'s file was not removed —`, e?.message); }
    }
    if (gone.length) {
        const goneIds = sql.join(gone.map((r) => sql`${r.id}`), sql`, `);
        const res = await db.execute(sql`with changed as (update export_runs set object_key = null
                where id in (${goneIds}) and org_id = ${orgId} and object_key is not null returning id, name)
            insert into audit_log (id, org_id, action, entity_type, entity_id, entity_name, detail, user_id, user_name, "timestamp")
            select ${'audit_' + randomUUID()}, ${orgId}, 'export.files_expired', 'export', ${`exports_${orgId}`}, 'Export files',
                ${`${plural(gone.length, 'export file', 'export files')} older than ${EXPORT_FILE_DAYS} days deleted — ${listed(gone.map((r) => r.name))}`},
                null, ${EXPORT_JOB_NAME}, localtimestamp
            where exists (select 1 from changed) ${AUDIT_RETURNING}`);
        for (const row of rowsOf(res)) await streamAudit(orgId, row);
    }
    if (kept && left() >= DB_STEP_MS + RECORD_MS) {
        const [last] = await db.select({ at: sql`${auditLog.timestamp}::text` }).from(auditLog)
            .where(and(eq(auditLog.orgId, orgId), eq(auditLog.action, 'export.retention_failed')))
            .orderBy(sql`${auditLog.timestamp} desc`).limit(1);
        if (!last || dayInZone(instantOfText(last.at), 'UTC') !== today) {
            await recordAudit(orgId, {
                action: 'export.retention_failed', entityType: 'export', entityId: `exports_${orgId}`, entityName: 'Export files',
                detail: `${plural(kept, 'export file', 'export files')} older than ${EXPORT_FILE_DAYS} days would not be removed this run — kept, and tried again on every run`,
                userName: EXPORT_JOB_NAME,
            });
        }
    }
    return { expired: gone.length, kept, deferred: old.length > 0 && gone.length + kept === 0 };
}


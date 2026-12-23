import { db } from '../../db/index.js';
import {
    backups, backupSchedule, auditLog, dsrQueue,
    opportunities, accounts, contacts, leads, tasks, activities,
    users, settings as settingsTable, quotes, products, pipelines,
    dispatchTechnicians, dispatchVehicles, dispatchEquipment,
    dispatchCustomers, dispatchServiceLocations,
    dispatchJobs, dispatchJobLineItems, dispatchJobStatusHistory,
} from '../../db/schema.js';
import { eq, and, desc, getTableColumns, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { verifyAuth, requireRole } from './auth.mjs';
import { serverErrorBody, auditAs, memberNamesOf, getCallerName } from './_lib.mjs';
import { streamAudit } from './_auditStream.mjs';
// One name per member of an org (state §0.196).
import { restoreNotes, droppedErrors } from '../../src/utils/memberName.js';
import { clearOwners, clearStrayLinks, followMerged, funnelInOrg, pipelinesInOrg } from './_links.mjs';
import { isRecordId } from './_inputs.mjs';
// Backups stored, scheduled and restored (state §0.340, batch 4d): the store and the snapshot, the schedule's one rule,
// and what a restore lands.
import { takeSnapshot, newBackupId, storeGet, storeHead, storeLink, keyOf, JOB_MAKER, LINK_TTL_S } from './_backupStore.mjs';
import { scheduleRefusal, scheduleMerged, readSchedule, scheduleWords, backupFileName, DEFAULT_SCHEDULE, SCHEDULE_FIELDS } from '../../src/utils/backupSchedule.js';
import {
    keysOff, withoutSlack, fileHadSlack, SLACK_NOTE, restoredDateOf, instantOfText,
    erasedEmailsOf, erasedUnreadOf, erasedUnreadWords, erasedPlan, erasedPlanNotes, erasedLanded, activeAddressesOf, cutFormsOf, membersLanding, membersOffWords,
    datesFellBackWords, stagesOffWords, pipelinesOffWords, ownersOffWords, withoutJobTokens,
} from '../../src/utils/backupRestore.js';
import { teamNamesOf } from '../../src/utils/teamMembership.js';
import { orgStages, stageNamed } from '../../src/utils/stages.js';
import { restoredCustomerLinks, restoredUnlinkedWords } from '../../src/utils/dispatchCustomer.js';
import { invalidateRoster } from './_lib.mjs';
// A restored settings row's revision tokens are its own (state §0.224 — batch 4b-3, step B).
import { REV_KEYS, revsMinted } from '../../src/utils/settingsRevs.js';
import { mintRev } from './_settingsRevs.mjs';
// A deal's histories, notes, probability and forecast category, read as the deals endpoint reads them (state §0.239, §0.435), and
// what names a record merged into another since the backup.
import { restoredDeal, dealLeftOut, dealsLeftOutWords } from '../../src/utils/restoredDeal.js';
import { survivorsOf, followedWords, atTopWords } from '../../src/utils/restoredLinks.js';
import { scoreOrgDeals } from './_dealScore.mjs';
// A restored licence level the org's list lacks, counted and said (state §0.326).
import { licenseLevelsOf, restoredLevelsOff, restoredLevelsWords, restoredLevelsDetail } from '../../src/utils/licenseRank.js';

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// The date columns of a table, read from its own columns (state §0.205 — Jeff, 15 Oct: "Fix both in 4b-2"): drizzle's
// mode-less timestamp() and date({ mode: 'date' }) — the columns whose write calls toISOString — and never a text column
// holding a date. A list by name missed seven — a member's team date, a quote's approval, sent and accepted dates, a
// merged account's and contact's archive date, a lead's score date — so the app's own backup dropped every row holding
// one, silently; and it made a Date of a job's invoice paid date, a text column, which then could not be stored.
const dateKeysOf = (table) => Object.entries(getTableColumns(table)).filter(([, c]) => c.dataType === 'date').map(([k]) => k);

// The table of each file entity an erasure's plan touches (erasedPlan's `touched`, by key): asked which of its rows this
// org holds before the import row, and what the insert wrote after it (review §0.341 #2).
const TOUCHED_TABLES = Object.freeze({
    contacts, leads, users, technicians: dispatchTechnicians, customers: dispatchCustomers,
    activities, tasks, opportunities, quotes,
    serviceLocations: dispatchServiceLocations, jobs: dispatchJobs, jobLineItems: dispatchJobLineItems, jobStatusHistory: dispatchJobStatusHistory,
});

// A file's rows as the app holds them (state §0.435): a list or an object a file gives as JSON text — a hand-made one's, or a
// row the app itself stored so — read back to it, by each table's own jsonb columns, before anything reads the rows. As text
// it landed as a jsonb string: a member's profile the clean-up could not read, a technician's skills no SQL could; and an
// activity's addresses, as text, were not seen by an erasure. The restore wrote lists as text itself.
const FILE_TABLES = Object.freeze({ ...TOUCHED_TABLES, accounts, settings: settingsTable, products, pipelines, vehicles: dispatchVehicles, equipment: dispatchEquipment });
const jsonKeysOf = (table) => Object.entries(getTableColumns(table)).filter(([, c]) => c.dataType === 'json').map(([k]) => k);
function rowsRead(table, rows) {
    const keys = jsonKeysOf(table);
    return rows.map((r) => {
        if (!r || typeof r !== 'object') return r;
        const out = { ...r };
        for (const k of keys) {
            if (typeof out[k] !== 'string') continue;
            try { const v = JSON.parse(out[k]); if (v && typeof v === 'object') out[k] = v; } catch { /* kept as the file has it */ }
        }
        return out;
    });
}
function entitiesRead(entities) {
    const read = (part) => Object.fromEntries(Object.entries(part).map(([k, rows]) => [k, Array.isArray(rows) && Object.hasOwn(FILE_TABLES, k) ? rowsRead(FILE_TABLES[k], rows) : rows]));
    const { dispatch } = entities;
    return { ...read(entities), ...(dispatch && typeof dispatch === 'object' && !Array.isArray(dispatch) ? { dispatch: read(dispatch) } : {}) };
}

// What a restore says of a table's rows the database would not take, of the rows it never answered for, and of the
// file's rows already here (state §0.205 — 15 Oct "Fix both in 4b-2", 16 Oct "Fix both"; the review). Never which
// organization holds a row: ids are global.
const refusedWords = (label, n) => `${label}: ${n} record${n === 1 ? '' : 's'} could not be restored — ${n === 1 ? 'it has' : 'each has'} a value that cannot be stored, or lacks one that is required.`;
const alreadyWords = (n) => (n === 1
    ? '1 record in the file was already here — a record holds the same id, or a detail only one record may have, such as a number, an email or a login — and was left as it is.'
    : `${n} records in the file were already here — for each, a record holds the same id, or a detail only one record may have, such as a number, an email or a login — and were left as they are.`);
// The rows not reached, said once for the restore (state §0.205 — the review; the re-check): the database did not
// answer for them, or did not take them for a reason of its own — any failure isRefusal (below) does not lay on the
// file's data: no answer, a timeout, a connection, its resources, or any other code. Only what is known is said: not
// that they were not written — an insert that landed while its answer was lost wrote its row — and not which of the
// two. Run again, a row written is already here and left as it is, and the rest are sent again.
const unreachedWords = (n) => `${n} record${n === 1 ? '' : 's'} may not have been written — the database did not answer, or did not take ${n === 1 ? 'it' : 'them'} for a reason of its own. Restore the file again: a record already here is left as it is.`;
// A row is the file's — refused (state §0.205 — the review) — only when it held a value the driver cannot encode (a
// TypeError, thrown as the query is built: a number in a date column) or the database refused its data: a Postgres code
// (SQLSTATE) of class 22, a data exception (a value of the wrong kind, too long, out of range), or 23, an integrity
// constraint (a value required and missing, a link to no row). The code rides the driver's error drizzle wraps (e.cause
// — @neondatabase/serverless sets it only on a 400, from the database's own answer) or the error itself. Any other
// failure says nothing of the row and is counted not reached: no code (a fetch that failed, a server error), a code
// about the database's own state — a connection (08), a transaction rolled back (40), its resources (53), an operator's
// intervention or a timeout (57), the system (58), an internal error (XX) — or any other code.
// A code is five characters: a call timed out reading its answer carries the number 23 (a DOMException's own; state §0.435).
const isRefusal = (e) => e instanceof TypeError || /^2[23][0-9A-Z]{3}$/.test(String(e?.cause?.code || e?.code || ''));

function formatDuration(ms) {
    if (!ms) return '0m 00s';
    const s = Math.round(ms / 1000);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}m ${String(sec).padStart(2, '0')}s`;
}

function formatSize(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// A row of the list (state §0.340 — the API contract): its time as an instant with Z, built from the stored text (the
// database's clock is UTC; never a Date the driver read in the process's zone), its type as the screen names it (a stored
// 'automated', before §0.340, is 'scheduled'), 'failed' for a 'running' row older than 15 minutes (the database's own
// clock says so: `stale`), `stored` when it has a file, its maker by member name — never a Clerk id — or the job, and an
// import's source: 'file' or the snapshot's id, as its audit row records it.
const staleSql = sql`(${backups.status} = 'running' and ${backups.createdAt} < localtimestamp - interval '15 minutes')`;
const SNAP_FIELDS = {
    id: backups.id, type: backups.type, status: backups.status, recordCount: backups.recordCount, sizeBytes: backups.sizeBytes,
    durationMs: backups.durationMs, triggeredBy: backups.triggeredBy, objectKey: backups.objectKey,
    createdAt: sql`${backups.createdAt}::text`, stale: staleSql,
};
const TYPE_SHOWN = { manual: 'manual', scheduled: 'scheduled', automated: 'scheduled', import: 'import' };
const LIST_LIMIT = 500;   // 90 days at two a day, and their restores, fit

function rowOf(r, { names = new Map(), sources = new Map(), by } = {}) {
    const type = TYPE_SHOWN[r.type] || r.type;
    const recordCount = r.recordCount ?? 0;
    const sizeBytes = r.sizeBytes ?? 0;
    const durationMs = r.durationMs ?? 0;
    return {
        id:            r.id,
        createdAt:     instantOfText(r.createdAt),
        type,
        status:        r.stale ? 'failed' : r.status,
        stored:        type !== 'import' && !!r.objectKey,
        recordCount,
        sizeBytes,
        sizeLabel:     formatSize(sizeBytes),
        durationMs,
        durationLabel: formatDuration(durationMs),
        by:            by !== undefined ? by : (type === 'scheduled' || r.triggeredBy === JOB_MAKER ? 'Backup job' : (names.get(r.triggeredBy) ?? null)),
        source:        type === 'import' ? (sources.get(r.id) ?? null) : null,
    };
}

// What a restore's audit row names as its source (restoreEntities): the file, or the stored snapshot by its id.
const FROM_FILE = 'Restore from file';
const fromSnapshot = (id) => `Restore of snapshot ${id}`;
const sourceOfName = (name) => (name === FROM_FILE ? 'file' : (/^Restore of snapshot (bk_[0-9a-f]{24})$/.exec(name || '') || [])[1] || null);

// A row that has no file to hand out or restore: a 409 `noFile`, saying why (the API contract).
const NO_FILE = {
    before: 'This snapshot was made before backups were stored — it has no file.',
    restore: 'This row records a restore — it has no file.',
    notReady: 'This snapshot is not ready — it has no stored file.',
    gone: 'This snapshot\'s file is no longer stored.',
    notOwn: 'This snapshot\'s stored key is not its own — its file is not read.',
    otherOrg: 'This snapshot\'s file names another workspace — it is not read.',
};
// A file the restore is handed names its workspace (state §0.341 C5; Jeff, 8 Dec: "Refuse it"): every backup this app
// made does — a 1.0 file's export and a stored snapshot's alike. A check against picking the wrong file, not proof of
// where a file came from (signing the files is filed).
const FILE_ORG_WORDS = Object.freeze({
    other: 'This file is from another workspace — a restore takes only this workspace\'s own backups.',
    none: 'This file is not a backup this app made — every backup names its workspace.',
});
const fileOrgRefusal = (payload, orgId) => {
    const fileOrg = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload.orgId : undefined;
    if (typeof fileOrg !== 'string') return { statusCode: 400, headers, body: JSON.stringify({ code: 'notABackup', error: FILE_ORG_WORDS.none }) };
    if (fileOrg !== orgId) return { statusCode: 400, headers, body: JSON.stringify({ code: 'otherWorkspace', error: FILE_ORG_WORDS.other }) };
    return null;
};
const noFile = (error) => ({ statusCode: 409, headers, body: JSON.stringify({ code: 'noFile', error }) });
const notFound = () => ({ statusCode: 404, headers, body: JSON.stringify({ error: 'Snapshot not found' }) });
const keyOrNull = (orgId, id) => { try { return keyOf(orgId, id); } catch { return null; } };
function noFileOf(snap, orgId) {
    if (snap.type === 'import') return noFile(NO_FILE.restore);
    if (!snap.objectKey) return noFile(NO_FILE.before);
    if (snap.status !== 'ready' || snap.stale) return noFile(NO_FILE.notReady);
    if (snap.objectKey !== keyOrNull(orgId, snap.id)) return noFile(NO_FILE.notOwn);
    return null;
}

// A zone the member's screen names is one Intl reads (revision 15): asked of the file name's own rule, on a fixed instant.
const zoneReadable = (zone) => backupFileName('1970-01-01T00:00:00Z', zone) !== null;
const zoneShown = (zone) => JSON.stringify(String(zone ?? '').slice(0, 60));

// ── The restore (state §0.340: one pipeline for a file and for a stored snapshot) ─────────────────────────────────────
// PATCH /backup with a file, and PATCH /backup?id= with a stored snapshot's file the server reads, land through it alike —
// the Import-from-file rules: add back what is missing, never overwrite or remove. Its body keeps the indent it had
// inside the handler, so the lines the harness quotes still match (revision 19). Recorded BEFORE its first insert
// (revision 7): an import row 'running', settled at the end — ready, partial (some rows written, errors), or failed.
// `source`: null for a file, else { id, createdAt } of the snapshot; `sizeBytes`: the file's.
async function restoreEntities(orgId, userId, payload, { source = null, sizeBytes = 0 } = {}) {
    const filed = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload.entities : null;
    if (!filed || typeof filed !== 'object') {
        return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing entities key' }) };
    }
    const given = entitiesRead(filed);
    // Which of these ids this org holds.
    const idsHeld = async (table, ids) => {
        const list = [...new Set(ids.map(String))];
        if (!list.length) return new Set();
        return new Set((await db.select({ id: table.id }).from(table).where(and(eq(table.orgId, orgId), inArray(table.id, list)))).map((r) => r.id));
    };
    // An erased person never comes back (Jeff, 7 Dec: "Skip and count"; 8 Dec: "skipping a wider set of erased people"):
    // the org's COMPLETED erasure requests, read before anything is written — a read that fails throws, to the handler's
    // 500, never a list of none erased (state §0.292). One naming no single address leaves no one out, and is said (C1).
    const dsr = await db.select({ subject: dsrQueue.subject, type: dsrQueue.type, status: dsrQueue.status }).from(dsrQueue)
        .where(and(eq(dsrQueue.orgId, orgId), eq(dsrQueue.type, 'erasure'), eq(dsrQueue.status, 'completed')));
    const erasedAll = erasedEmailsOf(dsr);
    const erasedUnread = erasedUnreadOf(dsr);
    // What an erasure leaves out is one rule (state §0.341 C2-C3, erasedPlan): the person, what is theirs alone, and every
    // link or address naming them on a record that stays. Read first — still before the import row, each read thrown on a
    // failure: the addresses this org's ACTIVE members hold (never left out — C6-5); which of the records the plan would
    // leave out this org still holds (those take nothing with them: they are still here); and this org's own people the
    // plan counts as kept — a contact whose full name a left-out person's matches, and any person holding the form inbound
    // cuts an erased address to (C2-1).
    let erased = new Set();   // the addresses left out: the erased, less an active member's
    let plan = null;
    const heldTouched = {};   // the ids of the rows the plan touched that this org holds, by entity key
    if (erasedAll.size) {
        const active = activeAddressesOf(await db.select({ email: users.email, profile: users.profile, active: users.active }).from(users)
            .where(and(eq(users.orgId, orgId), eq(users.active, true))));
        erased = new Set([...erasedAll].filter((a) => !active.has(a)));
        const pre = erasedPlan(given, erasedAll, { active });
        const held = {
            contacts: await idsHeld(contacts, pre.left.contacts),
            leads: await idsHeld(leads, pre.left.leads),
            customers: await idsHeld(dispatchCustomers, pre.left.customers),
            jobs: await idsHeld(dispatchJobs, pre.left.jobs),
        };
        const names = new Set();
        if (pre.outNames.length) {
            const wanted = new Set(pre.outNames);
            for (const c of await db.select({ firstName: contacts.firstName, lastName: contacts.lastName }).from(contacts).where(eq(contacts.orgId, orgId))) {
                const n = `${c.firstName || ''} ${c.lastName || ''}`.trim().toLowerCase();
                if (wanted.has(n)) names.add(n);
            }
        }
        const addresses = new Set();
        const cuts = [...cutFormsOf(erased)];
        if (cuts.length) {
            const lowered = (col) => sql`lower(btrim(${col}))`;
            const reads = [
                db.select({ a: lowered(contacts.email) }).from(contacts).where(and(eq(contacts.orgId, orgId), inArray(lowered(contacts.email), cuts))),
                db.select({ a: lowered(contacts.personalEmail) }).from(contacts).where(and(eq(contacts.orgId, orgId), inArray(lowered(contacts.personalEmail), cuts))),
                db.select({ a: lowered(leads.email) }).from(leads).where(and(eq(leads.orgId, orgId), inArray(lowered(leads.email), cuts))),
                db.select({ a: lowered(users.email) }).from(users).where(and(eq(users.orgId, orgId), inArray(lowered(users.email), cuts))),
                db.select({ a: lowered(sql`${users.profile}->>'personalEmail'`) }).from(users).where(and(eq(users.orgId, orgId), inArray(lowered(sql`${users.profile}->>'personalEmail'`), cuts))),
                db.select({ a: lowered(dispatchTechnicians.email) }).from(dispatchTechnicians).where(and(eq(dispatchTechnicians.orgId, orgId), inArray(lowered(dispatchTechnicians.email), cuts))),
                db.select({ a: lowered(dispatchCustomers.contactEmail) }).from(dispatchCustomers).where(and(eq(dispatchCustomers.orgId, orgId), inArray(lowered(dispatchCustomers.contactEmail), cuts))),
            ];
            for (const read of reads) for (const r of await read) if (r.a) addresses.add(r.a);
        }
        plan = erasedPlan(given, erasedAll, { held, active, kept: { addresses, names } });
        // Which rows the plan left out or changed this org already holds (review §0.341 #2): a restore adds only what is
        // missing, so those are not written — never said left out or cleared, but counted as still here (erasedLanded).
        const touchedIds = new Map();
        const want = (key, id) => { if (id != null) (touchedIds.get(key) || touchedIds.set(key, []).get(key)).push(id); };
        for (const kind of ['people', 'records']) for (const [key, ids] of Object.entries(plan.touched[kind])) for (const id of ids) want(key, id);
        for (const [key, rows] of Object.entries(plan.touched.fields)) for (const [id] of rows) want(key, id);
        for (const [key, ids] of Object.entries(plan.touched.unread)) for (const id of ids) want(key, id);
        for (const [key, ids] of touchedIds) heldTouched[key] = await idsHeld(TOUCHED_TABLES[key], ids);
    }
    const ents = plan ? plan.entities : given;
    let erasedSkipped = plan ? erasedLanded(plan.touched, { held: heldTouched }).people : 0;    // the people left out for it — not one still here
    let heldByLogin = 0;      // member rows whose login a member here holds: already here (revision 1)
    let datesFellBack = 0;    // dates the file held that could not be read (revision 5)
    let slackInFile = false;  // the file's settings held a Slack connection (revision 9)

    const snapId = newBackupId();
    const startMs = Date.now();
    await db.insert(backups).values({ id: snapId, orgId, type: 'import', status: 'running', recordCount: 0, sizeBytes, durationMs: 0, triggeredBy: userId });
    try {
            // Stamp orgId, write each date column's value by restoredDateOf (state §0.340, revision 5: the table's own date
            // columns, §0.205). A date as Postgres prints it — a 2.0 file's — or a 1.0 file's
            // ISO instant with Z, read as UTC, is written as that text, never later than now; never a Date (the driver reads a
            // `timestamp without time zone` in the process's own zone, state §0.91). Anything else takes the column's
            // default — the time of the restore, or none — and is counted (datesFellBack); null stays null.
            const stamp = (table, rows) => (rows || []).map(r => {
                const out = { ...r, orgId };
                dateKeysOf(table).forEach(k => {
                    if (!(k in out) || out[k] === undefined) return;
                    const d = restoredDateOf(out[k]);
                    if (d.text) out[k] = sql`least(${d.text}::timestamp, localtimestamp)`;
                    else if (d.fellBack) { out[k] = undefined; datesFellBack++; }
                });
                return out;
            });

            // The rows this restore inserted, by table — a row another org's id kept out is not one — for
            // the link clean-up after it (state §0.199, E4). Answers how many the insert wrote (state §0.205).
            const restored = new Map();
            const keepRestored = (table, rows) => {
                const ids = restored.get(table) || [];
                for (const r of rows || []) if (r && r.id) ids.push(r.id);
                restored.set(table, ids);
                return (rows || []).length;
            };
            // Each table's rows — sent, written, refused by the database, not reached (the database did not answer, or
            // did not take them for a reason of its own: isRefusal) — and the first cause of a refusal and of a row not
            // reached, for the function log only (state §0.205): the rest were already here.
            const tally = new Map();
            const firstCause = new Map();
            const firstMiss = new Map();
            const unanswered = new Map();   // the tables an insert of which got no answer, each with the ids of its rows that got none (landRows)

            const CHUNK = 50;
            async function upsertChunked(table, rows) {
                if (!rows || rows.length === 0) return 0;
                // A row with no id that names it — none, '' or no text — is no record: refused, never landed and never cleaned (state §0.435).
                const all = stamp(table, rows);
                const stamped = all.filter((r) => isRecordId(r.id));
                let count = 0;
                let refused = all.length - stamped.length;
                if (refused) firstCause.set(table, 'a row with no id');
                let unreached = 0;
                for (let i = 0; i < stamped.length; i += CHUNK) {
                    const chunk = stamped.slice(i, i + CHUNK);
                    try {
                        // onConflictDoNothing: a row already here — its id (any org's), a number, an email, a login or a
                        // link token another row holds, or a settings row where this org has one — is left as it is; the
                        // insert answers only the rows it wrote, and only those count
                        count += keepRestored(table, await db.insert(table).values(chunk).onConflictDoNothing().returning({ id: table.id }));
                    } catch (e) {
                        if (!isRefusal(e) && !unanswered.has(table)) unanswered.set(table, []);
                        // Bulk failed — fall back row-by-row: a row the database refuses is counted, and said by its table;
                        // a row not reached — no answer, or a reason of the database's own — is counted apart: never the
                        // file's fault, never already here (§0.205)
                        for (const row of chunk) {
                            try {
                                count += keepRestored(table, await db.insert(table).values(row).onConflictDoNothing().returning({ id: table.id }));
                            } catch (e) {
                                if (!isRefusal(e)) {
                                    unreached++;
                                    unanswered.set(table, [...(unanswered.get(table) || []), row.id]);
                                    if (!firstMiss.has(table)) firstMiss.set(table, e?.cause?.message || e?.message);
                                    continue;
                                }
                                refused++;
                                if (!firstCause.has(table)) firstCause.set(table, e?.cause?.message || e?.message);
                            }
                        }
                    }
                }
                tally.set(table, { sent: all.length, written: count, refused, unreached });
                return count;
            }
            // A table's rows landed, and known for it (state §0.435). An insert whose answer was lost may have written its rows:
            // sent again each reads as already here, or gets no answer, and was counted so and never cleaned. What the org
            // holds after, and did not before, this restore wrote. A read that fails leaves the count as the answers gave it.
            async function landRows(table, rows) {
                const ids = [...new Set((rows || []).map((r) => r?.id).filter(isRecordId))];
                const held = () => idsHeld(table, ids).catch((e) => { console.warn('backup: which rows are here could not be read:', e?.cause?.message || e?.message); return null; });
                const before = await held();
                const count = await upsertChunked(table, rows);
                const after = before && unanswered.has(table) ? await held() : null;
                if (!after) return count;
                const known = new Set(restored.get(table) || []);
                const more = ids.filter((id) => after.has(id) && !before.has(id) && !known.has(id));
                const t = tally.get(table);
                tally.set(table, { ...t, written: t.written + more.length, unreached: unanswered.get(table).filter((id) => !after.has(id)).length });
                keepRestored(table, more.map((id) => ({ id })));
                return count + more.length;
            }

            // A restored settings row is THIS org's (state §0.161 — the cross-org audit).
            // Its id is the org's, never the file's: a file naming another org's id could
            // take that id before that org's first save, and every later save of theirs
            // would write nothing. And it carries no credential a file cannot prove is
            // this org's — the web form's token (another org's would make two rows carry
            // it) and the stored Anthropic key (one encryption key serves every org): the
            // form comes back turned off, the key is entered again. With settings unique
            // on org_id, a restore fills an org that has no settings row, and changes
            // nothing for one that has.
            const ownSettings = (rows) => rows.map(r => {
                // Nor a Slack webhook — the address is the credential — and Slack reads disconnected, said once the row
                // has landed (state §0.340, revision 9).
                if (fileHadSlack(r?.extra)) slackInFile = true;
                const extra = r?.extra && typeof r.extra === 'object' && !Array.isArray(r.extra) ? withoutSlack(keysOff(r.extra)) : {};
                if (extra.webToLead && typeof extra.webToLead === 'object') extra.webToLead = { ...extra.webToLead, token: null, enabled: false };
                // The deal model is the server's (AI scoring batch 2A): trained from the org's own deals, never a file's.
                delete extra.dealModel;
                // Nor the integration requests — the server's own key (settingsRevs.js SERVER_KEYS; revision 9).
                delete extra.integrationRequests;
                delete extra.anthropicApiKey;
                // Every key a new revision token, never the file's (state §0.224 — J-B13): a tab of this org that loaded
                // before the restore landed holds none, and its next save is refused once, shown what landed.
                extra.revs = revsMinted(REV_KEYS, mintRev);
                return { ...r, id: orgId, extra };
            });

            let imported = 0;
            const errs = [];
            // One name per member of an org (state §0.196): a member the file brings in
            // under a name a member here already has is restored numbered, "Pat Smith
            // (2)" — nobody can be asked mid-restore — and said so below once the row has
            // landed. A row whose id or address is blank or not text, or that no free
            // name is left for, is not restored, and is an error. Fails closed: names
            // that cannot be checked restore no member.
            const notes = [];
            let renamedMembers = [];
            let waiting = [];   // the file's members this restore did not reach: what is theirs waits for them (clearOwners)
            // Since §0.340 (revision 1) each lands inactive, with no login link, its profile 'Deactivated' — a first
            // sign-in by its address keeps it off (users.mjs) — named below once landed; a row whose login a member here
            // holds is already here; an erased person is left out (membersLanding). Its team name is the one the org's
            // teams list gives its team id (revision 8): the list as the restore leaves it — this org's row, else the
            // file's, which then lands. A list that cannot be read pairs none, and is said.
            if (Array.isArray(ents.users) && ents.users.length) {
                const filed = ents.users.map((u) => u?.id).filter(isRecordId);
                let teamNames = null;
                try {
                    const [held] = await db.select({ teams: sql`${settingsTable.extra}->'teams'` }).from(settingsTable).where(eq(settingsTable.orgId, orgId)).limit(1);
                    const filedRow = Array.isArray(ents.settings) ? ents.settings.find((s) => s && typeof s === 'object') : null;
                    teamNames = teamNamesOf(held ? held.teams : filedRow?.extra?.teams);
                } catch (e) {
                    console.warn('backup: the teams list could not be read:', e?.cause?.message || e?.message);
                    errs.push('users: their team names were not checked against the teams list — each as the file had it.');
                }
                try { const own = membersLanding(await memberNamesOf(orgId), ents.users, { erased, teamNames }); ents.users = own.rows; renamedMembers = own.renamed; heldByLogin = own.heldByLogin; erasedSkipped += own.erased; errs.push(...droppedErrors(own.dropped)); }
                catch (e) { ents.users = []; waiting = filed; console.warn('backup: the names of the members could not be read:', e.message); errs.push('users: not restored — the names of the members could not be checked. Try again.'); }
            }

            // A table's rows the database would not take, said by the table (state §0.205 — Jeff, 15 Oct: "Fix both in
            // 4b-2": they were dropped silently); the cause — the driver's words — to the function log only. Its rows the
            // database never answered for are said once for the restore, below. Each table's count of either is kept for
            // the audit row (notWritten): the window's answer is never stored.
            const notWritten = [];
            const sayRefused = (label, table) => {
                const u = tally.get(table)?.unreached || 0;
                const n = tally.get(table)?.refused || 0;
                if (n || u) notWritten.push({ label, refused: n, unreached: u });
                if (u) console.warn('backup: rows not reached', label, u, firstMiss.get(table));
                if (!n) return;
                errs.push(refusedWords(label, n));
                console.warn('backup: rows refused', label, n, firstCause.get(table));
            };

            // Standard CRM entities
            const crmEntities = [
                { key: 'opportunities', table: opportunities },
                { key: 'accounts',      table: accounts      },
                { key: 'contacts',      table: contacts      },
                { key: 'leads',         table: leads         },
                { key: 'tasks',         table: tasks         },
                { key: 'activities',    table: activities    },
                { key: 'users',         table: users         },
                { key: 'settings',      table: settingsTable },
                { key: 'quotes',        table: quotes        },
                { key: 'products',      table: products      },
                { key: 'pipelines',     table: pipelines     },
            ];

            for (const { key, table } of crmEntities) {
                let rows = ents[key];
                if (!Array.isArray(rows) || rows.length === 0) continue;
                // An erased person never lands — the plan above left them out, with what was theirs (state §0.341).
                // A deal's histories land only as entries in the shape the server writes (state §0.239; Jeff's Q4): a
                // file's junk or a bare entry never lands — the shape is checked, not who made it.
                try { imported += await landRows(table, key === 'settings' ? ownSettings(rows) : key === 'opportunities' ? rows.map(restoredDeal) : rows); }
                catch (e) { errs.push(`${key}: ${e.message}`); }
                sayRefused(key, table);
            }
            // Members restored: this function's caller cache is dropped, as after any write of users in a request (state
            // §0.205 — _lib.mjs invalidateRoster). Since §0.365 the roster is read fresh and the call clears the caller cache
            // alone — each caller's own id and name. A restore adds a member inactive with no login and overwrites none, so
            // no cached caller is one it wrote and nothing it clears is stale: the call stays so a later write of users here
            // (a restore that links or renames) clears it by the rule, with no new site to remember (its harness entries
            // retired as equivalent, §0.365).
            if (Array.isArray(ents.users) && ents.users.length) invalidateRoster(orgId);
            // A renamed member is reported only once its row is here — a row whose id
            // another org holds was skipped by the insert, and was never restored.
            if (renamedMembers.length) {
                try {
                    const landed = new Set((await memberNamesOf(orgId)).map((u) => u.id));
                    notes.push(...restoreNotes(renamedMembers.filter((m) => landed.has(m.id))));
                } catch { /* the restore stands; only its note is lost */ }
            }

            // Dispatch entities (nested under entities.dispatch)
            const dispatch = ents.dispatch;
            let customersFollowed = 0;   // one on an account merged into another since, on that one now (state §0.435)
            let customerStrays = 0;   // a restored customer's link to no account of this org, cleared before its insert (state §0.318)
            if (dispatch && typeof dispatch === 'object') {
                const dispatchEntities = [
                    { key: 'technicians',      table: dispatchTechnicians      },
                    { key: 'vehicles',         table: dispatchVehicles         },
                    { key: 'equipment',        table: dispatchEquipment        },
                    { key: 'customers',        table: dispatchCustomers        },
                    { key: 'serviceLocations', table: dispatchServiceLocations },
                    { key: 'jobs',             table: dispatchJobs             },
                    { key: 'jobLineItems',     table: dispatchJobLineItems     },
                    { key: 'jobStatusHistory', table: dispatchJobStatusHistory },
                ];
                for (const { key, table } of dispatchEntities) {
                    let rows = dispatch[key];
                    if (!Array.isArray(rows) || rows.length === 0) continue;
                    // A job lands with no status token (the review's #1/#3/#15/#19): the customer's link, from a file or a
                    // stored snapshot alike — the one rule the snapshot's file is built by (withoutJobTokens).
                    if (key === 'jobs') rows = withoutJobTokens(rows);
                    // One customer for one CRM account (state §0.318): a file customer on an account of this org another
                    // customer stands for — or an earlier one of the file — lands with no account, and the restore says so
                    // once the insert wrote it (the review: said before, a row the insert skipped was said twice).
                    let unlinkedIds = [], strayIds = [], followedIds = [];
                    if (key === 'customers') {
                        try {
                            const held = await db.select({ id: dispatchCustomers.id, accountId: dispatchCustomers.accountId, customerNumber: dispatchCustomers.customerNumber })
                                .from(dispatchCustomers).where(eq(dispatchCustomers.orgId, orgId));
                            const orgAccounts = await db.select({ id: accounts.id, mergeArchived: accounts.mergeArchived, mergedIntoId: accounts.mergedIntoId }).from(accounts).where(eq(accounts.orgId, orgId));
                            const orgAccountIds = new Set(orgAccounts.map((a) => a.id));
                            const live = survivorsOf(orgAccounts);
                            followedIds = rows.filter((r) => live.has(r?.accountId)).map((r) => r.id);
                            rows = rows.map((r) => (live.has(r?.accountId) ? { ...r, accountId: live.get(r.accountId).id } : r));
                            const linked = restoredCustomerLinks(rows, held, orgAccountIds);
                            rows = linked.rows;
                            unlinkedIds = linked.unlinkedIds;
                            strayIds = linked.strayIds;
                        } catch (e) { errs.push(`dispatch.customers: not restored — their accounts could not be checked (${e?.cause?.message || e?.message})`); continue; }
                    }
                    try { imported += await landRows(table, rows); }
                    catch (e) { errs.push(`dispatch.${key}: ${e.message}`); }
                    if (unlinkedIds.length || strayIds.length || followedIds.length) {
                        const written = new Set(restored.get(table) || []);
                        const n = unlinkedIds.filter((id) => written.has(id)).length;
                        if (n) notes.push(restoredUnlinkedWords(n));
                        customersFollowed += followedIds.filter((id) => written.has(id) && !unlinkedIds.includes(id)).length;
                        customerStrays += strayIds.filter((id) => written.has(id)).length;   // counted with the cleared links, below
                    }
                    sayRefused(`dispatch.${key}`, table);
                }
            }

            // The rows not reached — the database did not answer for them, or did not take them for a reason of its own —
            // said once (state §0.205 — the review): an error — the snapshot 'partial', and a restore that wrote nothing
            // and found nothing already here a 500, as with any error — and counted in the answer (unreached, below).
            const missed = [...tally.values()].reduce((n, t) => n + t.unreached, 0);
            if (missed) errs.push(unreachedWords(missed));

            // The file's rows already here — the same id (any org's), a number, an email, a login or a link token a row holds,
            // or a settings row where this org has one; the insert leaves each as it is — are said apart, never counted as
            // restored (state §0.205 — Jeff, 16 Oct: "Fix both"): the rows sent, less those written, refused or not reached.
            const already = [...tally.values()].reduce((n, t) => n + t.sent - t.written - t.refused - t.unreached, 0) + heldByLogin;
            if (already) notes.push(alreadyWords(already));

            // On the rows it restored, every link that names no row of this org is cleared, and the answer says
            // how many; a file is never refused over a link (state §0.199, E4: "Clear stray links"; Dispatch's
            // links since §0.201). A job's customer, a quote's deal, a location's customer and a line item's or
            // a history entry's job are required: such rows are counted, not changed.
            let swept = null;
            try {
                swept = await clearStrayLinks(orgId, restored);
                const cleared = swept.cleared + customerStrays;   // the customers' strays cleared before their insert too (state §0.318)
                if (cleared) notes.push(`${cleared} link${cleared === 1 ? '' : 's'} that named no record of this organization ${cleared === 1 ? 'was' : 'were'} cleared.`);
                if (swept.jobsWithoutCustomer) notes.push(`${swept.jobsWithoutCustomer} job${swept.jobsWithoutCustomer === 1 ? ' names' : 's name'} a customer that is not in this organization — a job's customer can't be cleared, so ${swept.jobsWithoutCustomer === 1 ? 'it was' : 'they were'} left as restored.`);
                if (swept.quotesWithoutDeal) notes.push(`${swept.quotesWithoutDeal} quote${swept.quotesWithoutDeal === 1 ? ' names' : 's name'} a deal that is not in this organization — a quote's deal can't be cleared, so ${swept.quotesWithoutDeal === 1 ? 'it was' : 'they were'} left as restored.`);
                if (swept.locationsWithoutCustomer) notes.push(`${swept.locationsWithoutCustomer} service location${swept.locationsWithoutCustomer === 1 ? ' names' : 's name'} a customer that is not in this organization — a location's customer can't be cleared, so ${swept.locationsWithoutCustomer === 1 ? 'it was' : 'they were'} left as restored.`);
                if (swept.lineItemsWithoutJob) notes.push(`${swept.lineItemsWithoutJob} job line item${swept.lineItemsWithoutJob === 1 ? ' names' : 's name'} a job that is not in this organization — a line item's job can't be cleared, so ${swept.lineItemsWithoutJob === 1 ? 'it was' : 'they were'} left as restored.`);
                if (swept.historyWithoutJob) notes.push(`${swept.historyWithoutJob} status-history entr${swept.historyWithoutJob === 1 ? 'y names' : 'ies name'} a job that is not in this organization — an entry's job can't be cleared, so ${swept.historyWithoutJob === 1 ? 'it was' : 'they were'} left as restored.`);
                if (swept.failed.length) errs.push(`links: not checked on ${swept.failed.join(', ')} — the restore stands, those links as the file had them.`);
                if (swept.shelfFailed) errs.push('equipment: the units whose holder was cleared could not be marked available — they show as checked out to no one. Set them to Available in Settings → Dispatch → Vehicles & equipment.');
            } catch (e) { errs.push(`links: not checked — ${e?.cause?.message || e?.message}`); }
            // What names a record merged into another since the backup names that one now (state §0.435; Jeff, 15 Dec, Q83).
            let merged = { followed: 0, atTop: 0, failed: true };
            const hadAccount = new Set([ents.contacts, ents.opportunities].flatMap((rows) => (Array.isArray(rows) ? rows : []).filter((r) => r?.accountId).map((r) => r.id)));
            try { merged = await followMerged(orgId, restored, hadAccount); }
            catch (e) { console.warn('backup: links to merged records could not be moved:', e?.cause?.message || e?.message); }
            if (merged.failed) {
                errs.push('links: those to a record merged into another since were not all moved — the restore stands. Open the restored records and pick the one it was merged into.');
            }
            const followed = merged.followed + customersFollowed;
            if (followed) notes.push(followedWords(followed));
            if (merged.atTop) notes.push(atTopWords(merged.atTop));

            // A licence level the org's list lacks — a restored technician's, an open job's minimum, a restored settings
            // row's job templates' — lands as the file holds it (state §0.326; Jeff, 3 Dec: "Keep it, say it"): nothing
            // lowered, a job's minimum never dropped to any technician. Each is counted, naming the levels, against the
            // org's list as the restore leaves it (its own row, the file's where the restore landed it, else the product's
            // defaults); a closed job's level is history; a row already here is none of the restore's. A read that fails
            // is said, never a count of none (§0.292).
            let levelsOff = null;
            const techIds = restored.get(dispatchTechnicians) || [], jobIds = restored.get(dispatchJobs) || [], settingsIds = restored.get(settingsTable) || [];
            if (techIds.length || jobIds.length || settingsIds.length) {
                try {
                    const [held] = await db.select({ extra: settingsTable.extra }).from(settingsTable).where(eq(settingsTable.orgId, orgId)).limit(1);
                    const extra = held?.extra && typeof held.extra === 'object' && !Array.isArray(held.extra) ? held.extra : {};
                    const techs = techIds.length ? await db.select({ licenseLevel: dispatchTechnicians.licenseLevel }).from(dispatchTechnicians).where(and(eq(dispatchTechnicians.orgId, orgId), inArray(dispatchTechnicians.id, techIds))) : [];
                    const jobs = jobIds.length ? await db.select({ minLicense: dispatchJobs.minLicense, status: dispatchJobs.status }).from(dispatchJobs).where(and(eq(dispatchJobs.orgId, orgId), inArray(dispatchJobs.id, jobIds))) : [];
                    levelsOff = restoredLevelsOff({ technicians: techs, jobs, templates: settingsIds.length ? extra.dispatchJobTemplates : [] }, licenseLevelsOf(extra));
                    const said = restoredLevelsWords(levelsOff);
                    if (said) notes.push(said);
                } catch (e) {
                    console.warn('backup: the restored licence levels could not be checked:', e?.cause?.message || e?.message);
                    errs.push('licence levels: not checked — the restore stands, each level as the file had it.');
                }
            }

            // What landed that the org no longer has (state §0.340, revision 8), counted against the org as the restore leaves
            // it and said, as the licence levels above: a deal in a stage or a pipeline the org lacks, a record whose owner
            // is no member here (unassigned since §0.435). A read that fails is said, never a count of none (§0.292).
            const landedOf = (key, table) => { const ids = new Set(restored.get(table) || []); return (Array.isArray(ents[key]) ? ents[key] : []).filter((r) => r && ids.has(r.id)); };
            let stagesOff = 0, pipelinesOff = 0, ownersOffCount = 0;
            const dealsLanded = landedOf('opportunities', opportunities);
            const dealsLeft = dealsLanded.filter(dealLeftOut).length;
            if (dealsLeft) notes.push(dealsLeftOutWords(dealsLeft));
            if (dealsLanded.length) {
                try {
                    const stages = orgStages({ funnelStages: await funnelInOrg(orgId) });
                    const pipelineIds = new Set((await pipelinesInOrg(orgId)).map((p) => p.id));
                    for (const d of dealsLanded) {
                        if (typeof d.stage === 'string' && d.stage && !stageNamed(stages, d.stage)) stagesOff++;
                        if (d.pipelineId && !pipelineIds.has(d.pipelineId)) pipelinesOff++;
                    }
                    if (stagesOff) notes.push(stagesOffWords(stagesOff));
                    if (pipelinesOff) notes.push(pipelinesOffWords(pipelinesOff));
                } catch (e) {
                    console.warn('backup: the restored deals\' stages could not be checked:', e?.cause?.message || e?.message);
                    errs.push('deals: their stages and pipelines were not checked — the restore stands, each as the file had it.');
                }
            }
            // A member not reached is one the file still holds: what they own keeps them, and the file restored again finds them.
            waiting = [...waiting, ...(unanswered.get(users) || [])];
            if (waiting.length) {   // one that is here after all, landed or here before, is not waited for
                const here = await idsHeld(users, waiting).catch(() => new Set());
                waiting = waiting.filter((id) => !here.has(id));
            }
            const owners = await clearOwners(orgId, restored, waiting);
            ownersOffCount = owners.cleared;
            if (ownersOffCount) notes.push(ownersOffWords(ownersOffCount));
            if (owners.failed.length) errs.push(`owners: not checked on ${owners.failed.join(', ')} — the restore stands, each owner there as the file had it.`);
            if (waiting.length) errs.push('owners: what the members not restored own still names them — restore the file again to bring them back.');
            // The members it brought back, by name: each inactive, with no sign-in (revision 1).
            const membersBack = (Array.isArray(ents.users) ? ents.users : []).filter((u) => u && (restored.get(users) || []).includes(u.id));
            if (membersBack.length) notes.push(membersOffWords(membersBack.map((u) => u.name || u.email || u.id)));
            // Slack, only when the settings row landed and the file held a connection (revision 9).
            if (slackInFile && (restored.get(settingsTable) || []).length) notes.push(SLACK_NOTE);
            // What the erasure left out, cleared and kept (state §0.341 C7) — counted by what the insert wrote, a row this org
            // already holds said as still here (review §0.341 #2); and the requests it could not read.
            const planDone = plan ? erasedLanded(plan.touched, { held: heldTouched, landed: Object.fromEntries(Object.entries(TOUCHED_TABLES).map(([key, table]) => [key, new Set((restored.get(table) || []).map(String))])) }) : null;
            notes.push(...erasedPlanNotes({ ...(plan ? plan.counts : {}), ...(planDone ? { records: planDone.records, fields: planDone.fields, stayed: planDone.stayed, unread: planDone.unread } : {}), people: erasedSkipped }));
            if (erasedUnread) notes.push(erasedUnreadWords(erasedUnread));
            if (datesFellBack) notes.push(datesFellBackWords(datesFellBack));

            // Each deal scored by the server, never the file (AI scoring batch 2A): the restored deals land with none
            // (restoredDeal), and the org's deals are scored on its model as stored. A failure leaves them for the
            // nightly pass and says so.
            try { await scoreOrgDeals(orgId, { train: false }); }
            catch (e) { errs.push(`deal scores: not worked out — ${e?.cause?.message || e?.message}; the nightly pass will.`); }

            // Settle the restore's own row, written 'running' before its first insert (state §0.340, revision 7): ready, or
            // partial — some rows written, errors — or failed, nothing written. A settle that fails leaves it 'running',
            // which the list reads as failed after 15 minutes; the restore itself stands.
            try {
                await db.update(backups)
                    .set({ status: errs.length ? (imported === 0 ? 'failed' : 'partial') : 'ready', recordCount: imported, durationMs: Date.now() - startMs })
                    .where(and(eq(backups.id, snapId), eq(backups.orgId, orgId)));
            } catch (e) { console.warn('backup: the restore\'s row could not be settled:', e?.cause?.message || e?.message); }
            // A restore writes rows into every table it names — the most consequential
            // write an Admin can make, and the one the log must carry (§0.143).
            // The links it cleared and the rows it left are the log's too (§0.143), not only the answer's.
            const linkDetail = swept ? [
                (swept.cleared + customerStrays) ? `${swept.cleared + customerStrays} link${swept.cleared + customerStrays === 1 ? '' : 's'} cleared` : '',   // the customers' strays too (state §0.318)
                swept.jobsWithoutCustomer ? `${swept.jobsWithoutCustomer} job${swept.jobsWithoutCustomer === 1 ? '' : 's'} with a customer not in this org` : '',
                swept.quotesWithoutDeal ? `${swept.quotesWithoutDeal} quote${swept.quotesWithoutDeal === 1 ? '' : 's'} with a deal not in this org` : '',
                swept.locationsWithoutCustomer ? `${swept.locationsWithoutCustomer} location${swept.locationsWithoutCustomer === 1 ? '' : 's'} with a customer not in this org` : '',
                swept.lineItemsWithoutJob ? `${swept.lineItemsWithoutJob} line item${swept.lineItemsWithoutJob === 1 ? '' : 's'} with a job not in this org` : '',
                swept.historyWithoutJob ? `${swept.historyWithoutJob} history entr${swept.historyWithoutJob === 1 ? 'y' : 'ies'} with a job not in this org` : '',
            ].filter(Boolean).join(' · ') : '';
            // And which tables' rows were refused or not reached, each with its count (state §0.205 — the review): the
            // window's answer is never stored, so this row is the record that outlives it ("· refused: products 1").
            const rowsBy = (k) => notWritten.filter((t) => t[k]).map((t) => `${t.label} ${t[k]}`).join(', ');
            const levelDetail = restoredLevelsDetail(levelsOff);   // the levels off the list, counted (state §0.326)
            const rowDetail = [rowsBy('refused') && `refused: ${rowsBy('refused')}`, rowsBy('unreached') && `not reached: ${rowsBy('unreached')}`].filter(Boolean).join(' · ');
            // Since §0.340 its source (a file, or the snapshot by id and time) and what the restore left or brought back
            // inactive (revisions 1, 5, 8; "Skip and count").
            const keptDetail = [
                membersBack.length ? `${membersBack.length} member${membersBack.length === 1 ? '' : 's'} restored inactive: ${membersBack.map((u) => u.name || u.email || u.id).join(', ')}` : '',
                erasedSkipped ? `${erasedSkipped} erased left out` : '',
                planDone?.records ? `${planDone.records} record${planDone.records === 1 ? '' : 's'} naming them left out` : '',
                planDone?.fields ? `${planDone.fields} link${planDone.fields === 1 ? '' : 's'} to them cleared` : '',
                planDone?.stayed ? `${planDone.stayed} already here by id` : '',
                erasedUnread ? `${erasedUnread} erasure request${erasedUnread === 1 ? '' : 's'} naming no single address` : '',
                stagesOff ? `${stagesOff} deal${stagesOff === 1 ? '' : 's'} on a stage not in this org` : '',
                pipelinesOff ? `${pipelinesOff} deal${pipelinesOff === 1 ? '' : 's'} on a pipeline not in this org` : '',
                ownersOffCount ? `${ownersOffCount} record${ownersOffCount === 1 ? '' : 's'} with an owner not in this org, unassigned` : '',
                followed ? `${followed} moved to a record merged into` : '',
                merged.atTop ? `${merged.atTop} account${merged.atTop === 1 ? '' : 's'} at the top level, the parent merged away` : '',
                dealsLeft ? `${dealsLeft} deal${dealsLeft === 1 ? '' : 's'} with a value left out` : '',
                datesFellBack ? `${datesFellBack} date${datesFellBack === 1 ? '' : 's'} unread` : '',
                slackInFile && (restored.get(settingsTable) || []).length ? 'Slack disconnected' : '',
            ].filter(Boolean).join(' · ');
            const sourceDetail = source ? ` · snapshot of ${source.createdAt || 'an unknown time'}` : '';
            await auditAs(orgId, userId, { action: 'backup.restored', entityType: 'backup', entityId: snapId, entityName: source ? fromSnapshot(source.id) : FROM_FILE, detail: `${imported} records imported${sourceDetail}${linkDetail ? ` · ${linkDetail}` : ''}${levelDetail ? ` · ${levelDetail}` : ''}${keptDetail ? ` · ${keptDetail}` : ''}${already ? ` · ${already} already here` : ''}${errs.length ? ` · ${errs.length} error${errs.length === 1 ? '' : 's'}` : ''}${rowDetail ? ` · ${rowDetail}` : ''}` });

            // The answer counts the rows not reached (state §0.205 — the re-check): with any, the restore may have
            // written records no count shows, so the window reloads the page on Close — on a 500 as on a 200.
            return {
                statusCode: errs.length && imported === 0 && !already ? 500 : 200,
                headers,
                body: JSON.stringify({ ok: imported > 0, imported, unreached: missed, errors: errs, notes, snapId }),
            };
    } catch (e) {
        // A restore that threw is settled 'failed', never left 'running' (which the list reads as failed after 15 minutes).
        try { await db.update(backups).set({ status: 'failed', durationMs: Date.now() - startMs }).where(and(eq(backups.id, snapId), eq(backups.orgId, orgId))); }
        catch (f) { console.warn('backup: the restore\'s row could not be marked failed:', f?.message); }
        throw e;
    }
}

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { orgId, userId } = auth;

    const forbidden = requireRole(auth, ['Admin'], headers);
    if (forbidden) return forbidden;

    try {
        // ── GET ───────────────────────────────────────────────────────────────
        if (event.httpMethod === 'GET') {
            const params = event.queryStringParameters || {};

            // ?id=&link=1&zone=  →  a short signed link to the stored file (state §0.340; Jeff, 7 Dec: downloaded by a short
            // signed link, Admin only, the Download writes an org-scoped audit row). The row must be this org's, stored and
            // ready, its file there (HeadObject); the audit row is written by a throwing insert BEFORE the link is made — no
            // link without its record. No file passes through the function. The name is built here in the member's zone.
            if (params.id && params.link === '1') {
                if (!zoneReadable(params.zone)) {
                    return { statusCode: 400, headers, body: JSON.stringify({ error: `The time zone ${zoneShown(params.zone)} could not be read — reload the page and try again.`, field: 'zone' }) };
                }
                const [snap] = await db.select(SNAP_FIELDS).from(backups)
                    .where(and(eq(backups.id, String(params.id)), eq(backups.orgId, orgId))).limit(1);
                if (!snap) return notFound();
                const refused = noFileOf(snap, orgId);
                if (refused) return refused;
                if (!(await storeHead(orgId, snap.id, snap.objectKey))) return noFile(NO_FILE.gone);
                const takenAt = instantOfText(snap.createdAt);
                const fileName = backupFileName(takenAt, params.zone);
                if (!fileName) throw new Error('backup: the snapshot\'s time could not be read.');
                const callerName = await getCallerName(userId, orgId);
                const [recorded] = await db.insert(auditLog).values({ orgId,
                    id:         'audit_' + randomUUID(),
                    action:     'backup.downloaded',
                    entityType: 'backup',
                    entityId:   snap.id,
                    entityName: fileName,
                    detail:     `${TYPE_SHOWN[snap.type] === 'scheduled' ? 'Scheduled' : 'Manual'} snapshot of ${takenAt} · ${snap.recordCount ?? 0} records · ${formatSize(snap.sizeBytes)}`,
                    userId,
                    userName:   callerName || null,
                    timestamp:  new Date(),
                }).returning();
                await streamAudit(orgId, recorded);
                const url = await storeLink(orgId, snap.id, snap.objectKey, fileName);
                return { statusCode: 200, headers, body: JSON.stringify({ url, expiresIn: LINK_TTL_S, fileName }) };
            }

            // The list — newest first — and the schedule as stored, else the default (`saved: false`), with what the job
            // cannot read of it said (readSchedule's notes: the fallback it runs on).
            // Its counts are of every row, not the newest ones listed (state §0.432): a stored one is the page's own hasFile.
            const isStored = sql`(${backups.status} = 'ready' and ${backups.type} <> 'import' and ${backups.objectKey} is not null)`;
            const [rows, schedRows, [totals]] = await Promise.all([
                db.select(SNAP_FIELDS).from(backups).where(eq(backups.orgId, orgId)).orderBy(desc(backups.createdAt)).limit(LIST_LIMIT),
                db.select().from(backupSchedule).where(eq(backupSchedule.orgId, orgId)).limit(1),
                db.select({ rows: sql`count(*)::int`, stored: sql`(count(*) filter (where ${isStored}))::int`, storedBytes: sql`coalesce(sum(${backups.sizeBytes}) filter (where ${isStored}), 0)::float8` })
                    .from(backups).where(eq(backups.orgId, orgId)),
            ]);
            // Labels only (a failed read names no one — never a refusal of the list): each maker by member name, and each
            // restore's source by its own audit row.
            let names = new Map();
            try {
                for (const m of await memberNamesOf(orgId)) { if (m.clerkUserId) names.set(m.clerkUserId, m.name); names.set(m.id, m.name); }
            } catch (e) { names = new Map(); console.warn('backup: the makers\' names could not be read:', e?.message); }
            const sources = new Map();
            const importIds = rows.filter((r) => r.type === 'import').map((r) => r.id);
            if (importIds.length) {
                try {
                    const said = await db.select({ entityId: auditLog.entityId, entityName: auditLog.entityName }).from(auditLog)
                        .where(and(eq(auditLog.orgId, orgId), eq(auditLog.action, 'backup.restored'), inArray(auditLog.entityId, importIds)));
                    for (const a of said) sources.set(a.entityId, sourceOfName(a.entityName));
                } catch (e) { console.warn('backup: the restores\' sources could not be read:', e?.message); }
            }
            const stored = schedRows[0] || null;
            const shown = stored ? Object.fromEntries(SCHEDULE_FIELDS.map((k) => [k, stored[k] ?? null])) : { ...DEFAULT_SCHEDULE };

            return {
                statusCode: 200,
                headers,
                body: JSON.stringify({
                    snapshots: rows.map((r) => rowOf(r, { names, sources })),
                    totals: totals || null,
                    schedule: { ...shown, saved: !!stored },
                    scheduleNotes: readSchedule(stored).notes,
                }),
            };
        }

        // ── POST: Run backup now — a manual snapshot, stored ──────────────────
        // takeSnapshot leaves the row 'failed' on any failure and throws: the 500 below (serverErrorBody).
        if (event.httpMethod === 'POST') {
            const row = await takeSnapshot(orgId, { type: 'manual', by: userId });
            // What the org's completed erasures left out of it, when any (§0.341 C4).
            const left = row.erasedLeftOut || {};
            const leftDetail = [
                left.people ? `${left.people} erased left out` : '',
                left.records ? `${left.records} record${left.records === 1 ? '' : 's'} naming them left out` : '',
                left.fields ? `${left.fields} link${left.fields === 1 ? '' : 's'} to them cleared` : '',
            ].filter(Boolean).join(' · ');
            await auditAs(orgId, userId, { action: 'backup.created', entityType: 'backup', entityId: row.id, entityName: 'Manual snapshot', detail: `${row.recordCount} records · ${formatSize(row.sizeBytes)}${leftDetail ? ` · ${leftDetail}` : ''}` });
            const by = await getCallerName(userId, orgId);
            return { statusCode: 200, headers, body: JSON.stringify(rowOf(row, { by: by || null })) };
        }

        // ── PUT: save schedule config ─────────────────────────────────────────
        if (event.httpMethod === 'PUT') {
            let body = null;
            try { body = JSON.parse(event.body || ''); } catch { /* not JSON: refused below, as a body that is no schedule */ }
            const schedId = `sched_${orgId}`;

            // The org's one schedule row (sched_<org>) stays an upsert — the first save makes it. Each field the body names
            // anew is checked (scheduleRefusal — a 400 naming the field, nothing written); a field it does not name keeps
            // the stored value, never asked again, else the default (scheduleMerged; state §0.242, §0.340).
            const [stored] = await db.select().from(backupSchedule).where(eq(backupSchedule.orgId, orgId)).limit(1);
            const refused = scheduleRefusal(body, stored || null);
            if (refused) return { statusCode: 400, headers, body: JSON.stringify({ error: refused.error, field: refused.field }) };
            const merged = scheduleMerged(body, stored || null);
            const schedule = { ...merged, updatedAt: new Date() };

            await db.insert(backupSchedule).values({ id: schedId, orgId, ...schedule }).onConflictDoUpdate({
                target: backupSchedule.id, setWhere: eq(backupSchedule.orgId, orgId),
                set: schedule,
            });
            await auditAs(orgId, userId, { action: 'backup.schedule_set', entityType: 'backup', entityId: schedId, entityName: 'Backup schedule', detail: scheduleWords(merged) });

            return { statusCode: 200, headers, body: JSON.stringify({ ok: true, schedule: { ...merged, saved: true } }) };
        }

        // ── PATCH: restore — from an uploaded file, or (?id=) a stored snapshot ──
        if (event.httpMethod === 'PATCH') {
            const params = event.queryStringParameters || {};
            if (params.id) {
                // The row by its id AND the caller's org; its key the one keyOf builds for them (revision 2).
                const [snap] = await db.select(SNAP_FIELDS).from(backups)
                    .where(and(eq(backups.id, String(params.id)), eq(backups.orgId, orgId))).limit(1);
                if (!snap) return notFound();
                const refused = noFileOf(snap, orgId);
                if (refused) return refused;
                const text = await storeGet(orgId, snap.id, snap.objectKey);
                if (text === null) return noFile(NO_FILE.gone);
                const stored = JSON.parse(text);   // the server's own file: one it cannot read is its 500
                // A stored file that names another workspace is not read (state §0.341 C5): its row and key are this org's.
                if (!stored || typeof stored !== 'object' || stored.orgId !== orgId) return noFile(NO_FILE.otherOrg);
                return await restoreEntities(orgId, userId, stored, { source: { id: snap.id, createdAt: instantOfText(snap.createdAt) }, sizeBytes: Buffer.byteLength(text, 'utf8') });
            }
            let payload;
            try {
                payload = JSON.parse(event.body || '{}');
            } catch {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid JSON body' }) };
            }
            // Before anything is read or written: another workspace's file, or one naming none, is a 400 (§0.341 C5).
            const otherFile = fileOrgRefusal(payload, orgId);
            if (otherFile) return otherFile;
            return await restoreEntities(orgId, userId, payload, { sizeBytes: Buffer.byteLength(event.body || '', 'utf8') });
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('Backup error:', err.message);
        console.error('Backup error stack:', err.stack);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'backup') };
    }
};

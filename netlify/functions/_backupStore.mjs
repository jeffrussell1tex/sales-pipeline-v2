// _backupStore.mjs — where a backup's file is kept, and how one is taken (state §0.340, batch 4d; Jeff, 7 Dec: snapshots
// stored in the R2 bucket Documents uses, org-keyed, downloaded by a short signed link, Admin only; a snapshot holds the
// tables the restore takes, no credential in it).
//
// The key is `backups/<orgId>/<id>.json`, built only here (keyOf) from a row's own org and id. A document's key always
// starts with its org id (documents.mjs buildKey: `org_…/…`), so no presigned PUT a member is handed can reach
// `backups/`. Every read, sign and delete re-checks the stored key equals keyOf(orgId, id), and every call to the bucket
// is bounded (STORE_TIMEOUT_MS): a store that does not answer fails the one call, never the job's whole run.
//
// The store's client is the seam a test fakes (backupStoreSeam): tests/backup-store.test.mjs and
// tests/integration/backups.itest.mjs hand in their own, so no test calls R2.
import { db } from '../../db/index.js';
import {
    backups, dsrQueue,
    opportunities, accounts, contacts, leads, tasks, activities,
    users, settings as settingsTable, quotes, products, pipelines,
    dispatchTechnicians, dispatchVehicles, dispatchEquipment,
    dispatchCustomers, dispatchServiceLocations,
    dispatchJobs, dispatchJobLineItems, dispatchJobStatusHistory,
    dispatchServicePlans, dispatchPlanVisits, dispatchScheduleBlocks,
} from '../../db/schema.js';
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import { QueryBuilder } from 'drizzle-orm/pg-core';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomBytes, createHash } from 'crypto';
import { CRM_TABLES, DISPATCH_TABLES, SNAPSHOT_SCHEMA, snapshotRows, erasedEmailsOf, erasedPlan, activeAddressesOf } from '../../src/utils/backupRestore.js';
import { faultOf } from './_faults.mjs';

// The schema's tables by their export name: CRM_TABLES and DISPATCH_TABLES name them (tests/backup-tables.test.mjs walks it).
const TABLES = {
    opportunities, accounts, contacts, leads, tasks, activities, users, settings: settingsTable, quotes, products, pipelines,
    dispatchTechnicians, dispatchVehicles, dispatchEquipment, dispatchCustomers, dispatchServiceLocations,
    dispatchJobs, dispatchJobLineItems, dispatchJobStatusHistory, dispatchServicePlans, dispatchPlanVisits, dispatchScheduleBlocks,
};
export const SNAPSHOT_TABLES = Object.freeze([
    ...CRM_TABLES.map((t) => Object.freeze({ ...t, dispatch: false, table: TABLES[t.schema] })),
    ...DISPATCH_TABLES.map((t) => Object.freeze({ ...t, dispatch: true, table: TABLES[t.schema] })),
]);

export const JOB_MAKER = 'backup-job';    // a scheduled snapshot's triggered_by: the job's, read as "Backup job"
export const LINK_TTL_S = 300;           // a download link's lifetime, as Documents' (documents.mjs GET_TTL)
export const STORE_TIMEOUT_MS = 6000;     // one call to the bucket, at most (revision 12)

// ── The store ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// A test hands in { client: { send(command, options) }, sign(client, command, { expiresIn }) }; null is R2.
export const backupStoreSeam = { client: null, sign: null };

let _r2;
function r2() {
    if (backupStoreSeam.client) return backupStoreSeam.client;
    if (_r2) return _r2;
    _r2 = new S3Client({
        region: 'auto',
        endpoint: process.env.R2_ENDPOINT,
        forcePathStyle: true,
        requestChecksumCalculation: 'WHEN_REQUIRED',  // as documents.mjs: the SDK's default checksums break R2
        responseChecksumValidation: 'WHEN_REQUIRED',
        credentials: {
            accessKeyId: process.env.R2_ACCESS_KEY_ID,
            secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
        },
    });
    return _r2;
}
const BUCKET = () => process.env.R2_BUCKET;
const send = (command, timeoutMs = STORE_TIMEOUT_MS) => r2().send(command, { abortSignal: AbortSignal.timeout(timeoutMs) });

const ORG_RE = /^[A-Za-z0-9_-]{1,100}$/;
const ID_RE = /^bk_[0-9a-f]{24}$/;
const FILE_NAME_RE = /^[A-Za-z0-9._-]{1,180}\.json$/;

/** A new snapshot's or restore's id: 'bk_' + 24 hex, random. */
export const newBackupId = () => `bk_${randomBytes(12).toString('hex')}`;

/** A scheduled slot's id: 'bk_' + the first 24 hex of sha256(orgId|slot ISO) — the slot's claim (a second is a no-op). */
export function slotBackupId(orgId, slot) {
    const at = slot instanceof Date ? slot : new Date(slot);
    if (Number.isNaN(at.getTime())) throw new Error('_backupStore.slotBackupId: the slot cannot be read.');
    return `bk_${createHash('sha256').update(`${orgId}|${at.toISOString()}`).digest('hex').slice(0, 24)}`;
}

/** The one key a snapshot's file is kept under. Throws on an org or id of any other shape. */
export function keyOf(orgId, id) {
    if (typeof orgId !== 'string' || !ORG_RE.test(orgId)) throw new Error('_backupStore.keyOf: not an organization id.');
    if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error('_backupStore.keyOf: not a snapshot id.');
    return `backups/${orgId}/${id}.json`;
}

// The key to use for a stored row: keyOf, and the row's own key must be it — never a key a row carries alone.
function checkedKey(orgId, id, storedKey) {
    const key = keyOf(orgId, id);
    if (storedKey !== key) throw new Error('_backupStore: the stored key is not this snapshot\'s.');
    return key;
}

// ── An export's file (state §0.342; Jeff, 8 Dec: "Stored, emailed link", "7 days") ─────────────────────────────────────
// The same bucket and client, its own key family: `exports/<orgId>/<runId>.<csv|json>`, built only here (exportKeyOf)
// from a run's own org, id and format — a document's key starts with its org id, a backup's with `backups/`, so neither
// reaches it. Every head, delete and link re-checks the stored key is exportKeyOf's.
const EXPORT_RUN_ID_RE = /^(?:run_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|xr_[0-9a-f]{24})$/;
const EXPORT_LINK_NAME_RE = /^[A-Za-z0-9._-]{1,180}\.(?:csv|json)$/;
const EXPORT_TYPES = Object.freeze({ CSV: 'text/csv; charset=utf-8', JSON: 'application/json' });

/** The one key an export run's file is kept under. Throws on an org, run id or format of any other shape. */
export function exportKeyOf(orgId, runId, format) {
    if (typeof orgId !== 'string' || !ORG_RE.test(orgId)) throw new Error('_backupStore.exportKeyOf: not an organization id.');
    if (typeof runId !== 'string' || !EXPORT_RUN_ID_RE.test(runId)) throw new Error('_backupStore.exportKeyOf: not an export run id.');
    if (format !== 'CSV' && format !== 'JSON') throw new Error('_backupStore.exportKeyOf: not CSV or JSON.');
    return `exports/${orgId}/${runId}.${format === 'JSON' ? 'json' : 'csv'}`;
}

function checkedExportKey(orgId, runId, format, storedKey) {
    const key = exportKeyOf(orgId, runId, format);
    if (storedKey !== key) throw new Error('_backupStore: the stored key is not this export\'s.');
    return key;
}

/** Stores an export's file, bounded by `timeoutMs` (the job's background run waits longer). */
export async function exportPut(orgId, runId, format, body, { timeoutMs = STORE_TIMEOUT_MS } = {}) {
    await send(new PutObjectCommand({ Bucket: BUCKET(), Key: exportKeyOf(orgId, runId, format), Body: body, ContentType: EXPORT_TYPES[format] }), timeoutMs);
}

/** Whether the export's file is stored: true / false (no such object); any other failure throws. */
export async function exportHead(orgId, runId, format, storedKey) {
    try {
        await send(new HeadObjectCommand({ Bucket: BUCKET(), Key: checkedExportKey(orgId, runId, format, storedKey) }));
        return true;
    } catch (e) {
        if (isMissing(e)) return false;
        throw e;
    }
}

/** Deletes the export's file; one already gone counts as gone — and that it is gone is checked (head), else this throws. */
export async function exportRemove(orgId, runId, format, storedKey) {
    const key = checkedExportKey(orgId, runId, format, storedKey);
    try {
        await send(new DeleteObjectCommand({ Bucket: BUCKET(), Key: key }));
    } catch (e) {
        if (!isMissing(e)) throw e;
    }
    if (await exportHead(orgId, runId, format, key)) throw new Error('_backupStore.exportRemove: the file is still stored.');
}

/** A presigned GET of the export's file, LINK_TTL_S seconds, saved as `fileName` (one of exportFileName's). */
export async function exportLink(orgId, runId, format, storedKey, fileName) {
    if (typeof fileName !== 'string' || !EXPORT_LINK_NAME_RE.test(fileName)) throw new Error('_backupStore.exportLink: not a file name.');
    const command = new GetObjectCommand({
        Bucket: BUCKET(), Key: checkedExportKey(orgId, runId, format, storedKey),
        ResponseContentDisposition: `attachment; filename="${fileName}"`,
    });
    return (backupStoreSeam.sign || getSignedUrl)(r2(), command, { expiresIn: LINK_TTL_S });
}

const isMissing = (e) => e?.name === 'NotFound' || e?.name === 'NoSuchKey' || e?.Code === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404;

/** Stores a snapshot's file (application/json), bounded by `timeoutMs` — the background job's put waits longer (§0.341 D4). */
export async function storePut(orgId, id, json, { timeoutMs = STORE_TIMEOUT_MS } = {}) {
    await send(new PutObjectCommand({ Bucket: BUCKET(), Key: keyOf(orgId, id), Body: json, ContentType: 'application/json' }), timeoutMs);
}

/** Whether the file is stored: true / false (no such object); any other failure throws. */
export async function storeHead(orgId, id, storedKey) {
    try {
        await send(new HeadObjectCommand({ Bucket: BUCKET(), Key: checkedKey(orgId, id, storedKey) }));
        return true;
    } catch (e) {
        if (isMissing(e)) return false;
        throw e;
    }
}

/** The file's text; null when it is not stored. */
export async function storeGet(orgId, id, storedKey) {
    let res;
    try {
        res = await send(new GetObjectCommand({ Bucket: BUCKET(), Key: checkedKey(orgId, id, storedKey) }));
    } catch (e) {
        if (isMissing(e)) return null;
        throw e;
    }
    return res.Body.transformToString('utf8');
}

/** Deletes the file; a file already gone counts as gone — and that it is gone is checked (head), else this throws. */
export async function storeRemove(orgId, id, storedKey) {
    const key = checkedKey(orgId, id, storedKey);
    try {
        await send(new DeleteObjectCommand({ Bucket: BUCKET(), Key: key }));
    } catch (e) {
        if (!isMissing(e)) throw e;
    }
    if (await storeHead(orgId, id, key)) throw new Error('_backupStore.storeRemove: the file is still stored.');
}

/** A presigned GET of the file, LINK_TTL_S seconds, saved as `fileName` (one of backupFileName's). */
export async function storeLink(orgId, id, storedKey, fileName) {
    if (typeof fileName !== 'string' || !FILE_NAME_RE.test(fileName)) throw new Error('_backupStore.storeLink: not a file name.');
    const command = new GetObjectCommand({
        Bucket: BUCKET(), Key: checkedKey(orgId, id, storedKey),
        ResponseContentDisposition: `attachment; filename="${fileName}"`,
    });
    return (backupStoreSeam.sign || getSignedUrl)(r2(), command, { expiresIn: LINK_TTL_S });
}

// ── The snapshot ──────────────────────────────────────────────────────────────────────────────────────────────────────

// Each column by its key, a date as text (`col::text`) — never a Date: the driver reads a `timestamp without time zone`
// in the process's own zone (state §0.91), and the restore writes this text back as it is (restoredDateOf).
const fieldsOf = (table) => Object.fromEntries(Object.entries(getTableColumns(table))
    .map(([k, c]) => [k, (c.dataType === 'date' ? sql`${c}::text` : sql`${c}`).as(k)]));

/**
 * The org's tables, read in ONE read-only RepeatableRead transaction (revision 6): every table as of one moment, so a
 * deal and the account it names agree. Drizzle builds each statement (no database), the neon client sends them together.
 * Since §0.341 (C4) one more statement after them, in the same read: the org's COMPLETED erasures, under ERASURES — never
 * a table of the file.
 * @returns {Promise<Map<string, object[]>>}  the file's entity key → rows; ERASURES → { subject, type, status }
 */
export const ERASURES = 'erasures';
export async function readOrgTables(orgId) {
    if (typeof orgId !== 'string' || !orgId) throw new Error('_backupStore.readOrgTables: orgId is required.');
    return readOrgRows(orgId, SNAPSHOT_TABLES, { erasures: true });
}

/**
 * Some of the org's tables, read in ONE read-only RepeatableRead transaction (readOrgTables's read, generalised for an
 * export's scope — state §0.342): each entry `{ key, table }` read whole in the org, dates as text; the org's completed
 * erasures after them under ERASURES when `erasures`; `statementTimeoutMs` sets the transaction's own statement timeout
 * first (an export's read, READ_MS — never the snapshot's). Every statement answered, or this throws.
 * @param {string} orgId
 * @param {{ key: string, table: object }[]} entries
 * @param {{ erasures?: boolean, statementTimeoutMs?: number|null }} [opts]
 * @returns {Promise<Map<string, object[]>>}
 */
export async function readOrgRows(orgId, entries, { erasures = false, statementTimeoutMs = null } = {}) {
    if (typeof orgId !== 'string' || !orgId) throw new Error('_backupStore.readOrgRows: orgId is required.');
    if (statementTimeoutMs != null && !(Number.isInteger(statementTimeoutMs) && statementTimeoutMs > 0)) throw new Error('_backupStore.readOrgRows: the statement timeout is not a whole number of milliseconds.');
    const qb = new QueryBuilder();
    const queries = entries.map(({ table }) => qb.select(fieldsOf(table)).from(table).where(eq(table.orgId, orgId)).toSQL());
    if (erasures) {
        queries.push(qb.select({ subject: dsrQueue.subject, type: dsrQueue.type, status: dsrQueue.status }).from(dsrQueue)
            .where(and(eq(dsrQueue.orgId, orgId), eq(dsrQueue.type, 'erasure'), eq(dsrQueue.status, 'completed'))).toSQL());
    }
    // A whole number checked above, written as a literal: SET takes no parameter.
    const lead = statementTimeoutMs != null ? [{ sql: `set local statement_timeout = ${statementTimeoutMs}`, params: [] }] : [];
    const all = [...lead, ...queries];
    const results = await db.$client.transaction(
        all.map((q) => db.$client.query(q.sql, q.params)),
        { isolationLevel: 'RepeatableRead', readOnly: true },
    );
    // Every statement answered, or the read failed — never a list of none erased (state §0.292).
    if (!Array.isArray(results) || results.length !== all.length) throw new Error('_backupStore.readOrgRows: the read did not answer every statement.');
    const rowsAt = (i) => { const r = results[lead.length + i]; return Array.isArray(r) ? r : Array.isArray(r?.rows) ? r.rows : []; };
    const out = new Map();
    entries.forEach(({ key }, i) => out.set(key, rowsAt(i)));
    if (erasures) out.set(ERASURES, rowsAt(entries.length));
    return out;
}

/**
 * The file a snapshot stores: { json, recordCount, erasedLeftOut } — every row of the tables, credentials stripped,
 * compact JSON. An erased person is left out, with what is theirs (state §0.341 C4; Jeff, 8 Dec: "Leave them out"): the
 * restore's one rule (erasedPlan) over the org's completed erasures (ERASURES), an address the file's own ACTIVE members
 * hold never left out; held none — every parent in the file is live. The file and the answer carry its counts.
 */
export function snapshotFile(orgId, id, tables, takenAt) {
    const read = { dispatch: {} };
    for (const { key, dispatch } of SNAPSHOT_TABLES) {
        const rows = snapshotRows(key, tables.get(key));
        if (dispatch) read.dispatch[key] = rows;
        else read[key] = rows;
    }
    const plan = erasedPlan(read, erasedEmailsOf(tables.get(ERASURES)), { active: activeAddressesOf(read.users) });
    const entities = plan.entities;
    let recordCount = 0;
    for (const { key, dispatch } of SNAPSHOT_TABLES) recordCount += (dispatch ? entities.dispatch[key] : entities[key]).length;
    const erasedLeftOut = plan.counts;
    const json = JSON.stringify({ schema: SNAPSHOT_SCHEMA, snapshotId: id, takenAt, orgId, erasedLeftOut, entities });
    return { json, recordCount, erasedLeftOut };
}

const ROW_ANSWER = {
    id: backups.id, type: backups.type, status: backups.status, recordCount: backups.recordCount, sizeBytes: backups.sizeBytes,
    durationMs: backups.durationMs, triggeredBy: backups.triggeredBy, objectKey: backups.objectKey,
    createdAt: sql`${backups.createdAt}::text`,
};

/**
 * Takes one snapshot of the org: its row 'running' (made here, or — `claimed` — by the job's slot claim), then the file
 * read, built and stored, then the row 'ready' with its counts and key. On any failure the row is set 'failed' (the
 * error carries it as `failedRow` when that write answered it) and a file already stored is removed — by the scheduled
 * job only while `cleanupBy` (on `clock`) leaves the remove's two bounded calls (the review's #4: else the file is left,
 * its failed row keeping its key, for retention to remove) — never when the 'ready' write threw, which may have landed
 * (the sixth review's #1: the file is left; the failed write takes only a row still running); the error is thrown. `settleFailed` false (the job's claim):
 * the row is left for the caller to set failed, in one batch with its audit row (backup-runs.mjs; the fourth review's #2).
 * @param {string} orgId
 * @param {{ id?: string, type?: 'manual'|'scheduled', by?: string|null, claimed?: boolean, cleanupBy?: number, clock?: () => number, settleFailed?: boolean, putTimeoutMs?: number }} opts  putTimeoutMs: the put's bound (the job's background run: STORE_PUT_TIMEOUT_MS)
 * @returns {Promise<object>}  the row as stored (ROW_ANSWER's fields; createdAt as the database prints it)
 */
export async function takeSnapshot(orgId, { id = newBackupId(), type = 'manual', by = null, claimed = false, cleanupBy = Infinity, clock = Date.now, settleFailed = true, putTimeoutMs = STORE_TIMEOUT_MS } = {}) {
    const objectKey = keyOf(orgId, id);
    const startMs = Date.now();
    if (!claimed) {
        await db.insert(backups).values({ id, orgId, type, status: 'running', recordCount: 0, sizeBytes: 0, durationMs: 0, triggeredBy: by, objectKey });
    }
    let stored = false;
    let settleUnknown = false;   // the 'ready' write threw: it may have landed (the sixth review's #1)
    try {
        const tables = await readOrgTables(orgId);
        const { json, recordCount, erasedLeftOut } = snapshotFile(orgId, id, tables, new Date().toISOString());
        await storePut(orgId, id, json, { timeoutMs: putTimeoutMs });
        stored = true;
        let row;
        try {
            [row] = await db.update(backups)
                .set({ status: 'ready', recordCount, sizeBytes: Buffer.byteLength(json, 'utf8'), durationMs: Date.now() - startMs, objectKey })
                .where(and(eq(backups.id, id), eq(backups.orgId, orgId)))
                .returning(ROW_ANSWER);
        } catch (e) { settleUnknown = true; throw e; }
        if (!row) throw new Error('_backupStore.takeSnapshot: the snapshot\'s row is gone.');
        return { ...row, erasedLeftOut };   // what the erasures left out (§0.341 C4): said by its caller, never a column
    } catch (e) {
        // settleFailed false (the job's claim): the caller sets the row failed in one batch with its failure's audit row —
        // left 'running' when that batch fails, for the stale sweep (backup-runs.mjs; the fourth review's #2).
        if (settleFailed) try {
            const [failed] = await db.update(backups)
                .set({ status: 'failed', durationMs: Date.now() - startMs })
                .where(and(eq(backups.id, id), eq(backups.orgId, orgId), eq(backups.status, 'running')))   // never over a settle that landed
                .returning(ROW_ANSWER);
            if (failed) e.failedRow = failed;
        } catch (f) { console.warn('backup: the failed snapshot\'s row could not be marked failed:', faultOf(f)); }
        if (stored && settleUnknown) {
            console.warn('backup: the snapshot\'s ready write failed and may have landed — its file is left; retention removes it with its row');
        } else if (stored && cleanupBy - clock() < 2 * STORE_TIMEOUT_MS) {
            console.warn('backup: the failed snapshot\'s file is left for retention — no time left to remove it');
        } else if (stored) {
            try { await storeRemove(orgId, id, objectKey); }
            catch (f) { console.warn('backup: the failed snapshot\'s file could not be removed:', faultOf(f)); }
        }
        throw e;
    }
}

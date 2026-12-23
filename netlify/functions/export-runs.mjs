import { db }                                                        from '../../db/index.js';
import { exportRuns }                                                from '../../db/schema.js';
import { eq, and, sql }                                              from 'drizzle-orm';
import { verifyAuth, requireRole }                                    from './auth.mjs';
import { isRecordId } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { serverErrorBody, recordAuditAs } from './_lib.mjs';
import { ownIdTaken } from './_lib.mjs';   // a create's taken id, this org's (state §0.261)
import { moveDayOf } from './_stage.mjs';   // a day the screen sends, within one of the server's (state §0.337)
// The one file rule and the answers' shapes are _exportRun.mjs's (state §0.342): an ad-hoc Download, a schedule's Run
// now and its slot build the same file — the erasure rule every backup runs ("Every export") — and every run answered
// carries whether it has a file, never the file's key.
import { SCOPE_TABLE, buildExportFile, fmtSize, runsOut, runsNamed } from './_exportRun.mjs';
import { exportHead, exportLink, LINK_TTL_S } from './_backupStore.mjs';
import { RUN_FORMATS } from '../../src/utils/exportSchedule.js';
import { exportFileName } from '../../src/utils/exportRun.js';
import { isTimezone } from '../../src/utils/reportDelivery.js';
import { instantOfText } from '../../src/utils/backupRestore.js';
import { plural } from '../../src/utils/plural.js';

// Moved to _exportRun.mjs and exportSchedule.js in §0.342 (one copy each); named here still for the unit suite.
export { rowsToCsv, rowsForJson, runsNamed, namedRuns } from './_exportRun.mjs';
export { RUN_FORMATS } from '../../src/utils/exportSchedule.js';

const HEADERS = {
    'Content-Type':                 'application/json',
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const answer = (statusCode, body) => ({ statusCode, headers: HEADERS, body: JSON.stringify(body) });
const DOWNLOAD_NOW_MAX = 4 * 1024 * 1024;   // about 5.6 MB once it is text in the answer
const NOT_RECORDED = 'Its record was not written — no file was handed over.';
const zoneShown = (zone) => JSON.stringify(String(zone ?? '').slice(0, 60));

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: HEADERS, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };
    const { userId, orgId, userRole } = auth;

    // Export is an Admin's (state §0.169). A run hands over a whole table —
    // every owner's rows — so any writer could take the org's data out as a
    // file: a rep, scoped to their own deals everywhere else, and a Manager. The
    // run list was every role's to read. Export lives in Settings, the Admin's.
    const forbidden = requireRole(auth, ['Admin'], HEADERS);
    if (forbidden) return forbidden;

    try {
        // ── GET — list recent runs (last 20) ──────────────────────────────
        if (event.httpMethod === 'GET') {
            const params = event.queryStringParameters || {};

            // ?id=&link=1&zone=  →  a short signed link to a scheduled run's stored file (state §0.342; as a backup's
            // Download, §0.340): the run this org's, its file kept (stored and its mail marked), under 7 days old, there
            // (HeadObject), and no erasure completed since it was made (S1, Jeff: "Refuse it" — the file may hold who was
            // erased); its record written by a throwing insert BEFORE the link. No file passes through the function.
            if (params.id && params.link === '1') {
                if (!isTimezone(params.zone)) {
                    return answer(400, { error: `The time zone ${zoneShown(params.zone)} could not be read — reload the page and try again.`, field: 'zone' });
                }
                const [run] = await db.select({
                    id: exportRuns.id, name: exportRuns.name, scope: exportRuns.scope, format: exportRuns.format, objectKey: exportRuns.objectKey,
                    mailState: exportRuns.mailState, rowCount: exportRuns.rowCount, sizeBytes: exportRuns.sizeBytes,
                    createdAt: sql`${exportRuns.createdAt}::text`,
                    expired: sql`(${exportRuns.createdAt} < localtimestamp - interval '7 days')`,
                    // Named whole (export_runs.…): drizzle prints a selected field's column bare, and dsr_queue's own
                    // created_at took it — every erasure read as after every run (found by X7, 8 Dec; ES-R12).
                    erased: sql`(export_runs.scope <> ${'accounts'} and exists (select 1 from dsr_queue d where d.org_id = ${orgId}
                        and d.type = 'erasure' and d.status = 'completed' and (d.completed_at is null or d.completed_at > export_runs.created_at)))`,
                }).from(exportRuns).where(and(eq(exportRuns.id, String(params.id)), eq(exportRuns.orgId, orgId))).limit(1);
                if (!run) return answer(404, { error: 'Export run not found' });
                if (!run.objectKey || !run.mailState) return answer(409, { error: 'This run kept no file.', code: 'noFile' });
                if (run.expired === true || run.expired === 't') return answer(410, { error: 'This file was deleted 7 days after its run.', code: 'expired' });
                if (run.erased === true || run.erased === 't') return answer(410, { error: 'An erasure was completed after this run — its file may hold who was erased, so it is not handed out. Run the export again.', code: 'erased' });
                const format = String(run.format).toUpperCase();
                if (!(await exportHead(orgId, run.id, format, run.objectKey))) return answer(409, { error: 'This run kept no file.', code: 'noFile' });
                const fileName = exportFileName(run.scope, format, instantOfText(run.createdAt), params.zone);
                if (!fileName) throw new Error('export-runs: the run\'s file could not be named.');
                await recordAuditAs(orgId, userId, {
                    action: 'export.downloaded', entityType: 'export', entityId: run.id, entityName: run.name,
                    detail: `${fileName} · ${plural(run.rowCount ?? 0, 'row', 'rows')} · ${fmtSize(run.sizeBytes ?? 0)}`,
                });
                const url = await exportLink(orgId, run.id, format, run.objectKey, fileName);
                return answer(200, { url, expiresIn: LINK_TTL_S, fileName });
            }

            const rows = await runsOut(orgId, { limit: 20, withFiles: true });
            // Each maker named (state §0.337). The name is a label nothing decides on (CLAUDE.md, §0.292's maker's name):
            // a roster read that fails answers the runs as read, unnamed — the screen says "Not known" — never a 500 over
            // the page's schedules, runs and requests (§0.337's review).
            let shown = rows;
            try { shown = await runsNamed(rows, orgId); } catch (e) { console.warn('export-runs: the makers could not be named:', e.message); }
            return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ runs: shown }) };
        }

        // ── POST — trigger an ad-hoc export ───────────────────────────────
        // Body: { id, scope, format, today? } — the run's name is the server's (state §0.337)
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            if (!isRecordId(data?.id))    return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'id is required' }) };
            if (!data.scope) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'scope is required' }) };

            // A scope of the map's own (state §0.337): "constructor" read the object's own function as a table — a 500.
            const table = typeof data.scope === 'string' && Object.prototype.hasOwnProperty.call(SCOPE_TABLE, data.scope) ? SCOPE_TABLE[data.scope] : null;
            if (!table) {
                return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: `Unknown scope: ${data.scope}` }) };
            }
            // A scheduled slot's id is the job's (state §0.342, U1): xr_ and a hash — never a Download's.
            if (data.id.startsWith('xr_')) {
                return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'An export run id starting "xr_" is a scheduled run\'s — the screen names its run by run_ and a UUID.', field: 'id' }) };
            }

            // Named by the server, never a body (state §0.337): no screen sends a name, and one past the column failed
            // the run whole (a 500).
            if (Object.prototype.hasOwnProperty.call(data, 'name')) {
                return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'An export run is named by the server, so a request may not name "name".', field: 'name' }) };
            }
            const format     = data.format == null ? 'CSV' : String(data.format).toUpperCase();
            if (!RUN_FORMATS.includes(format)) {
                return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: `An export is made as CSV or JSON, not "${String(data.format)}".`, field: 'format' }) };
            }
            // The member's day (state §0.337; Jeff, 7 Dec: "Screen sends its day"): the day the screen sends when it is a
            // real yyyy-mm-dd within one day of the server's, else the server's — a run made after 6 pm Central was
            // named, and its file dated, tomorrow.
            const day        = moveDayOf(data.today, new Date().toISOString().slice(0, 10));
            const t0         = Date.now();

            // The file, by the one rule (state §0.342; Jeff: "Every export"): the scope read with the person tables in one
            // read-only moment, an erased person and what is theirs left out, every column but the org's id; a CSV
            // marked UTF-8 for Excel (§0.337), JSON never.
            const file       = await buildExportFile(orgId, data.scope, format);
            const { payload, contentType, ext } = file;

            const durationMs = Date.now() - t0;
            const sizeBytes  = file.sizeBytes;
            const name       = `Ad-hoc · ${data.scope} · ${day}`;
            // The answer carries the file, a third larger as text, and the host sends none over 6 MB (state §0.433): refused
            // before the run is recorded — it was logged as handed over, and no press after it could be.
            if (sizeBytes > DOWNLOAD_NOW_MAX) {
                return answer(413, { code: 'tooLarge', error: `This export is ${fmtSize(sizeBytes)}, more than Download now can hand over (4 MB). Nothing was exported. Make a scheduled export of ${data.scope} below and press Run now on it: its file is kept on this page for 7 days.` });
            }

            // Record the run. It names no schedule, whatever the body says (state §0.204 — "Fix these 3"): no
            // screen sends one, nothing reads it and nothing runs a schedule. An id another org holds writes
            // nothing — answered 409, not crashed on the key; no file is handed over.
            const [run] = await db
                .insert(exportRuns)
                .values({
                    id:          data.id,
                    orgId,
                    scheduleId:  null,
                    name,
                    scope:       data.scope,
                    format,
                    triggeredBy: userId,
                    rowCount:    file.rowCount,
                    sizeBytes,
                    durationMs,
                    status:      'ok',
                })
                .onConflictDoNothing({ target: exportRuns.id })
                .returning();
            // Held in THIS org: an earlier press of this create landed (state §0.261, the unknown-save rule's Part 6) — said
            // with code 'idInUse', which the screen reads as landed. Another org's id: the words alone, below.
            if (!run && await ownIdTaken(exportRuns, data.id, orgId)) return { statusCode: 409, headers: HEADERS, body: JSON.stringify({ error: 'That export run id is already in use.', code: 'idInUse' }) };
            if (!run) return { statusCode: 409, headers: HEADERS, body: JSON.stringify({ error: 'That export run id is already in use.' }) };
            // A whole table leaves the app as a file — the log says which, how big, by whom (§0.143), and what an erasure
            // left out. Its record is written BEFORE the file is handed over, by a throwing insert (state §0.342): a record
            // that fails marks the run failed and hands over nothing.
            try {
                await recordAuditAs(orgId, userId, { action: 'export.run', entityType: 'export', entityId: run.id, entityName: name, detail: [`${data.scope} · ${format} · ${plural(file.rowCount, 'row', 'rows')} · ${fmtSize(sizeBytes)}`, ...file.notes].join(' · ') });
            } catch (e) {
                console.error('export-runs: the run\'s record was not written:', e.message);
                await db.update(exportRuns).set({ status: 'failed', errorMsg: NOT_RECORDED })
                    .where(and(eq(exportRuns.id, run.id), eq(exportRuns.orgId, orgId)));
                return answer(500, { error: NOT_RECORDED });
            }

            // The run as stored, its maker named (state §0.337), read through the answers' shape (§0.342: never a file's
            // key). A read that fails after the run landed keeps its own catch (§0.292): the file is still handed over and
            // the screen reads the runs again; a name read that fails leaves the name "not known".
            let shown = null;
            try {
                [shown] = await runsOut(orgId, { ids: [run.id], limit: 1 });
                if (shown) { try { [shown] = await runsNamed([shown], orgId); } catch (e) { console.warn('export-runs: the maker could not be named:', e.message); } }
            } catch (e) { console.warn('export-runs: the run could not be read back:', e.message); }

            // Return the CSV/JSON as a base64-encoded download payload
            // The client will decode and trigger a browser download.
            return {
                statusCode: 200,
                headers: HEADERS,
                body: JSON.stringify({
                    run: shown,
                    download: {
                        filename:    `accelerep-export-${data.scope}-${day}.${ext}`,
                        contentType,
                        data:        Buffer.from(payload).toString('base64'),
                        rowCount:    file.rowCount,
                        sizeLabel:   fmtSize(sizeBytes),
                        durationMs,
                    },
                }),
            };
        }

        return { statusCode: 405, headers: HEADERS, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('export-runs error:', err.message);
        return { statusCode: 500, headers: HEADERS, body: serverErrorBody(err, 'export-runs') };
    }
};

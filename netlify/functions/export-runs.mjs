import { db }                                                        from '../../db/index.js';
import { exportRuns,
         accounts, contacts, opportunities,
         tasks, activities, leads, users }                            from '../../db/schema.js';
import { eq, desc }                                                   from 'drizzle-orm';
import { verifyAuth, requireRole }                                    from './auth.mjs';
import { serverErrorBody, auditAs } from './_lib.mjs';
import { ownIdTaken } from './_lib.mjs';   // a create's taken id, this org's (state §0.261)
import { csvText, BYTE_ORDER_MARK } from '../../src/utils/csvCells.js';   // the one CSV rule (state §0.332), the file's mark (§0.337)
import { moveDayOf } from './_stage.mjs';   // a day the screen sends, within one of the server's (state §0.337)

const HEADERS = {
    'Content-Type':                 'application/json',
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// ── Scope → table map ─────────────────────────────────────────────────────────
const SCOPE_TABLE = {
    accounts:      accounts,
    contacts:      contacts,
    opportunities: opportunities,
    tasks:         tasks,
    activities:    activities,
    leads:         leads,
};

// ── CSV serialiser ─────────────────────────────────────────────────────────────
// An array of DB rows as a CSV string, every column but the org's id, each cell by the one rule (state §0.332:
// src/utils/csvCells.js — a formula's start guarded, a timestamp its ISO instant, a jsonb value its JSON).
const SKIP_COLS = new Set(['orgId']);

export function rowsToCsv(rows) {
    if (!rows || rows.length === 0) return '';
    const allKeys = Object.keys(rows[0]).filter(k => !SKIP_COLS.has(k));
    return csvText(allKeys, rows.map(r => allKeys.map(k => r[k])));
}

// The JSON file's rows: every column but the org's id, as the CSV leaves it out (state §0.337; "Found by §0.337's map"
// (39)) — the two formats of one export hold the same fields.
export const rowsForJson = (rows) => (rows || []).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !SKIP_COLS.has(k))));

// The formats a run is made in (state §0.337; "Found by §0.337's map" (26)): any other was stored as typed — "XLSX"
// recorded over a CSV file, a format past 20 characters a 500.
export const RUN_FORMATS = Object.freeze(['CSV', 'JSON']);

// Who ran each export, by member name (state §0.337; CLAUDE.md: a message names who acted by member name, never a
// Clerk id): `byName` the member of THIS org whose Clerk id ran it, null when none is (a member since removed). One
// read of this org's roster, names and Clerk ids only; a run with no maker (none yet: no schedule runs) is left as is.
// A read that fails throws — never a list naming no one; each caller catches it and answers its runs unnamed (the name
// a label, §0.292), the screen saying "Not known" (src/utils/runMaker.js).
export async function runsNamed(rows, orgId) {
    if (!rows.some((r) => r.triggeredBy)) return rows;
    const roster = await db.select({ clerkUserId: users.clerkUserId, name: users.name }).from(users).where(eq(users.orgId, orgId));
    return namedRuns(rows, roster);
}

/** Each run with its maker's name from the roster read (pure; the unit suite runs it): null for a maker no member is. */
export function namedRuns(rows, roster) {
    const named = new Map((roster || []).filter((m) => m.clerkUserId).map((m) => [m.clerkUserId, m.name || null]));
    return rows.map((r) => (r.triggeredBy ? { ...r, byName: named.get(r.triggeredBy) ?? null } : r));
}

// ── Human-readable file size ───────────────────────────────────────────────────
function fmtSize(bytes) {
    if (bytes < 1024)        return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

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
            const rows = await db
                .select()
                .from(exportRuns)
                .where(eq(exportRuns.orgId, orgId))
                .orderBy(desc(exportRuns.createdAt))
                .limit(20);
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
            if (!data.id)    return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'id is required' }) };
            if (!data.scope) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'scope is required' }) };

            // A scope of the map's own (state §0.337): "constructor" read the object's own function as a table — a 500.
            const table = typeof data.scope === 'string' && Object.prototype.hasOwnProperty.call(SCOPE_TABLE, data.scope) ? SCOPE_TABLE[data.scope] : null;
            if (!table) {
                return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: `Unknown scope: ${data.scope}` }) };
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

            // Query all rows for this org scoped to the requested entity
            const rows = await db
                .select()
                .from(table)
                .where(eq(table.orgId, orgId));

            // Build the export payload
            let payload, contentType, ext;
            if (format === 'JSON') {
                payload     = JSON.stringify(rowsForJson(rows), null, 2);
                contentType = 'application/json';
                ext         = 'json';
            } else {
                // CSV, marked UTF-8 for Excel (state §0.337; Jeff, 7 Dec: "Every CSV file") — JSON never takes the mark.
                payload     = BYTE_ORDER_MARK + rowsToCsv(rows);
                contentType = 'text/csv';
                ext         = 'csv';
            }

            const durationMs = Date.now() - t0;
            const sizeBytes  = Buffer.byteLength(payload, 'utf8');
            const name       = `Ad-hoc · ${data.scope} · ${day}`;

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
                    rowCount:    rows.length,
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
            // A whole table left the app as a file — the log says which, how big, by whom (§0.143).
            await auditAs(orgId, userId, { action: 'export.run', entityType: 'export', entityId: run.id, entityName: name, detail: `${data.scope} · ${format} · ${rows.length} rows · ${Math.round(sizeBytes / 1024)} KB` });

            // The run as stored, its maker named (state §0.337). A roster read that fails after the run landed keeps its own
            // catch (§0.292): the run is answered without the name — its file is handed over — and the screen says the
            // name is not known.
            let shown = run;
            try { [shown] = await runsNamed([run], orgId); } catch (e) { console.warn('export-runs: the maker could not be named:', e.message); }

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
                        rowCount:    rows.length,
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

import { db }              from '../../db/index.js';
import { exportSchedules } from '../../db/schema.js';
import { eq, and, isNull, sql } from 'drizzle-orm';
import { verifyAuth }      from './auth.mjs';
import { serverErrorBody, auditAs, getCallerName } from './_lib.mjs';
import { ownIdTaken } from './_lib.mjs';   // a create's taken id, this org's (state §0.261)
// A schedule runs (state §0.342; OPEN_ITEMS §1 item 7.4 part 4e; Jeff, 8 Dec: "Picked Admins", "Stored, emailed link",
// "Next slot after save", "It stops", "Yes, once"): what a save may write is one pure rule (src/utils/exportSchedule.js
// scheduleSaveDecided); a Run now is the job's own run (_exportRun.mjs runScheduleExport); every answer reads the schedule
// and its runs through _exportRun.mjs's shapes — instants as ISO, never a file's key.
import { scheduleSaveDecided, exportCadenceWords, readExportCadence, makerOf, makerStanding } from '../../src/utils/exportSchedule.js';
import { rosterFor, schedulesOut, runsOut, runsNamed, runScheduleExport, RUN_NOW_BUDGET_MS } from './_exportRun.mjs';

const HEADERS = {
    'Content-Type':                 'application/json',
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// Only Admin users may manage export schedules.
const requireAdmin = (userRole) =>
    userRole !== 'Admin'
        ? { statusCode: 403, headers: HEADERS, body: JSON.stringify({ error: 'Admin role required' }) }
        : null;

const answer = (statusCode, body) => ({ statusCode, headers: HEADERS, body: JSON.stringify(body) });
const refusedAs = (r) => answer(r.status, { error: r.error, ...(r.field ? { field: r.field } : {}), ...(r.code ? { code: r.code } : {}) });
const idsOf = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const NOT_AN_OBJECT = { status: 400, field: 'schedule', error: 'A schedule save must be a JSON object.' };

// The failure kinds a save resolves (scheduleSaveDecided's `clears`), cleared in the save's own UPDATE by the kind it
// finds there — a newer failure of another kind, written by the job since the save's read, stands. The only stamp
// columns a save names.
function failureClears(kinds) {
    if (!kinds.length) return {};
    const hit = sql`${exportSchedules.failureKind} in (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)})`;
    return {
        status:      sql`case when ${hit} then 'ok' else ${exportSchedules.status} end`,
        lastError:   sql`case when ${hit} then null else ${exportSchedules.lastError} end`,
        failureKind: sql`case when ${hit} then null else ${exportSchedules.failureKind} end`,
    };
}

// The audit row's words: what it exports, when, to whom, whether it runs — and a takeover's, who it now is.
function savedWords(row, roster, { takeover = null } = {}) {
    const read = readExportCadence(row);
    const names = idsOf(row.recipientIds).map((id) => (roster || []).find((m) => m.id === id)?.name || 'a member no longer here');
    return [
        row.scope, String(row.format || 'CSV').toUpperCase(),
        read.cadence ? exportCadenceWords(read.cadence) : 'not scheduled',
        names.length ? `to ${names.join(', ')}` : 'to no one',
        row.enabled === false ? 'paused' : 'active',
    ].join(' · ') + (takeover ? ` · now ${takeover.callerName} — ${takeover.makerName || 'its maker'} ${takeover.why}` : '');
}

// The schedule as stored, after a write that landed (U3): a read that fails keeps its own catch (§0.292) — the save
// stands, the screen reads the list again.
async function scheduleAfter(orgId, id) {
    try { return (await schedulesOut(orgId, [id]))[0] || null; }
    catch (e) { console.warn('export-schedules: the saved schedule could not be read back:', e?.message); return null; }
}

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: HEADERS, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };
    const { userId, orgId, userRole } = auth;

    // Export is an Admin's (state §0.169), its schedules too: every role could
    // list them, the destinations included. Export lives in Settings, the Admin's.
    const adminErr = requireAdmin(userRole);
    if (adminErr) return adminErr;

    try {
        // ── GET — list all schedules for this org ──────────────────────────
        // Each with its last counted slot, a slot being tried again, its cadence's notes, and its maker's name and
        // standing (a label: a failed roster read leaves both out, the screen saying "Maker not known").
        if (event.httpMethod === 'GET') {
            const schedules = await schedulesOut(orgId);
            return answer(200, { schedules });
        }

        // ── POST ?run=1 — Run now ({ id, runId } alone) ────────────────────
        // The schedule's run, now, as the job runs a slot — on a paused schedule too, and never counted as its slot
        // (Jeff: "Yes, once"); within RUN_NOW_BUDGET_MS of Netlify's 60 seconds. The presser is never mailed ("Skip the
        // presser"). Its id is the screen's (run_ and a UUID): a second press of the same id is 409 'idInUse' — the first
        // landed.
        if (event.httpMethod === 'POST' && event.queryStringParameters?.run === '1') {
            let data;
            try { data = JSON.parse(event.body || '{}'); } catch { return refusedAs({ status: 400, field: 'id', error: 'A Run now names its schedule and its run id.' }); }
            if (!isObject(data)) return refusedAs({ status: 400, field: 'id', error: 'A Run now names its schedule and its run id.' });
            const extra = Object.keys(data).filter((k) => k !== 'id' && k !== 'runId');
            if (extra.length) return refusedAs({ status: 400, field: extra[0], error: `A Run now names its schedule and its run id alone — not "${extra[0]}".` });
            if (typeof data.id !== 'string' || !data.id) return refusedAs({ status: 400, field: 'id', error: 'id is required' });
            const started = Date.now();
            let byName = null;
            try { byName = await getCallerName(userId, orgId); } catch { byName = null; }   // a label (§0.292)
            const result = await runScheduleExport(orgId, data.id, {
                trigger: 'runNow', runId: data.runId, by: userId, byName, deadline: started + RUN_NOW_BUDGET_MS,
            });
            if (result.refusal) return refusedAs(result.refusal);
            // The run as settled and the schedule as stamped — reads after a landed run, each with its own catch.
            let run = null;
            try {
                [run] = await runsOut(orgId, { ids: [result.runId], limit: 1 });
                if (run) { try { [run] = await runsNamed([run], orgId); } catch (e) { console.warn('export-schedules: the run\'s maker could not be named:', e?.message); } }
            } catch (e) { console.warn('export-schedules: the run could not be read back:', e?.message); }
            const schedule = await scheduleAfter(orgId, data.id);
            return answer(200, { outcome: result.outcome, words: result.words || null, run: run || null, schedule });
        }

        // ── POST — create a new schedule ───────────────────────────────────
        // Its whole rule is scheduleSaveDecided's: a server field refused, each field checked, its Admins checked now,
        // a cadence the run reads; its maker the caller, emailed by default (Jeff: "Picked Admins"); its first slot the
        // one after it is saved ("Next slot after save").
        if (event.httpMethod === 'POST') {
            let data;
            try { data = JSON.parse(event.body || '{}'); } catch { return refusedAs(NOT_AN_OBJECT); }
            if (!isObject(data)) return refusedAs(NOT_AN_OBJECT);
            if (!data.id)   return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'id is required' }) };
            const { id: _id, ...body } = data;
            const roster = await rosterFor(orgId, { ids: idsOf(body.recipientIds), clerkIds: [userId] });
            const decided = scheduleSaveDecided({ method: 'POST', body, stored: null, caller: { clerkId: userId }, roster });
            if (decided.refusal) return refusedAs(decided.refusal);

            const [inserted] = await db
                .insert(exportSchedules)
                .values({ ...decided.values, id: String(data.id), orgId, createdBy: userId, status: 'ok', ...(decided.activate ? { activeSince: sql`localtimestamp` } : {}) })
                // A taken id writes nothing and is answered 409 (state §0.261, Part 6): it was a primary-key 500.
                .onConflictDoNothing({ target: exportSchedules.id })
                .returning({ id: exportSchedules.id, name: exportSchedules.name });
            if (!inserted) return { statusCode: 409, headers: HEADERS, body: JSON.stringify({ error: 'That schedule id is already in use.', ...(await ownIdTaken(exportSchedules, data.id, orgId) ? { code: 'idInUse' } : {}) }) };
            await auditAs(orgId, userId, { action: 'export_schedule.created', entityType: 'export_schedule', entityId: inserted.id, entityName: inserted.name, detail: savedWords(decided.values, roster) });
            return answer(201, { schedule: await scheduleAfter(orgId, inserted.id) });
        }

        // ── PUT — update / toggle schedule ────────────────────────────────
        if (event.httpMethod === 'PUT') {
            let data;
            try { data = JSON.parse(event.body || '{}'); } catch { return refusedAs(NOT_AN_OBJECT); }
            if (!isObject(data)) return refusedAs(NOT_AN_OBJECT);
            if (!data.id) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'id is required' }) };

            // The schedule as stored, in this org (state §0.242, guide §18b125 rule 1): a save names what it changes, and
            // a field it leaves out keeps its value — written as an update of only what it names (scheduleSaveDecided:
            // a value as stored is never asked again, nor written). An id this org does not hold is a 404, nothing
            // written. Who made it is the stored one, never the body's — but another Admin's save of a schedule whose
            // maker is no longer an active Admin takes it over ("It stops", until an Admin saves it).
            const [existing] = await db.select().from(exportSchedules)
                .where(and(eq(exportSchedules.id, String(data.id)), eq(exportSchedules.orgId, orgId))).limit(1);
            if (!existing) return { statusCode: 404, headers: HEADERS, body: JSON.stringify({ error: 'Schedule not found' }) };
            const { id: _id, ...body } = data;
            const roster = await rosterFor(orgId, { ids: [...idsOf(body.recipientIds), ...idsOf(existing.recipientIds)], clerkIds: [userId, existing.createdBy] });
            const decided = scheduleSaveDecided({ method: 'PUT', body, stored: existing, caller: { clerkId: userId }, roster });
            if (decided.refusal) return refusedAs(decided.refusal);
            const { values, activate, takeover, clears } = decided;
            // Nothing to write: answered with the schedule as stored, nothing written or logged.
            if (!Object.keys(values).length && !activate && !clears.length) return answer(200, { schedule: await scheduleAfter(orgId, existing.id) });

            const [updated] = await db.update(exportSchedules)
                .set({ ...values, updatedAt: new Date(), ...(activate ? { activeSince: sql`localtimestamp` } : {}), ...failureClears(clears) })
                .where(and(eq(exportSchedules.id, existing.id), eq(exportSchedules.orgId, orgId),
                    // A takeover lands only over the maker it read: two Admins' takeovers at once never both land.
                    takeover ? (existing.createdBy == null ? isNull(exportSchedules.createdBy) : eq(exportSchedules.createdBy, existing.createdBy)) : undefined))
                .returning({ id: exportSchedules.id, name: exportSchedules.name });
            if (!updated && takeover) return refusedAs({ status: 409, code: 'stale', error: 'Another Admin saved this schedule just now — reload to see it.' });
            if (!updated) return { statusCode: 404, headers: HEADERS, body: JSON.stringify({ error: 'Schedule not found' }) };
            const maker = makerOf(roster, existing.createdBy);
            const taken = takeover ? { callerName: makerOf(roster, userId)?.name || 'an Admin', makerName: maker?.name || null, why: makerStanding(maker, existing.createdBy) } : null;
            await auditAs(orgId, userId, { action: 'export_schedule.updated', entityType: 'export_schedule', entityId: updated.id, entityName: updated.name, detail: savedWords({ ...existing, ...values }, roster, { takeover: taken }) });
            return answer(200, { schedule: await scheduleAfter(orgId, updated.id) });
        }

        // ── DELETE — remove a schedule ────────────────────────────────────
        // Its runs stay, as history (a run of a deleted schedule reads "A schedule since deleted"); their stored files
        // are removed by the job's 7-day sweep.
        if (event.httpMethod === 'DELETE') {
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'id is required' }) };

            const [gone] = await db
                .delete(exportSchedules)
                .where(and(eq(exportSchedules.id, id), eq(exportSchedules.orgId, orgId)))
                .returning({ id: exportSchedules.id, name: exportSchedules.name, scope: exportSchedules.scope });
            if (gone) await auditAs(orgId, userId, { action: 'export_schedule.deleted', entityType: 'export_schedule', entityId: gone.id, entityName: gone.name, detail: gone.scope });
            return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ success: true }) };
        }

        return { statusCode: 405, headers: HEADERS, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('export-schedules error:', err.message);
        return { statusCode: 500, headers: HEADERS, body: serverErrorBody(err, 'export-schedules') };
    }
};

import { db } from '../../db/index.js';
import { dispatchScheduleBlocks } from '../../db/schema.js';
import { eq, and, gte, lte, getTableColumns } from 'drizzle-orm';
import { verifyAuth } from './auth.mjs';
import { isRecordId, fitRefusal, blankRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { dispatchGate } from './_dispatchGate.mjs';
import { serverErrorBody, getCallerName, auditAs, stampAsRead, stampStill } from './_lib.mjs';
import { updateAudit } from './_audit.mjs';
import { isDay } from '../../src/utils/dateLocal.js';
import { hoursRefusal } from '../../src/utils/dayHours.js';
import { resolveTechnicianId } from './_techScope.mjs';
import { checkLinks, linksStill } from './_links.mjs';
import { heldWrite, judgedAgain } from './_dispatchHolds.mjs';
import { blockTypeTooLong, blockTypeUnstorable } from '../../src/utils/blockTypes.js';

// A block's technician: a live technician of this org when a write names one anew (state §0.201). Its type (state §0.322;
// src/utils/blockTypes.js): an entry of the org's time-off types — the saved list, else the defaults — when a write names one
// anew; the type a block holds is never asked again (one removed from the list since stands). A block always has a type: a
// create naming none, or an edit naming it empty, is refused — it stored 'pto', a type no org's list has.
const BLOCK_LINKS = [{ key: 'techId', kind: 'technician' }, { key: 'blockType', kind: 'blockType' }];
const TYPE_LINK = [{ key: 'blockType', kind: 'blockType' }];
const noType = (v) => v == null || v === '';

// Technician availability exceptions — PTO, sick, training, jury duty and so on.
// The dispatch_schedule_blocks table was declared in schema.ts but had no
// endpoint at all, so it was unreachable. Recurring weekly availability lives
// separately on dispatch_technicians.workingHours; this table is only for dated
// exceptions to that pattern.
const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
// The 400 for a day the calendar lacks, named anew (state §0.439): "soon" and 30 February were stored, and matched no day.
const dayRefusal = (data, stored) => {
    const key = ['startDate', 'endDate'].find((k) => data[k] && data[k] !== stored?.[k] && !isDay(data[k]));
    return key ? { statusCode: 400, headers, body: JSON.stringify({ error: `${key === 'startDate' ? 'Start' : 'End'} date is not a day the calendar has.`, field: key }) } : null;
};
const endsFirst = () => ({ statusCode: 400, headers, body: JSON.stringify({ error: 'The end date cannot be before the start date.', field: 'endDate' }) });
// The hours a block is stored with: a partial day needs both ends, else it is all day and has none.
const hoursOf = (b) => {
    const partial = b.allDay === false && !!(b.startTime && b.endTime);
    return { allDay: !partial, startTime: partial ? b.startTime : null, endTime: partial ? b.endTime : null };
};
// The 400 for hours, named anew, that end before they start (state §0.445): stored, and they blocked nothing.
const hoursBackwards = (b, stored) => {
    const words = b.startTime !== stored?.startTime || b.endTime !== stored?.endTime ? hoursRefusal(b.startTime, b.endTime) : null;
    return words ? { statusCode: 400, headers, body: JSON.stringify({ error: words, field: 'endTime' }) } : null;
};
// An edit that found its block not as it was judged: gone, or changed meanwhile.
async function missedBlock(orgId, id) {
    const [now] = await db.select().from(dispatchScheduleBlocks).where(and(eq(dispatchScheduleBlocks.id, id), eq(dispatchScheduleBlocks.orgId, orgId)));
    return now ? { statusCode: 409, headers, body: JSON.stringify({ error: 'This time off was changed meanwhile. Nothing was saved — reload to see it.', code: 'stale', block: normalise(now) }) }
        : { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
}
const typeRequired = () => ({ statusCode: 400, headers, body: JSON.stringify({ error: 'blockType required', field: 'blockType' }) });
// A type whose id its column cannot hold (state §0.322's review): a list a backup restore landed can still name one made
// before short ids — refused in words before the list is read, never the database's 500.
const typeUnstorable = () => ({ statusCode: 400, headers, body: JSON.stringify({ error: blockTypeUnstorable, field: 'blockType' }) });

function normalise(row) {
    return {
        id:        row.id,
        orgId:     row.orgId     ?? row.org_id,
        techId:    row.techId    ?? row.tech_id,
        blockType: row.blockType ?? row.block_type ?? 'pto',
        title:     row.title     ?? null,
        startDate: row.startDate ?? row.start_date,
        endDate:   row.endDate   ?? row.end_date,
        startTime: row.startTime ?? row.start_time ?? null,
        endTime:   row.endTime   ?? row.end_time   ?? null,
        allDay:    row.allDay    ?? row.all_day    ?? true,
        notes:     row.notes     ?? null,
        createdBy: row.createdBy ?? row.created_by ?? null,
        createdAt: row.createdAt ?? row.created_at,
        updatedAt: row.updatedAt ?? row.updated_at,
    };
}

// A create's id this org holds already (state §0.291): an earlier press of the same create landed (its form keeps the id after
// an answer that proved nothing, §0.263), or two pressed at once — 409 code 'idInUse' with the block as stored, for the
// screen to take; nothing written. It was an upsert of the whole row: a shorter absence, its type, its notes
// set in between by another member was written over. null when this org holds none — another org's id is the words alone.
// Its callers await it: a failed read is the handler's 500, never an answer with no row.
async function heldBlock(orgId, id) {
    const [held] = await db.select().from(dispatchScheduleBlocks).where(and(eq(dispatchScheduleBlocks.id, id), eq(dispatchScheduleBlocks.orgId, orgId)));
    return held ? { statusCode: 409, headers, body: JSON.stringify({ error: 'That block id is already in use.', code: 'idInUse', block: normalise(held) }) } : null;
}

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { orgId, userId } = auth;

    // The one Dispatch gate (§0.152, guide §18b46): the module switch, then the
    // role — a sales rep only where the org lets reps use Dispatch; ReadOnly and a
    // Technician read. It replaces the write-only role gate (which let any rep write).
    const gate = await dispatchGate(auth, event, headers);
    if (gate.response) return gate.response;

    try {
        // ── GET ───────────────────────────────────────────────────────────────
        // Optional ?techId= and ?from=/?to= (inclusive, 'YYYY-MM-DD'). Overlap is
        // computed as start <= to AND end >= from so a block spanning the window
        // is returned even when neither endpoint falls inside it.
        if (event.httpMethod === 'GET') {
            const params = event.queryStringParameters || {};
            const clauses = [eq(dispatchScheduleBlocks.orgId, orgId)];
            // A Technician reads their own time off and no one else's (state §0.169)
            // — every technician's blocks, reasons included, were theirs to read.
            // With no technician row linked to them there is nothing of theirs.
            if (gate.access === 'tech') {
                const myTechId = await resolveTechnicianId(orgId, userId);
                if (!myTechId) return { statusCode: 403, headers, body: JSON.stringify({ error: 'No technician record is linked to your account.' }) };
                clauses.push(eq(dispatchScheduleBlocks.techId, myTechId));
            }
            if (params.techId) clauses.push(eq(dispatchScheduleBlocks.techId, params.techId));
            if (params.to)     clauses.push(lte(dispatchScheduleBlocks.startDate, params.to));
            if (params.from)   clauses.push(gte(dispatchScheduleBlocks.endDate, params.from));

            const rows = await db.select().from(dispatchScheduleBlocks).where(and(...clauses));
            return { statusCode: 200, headers, body: JSON.stringify({ blocks: rows.map(normalise) }) };
        }

        // ── POST ──────────────────────────────────────────────────────────────
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (!isRecordId(data?.id))        return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            if (!data.techId)    return { statusCode: 400, headers, body: JSON.stringify({ error: 'techId required' }) };
            if (!data.startDate) return { statusCode: 400, headers, body: JSON.stringify({ error: 'startDate required' }) };

            const noDay = dayRefusal(data, null);
            if (noDay) return noDay;
            const endDate = data.endDate || data.startDate;
            if (endDate < data.startDate) return endsFirst();
            // A create only (state §0.291): an id this org holds is answered with its row before any link is asked.
            const landed = await heldBlock(orgId, data.id);
            if (landed) return landed;
            if (noType(data.blockType)) return typeRequired();
            if (blockTypeTooLong(data.blockType)) return typeUnstorable();
            const linked = await checkLinks(BLOCK_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };

            // A partial-day block needs both ends; otherwise it is all day — the dialog keeps times typed before "All day" was
            // ticked again, and such a block was stored partial with no hours: it blocked nothing (§0.291's review).
            const row = {
                id:        data.id,
                orgId,
                techId:    data.techId,
                blockType: data.blockType,   // one of the org's, asked above (state §0.322) — never 'pto' for none
                title:     data.title     ?? null,
                startDate: data.startDate,
                endDate,
                ...hoursOf(data),
                notes:     data.notes     ?? null,
                createdBy: await getCallerName(userId, orgId, { fresh: true }),
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C).
            const misfit = fitRefusal(dispatchScheduleBlocks, row, headers) || hoursBackwards(row, null);
            if (misfit) return misfit;
            let inserted;
            try {   // under a hold of its technician (state §0.446): not one deleted since the check
                [inserted] = await heldWrite(linksStill(orgId, BLOCK_LINKS, data, null, ['technician']),
                    db.insert(dispatchScheduleBlocks).values(row).onConflictDoNothing({ target: dispatchScheduleBlocks.id }).returning());
            } catch (lost) { return await judgedAgain(lost, event, handler, headers); }
            // Nothing written: the same create landed beside this one, or another org holds the id — the words alone (state §0.166).
            if (!inserted) {
                const beside = await heldBlock(orgId, data.id);
                if (beside) return beside;
            }
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That block id is already in use.' }) };

            await auditAs(orgId, userId, { action: 'dispatch_block.created', entityType: 'dispatch_block', entityId: inserted.id, entityName: inserted.title || inserted.blockType, detail: `${inserted.blockType} · ${inserted.startDate}${inserted.endDate && inserted.endDate !== inserted.startDate ? ' → ' + inserted.endDate : ''}${inserted.allDay ? ' · all day' : ''}` });
            return { statusCode: 201, headers, body: JSON.stringify({ block: normalise(inserted) }) };
        }

        // ── PUT ───────────────────────────────────────────────────────────────
        if (event.httpMethod === 'PUT') {
            const id = (event.queryStringParameters || {}).id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };

            const data = JSON.parse(event.body || '{}');
            const updates = { updatedAt: new Date() };
            // techId and createdBy are deliberately omitted — a block belongs to
            // the technician it was created for, and its author does not change.
            ['blockType', 'title', 'startDate', 'endDate', 'startTime', 'endTime', 'allDay', 'notes']
                .forEach(f => { if (f in data) updates[f] = data[f]; });

            const blank = blankRefusal(data, ['startDate'], headers);
            if (blank) return blank;
            if ('blockType' in data) {
                if (noType(data.blockType)) return typeRequired();
                if (blockTypeTooLong(data.blockType)) return typeUnstorable();
            }
            const [stored] = await db.select({ ...getTableColumns(dispatchScheduleBlocks), stamp: stampAsRead(dispatchScheduleBlocks) }).from(dispatchScheduleBlocks)
                .where(and(eq(dispatchScheduleBlocks.id, id), eq(dispatchScheduleBlocks.orgId, orgId)));
            if (!stored) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
            // Its type, where the edit names one (state §0.322): none refused; one named anew is one of the org's, the type the
            // block holds never asked again — read by its id in the org, none a 404 before the list is read.
            if ('blockType' in data) {
                const linked = await checkLinks(TYPE_LINK, data, stored, orgId);
                if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            }

            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C).
            const misfit = fitRefusal(dispatchScheduleBlocks, updates, headers) || dayRefusal(data, stored);
            if (misfit) return misfit;
            // The days and hours the block will have, by the create's rules (state §0.439): an edit naming one end alone could put
            // it before the other, and one naming no hours made a partial day of none — both blocked nothing.
            const days = 'startDate' in data || 'endDate' in data, hours = ['allDay', 'startTime', 'endTime'].some((k) => k in data);
            if (days) {
                const after = { ...stored, ...updates };
                if ('endDate' in data && !data.endDate) updates.endDate = after.startDate;
                else if (after.endDate < after.startDate) return endsFirst();
            }
            if (hours) Object.assign(updates, hoursOf({ ...stored, ...updates }));
            const backwards = hours ? hoursBackwards(updates, stored) : null;
            if (backwards) return backwards;
            // Judged on the block as read: one changed since is not written over.
            const [updated] = await db.update(dispatchScheduleBlocks).set(updates)
                .where(and(eq(dispatchScheduleBlocks.id, id), eq(dispatchScheduleBlocks.orgId, orgId), days || hours ? stampStill(dispatchScheduleBlocks, stored.stamp) : undefined)).returning();

            if (!updated) return await missedBlock(orgId, id);
            const said = updateAudit('dispatch_block', stored, updated, { keys: Object.keys(updates), role: auth.userRole });
            if (said) await auditAs(orgId, userId, { ...said, action: 'dispatch_block.updated', detail: `${said.detail} · now ${updated.blockType} · ${updated.startDate}${updated.endDate && updated.endDate !== updated.startDate ? ' → ' + updated.endDate : ''}` });
            return { statusCode: 200, headers, body: JSON.stringify({ block: normalise(updated) }) };
        }

        // ── DELETE ────────────────────────────────────────────────────────────
        // Safe to hard-delete: nothing holds an FK to a schedule block.
        if (event.httpMethod === 'DELETE') {
            const id = (event.queryStringParameters || {}).id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            const [gone] = await db.delete(dispatchScheduleBlocks)
                .where(and(eq(dispatchScheduleBlocks.id, id), eq(dispatchScheduleBlocks.orgId, orgId)))
                .returning({ id: dispatchScheduleBlocks.id, title: dispatchScheduleBlocks.title, blockType: dispatchScheduleBlocks.blockType, startDate: dispatchScheduleBlocks.startDate });
            if (gone) await auditAs(orgId, userId, { action: 'dispatch_block.deleted', entityType: 'dispatch_block', entityId: gone.id, entityName: gone.title || gone.blockType, detail: `${gone.blockType} · ${gone.startDate}` });
            return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('dispatch-schedule-blocks error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'dispatch-schedule-blocks') };
    }
};

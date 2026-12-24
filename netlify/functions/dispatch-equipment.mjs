import { db } from '../../db/index.js';
import { dispatchEquipment, dispatchJobs } from '../../db/schema.js';
import { eq, and, or, isNull, notExists, notInArray, sql } from 'drizzle-orm';
import { verifyAuth } from './auth.mjs';
import { isRecordId, fitRefusal, blankRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { dispatchGate } from './_dispatchGate.mjs';
import { serverErrorBody, auditAs, rowLock } from './_lib.mjs';
import { techScopeOf } from './_techScope.mjs';
import { techUnit } from './_techView.mjs';   // what a Technician is told of a unit (state §0.439)
import { checkLinks, linksStill, linksAsHeld, namedAnew } from './_links.mjs';
import { stillThere } from './_jobDeal.mjs';
import { naming, countOf, listed, heldWrite, judgedAgain, onceMore, DELETE_LOST } from './_dispatchHolds.mjs';   // what a write stands on, what keeps a record (state §0.446)
import { CLOSED_JOB_STATUSES } from '../../src/utils/licenseRank.js';
import { wordsRefused, EQUIP_WORDS } from '../../src/utils/dispatchWords.js';   // a fixed word named anew is one of its list (state §0.443)

// A unit's holder — the technician it is checked out to, and the job: live rows of this org when a write
// names them anew (state §0.201).
const EQUIPMENT_LINKS = [{ key: 'checkedOutToId', kind: 'technician' }, { key: 'checkedOutJobId', kind: 'job' }];
// …and still there when it lands, held to the end of its batch (state §0.446): the technician, the unit itself, the job — the order
// every Dispatch batch locks in.
const standsOn = (orgId, id, data, stored) => {
    const jobs = namedAnew(EQUIPMENT_LINKS, data, stored, 'job').flatMap((job) => stillThere(dispatchJobs, job, orgId));
    return [...linksStill(orgId, EQUIPMENT_LINKS, data, stored, ['technician']), ...linksAsHeld(orgId, dispatchEquipment, id, data, stored, EQUIPMENT_LINKS.map((l) => l.key)), ...(jobs.length ? [rowLock(dispatchEquipment, id, orgId), ...jobs] : [])];
};
// A unit back on the shelf.
const RETURNED = { checkedOutToId: null, checkedOutJobId: null, checkedOutAt: null };

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function normalise(row) {
    return {
        id:                  row.id,
        orgId:               row.orgId                ?? row.org_id,
        name:                row.name                 ?? '',
        category:            row.category             ?? 'general',
        serialNumber:        row.serialNumber         ?? row.serial_number         ?? null,
        assetTag:            row.assetTag             ?? row.asset_tag             ?? null,
        make:                row.make                 ?? null,
        model:               row.model                ?? null,
        purchaseDate:        row.purchaseDate         ?? row.purchase_date         ?? null,
        purchasePrice:       row.purchasePrice        ?? row.purchase_price        ?? null,
        status:              row.status               ?? 'available',
        checkedOutToId:      row.checkedOutToId       ?? row.checked_out_to_id     ?? null,
        checkedOutJobId:     row.checkedOutJobId      ?? row.checked_out_job_id    ?? null,
        checkedOutAt:        row.checkedOutAt         ?? row.checked_out_at        ?? null,
        lastCalibrationDate: row.lastCalibrationDate  ?? row.last_calibration_date ?? null,
        nextCalibrationDate: row.nextCalibrationDate  ?? row.next_calibration_date ?? null,
        notes:               row.notes                ?? null,
        createdAt:           row.createdAt            ?? row.created_at,
        updatedAt:           row.updatedAt            ?? row.updated_at,
    };
}

// A create's id this org holds already (state §0.291): an earlier press of the same create landed (its form keeps the id after
// an answer that proved nothing, §0.263), or two pressed at once — 409 code 'idInUse' with the unit as stored, for the
// screen to take; nothing written. It was an upsert of the whole row: a check-out, a status, a serial
// set in between by another member was written over. null when this org holds none — another org's id is the words alone.
// Its callers await it: a failed read is the handler's 500, never an answer with no row.
async function heldEquipment(orgId, id) {
    const [held] = await db.select().from(dispatchEquipment).where(and(eq(dispatchEquipment.id, id), eq(dispatchEquipment.orgId, orgId)));
    return held ? { statusCode: 409, headers, body: JSON.stringify({ error: 'That equipment id is already in use.', code: 'idInUse', item: normalise(held) }) } : null;
}

// What keeps a unit from a delete, asked in the delete's own WHERE: it is checked out — its status says so and it names a holder; one
// left under another status holds nothing (state §0.446) — or an open job has it reserved.
const none = (col) => or(isNull(col), eq(col, ''));
const isOut = (unit) => unit.status === 'checked_out' && !!(unit.checkedOutToId || unit.checkedOutJobId);
const notOut = or(sql`${dispatchEquipment.status} is distinct from 'checked_out'`, and(none(dispatchEquipment.checkedOutToId), none(dispatchEquipment.checkedOutJobId)));
const reservedBy = (id) => ({ table: dispatchJobs, where: and(listed(dispatchJobs.assignedEquipmentIds, id), notInArray(dispatchJobs.status, CLOSED_JOB_STATUSES)) });

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { orgId } = auth;

    // The one Dispatch gate (§0.152, guide §18b46): the module switch, then the
    // role — a sales rep only where the org lets reps use Dispatch; ReadOnly and a
    // Technician read. It replaces the write-only role gate (which let any rep write).
    const gate = await dispatchGate(auth, event, headers);
    if (gate.response) return gate.response;

    try {
        // ── GET ───────────────────────────────────────────────────────────────
        if (event.httpMethod === 'GET') {
            // A Technician reads the equipment checked out to them or to one of
            // their jobs, or reserved for one (state §0.172) — they read it all.
            const tech = gate.access === 'tech' ? await techScopeOf(orgId, auth.userId) : null;
            if (gate.access === 'tech' && !tech) return { statusCode: 403, headers, body: JSON.stringify({ error: 'No technician record is linked to your account.' }) };
            const rows = await db.select().from(dispatchEquipment)
                .where(eq(dispatchEquipment.orgId, orgId));
            const visible = tech
                ? rows.filter((e) => e.checkedOutToId === tech.techId || tech.jobIds.has(e.checkedOutJobId) || tech.reservedEquipmentIds.has(e.id))
                : rows;
            return { statusCode: 200, headers, body: JSON.stringify({ equipment: visible.map(normalise).map((e) => (tech ? techUnit(e) : e)) }) };
        }

        // ── POST: create ──────────────────────────────────────────────────────
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (!isRecordId(data?.id))   return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            if (!data.name) return { statusCode: 400, headers, body: JSON.stringify({ error: 'name required' }) };
            // A create only (state §0.291): an id this org holds is answered with its row before any link is asked.
            const landed = await heldEquipment(orgId, data.id);
            if (landed) return landed;
            const word = wordsRefused(EQUIP_WORDS, data, null);
            if (word) return { statusCode: 400, headers, body: JSON.stringify(word) };
            const linked = await checkLinks(EQUIPMENT_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };

            const row = {
                id:                  data.id,
                orgId,
                name:                data.name,
                category:            data.category            ?? 'general',
                serialNumber:        data.serialNumber        ?? null,
                assetTag:            data.assetTag            ?? null,
                make:                data.make                ?? null,
                model:               data.model               ?? null,
                purchaseDate:        data.purchaseDate        ?? null,
                purchasePrice:       data.purchasePrice       ?? null,
                status:              data.status              ?? 'available',
                checkedOutToId:      data.checkedOutToId      ?? null,
                checkedOutJobId:     data.checkedOutJobId     ?? null,
                checkedOutAt:        data.checkedOutAt        ? new Date(data.checkedOutAt) : null,
                lastCalibrationDate: data.lastCalibrationDate ?? null,
                nextCalibrationDate: data.nextCalibrationDate ?? null,
                notes:               data.notes               ?? null,
                createdAt:           new Date(),
                updatedAt:           new Date(),
            };

            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C).
            const misfit = fitRefusal(dispatchEquipment, row, headers);
            if (misfit) return misfit;
            let inserted;
            try {
                [inserted] = await heldWrite(standsOn(orgId, row.id, data, null),
                    db.insert(dispatchEquipment).values(row).onConflictDoNothing({ target: dispatchEquipment.id }).returning());
            } catch (lost) { return await judgedAgain(lost, event, handler, headers); }
            // Nothing written: the same create landed beside this one, or another org holds the id — the words alone (state §0.166).
            if (!inserted) {
                const beside = await heldEquipment(orgId, data.id);
                if (beside) return beside;
            }
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That equipment id is already in use.' }) };

            await auditAs(orgId, auth.userId, { action: 'dispatch_equipment.created', entityType: 'dispatch_equipment', entityId: inserted.id, entityName: inserted.name, detail: [inserted.category, inserted.assetTag].filter(Boolean).join(' · ') || null });
            return { statusCode: 201, headers, body: JSON.stringify({ item: normalise(inserted) }) };
        }

        // ── PUT: update or check-out/check-in ────────────────────────────────
        // Special actions via ?action=checkout or ?action=checkin
        if (event.httpMethod === 'PUT') {
            const params = event.queryStringParameters || {};
            const id     = params.id;
            const action = params.action; // 'checkout' | 'checkin' | undefined (general update)
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };

            const data    = JSON.parse(event.body || '{}');
            const blank = action ? null : blankRefusal(data, ['name'], headers);   // what a create requires (state §0.439)
            if (blank) return blank;
            let updates   = { updatedAt: new Date() };

            // A holder named anew — by a check-out, or an edit — is this org's; one the unit has is held
            // (state §0.201). A check-in names none: it clears both. An edit's status is asked too (state §0.443).
            const named = action === 'checkin' ? null : data;
            let held = null;
            if (named && (EQUIPMENT_LINKS.some((l) => l.key in named) || (!action && 'status' in named))) {
                [held] = await db.select({ id: dispatchEquipment.id, checkedOutToId: dispatchEquipment.checkedOutToId, checkedOutJobId: dispatchEquipment.checkedOutJobId, status: dispatchEquipment.status })
                    .from(dispatchEquipment).where(and(eq(dispatchEquipment.id, id), eq(dispatchEquipment.orgId, orgId)));
                if (!held) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
                const word = wordsRefused(EQUIP_WORDS, action ? {} : named, held);
                if (word) return { statusCode: 400, headers, body: JSON.stringify(word) };
                const linked = await checkLinks(EQUIPMENT_LINKS, named, held, orgId);
                if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            }

            if (action === 'checkout') {
                // Check out to a tech and/or job
                if (!data.checkedOutToId && !data.checkedOutJobId) {
                    return { statusCode: 400, headers, body: JSON.stringify({ error: 'checkedOutToId or checkedOutJobId required' }) };
                }
                updates.status         = 'checked_out';
                updates.checkedOutToId  = data.checkedOutToId  ?? null;
                updates.checkedOutJobId = data.checkedOutJobId ?? null;
                updates.checkedOutAt    = new Date();
            } else if (action === 'checkin') {
                // Return equipment
                Object.assign(updates, { status: 'available' }, RETURNED);
            } else {
                // General field update
                const fields = [
                    'name','category','serialNumber','assetTag','make','model',
                    'purchaseDate','purchasePrice','status','checkedOutToId',
                    'checkedOutJobId','lastCalibrationDate','nextCalibrationDate','notes',
                ];
                fields.forEach(f => { if (f in data) updates[f] = data[f]; });
                if ('checkedOutAt' in data) updates.checkedOutAt = data.checkedOutAt ? new Date(data.checkedOutAt) : null;
                // A status moved off Checked out is its check-in (state §0.446): the form has no other, and the holder it left kept
                // the unit from every delete.
                if ('status' in data && data.status !== 'checked_out' && !EQUIPMENT_LINKS.some((l) => l.key in data)) Object.assign(updates, RETURNED);
            }

            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C).
            const misfit = fitRefusal(dispatchEquipment, updates, headers);
            if (misfit) return misfit;
            let updated;
            try {
                [updated] = await heldWrite(standsOn(orgId, id, named, held), db.update(dispatchEquipment).set(updates)
                    .where(and(eq(dispatchEquipment.id, id), eq(dispatchEquipment.orgId, orgId))).returning());
            } catch (lost) { return await judgedAgain(lost, event, handler, headers); }

            if (!updated) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
            // A check-out / check-in is its own event; a field edit is an update (§0.143).
            await auditAs(orgId, auth.userId, {
                action: action === 'checkout' ? 'dispatch_equipment.checked_out' : action === 'checkin' ? 'dispatch_equipment.checked_in' : 'dispatch_equipment.updated',
                entityType: 'dispatch_equipment', entityId: updated.id, entityName: updated.name,
                detail: action === 'checkout' ? [updated.checkedOutToId ? 'to a technician' : null, updated.checkedOutJobId ? `job ${updated.checkedOutJobId}` : null].filter(Boolean).join(' · ') : (updated.status || 'available'),
            });
            return { statusCode: 200, headers, body: JSON.stringify({ item: normalise(updated) }) };
        }

        // ── DELETE ────────────────────────────────────────────────────────────
        if (event.httpMethod === 'DELETE') {
            const id = (event.queryStringParameters || {}).id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            const reserved = reservedBy(id);
            let gone;
            try {
                [, [gone]] = await db.batch([
                    rowLock(dispatchEquipment, id, orgId),
                    db.delete(dispatchEquipment)
                        .where(and(eq(dispatchEquipment.id, id), eq(dispatchEquipment.orgId, orgId), notOut, notExists(naming(orgId, reserved))))
                        .returning({ id: dispatchEquipment.id, name: dispatchEquipment.name }),
                ]);
            } catch (lost) { return await judgedAgain(lost, event, handler, headers, DELETE_LOST); }
            const kept = (error) => ({ statusCode: 409, headers, body: JSON.stringify({ error, code: 'inUse' }) });
            const [held] = gone ? [] : await db.select({ status: dispatchEquipment.status, checkedOutToId: dispatchEquipment.checkedOutToId, checkedOutJobId: dispatchEquipment.checkedOutJobId })
                .from(dispatchEquipment).where(and(eq(dispatchEquipment.id, id), eq(dispatchEquipment.orgId, orgId)));
            if (held && isOut(held)) return kept('This item is checked out. Set its status to Available, save, then delete it. Nothing was deleted.');
            const jobs = held ? await countOf(orgId, reserved) : 0;
            if (jobs) return kept(`${jobs} open job${jobs === 1 ? ' has' : 's have'} this item reserved, so it stays on record. Take it off ${jobs === 1 ? 'that job' : 'them'} first. Nothing was deleted.`);
            if (held) return await onceMore(event, handler, headers, DELETE_LOST);   // it stands, and what kept it has let go
            if (gone) await auditAs(orgId, auth.userId, { action: 'dispatch_equipment.deleted', entityType: 'dispatch_equipment', entityId: gone.id, entityName: gone.name, detail: null });
            return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('dispatch-equipment error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'dispatch-equipment') };
    }
};

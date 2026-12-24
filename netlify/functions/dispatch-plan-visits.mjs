import { db } from '../../db/index.js';
import { dispatchPlanVisits, dispatchCustomers } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { verifyAuth } from './auth.mjs';
import { fitRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { dispatchGate } from './_dispatchGate.mjs';
import { serverErrorBody, resolveCaller, auditAs } from './_lib.mjs';
import { techScopeOf } from './_techScope.mjs';
import { randomUUID } from 'crypto';
import { isYmd } from '../../src/utils/planVisits.js';
import { checkLinks, linksStill } from './_links.mjs';
import { stillThere } from './_jobDeal.mjs';
import { heldWrite, judgedAgain } from './_dispatchHolds.mjs';

// The occurrence's customer and plan: live rows of this org (state §0.201 — the customer was checked since
// §0.110, in words of its own; a plan, never). Every record names both anew: they are its identity.
const PLAN_VISIT_LINKS = [{ key: 'customerId', kind: 'customer' }, { key: 'planId', kind: 'plan' }];

// What a dispatcher recorded about ONE service-plan occurrence (state §0.110):
//   skipped  — retired without a job (the customer declined, the unit was
//              replaced). It stops counting as due or missed.
//   deferred — keeps its place on the plan's grid but falls due on `deferredTo`.
// Visits themselves are computed (src/utils/planVisits.js); this table only
// holds the exceptions, one row per occurrence per customer per plan per org.
// A repeat POST for the same occurrence REPLACES the earlier record — deferring
// a skipped visit un-skips it, and vice versa — and DELETE undoes it entirely.
const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export const VISIT_ACTIONS = Object.freeze(['skipped', 'deferred']);

function normalise(row) {
    return {
        id:         row.id,
        orgId:      row.orgId      ?? row.org_id,
        customerId: row.customerId ?? row.customer_id,
        planId:     row.planId     ?? row.plan_id,
        dueDate:    row.dueDate    ?? row.due_date,
        action:     row.action,
        deferredTo: row.deferredTo ?? row.deferred_to ?? null,
        reason:     row.reason     ?? null,
        byUserId:   row.byUserId   ?? row.by_user_id  ?? null,
        byName:     row.byName     ?? row.by_name     ?? null,
        createdAt:  row.createdAt  ?? row.created_at,
    };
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

    const params = event.queryStringParameters || {};

    try {
        if (event.httpMethod === 'GET') {
            // A Technician reads the plan visits of their jobs' customers (state
            // §0.172) — they read every customer's.
            const tech = gate.access === 'tech' ? await techScopeOf(orgId, auth.userId) : null;
            if (gate.access === 'tech' && !tech) return { statusCode: 403, headers, body: JSON.stringify({ error: 'No technician record is linked to your account.' }) };
            const clauses = [eq(dispatchPlanVisits.orgId, orgId)];
            if (params.customerId) clauses.push(eq(dispatchPlanVisits.customerId, params.customerId));
            const rows = await db.select().from(dispatchPlanVisits).where(and(...clauses));
            const visible = tech ? rows.filter((v) => tech.customerIds.has(v.customerId)) : rows;
            return { statusCode: 200, headers, body: JSON.stringify({ visits: visible.map(normalise) }) };
        }

        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (!data.customerId) return { statusCode: 400, headers, body: JSON.stringify({ error: 'customerId required' }) };
            if (!data.planId)     return { statusCode: 400, headers, body: JSON.stringify({ error: 'planId required' }) };
            if (!isYmd(data.dueDate)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'dueDate must be YYYY-MM-DD' }) };
            if (!VISIT_ACTIONS.includes(data.action)) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: `action must be one of: ${VISIT_ACTIONS.join(', ')}` }) };
            }
            const deferredTo = data.action === 'deferred' ? data.deferredTo : null;
            if (data.action === 'deferred' && (!isYmd(deferredTo) || deferredTo === data.dueDate)) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'deferredTo must be a YYYY-MM-DD date other than the due date' }) };
            }

            // The customer and the plan must be THIS org's. One from another org — or one that names nothing — is
            // a 404 here, never a row written under the caller's org against it.
            const linked = await checkLinks(PLAN_VISIT_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            // The customer's name, for the log; checkLinks asked it.
            const [cust] = await db.select({ id: dispatchCustomers.id, name: dispatchCustomers.name }).from(dispatchCustomers)
                .where(and(eq(dispatchCustomers.id, data.customerId), eq(dispatchCustomers.orgId, orgId)));

            const me = await resolveCaller(userId, orgId, { fresh: true });   // byName is stored (state §0.365)
            const row = {
                id:         'pv_' + randomUUID(),
                orgId,
                customerId: data.customerId,
                planId:     data.planId,
                dueDate:    data.dueDate,
                action:     data.action,
                deferredTo,
                reason:     typeof data.reason === 'string' && data.reason.trim() ? data.reason.trim().slice(0, 500) : null,
                byUserId:   me.id   || null,
                byName:     me.name || null,
                createdAt:  new Date(),
            };
            const misfit = fitRefusal(dispatchPlanVisits, row, headers);
            if (misfit) return misfit;
            // One record per occurrence: a second decision about the same date
            // replaces the first (the id and created_at move with it).
            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C).
            // Under a hold of its plan and its customer (state §0.446): neither is deleted between its check and this.
            let saved;
            try {
                [saved] = await heldWrite([...linksStill(orgId, PLAN_VISIT_LINKS, data, null, ['plan']), ...stillThere(dispatchCustomers, data.customerId, orgId)],
                    db.insert(dispatchPlanVisits).values(row)
                        .onConflictDoUpdate({
                            target: [dispatchPlanVisits.orgId, dispatchPlanVisits.customerId, dispatchPlanVisits.planId, dispatchPlanVisits.dueDate],
                            setWhere: eq(dispatchPlanVisits.orgId, orgId),   // the index carries org_id; the scanner's rule is stated anyway
                            set: { ...row },
                        })
                        .returning());
            } catch (lost) { return await judgedAgain(lost, event, handler, headers); }
            await auditAs(orgId, userId, { action: 'dispatch_visit.logged', entityType: 'dispatch_customer', entityId: saved.customerId, entityName: cust ? cust.name : null, detail: `${saved.action} · due ${saved.dueDate}${saved.deferredTo ? ' → ' + saved.deferredTo : ''}${saved.reason ? ' · ' + saved.reason : ''}`.slice(0, 300) });
            return { statusCode: 201, headers, body: JSON.stringify({ visit: normalise(saved) }) };
        }

        if (event.httpMethod === 'DELETE') {
            const id = params.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            const gone = await db.delete(dispatchPlanVisits)
                .where(and(eq(dispatchPlanVisits.id, id), eq(dispatchPlanVisits.orgId, orgId)))
                .returning({ id: dispatchPlanVisits.id, customerId: dispatchPlanVisits.customerId, action: dispatchPlanVisits.action, dueDate: dispatchPlanVisits.dueDate });
            // Already gone (state §0.271): an earlier press landed though its answer was lost — said with code 'gone', which the
            // screen reads as done (landedBefore), never "not deleted" over a row that is gone.
            if (!gone.length) {
                // The occurrence the screen undoes (its customer, plan and due date) still holds a decision — made again since,
                // under a new id (the POST upserts by occurrence): not this Undo landed — said, never done (§0.271's review).
                const occ = params.customerId && params.planId && params.dueDate
                    ? await db.select({ id: dispatchPlanVisits.id }).from(dispatchPlanVisits).where(and(eq(dispatchPlanVisits.orgId, orgId),
                        eq(dispatchPlanVisits.customerId, String(params.customerId)), eq(dispatchPlanVisits.planId, String(params.planId)), eq(dispatchPlanVisits.dueDate, String(params.dueDate)))).limit(1)
                    : null;
                if (!occ) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };   // nothing to tell it by: as before
                if (occ.length) return { statusCode: 409, headers, body: JSON.stringify({ error: 'Another decision was made for this visit since this list was read — reload the page to see it.' }) };
                return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found', code: 'gone' }) };
            }
            await auditAs(orgId, userId, { action: 'dispatch_visit.deleted', entityType: 'dispatch_customer', entityId: gone[0].customerId, entityName: null, detail: `${gone[0].action} · due ${gone[0].dueDate} · record removed` });
            return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    } catch (err) {
        console.error('dispatch-plan-visits error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'dispatch-plan-visits') };
    }
};

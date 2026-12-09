/**
 * automations.mjs — /.netlify/functions/automations
 *
 * GET    — list all automation rules for this org
 * POST   — create a new rule
 * PUT    — update a rule (toggle active, edit name/trigger/conditions/actions)
 * DELETE — permanently delete a rule
 *
 * GET ?runs=<automationId>  — list recent runs for a specific rule (last 50)
 */

import { db }          from '../../db/index.js';
import { automations, automationRuns } from '../../db/schema.js';
import { eq, and, desc, asc } from 'drizzle-orm';
import { verifyAuth }  from './auth.mjs';
import { serverErrorBody, auditAs } from './_lib.mjs';
import { checkLinks } from './_links.mjs';
import { assigneesOf } from '../../src/utils/linkIds.js';
// A rule's conditions (state §0.327): each on a field its trigger's events carry, with an operator the engine reads — or
// one the stored rule holds under the same trigger.
import { conditionsRefused } from '../../src/utils/automationEvents.js';
// An update_field value fits the deal's column (state §0.335): Vertical, Territory and Team, 255.
import { updateFieldsRefused } from '../../src/utils/automationEvents.js';
// A send_email's To is sent as typed (state §0.343): one holding a merge field, or one that is not one address, is refused.
import { mailTosRefused } from '../../src/utils/automationEvents.js';

const headers = {
    'Content-Type':                'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':'Content-Type, Authorization',
};

// Admins and Managers manage automations, and only they read them (state §0.169).
const canWrite = (role) => ['Admin', 'Manager'].includes(role);

// The member a create-task action assigns its task to (params.assignedToId — the one id the engine reads off a
// rule, dispatch-automations.mjs) is one of this org's — any, deactivated or invited too — when a write names
// it anew; one the stored rule holds is never asked again (state §0.204 — Jeff: "Any of this org's, refuse").
// Asked through assigneesOf's view of the actions, which is never written back.
const RULE_LINKS = [{ key: 'actions', kind: 'member', shape: 'many' }];

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { userId, orgId, userRole } = auth;

    // Every method, reads included (state §0.169): the rules — whom they email,
    // what they assign — and every rule's run history were every role's to read.
    // The panel is in Settings, the Admin's.
    if (!canWrite(userRole)) {
        return { statusCode: 403, headers, body: JSON.stringify({ error: 'Insufficient role' }) };
    }

    try {
        // ── GET /automations?runs=<id> — run history for one rule ─────────────
        if (event.httpMethod === 'GET' && event.queryStringParameters?.runs) {
            const automationId = event.queryStringParameters.runs;
            const runs = await db
                .select()
                .from(automationRuns)
                .where(and(eq(automationRuns.orgId, orgId), eq(automationRuns.automationId, automationId)))
                .orderBy(desc(automationRuns.createdAt))
                .limit(50);
            return { statusCode: 200, headers, body: JSON.stringify({ runs }) };
        }

        // ── GET /automations — list all rules ──────────────────────────────────
        if (event.httpMethod === 'GET') {
            const rules = await db
                .select()
                .from(automations)
                .where(eq(automations.orgId, orgId))
                .orderBy(asc(automations.createdAt));
            return { statusCode: 200, headers, body: JSON.stringify({ automations: rules }) };
        }

        // ── POST — create a rule ───────────────────────────────────────────────
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (!data.name?.trim())         return { statusCode: 400, headers, body: JSON.stringify({ error: 'name is required' }) };
            if (!data.triggerEvent?.trim()) return { statusCode: 400, headers, body: JSON.stringify({ error: 'triggerEvent is required' }) };
            if (!Array.isArray(data.actions) || data.actions.length === 0) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'at least one action is required' }) };
            }
            // Its conditions (state §0.327; Jeff, 3 Dec: "Show it, refuse save"): a list, each on a field its trigger's
            // events carry, with an operator the engine reads — else refused naming the condition, and nothing is written.
            // None sent is none.
            const conditions = data.conditions == null ? [] : data.conditions;
            const badConditions = conditionsRefused(conditions, data.triggerEvent.trim());
            if (badConditions) return { statusCode: 400, headers, body: JSON.stringify(badConditions) };
            // An update_field value longer than the deal's column (state §0.335; Jeff, 7 Dec: "Refuse in words"): refused
            // naming the field, nothing written — it failed the deal's update on every firing.
            const tooLong = updateFieldsRefused(data.actions, []);
            if (tooLong) return { statusCode: tooLong.status, headers, body: JSON.stringify({ error: tooLong.error, field: tooLong.field }) };
            // A send_email's To holding a merge field, or not one address (state §0.343; Jeff, 8 Dec: "Say To isn't merged",
            // "Refuse at Save too"): the To is sent as typed — refused naming the action, nothing written.
            const mergedTo = mailTosRefused(data.actions, []);
            if (mergedTo) return { statusCode: mergedTo.status, headers, body: JSON.stringify({ error: mergedTo.error, field: mergedTo.field }) };
            // Each assignee it names is a member of this org (state §0.204): another org's, or an id that names no
            // member, is refused naming the field, and nothing is written.
            const assigned = await checkLinks(RULE_LINKS, { actions: assigneesOf(data.actions) }, null, orgId);
            if (assigned.error) return { statusCode: assigned.status, headers, body: JSON.stringify({ error: assigned.error, field: assigned.field }) };
            const [inserted] = await db.insert(automations).values({
                id:           'auto_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                orgId,
                name:         data.name.trim(),
                triggerEvent: data.triggerEvent.trim(),
                conditions,
                actions:      data.actions,
                active:       data.active ?? true,
                createdBy:    userId,
                runCount:     0,
                createdAt:    new Date(),
                updatedAt:    new Date(),
            }).returning();
            await auditAs(orgId, userId, { action: 'automation.created', entityType: 'automation', entityId: inserted.id, entityName: inserted.name, detail: `on ${inserted.triggerEvent} · ${inserted.actions.length} action${inserted.actions.length === 1 ? '' : 's'}${inserted.active ? '' : ' · paused'}` });
            return { statusCode: 201, headers, body: JSON.stringify({ automation: inserted }) };
        }

        // ── PUT — update a rule ────────────────────────────────────────────────
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body || '{}');
            if (!data.id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            // A rule's create-task assignee is a member of this org (state §0.204), deactivated or invited too; the
            // one the rule holds is never asked again. The rule is read in this org: one it does not hold is 404,
            // as the update's own. The toggle names no actions, trigger or conditions, and reads nothing.
            let held = null;
            if (['actions', 'triggerEvent', 'conditions'].some((k) => k in data)) {
                [held] = await db.select({ actions: automations.actions, triggerEvent: automations.triggerEvent, conditions: automations.conditions }).from(automations)
                    .where(and(eq(automations.orgId, orgId), eq(automations.id, data.id))).limit(1);
                if (!held) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
            }
            if ('actions' in data) {
                const assigned = await checkLinks(RULE_LINKS, { actions: assigneesOf(data.actions) }, { actions: assigneesOf(held.actions) }, orgId);
                if (assigned.error) return { statusCode: assigned.status, headers, body: JSON.stringify({ error: assigned.error, field: assigned.field }) };
                // An update_field value longer than the deal's column, named anew (state §0.335): refused naming the field;
                // one the stored rule holds stands — the engine skips it on the run, saying why.
                const tooLong = updateFieldsRefused(data.actions, held.actions);
                if (tooLong) return { statusCode: tooLong.status, headers, body: JSON.stringify({ error: tooLong.error, field: tooLong.field }) };
                // A To holding a merge field, or not one address, named anew (state §0.343): refused naming the action; one the
                // stored rule holds stands — the engine skips it on the run, saying why.
                const mergedTo = mailTosRefused(data.actions, held.actions);
                if (mergedTo) return { statusCode: mergedTo.status, headers, body: JSON.stringify({ error: mergedTo.error, field: mergedTo.field }) };
            }
            // Its conditions (state §0.327), when the save names them or a trigger: judged under the trigger the rule will
            // have. A field or operator the stored rule holds stands while its trigger does — a rule stored that way before
            // this check is edited as it is; a trigger changed asks each anew, so a switch never keeps a condition its new
            // events do not carry (the editor drew it as the new trigger's first field, the save kept it, the rule never ran).
            const badConditions = 'triggerEvent' in data || 'conditions' in data ? conditionsRefused('conditions' in data ? data.conditions : held.conditions, 'triggerEvent' in data ? data.triggerEvent : held.triggerEvent, held) : null;
            if (badConditions) return { statusCode: 400, headers, body: JSON.stringify(badConditions) };
            const updates = { updatedAt: new Date() };
            if (data.name         !== undefined) updates.name         = data.name;
            if (data.triggerEvent !== undefined) updates.triggerEvent = data.triggerEvent;
            if (data.conditions   !== undefined) updates.conditions   = data.conditions;
            if (data.actions      !== undefined) updates.actions      = data.actions;
            if (data.active       !== undefined) updates.active       = data.active;
            const [updated] = await db
                .update(automations)
                .set(updates)
                .where(and(eq(automations.id, data.id), eq(automations.orgId, orgId)))
                .returning();
            if (!updated) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
            await auditAs(orgId, userId, { action: 'automation.updated', entityType: 'automation', entityId: updated.id, entityName: updated.name, detail: `on ${updated.triggerEvent} · ${(updated.actions || []).length} action${(updated.actions || []).length === 1 ? '' : 's'} · ${updated.active ? 'active' : 'paused'}` });
            return { statusCode: 200, headers, body: JSON.stringify({ automation: updated }) };
        }

        // ── DELETE — remove a rule ─────────────────────────────────────────────
        if (event.httpMethod === 'DELETE') {
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            const [gone] = await db.delete(automations).where(and(eq(automations.id, id), eq(automations.orgId, orgId))).returning({ id: automations.id, name: automations.name, triggerEvent: automations.triggerEvent });
            if (gone) await auditAs(orgId, userId, { action: 'automation.deleted', entityType: 'automation', entityId: gone.id, entityName: gone.name, detail: `was on ${gone.triggerEvent}` });
            return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('automations.mjs error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'automations') };
    }
};

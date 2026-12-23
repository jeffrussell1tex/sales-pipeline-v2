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
import { eq, and, desc, asc, sql } from 'drizzle-orm';
import { verifyAuth, requireRole } from './auth.mjs';
import { isRecordId, fitRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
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
// A rule's webhook (state §0.346): its address named anew an Admin's alone, one per rule, checked by the one rule; a
// Manager reads it as its host alone, and that sent back keeps the stored one; its run lines in fixed words.
import { webhookRoleRefused, webhookUrlsRefused, webhookUrlsUnmasked, ruleShownTo, webhookAuditWords, runErrorShown } from '../../src/utils/automationEvents.js';
// An address named anew is stored as the one rule writes it (state §0.358), never as typed.
import { webhookUrlsStored } from '../../src/utils/automationEvents.js';
import { webhookSendBackRefused } from '../../src/utils/automationEvents.js';
import { isAdmin } from '../../src/utils/roles.js';

const headers = {
    'Content-Type':                'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':'Content-Type, Authorization',
};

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
    // Admins and Managers manage them, and only they read them.
    const forbidden = requireRole(auth, ['Admin', 'Manager'], headers);
    if (forbidden) return forbidden;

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
            // A webhook's line written before §0.346 held fetch's own text, which can carry the address: read in fixed words.
            return { statusCode: 200, headers, body: JSON.stringify({ runs: runs.map((r) => ({ ...r, error: runErrorShown(r.error) })) }) };
        }

        // ── GET /automations — list all rules ──────────────────────────────────
        if (event.httpMethod === 'GET') {
            const rules = await db
                .select()
                .from(automations)
                .where(eq(automations.orgId, orgId))
                .orderBy(asc(automations.createdAt));
            return { statusCode: 200, headers, body: JSON.stringify({ automations: rules.map((r) => ruleShownTo(r, userRole)) }) };
        }

        // ── POST — create a rule ───────────────────────────────────────────────
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (typeof data?.name !== 'string' || !data.name.trim())               return { statusCode: 400, headers, body: JSON.stringify({ error: 'name is required' }) };
            if (typeof data.triggerEvent !== 'string' || !data.triggerEvent.trim()) return { statusCode: 400, headers, body: JSON.stringify({ error: 'triggerEvent is required' }) };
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
            // A webhook (state §0.346; Jeff, 9 Dec: "Admin-only when named", "One per rule", "Check where it connects"): its
            // address an Admin's alone — the caller first — then one per rule, each address the one rule's; nothing written.
            const hookRole = webhookRoleRefused(data.actions, [], userRole);
            if (hookRole) return { statusCode: hookRole.status, headers, body: JSON.stringify({ error: hookRole.error, field: hookRole.field }) };
            const badHook = webhookUrlsRefused(data.actions, []);
            if (badHook) return { statusCode: badHook.status, headers, body: JSON.stringify({ error: badHook.error, field: badHook.field }) };
            // Each assignee it names is a member of this org (state §0.204): another org's, or an id that names no
            // member, is refused naming the field, and nothing is written.
            const assigned = await checkLinks(RULE_LINKS, { actions: assigneesOf(data.actions) }, null, orgId);
            if (assigned.error) return { statusCode: assigned.status, headers, body: JSON.stringify({ error: assigned.error, field: assigned.field }) };
            const misfit = fitRefusal(automations, { name: data.name.trim(), triggerEvent: data.triggerEvent.trim(), active: data.active ?? true }, headers);
            if (misfit) return misfit;
            const [inserted] = await db.insert(automations).values({
                id:           'auto_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                orgId,
                name:         data.name.trim(),
                triggerEvent: data.triggerEvent.trim(),
                conditions,
                actions:      webhookUrlsStored(data.actions, []),
                active:       data.active ?? true,
                createdBy:    userId,
                runCount:     0,
                createdAt:    new Date(),
                updatedAt:    new Date(),
            }).returning();
            await auditAs(orgId, userId, { action: 'automation.created', entityType: 'automation', entityId: inserted.id, entityName: inserted.name, detail: `on ${inserted.triggerEvent} · ${inserted.actions.length} action${inserted.actions.length === 1 ? '' : 's'}${inserted.active ? '' : ' · paused'}${webhookAuditWords(inserted.actions)}` });
            return { statusCode: 201, headers, body: JSON.stringify({ automation: ruleShownTo(inserted, userRole) }) };
        }

        // ── PUT — update a rule ────────────────────────────────────────────────
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body || '{}');
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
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
                // What a Manager was shown of a held webhook, sent back, is the stored address (state §0.346): never a change —
                // unless it cannot say which stored one they kept (two on one host, some kept), refused in words.
                const sentBack = webhookSendBackRefused(data.actions, held.actions, userRole);
                if (sentBack) return { statusCode: sentBack.status, headers, body: JSON.stringify({ error: sentBack.error, field: sentBack.field }) };
                data.actions = webhookUrlsUnmasked(data.actions, held.actions, userRole);
                // A webhook address named anew, an Admin's alone (state §0.346) — the caller first; keeping, moving or
                // removing one is anyone's who may edit the rule.
                const hookRole = webhookRoleRefused(data.actions, held.actions, userRole);
                if (hookRole) return { statusCode: hookRole.status, headers, body: JSON.stringify({ error: hookRole.error, field: hookRole.field }) };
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
                // One webhook per rule, and an address named anew the one rule's (state §0.346); one the stored rule holds
                // stands — the sender refuses it at each run, said on the run.
                const badHook = webhookUrlsRefused(data.actions, held.actions);
                if (badHook) return { statusCode: badHook.status, headers, body: JSON.stringify({ error: badHook.error, field: badHook.field }) };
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
            if (data.actions      !== undefined) updates.actions      = webhookUrlsStored(data.actions, held.actions);
            if (data.active       !== undefined) updates.active       = data.active;
            const misfit = fitRefusal(automations, updates, headers);
            if (misfit) return misfit;
            // A save by anyone but an Admin that names actions was judged against the actions as read — what they may keep
            // of a webhook's address (state §0.346): the write holds them in its own SQL, so an Admin's change in between
            // is never written over with the address they took off (the review's finding). Missed: a 409 `stale`, nothing
            // written, where the rule still stands.
            const judged = 'actions' in data && !isAdmin(userRole);
            const [updated] = await db
                .update(automations)
                .set(updates)
                .where(judged
                    ? and(eq(automations.id, data.id), eq(automations.orgId, orgId), sql`${automations.actions} is not distinct from ${JSON.stringify(held.actions ?? null)}::jsonb`)
                    : and(eq(automations.id, data.id), eq(automations.orgId, orgId)))
                .returning();
            if (!updated && judged) {
                const [still] = await db.select({ id: automations.id }).from(automations).where(and(eq(automations.id, data.id), eq(automations.orgId, orgId))).limit(1);
                if (still) return { statusCode: 409, headers, body: JSON.stringify({ error: 'This rule changed since it was read — read it again, then save.', code: 'stale' }) };
            }
            if (!updated) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
            await auditAs(orgId, userId, { action: 'automation.updated', entityType: 'automation', entityId: updated.id, entityName: updated.name, detail: `on ${updated.triggerEvent} · ${(updated.actions || []).length} action${(updated.actions || []).length === 1 ? '' : 's'} · ${updated.active ? 'active' : 'paused'}${'actions' in data ? webhookAuditWords(updated.actions, held.actions) : ''}` });
            return { statusCode: 200, headers, body: JSON.stringify({ automation: ruleShownTo(updated, userRole) }) };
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

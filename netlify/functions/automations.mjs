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
import { assigneesOf, conditionOwnersOf } from '../../src/utils/linkIds.js';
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
// What a rule is, asked of an edit as of a create, and an edit judged against the rule as its editor was shown it (§0.429).
import { ruleShapeRefused, ruleChangedSince, sameRulePart, RULE_KEYS, RULE_CHANGED } from '../../src/utils/automationEvents.js';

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
// The owner a condition compares by (state §0.429) likewise.
const RULE_LINKS = [{ key: 'actions', kind: 'member', shape: 'many' }, { key: 'conditions', kind: 'member', shape: 'many' }];
const linksOf = (rule) => ({ ...('actions' in rule ? { actions: assigneesOf(rule.actions) } : {}), ...('conditions' in rule ? { conditions: conditionOwnersOf(rule.conditions) } : {}) });
const refused = (body, statusCode = 400) => ({ statusCode, headers, body: JSON.stringify(body) });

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
            const shape = ruleShapeRefused(data ?? {});
            if (shape) return refused(shape);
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
            const assigned = await checkLinks(RULE_LINKS, linksOf({ actions: data.actions, conditions }), null, orgId);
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
            // The rule is read in this org: one it does not hold is 404, as the update's own. The toggle names none of what a
            // rule is, and reads nothing.
            const heldRule = async () => (await db.select().from(automations).where(and(eq(automations.orgId, orgId), eq(automations.id, data.id))).limit(1))[0];
            const named = RULE_KEYS.filter((k) => k in data);
            // Changed since its editor opened it, or since it was read here (state §0.429): nothing is written — but a press whose
            // answer was lost, sent again, finds the rule as it asked for it, and is answered with it.
            const changed = (rule) => {
                const asked = 'actions' in data ? { ...data, actions: webhookUrlsStored(webhookUrlsUnmasked(data.actions, rule.actions, userRole), rule.actions) } : data;
                const automation = ruleShownTo(rule, userRole);
                return named.every((k) => sameRulePart(asked[k], rule[k])) && [undefined, rule.active].includes(data.active) ? { statusCode: 200, headers, body: JSON.stringify({ automation }) } : refused({ error: RULE_CHANGED, code: 'stale', automation }, 409);
            };
            const held = named.length ? await heldRule() : null;
            if (named.length) {
                if (!held) return refused({ error: 'Not found' }, 404);
                const shape = ruleShapeRefused(data, held);
                if (shape) return refused(shape);
                if (typeof data.name === 'string') data.name = data.name.trim();
                if (typeof data.triggerEvent === 'string') data.triggerEvent = data.triggerEvent.trim();
                if (ruleChangedSince(data.from, held, userRole)) return changed(held);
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
            // A create-task assignee and an owner compared by, named anew, is a member of this org (state §0.204, §0.429),
            // deactivated or invited too; one the rule holds is never asked again.
            const linked = held ? await checkLinks(RULE_LINKS, linksOf(data), linksOf(held), orgId) : {};
            if (linked.error) return refused({ error: linked.error, field: linked.field }, linked.status);
            const updates = { updatedAt: new Date() };
            if (data.name         !== undefined) updates.name         = data.name;
            if (data.triggerEvent !== undefined) updates.triggerEvent = data.triggerEvent;
            if (data.conditions   !== undefined) updates.conditions   = data.conditions;
            if (data.actions      !== undefined) updates.actions      = webhookUrlsStored(data.actions, held.actions);
            if (data.active       !== undefined) updates.active       = data.active;
            const misfit = fitRefusal(automations, updates, headers);
            if (misfit) return misfit;
            // A save was judged against the rule as read — what a Manager may keep of a webhook's address (state §0.346),
            // whether it changed since its editor opened it (§0.429): the write holds it in its own SQL, so a change in
            // between is never written over.
            const asRead = held ? [eq(automations.name, held.name), eq(automations.triggerEvent, held.triggerEvent), ...['conditions', 'actions'].map((k) => sql`${automations[k]} is not distinct from ${JSON.stringify(held[k] ?? null)}::jsonb`)] : [];
            const [updated] = await db
                .update(automations)
                .set(updates)
                .where(and(eq(automations.id, data.id), eq(automations.orgId, orgId), ...asRead))
                .returning();
            const now = !updated && held ? await heldRule() : null;
            if (now) return changed(now);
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

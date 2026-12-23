/**
 * Webhook subscription management — /.netlify/functions/webhooks (Admin only)
 *
 * GET    — list all subscriptions for this org
 * POST   — create a new subscription
 * PUT    — update a subscription (toggle active, change URL/events, rotate the secret)
 * DELETE — permanently delete a subscription
 *
 * Webhook dispatch is handled by dispatchWebhook() which is called
 * by other Netlify functions when relevant events occur (opportunity saved, etc.)
 *
 * Payload format sent to customer endpoints:
 * {
 *   event:     "opportunity.stage_changed",
 *   timestamp: "2025-01-15T10:30:00.000Z",
 *   org_id:    "org_abc123",
 *   data:      { ...entity fields }
 *   from_web_form: true          // only on a lead a visitor typed into the org's web form (state §0.431)
 * }
 *
 * Signature header: X-SPT-Signature: sha256=<HMAC-SHA256 hex>
 * Customers verify: HMAC-SHA256(secret, JSON.stringify(payload))
 *
 * State §0.347 (guide §18b177): every post goes through the one sender (`postOutbound`, _outbound.mjs) — the address
 * checked again, no redirect followed, 4 s in all, delivered only when answered 200–299; each ending recorded on the row
 * in fixed words, held to the address it was sent to; MAX_CONSECUTIVE_FAILURES counted failures in a row pause it. What a
 * save may write is the one rule's (src/utils/webhookSubs.js).
 */

import { db } from '../../db/index.js';
import { webhookSubscriptions } from '../../db/schema.js';
import { eq, and, desc, sql } from 'drizzle-orm';
import { verifyAuth, requireRole } from './auth.mjs';
import { createHmac, randomBytes } from 'crypto';
import { serverErrorBody, auditAs, writeAudit, claimRefused } from './_lib.mjs';
import { postOutbound } from './_outbound.mjs';
import { isRecordId } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { outboundDelivered, outboundCounted, outboundSaid, outboundSentence, pausedWords, MAX_CONSECUTIVE_FAILURES } from '../../src/utils/outboundOutcome.js';
import { hostOf } from '../../src/utils/outboundUrl.js';
import { WEBHOOK_EVENTS, MAX_SUBSCRIPTIONS, SUBSCRIPTION_CHANGED, subscriptionWriteOf, subscriptionTaken, subscriptionMoved, bodyRefusal } from '../../src/utils/webhookSubs.js';
import { WEB_FORM_MARK } from '../../src/utils/webToLead.js';
import { pipelinesInOrg } from './_links.mjs';
import { pipelineIdOf } from '../../src/utils/pipelines.js';

// The one list (src/utils/webhookSubs.js), named here too for the callers and tests that read it from this module.
export { WEBHOOK_EVENTS };

// ── Helpers ───────────────────────────────────────────────────────────────────
const generateSecret = () => 'whsec_' + randomBytes(24).toString('hex');

const signPayload = (secret, payloadJson) =>
    'sha256=' + createHmac('sha256', secret).update(payloadJson).digest('hex');

// ── The record of one post (state §0.347) ────────────────────────────────────
// One statement per post, held to the row's id, its org and the address it was sent to (the text as read — a URL edited
// while it was in flight is never recorded on). Counted in SQL, never read and written back: two events at once both
// count. Every SET expression reads the row as it was before this statement.
const W = webhookSubscriptions;
// Paused by its own failures — a record landing after the pause keeps the pause and its words; a delivery keeps its count
// too, a counted failure goes on counting (review fix, §0.347).
const autoPaused = sql`(${W.pausedAt} is not null and not ${W.active})`;
// This failure is the one that reaches the limit on a row still active: it pauses it.
const crossing = sql`(${W.active} and coalesce(${W.failures}, 0) + 1 >= ${MAX_CONSECUTIVE_FAILURES})`;

export function recordSetOf(sent, at) {
    if (outboundDelivered(sent)) {
        return {
            lastStatus: sent.status, lastFiredAt: at, updatedAt: at,
            failures: sql`case when ${autoPaused} then ${W.failures} else 0 end`,
            lastError: sql`case when ${autoPaused} then ${W.lastError} else null end`,
        };
    }
    const reason = outboundSentence(sent);
    const status = sent?.outcome === 'answered' && Number.isInteger(sent.status) ? sent.status : 0;
    if (!outboundCounted(sent)) {
        // Our own resolver failed (state §0.345): said, never counted.
        return { lastStatus: status, lastFiredAt: at, updatedAt: at, lastError: sql`case when ${autoPaused} then ${W.lastError} else ${reason} end` };
    }
    return {
        lastStatus: status, lastFiredAt: at, updatedAt: at,
        failures: sql`coalesce(${W.failures}, 0) + 1`,
        lastError: sql`case when ${autoPaused} then ${W.lastError} when ${crossing} then ${pausedWords(reason)} else ${reason} end`,
        active: sql`case when ${crossing} then false else ${W.active} end`,
        pausedAt: sql`case when ${crossing} then now() else ${W.pausedAt} end`,
    };
}

async function recordPost(orgId, sub, sent) {
    try {
        const at = new Date();
        const [row] = await db.update(W).set(recordSetOf(sent, at))
            .where(and(eq(W.id, sub.id), eq(W.orgId, orgId), eq(W.targetUrl, sub.targetUrl)))
            // Only the statement that paused it sees its own pause: inactive, stamped now() (one instant per statement).
            .returning({ justPaused: sql`(not ${W.active} and ${W.pausedAt} = now())` });
        if (row?.justPaused) {
            await writeAudit(orgId, {
                action: 'webhook.paused', entityType: 'webhook', entityId: sub.id, entityName: sub.name,
                detail: `${hostOf(sub.targetUrl)} · ${pausedWords(outboundSentence(sent))}`,
            });
        }
    } catch (err) {
        // Fixed words and the driver's code alone: a failed statement's message lists its parameters, the address among
        // them (review fix, §0.347 — a path or query can carry a key).
        console.warn(`webhook ${sub.id}: its delivery could not be recorded`, err?.cause?.code ?? err?.code ?? '');
    }
}

// ── dispatchWebhook ───────────────────────────────────────────────────────────
// Called by other functions (e.g. opportunities.mjs) when events occur.
// Usage: await dispatchWebhook(orgId, 'opportunity.won', dealData);
// This is exported so other Netlify functions can import and call it directly. It never throws.
// `outside`: a web-form lead's event — its fields are a stranger's words, and the payload says so (state §0.431).
export const dispatchWebhook = async (orgId, eventType, data, { outside = false } = {}) => {
    try {
        // Find all active subscriptions for this org + event
        const subs = await db
            .select()
            .from(webhookSubscriptions)
            .where(and(
                eq(webhookSubscriptions.orgId, orgId),
                eq(webhookSubscriptions.active, true),
            ));

        const matching = subs.filter(s =>
            Array.isArray(s.eventTypes) && s.eventTypes.includes(eventType)
        );

        if (matching.length === 0) return;

        // A deal's pipeline is the one the app shows it in, as the public API says it (state §0.437) — as stored where the list
        // cannot be read: the event goes all the same.
        const told = data?.pipeline_id === undefined ? data
            : { ...data, pipeline_id: await pipelinesInOrg(orgId).then((list) => pipelineIdOf({ pipelineId: data.pipeline_id }, list), () => data.pipeline_id) };
        const payload = {
            event:     eventType,
            timestamp: new Date().toISOString(),
            org_id:    orgId,
            data:      told,
            ...(outside ? WEB_FORM_MARK : {}),
        };
        const payloadJson = JSON.stringify(payload);

        // Every matching endpoint at once, each through the one sender and recorded before this returns.
        await Promise.allSettled(matching.map(async (sub) => {
            const sent = await postOutbound(sub.targetUrl, {
                headers: {
                    'Content-Type':     'application/json',
                    'X-SPT-Signature':  signPayload(sub.secret, payloadJson),
                    'X-SPT-Event':      eventType,
                    'User-Agent':       'Accelerep-Webhooks/1.0',
                },
                body: payloadJson,
            });
            // The log names the subscription and how it ended, never its address (a path or query can carry a key).
            if (!outboundDelivered(sent)) console.warn(`webhook ${sub.id}: ${outboundSaid(sent)}`);
            await recordPost(orgId, sub, sent);
        }));
    } catch (err) {
        console.error('dispatchWebhook error', err?.cause?.code ?? err?.code ?? '');   // never a statement's message (review fix, §0.347)
    }
};

// ── A subscription as the endpoint hands it out ──────────────────────────────
// Never the secret: callers see it only on create (and a rotation).
export const subscriptionView = (s) => ({
    id:          s.id,
    name:        s.name,
    targetUrl:   s.targetUrl,
    eventTypes:  s.eventTypes,
    active:      s.active,
    lastFiredAt: s.lastFiredAt,
    lastStatus:  s.lastStatus,
    failures:    s.failures ?? null,   // as stored: none on a row no post has recorded on since §0.347 (read by its status alone)
    lastError:   s.lastError ?? null,
    pausedAt:    s.pausedAt ?? null,
    createdAt:   s.createdAt,
    updatedAt:   s.updatedAt,
    // Expose masked secret so users can rotate if needed
    secretMasked: s.secret ? s.secret.slice(0, 12) + '••••••••' : null,
});

// The org's endpoints, newest first: what the list shows, and what an address and the limit are asked of.
const subsOf = (orgId) => db.select().from(webhookSubscriptions).where(eq(webhookSubscriptions.orgId, orgId)).orderBy(desc(webhookSubscriptions.createdAt), webhookSubscriptions.id);

// One address each, and the limit, held by the write's own batch (state §0.431): the org's lock, then asked again as the
// rows stand — two creates at once wait for each other, and the second finds the first (1 / 0: 22012, claimRefused).
const roomStill = (orgId, targetUrl, selfId) => [
    db.execute(sql`select pg_advisory_xact_lock(hashtext(${`webhookSubscriptions:${orgId}`}))`),
    db.execute(selfId === null
        ? sql`select 1 / (case when exists (select 1 from ${W} where ${W.orgId} = ${orgId} and ${W.targetUrl} = ${targetUrl}) or (select count(*) from ${W} where ${W.orgId} = ${orgId}) >= ${MAX_SUBSCRIPTIONS} then 0 else 1 end) as ok`
        : sql`select 1 / (case when exists (select 1 from ${W} where ${W.orgId} = ${orgId} and ${W.targetUrl} = ${targetUrl} and ${W.id} <> ${selfId}) then 0 else 1 end) as ok`),
];
const ROOM_RACE = { status: 409, error: 'Another endpoint was being saved at the same moment, so nothing was saved. Try again.' };

// A body read as JSON, or the words that refuse it (state §0.347): never a 500 over a body that is not JSON.
const readBody = (event) => {
    try { return { data: JSON.parse(event.body || '{}') }; } catch { return { error: 'The request body is not JSON.' }; }
};

// ── Handler ───────────────────────────────────────────────────────────────────
export const handler = async (event) => {
    const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { orgId, userId } = auth;

    const forbidden = requireRole(auth, ['Admin'], headers);
    if (forbidden) return forbidden;
    const no = ({ status, ...body }) => ({ statusCode: status, headers, body: JSON.stringify(body) });

    try {
        // ── GET — list all subscriptions ──────────────────────────────────────
        if (event.httpMethod === 'GET') {
            const subs = (await subsOf(orgId)).map(subscriptionView);

            return { statusCode: 200, headers, body: JSON.stringify({ webhooks: subs, supportedEvents: WEBHOOK_EVENTS }) };
        }

        // ── POST — create a new subscription ──────────────────────────────────
        if (event.httpMethod === 'POST') {
            const { data, error: notJson } = readBody(event);
            if (notJson) return { statusCode: 400, headers, body: JSON.stringify({ error: notJson }) };
            // The one rule (src/utils/webhookSubs.js): a name, an address the rule takes, stored as it checked it, and events.
            const v = subscriptionWriteOf(data, null);
            if (!v.ok) return { statusCode: v.status, headers, body: JSON.stringify({ error: v.error }) };
            const taken = subscriptionTaken(await subsOf(orgId), v.value.targetUrl);
            if (taken) return no(taken);

            const secret = generateSecret();
            const id     = 'wh_' + Date.now() + '_' + randomBytes(3).toString('hex');

            const insert = db.insert(webhookSubscriptions).values({
                id,
                orgId,
                name:       v.value.name,
                targetUrl:  v.value.targetUrl,
                eventTypes: v.value.eventTypes,
                secret,
                active:     true,
                failures:   0,
                createdBy:  userId,
                createdAt:  new Date(),
                updatedAt:  new Date(),
            }).returning();
            let row;
            try { [row] = (await db.batch([...roomStill(orgId, v.value.targetUrl, null), insert])).at(-1); }
            catch (e) {
                if (!claimRefused(e)) throw e;
                return no(subscriptionTaken(await subsOf(orgId), v.value.targetUrl) || ROOM_RACE);
            }

            await auditAs(orgId, userId, { action: 'webhook.created', entityType: 'webhook', entityId: id, entityName: v.value.name, detail: `${hostOf(v.value.targetUrl)} · ${v.value.eventTypes.join(', ')}` });
            // Return the secret ONCE — not shown again after this
            return {
                statusCode: 201,
                headers,
                body: JSON.stringify({
                    webhook: subscriptionView(row),
                    secret, // shown once only
                }),
            };
        }

        // ── PUT — update a subscription ────────────────────────────────────────
        if (event.httpMethod === 'PUT') {
            const { data, error: notJson } = readBody(event);
            if (notJson) return { statusCode: 400, headers, body: JSON.stringify({ error: notJson }) };
            const shape = bodyRefusal(data);
            if (shape) return { statusCode: 400, headers, body: JSON.stringify({ error: shape }) };
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Webhook id is required.' }) };
            if (data.rotateSecret !== undefined && data.rotateSecret !== true) return { statusCode: 400, headers, body: JSON.stringify({ error: 'rotateSecret must be true, or left out.' }) };
            if (data.from !== undefined && bodyRefusal(data.from)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'from must be the fields as they were when the edit began, or left out.' }) };

            const [existing] = await db
                .select()
                .from(webhookSubscriptions)
                .where(and(eq(webhookSubscriptions.id, data.id), eq(webhookSubscriptions.orgId, orgId)));

            if (!existing) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Webhook not found.' }) };

            // An edit that names what it opened on (`from`) is never written over a change made since (state §0.431): the row
            // handed back as it stands, nothing written — asked here, before the rule (an event it opened on may be gone from the
            // row since, and is no unknown event of theirs), and held in the write below.
            const stale = (stored) => no({ status: 409, code: 'stale', error: SUBSCRIPTION_CHANGED, webhook: subscriptionView(stored) });
            if (data.from && subscriptionMoved(data, existing)) return stale(existing);
            // Only what the body names (the one rule): an address the row holds is not asked again, and not written.
            const v = subscriptionWriteOf(data, existing);
            if (!v.ok) return { statusCode: v.status, headers, body: JSON.stringify({ error: v.error }) };
            if ('targetUrl' in v.value) {
                const taken = subscriptionTaken(await subsOf(orgId), v.value.targetUrl, existing.id);
                if (taken) return no(taken);
            }
            const updates = { ...v.value, updatedAt: new Date() };
            if (v.value.active === true) {
                // A resume (state §0.347): only a row that is paused starts its count again — decided in the write's own
                // SQL, so a press on an active row (a stale screen) never clears a count, and a pause in between is resumed whole.
                updates.failures  = sql`case when ${W.active} then ${W.failures} else 0 end`;
                updates.lastError = sql`case when ${W.active} then ${W.lastError} else null end`;
                updates.pausedAt  = sql`case when ${W.active} then ${W.pausedAt} else null end`;
            }
            if ('targetUrl' in v.value) {
                // A new address starts fresh: nothing of the old one's posts stands for it.
                Object.assign(updates, { failures: 0, lastError: null, lastStatus: null, lastFiredAt: null, pausedAt: null });
            }

            // Rotate secret if explicitly requested
            let newSecret = null;
            if (data.rotateSecret === true) {
                newSecret = generateSecret();
                updates.secret = newSecret;
            }

            const asRead = data.from ? [eq(W.name, existing.name), eq(W.targetUrl, existing.targetUrl), sql`${W.eventTypes} = ${JSON.stringify(existing.eventTypes)}::jsonb`] : [];
            const update = db.update(webhookSubscriptions).set(updates)
                .where(and(eq(webhookSubscriptions.id, data.id), eq(webhookSubscriptions.orgId, orgId), ...asRead)).returning();
            let row;
            try { [row] = 'targetUrl' in v.value ? (await db.batch([...roomStill(orgId, v.value.targetUrl, existing.id), update])).at(-1) : await update; }
            catch (e) {
                if (!claimRefused(e)) throw e;
                return no(subscriptionTaken(await subsOf(orgId), v.value.targetUrl, existing.id) || ROOM_RACE);
            }
            if (!row) {
                // Deleted since, or — an edit held to what it read — changed.
                const [now] = data.from ? await db.select().from(webhookSubscriptions).where(and(eq(webhookSubscriptions.id, data.id), eq(webhookSubscriptions.orgId, orgId))) : [];
                return now ? stale(now) : { statusCode: 404, headers, body: JSON.stringify({ error: 'Webhook not found.' }) };
            }
            // A rotated secret is its own event (§0.143): the old signature stops verifying from this moment.
            await auditAs(orgId, userId, {
                action: newSecret ? 'webhook.secret_rotated' : 'webhook.updated', entityType: 'webhook', entityId: existing.id, entityName: row.name,
                detail: `${hostOf(row.targetUrl)} · ${(row.eventTypes ?? []).join(', ')} · ${row.active ? 'active' : 'paused'}`,
            });

            return {
                statusCode: 200,
                headers,
                body: JSON.stringify({
                    success: true,
                    webhook: subscriptionView(row),   // the row as stored: the screen adopts it (state §0.347)
                    ...(newSecret ? { newSecret } : {}), // return new secret if rotated
                }),
            };
        }

        // ── DELETE — remove a subscription ────────────────────────────────────
        if (event.httpMethod === 'DELETE') {
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Webhook id is required.' }) };

            const [existing] = await db
                .select()
                .from(webhookSubscriptions)
                .where(and(eq(webhookSubscriptions.id, id), eq(webhookSubscriptions.orgId, orgId)));

            // Already gone (state §0.271): an earlier press landed though its answer was lost — said with code 'gone', which the
            // screen reads as done (landedBefore), never "not deleted" over a row that is gone.
            if (!existing) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Webhook not found.', code: 'gone' }) };

            await db.delete(webhookSubscriptions).where(and(eq(webhookSubscriptions.id, id), eq(webhookSubscriptions.orgId, orgId)));
            await auditAs(orgId, userId, { action: 'webhook.deleted', entityType: 'webhook', entityId: existing.id, entityName: existing.name, detail: `${hostOf(existing.targetUrl)} · ${(existing.eventTypes || []).join(', ')}` });

            return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed.' }) };
    } catch (err) {
        // Never the statement's message: it lists its parameters — a signing secret, an address's path and query (review
        // fix, §0.347). The driver's code alone is logged, with the request id the caller is handed.
        return { statusCode: 500, headers, body: serverErrorBody({ message: `a webhooks statement failed (${err?.cause?.code ?? err?.code ?? 'no code'})` }, 'webhooks') };
    }
};

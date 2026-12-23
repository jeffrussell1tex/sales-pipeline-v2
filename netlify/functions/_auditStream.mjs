// _auditStream.mjs — deliver audit rows to an org's streaming destinations
// (state §0.87). Called after every audit_log insert (the four write sites);
// never throws — an audit write must never fail because a customer's endpoint
// did. Imports db, schema, crypto and the pure module; it must NOT import
// _lib.mjs (which imports this one).
import { randomUUID } from 'crypto';
import { db } from '../../db/index.js';
import { auditLog, auditStreamDestinations } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { decrypt } from './crypto.mjs';
import {
    auditPayloadOf, testPayloadOf, bodyFor, signBody, deliveryHeaders,
    nextDeliveryState, isDelivered,
} from './_auditPayload.mjs';
import { postOutbound } from './_outbound.mjs';
import { hostOf } from '../../src/utils/outboundUrl.js';
import { DELIVERY_TIMEOUT_MS, MAX_CONSECUTIVE_FAILURES, outboundDelivered, outboundSentence, outboundCounted } from '../../src/utils/outboundOutcome.js';

// ── per-org cache of the destinations, so an audited write adds no SELECT ────
// 30 s per instance, like the roster cache in _lib.mjs. The endpoint's invalidate reaches only its own instance, but
// every save's record drops the copy, and a save of many rows reads it again before each round after its first (state
// §0.406), so a removed, paused or re-pointed address is sent no later round; a
// delivery in flight across an edit records nothing on the edited row (its record names the address it was sent to);
// and the address is checked again at the send (state §0.345).
const CACHE_TTL_MS = 30_000;
const destCache = new Map();

export function invalidateAuditStream(orgId) {
    if (!orgId) { destCache.clear(); return; }
    destCache.delete(orgId);
}

async function destinationsOf(orgId) {
    const hit = destCache.get(orgId);
    if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.rows;
    const rows = await db.select().from(auditStreamDestinations)
        .where(eq(auditStreamDestinations.orgId, orgId));
    destCache.set(orgId, { rows, ts: Date.now() });
    if (destCache.size > 200) destCache.delete(destCache.keys().next().value);
    return rows;
}

// ── one attempt ──────────────────────────────────────────────────────────────

async function attempt(dest, payload, type) {
    const at = new Date();
    const secret = decrypt(dest.secret);
    if (!secret) return { status: 0, error: 'Secret unreadable (encryption key changed?) — rotate the secret', at };
    const body = bodyFor(payload, dest.fmt);
    const headers = deliveryHeaders({
        signature: signBody(secret, body), deliveryId: payload.delivery_id, sentAt: payload.sent_at, type, fmt: dest.fmt,
    });
    // The one sender (state §0.345): the stored address checked again, the address it connects to checked, no redirect
    // followed, 4 s in all, its ending in fixed words — never the network's own text.
    const sent = await postOutbound(dest.url, { headers, body });
    return { status: sent.outcome === 'answered' ? sent.status : 0, error: outboundDelivered(sent) ? null : outboundSentence(sent), counted: outboundCounted(sent), at };
}

// A failed statement's message lists its parameters, the address among them (it can hold a key): its code alone is logged.
const codeOf = (e) => e?.cause?.code ?? e?.code ?? '';

async function record(orgId, dest, patch, started = Date.now()) {
    // One paused already is not paused again: a failing test event of it is recorded as any other.
    const pausing = patch.paused && !dest.paused;
    let crossed = null;
    try {
        // A pause is written only over a destination not paused yet (state §0.416): of two deliveries that both count the tenth
        // failure, one says it.
        [crossed = null] = await db.update(auditStreamDestinations).set(patch)
            .where(and(eq(auditStreamDestinations.id, dest.id), eq(auditStreamDestinations.orgId, orgId), eq(auditStreamDestinations.url, dest.url),
                pausing ? eq(auditStreamDestinations.paused, false) : undefined))
            .returning({ id: auditStreamDestinations.id });
    } catch (e) {
        console.warn('audit-stream: could not record delivery state:', codeOf(e));
    }
    invalidateAuditStream(orgId);
    if (pausing && crossed) await sayPaused(orgId, dest, patch, started);
}

// The pause in the log itself, as a webhook subscription's is (state §0.347): the host and why, never the path or its key. Sent on to
// the org's other destinations while this save's time lasts — never to the paused one, whatever the next read says. Never throws.
async function sayPaused(orgId, dest, patch, started) {
    try {
        const [row] = await db.insert(auditLog).values({
            id: 'audit_' + randomUUID(), orgId, action: 'audit_stream.paused', entityType: 'audit_stream', entityId: dest.id,
            entityName: dest.name || hostOf(dest.url), detail: `${hostOf(dest.url)} · ${patch.lastError}`, userId: null, userName: null, timestamp: new Date(),
        }).returning();
        if (row && Date.now() - started + DELIVERY_TIMEOUT_MS <= STREAM_MS) await streamAudit(orgId, row, { started, except: dest.id });
    } catch (e) {
        console.warn('audit-stream: the pause was not recorded:', codeOf(e));
    }
}

// Several rows at once (state §0.406): a post each, as one row's — ten at a time, a round started only while it can end
// within STREAM_MS, so a save of many rows never outlasts the function. A dead destination costs one round of 4 s. A row the
// endpoint asked to have later (429) goes again after a second, while there is time.
export const STREAM_MS = 3 * DELIVERY_TIMEOUT_MS;
const BUSY_WAIT_MS = 1000;
const through = (r) => isDelivered(r.status);

async function deliverAll(orgId, dest, payloads, started) {
    const patch = {}, results = [];
    let left = payloads, up = false, wait = 0, off = false;
    while (left.length && !patch.paused && (!results.length || Date.now() - started + wait + DELIVERY_TIMEOUT_MS <= STREAM_MS)) {
        if (results.length) {
            if (wait) await new Promise((next) => setTimeout(next, wait));
            invalidateAuditStream(orgId);
            const now = (await destinationsOf(orgId).catch(() => [dest])).find((d) => d.id === dest.id);   // a failed read stops nothing
            off = !now || now.paused;
            if (off) break;
            if (now.url !== dest.url) return [...results, ...await deliverAll(orgId, now, left, started)];
        }
        const round = left.slice(0, MAX_CONSECUTIVE_FAILURES);
        const ended = await Promise.all(round.map((payload) => attempt(dest, payload, 'audit')));
        const busy = round.filter((_, i) => ended[i].status === 429);
        // Up — it answered one, or asked to slow down: ten sent at once are not ten in a row, so its round counts one failure at most.
        up ||= busy.length > 0 || ended.some(through);
        const lost = ended.filter((r) => !through(r));
        for (const r of [...ended.filter(through), ...(up ? lost.slice(-1) : lost)]) Object.assign(patch, nextDeliveryState({ ...dest, ...patch }, r));
        results.push(...ended);
        left = [...busy, ...left.slice(round.length)];
        wait = busy.length ? BUSY_WAIT_MS : 0;
    }
    if (left.length && !patch.paused && !off) patch.lastError = `${left.length} of ${payloads.length} events of one save were not sent — the time ran out`;
    await record(orgId, dest, patch, started);
    return results;
}

/**
 * Deliver an audit row, or the rows of one save, to every un-paused destination
 * of its org, in parallel, within STREAM_MS, recording how they ended. Returns
 * { attempted, delivered } — posts — for callers that want to know; never throws.
 */
export async function streamAudit(orgId, rows, { started = Date.now(), except = null } = {}) {
    try {
        const sending = [].concat(rows).filter(Boolean);
        if (!orgId || !sending.length) return { attempted: 0, delivered: 0 };
        const dests = (await destinationsOf(orgId)).filter(d => !d.paused && d.id !== except);
        if (!dests.length) return { attempted: 0, delivered: 0 };
        const payloads = sending.map((row) => auditPayloadOf(row, { deliveryId: randomUUID(), sentAt: new Date().toISOString() }));
        const settled = await Promise.allSettled(dests.map((dest) => deliverAll(orgId, dest, payloads, started)));
        const results = settled.flatMap((s) => s.value || []);
        return { attempted: results.length, delivered: results.filter((r) => isDelivered(r.status)).length };
    } catch (err) {
        console.warn('audit-stream: streamAudit error:', err?.message);
        return { attempted: 0, delivered: 0 };
    }
}

/** "Send test event": the same path as a real row, for one destination. Returns { ok, status, error }. */
export async function sendTestEvent(orgId, dest) {
    const payload = testPayloadOf(orgId, dest, { deliveryId: randomUUID(), sentAt: new Date().toISOString() });
    const result = await attempt(dest, payload, 'audit.test');
    await record(orgId, dest, nextDeliveryState(dest, result));
    const ok = isDelivered(result.status);
    return { ok, status: result.status, error: ok ? null : (result.error || outboundSentence({})) };
}

// _auditStream.mjs — deliver audit rows to an org's streaming destinations
// (state §0.87). Called after every audit_log insert (the four write sites);
// never throws — an audit write must never fail because a customer's endpoint
// did. Imports db, schema, crypto and the pure module; it must NOT import
// _lib.mjs (which imports this one).
import { randomUUID } from 'crypto';
import { db } from '../../db/index.js';
import { auditStreamDestinations } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { decrypt } from './crypto.mjs';
import {
    auditPayloadOf, testPayloadOf, bodyFor, signBody, deliveryHeaders,
    nextDeliveryState, isDelivered,
} from './_auditPayload.mjs';
import { postOutbound } from './_outbound.mjs';
import { outboundDelivered, outboundSentence, outboundCounted } from '../../src/utils/outboundOutcome.js';

// ── per-org cache of the destinations, so an audited write adds no SELECT ────
// 30 s per instance, like the roster cache in _lib.mjs. The endpoint's invalidate reaches only its own instance, but
// every delivery's record drops the copy, so a removed or re-pointed address is read again before the next send; a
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

async function record(orgId, dest, result) {
    const patch = nextDeliveryState(dest, result);
    try {
        await db.update(auditStreamDestinations).set(patch)
            .where(and(eq(auditStreamDestinations.id, dest.id), eq(auditStreamDestinations.orgId, orgId), eq(auditStreamDestinations.url, dest.url)));
    } catch (e) {
        console.warn('audit-stream: could not record delivery state:', e.message);
    }
    invalidateAuditStream(orgId);
    return patch;
}

/**
 * Deliver one audit row to every un-paused destination of its org, in
 * parallel, each with its own timeout, recording every attempt. Returns
 * { attempted, delivered } for callers that want to know; never throws.
 */
export async function streamAudit(orgId, row) {
    try {
        if (!orgId || !row) return { attempted: 0, delivered: 0 };
        const dests = (await destinationsOf(orgId)).filter(d => !d.paused);
        if (!dests.length) return { attempted: 0, delivered: 0 };
        const payload = auditPayloadOf(row, { deliveryId: randomUUID(), sentAt: new Date().toISOString() });
        const results = await Promise.allSettled(dests.map(async (dest) => {
            const result = await attempt(dest, payload, 'audit');
            await record(orgId, dest, result);
            return result;
        }));
        const delivered = results.filter(r => r.status === 'fulfilled' && isDelivered(r.value.status)).length;
        return { attempted: dests.length, delivered };
    } catch (err) {
        console.warn('audit-stream: streamAudit error:', err?.message);
        return { attempted: 0, delivered: 0 };
    }
}

/** "Send test event": the same path as a real row, for one destination. Returns { ok, status, error }. */
export async function sendTestEvent(orgId, dest) {
    const payload = testPayloadOf(orgId, dest, { deliveryId: randomUUID(), sentAt: new Date().toISOString() });
    const result = await attempt(dest, payload, 'audit.test');
    await record(orgId, dest, result);
    const ok = isDelivered(result.status);
    return { ok, status: result.status, error: ok ? null : (result.error || outboundSentence({})) };
}

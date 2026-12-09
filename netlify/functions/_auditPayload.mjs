// _auditPayload.mjs — the pure half of audit streaming (state §0.87).
//
// Everything here can be reached by `node --test` without a database: what a
// valid destination is, what a secret looks like, what gets sent, how it is
// signed, what the delivery state becomes after an attempt, and what the list
// shows. _auditStream.mjs (delivery) and audit-stream.mjs (the endpoint) are
// thin over these. The address rule is src/utils/outboundUrl.js's and the send is the one sender's
// (_outbound.mjs; state §0.345): this file holds no host rule of its own.
import { createHmac } from 'crypto';
import { checkDestination, sameDestination, hostOf } from '../../src/utils/outboundUrl.js';
import {
    DELIVERY_TIMEOUT_MS, MAX_CONSECUTIVE_FAILURES, deliveredStatus, outboundSentence, pausedWords,
} from '../../src/utils/outboundOutcome.js';

export { DELIVERY_TIMEOUT_MS, MAX_CONSECUTIVE_FAILURES };   // the one sender's whole deadline, and the pause (backup-runs.mjs counts its budgets from the first)
export const DEST_FORMATS = Object.freeze(['JSON', 'NDJSON']);
export const SIGNATURE_HEADER = 'X-Accelerep-Signature';
export const NAME_MAX = 120;

// ── destination validation ───────────────────────────────────────────────────

/**
 * { ok:true, value } or { ok:false, error }: a name of 1–120 characters, an address the one rule takes
 * (checkDestination: https, no user name or password, port 443 or 1024–65535, a public host), a format from
 * DEST_FORMATS (default JSON). With `held` (the stored row, a PUT): only what the body names is asked and returned —
 * a held address named again, in any spelling of it, is never asked (state §0.345; guide §18b125 rule 1).
 */
export function validateDestination(input = {}, held = null) {
    const src = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const asks = (k) => !held || (src[k] !== undefined && src[k] !== null);
    const value = {};
    if (asks('name')) {
        if (src.name !== undefined && src.name !== null && typeof src.name !== 'string') return { ok: false, error: 'Destination name must be text.' };
        const name = String(src.name ?? '').trim();
        if (!name) return { ok: false, error: 'Destination name is required.' };
        if (name.length > NAME_MAX) return { ok: false, error: `Destination name must be ${NAME_MAX} characters or fewer.` };
        value.name = name;
    }
    if (asks('url') && !(held && sameDestination(src.url, held.url))) {
        const url = checkDestination(src.url);
        if (!url.ok) return { ok: false, error: url.error };
        value.url = url.value;
    }
    if (asks('fmt')) {
        const fmt = src.fmt === undefined || src.fmt === null || src.fmt === '' ? 'JSON' : String(src.fmt).toUpperCase();
        if (!DEST_FORMATS.includes(fmt)) return { ok: false, error: `Format must be one of ${DEST_FORMATS.join(', ')}.` };
        value.fmt = fmt;
    }
    return { ok: true, value };
}

// ── what an audit row says of a destination: its host, never its path or query (a key can ride in either) ─────

export const destinationCreatedWords = (row) => `Destination ${hostOf(row?.url)} (${row?.fmt})`;
export const destinationRemovedWords = (row) => `Destination ${hostOf(row?.url)} removed`;
/** A PUT's audit words: every change it made, a move of the address beside a rotate or a pause. */
export function destinationChangeWords(existing, patch, data) {
    const parts = [];
    if (patch?.url !== undefined) {
        const was = hostOf(existing?.url);
        const now = hostOf(patch.url);
        parts.push(was === now ? `endpoint changed on ${now}` : `moved from ${was} to ${now}`);
    }
    if (patch?.name !== undefined && patch.name !== existing?.name) parts.push('renamed');
    if (patch?.fmt !== undefined && patch.fmt !== existing?.fmt) parts.push(`format ${patch.fmt}`);
    if (data?.paused !== undefined) parts.push(patch?.paused ? 'paused' : 'resumed');
    if (data?.rotateSecret) parts.push('secret rotated');
    return `Destination ${parts.length ? parts.join(', ') : 'edited'}`;
}

// ── secrets ──────────────────────────────────────────────────────────────────

export const SECRET_RE = /^ast_[0-9a-f]{48}$/;
/** 'ast_' + 48 hex. `randomHex` is injectable for tests; the default is Node's CSPRNG. */
export function newSecret(randomHex = (n) => cryptoRandomHex(n)) {
    return 'ast_' + randomHex(24);
}
function cryptoRandomHex(bytes) {
    // Lazy import keeps this module free of a top-level dependency on
    // crypto.randomBytes for callers that only need the pure helpers.
    return globalThis.crypto.getRandomValues(new Uint8Array(bytes)).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '');
}
export const secretHintOf = (secret) => String(secret || '').slice(-4);

// ── payloads and bodies ──────────────────────────────────────────────────────

/** One audit row as the customer receives it. Snake case, no internals. */
export function auditPayloadOf(row, { deliveryId, sentAt }) {
    return {
        type:        'audit',
        delivery_id: deliveryId,
        sent_at:     sentAt,
        id:          row?.id ?? null,
        org_id:      row?.orgId ?? null,
        action:      row?.action ?? null,
        entity_type: row?.entityType ?? null,
        entity_id:   row?.entityId ?? null,
        entity_name: row?.entityName ?? null,
        detail:      row?.detail ?? null,
        actor_id:    row?.userId ?? null,
        actor_name:  row?.userName ?? null,
        timestamp:   row?.timestamp instanceof Date ? row.timestamp.toISOString() : (row?.timestamp ?? null),
    };
}

/** The event "Send test event" delivers. The same headers and signature as a real row. */
export function testPayloadOf(orgId, dest, { deliveryId, sentAt }) {
    return {
        type:        'audit.test',
        delivery_id: deliveryId,
        sent_at:     sentAt,
        org_id:      orgId,
        destination: { id: dest?.id ?? null, name: dest?.name ?? null },
        message:     'Accelerep audit streaming test — if you can verify the signature on this request, real audit events will arrive the same way.',
    };
}

/** JSON, or one NDJSON line (the payload followed by a newline). */
export function bodyFor(payload, fmt) {
    const json = JSON.stringify(payload);
    return fmt === 'NDJSON' ? json + '\n' : json;
}

/** 'sha256=<hex>' — HMAC-SHA256 over the EXACT body bytes, keyed by the destination's secret. */
export function signBody(secret, body) {
    return 'sha256=' + createHmac('sha256', String(secret)).update(String(body), 'utf8').digest('hex');
}

export function deliveryHeaders({ signature, deliveryId, sentAt, type, fmt }) {
    return {
        'Content-Type':          fmt === 'NDJSON' ? 'application/x-ndjson' : 'application/json',
        [SIGNATURE_HEADER]:      signature,
        'X-Accelerep-Event':     type,
        'X-Accelerep-Delivery':  deliveryId,
        'X-Accelerep-Timestamp': sentAt,
        'User-Agent':            'Accelerep-AuditStream/1.0',
    };
}

// ── delivery state ───────────────────────────────────────────────────────────

export const isDelivered = deliveredStatus;   // 200–299 alone: the one rule's (src/utils/outboundOutcome.js)

/**
 * The column patch after one attempt. Success resets the failure count and
 * stamps delivery; a failure counts, and the tenth consecutive one pauses the
 * destination with the reason in lastError — a dead endpoint costs at most ten
 * slow writes. A failure of our own resolver (`counted: false`) is said and
 * never counted: a fault of ours never pauses a customer's endpoint (state
 * §0.345). `at` is the attempt instant (a Date).
 */
export function nextDeliveryState(dest, { status, error = null, at, counted = true }) {
    const attempt = at instanceof Date ? at : new Date(at);
    if (isDelivered(status)) {
        return {
            failures: 0, lastStatus: status, lastError: null, lastAttemptAt: attempt,
            lastDeliveredAt: attempt, deliveredCount: (dest?.deliveredCount || 0) + 1, updatedAt: attempt,
        };
    }
    const reason = error || outboundSentence(status ? { outcome: 'answered', status } : {});
    if (counted === false) return { failures: dest?.failures || 0, lastStatus: status ?? 0, lastError: reason, lastAttemptAt: attempt, updatedAt: attempt };
    const failures = (dest?.failures || 0) + 1;
    const pause = failures >= MAX_CONSECUTIVE_FAILURES;
    return {
        failures, lastStatus: status ?? 0,
        lastError: pause ? pausedWords(reason) : reason,
        lastAttemptAt: attempt, updatedAt: attempt,
        ...(pause ? { paused: true } : {}),
    };
}

// ── the list ─────────────────────────────────────────────────────────────────

export function statusOf(row) {
    if (!row) return 'Unknown';
    if (row.paused) return 'Paused';
    if (row.url && !checkDestination(row.url).ok) return 'Failing';   // a held address the rule refuses is never sent (state §0.345)
    if (row.lastAttemptAt && !isDelivered(row.lastStatus)) return 'Failing';
    if (row.lastDeliveredAt) return 'Active';
    return 'Never delivered';
}

/** What the client sees: never the secret, never the ciphertext. */
export function destinationView(row) {
    if (!row) return null;
    const { secret, ...rest } = row;
    return { ...rest, secretHint: row.secretHint || null, status: statusOf(row) };
}

// src/utils/webhookSubs.js — a webhook subscription's one rule (state §0.347; guide §18b177; OPEN_ITEMS §1 item 7.6,
// batch C): the events a subscription may name, what a save may write, and how a subscription stands. Read by the
// endpoint (netlify/functions/webhooks.mjs), its screen (Settings → Webhooks) and the Settings card's count — no copy.
// Pure: it imports only the address rule and the words of how a post ended.
import { checkDestination, sameDestination } from './outboundUrl.js';
import { outboundSentence, pausedWords, deliveredStatus, DELIVERY_TIMEOUT_MS, MAX_CONSECUTIVE_FAILURES } from './outboundOutcome.js';
import { charCount, COLUMN_MAX } from './columnFit.js';

/** Every event a subscription may name — the endpoint's check, the screen's boxes and the API page read this list. */
export const WEBHOOK_EVENTS = Object.freeze([
    'opportunity.created',
    'opportunity.stage_changed',
    'opportunity.won',
    'opportunity.lost',
    'lead.created',
    'lead.converted',
    'task.overdue',
    'task.completed',
    'spiff.claimed',
]);

const NAME_MAX = COLUMN_MAX['webhook_subscriptions.name'];
const refused = (error) => ({ ok: false, status: 400, error });
const named = (body, key) => body[key] !== undefined;

/** A request body as a save reads it: a plain object, else the words that refuse it. */
export function bodyRefusal(body) {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return 'The request body is not a JSON object.';
    return null;
}

/**
 * What a create (stored null) or an edit may write: { ok: true, value } — `value` holding only the fields the body names,
 * each as it is stored — or { ok: false, status: 400, error }. A field is named when it is not undefined; a null is named
 * and refused. A create names its name, address and events. An address named anew is the one rule's (checkDestination),
 * stored as it checked it; one the stored row holds (sameDestination) is never asked again and not written.
 */
export function subscriptionWriteOf(body, stored) {
    const shape = bodyRefusal(body);
    if (shape) return refused(shape);
    const create = stored == null;
    const value = {};
    if (create || named(body, 'name')) {
        if (typeof body.name !== 'string' || !body.name.trim()) return refused('Name is required.');
        const name = body.name.trim();
        if (charCount(name) > NAME_MAX) return refused(`Name can be at most ${NAME_MAX} characters.`);
        value.name = name;
    }
    if (create || named(body, 'targetUrl')) {
        const held = !create && sameDestination(body.targetUrl, stored.targetUrl);
        if (!held) {
            const checked = checkDestination(body.targetUrl);
            if (!checked.ok) return refused(checked.error);
            value.targetUrl = checked.value;
        }
    }
    if (create || named(body, 'eventTypes')) {
        const list = body.eventTypes;
        if (!Array.isArray(list) || list.length === 0) return refused('Select at least one event.');
        const unknown = list.filter((e) => typeof e !== 'string' || !WEBHOOK_EVENTS.includes(e));
        if (unknown.length) return refused(`Unknown event type(s): ${unknown.map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join(', ')}`);
        if (new Set(list).size !== list.length) return refused('An event is named twice.');
        value.eventTypes = [...list];
    }
    if (named(body, 'active')) {
        if (typeof body.active !== 'boolean') return refused('Active must be true or false.');
        if (!create) value.active = body.active;
    }
    return { ok: true, value };
}

// ── How a subscription stands ────────────────────────────────────────────────
export const FAILING_KINDS = Object.freeze(['refused', 'failing', 'paused-failing']);
export const REFUSED_REMEDY = 'Delete this endpoint and add it again with a public https address.';

export const RESUMED_WORDS = 'Resumed — it sends again with the next event.';
// The delivery terms the New endpoint window says, built from the sender's own numbers — no copy.
export const DELIVERY_TERMS = `One attempt per event; an answer outside 200–299, or none within ${DELIVERY_TIMEOUT_MS / 1000} seconds, is a failure, and ${MAX_CONSECUTIVE_FAILURES} in a row pause the endpoint until an Admin resumes it.`;

/**
 * How a subscription stands, by its stored row (the endpoint's view of it, `failures` as stored): { kind, label, reason }.
 * - refused — its address is one the rule refuses: never sent, whether or not it is paused (a resume would only refuse
 *   again — review fix, §0.347): the rule's words and the remedy that works.
 * - paused-failing — paused by its own failures (`pausedAt`, inactive): the stored pause words, said once.
 * - paused — paused by an Admin.
 * - failing — its last post was not delivered: the words stored; a row no post has recorded on since §0.347 (`failures`
 *   none) by its stored status alone.
 * - resumed — resumed since its last post failed (a count, no words): it sends again with the next event.
 * - active — its last post was delivered; never — never posted.
 */
export function subscriptionStatusOf(row) {
    if (!row || typeof row !== 'object') return { kind: 'never', label: 'Never fired', reason: null };
    const paused = row.active === false;
    const checked = checkDestination(row.targetUrl);
    if (!checked.ok) return { kind: 'refused', label: paused ? 'Paused' : 'Not sent', reason: `${checked.error} ${REFUSED_REMEDY}` };
    if (paused && row.pausedAt) {
        const words = typeof row.lastError === 'string' && row.lastError.trim() ? row.lastError.trim() : pausedWords('not recorded');
        return { kind: 'paused-failing', label: 'Paused', reason: `${words}. Resume to send again.` };
    }
    if (paused) return { kind: 'paused', label: 'Paused', reason: null };
    if (typeof row.lastError === 'string' && row.lastError.trim()) return { kind: 'failing', label: 'Failing', reason: row.lastError.trim() };
    if (row.lastFiredAt) {
        if (deliveredStatus(row.lastStatus)) return { kind: 'active', label: 'Active', reason: null };
        if (row.failures != null) return { kind: 'resumed', label: 'Active', reason: RESUMED_WORDS };
        // A row recorded before §0.347 holds its status alone: 0 was any post that threw.
        const said = Number.isInteger(row.lastStatus) && row.lastStatus > 0
            ? outboundSentence({ outcome: 'answered', status: row.lastStatus })
            : 'The last post was not answered';
        return { kind: 'failing', label: 'Failing', reason: said };
    }
    return { kind: 'never', label: 'Never fired', reason: null };
}

/** Whether a subscription counts as not delivering — the screen's callout and the Settings card's check. */
export const subscriptionFailing = (row) => FAILING_KINDS.includes(subscriptionStatusOf(row).kind);

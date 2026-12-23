// src/utils/webhookSubs.js — a webhook subscription's one rule (state §0.347; guide §18b177; OPEN_ITEMS §1 item 7.6,
// batch C): the events a subscription may name, what a save may write, and how a subscription stands. Read by the
// endpoint (netlify/functions/webhooks.mjs), its screen (Settings → Webhooks) and the Settings card's count — no copy.
// Pure: it imports only the address rule and the words of how a post ended.
import { checkDestination, sameDestination } from './outboundUrl.js';
import { outboundSentence, pausedWords, deliveredStatus, DELIVERY_TIMEOUT_MS, MAX_CONSECUTIVE_FAILURES } from './outboundOutcome.js';
import { charCount, COLUMN_MAX } from './columnFit.js';

/** Every event a subscription may name, each one the app sends (tests/webhook-subs.test.mjs) — the endpoint's check, the
 *  screen's boxes and the API page read this list. */
export const WEBHOOK_EVENTS = Object.freeze([
    'opportunity.created',
    'opportunity.stage_changed',
    'opportunity.won',
    'opportunity.lost',
    'lead.created',
    'lead.converted',
    'task.completed',
    'spiff.claimed',
]);

/** The most an organization can have (state §0.431; Jeff, 15 Dec, Q80: "A"). */
export const MAX_SUBSCRIPTIONS = 25;

const NAME_MAX = COLUMN_MAX['webhook_subscriptions.name'];
const refused = (error) => ({ ok: false, status: 400, error });
const named = (body, key) => body[key] !== undefined;
const eventsOf = (row) => (Array.isArray(row?.eventTypes) ? row.eventTypes.filter((e) => typeof e === 'string') : []);

/** A request body as a save reads it: a plain object, else the words that refuse it. */
export function bodyRefusal(body) {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return 'The request body is not a JSON object.';
    return null;
}

/**
 * What a create (stored null) or an edit may write: { ok: true, value } — `value` holding only the fields the body names,
 * each as it is stored — or { ok: false, status: 400, error }. A field is named when it is not undefined; a null is named
 * and refused. A create names its name, address and events. An address named anew is the one rule's (checkDestination),
 * stored as it checked it; one the stored row holds (sameDestination) is never asked again and not written. An event the
 * list no longer has is taken only of a row that holds it.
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
        const known = [...WEBHOOK_EVENTS, ...eventsOf(stored)];
        const unknown = list.filter((e) => typeof e !== 'string' || !known.includes(e));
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

// ── One address each, 25 in all, and an edit of one ──
/**
 * Why the org may not add an endpoint at this address, or move one (`selfId`) to it, over its rows as read — or null
 * (state §0.431; Jeff, 15 Dec, Q80: "A").
 */
export function subscriptionTaken(rows, targetUrl, selfId = null) {
    const twin = rows.find((r) => r.id !== selfId && sameDestination(targetUrl, r.targetUrl));
    if (twin) return { status: 409, code: 'taken', field: 'targetUrl', error: `“${twin.name}” already sends to this address. Edit that endpoint to change its events.` };
    if (selfId === null && rows.length >= MAX_SUBSCRIPTIONS) return { status: 409, code: 'limit', error: `Your organization already has ${rows.length} webhook endpoints, and ${MAX_SUBSCRIPTIONS} is the most it can have. Delete one you no longer use first.` };
    return null;
}

const EDITS = Object.freeze(['name', 'targetUrl', 'eventTypes']);
const sameEdit = { name: (a, b) => String(a ?? '').trim() === String(b ?? '').trim(), targetUrl: (a, b) => sameDestination(a, b), eventTypes: (a, b) => eventsOf({ eventTypes: a }).sort().join() === eventsOf({ eventTypes: b }).sort().join() };
/** What an edit sends: the fields that differ from the endpoint as the window opened, each beside what it was there (`from`). None: null. */
export function subscriptionEditBody(opened, now) {
    const changed = EDITS.filter((k) => !sameEdit[k](now[k], opened[k]));
    const of = (row) => Object.fromEntries(changed.map((k) => [k, row[k]]));
    return changed.length ? { id: opened.id, ...of(now), from: of(opened) } : null;
}
/** Whether a field the edit names was changed since its window opened: the stored one is neither what it was there nor what the edit asks. */
export const subscriptionMoved = (body, stored) => EDITS.some((k) => named(body, k) && Object.hasOwn(body.from, k)
    && !sameEdit[k](stored[k], body.from[k]) && !sameEdit[k](stored[k], body[k]));
export const SUBSCRIPTION_CHANGED = 'This endpoint was changed after you opened it, so nothing was saved. Close this window and open it again to see it as it is now.';

// ── How a subscription stands ────────────────────────────────────────────────
export const FAILING_KINDS = Object.freeze(['refused', 'failing', 'paused-failing']);
export const REFUSED_REMEDY = 'Edit this endpoint and give it a public https address.';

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

// activityOwner.js — who an activity is by, by app id (state §0.369; PLAN step 31; BRIEF item 14; guide §18b179).
//
// An activity's author was a name: each screen sent the member's display name as `author`, and the server resolved it
// to an owner by name (_lib.mjs stampOwnerId) — a name two members share refused, a name no member holds saved with no
// owner, and an edit naming another name moved the activity. Now the author is the member who logs it, by id: a create
// writes the caller's app id and roster name, never the body's text; a body naming another member's id is refused in
// words, nothing written; an edit never changes it (the body's author text is not read, an owner id naming another is
// refused); a delete's Undo keeps the owner it was stored with, by id in THIS org (restoreOwner.js, as a contact's).
//
// Pure: activities.mjs reads the caller and the member (resolveCaller, rosterUserById — this org only) and hands them in.

export const ACTIVITY_OWNER_WORDS = Object.freeze({
    notCaller: 'An activity is logged as the member who logs it — it cannot be logged for someone else. Nothing was saved.',
    moved: 'Who logged an activity cannot be changed. Nothing was saved.',
});

const idOf = (v) => (v == null ? null : typeof v === 'string' ? (v.trim() || null) : v);
const has = (o, k) => !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

/**
 * ask = { sent, stored, caller, restore, member }
 *   sent     the RAW body
 *   stored   the stored row read in this org (an edit), or null (a create)
 *   caller   { id, name } of the caller in this org (a create)
 *   restore  a delete's Undo; member: the roster row with the sent owner id in THIS org, or null
 * Answers { write: { ownerId, author } } (a create or a restore), { write: null } (an edit: the owner as stored), or
 * { refused: { status, field, error } }, nothing written.
 */
export function activityOwnerOf({ sent = {}, stored = null, caller = null, restore = false, member = null } = {}) {
    const sentId = has(sent, 'ownerId') ? idOf(sent.ownerId) : null;
    if (stored) {
        // An edit: the owner as stored. An owner id named that is not the stored one is refused, never moved.
        if (has(sent, 'ownerId') && sentId !== idOf(stored.ownerId)) return { refused: { status: 400, field: 'ownerId', error: ACTIVITY_OWNER_WORDS.moved } };
        return { write: null };
    }
    if (restore) {
        // The member it was stored with, by id, in this org (any status), their name with it; an id no member of this org
        // holds: none, and no name. One stored with no owner id keeps the label it was filed with.
        if (member?.id) return { write: { ownerId: member.id, author: member.name || null } };
        return { write: { ownerId: null, author: sentId ? null : (String(sent.author ?? '').trim() || null) } };
    }
    // A create: the caller, by id, with their roster name — an owner id naming anyone else refused.
    const me = idOf(caller?.id);
    if (sentId !== null && sentId !== me) return { refused: { status: 400, field: 'ownerId', error: ACTIVITY_OWNER_WORDS.notCaller } };
    return { write: { ownerId: me, author: me ? (caller?.name || null) : null } };
}

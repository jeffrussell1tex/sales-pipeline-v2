// dsrRules.js — what a GDPR request may be saved as (state §0.341 C6; Jeff, 8 Dec: "skipping a wider set of erased people
// (I will take your recomendation)"). One copy, read by export-dsr.mjs and by Settings → Data's screen, which refuses the
// same in words before it sends.
//
// A completed erasure is what a restore and every new backup leave the person out by (backupRestore.js erasedPlan): its
// Subject is read as ONE email address (emailAddresses.js subjectAddress), and once it is completed it stays as it is —
// its notes alone may change; it is never deleted; an Admin may reopen it, saying why (state §0.433; Jeff, 15 Dec, Q81:
// "A"). Marking it completed deletes nothing.
//
// Pure: no db, no fetch, no clock.
import { subjectAddress } from './emailAddresses.js';

export const DSR_TYPES = Object.freeze(['access', 'erasure']);
export const DSR_STATUSES = Object.freeze(['in-progress', 'completed']);
export const SUBJECT_MAX = 255;   // dsr_queue.subject varchar(255)

const shown = (v) => JSON.stringify(String(v ?? '').slice(0, 80));

/** An erasure's Subject refused in words (it names no single email address), else null. */
export function erasureSubjectRefusal(subject) {
    if (subjectAddress(subject)) return null;
    return `Subject: ${shown(subject)} — an erasure names one email address, like jane@example.com.`;
}

/** Whether a stored request is a completed erasure — the record a restore and every new backup leave its person out by. */
export const isCompletedErasure = (r) => !!r && r.type === 'erasure' && r.status === 'completed';

// Since §0.342 (Jeff, 8 Dec: "Every export") every export from Settings → Data leaves them out too.
export const ERASURE_DONE_WORDS = 'A completed erasure stays as it is until an Admin reopens it — a restore, every new backup and every export leave this person out by it.';
export const NEW_STATUS_WORDS = 'A new request starts in progress — mark it completed once it is done.';
export const TYPE_FIXED_WORDS = 'A request\'s type is set when it is made — make a new request for the other type.';
export const ALREADY_WORDS = 'Nothing to change — the request already reads so.';
export const STALE_WORDS = 'This request was changed since it was loaded — it is shown as it now stands. Make the change again if it still applies.';
// F1: what Mark complete does and does not do.
export const COMPLETE_DELETES_NOTHING = 'Marking it Completed records that it is done — it deletes nothing: delete the person\'s records yourself.';

/** Why a completed erasure is reopened: asked for, and kept in the audit log alone. { field, error }, or null. */
export const REASON_MAX = 500;
export function reopenRefusal(body) {
    const said = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!said) return { field: 'reason', error: 'Reason: type why it is being reopened.' };
    const n = [...said].length;
    return n > REASON_MAX ? { field: 'reason', error: `Reason: ${n} characters (the most is ${REASON_MAX}).` } : null;
}

/** A member of this workspace holds the address: the erasure is not marked completed. */
export const memberHoldsWords = (address) => `${address} is a member of this workspace — remove them first.`;

/** And the other way round (state §0.406; Jeff, 15 Dec, Q48: "A"): no member at an address a completed erasure covers. */
export const erasedMemberWords = (address) => `${address} is covered by a completed erasure request in Settings → Data, so no member can have it. Use a different email address, or reopen that request first.`;
export const ERASED_SIGN_IN_WORDS = 'Your email address is covered by a completed erasure request in this organization, so you cannot be added to it. Ask an Admin of the organization.';

/** The records here that still hold the address, once the erasure is completed (n > 0). */
export const stillHeldWords = (n) => `${n} record${n === 1 ? ' here still holds' : 's here still hold'} this address — every new backup and every export leave ${n === 1 ? 'it' : 'them'} out; delete ${n === 1 ? 'it' : 'them'} yourself.`;

/**
 * A save's named fields refused in words (C6-3), else null: { field, error }. `stored` is the request as read (a PUT), or
 * null (a create). A field the body does not name is never asked.
 */
export function dsrFieldRefusal(body, stored = null) {
    const b = body && typeof body === 'object' ? body : {};
    if ('type' in b || !stored) {
        if (!DSR_TYPES.includes(b.type)) return { field: 'type', error: 'type must be access or erasure' };
        if (stored && b.type !== stored.type) return { field: 'type', error: TYPE_FIXED_WORDS };
    }
    if ('status' in b || !stored) {
        if (!stored && b.status != null && b.status !== 'in-progress') return { field: 'status', error: NEW_STATUS_WORDS };
        if (stored && !DSR_STATUSES.includes(b.status)) return { field: 'status', error: 'status must be in-progress or completed' };
    }
    if ('subject' in b || !stored) {
        if (typeof b.subject !== 'string' || !b.subject.trim()) return { field: 'subject', error: 'subject is required' };
        if ([...b.subject].length > SUBJECT_MAX) return { field: 'subject', error: `subject is longer than ${SUBJECT_MAX} characters` };
    }
    if ('notes' in b && b.notes != null && typeof b.notes !== 'string') return { field: 'notes', error: 'notes must be text' };
    // An erasure's Subject, as it will stand after the save: one email address.
    const type = 'type' in b || !stored ? b.type : stored.type;
    const subject = 'subject' in b || !stored ? b.subject : stored.subject;
    // Asked as it moves into completed — never of a completed one sent its own status again, which is "already" (the
    // second review's A3: a Subject stored before §0.341 answered a 400 asking for an address it could then never take).
    if (type === 'erasure' && ('subject' in b || 'type' in b || !stored || ('status' in b && b.status === 'completed' && stored.status !== 'completed'))) {
        const why = erasureSubjectRefusal(subject);
        if (why) return { field: 'subject', error: why };
    }
    return null;
}

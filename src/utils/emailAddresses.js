// emailAddresses.js — reading email addresses out of text (state §0.341; Jeff, 8 Dec: "skipping a wider set of erased
// people (I will take your recomendation)").
//
// Two readers, for two jobs:
//   subjectAddress / fieldAddresses — the erasure rule's (backupRestore.js erasedPlan, export-dsr.mjs): an address is a
//     whole token, anchored, lowercased — never a substring. A GDPR erasure's Subject is ONE address: the whole of it, or
//     the inside of a trailing <…> after a display name alone; anything else is no address (counted and said by its
//     callers, never matched). An apostrophe, an accented letter and a host with no dot are addresses (o'brien@x.com,
//     josé@x.com, jane@intranet); a trailing dot, a second @, a list, a scheme other than mailto: are not.
//   emailAddressesIn — the inbound envelope's (_inboundText.mjs re-exports it; its one copy is here): every address-like
//     run in a raw header value. It CUTS what its class does not hold (o'brien@x.com reads as brien@x.com) — so a logged
//     email's To and Cc hold the cut form, and the erasure rule matches that form there alone (erasedPlan's cut form).
//
// Pure: no db, no fetch, no clock.

// A character an address part never holds: space, @, the list and bracket marks, a quote, a colon (a scheme left on).
const PART = '[^\\s@<>",;():\\[\\]]+';
const ADDRESS = new RegExp(`^${PART}@${PART}$`);
const MAILTO = /^mailto:/i;
// The text before a trailing <…>: a display name alone — nothing an address or a list holds — or one quoted name.
const NAME_ONLY = /^[^@,;<>":]*$/;
const QUOTED_NAME = /^\s*"[^"]*"\s*$/;

/** One token as an address: trimmed, mailto: off, anchored, no trailing dot — lowercased, else null. */
export function addressOf(text) {
    if (typeof text !== 'string') return null;
    const t = text.trim().replace(MAILTO, '').trim();
    if (!ADDRESS.test(t) || t.endsWith('.')) return null;
    return t.toLowerCase();
}

/** An erasure's Subject as its one address (lowercased), or null when it names none or more than one. */
export function subjectAddress(subject) {
    if (typeof subject !== 'string') return null;
    const s = subject.trim().replace(MAILTO, '').trim();
    const m = /^([^<]*)<([^<>]*)>$/.exec(s);
    if (!m) return addressOf(s);
    if (!NAME_ONLY.test(m[1]) && !QUOTED_NAME.test(m[1])) return null;
    return addressOf(m[2]);
}

/**
 * Every whole address a stored value holds, lowercased: a string split at spaces and list or bracket marks, each token
 * read by addressOf; a list (or a list stored as JSON text) entry by entry; an object entry by its text fields.
 * @returns {Set<string>}
 */
export function fieldAddresses(value) {
    const out = new Set();
    const visit = (v, depth) => {
        if (typeof v === 'string') {
            for (const tok of v.split(/[\s,;<>"()[\]]+/)) { const a = addressOf(tok); if (a) out.add(a); }
            return;
        }
        if (depth > 2 || !v || typeof v !== 'object') return;
        for (const x of Array.isArray(v) ? v : Object.values(v)) visit(x, depth + 1);
    };
    visit(value, 0);
    return out;
}

/** Every email address in a raw header value — display names, angle brackets and commas tolerated — lower-cased. */
export const emailAddressesIn = (s) =>
    (String(s || '').match(/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/gi) || []).map(a => a.toLowerCase());

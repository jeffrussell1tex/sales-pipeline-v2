// src/utils/leadConversion.js — a lead's first conversion and its converted date (state §0.343; Jeff, 8 Dec: "File all,
// fix re-convert now", "Close it now"). Pure: read by netlify/functions/leads.mjs and the tests.
//
// lead.converted — the webhook and the rules — fires on a lead's first conversion only: the save whose stored row is not
// Converted and holds no converted date, its conversion claimed in the write's own batch. The date is the server's —
// stamped on that save, held in the write's own SQL, never cleared or moved; a body may name only the stored one.
export const CONVERTED_AT_WORDS = "A lead's converted date is set by the server when the lead is first converted, so a create or save may not name it.";
const has = (o, k) => o != null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const dayOrNone = (v) => (v == null || (typeof v === 'string' && v.trim() === '') ? null : v);
/** A body's convertedAt: { error, field } when refused, else null. `stored` is the row for a save, null for a create.
 *  Taken: absent; none when none is stored; the stored value named again (held, never asked again). */
export function convertedAtRefused(body, stored) {
    if (!has(body, 'convertedAt')) return null;
    const named = dayOrNone(body.convertedAt);
    if (named === null && dayOrNone(stored?.convertedAt) === null) return null;
    if (stored && named === dayOrNone(stored.convertedAt)) return null;
    return { error: CONVERTED_AT_WORDS, field: 'convertedAt' };
}
/** The lead's first conversion: the row written is Converted; the stored one was not, and holds no converted date. */
export function firstConversion(stored, written) {
    return !!stored && !!written && written.status === 'Converted' && stored.status !== 'Converted' && dayOrNone(stored.convertedAt) === null;
}

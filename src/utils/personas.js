// personas.js — a contact's buyer persona, read one way (state §0.443; guide §18b153). Pure.
//
// The contact panel stores the persona's name, Reports its id: the panel, the merge window and the Contacts export each read
// the stored word alone, so a persona set in Reports read "champion" or "p_1734…" on the contact, and one persona held both
// ways was a conflict in a merge. The value stored is never rewritten: this is how it is drawn.
import { heldWords } from './heldWords.js';

const LISTED = 'not in your personas';
// An older settings row holds plain names (BuyerPersonasDetail.jsx reads them so).
const listOf = (personas) => (Array.isArray(personas) ? personas : []).map((p) => (typeof p === 'string' ? { name: p } : p)).filter((p) => p && typeof p === 'object');
// An id the Buyer personas page makes: no word of anyone's, so never drawn.
const madeId = (v) => /^p_\d+$/.test(v);

/** The org's persona a stored value names, by its id, else by its name; none, null. */
export function personaOf(value, personas) {
    const v = String(value ?? '');
    if (!v) return null;
    const list = listOf(personas);
    return list.find((p) => p.id === v) || list.find((p) => p.name === v) || null;
}

/** The persona as text to type over or to export: its name, a typed one as it stands; '' for none. */
export function personaNamed(value, personas) {
    const v = String(value ?? ''), held = personaOf(v, personas);
    if (held) return String(held.name || '');
    return madeId(v) ? heldWords('A persona', LISTED) : v;
}

/** The persona as read beside others: its name, one the org's list lacks said so; '' for none. A workspace that saved no list
 *  has none to be off: the value as it stands. */
export function personaWords(value, personas) {
    const v = String(value ?? '');
    return !v || !listOf(personas).length || personaOf(v, personas) || madeId(v) ? personaNamed(v, personas) : heldWords(v, LISTED);
}

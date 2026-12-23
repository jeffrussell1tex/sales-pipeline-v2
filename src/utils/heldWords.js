// src/utils/heldWords.js
//
// The words for a value a record holds that the list it was picked from lacks now (state §0.443, guide §18b153; Jeff, 2 Dec:
// "X (not in your …)"): "NAM West (not in your territories)", "Retired (not a vehicle status)". One place, for a select's held
// option (HeldSelect.jsx) and for a label beside it, so one value never reads two ways. An id is never drawn bare: what
// nothing can name is a plain noun — "A vehicle (not in your vehicles)".
export const heldWords = (label, held) => `${label} (${held})`;
/** A Dispatch list's entry by its stored id: an id Settings made is no word of anyone's, so `noun`; an older word as it stands. */
export const heldEntry = (id, noun) => (/^(sk|cert|cat|jt)_/.test(String(id)) ? noun : heldShown(id));
/** A stored value as text: a settings row from an older write can hold anything. */
export const heldShown = (v) => (['string', 'number', 'boolean'].includes(typeof v) ? String(v) : 'A value that is no text');

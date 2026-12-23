// src/utils/blockTypes.js
//
// A time-off block's type (state §0.322; OPEN_ITEMS "Left by §0.321" (a) and (c)). One rule for the list an org's
// blocks are typed by, the server's and the screens' alike, and for the ids a type an Admin adds is given.
//   - the list: what the org saved (settings.extra.dispatchBlockTypes) — an empty list is no types — else the app's
//     defaults (bt_pto, bt_sick, ...), as the settings GET answers it: a key never saved, one held as null and an org
//     with no settings row all read the defaults.
//   - a block's type is an entry of that list, by its id (netlify/functions/_links.mjs, kind 'blockType'): a create
//     names one, an edit naming one anew names one of the list's; a type the block holds is never asked again (a type
//     removed from the list since stands — every reader says so in one label, blockTypeLabel, state §0.443).
//   - an id fits its column: dispatch_schedule_blocks.block_type is varchar(30) (db/schema.ts; read on the shared
//     database, 2 Dec). A type an Admin adds was given 'bt_' + a whole UUID — 39 characters — and time off on it was
//     refused by the database. Its id is now 'bt_' and 12 hex digits; a settings save naming a longer id anew is
//     refused (blockTypeIdsRefused), one the list holds never asked again.
import { DEFAULT_SETTINGS } from './settingsDefaults.js';
import { heldWords } from './heldWords.js';

export const BLOCK_TYPE_ID_MAX = 30;

// The org's time-off types, as the settings GET answers them: the saved list, else the defaults.
// A value that is no list, stored before the save asked for one (state §0.410), reads as none saved: the screens .map it.
export const blockTypesOf = (extra) => (extra && typeof extra === 'object' && Array.isArray(extra.dispatchBlockTypes) && extra.dispatchBlockTypes) || DEFAULT_SETTINGS.dispatchBlockTypes;

// A block's reason, for its readers: its type's name; none, or a type with no name, is "Time off"; a type the org's list has
// lost since says so — five readers called it "Time off" and two "Unlisted type" (state §0.443). `list`: the org's types.
const typeIn = (list, id) => (list || []).find((t) => t?.id === id);
export const blockTypeLabel = (list, id) => (!id || typeIn(list, id) ? typeIn(list, id)?.name || 'Time off' : heldWords('Time off', 'not in your time-off types'));
/** The same inside a sentence's brackets: "Ann is out (PTO) that day." */
export const blockTypeInWords = (list, id) => (!id || typeIn(list, id) ? typeIn(list, id)?.name || 'time off' : 'a type not in your time-off types');

// The ids a list of types holds: an entry that is an object whose id is text, not empty.
const idsOf = (list) => new Set((Array.isArray(list) ? list : []).filter((t) => t && typeof t === 'object' && typeof t.id === 'string' && t.id !== '').map((t) => t.id));

// A new type's id: 'bt_' and 12 hex digits of a UUID — 15 characters — none the list holds. uuid is handed in by tests.
export function newBlockTypeId(list, uuid = () => crypto.randomUUID()) {
    const held = idsOf(list);
    let id = '';
    for (let i = 0; i < 8; i++) {
        id = 'bt_' + String(uuid()).replace(/-/g, '').slice(0, 12);
        if (!held.has(id)) return id;
    }
    return id;
}

export const blockTypeIdTooLong = `A time-off type's id is at most ${BLOCK_TYPE_ID_MAX} characters.`;

// A block naming a type whose id its column cannot hold (the review): the settings PUT refuses such an id named anew, but a
// backup restore lands a file's list as it was — one made before short ids still names one. Refused in words at the block's
// write, never the database's 500; the Admin removes the type and adds it again.
export const blockTypeTooLong = (v) => typeof v === 'string' && v.length > BLOCK_TYPE_ID_MAX;
export const blockTypeUnstorable = 'That time-off type cannot be stored: its id is too long. An Admin removes it and adds it again in Settings → Dispatch → Time off & availability.';

// A settings save's time-off types (state §0.322): { status: 400, error, field } when an entry names an id anew — one the
// stored list does not hold — longer than the column takes; else null. A save that does not name the list asks nothing.
export function blockTypeIdsRefused(data, storedExtra) {
    if (!data || typeof data !== 'object' || !('dispatchBlockTypes' in data) || !Array.isArray(data.dispatchBlockTypes)) return null;
    const held = idsOf(storedExtra && typeof storedExtra === 'object' ? storedExtra.dispatchBlockTypes : null);
    const long = data.dispatchBlockTypes.some((t) => t && typeof t === 'object' && typeof t.id === 'string' && !held.has(t.id) && t.id.length > BLOCK_TYPE_ID_MAX);
    return long ? { status: 400, error: blockTypeIdTooLong, field: 'dispatchBlockTypes' } : null;
}

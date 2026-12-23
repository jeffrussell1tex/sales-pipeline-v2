// src/utils/restoredDeal.js — a deal as a backup restore lands it (state §0.435; guide §18b248). Pure.
//
// A restore takes a file as it stands, and a file is not always one the app wrote. Its histories and its score were read by
// shape already (dealHistory.js restoredHistories). What the deals endpoint refuses of anyone else's is read here by the same
// rules: a probability is none or a whole number from 0 to 100 (one of 45.5 lost its deal, refused by the column; one of 900
// was stored and weighed so); a forecast category is one of the four; a team note reads as a note. What does not is left out —
// the deal lands without it, and the restore says so.
import { isMemberId, isText, keptEntries, restoredHistories } from './dealHistory.js';
import { probabilityOf } from './dealProbability.js';
import { categoryToStore } from './stages.js';

// A team note as the server writes one (dealNotes.js): its id and its words; who and when where it holds them.
export function isNoteEntry(n) {
    if (!n || typeof n !== 'object' || Array.isArray(n)) return false;
    if (!isText(n.id) || !n.id.trim() || typeof n.text !== 'string' || !n.text.trim()) return false;
    if (typeof (n.author ?? '') !== 'string' || !isMemberId(n.authorId ?? null)) return false;   // a name of any length: the server stores the member's whole
    return (n.timestamp == null || typeof n.timestamp === 'string') && (n.mentions == null || Array.isArray(n.mentions));
}

// { row, left } — the deal to land, and whether anything of the three was left out of it.
function readDeal(row) {
    const out = { ...row };
    let left = false;
    if ('probability' in out) {
        const p = probabilityOf(out.probability);
        if (p.refused) left = true;
        out.probability = p.refused ? null : p.value;
    }
    if ('forecastCategory' in out) {
        const c = categoryToStore(out.forecastCategory);
        if (!('value' in c)) left = true;
        out.forecastCategory = c.value ?? null;
    }
    if ('comments' in out) {
        const held = out.comments == null ? [] : keptEntries(out.comments, () => true);
        const kept = (held || []).filter(isNoteEntry);
        if (!held || kept.length < held.length) left = true;
        out.comments = kept;
    }
    return { row: out, left };
}

export const restoredDeal = (row) => (row && typeof row === 'object' ? readDeal(restoredHistories(row)).row : row);
export const dealLeftOut = (row) => !!row && typeof row === 'object' && readDeal(row).left;
export const dealsLeftOutWords = (n) => `${n} restored deal${n === 1 ? '' : 's'} held a probability, a forecast category or a team note this app cannot read — ${n === 1 ? 'it was' : 'each was'} left out, and the deal restored without it.`;

// recordChoices.js — an account, a contact or a deal by name, and what tells two of one name apart (state §0.363): the rows of
// Activity History's pickers and of a report's record filter, and the words of that filter, its description and its saved
// name (reportQuery.js) — one rule, so a picker and what it saved never call a record two things. Pure: no React, no db.
import { unarchived, parentLabel, dealText, dealSubline } from './pickLink.js';
import { contactName } from './taskLinks.js';

const listOf = (v) => (Array.isArray(v) ? v : []);
const NAMES = {
    account: (a) => String(a.name ?? ''),
    contact: contactName,
    deal:    (o) => dealText(o) || 'Untitled deal',
};
/** What a record is called, by its kind: 'account', 'contact' or 'deal' — with no space around it: "Shell " reads as "Shell" on a screen. */
export const recordName = (kind, record) => NAMES[kind](record).trim();

/**
 * Records as a picker's rows, by name: { id, name, sub } — `sub` what tells two of a name apart (pickLink.js: an account's
 * parent, a contact's title and company, a deal's account and stage), else its place among them — by id, so the place is the
 * same whatever order the list came in. `accounts`: the list an account's parent is read from.
 */
export function recordChoices(kind, records, accounts = []) {
    const byId = new Map(kind === 'account' ? listOf(accounts).filter(Boolean).map((a) => [a.id, a]) : []);
    const subOf = {
        account: (a) => parentLabel(a, byId.get(a.parentAccountId)),
        contact: (c) => [c.title, c.company].filter(Boolean).join(' · '),
        deal:    dealSubline,
    }[kind];
    const rows = listOf(records).map((r) => ({ id: String(r.id), name: recordName(kind, r), sub: subOf(r) }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.sub.localeCompare(b.sub) || (a.id < b.id ? -1 : 1));
    const like = (r) => `${r.name.toLowerCase()}\n${r.sub.toLowerCase()}`;
    const count = new Map(), at = new Map();
    for (const r of rows) count.set(like(r), (count.get(like(r)) || 0) + 1);
    return rows.map((r) => {
        const k = like(r), n = count.get(k);
        if (n < 2) return r;
        at.set(k, (at.get(k) || 0) + 1);
        return { ...r, sub: `${r.sub ? `${r.sub} · ` : ''}${at.get(k)} of ${n} of this name` };
    });
}

/** Of those rows, the ones another shares a name with: id → what tells it apart (for a screen that draws a name alone). */
export function twinSubs(choices) {
    const count = new Map();
    for (const r of choices) count.set(r.name.toLowerCase(), (count.get(r.name.toLowerCase()) || 0) + 1);
    return new Map(choices.filter((r) => count.get(r.name.toLowerCase()) > 1 && r.sub).map((r) => [r.id, r.sub]));
}

/** One record's words: its name, and what tells it apart only where a live one of `records` shares the name — "Acme (site of Shell)". */
export function recordWords(kind, record, records, accounts) {
    const name = recordName(kind, record), key = name.toLowerCase();
    const twins = unarchived(records).filter((r) => recordName(kind, r).toLowerCase() === key);
    const sub = twinSubs(recordChoices(kind, twins, accounts)).get(String(record.id));
    return sub ? `${name} (${sub})` : name;
}

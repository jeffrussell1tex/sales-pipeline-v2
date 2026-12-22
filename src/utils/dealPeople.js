// src/utils/dealPeople.js — who is on a deal, one change at a time (state §0.364; guide §18b119).
//
// Reports' "Contacts on this deal" sent the deal's whole contact list from the copy it had loaded, its text rebuilt from
// the names the viewer's list resolves: a second change undid the first, a colleague's change since was undone, titles and
// the names the viewer does not hold were lost. Now an add and a remove are each one operation — { op: 'add', contactIds },
// { op: 'remove', contactId }, or { op: 'remove', name } for a person the deal's text alone names — applied to the people as
// stored: the ids and the text move together, and the text is written back in line with the ids, so a viewer who holds none
// of the contacts reads each under their own name.
//
// Pure: the server (opportunities.mjs) and the screen (an answer that proved nothing) run the same rule.
import { NO_NAME, closedEntry, contactIndex, dealCommittee, entryNamesWhole, listedContacts, personLabel } from './dealEngagement.js';

export const PEOPLE_WORDS = Object.freeze({
    shape:  'A change to a deal\'s contacts must say what it does: add or remove.',
    alone:  'A change to a deal\'s contacts is saved on its own.',
    busy:   'The deal\'s contacts changed while saving. Try again.',
    linked: 'That name belongs to a contact linked to this deal. Take the linked contact off instead.',
});

const isId = (v) => typeof v === 'string' && !!v.trim();
const listOf = (v) => (Array.isArray(v) ? v : []);

// The operation a request body names, checked for its shape — or { error }.
export function peopleOpOf(raw) {
    const ids = listOf(raw?.contactIds);
    if (raw?.op === 'add' && ids.length && ids.every(isId)) return { op: 'add', contactIds: [...new Set(ids)] };
    if (raw?.op === 'remove' && isId(raw.contactId) && !('name' in raw)) return { op: 'remove', contactId: raw.contactId };
    if (raw?.op === 'remove' && isId(raw.name) && !('contactId' in raw)) return { op: 'remove', name: raw.name };
    return { error: PEOPLE_WORDS.shape };
}

/** The remove a person drawn (dealCommittee's row) is taken off by: their id, or — named by the text alone — the entry as the text writes it. */
export const removeOpOf = (p) => (p.rawIds.length
    ? { op: 'remove', contactId: p.id }
    : { op: 'remove', name: p.raws[0] });

/** Whether the deal's text still holds the entry a remove by name asked for — one it would not take off is a linked contact's. */
export const stillNames = (stored, op) => !!op.name && listedContacts(stored?.contacts).some((t) => t.raw === op.name);

/**
 * One checked operation applied to the deal's people as stored: { contactIds, contacts } to write, or null when it
 * changes nothing (already on the deal, already off it). directory: the org's contacts, merged-away ones too — a contact
 * merged into another is the one it was merged into, and a remove takes off every id and name the person stands for. A
 * remove by name takes off a person no id accounts for, and never an id. A contact marked `unread` is one the caller may
 * not read (the server's mark): not put on the deal — { unread: true } — and never named in the text by this change.
 *
 * The text written: everyone linked, in the ids' order, each by their entry as stored that names them whole (as it stands:
 * one deleted since — their own id the directory lacks, though a record merged into them remains — one that may not be
 * read, one none of whose records has a name), or their name now when they had none, or NO_NAME (a contact with no
 * name; one deleted since, whom the text does not name); then the names no id accounts for. One id for each person, at
 * least one entry for each id: the two are as long as each other only when they line up. All but a remove read every comma name
 * the directory holds whole: "Sam Low, Jr." the text alone names is his one entry, never a piece of it "Sam Low"'s.
 */
export function applyPeopleOp(stored, op, directory) {
    // { op: 'named', contactId, gone, label } is the server's own, never a request's (peopleOpOf): that person and the one
    // merged into them (gone), either on the deal by id, are one from here on — one id, one entry, the label — where the
    // first of the two stood. { op: 'apart', contactId, ids, back: [{ id, label }] } is the server's too, a merge's Undo
    // (state §0.391): the person kept, on the deal by id, is those of the two the deal held before, each under their label,
    // everyone linked in the ids' order as it was.
    const ix = contactIndex(directory);
    const people = dealCommittee(stored, ix, [], op.op === 'remove' ? [] : ix.list);
    const onIt = (id) => people.find((p) => p.id === ix.survivor(id) || p.rawIds.includes(id));
    const unread = (id) => ix.list.some((c) => c.unread && ix.survivor(c.id) === id);
    if (op.op === 'named') {
        const theirs = people.filter((p) => [op.contactId, op.gone].includes(p.id)), one = theirs.find((p) => p.rawIds.length);
        if (!one) return null;
        for (const p of theirs) if (p !== one) people.splice(people.indexOf(p), 1);
        Object.assign(one, { rawIds: [op.contactId], label: op.label || NO_NAME });
    } else if (op.op === 'apart') {
        const one = people.find((p) => p.id === op.contactId && p.rawIds.length);
        if (!one) return null;
        people.splice(people.indexOf(one), 1, ...op.back.map((b) => ({ id: b.id, rawIds: [b.id], raws: [], label: b.label })));
        const place = (p) => (p.rawIds.length ? op.ids.indexOf(p.rawIds[0]) : op.ids.length);
        people.sort((a, b) => place(a) - place(b));
    } else if (op.op === 'remove') {
        const p = op.name ? people.find((r) => !r.rawIds.length && r.raws.includes(op.name)) : onIt(op.contactId);
        if (!p || (!op.name && !p.rawIds.length)) return null;
        people.splice(people.indexOf(p), 1);
    } else {
        const fresh = [...new Set(op.contactIds.map(ix.survivor))].filter((id) => !onIt(id)?.rawIds.length);
        if (!fresh.length) return null;
        if (fresh.some(unread)) return { unread: true };
        for (const id of fresh) {
            const named = onIt(id);   // by the text alone: their entry goes with them
            if (named) people.splice(people.indexOf(named), 1);
            people.push({ ...dealCommittee({ contactIds: [id] }, ix, [])[0], raws: named?.raws || [] });
        }
    }
    const linked = people.filter((p) => p.rawIds.length);
    // As it stands: one deleted since (their own id gone — a record merged into them is not them), or one the caller may not read.
    const asStored = (p) => !ix.byId.has(p.id) || unread(p.id);
    const whole = (raw, p) => {   // by any record of theirs, one merged into them too; none of them named, the text's entry is theirs
        const records = ix.list.filter((c) => ix.survivor(c.id) === p.id);
        return asStored(p) || !records.some((c) => listedContacts(`${c.firstName || ''} ${c.lastName || ''}`).length)
            || records.some((c) => entryNamesWhole(raw, c));
    };
    const entry = (p) => p.label || p.raws.find((raw) => raw !== NO_NAME && whole(raw, p))
        || (listedContacts(p.name).length && !asStored(p) ? personLabel(p) : NO_NAME);
    return {
        contactIds: linked.map((p) => (p.rawIds.length > 1 ? p.id : p.rawIds[0])),
        contacts: [...linked.map(entry), ...people.filter((p) => !p.rawIds.length).flatMap((p) => p.raws)].map(closedEntry).join(', ') || null,
    };
}

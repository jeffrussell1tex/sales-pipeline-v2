// quoteRecipient.js — who a quote emailed with no billing email goes to (state §0.314; OPEN_ITEMS §4.6, "Left by
// §0.298" (c)). Pure: the server hands the org's contacts it read, and the ones of them the caller may read.
//
// quote-email.mjs took the first name in the deal's contacts TEXT and mailed the first contact of that name over the
// whole org's contacts — no order, no owner, never the deal's link: a rep's request mailed, and its answer and the
// audit row named, a contact their lists withhold.
import { dealCommittee } from './dealEngagement.js';
import { emailOrNull } from './orgIdentity.js';

// The contacts a caller may read, as the contacts GET reads them (contacts.mjs; src/utils/roles.js crmReadScope):
// 'all' every one; 'own' their own and the unassigned, by owner id — a caller with no row (null) reads the unassigned
// alone, as the GET; 'none', or a scope not known, none. (rows, scope, callerId) => rows.
export function contactsReadable(rows, scope, callerId) {
    const list = Array.isArray(rows) ? rows : [];
    if (scope === 'all') return list;
    if (scope === 'own') return list.filter((r) => !r.ownerId || r.ownerId === callerId);
    return [];
}

// The recipient: the deal's primary contact by the Quotes tab's rule — its people (dealCommittee: its contactIds first,
// then a name no id accounts for, the ONE contact of the whole name or none), the first with a name — run over the org's
// LIVE contacts rather than the caller's list, so, unlike the screen, a link still naming a merged-away contact is not
// followed to its survivor, and a name two contacts of the org share is no one's even where the caller reads only one;
// then that person must be one the caller may read, live, with an address that reaches someone. Else none: never the
// next person, never a namesake, and the send's no-recipient 422 tells a withheld contact apart from none by nothing. A
// merged-away contact is no recipient — a link still naming one (merge.mjs moves a deal's links; a save racing the merge
// can keep it) nor a name only it has (§0.210). (deal, orgContacts, readable) => { email, name } | null.
export function quoteRecipientOf(deal, orgContacts, readable) {
    const live = (Array.isArray(orgContacts) ? orgContacts : []).filter((c) => c.mergeArchived !== true);
    const person = dealCommittee(deal, live, []).find((p) => p.name);
    const row = person?.id ? (Array.isArray(readable) ? readable : []).find((c) => c.id === person.id && c.mergeArchived !== true) : null;
    const email = row ? emailOrNull(row.email) : null;
    if (!email) return null;
    return { email, name: `${row.firstName || ''} ${row.lastName || ''}`.trim() };
}

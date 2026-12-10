// contactDeals.js — a contact's deals: the open deals that name the contact
// (state §0.176). One definition for every place that counts or lists them — the
// Contacts tab's badge, the contact rail, the delete check.
//
// WHY THIS IS ITS OWN MODULE
// --------------------------
// Each place had its own rule. The badge counted closed deals too and the rail
// listed open ones only, so a contact with one open deal and one Closed Lost
// showed "2 opps" and listed one (Jeff, 6 Oct: "All I want showing are active
// deals - not closed"). By name the badge matched "First Last (role)" in any
// case, the rail only an exact "First Last", and the delete check any name
// that began with the contact's — a deal naming "Grace Kimball" blocked
// deleting "Grace Kim".
//
// A deal names a contact by its id (contactIds) or — saved before ids — by its
// legacy contacts text: comma-separated names, each "First Last" or
// "First Last (role)", in any case.

// The closed set the contact rail, the account rail and both delete checks
// used: any case, and bare 'won' / 'lost' as well. The server stores a deal's
// stage as sent, so the set is kept as it was, not narrowed.
const CLOSED = new Set(['closed won', 'closed lost', 'won', 'lost']);

/** A deal is open unless its stage is in the closed set. */
export const isOpenDeal = (o) => !CLOSED.has(String(o?.stage || '').trim().toLowerCase());

const fullName = (c) => `${c?.firstName || ''} ${c?.lastName || ''}`.trim().toLowerCase();

/** A deal's legacy contacts text, entry by entry as written — trimmed, none empty: the one split of it. */
export const legacyContactNames = (o) => (typeof o?.contacts === 'string' ? o.contacts.split(',').map((s) => s.trim()).filter(Boolean) : []);

/**
 * Whether one legacy entry names the person whose full name, lower case, is `name`: the name, or the name and a
 * "(role)" after it, in any case — never a prefix. Also the erasure plan's reading (backupRestore.js erasedPlan, §0.341).
 */
export const legacyEntryNames = (entry, name) => {
    if (!name) return false;
    const n = String(entry ?? '').trim().toLowerCase();
    return n === name || n.startsWith(name + ' (');
};

/** Whether a deal names the contact — by id, or by name in its legacy text. Never by a prefix. */
export const dealNamesContact = (o, contact) => {
    if (!o || !contact) return false;
    if (contact.id && Array.isArray(o.contactIds) && o.contactIds.includes(contact.id)) return true;
    // No text, or a nameless contact, names nothing: legacyContactNames reads none from what is not text, and
    // legacyEntryNames refuses an empty name — the one rule of it (a second check here decided nothing; scoped harness, 9 Dec).
    return legacyContactNames(o).some((n) => legacyEntryNames(n, fullName(contact)));
};

/** The contact's open deals, each once. */
export const activeDealsOf = (contact, opportunities) =>
    contact ? (opportunities || []).filter((o) => isOpenDeal(o) && dealNamesContact(o, contact)) : [];

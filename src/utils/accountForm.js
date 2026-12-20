// accountForm.js — what an edit on the account rail sends (state §0.379; guide §18b193; Jeff, 15 Dec, Q9: "A" — "Send only
// what changed"). Pure. The server lays a save over the account as stored, so a field left out keeps what is stored there.
//
// Until §0.379 the rail sent every field from the copy it opened on: a Phone change put back the name, the notes and the
// industry another member had saved since — a name put back even renamed every deal and contact of the account again.

// The form as the rail opens on an account (or a new one), and the three boxes typed apart from it — one seed for the open
// and for Discard: Discard reseeded the Vertical box from the vertical alone, and a save after it wiped a stored industry.
export function accountSeedOf(src, empty = {}) {
    const s = src || {};
    return {
        form: { ...empty, ...s },
        verticalSearch: s.verticalMarket || s.industry || '',
        repSearch: s.assignedRep || '',
        territorySearch: s.assignedTerritory || '',
    };
}

// The data a Save hands the hook: the form, the boxes typed apart from it, and the fields a save fills (industry is the
// Vertical box too, as the rail has always saved it).
export function accountSaveOf(form, { verticalSearch = '', repSearch = '', territorySearch = '' } = {}) {
    const f = form || {};
    return {
        ...f,
        verticalMarket: verticalSearch,
        industry: verticalSearch,
        assignedRep: repSearch,
        assignedTerritory: territorySearch,
        doNotContact: f.doNotContact === true,
        customerTypes: f.customerTypes || [],
        accountSegment: f.accountSegment || '',
    };
}

// Decided elsewhere, never judged here: the id (a PUT names it), the parent (resolveLink: a field nobody touched sends
// none), the tier (the hook works it out on a move, the server keeps the stored one otherwise — left out, a move's tier
// would be dropped with it), and the owner keys (ownerSaveOf).
const NOT_HERE = new Set(['id', 'parentAccountId', 'accountTier', 'ownerId', 'accountOwner', 'fromOwnerId']);
const read = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''));

// The fields of a save that hold what the rail opened with — what an edit leaves out.
export const untouchedAccountFields = (opened, saving) => Object.keys(saving || {}).filter((k) => !NOT_HERE.has(k) && read(saving[k]) === read(opened?.[k]));

// An edit whose account is no longer in the member's list (deleted, merged into another and gone, or given to another
// member): never sent — a create of its old id was answered "already stored" and read as saved, or made it again.
export const ACCOUNT_GONE_SAVE_WORDS = 'Not saved — this account is no longer in your list (it may have been deleted, or given to another member). Copy anything you typed before you close.';
// A rail on an account the list does not hold — a sub-account's Back to a parent the member cannot open, or one gone since.
export const ACCOUNT_GONE_WORDS = "This account isn't in your list — it may have been deleted, or it belongs to another member.";

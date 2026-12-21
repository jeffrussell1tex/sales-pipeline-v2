// dealHolds.js — the open deal that keeps an account from being deleted (state §0.383; OPEN_ITEMS §4.2
// "Account delete guard reads a deal with no accountId by name").
//
// One rule for the screen (useAccounts.js handleDeleteAccounts) and the server (_openDeals.mjs
// openDealOfAccount). A deal linked by its account id holds that account — the id as it stands: a link to an
// account merged away is not followed here (the server reads only the deals linked to the account itself; a
// merge moves its deals' links). A deal with no account id holds the account accountForDeal finds for it
// (pickLink.js, state §0.214): the ONE live account whose name reads as the deal's (case, spacing and
// punctuation aside), or the one live account a name only merged-away accounts have leads to — never either of
// two live accounts of one name. Before, both read the name by exact equality and every account of it was held:
// an open deal named after two accounts kept both from being deleted, while the Accounts tab's own rows
// (accountStandings, state §0.339; Jeff, 7 Dec: "Neither twin") gave it to neither. Deleting one twin leaves the
// other the one account of the name, which the deal then holds.
//
// Cost (the review, 21 Dec): a name is resolved only for a deal whose name could lead to the account — its own
// name or one merged into it (resolveLink reads only records whose searchKey is the text's) — so a press reads
// each deal's name once, never every deal against every account for every ticked row.
import { isOpenDeal } from './stageOrder.js';
import { accountForDeal, survivorOf, isMergeArchived, unarchived } from './pickLink.js';
import { searchKey } from './searchMatch.js';

const idOf = (id) => (id == null ? '' : String(id));
const arr = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
// The key resolveLink reads a typed name by (its text trimmed) and a record's name by.
const typedKey = (s) => searchKey(String(s ?? '').trim());
const nameKey = (s) => searchKey(String(s ?? ''));

/** Whether this deal, open or not, stands on the account: by its account id, else by accountForDeal over the org's accounts. */
export function dealHoldsAccount(deal, account, accounts) {
    if (!deal || !account) return false;
    const linked = idOf(deal.accountId);
    if (linked) return linked === idOf(account.id);
    const on = accountForDeal(deal, accounts);
    return !!on && idOf(on.id) === idOf(account.id);
}

// Each live account's id → the names of the records merged into it (a chain followed to its end, survivorOf).
function mergedNamesOf(list) {
    const out = new Map();
    for (const r of list) {
        if (!isMergeArchived(r)) continue;
        const s = survivorOf(r, list);
        const k = nameKey(r.name);
        if (!s || !k) continue;
        const id = idOf(s.id);
        if (!out.has(id)) out.set(id, new Set());
        out.get(id).add(k);
    }
    return out;
}

// The open deals, each with the key of its name when it has no id.
const openOf = (deals) => arr(deals).filter(isOpenDeal).map((o) => ({ o, key: idOf(o.accountId) ? '' : typedKey(o.account) }));

function holdingIn(account, open, list, merged) {
    const keys = new Set([nameKey(account.name), ...(merged.get(idOf(account.id)) || [])]);
    keys.delete('');
    const hit = open.find(({ o, key }) => (idOf(o.accountId) ? idOf(o.accountId) === idOf(account.id) : keys.has(key) && dealHoldsAccount(o, account, list)));
    return hit ? hit.o : null;
}

/** The first open deal that keeps the account, or null. `accounts` is every account of the org, merged-away ones too. */
export function openDealHolding(account, deals, accounts) {
    if (!account) return null;
    const list = arr(accounts);
    return holdingIn(account, openOf(deals), list, mergedNamesOf(list));
}

/**
 * A press of several accounts, judged in the order it sends them (useAccounts.js deletes one at a time): each against the
 * accounts left once those going before it are gone — two twins of a deal's name, the first goes and the second is then
 * the one account of the name, which the deal keeps, as the server will answer. { kept: [{ a, deal }], going: [a] }.
 */
export function keptInOrder(wanted, deals, accounts) {
    let list = arr(accounts);
    const open = openOf(deals);
    const merged = mergedNamesOf(list);   // a chain runs through merged-away rows, none of which a delete takes: its end is the same
    const kept = [];
    const going = [];
    for (const a of arr(wanted)) {
        const deal = holdingIn(a, open, list, merged);
        if (deal) kept.push({ a, deal });
        else {
            going.push(a);
            list = list.filter((r) => idOf(r.id) !== idOf(a.id));
        }
    }
    return { kept, going };
}

/**
 * The org-wide clear (every account goes): the first open deal linked to any of them by id, or with no id naming any of
 * them — live or merged away, twins too — as resolveLink reads a name (case, spacing and punctuation aside), or null.
 */
export function openDealOfEvery(accounts, deals) {
    const list = arr(accounts);
    const ids = new Set(list.map((a) => idOf(a.id)));
    const keys = new Set(list.map((a) => nameKey(a.name)));
    keys.delete('');
    const hit = openOf(deals).find(({ o, key }) => (idOf(o.accountId) ? ids.has(idOf(o.accountId)) : keys.has(key)));
    return hit ? hit.o : null;
}

/**
 * The deals a delete lets go only because the account has a twin (state §0.383; the review: two deletes at once of both
 * twins each saw the other standing): each open deal with no id whose name reads as two or more live accounts, this one
 * among them — or, where no live account has it, whose merged-away namesakes lead to two or more, this one among them —
 * with the others it rests on as read ({ id, name } — the name where it was read by name, null where by a merge). The
 * delete's batch holds them (_openDeals.mjs tiesStill): one of the others still standing so, else nothing is deleted.
 */
export function tiesOf(account, deals, accounts) {
    if (!account) return [];
    const list = arr(accounts);
    const live = unarchived(list);
    const self = idOf(account.id);
    const out = [];
    for (const { o, key } of openOf(deals)) {
        if (idOf(o.accountId) || !key) continue;
        const named = live.filter((r) => nameKey(r.name) === key);
        if (named.length) {
            if (named.length > 1 && named.some((r) => idOf(r.id) === self))
                out.push({ deal: o, others: named.filter((r) => idOf(r.id) !== self).map((r) => ({ id: idOf(r.id), name: String(r.name ?? '') })) });
            continue;
        }
        const ends = new Map(list.filter((r) => isMergeArchived(r) && nameKey(r.name) === key).map((r) => survivorOf(r, list)).filter(Boolean).map((s) => [idOf(s.id), s]));
        if (ends.size > 1 && ends.has(self)) out.push({ deal: o, others: [...ends.keys()].filter((id) => id !== self).map((id) => ({ id, name: null })) });
    }
    return out;
}

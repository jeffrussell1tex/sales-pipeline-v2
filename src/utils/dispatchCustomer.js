// src/utils/dispatchCustomer.js
//
// A pick is saved as the record picked — Dispatch's customer (state §0.214; batch 2 of OPEN_ITEMS §1 item 1;
// guide §18b91 rule 1, "One match saves, two refuse"). Dispatch found a customer by taking the FIRST of a name:
// a won deal's job placeholder found its account with `a.id === o.accountId || a.name === o.account` in one
// find, so a same-named account earlier in the list beat the deal's own id, and its customer the same way;
// quote -> job took the first customer of the deal's account name from an unordered read, even for a deal whose
// account id named another account; New Job saved a typed name as a NEW customer, though a customer of that
// name stood in the list. Every one of them now reads this one rule (Jeff, 28 Oct: "Refuse, name both",
// "Open, ask to pick", "Refuse it"):
//
//   1. A deal stands on its account: by its link (one merged away: the account it was merged into, where the list
//      holds it; an id the list does not hold — deleted since, or outside a rep's list — as the id itself), or, for
//      a deal with no account id, the ONE live account of its name (pickLink.js accountForDeal). The screen and the
//      server both work it out here, from the accounts they hold, so the placeholder and quote -> job reach one
//      answer — but for a rep's list, which may lack a twin of the name (OPEN_ITEMS §4.4).
//   2. Its customer is the one customer linked to that account by id. Two or more linked: none is chosen, and the
//      answer names them (`many`). None linked: the one customer of the deal's account name (searchKey: case,
//      spacing and punctuation ignored) linked to no account — one linked to another account is that account's
//      (UKG's twin "Shell - Port Allen", a unit and a site). The deal's account name is the account's own and the text
//      the deal holds, either one — but the text not where another live account has it: a customer of that name is that
//      account's (state §0.444). Two or more: `many`. None: `none`, with the account a made customer links to.
//      A rep's list can lack an account, so a screen may read otherwise than the server: the server's answer decides.
//   3. A deal on no account (no id, and no live account or two of its name) reads its account name as a typed name
//      is read (rule 4).
//   4. A name typed in New Job: the one customer whose name reads as it — or that stands for the ONE live account
//      of the name, under its own name; else that account, when no customer stands for it yet; two or more of
//      either, or two live accounts of the name and no customer of it: refused. A name only an account merged
//      into another has: refused (state §0.209). No record of the name: a new customer, as before.
//
// Pure — no React, no DOM: netlify/functions/quote-to-job.mjs reads it on the server, DispatchTab.jsx on the
// screen. tests/dispatch-customer.test.mjs runs it on made-up twins.
import { searchKey } from './searchMatch.js';
import { resolveLink, unarchived, linkRefusal, accountForDeal, survivorOf } from './pickLink.js';

const idOf = (id) => (id == null ? '' : String(id));
const listOf = (rows) => (Array.isArray(rows) ? rows.filter(Boolean) : []);
// The customers a refusal names, in one order whatever order they were read in (quote -> job's read is unordered):
// by number, then name, then id.
const byNumber = (rows) => [...rows].sort((a, b) => String(a.customerNumber ?? '').localeCompare(String(b.customerNumber ?? ''))
    || String(a.name ?? '').localeCompare(String(b.name ?? '')) || idOf(a.id).localeCompare(idOf(b.id)));

// customerForDeal(customers, deal, accounts) — deal: a deal row ({ accountId, account }); accounts: the accounts
// the caller holds, merge-archived ones included. Returns { how: 'account' | 'name', customer, accountId },
// { how: 'none', accountId } — accountId the account the deal stands on ('' for none), which a customer made for
// it links to — or { refusal: 'many', by: 'account' | 'name', of, noAccount, text, matches } (of: 'account' when two
// live accounts of the deal's name, and no customer of it, are what it names; noAccount for a deal on no account;
// mergedAccount, with the account's name, for a deal on one merged into an account that is gone), or
// resolveLink's { refusal: 'merged', … } for a deal on no account whose name only merged-away accounts have.
export function customerForDeal(customers, deal, accounts) {
    const list = listOf(customers);
    const text = String(deal?.account ?? '').trim();
    const account = accountForDeal(deal, accounts);
    const accountId = idOf(account?.id) || idOf(deal?.accountId);
    if (accountId) {
        const linked = list.filter((c) => idOf(c.accountId) === accountId);
        if (linked.length === 1) return { how: 'account', customer: linked[0], accountId };
        if (linked.length > 1) return { refusal: 'many', by: 'account', text, matches: byNumber(linked) };
        // None linked: a customer linked to no account stands for it by the account's own name or the text the deal holds
        // (a merged-away name's survivor; an account renamed or shortened on the deal: a second customer was made beside
        // the one of its name). The text only where no live account has it: another's is that one's customer, and the
        // deal's own is read by its name. A deal whose own account is gone has its text alone, as one on no account does.
        const textKey = searchKey(text);
        const taken = !!account && unarchived(accounts).some((a) => searchKey(a.name || '') === textKey);
        const keys = new Set([taken ? '' : textKey, searchKey(account?.name || '')].filter(Boolean));
        const named = list.filter((c) => keys.has(searchKey(c.name || '')) && !idOf(c.accountId));
        if (named.length === 1) return { how: 'name', customer: named[0], accountId };
        // A deal on an account the caller does not hold (deleted since) is on no account: quote -> job's words say to link
        // the deal, never to link a customer to an account that is gone (the ninth review). One merged away, its survivor
        // gone, is on an account still: the words name it.
        if (named.length > 1) {
            const gone = account ? null : listOf(accounts).find((a) => idOf(a.id) === accountId);
            const why = account ? {} : gone ? { mergedAccount: true, mergedName: String(gone.name ?? '').trim() } : { noAccount: true };
            return { refusal: 'many', by: 'name', text, matches: byNumber(named), ...why };
        }
        return { how: 'none', accountId };
    }
    // On no account: its name read as a typed name is (rule 3).
    const t = customerForText(text, list, accounts);
    if (t.how === 'customer') return { how: 'name', customer: t.customer, accountId: '' };
    if (t.refusal === 'many') return { refusal: 'many', by: 'name', of: t.of, noAccount: true, text, matches: t.matches };
    // A name only accounts merged into others have — into more than one, or a chain that leads nowhere (one survivor
    // is the account branch): refused, as New Job's field refuses it (state §0.209) — never a customer of that name.
    if (t.refusal === 'merged') return t;
    return { how: 'none', accountId: '' };
}

// customerForText(text, customers, accounts) — rule 4, New Job's Customer field and its Save. Returns
// { how: 'customer', customer }, { how: 'account', account }, { how: 'create' }, { how: 'empty' }, or a refusal:
// { refusal: 'many', of: 'customer' | 'account', text, matches }, or resolveLink's { refusal: 'merged', … }.
export function customerForText(text, customers, accounts) {
    const typed = String(text ?? '').trim();
    if (typed === '') return { how: 'empty' };
    const key = searchKey(typed);
    // Only punctuation: no record's name reads as it — a new customer, as the field has always offered.
    if (key === '') return { how: 'create' };
    const list = listOf(customers);
    const live = unarchived(accounts);
    const reads = (r) => searchKey(r?.name || '') === key;
    // The customers of the name, and the customer that stands for the ONE live account of the name — each once.
    // With two live accounts of the name (twins), a customer of another name linked to one of them stands for that
    // twin alone, never for the name.
    const namedLive = live.filter(reads);
    const standsFor = (c) => namedLive.length === 1 && idOf(c.accountId) !== '' && idOf(c.accountId) === idOf(namedLive[0].id);
    const found = list.filter((c) => reads(c) || standsFor(c));
    if (found.length === 1) return { how: 'customer', customer: found[0] };
    if (found.length > 1) return { refusal: 'many', of: 'customer', text: typed, matches: byNumber(found) };
    // No customer of the name: two live accounts of it refuse; the one, when no customer stands for it yet.
    if (namedLive.length > 1) return { refusal: 'many', of: 'account', text: typed, matches: namedLive };
    const linked = new Set(list.map((c) => idOf(c.accountId)).filter(Boolean));
    if (namedLive.length === 1 && !linked.has(idOf(namedLive[0].id))) return { how: 'account', account: namedLive[0] };
    // A name only an account merged into another has makes no customer (state §0.209): the account picker's words.
    const r = resolveLink({ text: typed, records: listOf(accounts) });
    if (r.refusal === 'merged') return r;
    return { how: 'create' };
}

// A customer as a refusal names it: “Acme” (CUST-0003).
export function customerLabel(c) {
    const name = `“${String(c?.name ?? '').trim()}”`;
    return c?.customerNumber ? `${name} (${c.customerNumber})` : name;
}

const MAX_NAMED = 5;
const named = (matches) => {
    const list = listOf(matches);
    const shown = list.slice(0, MAX_NAMED).map(customerLabel).join(', ');
    return list.length > MAX_NAMED ? `${shown} and ${list.length - MAX_NAMED} more` : shown;
};

// The names a refusal by name says its customers have: each name of theirs once (searchKey), the deal's own spelling
// where it is one of them — rule 2 reads the deal's text and its account's own name, so they can be named after either
// (the seventh review: "named “Acme”" for two customers named "Acme Holdings").
const namesOf = (result) => {
    const typedKey = searchKey(result.text);
    const byKey = new Map();
    for (const c of listOf(result.matches)) {
        const k = searchKey(c.name || '');
        if (!byKey.has(k)) byKey.set(k, k === typedKey ? String(result.text ?? '').trim() : String(c.name ?? '').trim());
    }
    return byKey.size ? [...byKey.values()] : [String(result.text ?? '').trim()];
};

// What New Job says, and what quote -> job answers, for a deal two or more customers stand for (rule 1 or 2):
// each customer named by its number. `where`: 'screen' (New Job — pick from the list) or 'server' (quote -> job —
// what to change before converting again).
export function dealCustomerRefusal(result, where = 'screen') {
    if (result?.refusal === 'merged') {
        const why = linkRefusal(result);
        return where === 'server' ? `${why} Link the deal to its account, then create the job again.` : why;
    }
    if (!result || result.refusal !== 'many') return '';
    const head = result.by === 'account'
        ? `More than one dispatch customer is linked to this deal's account — ${named(result.matches)}.`
        : `More than one dispatch customer is named ${namesOf(result).map((t) => `“${t}”`).join(' or ')} — ${named(result.matches)}.`;
    if (result.of === 'account') {
        const twins = `More than one CRM account is named “${result.text}”, and the deal is linked to none of them.`;
        return where === 'server'
            ? `${twins} Link the deal to its account, then create the job again.`
            : `${twins} Pick the customer from the list.`;
    }
    if (where === 'server' && result.mergedAccount) {
        return `${head} The deal's account “${result.mergedName}” was merged into an account that is no longer here: link the deal to its account, or rename one of these customers under Dispatch → Customers, then create the job again.`;
    }
    if (where === 'server' && result.noAccount) {
        return `${head} The deal is linked to no account: link it to its account, or rename one of these customers under Dispatch → Customers, then create the job again.`;
    }
    if (where === 'server') {
        return result.by === 'account'
            ? `${head} Unlink the wrong one under Dispatch → Customers, then create the job again.`
            : `${head} Link the right one to the deal's account under Dispatch → Customers, then create the job again.`;
    }
    return `${head} Pick the one you mean from the list.`;
}

// What New Job's Customer field says under it, and its Save refuses with, for a typed name rule 4 refuses. Two
// customers are named by their numbers, and said to be named so only when each one is: a customer that stands for
// the account of the name, under a name of its own, is linked to it (the browser check, 28 Oct — "TEST Undo North"
// and "TEST Undo South" under "TEST Undo, Inc." read as named “TEST Undo, Inc.”).
export function typedCustomerRefusal(result) {
    if (!result || !result.refusal) return '';
    if (result.refusal === 'many' && result.of === 'customer') {
        const key = searchKey(result.text);
        const head = listOf(result.matches).every((c) => searchKey(c.name || '') === key)
            ? `More than one dispatch customer is named “${result.text}”`
            : `More than one dispatch customer is named “${result.text}” or linked to the CRM account of that name`;
        return `${head} — ${named(result.matches)}. Pick the one you mean from the list — each row names its number and account.`;
    }
    if (result.refusal === 'many') {
        return `More than one CRM account is named “${result.text}”. Pick the one you mean from the list — each row names its parent.`;
    }
    return linkRefusal(result);
}

// refusalLeads(result, customers, accounts) — what New Job's list leads with under a refusal, so every record its
// words name is a row (the browser check, 28 Oct, and the five reviews of its fix): { customerIds, accountIds } —
// - two customers (a typed name's, or a deal's by its account or its name): those customers;
// - two twin accounts of the name (no customer of it): the twins, and the customers linked to them — a twin a
//   customer of another name holds is out of "not yet in Dispatch", and found only by that customer;
// - a name only accounts merged into another have: the account it was merged into, and its customers ("pick X");
// - anything else: none.
// The ids of records the lists hold, the matches' order kept, each once.
export function refusalLeads(result, customers, accounts) {
    const none = { customerIds: [], accountIds: [] };
    if (!result || !result.refusal) return none;
    const list = listOf(customers);
    // The customers that stand for those accounts, as New Job's list counts an account in Dispatch: linked to one by
    // id, or linked to no account and of one's name (searchKey — rule 2). By id alone, a survivor in Dispatch through
    // an unlinked customer of its name was in neither group, and the list never opened (the sixth review).
    const standFor = (accts) => {
        const ids = new Set(accts.map((a) => idOf(a.id)));
        const keys = new Set(accts.map((a) => searchKey(a.name || '')).filter(Boolean));
        return list.filter((c) => ids.has(idOf(c.accountId)) || (!idOf(c.accountId) && keys.has(searchKey(c.name || '')))).map((c) => idOf(c.id));
    };
    const leadOf = (accts) => ({ customerIds: standFor(accts), accountIds: [...new Set(accts.map((a) => idOf(a.id)))] });
    if (result.refusal === 'many' && result.of !== 'account') return { customerIds: [...new Set(listOf(result.matches).map((c) => idOf(c.id)))], accountIds: [] };
    if (result.refusal === 'many') return leadOf(listOf(result.matches));
    if (result.refusal === 'merged') return leadOf(listOf(result.matches).map((r) => survivorOf(r, listOf(accounts))).filter(Boolean));
    return none;
}

// The server's refusal of a second customer for one CRM account (Jeff, 28 Oct: "Refuse it"): a business with
// several sites under one account keeps one customer and a service location for each.
export function accountInDispatch(c) {
    return `That CRM account is already in Dispatch as ${customerLabel(c)} — add this site to it as a service location instead.`;
}

// ── One customer for one CRM account, made impossible to break (state §0.318; OPEN_ITEMS §4.4 — Jeff, 1 Dec: "Block
// duplicate customers"). The database's unique index (dispatch_customers_org_account_uq, on org and account where an
// account is set and not blank — db/apply-dispatch-customer-account.mjs) stands under every write; each write that
// would break it says so in words, never a 500.

// A blank account is no link: stored as none (the index leaves a blank out, as it does none).
export const accountLinkOf = (value) => (value === '' ? null : value);

// A merge that would leave the survivor more than one customer — the customers on the two accounts, as read before the
// merge — is refused, naming them; null when one or none stands on them.
export function mergeCustomerRefusal(archName, survName, customers) {
    if (!Array.isArray(customers) || customers.length < 2) return null;
    const into = String(survName ?? '').trim();
    const labels = [...customers]
        .sort((a, b) => String(a.customerNumber ?? '').localeCompare(String(b.customerNumber ?? '')) || String(a.name ?? '').localeCompare(String(b.name ?? '')))
        .map(customerLabel).join(', ');
    return `Merging “${String(archName ?? '').trim()}” into “${into}” would give “${into}” ${customers.length} Dispatch customers — ${labels} — and a CRM account has one. Unlink all but one under Dispatch → Customers (turn Dispatch on in Settings first if it is off), then merge again.`;
}
// The customer a merge moves whose own name is not the name kept (searchKey) — { name, customerNumber }, or null: a merge
// renames no customer, and says so (state §0.444; Jeff, Q95 A). customers: those on the two accounts, as read before it.
export function customerMovedOf(customers, archivedId, keptName) {
    const c = listOf(customers).find((x) => idOf(x.accountId) === idOf(archivedId) && searchKey(x.name || '') !== searchKey(keptName || ''));
    return c ? { name: c.name, customerNumber: c.customerNumber ?? null } : null;
}
export const customerMovedWords = (customer) => (customer ? `Its Dispatch customer ${customerLabel(customer)} moved too and keeps its own name.` : '');
// A customer linked to either account between the merge's read and its write: the index refused the batch, nothing written.
export const MERGE_CUSTOMER_CHANGED = 'A Dispatch customer was linked to one of these accounts while the merge was being made — a CRM account has one. Re-open and review again.';
// A merge's Undo that would put a customer back on the account merged away while another stands for it (only a backup
// restore can put one there): nothing written.
export const undoCustomerRefusal = (archName) => `A Dispatch customer now stands for “${String(archName ?? '').trim()}”, the account merged away — a CRM account has one. Unlink it under Dispatch → Customers (turn Dispatch on in Settings first if it is off), then undo the merge again.`;
// quote -> job making a customer for an account another press gave one between its read and its write: nothing written.
export const JOB_CUSTOMER_RACE = "A Dispatch customer was just made for this deal's account — nothing was written. Create the job again to use it.";

// A backup restore's customers (rows of the file) over this org's customers now (held: { id, accountId, customerNumber })
// and this org's account ids (orgAccountIds): a file customer on an account of this org another customer stands for —
// held here, or kept by an earlier row of the file — lands with no account; its id is handed back (unlinkedIds), counted
// once the insert wrote it. A blank account lands as none. Left as the file has it, and claiming no account: a row whose
// id this org holds, or whose number it holds (the insert leaves either as it is — the review: a row it skips took the
// account from a later one). A row naming no account of this org — a stray link — lands with none, its id handed back
// (strayIds) to be counted with the restore's cleared links: cleared after the insert, the index skipped it over another
// stray of the same id here (link-ids.itest's restore); it claims no account (the review: another org's account id
// claimed by a stray link here unlinked the file's own, saying another customer stood for it).
export function restoredCustomerLinks(rows, held, orgAccountIds) {
    const ours = orgAccountIds instanceof Set ? orgAccountIds : new Set(orgAccountIds || []);
    const holder = new Map();
    for (const c of held || []) { const a = accountLinkOf(c?.accountId); if (a) holder.set(a, c.id); }   // a stray held here is never asked: a file row naming no account of this org is cleared first
    const heldIds = new Set((held || []).map((c) => c?.id));
    const heldNumbers = new Set((held || []).map((c) => c?.customerNumber).filter((n) => n != null && n !== ''));
    const unlinkedIds = [], strayIds = [];
    const out = (rows || []).map((r) => {
        if (!r || typeof r !== 'object' || heldIds.has(r.id)) return r;
        if (r.customerNumber != null && r.customerNumber !== '' && heldNumbers.has(r.customerNumber)) return r;
        const a = accountLinkOf(r.accountId);
        if (!a) return r.accountId === '' ? { ...r, accountId: null } : r;
        if (!ours.has(a)) { strayIds.push(r.id); return { ...r, accountId: null }; }
        const by = holder.get(a);
        if (by !== undefined && by !== r.id) { unlinkedIds.push(r.id); return { ...r, accountId: null }; }
        holder.set(a, r.id);
        return r;
    });
    return { rows: out, unlinked: unlinkedIds.length, unlinkedIds, strayIds };
}
export const restoredUnlinkedWords = (n) => `${n} Dispatch customer${n === 1 ? '' : 's'} restored without ${n === 1 ? 'its' : 'their'} CRM account — another customer stands for it, and a CRM account has one.`;

// ── A job for a won deal two customers stand for names one of them (state §0.319; OPEN_ITEMS §4.4 — Jeff, 1 Dec:
// "Check job saves on the server", "Pick one of them"). quote -> job refuses such a deal outright (it chooses the
// customer itself); a job saved by hand — New Job, its server — names its customer, and saves only naming one of the
// customers customerForDeal finds for the deal (two or more by its account or its name). A new or unrelated customer
// is refused, on the screen before any customer is made and on the server. A deal one customer stands for, or none, holds
// no job's customer; nor do twin accounts or a merged-away name — answered by an account pick (rule 10, §18b104).
// Its words name five and count the rest (named), as every refusal here does; its customers list them all.
export const jobDealWords = (found) => `More than one dispatch customer stands for this deal — ${named(found?.matches)}. Pick one of them for the job.`;
// The job's refusal, or null: the deal's customer result (customerForDeal) and the customer the job names.
export function jobDealCustomer(found, customerId) {
    if (found?.refusal !== 'many' || found.of === 'account') return null;
    const matches = found.matches || [];
    if (customerId && matches.some((c) => c.id === customerId)) return null;
    return { error: jobDealWords(found), code: 'dealCustomers', customers: matches.map(({ id, name, customerNumber, accountId }) => ({ id, name, customerNumber: customerNumber ?? null, accountId: accountId ?? null })) };
}

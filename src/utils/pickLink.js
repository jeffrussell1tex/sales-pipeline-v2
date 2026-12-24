// src/utils/pickLink.js
//
// A pick is saved as the record picked (state §0.198; Jeff, 11 Oct 2026: "One match saves,
// two refuse"). Every field that links a record through a list searched as it is typed —
// New Contact's and Log Activity's Company, the deal window's Account, New Task's Account
// and Opportunity, an account's Parent — saved the FIRST record of the name typed, not the
// row picked. UKG has two "Shell - Port Allen" under Shell, a business unit and a site, and
// the accounts GET orders by name only: picking the site could save the unit, and a field
// nobody touched moved its link on any Save. Each Save now asks resolveLink what to link,
// in this order:
//
//   1. untouched — the field shows exactly the text it opened with AND holds exactly the id
//      it opened with: the stored link, as stored. Even when another record has the name,
//      when the record is outside the user's list (a rep's scope), or when it was merged
//      away (D1: "A field nobody touched keeps its saved link exactly as stored"; D12).
//   2. held — the record the field holds (the row picked), while its name still reads as
//      the text and the field takes it. A pick typed over is not saved.
//   3. empty — nothing but spaces: no link (D7: "a cleared Company means no account"). Only
//      punctuation is not empty: it is typed, and no record's name reads as it.
//   4. typed — the records not merged away whose name reads as the text (searchKey: case,
//      spacing and punctuation ignored, "Ineos - Acetyls" is INEOS Acetyls). Exactly one the
//      field takes is saved, under its own spelling; in the deal window a site typed in full
//      counts as its account (D5: "Same as clicking the site"). Two or more: refused, and the
//      list names each one's parent (D1). Only a site whose account the list does not hold:
//      refused, and said so (D11). Only records the field does not take: refused, with the
//      host's reason. Only records merged into another: refused, naming the one each was
//      merged into. None: refused.
//
// A merge-archived record is never matched by a typed name and no picker lists one (D12:
// "Yes, hide them"); a link to one is kept (1), and a name only one merged away has names
// the record it was merged into (survivorOf), so the duplicate a merge removed is not made
// again. AccountPicker offers Create exactly when (4) finds no record of the name, merged
// away or not, so a refusal says "use Create" only where Create is offered.
// Pure — no React, no DOM: netlify/functions/accounts.mjs reaches it through
// accountParent.js. tests/pick-link.test.mjs runs it on UKG's rows.
import { searchKey } from './searchMatch.js';

// What every screen shows for a link to a record the user can't open (D16: "Say so, allow
// removing"); the field's × removes the link, and an untouched Save keeps it.
export const HIDDEN_ACCOUNT = "An account you can't open";
export const HIDDEN_DEAL = "A deal you can't open";

// A record a merge archived: merge.mjs marks the one merged away, an account or a contact.
export function isMergeArchived(record) {
    return record?.mergeArchived === true;
}

// What a picker lists, and what a typed name is matched against: every record but one
// merged away, and no empty row.
export function unarchived(list) {
    return (Array.isArray(list) ? list : []).filter((r) => !!r && !isMergeArchived(r));
}

const idOf = (id) => (id == null ? '' : String(id));

// How many merges are followed to a survivor: an account merged into one merged away since.
export const MERGE_HOPS = 5;

// The live record a merge-archived one stands for: the record it was merged into
// (mergedIntoId), followed through later merges — MERGE_HOPS at most — while `records` holds
// it; null when the chain leaves the list, loops or runs on. A record not merged away is
// itself (state §0.198, D12). The prefills (railLinks.js, taskLinks.js) and the 'merged'
// refusal name it.
export function survivorOf(record, records) {
    const list = Array.isArray(records) ? records.filter(Boolean) : [];
    const seen = new Set();
    let r = record || null;
    for (let hops = 0; r && isMergeArchived(r); hops++) {
        if (hops >= MERGE_HOPS || seen.has(idOf(r.id)) || !r.mergedIntoId) return null;
        seen.add(idOf(r.id));
        const next = idOf(r.mergedIntoId);
        r = list.find((x) => idOf(x.id) === next) || null;
    }
    return r;
}

// A site whose parent the list does not hold — a rep's scope (D11). A site under a listed
// account the field cannot take (merged away, or itself a site) is not this: it is a site
// that leads to no account.
const parentOutOfList = (r, list) => !!r?.parentAccountId && !list.some((x) => idOf(x.id) === idOf(r.parentAccountId));

// resolveLink({ text, heldId, storedId, seededText, records, eligible, labelOf, via })
//   text        what the field shows now.
//   heldId      the id the field holds: the row picked, else the stored id ('' for none).
//   storedId    the link the record has saved ('' for none). A new record opened with a
//               link filled in (an account's own rail's "+ Add task") has that id here.
//   seededText  what the field showed when it opened — captured once, when the rail or
//               window opened, never worked out again from the live row.
//   records     the host's FULL list, merge-archived records included.
//   eligible    (record) => whether the field takes it (the deal window: not a site; a
//               Parent: accountParent.js parentChoices). None: every record.
//   labelOf     (record) => its name as the field shows it (an account's name; a deal's
//               dealText).
//   via         (record) => the record a left-out one leads to, or null — the deal window
//               only: a site's account (searchMatch.js viaParent over the listed accounts).
// Returns { how, id, record } — the link to save, id '' for none; record null when the
// stored link is not in `records` — and, for a site typed in full, `via` (Site Name). Or
// { refusal, text, matches }, nothing to save: 'none' (no record of the name), 'many' (two
// or more), 'ineligible' (only records the field does not take — a site whose account is
// listed but taken by no field, merged away or a site itself, among them), 'unreachable'
// (only a site whose account the list does not hold, D11), 'merged' (only records merged
// into another; `into` names the live record they were merged into, '' when the list holds
// none, or more than one). linkRefusal words it.
export function resolveLink({ text = '', heldId = '', storedId = '', seededText = '', records = [], eligible = null, labelOf = (r) => r.name, via = null } = {}) {
    const list = Array.isArray(records) ? records.filter(Boolean) : [];
    const shown = String(text ?? '');
    const typed = shown.trim();
    const key = searchKey(typed);
    const stored = idOf(storedId);
    const held = idOf(heldId);
    const find = (id) => (id ? list.find((r) => idOf(r.id) === id) || null : null);
    const reads = (r) => key !== '' && searchKey(labelOf(r)) === key;
    const takes = (r) => !eligible || !!eligible(r);
    // 1. untouched: the stored link, as stored.
    if (shown === String(seededText ?? '') && held === stored) return { how: 'untouched', id: stored, record: find(stored) };
    // 2. held: the record the field holds, while its name reads as the text and the field takes it.
    const holding = find(held);
    if (holding && reads(holding) && takes(holding)) return { how: 'held', id: idOf(holding.id), record: holding };
    // 3. empty: no link.
    if (typed === '') return { how: 'empty', id: '', record: null };
    // 4. typed: the one record of the name the field takes (or, with via, leads to), or refused.
    const named = unarchived(list).filter(reads);
    const choices = [];
    const outOfReach = [];
    for (const r of named) {
        if (takes(r)) choices.push({ record: r, via: null });
        else if (via) {
            const to = via(r);
            if (to) choices.push({ record: to, via: r });
            else if (parentOutOfList(r, list)) outOfReach.push(r);
        }
    }
    if (choices.length === 1) {
        const [{ record, via: site }] = choices;
        return site ? { how: 'typed', id: idOf(record.id), record, via: site } : { how: 'typed', id: idOf(record.id), record };
    }
    if (choices.length > 1) return { refusal: 'many', text: typed, matches: choices.map((c) => c.via || c.record) };
    if (outOfReach.length) return { refusal: 'unreachable', text: typed, matches: outOfReach };
    if (named.length) return { refusal: 'ineligible', text: typed, matches: named };
    // 5. merged: only records merged into another have the name — the one they were merged into
    // is named, never offered to be made again.
    const gone = list.filter((r) => isMergeArchived(r) && reads(r));
    if (gone.length) {
        const into = new Map(gone.map((r) => survivorOf(r, list)).filter(Boolean).map((r) => [idOf(r.id), r]));
        return { refusal: 'merged', text: typed, matches: gone, into: into.size === 1 ? String(labelOf([...into.values()][0]) ?? '') : '' };
    }
    return { refusal: 'none', text: typed, matches: [] };
}

// What each row says beside a name, so two records of one name can be told apart: the
// account picker names a unit's and a site's parent; the deal rows, account and stage
// (dealSubline); the contact rows, title and company (the task rail's "<title> · <company>").
const ROW_NAMES = { account: 'parent', deal: 'account and stage', contact: 'title and company' };

// One wording for a refused link, wherever it is refused (X: the text as typed, trimmed).
//   noun       what the field links: 'account', 'deal', 'contact'.
//   field      the field's label, where its Create is ('Company', 'Account').
//   canCreate  the field offers Create (New Contact, Log Activity, the deal window). Text
//              that is only punctuation is never offered Create, so it is never named.
//   why        (matches, text) => the sentence for records the field does not take (a
//              Parent: itself, one under it, a site; the deal window: a site).
// 'merged' names the record they were merged into ("“Shell Oil” was merged into “Shell” —
// pick “Shell”."), where Create would make the merged-away record again.
export function linkRefusal(result, { noun = 'account', field = '', canCreate = false, why = null } = {}) {
    if (!result || !result.refusal) return '';
    const text = String(result.text ?? '').trim();
    const quoted = `“${text}”`;
    if (result.refusal === 'many') {
        const names = ROW_NAMES[noun];
        return `More than one ${noun} is named ${quoted}. Pick the one you mean from the list${names ? ` — each row names its ${names}` : ''}.`;
    }
    if (result.refusal === 'ineligible') return why ? why(result.matches || [], text) : `${quoted} can't be used here. Pick one from the list.`;
    if (result.refusal === 'unreachable') return siteOutOfReach(text);
    if (result.refusal === 'merged') {
        const into = String(result.into ?? '').trim();
        return into ? `${quoted} was merged into “${into}” — pick “${into}”.` : `${quoted} was merged into another ${noun}.`;
    }
    const create = canCreate && searchKey(text) !== '';
    return `${quoted} isn't a saved ${noun}. Pick one from the list${create ? `, or use “Create”${field ? ` in the ${field} field` : ''}` : ''}.`;
}

// A site typed in full whose account the user can't open (a rep's scope): the deal window
// refuses it at Save and its list says the same (Jeff, 11 Oct: "Refuse, name the reason").
export function siteOutOfReach(name) {
    return `“${name}” is a site of an account you can't open — ask your manager to link it.`;
}

// A site typed in full whose account the deal window cannot take either — one merged away, or
// a site itself (legacy rows): no account to lead to, and nothing the user can't open.
export function siteNotAccount(name) {
    return `“${name}” is a site — pick the account it belongs to.`;
}

// The deal window's line for a site it cannot offer, by why: its account is outside the list
// (D11), or the list holds it and it is no account for a deal.
export function siteLine(site, records) {
    const list = Array.isArray(records) ? records.filter(Boolean) : [];
    const name = site?.name ?? '';
    return parentOutOfList(site, list) ? siteOutOfReach(name) : siteNotAccount(name);
}

// What a unit's or a site's row says of its parent: "unit of Shell", "site of Shell"; an
// account under a parent whose tier never followed it, "in Shell"; '' with no parent.
export function parentLabel(account, parent) {
    if (!account || !parent) return '';
    const how = account.accountTier === 'site' ? 'site of' : account.accountTier === 'business_unit' ? 'unit of' : 'in';
    return `${how} ${parent.name}`;
}

// A deal as the rails' Opportunity fields name it, and as a typed name is matched: its
// name, or its account's when it has none.
export function dealText(o) {
    return o?.opportunityName || o?.account || '';
}

// The grey line under a deal's row, so two deals of one name can be told apart (D9, Jeff,
// 11 Oct: "Account · stage"): "Shell - Port Allen · Proposal".
export function dealSubline(o) {
    return [o?.account, o?.stage].filter(Boolean).join(' · ');
}

// ── The cleanup batch's screens (state §0.209; guide §18b101) ──────────────────────────────
// A merged-away record leaves every list a screen draws; what still names it is shown on the
// record it was merged into. Nothing here writes: an Undo un-archives the record, and each
// answer below is worked out again from the lists it reloads.

// The record an id names now (state §0.390): the one it was merged into, else itself — merged into one `records` lacks, or
// into nothing on record, itself too; null where the list holds none.
export function keptRecord(id, records) {
    const held = (records || []).find((r) => r.id === id) || null;
    return survivorOf(held, records) || held;
}

// The ids a record stands for (state §0.209): its own, and every record of `records` merged
// into it — directly or through later merges (survivorOf, MERGE_HOPS) — so a screen that finds
// what names a record also finds what still names one merged into it (a merge moves no
// document's link; one before §0.390 left an activity's contactIds and a task's chips, one
// before §0.218 a contact's accountId — OPEN_ITEMS §4.7). A record merged away stands for itself alone (survivorOf answers only a live record,
// so no row names one merged away). An Undo un-archives the record merged away: it stands for
// itself again, not the survivor. A Set of ids; empty for no record.
export function standsFor(record, records) {
    if (!record) return new Set();
    const own = idOf(record.id);
    const out = new Set([own]);
    const list = Array.isArray(records) ? records.filter(Boolean) : [];
    for (const r of list) {
        if (isMergeArchived(r) && idOf(survivorOf(r, list)?.id) === own) out.add(idOf(r.id));
    }
    return out;
}

// The ids the logs of a record merged away may stand under where the list does not hold the one it was merged into (state
// §0.363) — a rep's list, the survivor another member's: its own, each id its merges name in turn, the last one held or not,
// and every record of the list merged into one of those (standsFor's reading, for a survivor the list lacks). A merge moves
// the logs to that last id, all but those whose people alone name it. survivorOf answers null there.
export function mergeChain(record, records) {
    const gone = (Array.isArray(records) ? records : []).filter(isMergeArchived);
    const out = new Set([idOf(record.id)]);
    for (const id of out) for (const r of gone) {   // an id added on the way is read in its turn; a loop stops, each id once
        const own = idOf(r.id), into = idOf(r.mergedIntoId);
        if (own === id && into) out.add(into);
        else if (into === id) out.add(own);
    }
    return out;
}

// A name typed in full that only records merged into another have (resolveLink's 'merged',
// over the whole list), for a box that lists the live ones (state §0.209): { text, name, into }
// — `text` as typed (trimmed); `name` the merged-away record's own name when one has it, else
// the text; `into` the one live record of `records` they were merged into, null when the list
// holds none (a rep's scope) or more than one. null when a live record has the name, or none.
export function mergedInto(text, records, labelOf = (r) => r.name) {
    const list = Array.isArray(records) ? records.filter(Boolean) : [];
    const r = resolveLink({ text, records: list, labelOf });
    if (r.refusal !== 'merged') return null;
    const survivors = new Map(r.matches.map((m) => survivorOf(m, list)).filter(Boolean).map((s) => [idOf(s.id), s]));
    return {
        text: r.text,
        name: r.matches.length === 1 ? String(labelOf(r.matches[0]) ?? '') : r.text,
        into: survivors.size === 1 ? [...survivors.values()][0] : null,
    };
}

// The words of the header search's merged line (state §0.209): with `into`, "“<name>” was
// merged into this <noun>"; without, linkRefusal's "“<name>” was merged into another <noun>."
export function mergedSearchWords(line, noun = 'account') {
    if (!line) return '';
    const name = String(line.name ?? '').trim();
    return line.into ? `“${name}” was merged into this ${noun}` : linkRefusal({ refusal: 'merged', text: name, into: '' }, { noun });
}

// The account a deal stands on, for a screen that shows it (state §0.209): its accountId's —
// one merged into another, the account it was merged into when the list holds it live
// (survivorOf), else none — and, for a deal with no account id, the LATER live account of its
// name (trimmed, in lower case, as the report engine reads names — state §0.376; the tie it and the
// industry chart use) — and, for a name only accounts merged into another have, the one live account they
// were merged into, none when they lead to more than one (state §0.210). An id the list does
// not hold: none.
export function accountOfDeal(deal, accounts) {
    if (!deal) return null;
    const list = Array.isArray(accounts) ? accounts.filter(Boolean) : [];
    const id = idOf(deal.accountId);
    if (id) {
        const held = list.find((a) => idOf(a.id) === id) || null;
        return held && isMergeArchived(held) ? survivorOf(held, list) : held;
    }
    const read = (v) => String(v ?? '').trim().toLowerCase();
    const name = read(deal.account);
    const named = unarchived(list).filter((a) => read(a.name) === name);
    if (named.length) return named[named.length - 1];
    const survivors = new Map(list.filter((a) => isMergeArchived(a) && read(a.name) === name)
        .map((a) => survivorOf(a, list)).filter(Boolean).map((s) => [idOf(s.id), s]));
    return survivors.size === 1 ? [...survivors.values()][0] : null;
}

// The account a deal stands on where it is sure (state §0.214; batch 2): its account id's (accountOfDeal); for a
// deal with no account id, the ONE live account whose name reads as the deal's (resolveLink's typed rule — case,
// spacing and punctuation ignored), or the one live account a name only merged-away accounts have leads to.
// Two live accounts of the name — UKG's twin "Shell - Port Allen" — or none: null, never the first or the last.
export function accountForDeal(deal, accounts) {
    if (!deal) return null;
    if (idOf(deal.accountId)) return accountOfDeal(deal, accounts);
    const text = String(deal.account ?? '');
    if (text.trim() === '') return null;
    const r = resolveLink({ text, records: accounts });
    if (r.how === 'typed') return r.record;
    return r.refusal === 'merged' ? mergedInto(text, accounts)?.into || null : null;
}

// The open deals each account stands for (state §0.214): a Map of account id to count, every deal counted once —
// on the account accountForDeal finds: by its link (one merged away counts on the account it was merged into), or,
// for a deal with no account id, on the one live account of its name. Neither Closed Won nor Closed Lost is open.
export function openDealsByAccount(deals, accounts) {
    const out = new Map();
    for (const o of Array.isArray(deals) ? deals : []) {
        if (!o || o.stage === 'Closed Won' || o.stage === 'Closed Lost') continue;
        const a = accountForDeal(o, accounts);
        if (a) out.set(idOf(a.id), (out.get(idOf(a.id)) || 0) + 1);
    }
    return out;
}

// What an account <select> or chip shows for the link it holds when the options (the live
// accounts) leave it out — itself, disabled (guide §16, §18b24.3): { label, note }. One merged
// away: "<name> (merged into <survivor>)" and the note naming what to pick; one the list does
// not hold (out of a rep's scope, or deleted): HIDDEN_ACCOUNT, no note. null when the options
// hold it, or for no link.
// One account of a name (state §0.378; Jeff, 15 Dec, Q22: "A" — "Refuse new duplicates"): a create or a rename to a name another
// live account of the org has — the same letters in any case, spaces at either end aside — is refused in words, nothing
// written; pairs that stand are left as they are, and a delete's Undo or a backup restore puts its row back as stored. The key
// is the server's own (_links.mjs, `lower(btrim(name))`: btrim takes spaces alone), so the screen and the guard agree. Not
// searchKey, which sets punctuation aside too ("Shell - Port Allen" is "Shell Port Allen") and has no SQL of its own.
export const NAME_TAKEN = 'nameTaken';
export const accountNameKey = (name) => String(name ?? '').replace(/^ +| +$/g, '').toLowerCase();
// The live account of the list with the name's key, never the row's own (selfId) — none for a blank name.
export function nameTwinOf(list, name, selfId = null) {
    const key = accountNameKey(name);
    if (!key) return null;
    return unarchived(Array.isArray(list) ? list.filter(Boolean) : []).find((a) => accountNameKey(a.name) === key && (!selfId || idOf(a.id) !== idOf(selfId))) || null;
}
// The refusal: the account named where the caller may open it, else only that one exists (Jeff, 15 Dec, Q23: "A" — its words).
export const nameTakenWords = ({ name, canOpen }) => (canOpen
    ? `An account named “${String(name ?? '').trim()}” already exists — open it, or give this account another name.`
    : "An account of this name exists that you can't open — ask an Admin.");
// An import's row of a name another account has, said beside its row in the file (state §0.447): one the member can open, that
// their list did not hold when the file was read — else the row was a conflict at Preview — or one they can't.
export const importNameTakenWords = ({ name, canOpen }) => (canOpen
    ? `An account named “${String(name ?? '').trim()}” already exists — reload the page, then import this row again.`
    : nameTakenWords({ canOpen: false }));
// What the account rail asks before it sends (twins-rename): a new account's name, or a name changed from the stored one, that a
// live account of the list already has. A name kept, or changed in case alone on the row itself, asks nothing.
export function renameTwinOf({ accounts, name, selfId = null, storedName = '', isNew = false }) {
    if (!isNew && accountNameKey(name) === accountNameKey(storedName)) return null;
    return nameTwinOf(accounts, name, selfId);   // a new account's own id too: a create that landed, the list read since, is not its own twin
}

export function heldAccountOption(id, accounts) {
    const key = idOf(id);
    if (!key) return null;
    const list = Array.isArray(accounts) ? accounts.filter(Boolean) : [];
    const held = list.find((a) => idOf(a.id) === key);
    if (!held) return { label: HIDDEN_ACCOUNT, note: '' };
    if (!isMergeArchived(held)) return null;
    const name = String(held.name ?? '');
    const into = survivorOf(held, list);
    return into
        ? { label: `${name} (merged into ${into.name})`, note: `“${name}” was merged into “${into.name}” — pick “${into.name}”, or “— Not linked —”, and save.` }
        : { label: `${name} (merged into another account)`, note: `“${name}” was merged into another account — pick another, or “— Not linked —”, and save.` };
}

// ── The merged-away rails and lookups (state §0.382; guide §18b196; Jeff, 18 Oct, D10: "Approve; fix the list") ──────────
// A merged-away record stays in the app's whole lists, so links name its survivor through it; a rail or a lookup that lands on
// one says so and leads to the record it was merged into, never draws it as live.

// The words a merged-away record's rail says, and where they lead: null for a live record or none; else { survivor, words } —
// the live record it was merged into while `records` holds it (survivorOf), "“Acme” was merged into “Acme Corp”."; else
// "“Acme” was merged into another account." `labelOf` names a record (a contact's full name).
export function mergedRecordOf(record, records, { noun = 'account', labelOf = (r) => r?.name } = {}) {
    if (!isMergeArchived(record)) return null;
    const survivor = survivorOf(record, records);
    const name = String(labelOf(record) ?? '').trim();
    const who = name ? `“${name}”` : `This ${noun}`;
    const into = survivor ? String(labelOf(survivor) ?? '').trim() : '';
    return { survivor, words: survivor ? `${who} was merged into ${into ? `“${into}”` : `another ${noun}`}.` : `${who} was merged into another ${noun}.` };
}
// An edit whose record was merged away while open: never sent (a save landed on a row no list shows), the typing kept.
export const mergedSaveWords = (merged) => `Not saved — ${merged?.words ?? ''} Copy anything you typed before you close.`;

// What the rail's Back returns to from an account opened anew (state §0.379, §0.382): its parent where the list holds it — one
// merged away, the account it was merged into while the list holds that live — never the account itself; else nothing.
export function parentStackOf(account, accounts) {
    const pid = idOf(account?.parentAccountId);
    if (!pid) return [];
    const list = Array.isArray(accounts) ? accounts.filter(Boolean) : [];
    const parent = list.find((x) => idOf(x.id) === pid) || null;
    const live = parent ? survivorOf(parent, list) : null;
    return live && idOf(live.id) !== idOf(account.id) ? [{ type: 'account', id: live.id, mode: 'view' }] : [];
}

// The account rail's "Similar account found" for a new account's name (state §0.382): every LIVE account whose name is near it
// — the same letters and digits, one inside the other, or two edits apart past six — a merged-away one as the account it was
// merged into while the list holds it live, each once — one near only by a merged-away name carries that name (`mergedName`), so
// the warning says why it is offered; never the new account's own row (`selfId`: a create that landed, the list read since).
// null when none.
const nearKey = (s) => String(s ?? '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
function nearName(a, b) {
    if (!a || !b) return false;
    if (a === b || a.includes(b) || b.includes(a)) return true;
    if (Math.max(a.length, b.length) <= 6) return false;
    const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let j = 1; j <= a.length; j++) {
        let prev = j;
        for (let i = 1; i <= b.length; i++) {
            const val = a[j - 1] === b[i - 1] ? dp[i - 1] : 1 + Math.min(dp[i - 1], dp[i], prev);
            dp[i - 1] = prev; prev = val;
        }
        dp[b.length] = prev;
    }
    return dp[b.length] <= 2;
}
// Nearest first: the same letters, then two letters or fewer between them, then one that starts with the other, then one
// inside the other; within each the closest length.
const nearRank = (a, b) => (a === b ? 0 : Math.abs(a.length - b.length) <= 2 ? 1 : a.startsWith(b) || b.startsWith(a) ? 2 : 3);
const nearer = (a, b, key) => nearRank(a, key) - nearRank(b, key) || Math.abs(a.length - key.length) - Math.abs(b.length - key.length);
export function nearNameAccounts(name, accounts, selfId = null) {
    const key = nearKey(name);
    if (!key) return null;
    const list = Array.isArray(accounts) ? accounts.filter(Boolean) : [];
    const out = new Map();
    for (const a of list) {
        const k = nearKey(a.name);
        if (!nearName(k, key)) continue;
        const live = survivorOf(a, list);
        if (!live || (selfId && idOf(live.id) === idOf(selfId))) continue;
        // Placed by the nearest name that stands for it, its own or one merged into it; near by its own name, it is said plainly;
        // near only by a name merged into it, the nearest such name is said.
        const held = out.get(idOf(live.id)), closer = !held || nearer(k, held.k, key) < 0;
        const row = live === a ? live : held && (held.row === live || !closer) ? held.row : { ...live, mergedName: String(a.name ?? '') };
        out.set(idOf(live.id), { row, k: closer ? k : held.k });
    }
    const az = (x) => searchKey(x.row.name);
    return out.size ? [...out.values()].sort((x, y) => nearer(x.k, y.k, key) || (az(x) < az(y) ? -1 : az(x) > az(y) ? 1 : 0)).map((x) => x.row) : null;
}

// The contact an email address names, for the lead window's duplicate line (state §0.382): a live contact of the address first;
// else the one live contact a merged-away one of it was merged into; else none. The address read in lower case, as the window
// reads the one typed.
export function contactOfEmail(email, contacts) {
    const key = String(email ?? '').toLowerCase();
    if (!key) return null;
    const list = Array.isArray(contacts) ? contacts.filter(Boolean) : [];
    const of = list.filter((c) => String(c.email ?? '').toLowerCase() === key);
    const live = of.find((c) => !isMergeArchived(c));
    if (live) return live;
    const survivors = new Map(of.map((c) => survivorOf(c, list)).filter(Boolean).map((s) => [idOf(s.id), s]));
    return survivors.size === 1 ? survivors.values().next().value : null;
}

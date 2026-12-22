// accountRecords.js — what belongs to an account, and how warm it is (state §0.339; OPEN_ITEMS "Found by §0.337's map"
// (17)). One rule for the Accounts tab's rows, the account rail's Activity History, Reports' account timeline, the
// Contacts tab's company card and the screens that name a log's account.
//
// WHY THIS IS ITS OWN MODULE
// --------------------------
// The Accounts tab's warmth matched an account's activities by `a.company` and its tasks by `t.account` — keys no row
// carries (the activities and tasks tables hold account_id) — and its deals by their name text. So a call, an email or a
// completed task logged on the account itself never warmed it, two accounts of one name shared each other's pipeline,
// and a deal linked to a renamed account was dropped. The account rail counted an account's contacts' logs; Reports'
// timeline did not; the Contacts tab's company card matched by name again. Jeff, 7 Dec: "Account, deals, contacts" —
// one rule — "Neither twin", "Done, up to today, any type", "Roll them up".
//
// THE RULE
// --------
// A log (an activity or a task) belongs to an account when its own account link, its deal's or one of its contacts'
// names that account:
//   - its accountId: the account, or one merged into it (the live account a merged-away id stands for — survivorOf);
//   - its deal: the account the deal stands on by its link — one merged away on its survivor — and a deal with no
//     link on the ONE live account of its name, none when two share it (pickLink.js accountForDeal, the header
//     search's rule);
//   - its contacts (contactId, contactIds, a task's contacts chips): each contact's account as its rail reads it —
//     by its link, else the one live account its company names (railLinks.js linkedAccount). A contact merged into
//     another is still in the list with its own link, so a log naming the duplicate is still found.
// A log may belong to two accounts (its account and its deal's apart): it counts on each.
//
// A touch is a log done, on a day not after today (the member's day): an activity by its date, or the day it was made
// when it has none; a task done by its Status — the Tasks tab's reading, a status first — on its day (historyFeed.js
// taskDay: done, due, made). A day after today is planned, not a touch. Every type counts, a Note too.
//
// An account's row counts its own records and every live sub-account's beneath it (business units and sites, walked
// by their parent link, each once — a loop stops). The rail and the timeline read the account alone.
import { accountForDeal, isMergeArchived, keptRecord, survivorOf } from './pickLink.js';
import { linkedAccount } from './railLinks.js';
import { chipLabel } from './taskLinks.js';
import { taskDay } from './historyFeed.js';
import { dayOf } from './reportPeriod.js';
import { daysSince as daysSinceDay, todayLocal } from './dateLocal.js';
import { isOpenDeal } from './stageOrder.js';

const idOf = (id) => (id == null ? '' : String(id));
const parentOf = (a) => idOf(a?.parentAccountId || a?.parentId);

// The links of an org's lists, worked out once (the Accounts tab has hundreds of rows): ids only, never rows.
//   liveOf(id)           the live account an account id stands for — itself, or the one it was merged into; '' for a
//                        merge chain that leaves the list. An id the list does not hold — an account of another rep's
//                        (a Sales Rep's list is their own and the unassigned) or one since deleted — stands for itself:
//                        what links to it by id is read together, on no other account (the batch's review).
//   nameOf(id)           a live account's name ('' for none).
//   dealAccountOf(id)    the live account a deal stands on ('' for none).
//   contactAccountOf(id) the live account a contact belongs to ('' for none).
//   contactCompanyOf(id) a contact's company as typed ('' for none) — a name to show where its account is no record
//                        the list holds.
//   familyOf(id, rollUp) the live ids an account's row reads: itself, and with rollUp every live sub-account beneath it.
//   subCountOf(id)       how many live sub-accounts are beneath it, at any depth.
export function accountLinks({ accounts = [], deals = [], contacts = [] } = {}) {
    const list = (Array.isArray(accounts) ? accounts : []).filter(Boolean);
    const byId = new Map(list.map((a) => [idOf(a.id), a]));
    const live = new Map();
    const liveOf = (id) => {
        const key = idOf(id);
        if (!key) return '';
        if (live.has(key)) return live.get(key);
        const a = byId.get(key);
        const out = !a ? key : idOf((isMergeArchived(a) ? survivorOf(a, list) : a)?.id);
        live.set(key, out);
        return out;
    };
    const names = new Map(list.filter((a) => !isMergeArchived(a)).map((a) => [idOf(a.id), String(a.name ?? '')]));
    const dealAccount = new Map();
    for (const d of Array.isArray(deals) ? deals : []) {
        if (!d || !idOf(d.id)) continue;
        // by its link (pickLink.js accountOfDeal's reading, an id the list lacks standing for itself), else by its name
        const a = idOf(d.accountId) ? null : accountForDeal(d, list);
        const id = idOf(d.accountId) ? liveOf(d.accountId) : a ? liveOf(a.id) : '';
        if (id) dealAccount.set(idOf(d.id), id);
    }
    const contactAccount = new Map();
    const contactCompany = new Map();
    for (const c of Array.isArray(contacts) ? contacts : []) {
        if (!c || !idOf(c.id)) continue;
        // by its link (railLinks.js linkedAccount's reading, an id the list lacks standing for itself), else by its company
        const a = idOf(c.accountId) ? null : linkedAccount(c, list);
        const id = idOf(c.accountId) ? liveOf(c.accountId) : a ? liveOf(a.id) : '';
        if (id) contactAccount.set(idOf(c.id), id);
        const company = String(c.company ?? '').trim();
        if (company) contactCompany.set(idOf(c.id), company);
    }
    // A live account's live children: a sub-account whose parent link names it, or one merged into it.
    const children = new Map();
    for (const a of list) {
        if (isMergeArchived(a)) continue;
        const p = liveOf(parentOf(a));
        if (!p || p === idOf(a.id)) continue;
        if (!children.has(p)) children.set(p, []);
        children.get(p).push(idOf(a.id));
    }
    const familyOf = (id, rollUp = true) => {
        const own = liveOf(id);
        const out = new Set(own ? [own] : []);
        if (!rollUp) return out;
        const queue = own ? [own] : [];
        while (queue.length) {
            for (const kid of children.get(queue.shift()) || []) {
                if (out.has(kid)) continue;   // a loop, or a second road to the same account: each once
                out.add(kid);
                queue.push(kid);
            }
        }
        return out;
    };
    return {
        liveOf,
        nameOf: (id) => names.get(liveOf(id)) || '',
        dealAccountOf: (id) => dealAccount.get(idOf(id)) || '',
        contactAccountOf: (id) => contactAccount.get(idOf(id)) || '',
        contactCompanyOf: (id) => contactCompany.get(idOf(id)) || '',
        familyOf,
        subCountOf: (id) => Math.max(0, familyOf(id, true).size - 1),
    };
}

// The contact ids a log names: an activity's contactId and contactIds, a task's contactId and its contacts chips
// (ids or { id }), once each.
export function logContactIds(row) {
    const chips = Array.isArray(row?.contacts) ? row.contacts.map((c) => (c && typeof c === 'object' ? c.id : c)) : [];
    const ids = Array.isArray(row?.contactIds) ? row.contactIds : [];
    return [...new Set([row?.contactId, ...ids, ...chips].map(idOf).filter(Boolean))];
}

// Everyone a task or an activity names, as a line: each contact by its name now, one merged away as the one kept, once each;
// one the caller's list does not hold said, by the name its chip stored when it has one (state §0.397).
export function contactsNamed(row, contacts) {
    const chips = Array.isArray(row?.contacts) ? row.contacts : [];
    const seen = new Set();
    return logContactIds(row).map((id) => {
        const key = keptRecord(id, contacts)?.id || id;
        if (seen.has(key)) return null;
        seen.add(key);
        return chipLabel(chips.find((c) => c?.id === id) || { id }, contacts);
    }).filter(Boolean).join(', ');
}

// The live accounts a log belongs to (THE RULE, above): a Set of ids.
export function logAccountIds(row, links) {
    const out = new Set();
    if (!row || !links) return out;
    const own = links.liveOf(row.accountId);
    if (own) out.add(own);
    const viaDeal = links.dealAccountOf(row.opportunityId);
    if (viaDeal) out.add(viaDeal);
    for (const c of logContactIds(row)) {
        const viaContact = links.contactAccountOf(c);
        if (viaContact) out.add(viaContact);
    }
    return out;
}

// Whether a log belongs to the account (or, rolled up, to its family): the account rail's Activity History and
// Reports' account timeline read the account alone.
export function belongsToAccount(row, accountId, links, rollUp = false) {
    const family = links ? links.familyOf(accountId, rollUp) : new Set();
    if (!family.size) return false;
    for (const id of logAccountIds(row, links)) if (family.has(id)) return true;
    return false;
}

// A task is done by its Status — the Tasks tab's reading: the status first, the completed flag only where none is set.
export const taskDone = (t) => (t?.status || (t?.completed ? 'Completed' : 'Open')) === 'Completed';

// A deal is open unless it is Closed Won or Closed Lost: the one rule (stageOrder.js isOpenDeal, §0.377), by its name here.
export const dealOpen = isOpenDeal;

// The day a log touched its account, or '' — an activity by its date (the day it was made when it has none); a task
// only once done, on its day; never a day after today.
export function touchDayOf(row, kind, today = todayLocal()) {
    if (!row) return '';
    let day;
    if (kind === 'task') {
        if (!taskDone(row)) return '';
        day = dayOf(taskDay(row));
    } else {
        day = dayOf(row.date || row.createdAt);
    }
    return day && day <= today ? day : '';
}

// How warm an account is, from its open pipeline and the days since its last touch (null: never touched).
export function warmthOf(pipeline, daysSince) {
    const d = daysSince;
    if (pipeline > 0) return d !== null && d < 7 ? 'hot' : d !== null && d < 30 ? 'warm' : d !== null && d < 90 ? 'cool' : 'cold';
    return d !== null && d < 14 ? 'warm' : d !== null && d < 60 ? 'cool' : 'cold';
}

// Each account's standing on its row: a Map of the account's id to { pipeline, activeOpps, lastTouch, daysSince,
// warmth, subAccounts } — its open deals and their sum, its latest touch ({ day, kind: 'activity' | 'task', row } or
// null), the whole days since it, its warmth, and how many sub-accounts the row counts in (rollUp).
export function accountStandings(accountIds, links, { deals = [], activities = [], tasks = [], today = todayLocal(), rollUp = true } = {}) {
    const openBy = new Map();
    for (const o of Array.isArray(deals) ? deals : []) {
        if (!o || !dealOpen(o)) continue;
        const id = links.dealAccountOf(o.id);
        if (!id) continue;
        if (!openBy.has(id)) openBy.set(id, []);
        openBy.get(id).push(o);
    }
    const touchBy = new Map();
    const note = (row, kind) => {
        const day = touchDayOf(row, kind, today);
        if (!day) return;
        for (const id of logAccountIds(row, links)) {
            const held = touchBy.get(id);
            if (!held || day > held.day) touchBy.set(id, { day, kind, row });
        }
    };
    for (const a of Array.isArray(activities) ? activities : []) note(a, 'activity');
    for (const t of Array.isArray(tasks) ? tasks : []) note(t, 'task');
    const out = new Map();
    for (const raw of accountIds || []) {
        const key = idOf(raw);
        const family = links.familyOf(key, rollUp);
        const activeOpps = [];
        let lastTouch = null;
        for (const id of family) {
            activeOpps.push(...(openBy.get(id) || []));
            const t = touchBy.get(id);
            if (t && (!lastTouch || t.day > lastTouch.day)) lastTouch = t;
        }
        const pipeline = activeOpps.reduce((s, o) => s + (parseFloat(o.arr) || 0), 0);
        const daysSince = lastTouch ? daysSinceDay(lastTouch.day, today) : null;
        out.set(key, { pipeline, activeOpps, lastTouch, daysSince, warmth: warmthOf(pipeline, daysSince), subAccounts: Math.max(0, family.size - 1) });
    }
    return out;
}

// The latest touch among logs naming any of these contacts ('' for none) — the Contacts tab's company card where the
// company is no account the list holds (text its contacts carry, two accounts' name, or none).
export function contactsLastTouch(contactIds, { activities = [], tasks = [], today = todayLocal() } = {}) {
    const ids = new Set([...(contactIds || [])].map(idOf).filter(Boolean));
    let best = '';
    const see = (row, kind) => {
        if (!logContactIds(row).some((id) => ids.has(id))) return;
        const day = touchDayOf(row, kind, today);
        if (day > best) best = day;
    };
    for (const a of Array.isArray(activities) ? activities : []) see(a, 'activity');
    for (const t of Array.isArray(tasks) ? tasks : []) see(t, 'task');
    return best;
}

// The account a log names, for a line that shows it (Home's plate, the Tasks tab): its own account's name, else its
// deal's account's — or, a deal standing on no account the list holds, the name the deal carries — else, with
// `viaContacts`, its first contact's account's, or, none of its contacts on an account the list holds, the first
// one's company as typed (the Tasks tab's reading before §0.339). '' for none.
export function logAccountName(row, links, deals = [], { viaContacts = false } = {}) {
    if (!row || !links) return '';
    const own = links.nameOf(row.accountId);
    if (own) return own;
    if (row.opportunityId) {
        const viaDeal = links.nameOf(links.dealAccountOf(row.opportunityId));
        if (viaDeal) return viaDeal;
        const deal = (Array.isArray(deals) ? deals : []).find((o) => o && idOf(o.id) === idOf(row.opportunityId));
        if (deal && String(deal.account ?? '').trim()) return String(deal.account).trim();
    }
    if (viaContacts) {
        const ids = logContactIds(row);
        for (const c of ids) {
            const name = links.nameOf(links.contactAccountOf(c));
            if (name) return name;
        }
        for (const c of ids) {
            const typed = links.contactCompanyOf(c);
            if (typed) return typed;
        }
    }
    return '';
}

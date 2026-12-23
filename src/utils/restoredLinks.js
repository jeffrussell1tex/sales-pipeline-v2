// src/utils/restoredLinks.js — what a backup restore's rows name, once a record they name was merged into another since the
// backup (state §0.435; guide §18b248; Jeff, 15 Dec, Q83: "A"). Pure.
//
// A merge moves everything that names the record merged away onto the one it was merged into (mergeLinks.js). A row restored
// from a backup taken before it names the first still: a deal kept a contact no list holds, and an account came back under a
// parent no tab draws, so it was listed nowhere. Each such link is moved as the merge moves it — a deal's people with their
// text, a task's chips, an activity's list; a deal never left on a site; a company or an account typed with no id, under a
// name only a merged-away account has — and an account goes where the house parent rule puts it.
import { activityMerged, dealMerged, taskMerged } from './mergeLinks.js';
import { contactName } from './taskLinks.js';
import { MERGE_HOPS } from './linkIds.js';
import { placeAccount, sitesMade, tierChanges, withTiers } from './accountParent.js';

// The live record each merged-away one stands for now: Map(id → the record), one that leads to none left out.
export function survivorsOf(rows) {
    const byId = new Map((rows || []).map((r) => [r.id, r]));
    const out = new Map();
    for (const r of byId.values()) {
        if (r.mergeArchived !== true) continue;
        let next = byId.get(r.mergedIntoId);
        for (let hop = 1; next?.mergeArchived === true && hop < MERGE_HOPS; hop++) next = byId.get(next.mergedIntoId);
        if (next && next.mergeArchived !== true) out.set(r.id, next);
    }
    return out;
}

const chipId = (c) => (c && typeof c === 'object' ? c.id : c);
// A contact's managers or reports, as a contact merge writes them: the survivor's chip, each once, never the contact's own.
function chipsMoved(list, live, selfId) {
    if (!Array.isArray(list) || !list.some((c) => live.has(chipId(c)))) return list;
    const seen = new Set();
    return list.map((c) => {
        const to = live.get(chipId(c));
        return !to ? c : typeof c === 'object' ? { ...c, id: to.id, name: contactName(to) } : to.id;
    }).filter((c) => {
        const id = chipId(c);
        if (!id) return true;
        return id !== selfId && !seen.has(id) && !!seen.add(id);
    });
}
// The people one row names, each merge of theirs in turn.
const peopleMoved = (row, named, live, merged) => [...new Set(named)].filter((id) => live.has(id))
    .reduce((now, gone) => ({ ...now, ...(merged(now, gone, live.get(gone))?.new || {}) }), row);

/**
 * What to write over the restored rows: { [table]: [{ id, old, new }] }, only the keys that change, old as read.
 * landed: { contacts, opportunities, tasks, activities, jobs } — the rows restored; accounts, contacts: the org's, merged-away
 * ones too. A deal whose account was merged into a site stands on the live account above it, the site its Site Name, as the
 * merge lifts one (merge.mjs, D22); on the site itself where there is none. hadAccount: the ids of the rows the file gave an
 * account id — one cleared since, its account deleted, is never read by its name: another account may have had that name.
 */
export function linksFollowed({ landed, accounts, contacts, hadAccount = new Set() }) {
    const acct = survivorsOf(accounts), person = survivorsOf(contacts);
    const byId = new Map(accounts.map((a) => [a.id, a]));
    // A row with no id reads by its name: one only merged-away accounts have, all of them one record now (merge.mjs idlessNames).
    const named = new Map(), taken = new Set(accounts.filter((a) => a.mergeArchived !== true).map((a) => a.name));
    for (const [id, to] of acct) { const n = byId.get(id).name; if (n && !taken.has(n)) named.set(n, named.has(n) && named.get(n) !== to ? null : to); }
    const survivorOf = (r, name) => (r.accountId ? acct.get(r.accountId) : hadAccount.has(r.id) ? null : named.get(name)) || null;
    const idOf = (r) => (acct.has(r.accountId) ? { accountId: acct.get(r.accountId).id } : {});
    // Each merge read as it was made: the record merged away known by its own name (mergeLinks.js dealMerged).
    const deals = (now, gone, kept) => dealMerged(now, gone, contacts.map((c) => (c.id === gone ? { ...c, mergeArchived: false, mergedIntoId: null } : c)), kept);
    const moved = {
        contacts: (r) => ({ ...idOf(r), ...(survivorOf(r, r.company) ? { company: survivorOf(r, r.company).name } : {}),
            managers: chipsMoved(r.managers, person, r.id), directReports: chipsMoved(r.directReports, person, r.id) }),
        opportunities: (r) => {
            const to = survivorOf(r, r.account);
            const above = to?.accountTier === 'site' ? byId.get(to.parentAccountId) : null;
            const up = above?.mergeArchived === true ? acct.get(above.id) : above;
            const link = !to ? {} : up ? { accountId: up.id, account: up.name, site: to.name } : { ...(r.accountId ? { accountId: to.id } : {}), account: to.name };
            const people = Array.isArray(r.contactIds) ? peopleMoved({ contactIds: r.contactIds, contacts: r.contacts ?? null }, r.contactIds, person, deals) : {};
            return { ...link, ...people };
        },
        tasks: (r) => ({ ...idOf(r), ...peopleMoved({ contactId: r.contactId ?? null, contacts: r.contacts ?? null }, [r.contactId, ...(Array.isArray(r.contacts) ? r.contacts.map(chipId) : [])], person, taskMerged) }),
        activities: (r) => ({ ...idOf(r), ...peopleMoved({ contactId: r.contactId ?? null, contactIds: r.contactIds ?? null }, [r.contactId, ...(Array.isArray(r.contactIds) ? r.contactIds : [])], person, activityMerged) }),
        jobs: idOf,
    };
    const out = {};
    for (const [table, to] of Object.entries(moved)) {
        out[table] = (landed[table] || []).flatMap((r) => {
            const now = to(r), keys = Object.keys(now).filter((k) => JSON.stringify(now[k] ?? null) !== JSON.stringify(r[k] ?? null));
            return keys.length ? [{ id: r.id, old: Object.fromEntries(keys.map((k) => [k, r[k] ?? null])), new: Object.fromEntries(keys.map((k) => [k, now[k]])) }] : [];
        });
    }
    return out;
}

// The live accounts restored under a parent merged away since: each under the account it was merged into where the parent
// rule lets it stand there and nothing becomes a site by it, else at the top; one its own parent was merged into stands where
// that parent stood, as the merge put it. { writes: [{ id, old, new }], under, atTop }.
export function parentsFollowed(accounts, restoredIds) {
    const live = survivorsOf(accounts), was = new Map(accounts.map((a) => [a.id, a]));
    let rows = accounts, under = 0, atTop = 0;
    const above = (pid, selfId) => {
        for (let hop = 0, p = was.get(pid); p && hop < MERGE_HOPS; hop++, p = was.get(p.parentAccountId)) {
            const now = p.mergeArchived === true ? live.get(p.id) : p;
            if (now?.id !== selfId) return now?.id ?? null;
        }
        return null;
    };
    for (const id of restoredIds) {
        const a = was.get(id);
        if (!a || a.mergeArchived === true || was.get(a.parentAccountId)?.mergeArchived !== true) continue;
        const put = (parentId) => placeAccount(rows, { selfId: id, selfName: a.name, parentId, tier: a.accountTier, branch: true });
        let parentId = above(a.parentAccountId, id);
        let to = parentId ? put(parentId) : null;
        if (!to?.tiers || sitesMade(rows, to.tiers, { selfId: id, parentId }).length) { parentId = null; to = put(null); }
        if (parentId) under++; else atTop++;
        rows = withTiers(rows.map((r) => (r.id === id ? { ...r, parentAccountId: parentId } : r)), tierChanges(rows, to.tiers));
    }
    const writes = rows.flatMap((r) => {
        const old = was.get(r.id), keys = ['parentAccountId', 'accountTier'].filter((k) => (r[k] ?? null) !== (old[k] ?? null));
        return keys.length ? [{ id: r.id, old: Object.fromEntries(keys.map((k) => [k, old[k] ?? null])), new: Object.fromEntries(keys.map((k) => [k, r[k]])) }] : [];
    });
    return { writes, under, atTop };
}

export const followedWords = (n) => `${n} restored record${n === 1 ? '' : 's'} named an account or a contact merged into another since — ${n === 1 ? 'it names' : 'each names'} the one it was merged into now.`;
export const atTopWords = (n) => `${n} restored account${n === 1 ? '' : 's'} stood under an account merged away since, and can't stand under the one it was merged into — ${n === 1 ? 'it is' : 'each is'} at the top level now.`;

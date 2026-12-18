// reportScope.js — whose records Reports holds, by member id (state §0.361, B7 of docs/design/rep-deals/DESIGN.md;
// OPEN_ITEMS §1 item 8).
//
// Two narrowings, one after the other. The role GATE: an Admin and a Dispatcher read the whole org, a Manager their
// team and themselves, anyone else their own records (Jeff, 14 Dec, Q8: "Their own records by id only"). The Rep / Team
// / Territory SLICE picked above the tab. Each is a set of member app ids, or null — no narrowing — and a record is in
// it by its owner id, in this org (recordOwner.js): never by the name it carries, so a renamed member keeps their
// records, two members of one name are two people, and a record nobody owns is nobody's. Both once went by display name,
// and the slice reached the deals alone: "Total activities 23" stayed 23 as a manager stepped through every rep (0.67),
// the Leads tab never took it (0.68), and the tasks and Activity History's deals and tasks did not until §0.361.
//
// A team's members are the members' own side (teamId, the stored team name only where it is empty — Q9 A); a
// territory's are its list's, else the name on the profile. Pure: no React, no db.
import { NON_REP_ROLES, crmReadScope, isManager } from './roles.js';
import { memberIdOf, memberIdSet, inMembers, rosterById, hasNoMemberOwner } from './recordOwner.js';
import { teamIdOfMember, teamMemberIds, teamNamesOf, territoryNamesOf } from './teamMembership.js';
import { repChoices, territoryIdsOf } from './repFilter.js';
import { sellersOf } from './sellers.js';
import { accountsInReport } from './reportQuery.js';
import { unarchived, isMergeArchived, survivorOf } from './pickLink.js';

const listOf = (v) => (Array.isArray(v) ? v : []);
const nameOf = (m) => (typeof m?.name === 'string' && m.name.trim()) || '—';

// ── the two sets ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** The members whose records the viewer's role opens: null = the whole org. A viewer not known here opens none. */
export function gateIdsOf({ wholeOrg, manager, me, users, teams }) {
    if (wholeOrg) return null;
    const mine = memberIdSet([me]);
    if (!manager || mine.size === 0) return mine;
    const row = listOf(users).find((u) => memberIdOf(u) === memberIdOf(me));
    return memberIdSet([...teamMemberIds(teamIdOfMember(row, teams), users, teams), me]);
}

/** The gate a role opens, one rule for the Reports tab, Home's pinned reports (state §0.362) and a delivered report (§0.364): null = the whole org. */
export const roleGateOf = (role, { me, users, teams }) => gateIdsOf({ wholeOrg: crmReadScope(role) === 'all' && !isManager(role), manager: isManager(role), me, users, teams });

/** The members the slice picks — a rep by app id, a team by its id, a territory by its name; null = no slice. */
export function sliceIdsOf(slice, { users, teams, territories } = {}) {
    const { rep, team, territory } = slice || {};
    if (rep)       return memberIdSet([rep]);
    if (team)      return teamMemberIds(team, users, teams);
    if (territory) return territoryIdsOf([territory], users, territories);
    return null;
}

/** The slice on top of the gate: in both, or the one there is. */
export function bothIds(gate, slice) {
    if (gate === null) return slice;
    if (slice === null) return gate;
    return memberIdSet([...slice].filter((id) => gate.has(id)));
}

// ── what they narrow ─────────────────────────────────────────────────────────────────────────────────────────────────
/** The rows — deals, activities, leads or tasks — owned by a member of the set, in the org; null hands the list back. */
export function recordsIn(rows, ids, opts) {
    const list = listOf(rows);
    return ids === null ? list : list.filter((r) => inMembers(r, ids, opts));
}

/**
 * What a saved or built report runs over, for a set of members (null: no narrowing) — the tab's builder, Home's pinned
 * reports (state §0.362) and a delivered one (§0.364): the same report reads the same rows on all three. A Sales Rep's accounts are the ones they own.
 * `linkDeals` and `contacts` are the whole lists the viewer may read: whose a log is, for a report on one record
 * (state §0.363) — a member's call on a colleague's deal still stands on that deal's account.
 */
export function reportDataIn({ opportunities, accounts, contacts, leads, activities, settings }, ids, { orgId, role }) {
    const inOrg = { orgId };
    const deals = recordsIn(opportunities, ids, inOrg);
    return {
        opportunities: deals,
        accounts: accountsInReport(accounts, deals, ids, { ...inOrg, ownOnly: crmReadScope(role) !== 'all' }),
        allAccounts: listOf(accounts),
        linkDeals: listOf(opportunities),
        contacts: listOf(contacts),
        leads: recordsIn(leads, ids, inOrg),
        activities: recordsIn(activities, ids, inOrg),
        settings: settings || {},
    };
}

/**
 * The records a viewer may pick (state §0.363): Activity History's Account and Contact pickers, and the accounts, contacts
 * and deals a report's filter may name — one rule. The live ones of what their role reads, whatever slice is picked: the
 * whole org's for an Admin and a Dispatcher; a Manager's the accounts a report reads (accountsInReport), and the contacts
 * their gate's members own or one of those members' deals names — a contact merged into another as the one it was merged
 * into; anyone else's their own by id, nobody's not offered (Jeff, 14 Dec, Q8). `deals`: every deal the viewer can read.
 * → { accounts, contacts, deals }
 */
export function historyListsOf({ accounts, contacts, deals }, gate, { orgId, role }) {
    if (gate === null) return { accounts: unarchived(accounts), contacts: unarchived(contacts), deals: listOf(deals).filter(Boolean) };
    const inOrg = { orgId };
    const ownOnly = crmReadScope(role) !== 'all';
    const gated = recordsIn(deals, gate, inOrg);
    const all = listOf(contacts);
    const byId = new Map(all.filter(Boolean).map((c) => [c.id, c]));
    const live = (id) => { const c = byId.get(id); return isMergeArchived(c) ? survivorOf(c, all)?.id : id; };
    const named = new Set(ownOnly ? [] : gated.flatMap((o) => listOf(o.contactIds).map(live)));
    return {
        accounts: unarchived(accountsInReport(accounts, gated, gate, { ...inOrg, ownOnly })),
        contacts: unarchived(all).filter((c) => inMembers(c, gate, inOrg) || named.has(c.id)),
        deals: gated,
    };
}

/** The members of a list who are in the set; null is every member with an app id. */
export const membersIn = (users, ids) => listOf(users).filter((u) => {
    const id = memberIdOf(u);
    return !!id && (ids === null || (ids instanceof Set && ids.has(id)));
});

/**
 * The reps in scope, from the roster: "per rep" and the activity rhythm grid divide by and list every one of them, so a
 * rep who logged nothing is a row that can be flagged, never an absence (0.68). Active members in a rep role (Jeff, 14
 * Dec, Q12: a deactivated member is no rep here; src/utils/roles.js holds the roles that are none).
 * → [{ id, name }], by name.
 */
const ROSTER_EXCLUDED = new Set(NON_REP_ROLES);
export function repsInScopeOf(users, ids) {
    return membersIn(users, ids)
        .filter((u) => u.active !== false && !ROSTER_EXCLUDED.has(u.userType ?? u.role))
        .map((u) => ({ id: memberIdOf(u), name: nameOf(u) }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

/** The members who sell (sellers.js, §0.359 — as Sales Manager lists them) in scope: Performance's rows, and whose quotas a scope adds up. */
export const sellersIn = (users, deals, ids, opts) => membersIn(sellersOf(users, deals, opts), ids);

/**
 * The member list with the viewer's own role on their own row: a rep's list is the directory — names only — so the
 * viewer themselves read as no rep. A row that holds a role is never touched.
 */
export const withOwnRole = (users, me, role) => listOf(users).map((u) => (
    memberIdOf(me) && memberIdOf(u) === memberIdOf(me) && (u.userType ?? u.role) == null ? { ...u, userType: role } : u));

// ── the slicer's choices: [{ value, label }] ─────────────────────────────────────────────────────────────────────────
/** Pipeline's Rep box (repFilter.js) within the gate, the viewer among them: active reps, and every member owning one of these deals. */
export const repChoicesIn = (users, deals, gate, { orgId } = {}) => repChoices(membersIn(users, gate), deals, { orgId });

/** The teams, by id, that a member of the gate stands on. */
export function teamChoicesIn(users, teams, gate) {
    const held = new Set(membersIn(users, gate).map((u) => teamIdOfMember(u, teams)));
    return [...teamNamesOf(teams)]
        .filter(([id, name]) => held.has(id) && !!name)
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => a.label.localeCompare(b.label));
}

/** The territories a member stands in, by name (a territory on a profile alone has no id). */
export function territoryChoicesOf(users, territories) {
    const names = new Set(listOf(users).flatMap((u) => territoryNamesOf(u, territories)));
    return [...names].sort((a, b) => a.localeCompare(b)).map((name) => ({ value: name, label: name }));
}

/**
 * What a Manager's banner adds to "Showing your data": their team, by its name now — one no longer on the org's list by the
 * name on their own row, since the gate opens its members' records all the same; nothing for a Manager on no team.
 */
export function teamScopeWords(teamChoices, gate, me, users) {
    const listed = listOf(teamChoices).map((c) => c.label).join(', ');
    const others = gate instanceof Set && gate.size > 1;
    const row = others ? listOf(users).find((u) => memberIdOf(u) === memberIdOf(me)) : null;
    const name = listed || (typeof row?.team === 'string' ? row.team.trim() : '');
    return name ? ` and your team (${name})` : others ? ' and your team' : '';
}

/** The pick that stands: one the choices hold, else none — what is counted is what the box draws (a member removed, another org). */
export const pickIn = (choices, pick) => (pick && choices.some((c) => c.value === pick) ? pick : null);

// ── the no-owner line (§0.368; rep-deals PLAN step 29 — Jeff, 18 Dec: "Reports line (Recommended)") ──────────────────
/**
 * What Reports says beside its totals when won deals have no member owner (none, a removed member's id, a name no member
 * holds): Closed won counts them, and Team attainment — the sellers' own wins — does not. Counted over the won deals the
 * total is (`wonDeals`, the whole list, never a cut), the roster by id; null when there are none. No figure changes.
 */
export function noOwnerWinsLineOf(wonDeals, users) {
    const byId = rosterById(users);
    const none = listOf(wonDeals).filter((o) => hasNoMemberOwner(o, byId, 'opportunity'));
    if (!none.length) return null;
    const total = Math.round(none.reduce((s, o) => s + (parseFloat(o.arr) || 0), 0));
    const one = none.length === 1;
    return `Closed won includes ${none.length} won deal${one ? '' : 's'} ($${total.toLocaleString('en-US')}) with no member owner — ${one ? 'it counts' : 'they count'} toward no one's attainment.`;
}
/** Whom it is said to: an Admin or a Manager reading the whole company — no role gate and no slice (scopeIds null). */
export const showsNoOwnerLine = (role, scopeIds) => scopeIds === null && (role === 'Admin' || role === 'Manager');

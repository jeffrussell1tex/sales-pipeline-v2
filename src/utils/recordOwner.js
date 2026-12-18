// recordOwner.js — which records are a member's is one rule: their owner id (state §0.349, guide §18b179;
// OPEN_ITEMS "Left by §0.328" (c); Jeff, 13 Dec: "Rep-deals rule", then "All Recommended" to the design's
// fifteen questions, docs/design/rep-deals/).
//
// A record's member is its `ownerId` — the app user id (`usr_…`, users.id) the six owned tables carry
// (_ownership.mjs OWNER_ID_COLUMNS) and every GET hands the screens whole. The display name beside it
// (salesRep, assignedTo, author, accountOwner, assignedRep) is a LABEL: it was typed, or copied when the record
// was saved, and a rename moves no record (users.mjs writes only the users row). So a decision keyed on it drops
// a renamed member's records, pools two members of one name, and counts a name typed for nobody as somebody's.
// The digest, the alerts, the deal emails and the server's read scope already decide by id; this module is that
// rule for the screens and the functions alike.
//
// Pure: no React, no database, no imports. Functions import it as they import src/utils/roles.js.
//
// What "unassigned" means is decided by each reader, by a named function, never by accident:
//   - a figure counted against a member (quota, attainment, a leaderboard row, health): `isOwnedBy` /
//     `recordsOf` — an unassigned record is nobody's (Q1);
//   - a "Mine" list that shows the open pool too: `isMineOrOpen`; one that does not: `isOwnedBy` (Q3);
//   - an "Unassigned" choice in a filter or group: `hasNoMemberOwner` — no owner, a removed member's id, or a name
//     typed for no member, one meaning everywhere (Q2).
//
// Two ids must both be known to match: an unknown caller (null) never meets an unassigned row (null) — the
// `null === null` collision. A Clerk id handed in is no `usr_` id, so it matches nothing. A set of member ids is
// built here only (`memberIdSet`), so a null never enters one.

// ── ids ──────────────────────────────────────────────────────────────────────────────────────────────────────
export const APP_USER_ID_PREFIX = 'usr_';

// The one copy of the app-id check (was two: _ownership.mjs and activityView.js, which import it now).
export const isAppUserId = (v) =>
    typeof v === 'string' && v.startsWith(APP_USER_ID_PREFIX) && v.length > APP_USER_ID_PREFIX.length;

// A record's owner id, trimmed; null when it holds none.
export function ownerIdOf(record) {
    const v = record?.ownerId;
    if (typeof v !== 'string') return null;
    const id = v.trim();
    return id ? id : null;
}

// A member's app id — handed as the id itself or as a member row — only when it is one; else null.
export function memberIdOf(member) {
    const v = typeof member === 'string' ? member : member?.id;
    if (typeof v !== 'string') return null;
    const id = v.trim();
    return isAppUserId(id) ? id : null;
}

// Nobody's: no owner id at all. The open pool of a "Mine" list — not the "Unassigned" of a filter, which is
// hasNoMemberOwner.
export const isUnassigned = (record) => ownerIdOf(record) === null;

// The org check: when the caller names an org ({ orgId }), the record must be that org's; an org named as null
// (not loaded yet) or a record with no org fails closed. Not named, nothing is asked.
function inOrg(record, opts) {
    if (!opts || !Object.hasOwn(opts, 'orgId')) return true;
    return !!opts.orgId && record?.orgId === opts.orgId;
}

// ── counted against a member: strict ─────────────────────────────────────────────────────────────────────────
// This member's record: both ids known and equal, in the org named.
export function isOwnedBy(record, member, opts) {
    const me = memberIdOf(member);
    const owner = ownerIdOf(record);
    if (!me || !owner) return false;
    return owner === me && inOrg(record, opts);
}

// The member's own records of a list.
export function recordsOf(member, rows, opts) {
    if (!memberIdOf(member)) return [];
    return (rows || []).filter((r) => isOwnedBy(r, member, opts));
}

// ── "Mine" lists that show the open pool ─────────────────────────────────────────────────────────────────────
// The member's own record, or one nobody owns — nothing at all while the member is not known (the member is
// asked before the row, as alertsMe and dealVisibleTo ask).
export function isMineOrOpen(record, member, opts) {
    const me = memberIdOf(member);
    if (!me || !record || !inOrg(record, opts)) return false;
    const owner = ownerIdOf(record);
    return owner === null || owner === me;
}

// ── sets of members ──────────────────────────────────────────────────────────────────────────────────────────
// The app ids of a list of members (ids or rows); a member with no app id leaves no null behind. May be empty.
export function memberIdSet(members) {
    const out = new Set();
    for (const m of members || []) {
        const id = memberIdOf(m);
        if (id) out.add(id);
    }
    return out;
}

// Owned by a member of the set — an empty set matches nothing, an unassigned record never.
export function inMembers(record, idSet, opts) {
    if (!(idSet instanceof Set) || idSet.size === 0) return false;
    const owner = ownerIdOf(record);
    if (!owner || !isAppUserId(owner)) return false;
    return idSet.has(owner) && inOrg(record, opts);
}

// ── whose: the name drawn ────────────────────────────────────────────────────────────────────────────────────
// The display-name column per entity — a label, drawn and exported, never a key. _ownership.mjs re-exports it as
// OWNER_NAME_COLUMNS for the importer and the create paths, which resolve a typed name into an id at a write.
export const OWNER_NAME_KEYS = Object.freeze({
    opportunity: 'salesRep',
    account:     'accountOwner',
    lead:        'assignedTo',
    contact:     'assignedRep',   // NOT createdBy — that column does not exist
    task:        'assignedTo',
    activity:    'author',        // NOT repName — that column does not exist either
});

// A roster's members by app id. A screen hands in the team (the settings copy's list of members) once it was read
// (listLoads.js) — an unread roster reads every owner as a former member.
export function rosterById(users) {
    const out = new Map();
    for (const u of users || []) {
        const id = memberIdOf(u);
        if (id && !out.has(id)) out.set(id, u);
    }
    return out;
}

// Whose a record is, for drawing:
//   member — its owner is on the roster: that member's CURRENT name (a rename shows everywhere, no data rewrite);
//   former — an owner id no member holds now (a removed member): the stored name;
//   named  — no owner, a stored name (typed for no member): the stored name;
//   none   — neither.
export function ownerShownOf(record, byId, entity) {
    const id = ownerIdOf(record);
    const key = OWNER_NAME_KEYS[entity];
    const raw = key ? record?.[key] : undefined;
    const stored = typeof raw === 'string' ? raw.trim() : '';
    if (id) {
        const m = byId instanceof Map ? byId.get(id) : undefined;
        if (m) return { id, name: (typeof m.name === 'string' && m.name.trim()) || '—', kind: 'member' };
        return { id, name: stored, kind: 'former' };
    }
    if (stored) return { id: null, name: stored, kind: 'named' };
    return { id: null, name: '', kind: 'none' };
}

// The label a member's records are grouped under, by app id: their current name — and, where members share one (named before
// §0.196), their place among them by app id: the same words on screen and in an email, never an address.
export function memberLabels(byId) {
    const nameOf = (m) => (typeof m?.name === 'string' && m.name.trim()) || '—';
    const sharing = new Map();
    for (const [id, m] of byId) { const k = nameOf(m).toLowerCase(); sharing.set(k, [...(sharing.get(k) || []), id]); }
    const out = new Map();
    for (const ids of sharing.values()) ids.sort().forEach((id, i) => out.set(id, ids.length < 2 ? nameOf(byId.get(id)) : `${nameOf(byId.get(id))} (member ${i + 1} of ${ids.length} of this name)`));
    return out;
}

// The "Unassigned" of every filter choice and group: no member owns it (Q2).
export const hasNoMemberOwner = (record, byId, entity) => ownerShownOf(record, byId, entity).kind !== 'member';

// The one string a cell, card or group label draws (Q4).
export function ownerWords(shown) {
    switch (shown?.kind) {
        case 'member': return shown.name;
        case 'former': return shown.name ? `${shown.name} (former member)` : 'A former member';
        case 'named':  return `${shown.name} (not a member)`;
        default:       return 'Unassigned';
    }
}

// A record's owner as one line beside other facts (§0.368 — the task popups, "Left by §0.366" (i)): Q4's words by id, ''
// for none. `unread` — the team's load words while it was not read (listLoads.js unreadWords) — stands in for a former
// member: an unread roster reads every owner as one.
export function ownerLineWords(record, byId, entity, unread = '') {
    const shown = ownerShownOf(record, byId, entity);
    if (shown.kind === 'none') return '';
    if (shown.kind === 'former' && unread) return unread;
    return ownerWords(shown);
}

// A file's cell: the member's current name, else the stored text — never a suffix, so a file sent back through
// an import resolves by name as it does today (Q4).
export function ownerExportName(shown) {
    return shown?.kind === 'none' ? '' : shown?.name || '';
}

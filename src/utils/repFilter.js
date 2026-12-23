// Pipeline's Rep filter by owner id (state §0.355 — OPEN_ITEMS §1 item 8, B5 of docs/design/rep-deals/DESIGN.md;
// Jeff, 14 Dec: "Owners of deals", "Match nothing, say so", "Open as it is, Reset to All", "Hold it in the ledger").
// The screens' side of the rule (src/utils/recordOwner.js, which imports nothing): the choices a Rep box offers, how
// an entry of the filter or of a saved view is read, the held entry's words, the territory filter's members and words,
// and what the board says when the filter can match no deal. Pure — no React, no storage; the tests run it.
//
// An entry of the filter is one of:
//   ME              — "Me": whoever looks, by their app id here (memberIdSet: none while it is not known);
//   'usr_…'         — a member by app id;
//   HELD + name     — a saved view's name no member holds: matches no deal, drawn as itself, disabled (§0.320);
//   SHARED + name   — a saved view's name more than one member holds (members named before §0.196): the same.
import { NON_REP_ROLES } from './roles.js';
import { isAppUserId, memberIdOf, memberIdSet, ownerIdOf, rosterById, ownerShownOf, ownerWords } from './recordOwner.js';
import { territoryNamesOf, standsInTerritory } from './teamMembership.js';
import { viewingNameOf } from './viewingSlice.js';
import { heldWords } from './heldWords.js';

export const ME = '__me__';
export const ALL = '__all__';
export const HELD = 'name:';
export const SHARED = 'names:';

const nameOf = (m) => (typeof m?.name === 'string' && m.name.trim()) || '—';
const textOf = (v) => (typeof v === 'string' ? v.trim() : '');
const heldName = (entry) => (typeof entry !== 'string' ? null
    : entry.startsWith(SHARED) ? entry.slice(SHARED.length)
    : entry.startsWith(HELD) ? entry.slice(HELD.length) : null);

// Members who share a name (named before §0.196) are told apart: by their email (one per member in an org), else
// by their place among the namesakes — never two choices that read alike.
function toldApart(out) {
    const count = new Map();
    for (const c of out) count.set(c.label, (count.get(c.label) || 0) + 1);
    const seen = new Map();
    return out.map(({ value, label, email }) => {
        const k = count.get(label);
        if (k < 2) return { value, label };
        const i = (seen.get(label) || 0) + 1; seen.set(label, i);
        return { value, label: email ? `${label} (${email})` : `${label} (member ${i} of ${k} of this name)` };
    });
}

// Every member of a list as a box's choices, by name — for a box whose members another rule picked (Reports' scorecard:
// who sells in scope; Recommendations: the gate's).
export const memberChoices = (members) => toldApart([...rosterById(members)]
    .map(([id, m]) => ({ value: id, label: nameOf(m), email: textOf(m.email) }))
    .sort((a, b) => a.label.localeCompare(b.label)));

// The Rep box's choices, { value: app id, label: current name }, by name: every active rep (a role off the non-rep
// list, as today), and every member who owns one of the deals handed in — every pipeline's deals the viewer's role
// sees, in this org — whatever their role or standing (Jeff: "Owners of deals" — UKG's Admin-owned deals stay
// pickable); never a name taken off a deal; the viewer left out (they are "Me"). No org known: no deal counts.
export function repChoices(users, deals, { me, orgId } = {}) {
    const meId = memberIdOf(me);
    const byId = rosterById(users);
    const owners = new Set();
    for (const d of Array.isArray(deals) ? deals : []) {
        if (!orgId || d?.orgId !== orgId) continue;
        const id = ownerIdOf(d);
        if (id && byId.has(id)) owners.add(id);
    }
    const out = [];
    for (const [id, m] of byId) {
        if (id === meId) continue;
        const rep = m.active !== false && !NON_REP_ROLES.includes(m.userType ?? m.role);
        if (rep || owners.has(id)) out.push({ value: id, label: nameOf(m), email: textOf(m.email) });
    }
    out.sort((a, b) => a.label.localeCompare(b.label));
    return toldApart(out);
}

// One entry of the filter or of a saved view, read. ME, an app id and a held entry stand as they are; a name (a view
// saved before §0.355 holds the rep by name, "Me" as the saver's name) is the ONE member of exactly that name, trimmed
// — none or more than one is held; a blank or anything else is nothing (a saved [null] reads as no filter).
export function repEntryOf(entry, users) {
    if (entry === ME || isAppUserId(entry)) return entry;
    if (typeof entry !== 'string') return null;
    const held = heldName(entry);
    if (held != null) return held.trim() ? entry : null;
    const name = entry.trim();
    if (!name) return null;
    const hits = (Array.isArray(users) ? users : []).filter((u) => memberIdOf(u) && typeof u.name === 'string' && u.name.trim() === name);
    if (hits.length === 1) return memberIdOf(hits[0]);
    return (hits.length ? SHARED : HELD) + name;
}

export const repEntriesOf = (entries, users) =>
    (Array.isArray(entries) ? entries : []).map((e) => repEntryOf(e, users)).filter(Boolean);

// What a saved view stores of an entry: a held one as its plain name, read again when the view is applied (a member
// who has the name by then is found); ME and ids as they are.
export const savedRepOf = (entry) => heldName(entry) ?? entry;

// A saved view, applied: every filter it holds, the rep read by id — a held rep matches no deal and the view's other
// filters still apply (Jeff: "Match nothing, say so").
export const viewFiltersOf = (view, users) => ({
    preset: view?.preset || null,
    quarter: view?.quarter || [],
    stage: view?.stage || [],
    rep: repEntriesOf(view?.rep, users),
    territory: (Array.isArray(view?.territory) ? view.territory : []).map(textOf).filter(Boolean),   // trimmed: a box's option
});

// The members the filter picks, as a set (memberIdSet: never a null): ME is the viewer while they are known; a held
// entry picks no one. A filter with entries and an empty set matches no deal (inMembers).
export const repIdsOf = (entries, me) =>
    memberIdSet((Array.isArray(entries) ? entries : []).map((e) => (e === ME ? memberIdOf(me) : isAppUserId(e) ? e : null)));

// The Rep box's value for the filter as it stands (Jeff: "Open as it is"): none is All; ME, or the viewer's own id, is
// Me; any other entry is itself.
export function repDraftOf(entries, me) {
    const first = Array.isArray(entries) ? entries[0] : undefined;
    if (!first) return ALL;
    const meId = memberIdOf(me);
    if (first === ME || (meId && first === meId)) return ME;
    return first;
}

// The words for an entry the choices leave out — drawn as itself, disabled (§0.320): a held name; a member not among
// the choices by their current name; an id no member holds in Q4's words. Null when the choices hold it.
export function heldRepWords(entry, choices, users) {
    if (!entry || entry === ME || entry === ALL) return null;
    if ((choices || []).some((c) => c.value === entry)) return null;
    const held = heldName(entry);
    if (held != null) return entry.startsWith(SHARED) ? `${held} (more than one member has this name)` : `${held} (not a member)`;
    const byId = rosterById(users);
    if (byId.has(entry)) return nameOf(byId.get(entry));
    return ownerWords(ownerShownOf({ ownerId: entry }, byId, 'opportunity'));
}

// The first held entry of a saved view's rep, in words — its chip greyed (Jeff: "Match nothing, say so").
export function heldRepOfView(viewRep, users) {
    const held = repEntriesOf(viewRep, users).find((e) => heldName(e) != null);
    return held ? heldRepWords(held, [], users) : null;
}

// Every territory the org has: the saved list's names and every one a member stands in (its list, else the profile's
// name — territoryNamesOf; Jeff, 13 Dec: "List, then name"), trimmed, by name. A plain-string entry of the list is its
// own name, as the other screens read it (columnFit.js LIST_NAME_LIMITS, `bare`).
export function territoriesKnownOf(users, territories) {
    const names = new Set();
    for (const t of Array.isArray(territories) ? territories : []) { const n = textOf(typeof t === 'string' ? t : t?.name); if (n) names.add(n); }
    for (const u of Array.isArray(users) ? users : []) for (const n of territoryNamesOf(u, territories)) names.add(n);
    return [...names].sort((a, b) => a.localeCompare(b));
}

// The members the Territory filter picks, by app id: each one who stands in a territory named (its list, else the
// profile's name — standsInTerritory). A territory no member stands in picks no one: it matches no deal.
export const territoryIdsOf = (names, users, territories) =>
    memberIdSet((Array.isArray(users) ? users : []).filter((u) => (Array.isArray(names) ? names : []).some((t) => standsInTerritory(u, t, territories))));

// The Territory box's words for a value its options leave out — drawn as itself, disabled (§0.320): a territory the
// org has, as it is (a Sales Rep's box, which offers none); one the org no longer has, said.
export function heldTerritoryWords(value, options, known) {
    if (!value || value === ALL) return null;
    if ((options || []).includes(value)) return null;   // a view's territory is applied trimmed (viewFiltersOf)
    if ((known || []).includes(textOf(value))) return value;
    return heldWords(value, 'not in your territories');
}

// What the board says when the Rep filter, or Mine, can show none of the deals it is asked for — kept beside the
// board while it holds (never a timer). `slice` is the Viewing slice's member id, when one is set. Null when there
// is nothing to say.
export function repFilterNote(entries, { me, users, mine = false, slice = null }) {
    const list = Array.isArray(entries) ? entries : [];
    const meId = memberIdOf(me);
    const held = list.find((e) => heldName(e) != null);
    if (held) {
        const name = heldName(held);
        return held.startsWith(SHARED)
            ? `More than one member is named "${name}", so this filter's Rep matches no deal — pick the rep again.`
            : `No member is named "${name}", so this filter's Rep matches no deal — pick the rep again.`;
    }
    const viewed = slice ? viewingNameOf(slice, users) : null;
    // "All reps" is the Rep box's choice; "All" the Mine / All switch's.
    if (!meId && list.includes(ME)) {
        return 'You have no member record in this organization, so "Me" shows no deal — '
            + (slice ? `choose All reps to see ${viewed}'s.` : mine ? 'choose All reps, and All, to see every deal you can.' : 'choose All reps to see every deal you can.');
    }
    if (!meId && mine && !slice) {
        return 'You have no member record in this organization, so Mine shows no deal — choose All to see every deal you can.';
    }
    const byId = rosterById(users);
    const whoOf = (id) => (byId.has(id) ? nameOf(byId.get(id)) : 'a former member');   // the box's words for an id no member holds
    if (slice) {
        // Under a slice the board is the viewed rep's deals alone: a Rep filter naming anyone else matches none of them.
        // Clear leaves Mine as it was, and Mine shows no other member's deals: then All too.
        const other = list.find((e) => (e === ME ? meId : isAppUserId(e) ? e : null) !== slice && (e === ME || isAppUserId(e)));
        if (other) {
            return other === ME
                ? `You are viewing ${viewed}'s pipeline, so the Rep filter "Me" shows none of their deals — choose All reps, or Clear to see your own.`
                : `You are viewing ${viewed}'s pipeline, so the Rep filter on ${whoOf(other)} shows none of their deals — choose All reps, or Clear${mine ? ' and choose All' : ''} to see ${whoOf(other)}'s.`;
        }
        return null;
    }
    if (mine) {
        const other = list.find((e) => isAppUserId(e) && e !== meId);
        if (other) return `Mine shows your own deals and unassigned ones — choose All to see ${whoOf(other)}'s.`;
    }
    return null;
}

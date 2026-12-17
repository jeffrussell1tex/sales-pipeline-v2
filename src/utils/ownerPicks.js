// ownerPicks.js — the members a screen offers to own a record (state §0.365, the review; guide §18b179 rule 16).
//
// Since §0.365 the server refuses an owner named anew who is not an ACTIVE member of the org who has JOINED
// (src/utils/ownerDecide.js step 9; _lib.mjs asMember / isOpenInvitationRow): a deactivated member, and an invitation not
// yet accepted — stored `active: false` with the status Invited, or reactivated before joining (`active` true, no login,
// still Invited). The screens still offered the whole roster (the team list the app loads holds every row), so LeadModal's round-robin
// and LeadsTab's Auto-assign handed leads to an invitation — whose 0 leads ranked it first — and every such save was
// refused. One rule for every screen that picks a member to send as an owner: the lead window's routing and its manual
// list, the Leads tab's picker, Distribute and Auto-assign, the deal window's Sales Rep, the contact rail's Assign Rep
// and the task rail's Assigned To. A held value the picks leave out is drawn as itself, disabled — seen, never picked
// anew (state §0.320) — and an untouched save keeps it (the server never asks a held name).
// The account rail's Assign Rep is not an owner: it is a typed label with a box of its own (state §0.356 — an account's
// owner is its `ownerId`, which no single account save names, the owner rule never asking the label). Its suggestions
// are narrowed to the same members as a courtesy, its held label said beside it; its typeahead still takes any text.
//
// Pure: the team list's rows as the screens hold them (users.mjs flatten — `active`, `clerkUserId` and the profile's `status` on the row).

// An invitation not yet accepted: no login, its status Invited (as the server's isOpenInvitationRow reads a stored row).
export const isOpenInvitation = (u) => !!u && !u.clerkUserId && /^invited$/i.test(String(u.status ?? u.profile?.status ?? '').trim());

// May own records named anew: active, and joined.
export const mayOwnRecords = (u) => !!u && u.active === true && !isOpenInvitation(u);

// The members a screen offers, each with a name; `keep` the screen's own role rule (a lead's no ReadOnly, a rail's no
// manager roles), applied after the rule above.
export const ownerPicksOf = (users, { keep } = {}) =>
    (Array.isArray(users) ? users : []).filter((u) => u && String(u.name ?? '').trim() && mayOwnRecords(u) && (!keep || keep(u)));

// Their names, each once, sorted — the lists the name pickers draw.
export const ownerPickNamesOf = (users, opts) => [...new Set(ownerPicksOf(users, opts).map((u) => u.name))].sort();

// A name the record holds that the picks leave out — drawn as itself, disabled (state §0.320); null when it is a pick,
// or none is held.
export const heldOwnerPick = (held, names) => {
    const h = String(held ?? '').trim();
    return h && !(names || []).includes(h) ? h : null;
};

// The words beside a held owner the picks leave out.
export const HELD_OWNER_WORDS = 'not an active member — kept as it is; pick an active member to change it';

// The picks as { id, name } — the Leads tab's picker, Distribute and Auto-assign — sorted by name.
export const ownerRefsOf = (users, opts) =>
    ownerPicksOf(users, opts).map((u) => ({ id: u.id, name: u.name })).filter((r) => r.id).sort((a, b) => String(a.name).localeCompare(String(b.name)));

// The lead window's round-robin (it was LeadModal.jsx computeRouting): of the picks, the one holding the fewest leads,
// counted by the name each lead is assigned to — first by name on a tie. Null when no member may own a lead.
export function leadRoutingOf(names, leads) {
    if (!Array.isArray(names) || names.length === 0) return null;
    const loads = {};
    names.forEach((r) => { loads[r] = 0; });
    (leads || []).forEach((l) => { if (l && l.assignee && loads[l.assignee] !== undefined) loads[l.assignee]++; });
    const sorted = [...names].sort((a, b) => (loads[a] || 0) - (loads[b] || 0));
    const assignee = sorted[0];
    return { assignee, load: loads[assignee] || 0, rrPos: names.indexOf(assignee) + 1, total: names.length, rule: 'Round-robin' };
}

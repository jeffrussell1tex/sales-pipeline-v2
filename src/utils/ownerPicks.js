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
// The account rail's Assign Rep is not an owner: it is a typed label with a box of its own (state §0.356; rep-deals Q10 A —
// the owner rule never asks the label). Since §0.368 (A2) an account's owner, its `ownerId`, is picked on the rail by id —
// the Owner select beside the Assign Rep, on the rule below — and an untouched Owner sends neither owner key. The Assign
// Rep's suggestions stay as built (a courtesy list; it takes any text), and a name they leave out is said as kept,
// never as "not an active member" — it may be an Admin's or a Manager's (HELD_LABEL_WORDS; F-6 of the §0.368 critique).
//
// Pure: the team list's rows as the screens hold them (users.mjs flatten — `active`, `clerkUserId` and the profile's `status` on the row).
//
// Since §0.366 (B12c-f; OPEN_ITEMS "Left by §0.365" (a), (h), (j), (n), (o); Jeff, 17 Dec, Q1-Q6) a picker offers members
// BY ID and sends the member's id with the owner it opened on, never a name: the deal window, the task rail and the
// contact rail draw OwnerSelect (src/components/ui/OwnerSelect.jsx), the Leads pickers their own lists, every one over
// the rule below — Pipeline's rule + you (accountOwner.js ownerChoicesOf, the one role rule; Q16 A) for a deal, a
// contact and a lead, every member for a task (Q17 A), each kept only where the member may own records named anew.
import { ownerChoicesOf } from './accountOwner.js';
import { memberChoices, repChoices } from './repFilter.js';
import { rosterById, ownerShownOf, ownerWords, ownerIdOf, memberIdOf, recordsOf, OWNER_NAME_KEYS } from './recordOwner.js';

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
// Beside a held owner who IS an active member, not offered to this viewer (the review of §0.366).
export const HELD_MEMBER_WORDS = 'kept as it is';
// Beside the account rail's Assign Rep (a typed label) when its suggestions leave the name out (§0.368, F-6): it says
// nothing of who the name is — the list leaves out every active Admin and Manager, and telling would decide by a name.
export const HELD_LABEL_WORDS = 'kept as it is — not one of the names offered here';

// ── §0.366: by id ────────────────────────────────────────────────────────────────────────────────────────────────

// Of a list of choices { value: app id, label }, the members who may own records named anew (active, joined).
const mayOwnOf = (choices, byId) => (choices || []).filter((c) => mayOwnRecords(byId.get(c.value)));
const byLabel = (a, b) => String(a.label).localeCompare(String(b.label)) || String(a.value).localeCompare(String(b.value));

// Who a deal's, a contact's or a lead's picker offers (CRITIQUE G5 — one composition, no third copy of the role rule):
// Pipeline's rule + you (ownerChoicesOf: a role reading the whole org gets every active rep, every member owning one of
// `records` in the org, and the viewer; any other role the viewer alone), kept only where the member may own records
// named anew; `also` (the member '+ New Rep' just made) under the same filter. [{ value: app id, label }] by label.
export function ownerOptionsOf(users, records, { me, orgId, wholeOrg = false, also = [] } = {}) {
    const byId = rosterById(users);
    const out = mayOwnOf(ownerChoicesOf(users, records, { me, orgId, wholeOrg }), byId);
    for (const id of Array.isArray(also) ? also : []) {
        const m = byId.get(memberIdOf(id));
        if (wholeOrg && m && mayOwnRecords(m) && !out.some((c) => c.value === m.id)) out.push({ value: m.id, label: String(m.name ?? '').trim() || '—' });
    }
    return out.sort(byLabel);
}

// Who a task's Assigned To offers (Q17 A): every member who may own records, namesakes told apart.
export const taskOwnerOptionsOf = (users) => memberChoices(ownerPicksOf(users));

// Who the round-robin hands a lead to (Q3 "Reps + lead owners"): every active joined Sales Rep by Pipeline's role rule
// (repChoices — never a third copy) and every member who already owns a lead of the org, active and joined; the viewer
// as any other member, never added.
export const leadRouteOptionsOf = (users, leads, { orgId } = {}) =>
    mayOwnOf(repChoices(users, leads, { orgId }), rosterById(users)).sort(byLabel);

// The value a picker holds for a record owned by a name no member holds (`named`): drawn as itself, disabled — never
// an id, so a name equal to a member's is never drawn as that member (OPEN_ITEMS "Left by §0.365" (h)).
export const HELD_NAME = '__held_name__';

// What a picker holds that its options leave out, drawn as itself, disabled (state §0.320): { value, label } — a
// `named` owner, a former member's id, a member who may not own anew; null for none or an option.
// `unread` (§0.368, F-10 — unreadWords(loads, ['users'])): while the team was not read every owner reads as a former
// member; the stored owner is drawn as the load's words instead, and the screen holds its picker (disabled) meanwhile.
export function heldOwnerOption(record, entity, options, users, { unread = '' } = {}) {
    const shown = ownerShownOf(record, rosterById(users), entity);
    if (shown.kind === 'none') return null;
    if (shown.kind !== 'named' && (options || []).some((o) => o.value === shown.id)) return null;
    // The team not read (§0.368, F-10): the owner held as the load's words — no member, name or former member judged yet.
    if (unread) return { value: shown.kind === 'named' ? HELD_NAME : shown.id, label: unread };
    if (shown.kind === 'named') return { value: HELD_NAME, label: `${shown.name} (not a member) — kept as it is; pick a member to change it` };
    if (shown.kind === 'former') return { value: shown.id, label: `${ownerWords(shown)} — kept as it is; pick a member to change it` };
    // An active member the viewer is not offered (a viewer offered herself alone): kept, never called inactive (the review).
    if (mayOwnRecords(rosterById(users).get(shown.id))) return { value: shown.id, label: `${shown.name} — ${HELD_MEMBER_WORDS}` };
    return { value: shown.id, label: `${shown.name} — ${HELD_OWNER_WORDS}` };
}

// An import's "Rows with no … go to:" as drawn and sent (state §0.369; the review of §0.369): the member it holds — the one
// picked, '' for Unassigned, else what it opens on: an account's Unassigned (Jeff, 18 Dec: "Unassigned"), a deal's and a
// contact's the viewer (Me: the importer by id), none when the viewer has no row here — and, where its options leave that member out, the member held, drawn as itself, disabled (state §0.320): the
// load's words while the team is unread (no option yet holds even Me), else who it is "(not in your choices)" — a member
// picked who since may not own records. The select and the send read the one value: what is drawn is what is sent.
export function blankChoiceOf({ pick = null, me = null, entity, options, users, unread = '' } = {}) {
    const value = pick ?? (entity === 'account' ? '' : me || null);
    if (!value || (options || []).some((o) => o.value === value)) return { value, held: null };
    return { value, held: { value, label: unread || `${ownerWords(ownerShownOf({ ownerId: value }, rosterById(users), entity))} (not in your choices)` } };
}

// The value a picker opens on for a stored record: its owner id, HELD_NAME for a name no member holds, '' for none.
export function openedOwnerOf(record, entity) {
    const id = ownerIdOf(record);
    if (id) return id;
    const name = record?.[OWNER_NAME_KEYS[entity]];
    return typeof name === 'string' && name.trim() ? HELD_NAME : '';
}

// The owner id a picker's value stands for: none for a held name and for none.
export const openedIdOf = (v) => (typeof v === 'string' && v && v !== HELD_NAME ? v : null);

// What a save sends of the owner (§0.366): { set: onto the body, leave: the keys leaveOut drops }.
//   an edit left as it opened (a held value too)    set {}                                      leave [ownerId, name]
//   an edit, a member picked                         set { ownerId, fromOwnerId: as it opened }  leave [name]
//   an edit, blank picked (a clear)                  set { ownerId: null, fromOwnerId }          leave [name]
//   an edit opened on a held name, blank picked      set { ownerId: null, [name]: '', from null } leave []
//   a create                                         set { [name]: '', ownerId when picked }     leave []
// `again`: an owner went out in a save whose answer proved nothing (state §0.372) — put back to the one it opened on, it is
// sent, for the first may have landed. Where it did, the server answers 409 stale naming who has it now, and the next press
// stores the pick (§18b179 rule 17); where it did not, nothing is named anew.
// A create's name is sent blank (CRITIQUE A3): a seed's name is never named anew beside the id; the server writes the
// member's own. A create naming no one is the caller's.
export function ownerSaveOf({ picked, opened, create, entity, again = false }) {
    const nameKey = OWNER_NAME_KEYS[entity];
    if (!nameKey) throw new Error(`ownerSaveOf: no owner on '${entity}'`);
    const id = openedIdOf(picked);
    if (create) return { set: { [nameKey]: '', ...(id ? { ownerId: id } : {}) }, leave: [] };
    if ((picked === opened && !again) || picked === HELD_NAME) return { set: {}, leave: ['ownerId', nameKey] };
    // A clear of a record held by a name no member holds (the review of §0.366): its owner id is already none, so the id
    // alone names nothing anew and the name stood, the save answered 200 — the name is sent blank too, a clear.
    if (opened === HELD_NAME && !id) return { set: { ownerId: null, [nameKey]: '', fromOwnerId: null }, leave: [] };
    return { set: { ownerId: id, fromOwnerId: openedIdOf(opened) }, leave: [nameKey] };
}

// The blank a record's picker offers (the review of §0.366; Q6 "Screen only"): an edit may take the owner off
// (Unassigned) — a contact's and, since §0.368, an account's only for a role reading the whole org, a Sales Rep offered
// herself alone (Jeff, 18 Dec: "Screen only, file it"); a create opens on the viewer, "Me" (the server's caller) only
// where the viewer is not offered. Null offers none.
export function ownerBlankOf({ entity, create, wholeOrg = false, options, me }) {
    if (!create) return (entity === 'contact' || entity === 'account') && !wholeOrg ? null : 'Unassigned';
    const offered = typeof me === 'string' && !!me && (options || []).some((o) => o.value === me);
    return offered ? null : 'Me';
}

// The Closed Lost dialog's words when the deal's Sales Rep changed after the deal window opened (the review of §0.366):
// the dialog has no Sales Rep of its own and the window is closed, so it never says "Check the Sales Rep" — it says who
// has the deal now and what its next press does (the pick, as Q1 decided), or Cancel.
export const lostMovedWords = (current) => {
    const now = current?.name || (current?.ownerId ? 'another member' : 'no one (unassigned)');
    return `Not saved as Closed Lost — this deal's Sales Rep was changed to ${now} after you opened it. Save again to save it as Closed Lost with the Sales Rep you chose in the deal window, or Cancel to leave the deal as it is.`;
};

// Auto-assign's one notice of the leads someone assigned after the list loaded (Q1): never one toast per lead.
export const autoAssignTallyWords = (done, moved) =>
    `${done} lead${done === 1 ? '' : 's'} assigned. ${moved} ${moved === 1 ? 'had been assigned by someone else after this list loaded — left as it is' : 'had been assigned by someone else after this list loaded — left as they are'}.`;

// A new record's seed, split (§0.368, F-1): the member it names — read once, for the picker to open on when it offers
// them — and the rest of the form, without the seed's owner keys. A create sends ownerSaveOf's owner keys alone: a seed's
// `ownerId` left in the form went out beside a picker reading "Me" (the team not read yet, or the member not offered), and
// the task landed on the viewed rep while the rail said it was the viewer's.
export function seedOwnerOf(seed, entity) {
    const nameKey = OWNER_NAME_KEYS[entity];
    if (!nameKey) throw new Error(`seedOwnerOf: no owner on '${entity}'`);
    const { ownerId, fromOwnerId: _from, ownerNote: _note, [nameKey]: _name, ...form } = seed || {};
    return { ownerId: memberIdOf(ownerId), form };
}

// The owner a stale refusal names (dbWrite's `current`), as a picker's opened value: its id, else none.
export const adoptedOwnerOf = (current) => (current && typeof current.ownerId === 'string' && current.ownerId ? current.ownerId : '');

// A lead's Convert seeds the deal's Sales Rep (CRITIQUE A8 — today's behaviour kept): a Sales Rep herself; else the
// lead's owner when the deal window offers them; else the viewer when the lead has no owner; else none, with words
// naming who has it. { value: app id or '', note }.
export function convertOwnerSeedOf(lead, options, { me, users, wholeOrg }) {
    const meId = memberIdOf(me);
    const offered = (id) => !!id && (options || []).some((o) => o.value === id);
    if (!wholeOrg) return { value: offered(meId) ? meId : '', note: null };
    const shown = ownerShownOf(lead, rosterById(users), 'lead');
    if (shown.kind === 'member' && offered(shown.id)) return { value: shown.id, note: null };
    if (shown.kind === 'none') return { value: offered(meId) ? meId : '', note: null };
    return { value: '', note: `This lead was assigned to ${ownerWords(shown)}, who cannot be given deals here — choose the Sales Rep.` };
}

// The picks as { id, name } — the Leads tab's picker, Distribute and Auto-assign — from a picker's options.
export const ownerRefsOf = (options) => (options || []).map((o) => ({ id: o.value, name: o.label }));

// The round-robin (Distribute's Auto-assign, the lead window's routing): of the options, the one holding the fewest of
// the org's leads, counted by owner id — first by label, then id, on a tie. Null when no member may own a lead.
export function leadRoutingOf(options, leads, { orgId } = {}) {
    const list = Array.isArray(options) ? [...options].sort(byLabel) : [];
    if (list.length === 0) return null;
    const load = (o) => recordsOf(o.value, leads, { orgId }).length;
    const sorted = list.map((o) => ({ o, n: load(o) })).sort((a, b) => a.n - b.n);
    const { o: assignee, n } = sorted[0];
    return { assignee, load: n, rrPos: list.indexOf(assignee) + 1, total: list.length, rule: 'Round-robin' };
}

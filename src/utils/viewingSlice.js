// viewingSlice.js — the Viewing slice is one rule (state §0.354, B4 of the rep-deals rule; docs/design/rep-deals/DESIGN.md
// B4; ANSWERS.md Q5 A; Jeff, 14 Dec: "Add the banner (Recommended)").
//
// Sales Manager's "Pipeline" and "Their pipeline" set the slice to a rep's app id (users.id) — never their name, which is a
// label (recordOwner.js). It narrows two screens only, the Pipeline board and the Tasks tab, to that rep's own records by
// owner id in this org, whatever Mine or All says there; Home, Reports and Quick log never read it. Each screen it narrows
// says so (ViewingBanner) with the rep's current name and a Clear. The slice is the org's (useOrgBoundState): an org
// switch clears it.
//
// Pure: no React.
import { recordsOf, memberIdOf, rosterById } from './recordOwner.js';

export const UNKNOWN_MEMBER = 'Unknown member';

// The rows a narrowed screen draws: with a slice set, the viewed rep's own by owner id in this org (an id that is no app
// id, or an org not known yet, leaves none — the rule fails closed); with none set, every row handed in.
export function slicedTo(rows, viewingRep, orgId) {
    if (!viewingRep) return rows || [];
    return recordsOf(viewingRep, rows, { orgId });
}

// The viewed rep's current name, by id on this org's roster (a rename shows at once); "Unknown member" for an id no
// member holds — a member removed since the slice was set.
export function viewingNameOf(viewingRep, users) {
    const id = memberIdOf(viewingRep);
    const m = id ? rosterById(users).get(id) : null;
    if (!m) return UNKNOWN_MEMBER;
    return (typeof m.name === 'string' && m.name.trim()) || '—';
}

// The banner's words: "Viewing pipeline for Karen Russell", "Viewing tasks for Karen Russell".
export const viewingWords = (what, name) => `Viewing ${what} for ${name}`;

// Whom the slice is for while the team has not been read: never "Unknown member" (that says no member holds the id).
export const MEMBER_NOT_READ = 'a member';

// ── §0.368 (A1 of the rep-deals follow-ups; OPEN_ITEMS "Filed by B4") ────────────────────────────────────────────────
// A move that carries the slice. Sales Manager's "Pipeline" and "Their pipeline" ask App for the board WITH the slice
// (the move's `{ viewing: <the rep's app id> }`). Until §0.368 they set it themselves before the move, and the leave
// guard's Stay here (an unsaved Sales Manager draft) dropped the move and left the slice set with no banner. The slice
// is set only once its move is taken — at once, or by the guard's Save and continue / Discard and continue — never on
// Stay here (the move dropped), never in an org since left; a plain move carries none and leaves a slice as it stands.
export const pendingMoveOf = (tab, opts, orgId) => ({
    tab, orgId: orgId ?? null,
    ...(opts && Object.hasOwn(opts, 'viewing') ? { viewing: memberIdOf(opts.viewing) } : {}),
    // A pipeline the move opens the board on (state §0.387: a notice's Show), set as the move is taken, as the slice is.
    ...(opts && typeof opts.pipeline === 'string' && opts.pipeline ? { pipeline: opts.pipeline } : {}),
    // The accounts the Accounts tab opens on (state §0.414: a Settings segment's or industry's; accountGroups.js), likewise.
    ...(opts && opts.accounts ? { accounts: opts.accounts } : {}),
    // The job Dispatch opens on (state §0.441: a quote card's Open job), likewise.
    ...(opts && typeof opts.job === 'string' && opts.job ? { job: opts.job } : {}),
});
// What a taken move does in the org on screen: null — nothing (none held, or pressed in another org); else its tab, and
// whether it sets the slice and to whom — a move naming `viewing` sets it, to the member's app id; one that is no app id
// (a name) clears it, never a slice by name; a move naming none leaves the slice as it stands.
export function arrivalOf(pending, orgId) {
    if (!pending || pending.orgId !== (orgId ?? null)) return null;
    return { tab: pending.tab, setsSlice: Object.hasOwn(pending, 'viewing'), viewing: pending.viewing ?? null, ...(pending.accounts ? { accounts: pending.accounts } : {}),
        ...(pending.pipeline ? { pipeline: pending.pipeline } : {}), ...(pending.job ? { job: pending.job } : {}) };
}

// Under a slice a new deal made on the board, and a new task made on the Tasks tab, open on the viewed rep by app id
// (OPEN_ITEMS "Filed by B4"; the buttons and the N / O / T keys on those screens alike). The seed names the member alone —
// the window decides whether it offers them, and says why where it does not (sliceSeedNoteOf). Null with no slice, or
// on any other screen — which also clears a seed left from before.
export const SLICE_SCREENS = Object.freeze({ deal: 'pipeline', task: 'tasks' });
export function sliceSeedOf(viewingRep, { kind, tab } = {}) {
    const id = memberIdOf(viewingRep);
    if (!id || SLICE_SCREENS[kind] !== tab) return null;
    return { ownerId: id };
}

// What a new record's window says of a slice seed it does not offer (a deactivated rep, an invitation, a member removed
// since): null when it offers them (it opens on them) or has no seed; while the team was not read, the load's words
// (`unread`, unreadWords(loads, ['users'])) — an unread team offers no one, so it is never "cannot be given" (F-2).
export function sliceSeedNoteOf(kind, seed, options, { users, unread = '' } = {}) {
    const id = memberIdOf(seed?.ownerId);
    if (!id || (options || []).some((o) => o.value === id)) return null;
    if (unread) return unread;
    const name = viewingNameOf(id, users);
    if (kind === 'deal') return name === UNKNOWN_MEMBER
        ? 'You are viewing a member who is no longer in this organization — choose the Sales Rep.'
        : `You are viewing ${name}, who cannot be given deals here — choose the Sales Rep.`;
    return name === UNKNOWN_MEMBER
        ? 'You are viewing a member who is no longer in this organization — this task is yours unless you choose another member.'
        : `You are viewing ${name}, who cannot be given tasks here — this task is yours unless you choose another member.`;
}

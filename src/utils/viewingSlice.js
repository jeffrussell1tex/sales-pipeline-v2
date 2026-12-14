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

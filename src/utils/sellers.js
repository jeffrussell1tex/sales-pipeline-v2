// sellers.js — who sells is one rule (state §0.359, guide §18b183; Jeff, 15 Dec: "build A" — "Sales Manager and the
// Monday email would list every Sales Rep, plus anyone else who owns a deal"). A deal an Admin owned counted in no row
// and no Team total: the ledger and the digest listed role-User members alone, and said nothing (UKG's won $69,500).
//
// The members a sales ledger lists: every Sales Rep — deals or none, active or not — and any other member who owns a
// deal of the org, whatever their role or standing, as Pipeline's Rep box offers them (repFilter.js repChoices, §0.355).
// A deal's owner is its owner id, in this org (recordOwner.js): never the name it carries, never another org's deal, and
// none while the org is not known. Sales Manager, the Monday team digest (_jobRoster.mjs teamRepsOf) and the coaching
// dialog read it; users.mjs asks the same of the database before it saves a quota or a forecast call.
//
// Pure: no React, no db.
import { memberIdOf, ownerIdOf } from './recordOwner.js';
import { canEditCrm } from './roles.js';

// A Sales Rep: the screen's `userType`, or a stored row's `role` column (which has no userType at its top).
export const isSalesRep = (m) => (m?.userType ?? m?.role) === 'User';

// Whom a coaching note may be addressed to by name: an active member who can mark it read — the server takes that from
// an Admin, a Manager or a Sales Rep alone (requireWrite), so a note to any other role would stand unread for good — and
// never the viewer themselves. The Coach buttons and the dialog's list ask this one rule.
export const canCoach = (m, viewerId) => !!m && m.active !== false && canEditCrm(m.userType ?? m.role) && m.id !== viewerId;

// The app ids that own a deal of this org.
export function dealOwnerIds(deals, orgId) {
    const ids = new Set();
    for (const d of Array.isArray(deals) ? deals : []) {
        const id = orgId && d?.orgId === orgId ? ownerIdOf(d) : null;
        if (id) ids.add(id);
    }
    return ids;
}

// The members who sell, in the order handed in.
export function sellersOf(members, deals, { orgId } = {}) {
    const owners = dealOwnerIds(deals, orgId);
    return (Array.isArray(members) ? members : []).filter((m) => {
        if (isSalesRep(m)) return true;
        const id = memberIdOf(m);
        return !!id && owners.has(id);
    });
}

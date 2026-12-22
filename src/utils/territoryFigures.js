// territoryFigures.js — what stands in a territory, as Settings → Territories and Reports' Territory coverage read it
// (state §0.408): the page drew an account count and a pipeline stored on the entry, which nothing counted.
//
// A territory is held by name on members, accounts and deals, in columns of 255: a longer name's copies are cut (state
// §0.335), so both sides are read as held (asHeld). Pure: no React, no db.
import { asHeld } from './columnFit.js';
import { holdsMember, territoryNamesOf } from './teamMembership.js';
import { memberIdOf, ownerIdOf } from './recordOwner.js';
import { isOpenDeal } from './stageOrder.js';

const held = (name) => asHeld(name, 'users.territory');

/** Whether a member's own profile names this territory. One with no name is named by nobody. */
export const namesTerritory = (u, territory) => {
    const name = held(territory.name);
    return !!name && String(u.territory ?? '').trim() === name;
};

/** Whether a rename or a Delete of `tr` reaches this member: their profile names it, or it alone lists them and their
 * profile names no territory of the list — another tab renamed it, and this copy of the member still holds the old name. */
export const heldByTerritory = (u, tr, territories) => namesTerritory(u, tr) || (holdsMember(tr?.repIds, u) && !!u?.territory && !(territories || []).some((t) => namesTerritory(u, t) || (t.id !== tr.id && holdsMember(t.repIds, u))));

/** A deal's territories: the one it names itself, else every one its owner stands in. `standsIn`: member id -> names. */
export const dealTerritories = (deal, standsIn) => {
    const own = String(deal.territory || '').trim();
    const owner = ownerIdOf(deal);   // none is nobody's, never a member's who has no app id
    return own ? [own] : (owner && standsIn.get(owner)) || [];
};

/** [{ accounts, openArr }], one for each territory in its place. `users`: the whole team, a member with no name too. */
export function territoryFigures(territories, users, accounts, deals, { orgId }) {
    const inOrg = (r) => !!orgId && r.orgId === orgId;
    const standsIn = new Map((users || []).map((u) => [memberIdOf(u), territoryNamesOf(u, territories)]));
    const accountsIn = new Map(), openIn = new Map();
    const add = (map, name, n) => map.set(name, (map.get(name) || 0) + n);
    for (const a of (accounts || []).filter(inOrg)) add(accountsIn, held(a.assignedTerritory), 1);
    for (const d of (deals || []).filter((x) => inOrg(x) && isOpenDeal(x))) {
        for (const name of dealTerritories(d, standsIn)) add(openIn, held(name), parseFloat(d.arr) || 0);
    }
    return territories.map((t) => {
        const name = held(t.name);
        return { accounts: (name && accountsIn.get(name)) || 0, openArr: (name && openIn.get(name)) || 0 };
    });
}

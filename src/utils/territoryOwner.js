// territoryOwner.js — a territory's owner, as the Territories page and its Assign owner window read and write it (state
// §0.321; OPEN_ITEMS "Left by §0.320" (a): "a territory owner not on the roster (an untouched Save rewrites the owner's
// label and status to 'Unassigned')"). The window's select lists the members with a name, by app id; a territory can
// hold an owner by their Clerk id (a list's id is read as that member, never written where none was — state §0.222,
// as TeamsDetail's Manager reads it), or an owner that list leaves out — a member with no name, or an id no member has.
// One rule reads the owner everywhere: the list's row, the select's value, the held option and the press. Pure, so the
// rules run under node --test.
import { namesMember } from './teamMembership.js';
import { heldWords } from './heldWords.js';

// The member with a name the territory's owner id names — by app id or Clerk id — else null.
export const ownerOf = (ownerId, users) => (ownerId ? (users || []).find(u => u.name && namesMember(ownerId, u)) || null : null);

// The held owner's option label — drawn as itself, disabled (state §0.320, guide §18b153) — or '' when a member with a
// name is the owner (the select shows their own option). The stored name is said only for the owner the territory
// stores.
export const heldOwnerLabel = (ownerId, territory, users) => {
    if (!ownerId || ownerOf(ownerId, users)) return '';
    const stored = ownerId === territory?.ownerId && territory?.owner && territory.owner !== 'Unassigned' ? territory.owner : null;
    if (stored) return heldWords(stored, 'not in your member list');
    // No name to say: a member here with none, or an id no member here has.
    return (users || []).some(u => namesMember(ownerId, u)) ? heldWords('A member', 'not in your member list') : heldWords('Unknown member', 'no longer a member');
};

// What an Assign owner press writes: the owner as the roster names them now (the id as held — a Clerk id is never
// rewritten unless another is picked); an owner the territory holds that no member with a name has is kept with its
// stored name and status (the press writes its id alone) — an untouched Save wrote 'Unassigned' over both while the
// territory kept the id. None picked: unassigned.
export const ownerPatchOf = (ownerId, territory, users) => {
    const owner = ownerOf(ownerId, users);
    if (!owner && ownerId && ownerId === territory?.ownerId) return { ownerId };
    return {
        ownerId,
        ownerInit: owner ? owner.name.slice(0, 2).toUpperCase() : null,
        owner: owner?.name || 'Unassigned',
        status: owner ? 'Active' : 'Unassigned',
    };
};

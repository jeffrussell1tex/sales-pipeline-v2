// The Accounts tab's Owner and Assign Rep filters, its Owner cell, and what a Mine list says when it can show nothing,
// by owner id (state §0.356 — OPEN_ITEMS §1 item 8, B6 of docs/design/rep-deals/DESIGN.md; ANSWERS.md Q10 A, Q3 A;
// Jeff, 14 Dec: "Add Assign Rep filter", "Separate columns", "None, say why", "Pipeline's rule + you"). The screens'
// side of the rule (src/utils/recordOwner.js, which imports nothing). Pure — no React, no storage; the tests run it.
//
// An account's owner is its owner id (`ownerId`, a member's app id); its Assign Rep is a second, typed name with no id
// (AccountRail.jsx's "Assign Rep") — shown, and filtered by its own box, never read as the owner (Q10 A).
import { memberIdOf, isOwnedBy, rosterById, ownerShownOf, hasNoMemberOwner, ownerWords } from './recordOwner.js';
import { repChoices } from './repFilter.js';

export const ALL = '__all__';
export const UNASSIGNED = '__unassigned__';

const nameOf = (m) => (typeof m?.name === 'string' && m.name.trim()) || '—';
const textOf = (v) => (typeof v === 'string' ? v.trim() : '');

// The Owner box's members, { value: app id, label: current name }. A role that reads the whole org (crmReadScope
// 'all': Admin, Manager, Dispatcher) is offered Pipeline's rule — every active rep and every member who owns one of
// the accounts handed in (every account the role sees here, Mine or All) — and the viewer, by name, the box having
// no "Me" (Jeff: "Pipeline's rule + you"); namesakes told apart (repChoices). Any other role reads its own accounts
// and the unassigned alone, so it is offered itself. A viewer not known here is offered nothing of their own.
export function ownerChoicesOf(users, accounts, { me, orgId, wholeOrg = false } = {}) {
    const byId = rosterById(users);
    const meId = memberIdOf(me);
    const self = meId && byId.has(meId) ? meId : null;
    if (!wholeOrg) return self ? [{ value: self, label: nameOf(byId.get(self)) }] : [];
    // The viewer counted as an owner, so the one rule names them and tells them from a namesake.
    const rows = Array.isArray(accounts) ? accounts : [];
    return repChoices(users, self ? [...rows, { orgId, ownerId: self }] : rows, { orgId });
}

// The Owner box's words for a value its choices leave out — drawn as itself, disabled (§0.320): a member off the
// choices by their current name, an id no member holds in Q4's words. Null for All, Unassigned and a choice.
export function heldOwnerWords(value, choices, users) {
    if (!value || value === ALL || value === UNASSIGNED) return null;
    if ((choices || []).some((c) => c.value === value)) return null;
    const byId = rosterById(users);
    if (byId.has(value)) return nameOf(byId.get(value));
    return ownerWords(ownerShownOf({ ownerId: value }, byId, 'account'));
}

// Whether an account passes the Owner filter (Q10 A: by owner id alone — never its Assign Rep): All, every account;
// Unassigned, one with no member owner — none, a removed member's id, or a name typed for no member
// (hasNoMemberOwner); a member, their own accounts by id, in the org.
export function ownerFilterHolds(account, value, { byId, orgId } = {}) {
    if (!value || value === ALL) return true;
    if (value === UNASSIGNED) return hasNoMemberOwner(account, byId, 'account');
    return isOwnedBy(account, value, { orgId });
}

// The Assign Rep box's names: every Assign Rep the accounts handed in hold, trimmed, by name — a typed name with no
// id, so its filter goes by the name (Jeff: "Add Assign Rep filter"; the one kept ledger entry, assignRepHolds).
export function assignRepChoicesOf(accounts) {
    const names = new Set();
    for (const a of Array.isArray(accounts) ? accounts : []) {
        const n = textOf(a?.assignedRep);
        if (n) names.add(n);
    }
    return [...names].sort((x, y) => x.localeCompare(y));
}

// Whether an account passes the Assign Rep filter: All, every account; a name, the accounts whose Assign Rep reads it.
export const assignRepHolds = (account, name) => !name || name === ALL || textOf(account?.assignedRep) === name;

// The Assign Rep box's words for a name no account here holds now — drawn as itself, disabled (§0.320).
export function heldAssignRepWords(value, choices) {
    if (!value || value === ALL) return null;
    if ((choices || []).includes(value)) return null;
    return `${value} (no account holds it now)`;
}

// The Owner cell (Q10 A; DESIGN.md B6): the owner by id in Q4's words — a member's current name, "X (former member)",
// "X (not a member)" — else, where the account has no owner at all, its Assign Rep, said so on hover; else none.
// `name` is the plain name the avatar's initials and colour are drawn from (none drawn without one).
// Since §0.368 (ANSWERS-2 Q5 A): a removed member's id with no name left, on an account with an Assign Rep, draws the
// Assign Rep — said on hover that the owner is a former member; the export keeps Owner and Assign Rep apart.
export function ownerCellOf(account, byId) {
    const shown = ownerShownOf(account, byId, 'account');
    const formerRep = textOf(account?.assignedRep);
    if (shown.kind === 'former' && !shown.name && formerRep) return { words: formerRep, name: formerRep, title: `Assign Rep: ${formerRep} — the account's owner is a former member` };
    if (shown.kind !== 'none') {
        const words = ownerWords(shown);
        return { words, name: shown.name, title: words };
    }
    const rep = textOf(account?.assignedRep);
    if (rep) return { words: rep, name: rep, title: `Assign Rep: ${rep} — the account has no owner` };
    return { words: '—', name: '', title: '' };
}

// What the Owner sort orders by: the words the cell draws, none first.
export const ownerSortKey = (account, byId) => {
    const { words } = ownerCellOf(account, byId);
    return words === '—' ? '' : words;
};

// An account's owner as one line where it is named beside other facts, with no hover to say more (§0.368, F-7 — the
// header's search, Meeting prep, the merge and duplicate cards, Reports' account glance): the owner by id in Q4's words;
// where no member owns it and it holds an Assign Rep, "<owner words> · Assign Rep <X>" — "Unassigned · Assign Rep Karen",
// "A former member · Assign Rep Karen" — so a typed name is never read as the owner (Q10 A, Q5 A). { words, none } —
// `none`: no owner and no Assign Rep (words 'Unassigned'), for a line that leaves an empty value out.
// `unread` (unreadWords(loads, ['users'])): while the team was not read every owner reads as a former member — the line
// says the load's words instead. A copy with no `ownerId` key at all (a scan's pair the app's list lacks) reads its
// stored text, never "(not a member)".
export function accountOwnerLineOf(account, byId, { unread = '' } = {}) {
    if (!account) return { words: '', none: true };
    const rep = textOf(account.assignedRep);
    if (!('ownerId' in account)) {
        const text = textOf(account.accountOwner) || rep;
        return { words: text, none: !text };
    }
    const shown = ownerShownOf(account, byId, 'account');
    if (shown.kind === 'former' && unread) return { words: unread, none: false };
    if (shown.kind === 'member' || !rep) return { words: ownerWords(shown), none: shown.kind === 'none' };
    return { words: `${ownerWords(shown)} · Assign Rep ${rep}`, none: false };
}

// How many accounts a removed member owns (an owner id no member holds) — counted over the whole list handed in.
export const formerOwnedOf = (accounts, byId) => (Array.isArray(accounts) ? accounts : []).filter((a) => ownerShownOf(a, byId, 'account').kind === 'former').length;

// What a Mine list says when it can show none of what it is asked for (Jeff: "None, say why") — kept beside the list
// while it holds, never on a timer: a viewer with no member record here (every Mine is by their id), or, on Accounts,
// an Owner filter on another member under Mine (Mine shows the viewer's own and the open pool). `noun` the list's
// records ('accounts'), `one` a record ('account'). Null when there is nothing to say.
// Since §0.368 (rep-deals Q2 A, Q3 A kept): under Mine the Owner box's Unassigned (no member owner) never shows an account
// a removed member owns — Mine's open pool is the accounts with no owner id — so, where the whole list holds any
// (`formerOwned`, counted over it), it says they are under All. No list changes.
export function mineNoteOf({ me, mine, noun, one, owner = null, users = null, formerOwned = 0 }) {
    if (!mine) return null;
    const meId = memberIdOf(me);
    if (!meId) return `You have no member record in this organization, so Mine shows no ${noun} — choose All to see every ${one} you can.`;
    if (owner === UNASSIGNED && formerOwned > 0) {
        return `Mine shows your own ${noun} and unassigned ones — ${formerOwned === 1 ? `1 ${one} owned by a former member is` : `${formerOwned} ${noun} owned by a former member are`} under All.`;
    }
    if (owner && owner !== ALL && owner !== UNASSIGNED && owner !== meId) {
        const byId = rosterById(users);
        const who = byId.has(owner) ? nameOf(byId.get(owner)) : 'a former member';
        return `Mine shows your own ${noun} and unassigned ones — choose All to see ${who}'s.`;
    }
    return null;
}

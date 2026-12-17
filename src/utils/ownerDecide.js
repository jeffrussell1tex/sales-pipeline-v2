// ownerDecide.js — the owner a save names, one rule (state §0.365; guide §18b179 rule 16; docs/design/rep-deals/DESIGN.md B12a,
// B12b; Jeff, 13 Dec: Q12 A, Q13 A; 17 Dec: D8 "Refuse it", F7(a) "Fix it now").
//
// Every owner a single create or save of a deal, task, lead, contact or account names — and every row of the deals bulk
// save — is decided here: an id or a name NEW on the record names one ACTIVE member of THIS org, the member's own name
// written with the id; a name the record already holds is never asked, so a deactivated owner keeps their records and a
// label no member holds (the demo deals) still saves; a Sales Rep names only themselves on a deal (blank keeps it) and,
// as before, on a lead. Activities, the bulk POST imports and the contact and account Overwrites keep the older name
// rule (filed).
//
// Pure: no reads, and no name compared here. The server (_lib.mjs ownerDecided / ownersDecided) reads this org's roster
// and the caller fresh, and hands in the two answers that compare text — `held` (the name sent is the text the row holds:
// _ownership.mjs sendsHeldName) and `matches` (the members a typed name names: _lib.mjs membersNamed) — so the one copy
// of each comparison stays where the record-owner ledger holds it.
import { OWNER_NAME_KEYS } from './recordOwner.js';
import { OWNER_NOT_MEMBER } from './importerOwner.js';
import { restoredOwner } from './restoreOwner.js';

// The entities the rule decides. An activity's author keeps the older name rule (DESIGN.md B12a "Left as they are").
export const OWNER_RULED = Object.freeze(['opportunity', 'account', 'lead', 'contact', 'task']);

// The words a refusal says — a member's name only, never an email (state §0.193: a rep reads these).
export const ambiguousWords = (count, name) =>
    `${count} members of this organization are named "${String(name).trim()}", ` +
    `so the app cannot tell which one is meant. An Admin can rename one of them in ` +
    `Settings → Users; then choose the right person on this record and save again.`;

export const OWNER_WORDS = Object.freeze({
    notMember: OWNER_NOT_MEMBER,
    // A deal's own words leave out the blank (the review of §0.365): the deal window refuses a blank Sales Rep, and a Sales
    // Rep's blank only keeps the deal as it is.
    noOne: (name, entity) => `No member of this organization is named "${name}". ${entity === 'opportunity' ? 'Choose a member of this organization.' : 'Choose a member, or leave it blank.'}`,
    invited: (name) => `"${name}" has been invited but has not joined yet, so they cannot own records. Choose another member, or save again once they accept the invitation.`,
    inactive: (name) => `"${name}" is deactivated in this organization, so they cannot be given records. An Admin can reactivate them in Settings → Users.`,
    stale: 'The name sent for the owner is not the member sent with it. Reload the record and choose the owner again.',
    dealGate: 'Only managers and admins can give a deal to someone else or take its owner off. Name yourself, or leave the Sales Rep as it is.',
    leadAssign: 'Only managers and admins can assign leads to someone else. Leave the assignment blank to own the lead yourself.',
    leadReassign: 'Only managers and admins can change lead assignment. You can request an unassigned lead instead.',
    // A lead request's Approve (lead-requests.mjs; Jeff, 17 Dec, F7(a) "Fix it now"): the requester is an active member.
    requesterInvited: (name) => `"${name}" has been invited but has not joined yet, so the lead cannot be given to them — deny the request instead.`,
    requesterInactive: (name) => `"${name}" is deactivated in this organization, so the lead cannot be given to them — deny the request instead.`,
});

// A batch's words (the deals bulk save): the rows named by their deals (F1), never the people — the first five, then a count.
export const OWNER_ROWS_WORDS = Object.freeze({
    ownerGate: 'Only managers and admins can give a deal to someone else or take its owner off. Nothing was saved. The rows that do:',
    stale: 'These rows send an owner\'s name and a member that are not the same member. Nothing was saved. Reload and choose again; the rows:',
    ambiguous: 'These rows name an owner two or more members of this organization share; an Admin can rename one of them in Settings → Users. Nothing was saved. The rows:',
    notMember: 'These rows name an owner who is not a member of your organization. Nothing was saved. The rows:',
    invited: 'These rows name a member who has been invited but has not joined yet; they cannot own records until they accept. Nothing was saved. The rows:',
    inactive: 'These rows name a deactivated member; an Admin can reactivate them in Settings → Users. Nothing was saved. The rows:',
    noOne: 'These rows name an owner no member of this organization is named. Nothing was saved. The rows:',
});
export const ROWS_NAMED = 5;
export const rowsNamed = (labels) => {
    const list = (labels || []).map((l) => `"${String(l ?? '').trim() || '(no name)'}"`);
    const shown = list.slice(0, ROWS_NAMED).join(', ');
    return list.length > ROWS_NAMED ? `${shown} and ${list.length - ROWS_NAMED} more` : shown;
};

// A batch refused whole: the first kind by this order present, every row of that kind named (D14).
export const OWNER_REFUSAL_ORDER = Object.freeze(['ownerGate', 'stale', 'ambiguous', 'notMember', 'invited', 'inactive', 'noOne']);
const STATUS = Object.freeze({ ownerGate: 403, stale: 409, ambiguous: 409, notMember: 400, invited: 400, inactive: 400, noOne: 400 });

const textOf = (v) => (v == null ? '' : String(v).trim());
// An id as sent: null for none or blank; anything else kept as sent, so it is asked (and a non-string refused).
const idOf = (v) => (v == null ? null : typeof v === 'string' ? (v.trim() || null) : v);
const has = (o, k) => !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

// What the body names anew (Q12 A, the id rule of §0.365 — DESIGN.md:673's equal-id rule departed, told to Jeff):
// an `ownerId` that is not the stored one (a create: any but none), and a name that is not the text the row holds
// (`held`; a create: any but blank). Every edit screen sends the STORED id beside a name it edited, so an equal id is
// not named and the name decides until the pickers send ids (B12c-f).
function namedOf({ entity, sent, stored, held }) {
    const nameKey = OWNER_NAME_KEYS[entity];
    const create = !stored;
    const storedId = create ? null : idOf(stored.ownerId);
    const sentId = has(sent, 'ownerId') ? idOf(sent.ownerId) : null;
    const idAnew = has(sent, 'ownerId') && (create ? sentId !== null : sentId !== storedId);
    const sentName = has(sent, nameKey) ? textOf(sent[nameKey]) : '';
    const nameAnew = has(sent, nameKey) && (create ? sentName !== '' : !held);
    return { entity, nameKey, create, storedId, sentId, idAnew, sentName, nameAnew };
}

// A Sales Rep's blank Sales Rep on a deal save is no clear: blank keeps the deal as it is (Q13 "blank = theirs").
const repBlankKeeps = (ask, n) => ask.gate === 'deal' && !ask.canSeeAll && !n.create && n.nameAnew && n.sentName === '' && !n.idAnew;

// What decideOwner needs read, nothing more — a save naming no owner makes no new statement.
export function ownerReads(ask) {
    if (!OWNER_RULED.includes(ask?.entity)) throw new Error(`ownerDecide: '${ask?.entity}' keeps the older name rule — not decided here.`);
    if (ask.restore) return { members: textOf(ask.sent?.ownerId) !== '', caller: false };
    const n = namedOf(ask);
    if (!n.idAnew && !n.nameAnew) return { members: false, caller: n.create && !(ask.gate === 'lead' && ask.canSeeAll && has(ask.sent, n.nameKey)) };
    if (repBlankKeeps(ask, n)) return { members: false, caller: false };
    const gated = !!ask.gate && !ask.canSeeAll;
    return {
        members: (n.idAnew && n.sentId !== null) || (n.nameAnew && n.sentName !== ''),
        caller: gated && (ask.gate === 'deal' || n.create),
    };
}

const refused = (code, field, error, extra = {}) => ({ refused: { status: STATUS[code], code, field, error, ...extra } });

/**
 * The decision.
 * ask = { entity, sent, stored, members, caller, canSeeAll, gate, restore, held, matches }
 *   sent     the RAW body (or a bulk row as sent) — never a sanitized row (sanitize drops ownerId, builds every key)
 *   stored   the stored row read in this org (an update), or null (a create)
 *   members  this org's roster, read fresh: { id, name, active, invited }
 *   caller   { id, name } of the caller in this org, read fresh; null when not needed
 *   gate     'deal' (Q13), 'lead' (§0.58) or null (tasks — batch-plan Q17; contacts; accounts)
 *   restore  a delete's Undo: the owner as stored, by id, any status — never the caller, no name looked up
 *   held     the name sent is the text the row holds (sendsHeldName); matches: the members the typed name names
 * Answers { write: null } (leave the owner as the merged row holds it), { write: { ownerId, [nameKey] } } (onto the row
 * it writes) or { refused: { status, code, field, error, … } } (nothing written).
 */
export function decideOwner(ask) {
    if (!OWNER_RULED.includes(ask?.entity)) throw new Error(`ownerDecide: '${ask?.entity}' keeps the older name rule — not decided here.`);
    const { sent = {}, stored = null, members = [], caller = null, canSeeAll = false, gate = null, matches = [] } = ask;
    const n = namedOf(ask);
    const { nameKey } = n;
    const byId = (id) => members.find((m) => m.id === id) || null;

    // 1. A delete's Undo: the member it was stored with, by id, in THIS org (any status — a deactivated owner keeps their
    //    records), else none and the name with it (restoreOwner.js).
    if (ask.restore) {
        const want = textOf(sent?.ownerId);
        return { write: restoredOwner({}, sent?.ownerId, want ? byId(want) : null, nameKey) };
    }
    // 2. A Sales Rep's blank Sales Rep: the stored name back over the merged blank, the owner untouched.
    if (repBlankKeeps(ask, n)) return { write: { [nameKey]: stored[nameKey] ?? null } };
    // 3. Nothing named anew: an update leaves the owner; a create is the caller's, named on it — but an Admin's or a
    //    Manager's lead that names its assignee blank, which is unassigned (the request flow's pool, leads.mjs).
    if (!n.idAnew && !n.nameAnew) {
        if (!n.create) return { write: null };
        if (gate === 'lead' && canSeeAll && has(sent, nameKey)) return { write: { ownerId: null, [nameKey]: null } };
        return { write: { ownerId: caller?.id ?? null, [nameKey]: caller?.name || null } };
    }
    // 4. Who is named: the id where one is named anew (Q12 A: the screen sends their id), else the name.
    const field = n.idAnew ? 'ownerId' : nameKey;
    let target;
    if (n.idAnew) {
        if (n.sentId === null) target = { clear: true };
        else {
            const m = typeof n.sentId === 'string' ? byId(n.sentId) : null;
            target = m ? { member: m } : { code: 'notMember' };
        }
    } else if (n.sentName === '') target = { clear: true };
    else if (matches.length === 1) target = { member: matches[0] };
    else if (matches.length === 0) target = { code: 'noOne' };
    else {
        // A rep can mean only themselves: of two members of one name, the one who is the caller — on a lead's save, the
        // lead's own owner (the gate below takes no other, and the caller is not read for it; the review of §0.365).
        const meant = !gate || canSeeAll ? null : (gate === 'lead' && !n.create ? n.storedId : caller?.id);
        const self = meant ? matches.find((m) => m.id === meant) : null;
        target = self ? { member: self } : { code: 'ambiguous' };
    }
    // 5. The rep gate, before anything about the roster is said (a rep reads only "name yourself").
    if (gate && !canSeeAll) {
        if (gate === 'deal' && !(caller?.id && target.member?.id === caller.id)) return refused('ownerGate', field, OWNER_WORDS.dealGate);
        if (gate === 'lead' && n.create && !(caller?.id && target.member?.id === caller.id)) return refused('ownerGate', field, OWNER_WORDS.leadAssign);
        if (gate === 'lead' && !n.create && !(n.storedId && target.member?.id === n.storedId)) return refused('ownerGate', field, OWNER_WORDS.leadReassign);
    }
    // 6. An id named anew and the name sent beside it are one member, or neither is written (graft 1: a window loaded
    //    before a reassignment sends its stale id beside the name typed) — the name the record holds too: until the pickers
    //    send ids (B12c-f) no screen sends a picked id beside a held name, so that pair is a copy loaded before a
    //    reassignment, its old id beside the new owner's name, and taking the id put the old owner back (the review of
    //    §0.365). The same compare as the name's own (membersNamed, trimmed, any case).
    if (n.idAnew && (n.nameAnew || (!n.create && has(sent, nameKey))) && !target.code) {
        const same = target.clear ? n.sentName === '' : (n.sentName !== '' && matches.some((m) => m.id === target.member.id));
        if (!same) return refused('stale', 'ownerId', OWNER_WORDS.stale);
    }
    // 7. The roster's refusals.
    if (target.code === 'notMember') return refused('notMember', field, OWNER_WORDS.notMember);
    if (target.code === 'noOne') return refused('noOne', field, OWNER_WORDS.noOne(n.sentName, n.entity));
    if (target.code === 'ambiguous') return refused('ambiguous', field, ambiguousWords(matches.length, n.sentName), { ambiguous: true, candidates: matches.map((m) => ({ id: m.id })) });
    // 8. A clear.
    if (target.clear) return { write: { ownerId: null, [nameKey]: null } };
    // 9. An active member who has joined — but the owner the record has, never asked again (a deactivated owner keeps
    //    their records). An open invitation is refused whatever its flag: a member reactivated before they joined holds
    //    `active` true and no login (users.mjs, the status 'Invited').
    const m = target.member;
    if (m.id !== n.storedId && (m.active !== true || m.invited)) return refused(m.invited ? 'invited' : 'inactive', field, (m.invited ? OWNER_WORDS.invited : OWNER_WORDS.inactive)(m.name));
    // 10. Taken: the pair, from one roster row.
    return { write: { ownerId: m.id, [nameKey]: m.name || null } };
}

// The deals bulk save's refusal: the first kind present by OWNER_REFUSAL_ORDER, every row of that kind named by its deal.
// refusedRows: [{ id, refused, label }] in the order sent.
export function rowsRefusal(refusedRows) {
    const list = (refusedRows || []).filter((r) => r?.refused);
    if (!list.length) return null;
    const code = OWNER_REFUSAL_ORDER.find((c) => list.some((r) => r.refused.code === c)) || list[0].refused.code;
    const these = list.filter((r) => r.refused.code === code);
    return {
        status: STATUS[code] || these[0].refused.status, code, field: these[0].refused.field,
        error: `${OWNER_ROWS_WORDS[code] || these[0].refused.error} ${rowsNamed(these.map((r) => r.label))}.`,
        ids: these.map((r) => r.id),
    };
}

// The bulk save's write step: partialRows dropped every row's ownerId (no sanitize carries it), so the decided pair is put
// back here. When any row's owner is written, or any row names the owner, every row carries both columns — bulkUpsert sets
// the union of the batch's keys — its stored ones where it decided nothing; a row this org does not hold carries none
// (bulkUpsert answers it not found). Otherwise the rows as given. The answer keeps the import receipt's keys.
export function rowsWithOwners(rows, decided, priors, entity) {
    const nameKey = OWNER_NAME_KEYS[entity];
    const writes = decided instanceof Map ? decided : new Map();
    const anyWrite = [...writes.values()].some((d) => d?.write);
    if (!Array.isArray(rows) || !(anyWrite || rows.some((r) => r && has(r, nameKey)))) return { rows, ambiguousOwners: [], unmatchedOwners: [] };
    const out = rows.map((r) => {
        const prior = priors?.get?.(r.id) || null;
        const w = writes.get(r.id)?.write || null;
        return {
            ...r,
            ownerId: w && has(w, 'ownerId') ? w.ownerId : (prior ? (prior.ownerId ?? null) : null),
            [nameKey]: w && has(w, nameKey) ? w[nameKey] : (has(r, nameKey) ? r[nameKey] : (prior ? (prior[nameKey] ?? null) : null)),
        };
    });
    return { rows: out, ambiguousOwners: [], unmatchedOwners: [] };
}

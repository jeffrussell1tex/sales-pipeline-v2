// ownerDecide.js — the owner a save names, one rule (state §0.365; guide §18b179 rule 16; docs/design/rep-deals/DESIGN.md B12a,
// B12b; Jeff, 13 Dec: Q12 A, Q13 A; 17 Dec: D8 "Refuse it", F7(a) "Fix it now").
//
// Every owner a single create or save of a deal, task, lead, contact or account names — and every row of the deals bulk
// save — is decided here: an id or a name NEW on the record names one ACTIVE member of THIS org, the member's own name
// written with the id; a name the record already holds is never asked, so a deactivated owner keeps their records and a
// label no member holds (the demo deals) still saves; a Sales Rep names only themselves on a deal (blank keeps it) and,
// as before, on a lead. Since §0.369 every row of the four bulk POST imports too (leads, deals, contacts, accounts — PLAN
// step 31; Jeff, 18 Dec: "All four imports", "Refuse whole file"), a row's blank decided by importBlankOf (below). An
// activity's author is the caller's by id (src/utils/activityOwner.js); the contact and account Overwrites keep the older
// name rule (filed).
//
// Pure: no reads, and no name compared here. The server (_lib.mjs ownerDecided / ownersDecided) reads this org's roster
// and the caller fresh, and hands in the two answers that compare text — `held` (the name sent is the text the row holds:
// _ownership.mjs sendsHeldName) and `matches` (the members a typed name names: _lib.mjs membersNamed) — so the one copy
// of each comparison stays where the record-owner ledger holds it.
import { OWNER_NAME_KEYS, ownerShownOf, ownerWords } from './recordOwner.js';
import { OWNER_NOT_MEMBER } from './importerOwner.js';
import { restoredOwner } from './restoreOwner.js';

// The entities the rule decides. An activity's author is its own rule since §0.369 (src/utils/activityOwner.js): who
// logged it, the caller by id — never a member named, nor moved by an edit.
export const OWNER_RULED = Object.freeze(['opportunity', 'account', 'lead', 'contact', 'task']);

// The words a refusal says — a member's name only, never an email (state §0.193: a rep reads these).
export const ambiguousWords = (count, name) =>
    `${count} members of this organization are named "${String(name).trim()}", ` +
    `so the app cannot tell which one is meant. An Admin can rename one of them in ` +
    `Settings → Users; then choose the right person on this record and save again.`;

// Each record and its owner field, as its screen names them (the moved words).
export const OWNER_RECORD = Object.freeze({ opportunity: 'deal', task: 'task', lead: 'lead', contact: 'contact', account: 'account' });
export const OWNER_FIELD = Object.freeze({ opportunity: 'Sales Rep', task: 'Assigned To', lead: 'assignee', contact: 'Assign Rep', account: 'owner' });

export const OWNER_WORDS = Object.freeze({
    notMember: OWNER_NOT_MEMBER,
    // A deal's own words leave out the blank (the review of §0.365): the deal window refuses a blank Sales Rep, and a Sales
    // Rep's blank only keeps the deal as it is.
    noOne: (name, entity) => `No member of this organization is named "${name}". ${entity === 'opportunity' ? 'Choose a member of this organization.' : 'Choose a member, or leave it blank.'}`,
    invited: (name) => `"${name}" has been invited but has not joined yet, so they cannot own records. Choose another member, or save again once they accept the invitation.`,
    inactive: (name) => `"${name}" is deactivated in this organization, so they cannot be given records. An Admin can reactivate them in Settings → Users.`,
    stale: 'The name sent for the owner is not the member sent with it. Reload the record and choose the owner again.',
    // A pick from a picker opened on another owner than the one stored now (step 5b, state §0.366; Jeff, 17 Dec, Q1 "Keep
    // edits, name owner"): who has it now, by the record's own field.
    moved: (entity, now) => `This ${OWNER_RECORD[entity] || 'record'}'s ${OWNER_FIELD[entity] || 'owner'} was changed to ${now} after you opened it, so your choice was not saved. Check the ${OWNER_FIELD[entity] || 'owner'} and save again.`,
    dealGate: 'Only managers and admins can give a deal to someone else or take its owner off. Name yourself, or leave the Sales Rep as it is.',
    leadAssign: 'Only managers and admins can assign leads to someone else. Leave the assignment blank to own the lead yourself.',
    leadReassign: 'Only managers and admins can change lead assignment. You can request an unassigned lead instead.',
    // An import's contact or account asking for no owner from a Sales Rep (§0.369): her rows with no owner are hers.
    noOwnerGate: (entity) => `Only managers and admins can add ${OWNER_RECORD[entity] || 'record'}s with no owner. Leave the owner out to make it yours.`,
    // A lead request's Approve (lead-requests.mjs; Jeff, 17 Dec, F7(a) "Fix it now"): the requester is an active member.
    requesterInvited: (name) => `"${name}" has been invited but has not joined yet, so the lead cannot be given to them — deny the request instead.`,
    requesterInactive: (name) => `"${name}" is deactivated in this organization, so the lead cannot be given to them — deny the request instead.`,
});

// A batch's words (the deals bulk save): the rows named by their deals (F1), never the people — the first five, then a count.
export const OWNER_ROWS_WORDS = Object.freeze({
    ownerGate: 'Only managers and admins can give a deal to someone else or take its owner off. Nothing was saved. The rows that do:',
    // A lead import's rows naming another member (§0.369): the lead's own words.
    leadGate: 'Only managers and admins can assign leads to someone else; leave the assignee blank to own a lead yourself. Nothing was saved. The rows that do:',
    // A contact or account import's rows asking for no owner from a Sales Rep (§0.369).
    contactGate: 'Only managers and admins can add contacts with no owner. Nothing was saved. The rows that do:',
    accountGate: 'Only managers and admins can add accounts with no owner. Nothing was saved. The rows that do:',
    stale: 'These rows send an owner\'s name and a member that are not the same member, or an owner that changed after they were read. Nothing was saved. Reload and choose again; the rows:',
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
    // The owner the screen opened with (step 5b): asked of an update that names the owner anew and sends it — a create, a
    // restore and a save naming nothing never are.
    const staleFrom = !create && has(sent, 'fromOwnerId') && idOf(sent.fromOwnerId) !== storedId;
    return { entity, nameKey, create, storedId, sentId, idAnew, sentName, nameAnew, staleFrom };
}

// What a bulk import's row with no owner named is (§0.369; PLAN step 31): 'caller' (the importer's, by id — the single
// create's rule) or 'none' (no owner). A lead keeps the single create's rule (Jeff, 18 Dec: "As creating one"): an Admin's
// or a Manager's goes to the unassigned pool, a Sales Rep's is hers. A deal's, a contact's or an account's row asks for none
// where it sends a null owner id beside a blank owner name — its import screen's "Rows with no … go to: Unassigned" (Jeff,
// 18 Dec: "Pick on the import"; "offer the same choice on contacts and accounts imports") — refused from any but an Admin
// or a Manager (step 3). A row sending neither: an account an Admin's or a Manager's none (as before §0.369), a Sales
// Rep's hers; a deal or a contact the importer's (§0.216, §0.217). Every screen sends the member it chose by id.
export function importBlankOf(entity, row, canSeeAll) {
    if (entity === 'lead') return canSeeAll ? 'none' : 'caller';
    if (has(row, 'ownerId') && row.ownerId === null && textOf(row?.[OWNER_NAME_KEYS[entity]]) === '') return 'none';
    if (entity === 'account') return canSeeAll ? 'none' : 'caller';
    return 'caller';
}

// A Sales Rep's blank Sales Rep on a deal save is no clear: blank keeps the deal as it is (Q13 "blank = theirs").
const repBlankKeeps = (ask, n) => ask.gate === 'deal' && !ask.canSeeAll && !n.create && n.nameAnew && n.sentName === '' && !n.idAnew;

// What decideOwner needs read, nothing more — a save naming no owner makes no new statement.
export function ownerReads(ask) {
    if (!OWNER_RULED.includes(ask?.entity)) throw new Error(`ownerDecide: '${ask?.entity}' keeps the older name rule — not decided here.`);
    if (ask.restore) return { members: textOf(ask.sent?.ownerId) !== '', caller: false };
    const n = namedOf(ask);
    if (!n.idAnew && !n.nameAnew) return { members: false, caller: n.create && ask.blank !== 'none' && !(ask.gate === 'lead' && ask.canSeeAll && has(ask.sent, n.nameKey)) };
    if (repBlankKeeps(ask, n)) return { members: false, caller: false };
    const gated = !!ask.gate && !ask.canSeeAll;
    return {
        // A stale from (step 5b): the roster, for the owner's name as it stands now.
        members: (n.idAnew && n.sentId !== null) || (n.nameAnew && n.sentName !== '') || (n.staleFrom && (n.idAnew || n.nameAnew)),
        caller: gated && (ask.gate === 'deal' || n.create),
    };
}

const refused = (code, field, error, extra = {}) => ({ refused: { status: STATUS[code], code, field, error, ...extra } });

// The owner a record holds now, for the moved words and the answer's `current` (step 5b): a member's name as the roster
// holds it; else the name the record holds (a former member's, or a label no member holds); none, null. `words` as the
// screens draw it (ownerWords), none "no one (unassigned)".
export function ownerNowOf(stored, members, entity) {
    const id = idOf(stored?.ownerId);
    const m = typeof id === 'string' ? (members || []).find((x) => x.id === id) : null;
    if (m) return { name: m.name || null, words: m.name || 'a member with no name' };
    const shown = ownerShownOf(stored, new Map(), entity);
    if (shown.kind === 'none') return { name: null, words: 'no one (unassigned)' };
    return { name: shown.name || null, words: ownerWords(shown) };
}

/**
 * The decision.
 * ask = { entity, sent, stored, members, caller, canSeeAll, gate, restore, held, matches }
 *   sent     the RAW body (or a bulk row as sent) — never a sanitized row (sanitize drops ownerId, builds every key)
 *   stored   the stored row read in this org (an update), or null (a create)
 *   members  this org's roster, read fresh: { id, name, active, invited }
 *   caller   { id, name } of the caller in this org, read fresh; null when not needed
 *   gate     'deal' (Q13), 'lead' (§0.58) or null (tasks — batch-plan Q17; contacts; accounts)
 *   restore  a delete's Undo: the owner as stored, by id, any status — never the caller, no name looked up
 *   blank    a create naming no owner: 'caller' (the default — the caller's) or 'none' (an import's row with no owner,
 *            importBlankOf; a Sales Rep refused)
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
        // An import's row with no owner (§0.369): none — an Admin's or a Manager's alone; a Sales Rep may not ask for that
        // on any record (her own blank is hers).
        if (ask.blank === 'none') {
            if (!canSeeAll) return refused('ownerGate', 'ownerId', gate === 'deal' ? OWNER_WORDS.dealGate : gate === 'lead' ? OWNER_WORDS.leadAssign : OWNER_WORDS.noOwnerGate(n.entity));
            return { write: { ownerId: null, [nameKey]: null } };
        }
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
    // 5b. The owner the screen opened with (state §0.366; OPEN_ITEMS "Left by §0.365" (n), (o); Jeff, 17 Dec, Q1 "Keep edits,
    //     name owner"): an update naming the owner anew, sent with the owner its picker opened on (`fromOwnerId`, null for
    //     none), when that is not the owner stored now — someone changed it after the window opened — is refused 409 stale,
    //     nothing written, with who has it now (`current`) so the window can say so and keep the member's pick and edits; a
    //     second Save sends the adopted from. Asked only where something is named anew (step 3 returned first): a retry of a
    //     pick that landed names nothing anew and is taken. After the rep gate, so a rep reads only "name yourself"; and every
    //     endpoint asks its ownership and read rules first, so `current` is told only to a caller who may save the record.
    if (n.staleFrom) {
        const now = ownerNowOf(stored, members, n.entity);
        return refused('stale', 'ownerId', OWNER_WORDS.moved(n.entity, now.words), { current: { ownerId: n.storedId, name: now.name } });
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

// A bulk save's refusal: the first kind present by OWNER_REFUSAL_ORDER, every row of that kind named by its record.
// refusedRows: [{ id, refused, label }] in the order sent; `entity` picks a lead's, a contact's or an account's own gate
// words (§0.369).
const GATE_ROWS = Object.freeze({ lead: 'leadGate', contact: 'contactGate', account: 'accountGate' });
export function rowsRefusal(refusedRows, entity = 'opportunity') {
    const list = (refusedRows || []).filter((r) => r?.refused);
    if (!list.length) return null;
    const code = OWNER_REFUSAL_ORDER.find((c) => list.some((r) => r.refused.code === c)) || list[0].refused.code;
    const these = list.filter((r) => r.refused.code === code);
    return {
        status: STATUS[code] || these[0].refused.status, code, field: these[0].refused.field,
        error: `${OWNER_ROWS_WORDS[code === 'ownerGate' ? (GATE_ROWS[entity] || code) : code] || these[0].refused.error} ${rowsNamed(these.map((r) => r.label))}.`,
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

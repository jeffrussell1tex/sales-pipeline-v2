// tests/owner-decide.test.mjs (state §0.365; guide §18b179 rule 16; docs/design/rep-deals/DESIGN.md B12a, B12b; Jeff, 13 Dec:
// Q12 A, Q13 A; 17 Dec: D8 "Refuse it", F7(a) "Fix it now", F2 "Say how many")
// The owner a save names is one rule (src/utils/ownerDecide.js decideOwner), read by the server through _lib.mjs
// ownerDecided / ownersDecided: an id or a name NEW on the record names one ACTIVE member of THIS org, the member's own
// name written with the id; a name the record holds is never asked (a deactivated owner keeps their records; a label no
// member holds still saves); a Sales Rep names only themselves on a deal, a blank keeping it; an id and a name both new
// and not one member is a 409 `stale`; the deals bulk save refuses a batch whole, naming its deals.
// RULE runs the pure rule; LIB its server reader over the gate matrix's fake database; HANDLERS the five endpoints, each
// refusal nothing written; GUARDS the wiring a mutant of which no run above reaches. The real database's half:
// tests/integration/owner-ids.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { ask } from './gates/engine.mjs';
import {
    decideOwner, ownerReads, rowsRefusal, rowsWithOwners, rowsNamed, ROWS_NAMED, OWNER_WORDS, OWNER_ROWS_WORDS,
    OWNER_REFUSAL_ORDER, OWNER_RULED, ambiguousWords,
} from '../src/utils/ownerDecide.js';
import { OWNER_NOT_MEMBER } from '../src/utils/importerOwner.js';
import { withEarlierSaved, makeBulkClient, BULK_CHUNK } from '../src/utils/bulkClient.js';
import { receiptFromUpdate, describeReceipt } from '../src/utils/importReceipt.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const G = globalThis.__gates;
const lib = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);

// ── RULE ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const ANN = { id: 'usr_ann', name: 'Ann Lee', active: true, invited: false };
const BOB = { id: 'usr_bob', name: 'Bob Day', active: true, invited: false };
const OFF = { id: 'usr_off', name: 'Otto Off', active: false, invited: false };
const INV = { id: 'usr_inv', name: 'Ivy Inv', active: false, invited: true };
const TWIN1 = { id: 'usr_t1', name: 'Tess Twin', active: true, invited: false };
const TWIN2 = { id: 'usr_t2', name: 'Tess Twin', active: true, invited: false };
const MEMBERS = [ANN, BOB, OFF, INV, TWIN1, TWIN2];
const named = (name) => MEMBERS.filter((m) => m.name.toLowerCase() === String(name ?? '').trim().toLowerCase());
// One decision, the matches and `held` worked out as the server works them out (by the text, any case for a match).
const decide = ({ entity = 'opportunity', sent, stored = null, caller = null, canSeeAll = true, gate = null, restore = false }) => {
    const nameKey = { opportunity: 'salesRep', account: 'accountOwner', lead: 'assignedTo', contact: 'assignedRep', task: 'assignedTo' }[entity];
    const held = !!stored && Object.prototype.hasOwnProperty.call(sent, nameKey) && String(sent[nameKey] ?? '').trim() === String(stored[nameKey] ?? '').trim();
    return decideOwner({ entity, sent, stored, caller, canSeeAll, gate, restore, held, members: MEMBERS, matches: Object.prototype.hasOwnProperty.call(sent, nameKey) && String(sent[nameKey] ?? '').trim() ? named(sent[nameKey]) : [] });
};
const DEAL = (ownerId, salesRep) => ({ id: 'd1', ownerId, salesRep });
const code_ = (d) => d.refused?.code;

test('R1: a member named anew by id is written with their own name; by name, the member it names, as the roster spells it', () => {
    assert.deepEqual(decide({ sent: { ownerId: 'usr_bob' }, stored: DEAL('usr_ann', 'Ann Lee') }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' });
    assert.deepEqual(decide({ sent: { salesRep: '  bob day ' }, stored: DEAL('usr_ann', 'Ann Lee') }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' });
    assert.deepEqual(decide({ sent: { salesRep: 'Bob Day' } }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' }, 'a create');
    for (const entity of OWNER_RULED) {
        const d = decide({ entity, sent: { ownerId: 'usr_bob' } });
        assert.equal(d.write.ownerId, 'usr_bob', entity);
        assert.equal(Object.values(d.write).includes('Bob Day'), true, `${entity}: the name beside the id`);
    }
});

test('R2: an id the org does not hold is refused, nothing written; a name no member holds too — in words, the field named', () => {
    const elsewhere = decide({ sent: { ownerId: 'usr_elsewhere' }, stored: DEAL('usr_ann', 'Ann Lee') });
    assert.deepEqual(elsewhere.refused, { status: 400, code: 'notMember', field: 'ownerId', error: OWNER_NOT_MEMBER });
    assert.equal(code_(decide({ sent: { ownerId: 42 }, stored: DEAL('usr_ann', 'Ann Lee') })), 'notMember', 'an id that is not text is no member');
    const nobody = decide({ sent: { salesRep: 'Nobody Here' }, stored: DEAL('usr_ann', 'Ann Lee') });
    assert.deepEqual(nobody.refused, { status: 400, code: 'noOne', field: 'salesRep', error: OWNER_WORDS.noOne('Nobody Here', 'opportunity') });
    assert.equal(code_(decide({ entity: 'account', sent: { accountOwner: 'Nobody Here' } })), 'noOne', 'a create too');
});

test('R3: a deactivated or invited member named anew is refused in their words; the owner the record already has is never asked again', () => {
    const off = decide({ sent: { salesRep: 'Otto Off' }, stored: DEAL('usr_ann', 'Ann Lee') });
    assert.deepEqual(off.refused, { status: 400, code: 'inactive', field: 'salesRep', error: OWNER_WORDS.inactive('Otto Off') });
    const inv = decide({ sent: { ownerId: 'usr_inv' }, stored: DEAL('usr_ann', 'Ann Lee') });
    assert.deepEqual(inv.refused, { status: 400, code: 'invited', field: 'ownerId', error: OWNER_WORDS.invited('Ivy Inv') });
    // Reactivated before joining: `active` true, still an invitation — refused all the same.
    const live = decideOwner({ entity: 'task', sent: { ownerId: 'usr_inv2' }, stored: { ownerId: null, assignedTo: '' }, canSeeAll: true, members: [{ id: 'usr_inv2', name: 'Iva New', active: true, invited: true }], matches: [], held: false });
    assert.equal(live.refused?.code, 'invited');
    // Their own record: the stored owner, a name respelled — taken (the pair as the roster holds it), never refused.
    assert.deepEqual(decide({ sent: { salesRep: 'otto off' }, stored: DEAL('usr_off', 'Otto Off') }).write, { ownerId: 'usr_off', salesRep: 'Otto Off' });
    assert.deepEqual(decide({ sent: { salesRep: 'Otto Off', nextSteps: 'x' }, stored: DEAL('usr_off', 'Otto Off') }).write, null, 'held: nothing asked');
});

test('R4: a name the record holds is never asked — a label no member holds still saves (no heal, graft 2)', () => {
    assert.deepEqual(decide({ sent: { salesRep: 'Ghost Rep' }, stored: DEAL(null, 'Ghost Rep') }), { write: null });
    assert.deepEqual(decide({ sent: { salesRep: 'Ghost Rep' }, stored: DEAL(null, 'Ghost Rep'), canSeeAll: false, gate: 'deal', caller: ANN }), { write: null }, 'a rep too');
    assert.deepEqual(decide({ sent: { nextSteps: 'x' }, stored: DEAL('usr_ann', 'Ann Lee') }), { write: null }, 'naming no owner');
    assert.deepEqual(decide({ sent: { ownerId: 'usr_ann' }, stored: DEAL('usr_ann', 'Ann Lee') }), { write: null }, 'the stored id sent back');
    assert.deepEqual(decide({ sent: { ownerId: '', salesRep: '' }, stored: DEAL(null, '') }), { write: null }, 'blank over blank');
    assert.deepEqual(ownerReads({ entity: 'opportunity', sent: { salesRep: 'Ghost Rep' }, stored: DEAL(null, 'Ghost Rep'), held: true }), { members: false, caller: false }, 'no roster read for a held name');
});

test('R5: a clear — a blank name, or a null id — writes the pair empty for an Admin or a Manager', () => {
    assert.deepEqual(decide({ sent: { salesRep: '' }, stored: DEAL('usr_ann', 'Ann Lee') }).write, { ownerId: null, salesRep: null });
    assert.deepEqual(decide({ sent: { ownerId: null }, stored: DEAL('usr_ann', 'Ann Lee') }).write, { ownerId: null, salesRep: null });
    assert.deepEqual(decide({ entity: 'task', sent: { ownerId: '  ' }, stored: { ownerId: 'usr_ann', assignedTo: 'Ann Lee' } }).write, { ownerId: null, assignedTo: null });
});

test('R6: two members of one name are refused 409 naming no email, the candidates by id; a rep of that name means herself', () => {
    const d = decide({ sent: { salesRep: 'Tess Twin' }, stored: DEAL('usr_ann', 'Ann Lee') });
    assert.deepEqual(d.refused, { status: 409, code: 'ambiguous', field: 'salesRep', error: ambiguousWords(2, 'Tess Twin'), ambiguous: true, candidates: [{ id: 'usr_t1' }, { id: 'usr_t2' }] });
    assert.ok(!/@/.test(d.refused.error));
    const self = decide({ sent: { salesRep: 'Tess Twin' }, stored: DEAL(null, ''), canSeeAll: false, gate: 'deal', caller: TWIN2 });
    assert.deepEqual(self.write, { ownerId: 'usr_t2', salesRep: 'Tess Twin' });
    assert.equal(code_(decide({ entity: 'contact', sent: { assignedRep: 'Tess Twin' }, canSeeAll: false, caller: TWIN2 })), 'ambiguous', 'no gate: never guessed');
});

test('R7 (graft 1): an id and a name both new and not one member — 409 stale, nothing written; one member, taken', () => {
    const d = decide({ sent: { ownerId: 'usr_bob', salesRep: 'Ann Lee' }, stored: DEAL(null, '') });
    assert.deepEqual(d.refused, { status: 409, code: 'stale', field: 'ownerId', error: OWNER_WORDS.stale });
    assert.equal(code_(decide({ sent: { ownerId: null, salesRep: 'Ann Lee' }, stored: DEAL('usr_bob', 'Bob Day') })), 'stale', 'a clear beside a name');
    assert.equal(code_(decide({ sent: { ownerId: 'usr_bob', salesRep: '' }, stored: DEAL(null, 'Ghost') })), 'stale', 'a member beside a blank');
    assert.deepEqual(decide({ sent: { ownerId: 'usr_bob', salesRep: 'bob day' }, stored: DEAL('usr_ann', 'Ann Lee') }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' });
    assert.deepEqual(decide({ sent: { ownerId: null, salesRep: '' }, stored: DEAL('usr_ann', 'Ann Lee') }).write, { ownerId: null, salesRep: null });
    // Changed in the review of §0.365: an id new beside the name the record holds is taken only where that name names the
    // member the id names — a copy loaded before a reassignment sends its old id beside the new owner's name (R15).
    assert.equal(code_(decide({ sent: { ownerId: 'usr_bob', salesRep: 'Ann Lee' }, stored: DEAL('usr_ann', 'Ann Lee') })), 'stale');
    // The stored id beside a name new: the name decides (every edit screen sends the stored id).
    assert.deepEqual(decide({ sent: { ownerId: 'usr_ann', salesRep: 'Bob Day' }, stored: DEAL('usr_ann', 'Ann Lee') }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' });
});

test('R15 (the review of §0.365): an id new beside the name the record holds — taken only where that name names the member the id names (trimmed, any case), else 409 stale, nothing written; every entity', () => {
    const keys = { opportunity: 'salesRep', account: 'accountOwner', lead: 'assignedTo', contact: 'assignedRep', task: 'assignedTo' };
    for (const entity of OWNER_RULED) {
        const k = keys[entity];
        // A copy loaded before Bob was given the record: its old id (Ann's) beside the name the record now holds (Bob's).
        const old = decide({ entity, sent: { ownerId: 'usr_ann', [k]: 'Bob Day' }, stored: { id: 'r1', ownerId: 'usr_bob', [k]: 'Bob Day' } });
        assert.deepEqual(old.refused, { status: 409, code: 'stale', field: 'ownerId', error: OWNER_WORDS.stale }, entity);
        assert.equal(old.write, undefined, `${entity}: nothing written`);
        // The held name names the member the id names: taken, the pair as the roster holds it.
        assert.deepEqual(decide({ entity, sent: { ownerId: 'usr_bob', [k]: 'Bob Day' }, stored: { id: 'r1', ownerId: 'usr_ann', [k]: 'Bob Day' } }).write, { ownerId: 'usr_bob', [k]: 'Bob Day' }, `${entity}: one member`);
        // A label no member holds beside an id: not that member — stale.
        assert.equal(code_(decide({ entity, sent: { ownerId: 'usr_bob', [k]: 'Ghost Rep' }, stored: { id: 'r1', ownerId: null, [k]: 'Ghost Rep' } })), 'stale', `${entity}: a held label`);
        // A clear by id beside a held name is no clear of it; beside a held blank it is.
        assert.equal(code_(decide({ entity, sent: { ownerId: null, [k]: 'Bob Day' }, stored: { id: 'r1', ownerId: 'usr_bob', [k]: 'Bob Day' } })), 'stale', `${entity}: a clear beside a held name`);
        assert.deepEqual(decide({ entity, sent: { ownerId: null, [k]: '' }, stored: { id: 'r1', ownerId: 'usr_bob', [k]: '' } }).write, { ownerId: null, [k]: null }, `${entity}: a clear beside a held blank`);
        // The id alone, no name sent: the id decides, as before.
        assert.deepEqual(decide({ entity, sent: { ownerId: 'usr_ann' }, stored: { id: 'r1', ownerId: 'usr_bob', [k]: 'Bob Day' } }).write, { ownerId: 'usr_ann', [k]: 'Ann Lee' }, `${entity}: the id alone`);
    }
    // The compare is the name's own: trimmed, any case — a held name respelled is held no longer (named anew) and decides by
    // R7; one held exactly as stored, in another case than the roster's, names its member.
    assert.deepEqual(decide({ sent: { ownerId: 'usr_bob', salesRep: ' bob day ' }, stored: DEAL('usr_ann', ' bob day ') }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' });
    // Twins: the held name names both — the id picks the one.
    assert.deepEqual(decide({ sent: { ownerId: 'usr_t2', salesRep: 'Tess Twin' }, stored: DEAL('usr_t1', 'Tess Twin') }).write, { ownerId: 'usr_t2', salesRep: 'Tess Twin' });
    // A create has no held name: a blank name beside an id is the id's, as before.
    assert.deepEqual(decide({ entity: 'task', sent: { ownerId: 'usr_bob', assignedTo: '' } }).write, { ownerId: 'usr_bob', assignedTo: 'Bob Day' });
});

test('R16 (the review of §0.365): a Sales Rep\'s lead save naming a name she shares with another member means the lead\'s own owner — taken, never 403 or ambiguous', () => {
    const rep = { entity: 'lead', canSeeAll: false, gate: 'lead', caller: null };
    const mine = { id: 'l1', ownerId: 'usr_t2', assignedTo: 'Tess Twin' };
    assert.deepEqual(decide({ ...rep, sent: { assignedTo: 'tess twin' }, stored: mine }).write, { ownerId: 'usr_t2', assignedTo: 'Tess Twin' }, 'her own lead respelled, a twin on the roster');
    assert.deepEqual(ownerReads({ ...rep, sent: { assignedTo: 'tess twin' }, stored: mine, held: false }), { members: true, caller: false }, 'the caller still not read');
    // Another's lead of that name is still not hers to change.
    assert.equal(code_(decide({ ...rep, sent: { assignedTo: 'tess twin' }, stored: { id: 'l1', ownerId: 'usr_ann', assignedTo: 'Ann Lee' } })), 'ownerGate');
    // An Admin naming twins is asked which, as before.
    assert.equal(code_(decide({ entity: 'lead', canSeeAll: true, gate: 'lead', sent: { assignedTo: 'tess twin' }, stored: mine })), 'ambiguous');
});

test('R17 (the review of §0.365): a deal\'s "no member" words leave out the blank the deal window refuses; the other records keep it', () => {
    assert.equal(OWNER_WORDS.noOne('Kar', 'opportunity'), 'No member of this organization is named "Kar". Choose a member of this organization.');
    for (const entity of OWNER_RULED.filter((e) => e !== 'opportunity')) assert.equal(OWNER_WORDS.noOne('Kar', entity), 'No member of this organization is named "Kar". Choose a member, or leave it blank.', entity);
    const keys = { opportunity: 'salesRep', account: 'accountOwner', lead: 'assignedTo', contact: 'assignedRep', task: 'assignedTo' };
    for (const entity of OWNER_RULED) {
        const d = decide({ entity, sent: { [keys[entity]]: 'Kar' }, stored: { id: 'r1', ownerId: 'usr_ann', [keys[entity]]: 'Ann Lee' } });
        assert.equal(d.refused.error, OWNER_WORDS.noOne('Kar', entity), entity);
        assert.equal(/leave it blank/.test(d.refused.error), entity !== 'opportunity', entity);
    }
});

test('R8 (Q13 A): a Sales Rep names only herself on a deal — another member, a clear by id or a create for another refused 403, before the roster is said', () => {
    const rep = { canSeeAll: false, gate: 'deal', caller: ANN };
    assert.deepEqual(decide({ ...rep, sent: { salesRep: 'Bob Day' }, stored: DEAL('usr_ann', 'Ann Lee') }).refused, { status: 403, code: 'ownerGate', field: 'salesRep', error: OWNER_WORDS.dealGate });
    assert.equal(code_(decide({ ...rep, sent: { ownerId: null }, stored: DEAL('usr_ann', 'Ann Lee') })), 'ownerGate', 'taking her own deal\'s owner off');
    assert.equal(code_(decide({ ...rep, sent: { salesRep: 'Nobody' }, stored: DEAL('usr_ann', 'Ann Lee') })), 'ownerGate', 'a name nobody holds: "name yourself", never the roster');
    assert.equal(code_(decide({ ...rep, sent: { salesRep: 'Otto Off' }, stored: DEAL('usr_ann', 'Ann Lee') })), 'ownerGate');
    assert.equal(code_(decide({ ...rep, sent: { salesRep: 'Bob Day' } })), 'ownerGate', 'a create');
    assert.deepEqual(decide({ ...rep, sent: { salesRep: 'Ann Lee' }, stored: DEAL(null, '') }).write, { ownerId: 'usr_ann', salesRep: 'Ann Lee' }, 'takes a deal nobody owns');
    assert.deepEqual(decide({ ...rep, sent: { ownerId: 'usr_ann' } }).write, { ownerId: 'usr_ann', salesRep: 'Ann Lee' }, 'a create by her id');
    assert.deepEqual(decide({ ...rep, sent: { opportunityName: 'x' } }).write, { ownerId: 'usr_ann', salesRep: 'Ann Lee' }, 'a create naming nobody: hers');
    // A blank keeps the deal: the stored name back over the merged blank, the owner untouched.
    assert.deepEqual(decide({ ...rep, sent: { salesRep: '' }, stored: DEAL('usr_ann', 'Ann Lee') }), { write: { salesRep: 'Ann Lee' } });
    assert.deepEqual(ownerReads({ entity: 'opportunity', ...rep, sent: { salesRep: '' }, stored: DEAL('usr_ann', 'Ann Lee'), held: false }), { members: false, caller: false });
    // A Manager or an Admin: anyone of the org.
    assert.deepEqual(decide({ sent: { salesRep: 'Bob Day' }, stored: DEAL('usr_ann', 'Ann Lee'), canSeeAll: true, gate: 'deal' }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' });
});

test('R9 (§0.58): a rep assigns a new lead only to herself and changes no lead\'s owner; an Admin\'s blank assignee is the pool', () => {
    const rep = { entity: 'lead', canSeeAll: false, gate: 'lead', caller: ANN };
    assert.deepEqual(decide({ ...rep, sent: { assignedTo: 'Bob Day' } }).refused, { status: 403, code: 'ownerGate', field: 'assignedTo', error: OWNER_WORDS.leadAssign });
    assert.deepEqual(decide({ ...rep, sent: { assignedTo: 'ann lee' } }).write, { ownerId: 'usr_ann', assignedTo: 'Ann Lee' }, 'her own, respelled, canonical');
    assert.deepEqual(decide({ ...rep, sent: { assignedTo: '' } }).write, { ownerId: 'usr_ann', assignedTo: 'Ann Lee' }, 'a rep\'s blank: hers');
    const stored = { id: 'l1', ownerId: 'usr_ann', assignedTo: 'Ann Lee' };
    assert.deepEqual(decide({ ...rep, sent: { assignedTo: 'Bob Day' }, stored }).refused, { status: 403, code: 'ownerGate', field: 'assignedTo', error: OWNER_WORDS.leadReassign });
    assert.equal(code_(decide({ ...rep, sent: { assignedTo: 'Ann Lee' }, stored: { id: 'l1', ownerId: null, assignedTo: '' } })), 'ownerGate', 'not even to herself: the request flow');
    assert.deepEqual(decide({ ...rep, sent: { assignedTo: 'ann lee' }, stored }).write, { ownerId: 'usr_ann', assignedTo: 'Ann Lee' }, 'her own lead respelled');
    assert.deepEqual(decide({ entity: 'lead', canSeeAll: true, gate: 'lead', caller: BOB, sent: { assignedTo: '' } }).write, { ownerId: null, assignedTo: null }, 'the pool');
    assert.deepEqual(decide({ entity: 'lead', canSeeAll: true, gate: 'lead', caller: BOB, sent: { firstName: 'P' } }).write, { ownerId: 'usr_bob', assignedTo: 'Bob Day' }, 'no key: the maker\'s');
    assert.deepEqual(ownerReads({ entity: 'lead', canSeeAll: true, gate: 'lead', sent: { assignedTo: '' } }), { members: false, caller: false });
    assert.equal(code_(decide({ entity: 'lead', canSeeAll: true, gate: 'lead', sent: { assignedTo: 'Nobody' } })), 'noOne', 'an Admin naming nobody: refused, never a label');
});

test('R10: a delete\'s Undo keeps the owner as stored, by id, any status — never the caller, no name looked up', () => {
    const r = (sent, entity = 'task') => decide({ entity, sent, restore: true, canSeeAll: false, caller: ANN });
    assert.deepEqual(r({ ownerId: 'usr_off', assignedTo: 'Otto Off' }).write, { ownerId: 'usr_off' }, 'a deactivated owner keeps it');
    assert.deepEqual(r({ ownerId: 'usr_elsewhere', assignedTo: 'Eve' }).write, { ownerId: null, assignedTo: null }, 'another org\'s id: none, the name with it');
    assert.deepEqual(r({ assignedTo: 'Ann Lee' }).write, { ownerId: null }, 'none stored: none');
    assert.deepEqual(ownerReads({ entity: 'contact', restore: true, sent: { ownerId: 'usr_off' } }), { members: true, caller: false });
    assert.deepEqual(ownerReads({ entity: 'contact', restore: true, sent: {} }), { members: false, caller: false });
});

test('R11: an activity, or any entity off the list, is not decided here — it throws, never a silent pass', () => {
    assert.deepEqual([...OWNER_RULED], ['opportunity', 'account', 'lead', 'contact', 'task']);
    assert.throws(() => decideOwner({ entity: 'activity', sent: {} }), /keeps the older name rule/);
    assert.throws(() => ownerReads({ entity: 'activity', sent: {} }), /keeps the older name rule/);
});

test('R12: what is read is what the decision needs — nothing for a save naming no owner', () => {
    const q = (a) => ownerReads({ entity: 'opportunity', held: false, canSeeAll: true, ...a });
    assert.deepEqual(q({ sent: { nextSteps: 'x' }, stored: DEAL('usr_ann', 'Ann Lee') }), { members: false, caller: false });
    assert.deepEqual(q({ sent: { nextSteps: 'x' } }), { members: false, caller: true }, 'a create: the caller');
    assert.deepEqual(q({ sent: { salesRep: 'Bob Day' }, stored: DEAL('usr_ann', 'Ann Lee') }), { members: true, caller: false });
    assert.deepEqual(q({ sent: { salesRep: 'Bob Day' }, stored: DEAL('usr_ann', 'Ann Lee'), gate: 'deal' }), { members: true, caller: false }, 'an Admin is not gated');
    assert.deepEqual(q({ sent: { salesRep: 'Bob Day' }, stored: DEAL('usr_ann', 'Ann Lee'), gate: 'deal', canSeeAll: false }), { members: true, caller: true });
    assert.deepEqual(q({ sent: { ownerId: null }, stored: DEAL('usr_ann', 'Ann Lee') }), { members: false, caller: false }, 'a clear reads nobody');
    assert.deepEqual(q({ entity: 'lead', sent: { assignedTo: 'B' }, stored: { ownerId: 'u', assignedTo: 'A' }, gate: 'lead', canSeeAll: false }), { members: true, caller: false }, 'a lead update: the stored owner decides');
});

test('R13 (D8, F1): a batch refused whole by its first kind, every row of that kind named by its deal — five, then a count', () => {
    const row = (id, code, label) => ({ id, label, refused: { status: 0, code, field: 'salesRep', error: 'x' } });
    const r = rowsRefusal([row('a', 'noOne', 'Alpha'), row('b', 'ownerGate', 'Bravo'), row('c', 'noOne', 'Charlie'), { id: 'd', label: 'Delta' }]);
    assert.deepEqual(r, { status: 403, code: 'ownerGate', field: 'salesRep', error: `${OWNER_ROWS_WORDS.ownerGate} "Bravo".`, ids: ['b'] });
    const many = rowsRefusal('abcdefg'.split('').map((l) => row(l, 'noOne', `Deal ${l}`)));
    assert.equal(many.error, `${OWNER_ROWS_WORDS.noOne} "Deal a", "Deal b", "Deal c", "Deal d", "Deal e" and 2 more.`);
    assert.deepEqual(many.ids, 'abcdefg'.split(''), 'every id kept beside the words');
    assert.equal(ROWS_NAMED, 5);
    assert.equal(rowsNamed(['', null]), '"(no name)", "(no name)"');
    assert.equal(rowsRefusal([{ id: 'a' }]), null);
    for (const c of OWNER_REFUSAL_ORDER) assert.ok(OWNER_ROWS_WORDS[c].includes('Nothing was saved.'), c);
    assert.deepEqual(OWNER_REFUSAL_ORDER, ['ownerGate', 'stale', 'ambiguous', 'notMember', 'invited', 'inactive', 'noOne']);
    for (const [c, s] of [['stale', 409], ['ambiguous', 409], ['notMember', 400], ['invited', 400], ['inactive', 400]]) assert.equal(rowsRefusal([row('a', c, 'A')]).status, s, c);
});

test('R14: the bulk rows carry the decided pair, the stored owner where nothing was decided — or go as given when no row names one', () => {
    const priors = new Map([['a', { id: 'a', ownerId: 'usr_ann', salesRep: 'Ann Lee' }], ['b', { id: 'b', ownerId: null, salesRep: 'Ghost' }]]);
    const rows = [{ id: 'a', nextSteps: 'x' }, { id: 'b', salesRep: 'Ghost' }, { id: 'z', salesRep: 'Q' }];
    const decided = new Map([['a', { write: { ownerId: 'usr_bob', salesRep: 'Bob Day' } }], ['b', { write: null }]]);
    assert.deepEqual(rowsWithOwners(rows, decided, priors, 'opportunity').rows, [
        { id: 'a', nextSteps: 'x', ownerId: 'usr_bob', salesRep: 'Bob Day' },
        { id: 'b', salesRep: 'Ghost', ownerId: null },
        { id: 'z', salesRep: 'Q', ownerId: null },
    ]);
    assert.deepEqual(rowsWithOwners(rows, new Map(), priors, 'opportunity').rows[0], { id: 'a', nextSteps: 'x', ownerId: 'usr_ann', salesRep: 'Ann Lee' }, 'the union of keys: the stored pair');
    const plain = [{ id: 'a', nextSteps: 'x' }];
    assert.equal(rowsWithOwners(plain, new Map([['a', { write: null }]]), priors, 'opportunity').rows, plain, 'nothing named: the rows as given');
    assert.deepEqual(rowsWithOwners(plain, new Map(), priors, 'opportunity'), { rows: plain, ambiguousOwners: [], unmatchedOwners: [] }, 'the receipt\'s keys kept');
    assert.deepEqual(rowsWithOwners([{ id: 'a', salesRep: '' }], new Map([['a', { write: { salesRep: 'Ann Lee' } }]]), priors, 'opportunity').rows[0], { id: 'a', salesRep: 'Ann Lee', ownerId: 'usr_ann' }, 'a rep\'s blank: the stored pair');
});

// ── LIB ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const member = (id, name, more = {}) => ({ id, clerkUserId: id.replace(/^usr_/, 'user_'), orgId: 'org_a', name, email: `${id}@example.test`, role: 'User', active: true, profile: {}, ...more });
const ROSTER = [member('usr_me', 'Me Rep'), member('usr_bob', 'Bob Day'), member('usr_off', 'Otto Off', { active: false, profile: { status: 'Deactivated' } }),
    member('usr_inv', 'Ivy Inv', { clerkUserId: null, active: false, profile: { status: 'Invited' } }), member('usr_t1', 'Tess Twin'), member('usr_t2', 'Tess Twin')];

test('F4: a roster row read without its active flag throws — a member\'s status is never read as active', () => {
    assert.throws(() => lib.asMember({ id: 'u1', name: 'A' }), /without its active flag/);
    assert.throws(() => lib.asMember({ id: 'u1', name: 'A', active: null }), /without its active flag/);
    assert.throws(() => lib.asMember({ id: 'u1', name: 'A', active: 'true' }), /without its active flag/);
    assert.deepEqual(lib.asMember({ id: 'u1', name: 'A', active: false, clerkUserId: null, profile: { status: 'Invited' } }), { id: 'u1', name: 'A', active: false, invited: true });
    assert.deepEqual(lib.asMember({ id: 'u1', name: null, active: true, clerkUserId: 'c', profile: { status: 'Invited' } }), { id: 'u1', name: null, active: true, invited: false });
});

test('LIB: ownerDecided reads this org\'s roster with its active flag and the caller past the cache; a save naming no owner reads nothing', async () => {
    lib.invalidateRoster();
    G.ops = [];
    G.rows = { users: ROSTER };
    const d = await lib.ownerDecided({ entity: 'opportunity', sent: { salesRep: 'bob day' }, stored: { id: 'd', ownerId: 'usr_me', salesRep: 'Me Rep' }, orgId: 'org_a', clerkUserId: 'user_me', canSeeAll: true, gate: 'deal' });
    assert.deepEqual(d, { write: { ownerId: 'usr_bob', salesRep: 'Bob Day' } });
    const roster = G.ops.filter((o) => o.kind === 'select' && o.table === 'users');
    assert.equal(roster.length, 1, 'one roster read');
    assert.deepEqual(Object.keys(roster[0].fields).sort(), ['active', 'clerkUserId', 'email', 'id', 'name', 'profile'], 'the active flag and what tells an invitation');
    G.ops = [];
    assert.deepEqual(await lib.ownerDecided({ entity: 'opportunity', sent: { nextSteps: 'x' }, stored: { id: 'd', ownerId: 'usr_me', salesRep: 'Me Rep' }, orgId: 'org_a', clerkUserId: 'user_me' }), { write: null });
    assert.equal(G.ops.length, 0, 'nothing read');
    // The caller, fresh: twice in a row, two reads (a stamp is never a 30-second-old name).
    G.ops = [];
    for (let i = 0; i < 2; i++) await lib.ownerDecided({ entity: 'task', sent: { title: 'x' }, orgId: 'org_a', clerkUserId: 'user_me' });
    assert.equal(G.ops.filter((o) => o.kind === 'select' && o.table === 'users').length, 2, 'the caller read each time, past the cache');
    await assert.rejects(lib.ownerDecided({ entity: 'task', sent: {}, orgId: null }), /orgId is required/);
    // A roster row without its flag: the read throws, never decides.
    G.rows = { users: [{ id: 'usr_bob', name: 'Bob Day' }] };
    await assert.rejects(lib.ownerDecided({ entity: 'task', sent: { assignedTo: 'Bob Day' }, orgId: 'org_a', clerkUserId: 'user_me', canSeeAll: true }), /without its active flag/);
    lib.invalidateRoster();
});

test('LIB: a held name is the text the row holds (sendsHeldName) — any other spelling is named anew', async () => {
    lib.invalidateRoster();
    G.rows = { users: ROSTER };
    const stored = { id: 'd', ownerId: 'usr_off', salesRep: 'Otto Off' };
    assert.deepEqual(await lib.ownerDecided({ entity: 'opportunity', sent: { salesRep: 'Otto Off', nextSteps: 'x' }, stored, orgId: 'org_a', clerkUserId: 'user_me', canSeeAll: true }), { write: null });
    assert.deepEqual(await lib.ownerDecided({ entity: 'opportunity', sent: { salesRep: 'Ghost' }, stored: { id: 'd', ownerId: null, salesRep: 'Ghost' }, orgId: 'org_a', clerkUserId: 'user_me', canSeeAll: true }), { write: null });
    assert.equal((await lib.ownerDecided({ entity: 'opportunity', sent: { salesRep: 'ghost' }, stored: { id: 'd', ownerId: null, salesRep: 'Ghost' }, orgId: 'org_a', clerkUserId: 'user_me', canSeeAll: true })).refused.code, 'noOne', 'respelled: anew');
    lib.invalidateRoster();
});

test('LIB: ownersDecided — a batch\'s rows each by the rule, the roster read once, refused by its first kind with the deals named', async () => {
    lib.invalidateRoster();
    G.ops = [];
    G.rows = { users: ROSTER };
    const priors = new Map([['a', { id: 'a', ownerId: 'usr_me', salesRep: 'Me Rep', opportunityName: 'Acme renewal' }], ['b', { id: 'b', ownerId: 'usr_me', salesRep: 'Me Rep', opportunityName: 'Beta' }], ['h', { id: 'h', ownerId: 'usr_bob', salesRep: 'Bob Day', opportunityName: 'Hidden one' }]]);
    const base = { entity: 'opportunity', orgId: 'org_a', clerkUserId: 'user_me', priors, labelOf: (r) => priors.get(r.id)?.opportunityName };
    const ok = await lib.ownersDecided([{ id: 'a', salesRep: 'Bob Day' }, { id: 'b', nextSteps: 'x' }], { ...base, canSeeAll: true, gate: 'deal' });
    assert.equal(ok.refused, null);
    assert.deepEqual(ok.decided.get('a'), { write: { ownerId: 'usr_bob', salesRep: 'Bob Day' } });
    assert.deepEqual(ok.decided.get('b'), { write: null });
    assert.equal(G.ops.filter((o) => o.kind === 'select' && o.table === 'users').length, 1, 'the roster once for the batch');
    const no = await lib.ownersDecided([{ id: 'a', salesRep: 'Nobody' }, { id: 'b', salesRep: 'Otto Off' }, { id: 'h', salesRep: 'Nobody' }], { ...base, canSeeAll: true, mayAsk: (r) => r.id !== 'h' });
    assert.deepEqual(no.refused, { status: 400, code: 'inactive', field: 'salesRep', error: `${OWNER_ROWS_WORDS.inactive} "Beta".`, ids: ['b'] }, 'inactive before noOne by the order');
    assert.equal(no.decided.has('h'), false, 'a row the caller may not save is not asked (F3)');
    const gated = await lib.ownersDecided([{ id: 'a', salesRep: 'Bob Day' }], { ...base, canSeeAll: false, gate: 'deal' });
    assert.equal(gated.refused.status, 403);
    assert.equal(gated.refused.error, `${OWNER_ROWS_WORDS.ownerGate} "Acme renewal".`, 'F1: the deal named, never the member');
    assert.equal(lib.ownerAnswer({ write: null }, {}), null);
    assert.deepEqual(lib.ownerAnswer(gated, { h: 1 }), { statusCode: 403, headers: { h: 1 }, body: JSON.stringify({ code: 'ownerGate', field: 'salesRep', error: gated.refused.error, ids: ['a'] }) });
    lib.invalidateRoster();
});

// ── HANDLERS ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const WRITES = new Set(['insert', 'update', 'delete', 'batch', 'execute']);
const shownOf = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && x.constructor && !['Object', 'Array'].includes(x.constructor.name) ? '[sql]' : x));
const isCaller = (op) => op.kind === 'select' && op.table === 'users' && Object.keys(op.fields || {}).sort().join() === 'id,name';
// One request; the caller is `me` (the first roster row answers a caller read), every other users read the roster.
async function run(f, { method, body, role = 'Admin', table, row, rows = {} }) {
    const handler = (await import(new URL(`netlify/functions/${f}.mjs`, ROOT).href)).handler;
    let res;
    const answer = (op) => {
        if (op.table === 'users') return isCaller(op) ? [ROSTER[0]] : ROSTER;
        if (table && op.table === table) return row ? [row] : (op.kind === 'insert' ? [{ ...body, id: body.id || 'new1', orgId: 'org_a' }] : []);
        return rows[op.table] || (op.table === 'settings' ? [{ orgId: 'org_a', extra: { unassignedDealsVisibleToReps: true } }] : []);
    };
    await ask(async (e, c) => (res = await handler(e, c)), f, { method, body, rows: answer, userId: 'user_me' }, role);
    let out = {};
    try { out = JSON.parse(res.body); } catch { /* none */ }
    const given = G.ops.filter((o) => (o.kind === 'insert' || o.kind === 'update') && o.table === table).map((o) => o.given).filter(Boolean);
    return { status: res?.statusCode, body: out, wrote: G.ops.filter((o) => WRITES.has(o.kind)).length, given };
}
const ENDPOINTS = [
    ['opportunities', 'opportunities', 'salesRep', { id: 'x1', orgId: 'org_a', opportunityName: 'Acme renewal', stage: 'Discovery', pipelineId: 'default', contactIds: [], stageHistory: [], comments: [], closeDateHistory: [] }],
    ['tasks', 'tasks', 'assignedTo', { id: 'x1', orgId: 'org_a', title: 'Call' }],
    ['leads', 'leads', 'assignedTo', { id: 'x1', orgId: 'org_a', firstName: 'Pat', lastName: 'Lee', company: 'Acme', status: 'New', score: 50 }],
    ['contacts', 'contacts', 'assignedRep', { id: 'x1', orgId: 'org_a', firstName: 'Pat', lastName: 'Lee' }],
    ['accounts', 'accounts', 'accountOwner', { id: 'x1', orgId: 'org_a', name: 'Acme', accountTier: 'account' }],
];

test('HANDLERS: each endpoint\'s save writes the member named by id with their own name; a deactivated, invited or unknown one is refused, nothing written', async () => {
    for (const [f, table, nameKey, stored] of ENDPOINTS) {
        const row = { ...stored, ownerId: 'usr_me', [nameKey]: 'Me Rep' };
        const ok = await run(f, { method: 'PUT', body: { id: 'x1', ownerId: 'usr_bob' }, table, row });
        assert.equal(ok.status, 200, `${f}: ${JSON.stringify(ok.body)}`);
        assert.ok(ok.given.some((g) => g.ownerId === 'usr_bob' && g[nameKey] === 'Bob Day'), `${f}: the pair written — ${shownOf(ok.given)}`);
        for (const [sent, codeWanted, status] of [[{ ownerId: 'usr_off' }, 'inactive', 400], [{ ownerId: 'usr_inv' }, 'invited', 400], [{ ownerId: 'usr_elsewhere' }, 'notMember', 400],
            [{ [nameKey]: 'Nobody Here' }, 'noOne', 400], [{ [nameKey]: 'Tess Twin' }, 'ambiguous', 409], [{ ownerId: 'usr_bob', [nameKey]: 'Otto Off' }, 'stale', 409],
            [{ ownerId: 'usr_bob', [nameKey]: 'Me Rep' }, 'stale', 409]]) {   // an id new beside the name held, not its member (the review of §0.365)
            const x = await run(f, { method: 'PUT', body: { id: 'x1', ...sent }, table, row });
            assert.equal(x.status, status, `${f} ${JSON.stringify(sent)}: ${JSON.stringify(x.body)}`);
            assert.equal(x.body.code, codeWanted, `${f} ${JSON.stringify(sent)}`);
            assert.equal(x.wrote, 0, `${f} ${JSON.stringify(sent)}: nothing written`);
            assert.ok(typeof x.body.error === 'string' && x.body.error.length > 20 && !/@/.test(x.body.error), `${f}: in words, no address`);
        }
        // A deactivated owner keeps their record: a save that sends the name it holds.
        const kept = await run(f, { method: 'PUT', body: { id: 'x1', [nameKey]: 'Otto Off' }, table, row: { ...stored, ownerId: 'usr_off', [nameKey]: 'Otto Off' } });
        assert.equal(kept.status, 200, `${f}: a deactivated owner's record saves — ${JSON.stringify(kept.body)}`);
    }
});

test('HANDLERS: each create is the caller\'s by id, or the member it names; a name nobody holds refused', async () => {
    const make = { opportunities: { opportunityName: 'New', pipelineId: 'default' }, tasks: { title: 'New' }, leads: { firstName: 'P', lastName: 'Q', company: 'C' }, contacts: { firstName: 'P', lastName: 'Q' }, accounts: { name: 'Newco' } };
    for (const [f, table, nameKey] of ENDPOINTS) {
        const mine = await run(f, { method: 'POST', body: { id: 'n1', ...make[f] }, table });
        assert.ok([200, 201].includes(mine.status), `${f}: ${JSON.stringify(mine.body)}`);
        assert.ok(mine.given.some((g) => g.ownerId === 'usr_me' && g[nameKey] === 'Me Rep'), `${f}: the caller's pair — ${shownOf(mine.given)}`);
        const bob = await run(f, { method: 'POST', body: { id: 'n1', ...make[f], [nameKey]: 'bob day' }, table });
        assert.ok(bob.given.some((g) => g.ownerId === 'usr_bob' && g[nameKey] === 'Bob Day'), `${f}: the member named — ${shownOf(bob.given)}`);
        const nobody = await run(f, { method: 'POST', body: { id: 'n1', ...make[f], [nameKey]: 'Nobody Here' }, table });
        assert.equal(nobody.status, 400, `${f}`);
        assert.equal(nobody.wrote, 0, `${f}: nothing written`);
    }
});

test('HANDLERS: a Sales Rep\'s deal — she hands it to nobody else, takes one nobody owns, and her blank keeps it', async () => {
    const deal = ENDPOINTS[0][3];
    const mine = { ...deal, ownerId: 'usr_me', salesRep: 'Me Rep' };
    const handOn = await run('opportunities', { method: 'PUT', role: 'User', body: { id: 'x1', salesRep: 'Bob Day' }, table: 'opportunities', row: mine });
    assert.deepEqual([handOn.status, handOn.body.code, handOn.wrote], [403, 'ownerGate', 0], JSON.stringify(handOn.body));
    const blank = await run('opportunities', { method: 'PUT', role: 'User', body: { id: 'x1', salesRep: '', nextSteps: 'call' }, table: 'opportunities', row: mine });
    assert.equal(blank.status, 200, JSON.stringify(blank.body));
    assert.ok(blank.given.every((g) => !('salesRep' in g) || g.salesRep === 'Me Rep'), `the stored name kept — ${shownOf(blank.given)}`);
    assert.ok(blank.given.every((g) => !('ownerId' in g) || g.ownerId === 'usr_me'));
    const take = await run('opportunities', { method: 'PUT', role: 'User', body: { id: 'x1', salesRep: 'Me Rep' }, table: 'opportunities', row: { ...deal, ownerId: null, salesRep: '' } });
    assert.equal(take.status, 200, JSON.stringify(take.body));
    assert.ok(take.given.some((g) => g.ownerId === 'usr_me' && g.salesRep === 'Me Rep'));
});

test('HANDLERS (D8, F1, F3): the deals bulk save refuses a batch naming nobody whole, by its deals; a row she cannot read is not found', async () => {
    const deal = { ...ENDPOINTS[0][3], ownerId: 'usr_me', salesRep: 'Me Rep' };
    const x = await run('opportunities', { method: 'PUT', body: [{ id: 'x1', salesRep: 'Nobody Here' }], table: 'opportunities', row: deal });
    assert.deepEqual([x.status, x.body.code, x.wrote], [400, 'noOne', 0], JSON.stringify(x.body));
    assert.equal(x.body.error, `${OWNER_ROWS_WORDS.noOne} "Acme renewal".`);
    assert.deepEqual(x.body.ids, ['x1']);
    const amb = await run('opportunities', { method: 'PUT', body: [{ id: 'x1', salesRep: 'Tess Twin' }], table: 'opportunities', row: deal });
    assert.deepEqual([amb.status, amb.body.code, amb.wrote], [409, 'ambiguous', 0], 'D8: an ambiguous name refuses the whole request');
    const ok = await run('opportunities', { method: 'PUT', body: [{ id: 'x1', salesRep: 'Bob Day' }], table: 'opportunities', row: deal });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    // F3: a rep's row on a deal the org hides from her (unassigned, the switch off) is answered not found, never named.
    const hiddenRows = { settings: [{ orgId: 'org_a', extra: {} }] };
    const hid = await run('opportunities', { method: 'PUT', role: 'User', body: [{ id: 'x1', salesRep: 'Nobody Here' }], table: 'opportunities', row: { ...ENDPOINTS[0][3], ownerId: null, salesRep: '' }, rows: hiddenRows });
    assert.equal(hid.status, 200, JSON.stringify(hid.body));
    assert.deepEqual(hid.body.notFound, ['x1']);
    assert.ok(!JSON.stringify(hid.body).includes('Acme renewal'), 'a deal she cannot open is never named');
    assert.equal(hid.given.length, 0, 'nor written');
    const took = await run('opportunities', { method: 'PUT', role: 'User', body: [{ id: 'x1', salesRep: 'Me Rep' }], table: 'opportunities', row: { ...ENDPOINTS[0][3], ownerId: null, salesRep: '' }, rows: hiddenRows });
    assert.deepEqual([took.status, took.body.notFound, took.given.length], [200, ['x1'], 0], 'nor taken (F3: Q13 "they can see")');
    // D12: the read rule after the write rule — another member's deal is still answered forbidden, as the single save's 403.
    const others = await run('opportunities', { method: 'PUT', role: 'User', body: [{ id: 'x1', nextSteps: 'x' }], table: 'opportunities', row: { ...ENDPOINTS[0][3], ownerId: 'usr_bob', salesRep: 'Bob Day' }, rows: hiddenRows });
    assert.equal(others.status, 200, JSON.stringify(others.body));
    assert.deepEqual([others.body.forbidden, others.body.notFound || []], [['x1'], []]);
});

test('HANDLERS (F3, the review of §0.365): a rep\'s bulk row on a deal hidden from her is answered as an id of no deal — its stage, probability, account and contacts asked as that id\'s, never as the deal\'s', async () => {
    const hiddenRows = { settings: [{ orgId: 'org_a', extra: {} }] };
    const hiddenDeal = { ...ENDPOINTS[0][3], ownerId: null, salesRep: '', accountId: 'acc_gone', account: 'Gone Co', contactIds: ['c_gone'] };
    const strip = (b) => JSON.parse(JSON.stringify(b).replaceAll('"x1"', '"ID"').replaceAll('"zz"', '"ID"'));
    for (const [what, sent] of [['a stage the org lacks', { stage: 'No Such Stage' }], ['a probability over 100', { probability: 150 }],
        ['the account the deal holds, gone since', { accountId: 'acc_gone' }], ['a contact the deal holds, gone since', { contactIds: ['c_gone'] }]]) {
        const hid = await run('opportunities', { method: 'PUT', role: 'User', body: [{ id: 'x1', ...sent }], table: 'opportunities', row: hiddenDeal, rows: hiddenRows });
        const none = await run('opportunities', { method: 'PUT', role: 'User', body: [{ id: 'zz', ...sent }], table: 'opportunities', rows: hiddenRows });
        assert.equal(hid.status, none.status, `${what}: ${JSON.stringify(hid.body)} / ${JSON.stringify(none.body)}`);
        assert.deepEqual(strip(hid.body), strip(none.body), `${what}: the same answer`);
        assert.equal(hid.given.length, 0, `${what}: nothing written`);
        assert.ok(!JSON.stringify(hid.body).includes('Acme renewal'), `${what}: the deal never named`);
    }
    // A stage or a probability: not found, as an id of no deal is — never the 400 naming it.
    const stage = await run('opportunities', { method: 'PUT', role: 'User', body: [{ id: 'x1', stage: 'No Such Stage' }], table: 'opportunities', row: hiddenDeal, rows: hiddenRows });
    assert.deepEqual([stage.status, stage.body.notFound], [200, ['x1']], JSON.stringify(stage.body));
    // Shown to her (the switch on), the same row is asked and refused, as before.
    const shown = await run('opportunities', { method: 'PUT', role: 'User', body: [{ id: 'x1', stage: 'No Such Stage' }], table: 'opportunities', row: hiddenDeal });
    assert.deepEqual([shown.status, shown.body.field], [400, 'stage'], JSON.stringify(shown.body));
});

// ── GUARDS ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const walk = (n, visit) => {
    if (!n || typeof n.type !== 'string') return;
    visit(n);
    for (const k of Object.keys(n)) {
        if (k === 'loc') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach((c) => walk(c, visit));
        else if (v && typeof v.type === 'string') walk(v, visit);
    }
};
const callsIn = (src, names) => {
    const out = [];
    walk(parse(src, { sourceType: 'module' }), (n) => {
        if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && names.includes(n.callee.name)) out.push(n);
    });
    return out;
};
const prop = (n, key) => n.arguments[0]?.type === 'ObjectExpression' && n.arguments[0].properties.find((p) => p.key?.name === key);

test('THE GUARD: every ownerDecided hands in the RAW body, its entity, the caller\'s role and org; a deal\'s and a lead\'s their gate', () => {
    const want = { opportunities: ['opportunity', 'deal', 2], leads: ['lead', 'lead', 2], tasks: ['task', null, 2], contacts: ['contact', null, 2], accounts: ['account', null, 2] };
    for (const [f, [entity, gate, n]] of Object.entries(want)) {
        const src = read(`netlify/functions/${f}.mjs`);
        const calls = callsIn(src, ['ownerDecided']);
        assert.equal(calls.length, n, `${f}: a create and a save`);
        for (const c of calls) {
            const at = (k) => { const p = prop(c, k); return p ? src.slice(p.value.start, p.value.end) : undefined; };
            assert.equal(at('sent'), 'data', `${f}: the body as sent — never a sanitized row (sanitize drops ownerId)`);
            assert.equal(at('entity'), `'${entity}'`, f);
            assert.equal(at('orgId') ?? 'orgId', 'orgId', f);
            assert.equal(at('canSeeAll'), 'canSeeAll(userRole)', `${f}: the role's own predicate`);
            assert.equal(at('gate'), gate ? `'${gate}'` : undefined, `${f}: its gate`);
        }
    }
    const deals = read('netlify/functions/opportunities.mjs');
    // Moved in §0.369: the bulk POST asks too (create: true) — the PUT's call is the one with its priors.
    const bulk = callsIn(deals, ['ownersDecided']);
    assert.equal(bulk.length, 2);
    const b = bulk.map((c) => deals.slice(c.start, c.end)).find((t) => t.includes('priors'));
    assert.ok(bulk.map((c) => deals.slice(c.start, c.end)).some((t) => t.startsWith('ownersDecided(data, {') && t.includes('create: true') && t.includes("gate: 'deal'") && t.includes('canSeeAll: canSeeAll(userRole)')), 'the bulk create: the RAW rows, its gate, the role\'s own predicate');
    for (const [f, entity, gate] of [['leads', 'lead', "gate: 'lead'"], ['contacts', 'contact', null], ['accounts', 'account', null]]) {
        const src = read(`netlify/functions/${f}.mjs`);
        const cs = callsIn(src, ['ownersDecided']).map((c) => src.slice(c.start, c.end));
        assert.equal(cs.length, 1, `${f}: the bulk create alone (§0.369)`);
        assert.ok(cs[0].startsWith('ownersDecided(data, {') && cs[0].includes(`entity: '${entity}'`) && cs[0].includes('create: true') && cs[0].includes('canSeeAll: canSeeAll(userRole)') && (gate ? cs[0].includes(gate) : !cs[0].includes('gate:')), `${f}: ${cs[0]}`);
    }
    for (const t of ["entity: 'opportunity'", 'canSeeAll: canSeeAll(userRole)', "gate: 'deal'", 'priors', 'mayAsk: (r) => mayName(r) && !hidden.has(r.id)', 'labelOf: (r) => priors.get(r.id)?.opportunityName']) assert.ok(b.includes(t), t);
});

test('THE GUARD: each refusal is answered before the row is written, and the decided pair goes onto the row written', () => {
    const pins = {
        opportunities: ['const refusal = ownerAnswer(owner, headers);', 'if (refusal) return refusal;', 'if (owner.write) Object.assign(clean, owner.write);'],
        tasks: ['const refusal = ownerAnswer(owner, headers);', 'if (refusal) return refusal;', 'Object.entries({ ...clean, ...(owner.write || {}) })'],
        leads: ['const refusal = ownerAnswer(owner, headers);', 'if (refusal) return refusal;', 'if (owner.write) Object.assign(clean, owner.write);'],
        contacts: ['const refusal = ownerAnswer(owner, headers);', 'if (refusal) return refusal;', 'if (owner.write) Object.assign(clean, owner.write);'],
        accounts: ['const refusal = ownerAnswer(owner, headers);', 'if (refusal) return refusal;', 'Object.assign(mergedPut, owner.write)'],
    };
    for (const [f, [answer, ret, onto]] of Object.entries(pins)) {
        const s = code(read(`netlify/functions/${f}.mjs`));
        const put = s.slice(s.indexOf("if (event.httpMethod === 'PUT')"));
        assert.ok(put.includes(answer) && put.indexOf(answer) < put.indexOf(ret, put.indexOf(answer)), `${f}: answered`);
        assert.ok(put.includes(onto) && put.indexOf(answer) < put.indexOf(onto), `${f}: written after the refusal is answered`);
    }
    // The contacts save: the stored row read and its ownership checked before the owner is decided; the row merged after.
    const c = code(read('netlify/functions/contacts.mjs'));
    const order = ['if (forbiddenPut) return forbiddenPut;', "const owner = await ownerDecided({ entity: 'contact', sent: data, stored: target,", 'const clean = sanitize({ ...target, ...data });', 'Object.assign(clean, owner.write);'];
    for (let i = 1; i < order.length; i++) assert.ok(c.includes(order[i - 1]) && c.includes(order[i]) && c.indexOf(order[i - 1]) < c.indexOf(order[i]), `contacts: ${order[i - 1]} before ${order[i]}`);
});

test('THE GUARD (graft 3): every stored maker or rep name is read past the caller cache — the reads that stay cached named with why', () => {
    const dir = new URL('netlify/functions/', ROOT);
    // A read left on the cache: a label shown or logged beside an id that is the record (an audit row's userName is
    // beside its userId; a Slack post's mover), an id alone (an id never changes), or a gate on the caller's own row.
    const CACHED = {
        '_lib.mjs': [4, 'auditAs, recordAuditAs and auditName (writeAudit, writeAudits — §0.416): the audit row\'s userName, a label beside its userId; getCallerId: an id'],
        'audit-log.mjs': [2, 'the audit rows\' userName, a label beside the userId'],
        '_memberTexts.mjs': [1, 'the text\'s sender line, sent, not stored'],
        'audit-stream.mjs': [3, 'the audit rows\' userName'],
        'backup.mjs': [2, 'the audit row\'s userName; the answer\'s "by", shown once'],
        'dispatch-jobs.mjs': [3, 'the customer notice\'s actorName, sent, not stored on the job'],
        'email-inbound.mjs': [1, 'the caller\'s id alone, for their own inbound address'],
        'export-schedules.mjs': [1, 'a Run now\'s byName, a label the run\'s audit row carries beside the Clerk id'],
        'merge.mjs': [1, 'the merge log\'s names, read to show'],
        'opportunities.mjs': [3, 'the Slack movers (posted, not stored) and the people op\'s caller (ids, an email label)'],
        'quote-to-job.mjs': [1, 'the audit rows\' userName, a label beside the userId (state §0.445)'],
        'quotes.mjs': [1, 'the approval notice\'s actor, sent, not stored'],
        'settings.mjs': [1, 'the audit row\'s userName'],
        'user-role.mjs': [1, 'the audit row\'s userName'],
        'users.mjs': [9, 'the audit rows\' userName and the self save\'s own id check'],
    };
    const FRESH = {
        '_lib.mjs': 3, 'dispatch-plan-visits.mjs': 1, 'dispatch-schedule-blocks.mjs': 1, 'documents.mjs': 3, 'opportunities.mjs': 5,
        'products.mjs': 1, 'quotes.mjs': 2, 'recommendation-log.mjs': 1, 'saved-reports.mjs': 1, 'spiff-claims.mjs': 4,   // §0.367: the GET's own claims, the POST's and the PUT's rep, the approver's label
        'merge.mjs': 2,   // §0.419: who merged, the server's name for the caller (it was the body's)
        'export-dsr.mjs': 1,   // §0.433: who reopened a completed erasure, in its audit row
        'activities.mjs': 1,   // §0.369: an activity's author, by id, the caller's roster name stored beside it
    };
    const seen = {}, fresh = {}, handedOn = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs'))) {
        const src = readFileSync(new URL(f, dir), 'utf8');
        const fns = [];
        walk(parse(src, { sourceType: 'module' }), (x) => { if (x.type === 'FunctionDeclaration' && x.id) fns.push(x); });
        for (const n of callsIn(src, ['resolveCaller', 'getCallerName'])) {
            const o = n.arguments[2];
            // Options handed on as a name: only _lib.mjs's getCallerName handing its own on (the review of §0.365) — any
            // other is neither fresh nor cached by its text, and is named here by its file and function, failing below.
            if (o && o.type !== 'ObjectExpression') {
                const within = fns.filter((fn) => fn.start <= n.start && n.end <= fn.end).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0];
                handedOn.push(`${f}:${within?.id.name ?? '(top level)'}:${o.type}`);
                continue;
            }
            const isFresh = o?.type === 'ObjectExpression' && o.properties.some((p) => p.key?.name === 'fresh' && p.value?.value === true);
            if (isFresh) fresh[f] = (fresh[f] || 0) + 1; else seen[f] = (seen[f] || 0) + 1;
        }
    }
    assert.deepEqual(seen, Object.fromEntries(Object.entries(CACHED).map(([f, [n]]) => [f, n])), 'a new cached read of the caller: fresh where it is stored, else named here with why');
    assert.deepEqual(fresh, FRESH, 'every stored maker and rep name, past the cache');
    assert.deepEqual(handedOn, ['_lib.mjs:getCallerName:Identifier'], 'options handed on by a name: getCallerName\'s own alone — any other call writes `{ fresh: true }` or none, so the ledgers read it');
    const lib_ = read('netlify/functions/_lib.mjs');
    assert.ok(lib_.includes('export async function resolveCaller(clerkUserId, orgId, { fresh = false } = {}) {'));
    assert.ok(lib_.includes('const cached = fresh ? undefined : callerCache.get(key);'), 'fresh skips the cache');
    assert.ok(lib_.includes('return (await resolveCaller(clerkUserId, orgId, opts)).name;'), 'getCallerName hands its options on');
});

test('THE GUARD (graft 3, run): a fresh read is a read; a plain one inside 30 s is the cache\'s', async () => {
    lib.invalidateRoster();
    G.rows = { users: [{ id: 'usr_me', name: 'Me Rep' }] };
    G.ops = [];
    await lib.resolveCaller('user_me', 'org_a');
    await lib.resolveCaller('user_me', 'org_a');
    assert.equal(G.ops.length, 1, 'cached');
    await lib.resolveCaller('user_me', 'org_a', { fresh: true });
    await lib.getCallerName('user_me', 'org_a', { fresh: true });
    assert.equal(G.ops.length, 3, 'fresh: read each time');
    G.rows = { users: [{ id: 'usr_me', name: 'Me Renamed' }] };
    assert.equal(await lib.getCallerName('user_me', 'org_a', { fresh: true }), 'Me Renamed');
    lib.invalidateRoster();
});

test('THE GUARD (F7(a)): a lead request\'s Approve gives the lead only to an active member — the requester read, refused in words, the claim holding it active', () => {
    const s = code(read('netlify/functions/lead-requests.mjs'));
    assert.ok(s.includes('...ownerClaim(users, requester.id, orgId, eq(users.active, true)),'), 'the claim: still active when the batch runs');
    const fnSrc = s.slice(s.indexOf('const requesterRefused = '), s.indexOf('\n', s.indexOf('const requesterRefused = ') + 200));
    assert.ok(fnSrc.length > 0);
    assert.ok(s.includes('OWNER_WORDS.requesterInvited') && s.includes('OWNER_WORDS.requesterInactive'));
});

test('F2: a refused bulk save says how many rows the parts before it saved', async () => {
    assert.equal(withEarlierSaved('Refused.', 0), 'Refused.');
    assert.equal(withEarlierSaved('Refused.', 1), `Refused. The file is sent ${BULK_CHUNK} rows at a time: 1 row before this part was already saved; this part and the rest were not.`);
    assert.equal(withEarlierSaved('Refused.', 400), `Refused. The file is sent ${BULK_CHUNK} rows at a time: 400 rows before this part were already saved; this part and the rest were not.`);
    assert.equal(withEarlierSaved('The server returned 502.', 400, false), `The server returned 502. The file is sent ${BULK_CHUNK} rows at a time: 400 rows before this part were already saved; this part may have been saved too, and the rest were not sent.`, 'an answer that proves nothing (the review of §0.365)');
    assert.equal(withEarlierSaved('The server returned 502.', 0, false), 'The server returned 502.');
    // The last part (the recheck of §0.365): no rest to name.
    assert.equal(withEarlierSaved('Refused.', 400, true, false), `Refused. The file is sent ${BULK_CHUNK} rows at a time: 400 rows before this part were already saved; this part was not.`);
    assert.equal(withEarlierSaved('The server returned 502.', 400, false, false), `The server returned 502. The file is sent ${BULK_CHUNK} rows at a time: 400 rows before this part were already saved; this part may have been saved too.`);
    // Run: the second part refused — the last of two, then the middle of three.
    const run = async (length) => {
        let n = 0;
        const client = makeBulkClient(async (_url, init) => {
            const rows = JSON.parse(init.body);
            n++;
            if (n === 1) return new Response(JSON.stringify({ updated: rows.length, notFound: [], forbidden: [] }), { status: 200 });
            return new Response(JSON.stringify({ error: 'These rows name an owner no member of this organization is named.', code: 'noOne' }), { status: 400 });
        });
        const out = await client.putBulk('/x', Array.from({ length }, (_, i) => ({ id: `d${i}` })));
        assert.equal(out.updated, BULK_CHUNK);
        assert.equal(n, 2, 'nothing sent after the refused part');
        assert.ok(out.error.startsWith('These rows name an owner no member of this organization is named.'), out.error);
        return out.error;
    };
    const last = await run(BULK_CHUNK + 3);
    assert.ok(last.endsWith(`${BULK_CHUNK} rows before this part were already saved; this part was not.`) && !last.includes('the rest'), last);
    const middle = await run(2 * BULK_CHUNK + 3);
    assert.ok(middle.endsWith(`${BULK_CHUNK} rows before this part were already saved; this part and the rest were not.`), middle);
});

test('F2 (the review of §0.365): a part answered by anything but a heard refusal after a part landed — the receipt says the rows before saved and this part may have, never "were not"', async () => {
    const parts = (second) => makeBulkClient(async (_url, init) => {
        const rows = JSON.parse(init.body);
        return rows[0].id === 'd0' ? new Response(JSON.stringify({ updated: rows.length, notFound: [], forbidden: [] }), { status: 200 }) : second();
    });
    // Three parts, the second refused (a rest after it); two parts, the second refused (the last — no rest; the recheck of §0.365).
    const middle = Array.from({ length: 2 * BULK_CHUNK + 200 }, (_, i) => ({ id: `d${i}` }));
    const last = Array.from({ length: BULK_CHUNK + 200 }, (_, i) => ({ id: `d${i}` }));
    for (const [what, second] of [
        ['a 502 page', () => new Response('<html>Bad gateway</html>', { status: 502 })],
        ['a 500 in words', () => new Response(JSON.stringify({ error: 'Something went wrong.' }), { status: 500 })],
        ['a wordless 400', () => new Response('', { status: 400 })],
    ]) {
        for (const [where, items, unsure, ending] of [
            ['a middle part', middle, BULK_CHUNK, 'this part may have been saved too, and the rest were not sent.'],
            ['the last part', last, 200, 'this part may have been saved too.'],
        ]) {
            const out = await parts(second).putBulk('/x', items);
            assert.equal(out.updated, BULK_CHUNK, `${what}, ${where}`);
            assert.equal(out.unsure, unsure, `${what}, ${where}: the part may have saved`);
            const said = describeReceipt(receiptFromUpdate(out), 'deal');
            assert.ok(!/were not\./.test(said) && !/this part and the rest were not/.test(said), `${what}, ${where}: never "were not" — ${said}`);
            assert.ok(said.includes(`${BULK_CHUNK} rows before this part were already saved; ${ending}`), `${what}, ${where}: ${said}`);
            if (items === last) assert.ok(!said.includes('the rest'), `${what}, the last part: no rest named — ${said}`);
            assert.ok(/may have saved/.test(said), `${what}, ${where}: the receipt's own maybe — ${said}`);
        }
    }
    // A heard refusal after a landed part: "were not", as before — "and the rest" only where a part remains.
    const refused = () => new Response(JSON.stringify({ error: 'These rows name an owner no member of this organization is named.', code: 'noOne' }), { status: 400 });
    const heard = await parts(refused).putBulk('/x', middle);
    assert.equal(heard.unsure, 0);
    assert.ok(describeReceipt(receiptFromUpdate(heard), 'deal').includes(`${BULK_CHUNK} rows before this part were already saved; this part and the rest were not.`));
    const heardLast = await parts(refused).putBulk('/x', last);
    assert.equal(heardLast.unsure, 0);
    const saidLast = describeReceipt(receiptFromUpdate(heardLast), 'deal');
    assert.ok(saidLast.includes(`${BULK_CHUNK} rows before this part were already saved; this part was not.`) && !saidLast.includes('the rest'), saidLast);
});

test('READ (§0.365, OPEN_ITEMS "Left by §0.298" (e)): a save, a bulk row and an AI score ask the deals list\'s read rule of the owner as the write rule reads it', async () => {
    const { ownerAsWritten } = await import(new URL('netlify/functions/_dealAccess.mjs', ROOT).href);
    assert.equal(ownerAsWritten({ id: 'd', ownerId: '   ' }).ownerId, null, 'spaces: nobody\'s');
    assert.equal(ownerAsWritten({ id: 'd', ownerId: ' usr_me ' }).ownerId, 'usr_me', 'padded: its member\'s');
    assert.equal(ownerAsWritten({ id: 'd', ownerId: null }).ownerId, null);
    assert.equal(ownerAsWritten(undefined), undefined);
    const deals = code(read('netlify/functions/opportunities.mjs'));
    assert.ok(deals.includes("if (!(await mayReadDeal(ownerAsWritten(existing)))) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) };"));
    assert.ok(deals.includes('if (forbiddenPut) return forbiddenPut;') && deals.indexOf('if (forbiddenPut) return forbiddenPut;') < deals.indexOf('if (!(await mayReadDeal(ownerAsWritten(existing))))')
        && deals.indexOf('if (!(await mayReadDeal(ownerAsWritten(existing))))') < deals.indexOf("if ('note' in data) {"), 'after the ownership check, before the note, the people and the save');
    assert.ok(deals.includes('const hidden = new Set(readCtx ? priorRows.filter((p) => mayName(p) && !dealVisibleTo(ownerAsWritten(p), readCtx)).map((p) => p.id) : []);'));
    assert.ok(deals.includes('rows: keyed.rows.filter(r => !hidden.has(r.id)),'));
    assert.ok(code(read('netlify/functions/ai-score.mjs')).includes("if (!dealVisibleTo(ownerAsWritten(opp), await dealReadContext(auth))) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) };"));
});

test('F7(a), run: an approve whose requester is deactivated between its check and its write is refused in their words — the claim missed, read again', async () => {
    const handler = (await import(new URL('netlify/functions/lead-requests.mjs', ROOT).href)).handler;
    const requester = { id: 'usr_req', orgId: 'org_a', name: 'Rae Req', email: 'r@example.test', role: 'User', clerkUserId: 'user_req', active: true, profile: { status: 'Active' } };
    const asked = { again: 0 };
    const rows = (op) => {
        if (op.table === 'lead_claim_requests') return [{ id: 'x1', orgId: 'org_a', leadId: 'l1', requesterId: 'usr_req', status: 'pending', note: null }];
        if (op.table === 'leads') return [{ id: 'l1', orgId: 'org_a', firstName: 'Pat', lastName: 'Lee', ownerId: null, assignedTo: null }];
        if (op.table === 'users') {
            if (!op.fields) return [requester];   // the approve's check: active
            if (!('active' in op.fields)) return [requester];   // the caller's own name, for the log
            asked.again++;
            return [{ ...requester, active: false, profile: { status: 'Deactivated' } }];   // read again after the claim missed
        }
        return [];
    };
    let res;
    const claimMissed = () => { throw Object.assign(new Error('division by zero'), { code: '22012' }); };
    await ask(async (e, c) => (res = await handler(e, c)), 'lead-requests', { method: 'PUT', body: { id: 'x1', action: 'approve' }, rows, execute: claimMissed, userId: 'user_mgr' }, 'Manager');
    const body = JSON.parse(res.body);
    assert.equal(asked.again, 1, 'the requester read again after the claim missed');
    assert.deepEqual([res.statusCode, body.code, body.error], [409, 'inactive', OWNER_WORDS.requesterInactive('Rae Req')]);
});

// ── §0.366: the owner the screen opened with (step 5b; Jeff, 17 Dec, Q1 "Keep edits, name owner") ──────────────────────

test('R18 (§0.366): a pick sent with the owner its picker opened on — taken while that is still the owner; another stored now is a 409 stale naming who has it, nothing written', () => {
    const now = DEAL('usr_ann', 'Ann Lee');
    assert.deepEqual(decide({ sent: { ownerId: 'usr_bob', fromOwnerId: 'usr_ann' }, stored: now }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' }, 'the from as stored: taken');
    const moved = decide({ sent: { ownerId: 'usr_bob', fromOwnerId: 'usr_off' }, stored: now });
    assert.deepEqual(moved.refused, { status: 409, code: 'stale', field: 'ownerId', error: OWNER_WORDS.moved('opportunity', 'Ann Lee'), current: { ownerId: 'usr_ann', name: 'Ann Lee' } });
    assert.equal(moved.refused.error, 'This deal\'s Sales Rep was changed to Ann Lee after you opened it, so your choice was not saved. Check the Sales Rep and save again.');
    // A null from is "none when it opened": a record given to someone since is refused; one still unassigned taken.
    assert.equal(code_(decide({ sent: { ownerId: 'usr_bob', fromOwnerId: null }, stored: now })), 'stale');
    assert.deepEqual(decide({ sent: { ownerId: 'usr_bob', fromOwnerId: null }, stored: DEAL(null, '') }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' });
    // Unassigned now, opened on Ann: who has it is no one.
    const freed = decide({ sent: { ownerId: 'usr_bob', fromOwnerId: 'usr_ann' }, stored: DEAL(null, '') });
    assert.deepEqual(freed.refused.current, { ownerId: null, name: null });
    assert.match(freed.refused.error, /changed to no one \(unassigned\) after you opened it/);
    // A label no member holds: the name it shows.
    assert.deepEqual(decide({ sent: { ownerId: 'usr_bob', fromOwnerId: 'usr_ann' }, stored: DEAL(null, 'Ghost Rep') }).refused.current, { ownerId: null, name: 'Ghost Rep' });
    // A clear and a pick by name are asked too.
    assert.equal(code_(decide({ sent: { ownerId: null, fromOwnerId: 'usr_bob' }, stored: now })), 'stale', 'a clear');
    assert.equal(code_(decide({ sent: { salesRep: 'Bob Day', fromOwnerId: 'usr_bob' }, stored: now })), 'stale', 'a name');
});

test('R19 (§0.366): the from is asked only where the owner is named anew on an update — a retry that landed, a create, an Undo and a save naming nothing are taken', () => {
    const now = DEAL('usr_bob', 'Bob Day');
    assert.deepEqual(decide({ sent: { ownerId: 'usr_bob', fromOwnerId: 'usr_ann' }, stored: now }), { write: null }, 'the pick is the owner now: a retry that landed');
    assert.deepEqual(decide({ sent: { nextSteps: 'x', fromOwnerId: 'usr_ann' }, stored: now }), { write: null }, 'naming no owner');
    assert.deepEqual(decide({ sent: { ownerId: 'usr_bob', fromOwnerId: 'usr_ann' } }).write, { ownerId: 'usr_bob', salesRep: 'Bob Day' }, 'a create has no from');
    assert.deepEqual(decide({ sent: { ownerId: 'usr_ann', fromOwnerId: 'usr_bob' }, restore: true }).write.ownerId, 'usr_ann', 'an Undo: as stored');
    assert.deepEqual(ownerReads({ entity: 'opportunity', sent: { nextSteps: 'x', fromOwnerId: 'usr_ann' }, stored: now, held: false }), { members: false, caller: false }, 'nothing named: nothing read');
    // Every entity, by its own field.
    for (const [entity, field, record] of [['task', 'Assigned To', 'task'], ['contact', 'Assign Rep', 'contact'], ['lead', 'assignee', 'lead'], ['account', 'owner', 'account']]) {
        const nameKey = { task: 'assignedTo', contact: 'assignedRep', lead: 'assignedTo', account: 'accountOwner' }[entity];
        const d = decide({ entity, sent: { ownerId: 'usr_bob', fromOwnerId: 'usr_off' }, stored: { id: 'r1', ownerId: 'usr_ann', [nameKey]: 'Ann Lee' } });
        assert.equal(d.refused?.code, 'stale', entity);
        assert.equal(d.refused.error, `This ${record}'s ${field} was changed to Ann Lee after you opened it, so your choice was not saved. Check the ${field} and save again.`);
    }
});

test('R20 (§0.366): a Sales Rep reads the rep gate first — never who has a deal she may not give', () => {
    const d = decide({ sent: { ownerId: 'usr_bob', fromOwnerId: 'usr_ann' }, stored: DEAL('usr_off', 'Otto Off'), canSeeAll: false, gate: 'deal', caller: ANN });
    assert.deepEqual([d.refused.code, d.refused.current], ['ownerGate', undefined]);
    const l = decide({ entity: 'lead', sent: { ownerId: 'usr_ann', fromOwnerId: null }, stored: { id: 'l1', ownerId: 'usr_bob', assignedTo: 'Bob Day' }, canSeeAll: false, gate: 'lead', caller: ANN });
    assert.deepEqual([l.refused.code, l.refused.current], ['ownerGate', undefined]);
});

test('HANDLERS (§0.366): each endpoint refuses a pick from a stale picker — 409 stale with `current`, nothing written; the from as stored is taken and never written', async () => {
    for (const [f, table, nameKey, stored] of ENDPOINTS) {
        const row = { ...stored, ownerId: 'usr_me', [nameKey]: 'Me Rep' };
        const x = await run(f, { method: 'PUT', body: { id: 'x1', ownerId: 'usr_bob', fromOwnerId: 'usr_off' }, table, row });
        assert.deepEqual([x.status, x.body.code, x.wrote], [409, 'stale', 0], `${f}: ${JSON.stringify(x.body)}`);
        assert.deepEqual(x.body.current, { ownerId: 'usr_me', name: 'Me Rep' }, f);
        assert.ok(x.body.error.includes('was changed to Me Rep after you opened it'), `${f}: ${x.body.error}`);
        const ok = await run(f, { method: 'PUT', body: { id: 'x1', ownerId: 'usr_bob', fromOwnerId: 'usr_me' }, table, row });
        assert.equal(ok.status, 200, `${f}: ${JSON.stringify(ok.body)}`);
        assert.ok(ok.given.some((g) => g.ownerId === 'usr_bob' && g[nameKey] === 'Bob Day'), `${f}: ${shownOf(ok.given)}`);
        assert.ok(ok.given.every((g) => !('fromOwnerId' in g)), `${f}: the from is never a column written`);
    }
});

test('HANDLERS (§0.366): a Sales Rep\'s stale save of a record now another\'s is answered by its ownership rule first — never a 409 with `current`', async () => {
    for (const [f, table, nameKey, stored] of ENDPOINTS) {
        // Accounts too (the review of §0.366): no screen sends an account's from, but its PUT asks step 5b as the others do.
        const row = { ...stored, ownerId: 'usr_bob', [nameKey]: 'Bob Day' };
        const x = await run(f, { method: 'PUT', role: 'User', body: { id: 'x1', ownerId: 'usr_me', fromOwnerId: 'usr_me' }, table, row });
        assert.ok([403, 404].includes(x.status), `${f}: ${x.status} ${JSON.stringify(x.body)}`);
        assert.equal(x.body.current, undefined, `${f}: who has it is not told`);
        assert.ok(!JSON.stringify(x.body).includes('Bob Day'), `${f}: never named`);
        assert.equal(x.wrote, 0, f);
    }
});

test('HANDLERS (§0.366, Q2 "Check whole file"): the deals bulk saves\' `?check=true` answers what the write answers, nothing written; a single body is refused', async () => {
    const deal = { ...ENDPOINTS[0][3], ownerId: 'usr_me', salesRep: 'Me Rep' };
    const runQ = async (method, body, check, more = {}) => {
        const handler = (await import(new URL('netlify/functions/opportunities.mjs', ROOT).href)).handler;
        let res;
        const answer = (op) => {
            if (op.table === 'users') return isCaller(op) ? [ROSTER[0]] : ROSTER;
            if (op.table === 'opportunities') return method === 'PUT' ? [deal] : [];
            if (op.table === 'settings') return [{ orgId: 'org_a', extra: { unassignedDealsVisibleToReps: true } }];
            return [];
        };
        await ask(async (e, c) => {
            if (check) e.queryStringParameters = { ...(e.queryStringParameters || {}), check: 'true' };
            res = await handler(e, c);
        }, 'opportunities', { method, body, rows: answer, userId: 'user_me', ...more }, more.role || 'Admin');
        let out = {};
        try { out = JSON.parse(res.body); } catch { /* none */ }
        return { status: res?.statusCode, body: out, wrote: G.ops.filter((o) => WRITES.has(o.kind)).length };
    };
    // Every refusal the write gives, the check gives — the same status and words.
    const REFUSING = [
        ['PUT', [{ id: 'x1', salesRep: 'Nobody Here' }]],
        ['PUT', [{ id: 'x1', salesRep: 'Tess Twin' }]],
        ['PUT', [{ id: 'x1', salesRep: 'Otto Off' }]],
        ['PUT', [{ id: 'x1', ownerId: 'usr_bob', fromOwnerId: 'usr_off' }]],
        ['PUT', [{ salesRep: 'Bob Day' }]],
        ['PUT', [{ id: 'x1', comments: [] }]],
        ['PUT', [{ id: 'x1', closeDateHistory: [] }]],
        ['PUT', [{ id: 'x1', probability: 140 }]],
        ['POST', [{ id: 'n1', opportunityName: 'A' }, { id: 'n1', opportunityName: 'B' }]],
        ['POST', [{ opportunityName: 'A' }]],
        ['POST', [{ id: 'n1', opportunityName: 'A', comments: [{ text: 'x' }] }]],
        ['POST', [{ id: 'n1', opportunityName: 'A', probability: -1, pipelineId: 'default' }]],
        ['POST', [{ id: 'n1', opportunityName: 'A', ownerId: 'usr_elsewhere', pipelineId: 'default' }]],
        // The link checks (the review of §0.366: no fixture refused at bulkDealLinks or checkBulkLinks, so a check asked
        // before them passed a file the write refuses): an account, a contact and a pipeline this org does not hold.
        ['PUT', [{ id: 'x1', accountId: 'acc_elsewhere' }]],
        ['PUT', [{ id: 'x1', contactIds: ['ct_elsewhere'] }]],
        ['PUT', [{ id: 'x1', pipelineId: 'pl_elsewhere' }]],
        ['POST', [{ id: 'n1', opportunityName: 'A', accountId: 'acc_elsewhere', pipelineId: 'default' }]],
        ['POST', [{ id: 'n1', opportunityName: 'A', contactIds: ['ct_elsewhere'], pipelineId: 'default' }]],
        ['POST', [{ id: 'n1', opportunityName: 'A', pipelineId: 'pl_elsewhere' }]],
    ];
    for (const [method, rows] of REFUSING) {
        const wrote = await runQ(method, structuredClone(rows), false);
        const checked = await runQ(method, structuredClone(rows), true);
        assert.ok(wrote.status >= 400, `${method} ${JSON.stringify(rows)} refused: ${wrote.status} ${JSON.stringify(wrote.body)}`);
        assert.deepEqual([checked.status, checked.body], [wrote.status, wrote.body], `${method} ${JSON.stringify(rows)}: the check answers as the write`);
        assert.equal(checked.wrote, 0, 'nothing written by a check');
    }
    // A file it takes: the rows counted, nothing written, audited or scored.
    for (const [method, rows] of [['PUT', [{ id: 'x1', salesRep: 'Bob Day' }]], ['POST', [{ id: 'n1', opportunityName: 'A', pipelineId: 'default' }]]]) {
        const ok = await runQ(method, rows, true);
        assert.deepEqual([ok.status, ok.body, ok.wrote], [200, { checked: 1 }, 0], `${method}: ${JSON.stringify(ok.body)}`);
        const empty = await runQ(method, [], true);
        assert.deepEqual([empty.status, empty.body, empty.wrote], [200, { checked: 0 }, 0]);
    }
    // A single body with ?check (CRITIQUE A5): refused before it is read, never written.
    for (const method of ['PUT', 'POST']) {
        const one = await runQ(method, { id: 'x1', salesRep: 'Bob Day', opportunityName: 'A' }, true);
        assert.deepEqual([one.status, one.body, one.wrote], [400, { error: 'A check takes a list of rows.' }, 0], method);
    }
    // A rep's check: her rows by her rules — another's deal not named, a hidden one an id of no deal.
    const rep = await runQ('PUT', [{ id: 'x1', salesRep: 'Bob Day' }], true, { role: 'User' });
    assert.deepEqual([rep.status, rep.body.code, rep.wrote], [403, 'ownerGate', 0], JSON.stringify(rep.body));
});

test('HANDLERS (the review of §0.366): Unassigned on a task or contact held by a name no member holds clears it — the rail\'s body as ownerSaveOf builds it, both columns written none', async () => {
    const { ownerSaveOf, openedOwnerOf } = await import(new URL('src/utils/ownerPicks.js', ROOT).href);
    const { leaveOut } = await import(new URL('src/utils/leaveOut.js', ROOT).href);
    for (const [f, table, nameKey, stored, entity] of [[...ENDPOINTS[1], 'task'], [...ENDPOINTS[3], 'contact']]) {
        const row = { ...stored, ownerId: null, [nameKey]: 'Old Name' };
        const own = ownerSaveOf({ picked: '', opened: openedOwnerOf(row, entity), create: false, entity });
        const body = leaveOut({ ...row, ...own.set }, own.leave);
        const x = await run(f, { method: 'PUT', body, table, row });
        assert.equal(x.status, 200, `${f}: ${JSON.stringify(x.body)}`);
        assert.ok(x.given.length > 0 && x.given.every((g) => g.ownerId === null && g[nameKey] === null), `REGRESSION (${f}): the name stood after Unassigned answered 200 — ${shownOf(x.given)}`);
    }
});

// tests/import-owners.test.mjs (state §0.369; PLAN step 31; guide §18b179 rule 20; Jeff, 18 Dec: "All four imports
// (Recommended)", "Refuse whole file (Recommended)", "As creating one (Recommended)", "Pick on the import (Recommended)")
// The four bulk POST imports — deals, leads, contacts, accounts — decide every row's owner by the single saves' rule
// (src/utils/ownerDecide.js, through _lib.mjs ownersDecided with create: true): a named owner is an active, joined member
// of this org, by id or by the name one such member holds; a Sales Rep's deals and leads name only herself; a file naming
// anyone else is refused WHOLE, its rows named, nothing written. A blank: a deal's, a contact's or an account's goes where
// its import's "Rows with no … go to:" says — the importer by id (the default), a member by id, or none (Unassigned: an
// Admin's or a Manager's alone); one asking nothing a deal's or a contact's the importer's, an account's an Admin's or a
// Manager's none and a Sales Rep's hers; a lead's a Sales Rep's own, an Admin's or a Manager's unassigned (Jeff, 18 Dec:
// "offer the same choice on contacts and accounts imports"). The check before the first write: ?check=true
// (deals, leads), ?check=owners (contacts, accounts). And an activity is logged by the caller, by id
// (src/utils/activityOwner.js): another member named is refused, an edit never moves it, an Undo keeps the stored owner.
// RULE the pure pieces; HANDLERS the real endpoints over the gate matrix's fake database; SCREENS the helpers the import
// screens use. The real database's half: tests/integration/import-owners.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from './gates/engine.mjs';
import { decideOwner, ownerReads, importBlankOf, OWNER_ROWS_WORDS, OWNER_WORDS } from '../src/utils/ownerDecide.js';
import { activityOwnerOf, ACTIVITY_OWNER_WORDS } from '../src/utils/activityOwner.js';
import { checkOf, checkPassedOf, checkNotListOf, checkOwnersOnlyOf, CHECK_LIST_WORDS, CHECK_OWNERS_WORDS } from '../src/utils/importCheck.js';
import { buildOpportunityRow, importOwnerWords, blankOwnerIdOf, blankOwnerKeysOf, newContactRow, newAccountRow } from '../src/utils/importRows.js';
import { precheckImport, CHECK_UNPROVEN } from '../src/utils/bulkClient.js';
import { ownerOptionsOf, blankChoiceOf } from '../src/utils/ownerPicks.js';

const ROOT = new URL('../', import.meta.url);
const G = globalThis.__gates;

// ── RULE ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

test('RULE: what an import row with no owner is — a deal, contact or account the importer\'s unless it asks for none; a lead an Admin\'s or a Manager\'s none, a rep\'s hers; an account asking nothing an Admin\'s or a Manager\'s none, a rep\'s hers', () => {
    assert.equal(importBlankOf('account', {}, true), 'none', 'asking nothing: an Admin\'s or a Manager\'s none, as before §0.369');
    assert.equal(importBlankOf('account', {}, false), 'caller', 'a rep\'s hers');
    assert.equal(importBlankOf('account', { ownerId: null, accountOwner: '' }, true), 'none', 'Unassigned');
    assert.equal(importBlankOf('account', { ownerId: null }, false), 'none', 'asked by a rep too — the rule refuses it');
    assert.equal(importBlankOf('account', { ownerId: null, accountOwner: 'Bob Day' }, false), 'caller', 'a row naming its owner is no Unassigned');
    assert.equal(importBlankOf('account', { ownerId: 'usr_bob' }, true), 'none', 'an id named is decided as named, never the blank');
    assert.equal(importBlankOf('contact', { ownerId: null, assignedRep: ' ' }, true), 'none', 'Unassigned, its blank name trimmed');
    assert.equal(importBlankOf('contact', { ownerId: null, assignedRep: 'Bob Day' }, true), 'caller');
    assert.equal(importBlankOf('lead', { ownerId: null }, false), 'caller', 'a lead keeps the single create\'s rule: a rep\'s hers');
    assert.equal(importBlankOf('lead', { ownerId: null }, true), 'none');
    assert.equal(importBlankOf('lead', {}, true), 'none');
    assert.equal(importBlankOf('lead', {}, false), 'caller');
    assert.equal(importBlankOf('contact', {}, true), 'caller');
    assert.equal(importBlankOf('contact', {}, false), 'caller');
    assert.equal(importBlankOf('opportunity', {}, true), 'caller', 'no owner asked for: the importer');
    assert.equal(importBlankOf('opportunity', { ownerId: null, salesRep: '' }, true), 'none', 'Unassigned: a null id beside a blank Sales Rep');
    assert.equal(importBlankOf('opportunity', { ownerId: null }, false), 'none', 'asked by a rep too — the rule refuses it (below)');
    assert.equal(importBlankOf('opportunity', { ownerId: null, salesRep: 'Bob Day' }, true), 'caller', 'a row naming its Sales Rep is no Unassigned');
    assert.equal(importBlankOf('opportunity', { ownerId: undefined }, true), 'caller', 'an id not null is no ask for none');
    assert.equal(importBlankOf('opportunity', { ownerId: '' }, true), 'caller');
    assert.equal(importBlankOf('task', {}, true), 'caller');
});

const ME = { id: 'usr_me', name: 'Me Rep' };
const BOB = { id: 'usr_bob', name: 'Bob Day', active: true, invited: false };
const decideCreate = (entity, sent, { canSeeAll = true, gate = null, blank = 'caller' } = {}) =>
    decideOwner({ entity, sent, stored: null, caller: ME, members: [{ ...ME, active: true, invited: false }, BOB], matches: [], canSeeAll, gate, blank });

test('RULE: a create asking for none writes no owner and reads no caller; a Sales Rep\'s deal or lead asking for none is refused', () => {
    assert.deepEqual(decideCreate('opportunity', { ownerId: null }, { gate: 'deal', blank: 'none' }), { write: { ownerId: null, salesRep: null } });
    assert.deepEqual(decideCreate('account', {}, { blank: 'none' }), { write: { ownerId: null, accountOwner: null } });
    assert.deepEqual(decideCreate('lead', {}, { gate: 'lead', blank: 'none' }), { write: { ownerId: null, assignedTo: null } });
    assert.deepEqual(decideCreate('contact', {}, { blank: 'caller' }), { write: { ownerId: 'usr_me', assignedRep: 'Me Rep' } }, 'the caller\'s, by id with the roster name');
    const rep = decideCreate('opportunity', { ownerId: null }, { gate: 'deal', canSeeAll: false, blank: 'none' });
    assert.deepEqual([rep.refused?.status, rep.refused?.code, rep.refused?.error], [403, 'ownerGate', OWNER_WORDS.dealGate]);
    const repLead = decideCreate('lead', {}, { gate: 'lead', canSeeAll: false, blank: 'none' });
    assert.deepEqual([repLead.refused?.status, repLead.refused?.code, repLead.refused?.error], [403, 'ownerGate', OWNER_WORDS.leadAssign]);
    for (const entity of ['account', 'contact']) {
        const repNone = decideCreate(entity, { ownerId: null }, { canSeeAll: false, blank: 'none' });
        assert.deepEqual([repNone.refused?.status, repNone.refused?.code, repNone.refused?.field, repNone.refused?.error], [403, 'ownerGate', 'ownerId', OWNER_WORDS.noOwnerGate(entity)], `${entity}: a rep's none refused, no gate needed`);
    }
    assert.equal(OWNER_WORDS.noOwnerGate('contact'), 'Only managers and admins can add contacts with no owner. Leave the owner out to make it yours.');
    assert.deepEqual(decideCreate('contact', { ownerId: null }, { blank: 'none' }), { write: { ownerId: null, assignedRep: null } }, 'an Admin\'s none');
    assert.deepEqual(ownerReads({ entity: 'account', sent: {}, blank: 'none' }), { members: false, caller: false }, 'none asked: nothing read');
    assert.equal(ownerReads({ entity: 'account', sent: {}, blank: 'caller' }).caller, true, 'the caller asked: read');
});

test('RULE: an activity is logged by the caller, by id — another member named refused; an edit never moves it; an Undo keeps the stored owner', () => {
    assert.deepEqual(activityOwnerOf({ sent: { author: 'Mallory' }, caller: ME }), { write: { ownerId: 'usr_me', author: 'Me Rep' } }, 'the body\'s author text never read');
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: 'usr_me' }, caller: ME }), { write: { ownerId: 'usr_me', author: 'Me Rep' } });
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: 'usr_bob' }, caller: ME }), { refused: { status: 400, field: 'ownerId', error: ACTIVITY_OWNER_WORDS.notCaller } });
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: null }, caller: ME }).write, { ownerId: 'usr_me', author: 'Me Rep' }, 'a null id is no one else');
    assert.deepEqual(activityOwnerOf({ sent: {}, caller: { id: null, name: 'Ghost' } }).write, { ownerId: null, author: null }, 'a caller with no row here: nobody, and no name');
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: 'usr_bob' }, caller: null }).refused?.error, ACTIVITY_OWNER_WORDS.notCaller, 'no caller: any id named is refused');
    // An edit.
    const stored = { id: 'a1', ownerId: 'usr_bob', author: 'Bob Day' };
    assert.deepEqual(activityOwnerOf({ sent: { notes: 'x', author: 'Me Rep' }, stored }), { write: null }, 'the author text never read on an edit');
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: 'usr_bob' }, stored }), { write: null }, 'the stored id sent back: kept');
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: 'usr_me' }, stored }), { refused: { status: 400, field: 'ownerId', error: ACTIVITY_OWNER_WORDS.moved } });
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: null }, stored }).refused?.error, ACTIVITY_OWNER_WORDS.moved, 'taken off: refused too');
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: null }, stored: { id: 'a1', ownerId: null } }), { write: null });
    // An Undo.
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: 'usr_bob', author: 'Old Name' }, restore: true, member: { id: 'usr_bob', name: 'Bob Day' } }).write, { ownerId: 'usr_bob', author: 'Bob Day' }, 'the member by id, their name now');
    assert.deepEqual(activityOwnerOf({ sent: { ownerId: 'usr_elsewhere', author: 'X' }, restore: true, member: null }).write, { ownerId: null, author: null }, 'an id no member here holds: none, no name');
    assert.deepEqual(activityOwnerOf({ sent: { author: '  Filed Label ' }, restore: true, member: null }).write, { ownerId: null, author: 'Filed Label' }, 'filed with no id: its label kept');
    assert.deepEqual(activityOwnerOf({ sent: {}, restore: true, member: null }).write, { ownerId: null, author: null });
});

test('RULE: the check a request asks — true, owners or none; a passed check counts its rows; a check of no list is a 400 in words', () => {
    assert.equal(checkOf({ queryStringParameters: { check: 'true' } }), 'true');
    assert.equal(checkOf({ queryStringParameters: { check: 'owners' } }), 'owners');
    for (const c of ['false', 'TRUE', '1', '', undefined]) assert.equal(checkOf({ queryStringParameters: { check: c } }), null, String(c));
    assert.equal(checkOf({}), null);
    assert.equal(checkOf(null), null);
    assert.deepEqual(checkPassedOf([1, 2, 3], { h: 1 }), { statusCode: 200, headers: { h: 1 }, body: JSON.stringify({ checked: 3 }) });
    assert.deepEqual(checkNotListOf({ h: 1 }), { statusCode: 400, headers: { h: 1 }, body: JSON.stringify({ error: CHECK_LIST_WORDS }) });
    // The review of §0.369: a whole-file check asked of an endpoint that checks its owners alone is a 400 in words.
    assert.deepEqual(checkOwnersOnlyOf({ h: 1 }), { statusCode: 400, headers: { h: 1 }, body: JSON.stringify({ error: CHECK_OWNERS_WORDS, field: 'check' }) });
    assert.match(CHECK_OWNERS_WORDS, /\?check=owners.*nothing was written/);
});

// ── HANDLERS ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const member = (id, name, more = {}) => ({ id, clerkUserId: id.replace(/^usr_/, 'user_'), orgId: 'org_a', name, email: `${id}@example.test`, role: 'User', active: true, profile: {}, ...more });
const ROSTER = [member('usr_me', 'Me Rep'), member('usr_bob', 'Bob Day'), member('usr_off', 'Otto Off', { active: false, profile: { status: 'Deactivated' } }),
    member('usr_inv', 'Ivy Inv', { clerkUserId: null, active: false, profile: { status: 'Invited' } }), member('usr_t1', 'Tess Twin'), member('usr_t2', 'Tess Twin')];
const WRITES = new Set(['insert', 'update', 'delete', 'batch', 'execute']);
const isCaller = (op) => op.kind === 'select' && op.table === 'users' && Object.keys(op.fields || {}).sort().join() === 'id,name';
const flat = (v) => (Array.isArray(v) ? v.flatMap(flat) : v && typeof v === 'object' ? [v] : []);
// One request as `me`; the table answers `row` where given, an insert the rows it was handed.
async function run(f, { method = 'POST', body, role = 'Admin', table, row = null, qs = {}, rows = {} }) {
    const handler = (await import(new URL(`netlify/functions/${f}.mjs`, ROOT).href)).handler;
    let res;
    const answer = (op) => {
        if (op.table === 'users') return isCaller(op) ? [ROSTER[0]] : ROSTER;
        if (table && op.table === table) {
            if (op.kind === 'insert') return flat(op.given).map((g) => ({ ...g, orgId: 'org_a' }));
            return row ? [row] : [];
        }
        return rows[op.table] || (op.table === 'settings' ? [{ orgId: 'org_a', extra: { unassignedDealsVisibleToReps: true } }] : []);
    };
    await ask(async (e, c) => (res = await handler(e, c)), f, { method, body, qs: Object.keys(qs).length ? qs : undefined, rows: answer, userId: 'user_me' }, role);
    let out = {};
    try { out = JSON.parse(res.body); } catch { /* none */ }
    const inserted = G.ops.filter((o) => o.kind === 'insert' && o.table === table).flatMap((o) => flat(o.given));
    return { status: res?.statusCode, body: out, wrote: G.ops.filter((o) => WRITES.has(o.kind)).length, inserted };
}
const IMPORTS = {
    opportunities: { table: 'opportunities', nameKey: 'salesRep', make: (id, more = {}) => ({ id, opportunityName: `Deal ${id}`, pipelineId: 'default', ...more }), check: 'true', gate: true },
    leads: { table: 'leads', nameKey: 'assignedTo', make: (id, more = {}) => ({ id, firstName: 'Pat', lastName: id, company: `Co ${id}`, ...more }), check: 'true', gate: true },
    contacts: { table: 'contacts', nameKey: 'assignedRep', make: (id, more = {}) => ({ id, firstName: 'Bo', lastName: id, ...more }), check: 'owners', gate: false },
    accounts: { table: 'accounts', nameKey: 'accountOwner', make: (id, more = {}) => ({ id, name: `Acct ${id}`, ...more }), check: 'owners', gate: false },
};
const ownerOf = (res, id) => res.inserted.find((r) => r.id === id);

test('HANDLERS: each bulk create writes every row\'s owner by the rule — a member named by id or by name, with the roster\'s name; a blank by its import\'s rule', async () => {
    const blankOwner = { opportunities: 'usr_me', leads: null, contacts: 'usr_me', accounts: null };   // asking nothing (an old screen's row)
    for (const [f, { table, nameKey, make }] of Object.entries(IMPORTS)) {
        const res = await run(f, { body: [make('r1'), make('r2', { ownerId: 'usr_bob' }), make('r3', { [nameKey]: '  bob day ' })], table });
        assert.ok([200, 201].includes(res.status), `${f}: ${JSON.stringify(res.body)}`);
        assert.equal(ownerOf(res, 'r1')?.ownerId ?? null, blankOwner[f], `${f}: the blank row`);
        assert.equal(ownerOf(res, 'r1')?.[nameKey] ?? null, blankOwner[f] ? 'Me Rep' : null, `${f}: the blank row's name`);
        for (const id of ['r2', 'r3']) assert.deepEqual([ownerOf(res, id)?.ownerId, ownerOf(res, id)?.[nameKey]], ['usr_bob', 'Bob Day'], `${f} ${id}`);
    }
});

test('HANDLERS: a file naming anyone who cannot own records is refused WHOLE — every row named, nothing written; an ambiguous name a 409', async () => {
    for (const [f, { table, nameKey, make }] of Object.entries(IMPORTS)) {
        for (const [bad, code, status] of [[{ [nameKey]: 'Otto Off' }, 'inactive', 400], [{ ownerId: 'usr_inv' }, 'invited', 400], [{ ownerId: 'usr_elsewhere' }, 'notMember', 400],
            [{ [nameKey]: 'Nobody Here' }, 'noOne', 400], [{ [nameKey]: 'Tess Twin' }, 'ambiguous', 409]]) {
            const res = await run(f, { body: [make('ok1'), make('bad1', bad), make('ok2', { ownerId: 'usr_bob' }), make('bad2', bad)], table });
            assert.deepEqual([res.status, res.body.code, res.wrote], [status, code, 0], `${f} ${JSON.stringify(bad)}: ${JSON.stringify(res.body)}`);
            assert.deepEqual(res.body.ids, ['bad1', 'bad2'], `${f}: each refused row named by id`);
            assert.ok(res.body.error.startsWith(OWNER_ROWS_WORDS[code]) && /"[^"]+bad1"/.test(res.body.error) && /bad2"\.$/.test(res.body.error), `${f}: the rows named in words — ${res.body.error}`);
        }
    }
});

test('HANDLERS: a Sales Rep\'s deals and leads rows name only herself — another member refused whole; her blank hers; a deal\'s Unassigned refused; her contacts and accounts may name any member', async () => {
    for (const [f, { table, nameKey, make, gate }] of Object.entries(IMPORTS)) {
        const other = await run(f, { role: 'User', body: [make('r1'), make('r2', { [nameKey]: 'Bob Day' })], table });
        if (gate) {
            assert.deepEqual([other.status, other.body.code, other.wrote, other.body.ids], [403, 'ownerGate', 0, ['r2']], `${f}: ${JSON.stringify(other.body)}`);
            assert.ok(other.body.error.startsWith(f === 'leads' ? OWNER_ROWS_WORDS.leadGate : OWNER_ROWS_WORDS.ownerGate), `${f}: its own words — ${other.body.error}`);
        } else {
            assert.ok([200, 201].includes(other.status), `${f}: ${JSON.stringify(other.body)}`);
            assert.equal(ownerOf(other, 'r2')?.ownerId, 'usr_bob', `${f}: no gate`);
        }
        const self = await run(f, { role: 'User', body: [make('r1'), make('r2', { ownerId: 'usr_me' })], table });
        assert.ok([200, 201].includes(self.status), `${f}: ${JSON.stringify(self.body)}`);
        assert.equal(ownerOf(self, 'r2')?.ownerId, 'usr_me');
        assert.equal(ownerOf(self, 'r1')?.ownerId ?? null, 'usr_me', `${f}: a rep's blank is hers`);
    }
});

test('HANDLERS: "Rows with no … go to:" — Unassigned (a null id beside a blank owner) an Admin\'s or a Manager\'s alone on the deals, contacts and accounts imports, refused whole from a Sales Rep in each record\'s words; a member chosen by id decided as named', async () => {
    const GATE_WORDS = { opportunities: OWNER_ROWS_WORDS.ownerGate, contacts: OWNER_ROWS_WORDS.contactGate, accounts: OWNER_ROWS_WORDS.accountGate };
    for (const f of ['opportunities', 'contacts', 'accounts']) {
        const { table, nameKey, make, check } = IMPORTS[f];
        const unowned = await run(f, { role: 'User', body: [make('r1', { ownerId: 'usr_me' }), make('r2', { ownerId: null })], table });
        assert.deepEqual([unowned.status, unowned.body.code, unowned.wrote, unowned.body.ids], [403, 'ownerGate', 0, ['r2']], `${f}: ${JSON.stringify(unowned.body)}`);
        assert.ok(unowned.body.error.startsWith(GATE_WORDS[f]), `${f}: its own words — ${unowned.body.error}`);
        const checked = await run(f, { role: 'User', qs: { check }, body: [make('r2', { ownerId: null })], table });
        assert.deepEqual([checked.status, checked.body.code, checked.wrote], [403, 'ownerGate', 0], `${f}: its check answers alike`);
        for (const role of ['Admin', 'Manager']) {
            const none = await run(f, { role, body: [make('r1', { ownerId: null }), make('r2'), make('r3', { ownerId: 'usr_bob' }), make('r4', { ownerId: null, [nameKey]: 'Bob Day' })], table });
            assert.equal(none.status, 201, `${f} ${role}: ${JSON.stringify(none.body)}`);
            assert.deepEqual([ownerOf(none, 'r1')?.ownerId ?? null, ownerOf(none, 'r1')?.[nameKey] ?? null], [null, null], `${f} ${role}: Unassigned`);
            assert.equal(ownerOf(none, 'r2')?.ownerId ?? null, f === 'accounts' ? null : 'usr_me', `${f} ${role}: a row asking nothing`);
            assert.deepEqual([ownerOf(none, 'r3')?.ownerId, ownerOf(none, 'r3')?.[nameKey]], ['usr_bob', 'Bob Day'], `${f} ${role}: a member chosen, by id`);
            assert.deepEqual([ownerOf(none, 'r4')?.ownerId, ownerOf(none, 'r4')?.[nameKey]], ['usr_bob', 'Bob Day'], `${f} ${role}: a row naming its owner is never Unassigned`);
        }
        const chosenOff = await run(f, { body: [make('r1', { ownerId: 'usr_off' })], table });
        assert.deepEqual([chosenOff.status, chosenOff.body.code, chosenOff.wrote], [400, 'inactive', 0], `${f}: a member chosen who cannot own records refused whole`);
    }
});

test('HANDLERS: the check before the first write — ?check=true (deals, leads), ?check=owners (contacts, accounts) — answers the write\'s owner refusal or the rows counted, writing nothing; a check of no list is a 400', async () => {
    for (const [f, { table, nameKey, make, check }] of Object.entries(IMPORTS)) {
        const passed = await run(f, { qs: { check }, body: [make('r1'), make('r2', { ownerId: 'usr_bob' })], table });
        assert.deepEqual([passed.status, passed.body, passed.wrote], [200, { checked: 2, ...(f === 'accounts' ? { taken: [] } : {}) }, 0], `${f}: ${JSON.stringify(passed.body)}`);
        const refused = await run(f, { qs: { check }, body: [make('r1'), make('r2', { [nameKey]: 'Otto Off' })], table });
        assert.deepEqual([refused.status, refused.body.code, refused.body.ids, refused.wrote], [400, 'inactive', ['r2'], 0], `${f}: ${JSON.stringify(refused.body)}`);
        const one = await run(f, { qs: { check }, body: make('r1'), table });
        assert.deepEqual([one.status, one.body.error, one.wrote], [400, CHECK_LIST_WORDS, 0], `${f}: ${JSON.stringify(one.body)}`);
    }
    // The contacts' and accounts' check asks the owners alone, before the rows' other links (a row naming a company or a
    // parent the import makes first would be refused if the links were asked now).
    const linked = await run('contacts', { qs: { check: 'owners' }, body: [IMPORTS.contacts.make('r1', { accountId: 'acct_made_later' })], table: 'contacts' });
    assert.deepEqual([linked.status, linked.body], [200, { checked: 1 }], JSON.stringify(linked.body));
    const parented = await run('accounts', { qs: { check: 'owners' }, body: [IMPORTS.accounts.make('r1', { parentAccountId: 'acct_made_later' })], table: 'accounts' });
    assert.deepEqual([parented.status, parented.body], [200, { checked: 1, taken: [] }], JSON.stringify(parented.body));
    // A check another endpoint takes is none here: the leads' ?check=owners writes (their check is 'true' alone).
    const leadOwners = await run('leads', { qs: { check: 'owners' }, body: [IMPORTS.leads.make('r1')], table: 'leads' });
    assert.ok(leadOwners.wrote > 0 && leadOwners.status === 201, `the leads endpoint takes ?check=true alone — ${JSON.stringify(leadOwners.body)}`);
    // And the contacts' and accounts' ?check=owners alone: their ?check=true — a whole check would ask links the import makes
    // first — is refused in words, nothing written, a list or one record (REVERSED in the review of §0.369: it ran the write,
    // so a caller asking a dry run with precheckImport's default check made every row).
    for (const f of ['contacts', 'accounts']) {
        for (const body of [[IMPORTS[f].make('r1')], IMPORTS[f].make('r1')]) {
            const whole = await run(f, { qs: { check: 'true' }, body, table: IMPORTS[f].table });
            assert.deepEqual([whole.status, whole.body, whole.wrote, whole.inserted.length], [400, { error: CHECK_OWNERS_WORDS, field: 'check' }, 0, 0],
                `REGRESSION (the review of §0.369): ${f} wrote on a check — ${JSON.stringify(whole.body)}`);
        }
    }
});

const ACTIVITY = { id: 'x1', orgId: 'org_a', type: 'Call', date: '2026-11-20', subject: 'Intro', contactIds: [], contactId: null };
test('HANDLERS: an activity\'s create writes the caller by id with her roster name, never the body\'s text; another member named is a 400, nothing written', async () => {
    const made = await run('activities', { role: 'User', body: { ...ACTIVITY, id: 'n1', author: 'Mallory' }, table: 'activities' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.deepEqual([ownerOf(made, 'n1')?.ownerId, ownerOf(made, 'n1')?.author], ['usr_me', 'Me Rep']);
    const other = await run('activities', { body: { ...ACTIVITY, id: 'n1', ownerId: 'usr_bob' }, table: 'activities' });
    assert.deepEqual([other.status, other.body.error, other.body.field, other.wrote], [400, ACTIVITY_OWNER_WORDS.notCaller, 'ownerId', 0], JSON.stringify(other.body));
    const self = await run('activities', { body: { ...ACTIVITY, id: 'n1', ownerId: 'usr_me' }, table: 'activities' });
    assert.equal(self.status, 201);
});

test('HANDLERS: an activity\'s edit keeps who logged it — its author text never read, another owner named a 400; an Undo keeps the stored owner by id', async () => {
    const stored = { ...ACTIVITY, ownerId: 'usr_me', author: 'Me Rep (as filed)' };
    const wasSql = G.sql;
    G.sql = true;   // the statement as drizzle writes it (tests/gates/engine.mjs): its DO UPDATE SET is the write an existing row takes
    let edit;
    try { edit = await run('activities', { method: 'PUT', body: { id: 'x1', notes: 'Called back', author: 'Mallory', ownerId: 'usr_me' }, table: 'activities', row: stored }); } finally { G.sql = wasSql; }
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    const write = G.ops.find((o) => o.kind === 'update' && o.table === 'activities');   // moved in §0.396: an update of what the body names
    const setPart = (String(write?.sql?.().text || '').split(/ set /i)[1] || '').split(/ where /i)[0];
    assert.ok(setPart.includes('"notes"') && !setPart.includes('"author"') && !setPart.includes('"owner_id"'), `REGRESSION (§0.369): an edit's update writes who logged it from the body — ${setPart}`);
    assert.ok(!G.ops.some((o) => o.kind === 'insert' && o.table === 'activities'), 'the stored pair stands: nothing written over it');
    const moved = await run('activities', { method: 'PUT', body: { id: 'x1', ownerId: 'usr_bob' }, table: 'activities', row: stored });
    assert.deepEqual([moved.status, moved.body.error, moved.wrote], [400, ACTIVITY_OWNER_WORDS.moved, 0], JSON.stringify(moved.body));
    const undo = await run('activities', { body: { ...ACTIVITY, id: 'n1', restore: true, ownerId: 'usr_off', author: 'Old Name' }, table: 'activities' });
    assert.equal(undo.status, 201, JSON.stringify(undo.body));
    assert.deepEqual([ownerOf(undo, 'n1')?.ownerId, ownerOf(undo, 'n1')?.author], ['usr_off', 'Otto Off'], 'a deactivated member\'s, by id, their name now');
    const gone = await run('activities', { body: { ...ACTIVITY, id: 'n1', restore: true, ownerId: 'usr_elsewhere', author: 'Stranger' }, table: 'activities' });
    assert.deepEqual([ownerOf(gone, 'n1')?.ownerId ?? null, ownerOf(gone, 'n1')?.author ?? null], [null, null], 'an id of no member here: none');
});

// ── SCREENS ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test('SCREENS: the deals import\'s blank goes where its choice says — the importer by id, a member by id, or Unassigned as a null id; a row naming its Sales Rep never the choice\'s', () => {
    const opts = { currentUserId: 'usr_me', pipelineId: 'p', today: '2026-12-18', newId: () => 'n1' };
    assert.deepEqual([buildOpportunityRow({ account: 'A' }, opts).ownerId, buildOpportunityRow({ account: 'A' }, opts).salesRep], ['usr_me', '']);
    const toBob = buildOpportunityRow({ account: 'A' }, { ...opts, blankOwnerId: 'usr_bob' });
    assert.deepEqual([toBob.ownerId, toBob.salesRep], ['usr_bob', '']);
    const none = buildOpportunityRow({ account: 'A' }, { ...opts, blankOwnerId: null });
    assert.ok('ownerId' in none && none.ownerId === null && none.salesRep === '');
    assert.ok(!('ownerId' in buildOpportunityRow({ account: 'A', salesRep: 'Bob Day' }, { ...opts, blankOwnerId: null })));
    assert.ok(!('ownerId' in buildOpportunityRow({ account: 'A' }, { ...opts, currentUserId: '' })), 'no id: nothing sent, the server\'s caller');
    assert.ok(!('ownerId' in buildOpportunityRow({ account: 'A' }, { ...opts, existingId: 'd9', blankOwnerId: null })), 'an overwrite keeps its owner');
    assert.equal(importBlankOf('opportunity', none, true), 'none', 'the row the screen builds is the server\'s none');
    assert.equal(blankOwnerIdOf('', true), null, 'Unassigned');
    assert.equal(blankOwnerIdOf('usr_bob', true), 'usr_bob');
    assert.equal(blankOwnerIdOf(null, true), undefined, 'nothing chosen: the importer');
    assert.equal(blankOwnerIdOf('', false), undefined, 'a rep has no choice');
    assert.equal(blankOwnerIdOf('usr_bob', false), undefined);
});

test('SCREENS: the contacts and accounts imports\' new rows go where their choice says — the importer by id, a member by id, Unassigned as a null id; a row naming its owner never the choice\'s', () => {
    for (const [build, nameKey] of [[newContactRow, 'assignedRep'], [newAccountRow, 'accountOwner']]) {
        assert.deepEqual(build({ id: 'a' }, 'usr_me'), { id: 'a', ownerId: 'usr_me' }, `${nameKey}: the importer`);
        assert.deepEqual(build({ id: 'a' }, 'usr_me', 'usr_bob'), { id: 'a', ownerId: 'usr_bob' });
        assert.deepEqual(build({ id: 'a', [nameKey]: '  ' }, 'usr_me', null), { id: 'a', [nameKey]: '  ', ownerId: null }, 'Unassigned');
        assert.deepEqual(build({ id: 'a', [nameKey]: 'Bob Day' }, 'usr_me', null), { id: 'a', [nameKey]: 'Bob Day' }, 'named: kept');
        assert.deepEqual(build({ id: 'a' }, ''), { id: 'a' }, 'no id: nothing sent');
        assert.equal(importBlankOf(nameKey === 'assignedRep' ? 'contact' : 'account', build({ id: 'a' }, 'usr_me', null), true), 'none', 'the row the screen builds is the server\'s none');
    }
    assert.deepEqual(blankOwnerKeysOf({}, 'salesRep', { currentUserId: 'usr_me', blankOwnerId: '' }), {}, 'an empty id: nothing');
    assert.deepEqual(blankOwnerKeysOf({ salesRep: 'X' }, 'salesRep', { currentUserId: 'usr_me' }), {});
    assert.deepEqual(blankOwnerKeysOf(null, 'salesRep', { currentUserId: 'usr_me' }), { ownerId: 'usr_me' });
});

test('SCREENS: each import says what a blank and a named owner do, by role', () => {
    assert.match(importOwnerWords('opportunities', true), /^Rows with no Sales Rep go to the member chosen below\. A Sales Rep the file names must be an active member who has joined/);
    assert.match(importOwnerWords('opportunities', false), /^Rows with no Sales Rep are yours\. A Sales Rep the file names must be you\./);
    assert.match(importOwnerWords('leads', true), /unassigned pool/);
    assert.match(importOwnerWords('leads', false), /is yours\. An Assigned To the file names must be you\./);
    assert.equal(importOwnerWords('contacts', false), 'The contacts this file adds are yours; a contact it overwrites keeps its owner.');
    assert.equal(importOwnerWords('contacts', true), 'The contacts this file adds go to the member chosen below; a contact it overwrites keeps its owner.');
    assert.match(importOwnerWords('accounts', true), /^Rows with no Account Owner stay unassigned unless you choose a member below\. An Account Owner the file names must be an active member who has joined/);
    assert.match(importOwnerWords('accounts', false), /^Rows with no Account Owner are yours\. An Account Owner the file names must be an active member who has joined/);
    for (const t of ['opportunities', 'leads', 'accounts']) for (const w of [true, false]) assert.ok(importOwnerWords(t, w).includes('refused whole: nothing is imported, and each row is named.'), `${t} ${w}`);
    assert.equal(importOwnerWords('users', true), '');
});

test('SCREENS: precheckImport asks the check named, with the rows as built; a refusal in words by the file\'s rows; an unread answer the house words; an org switch stops', async () => {
    const calls = [];
    const checkBulk = (answer) => async (url, rows, o) => { calls.push([url, rows.map((r) => r.id), o.method, o.check]); return answer; };
    const rows = [{ id: 'a' }, { id: 'b' }];
    const rowOfId = new Map([['a', 4], ['b', 9]]);
    assert.equal(await precheckImport({ checkBulk: checkBulk({ ok: true }), url: '/x', rows, rowOfId, check: 'owners' }), null);
    assert.deepEqual(calls.pop(), ['/x', ['a', 'b'], 'POST', 'owners']);
    await precheckImport({ checkBulk: checkBulk({ ok: true }), url: '/x', rows, rowOfId });
    assert.equal(calls.pop()[3], 'true', 'the default is the whole check');
    const no = await precheckImport({ checkBulk: checkBulk({ ok: false, error: 'These rows name a deactivated member.', ids: ['b'] }), url: '/x', rows, rowOfId });
    assert.equal(no.words, 'Nothing was imported. These rows name a deactivated member. Row 9 of the file.');
    assert.deepEqual(await precheckImport({ checkBulk: checkBulk({ ok: false, unproven: true }), url: '/x', rows, rowOfId }), { words: CHECK_UNPROVEN });
    assert.deepEqual(await precheckImport({ checkBulk: checkBulk({ ok: false, stopped: true }), url: '/x', rows, rowOfId }), { stopped: true });
    calls.length = 0;
    assert.deepEqual(await precheckImport({ checkBulk: checkBulk({ ok: true }), url: '/x', rows, rowOfId, stillOrg: () => false }), { stopped: true });
    assert.equal(calls.length, 0, 'switched before the check: nothing asked');
    assert.equal(await precheckImport({ checkBulk: checkBulk({ ok: false }), url: '/x', rows: [], rowOfId }), null, 'no rows: nothing to check');
    assert.equal(calls.length, 0);
});

test('SCREENS (the review of §0.369): the blank choice opens on Me for deals and contacts — an untouched choice sends the importer by id — and on Unassigned for accounts; Unassigned and a member as picked; what its options leave out held as itself — the load\'s words while the team is unread, a member who may no longer own records "(not in your choices)"', () => {
    const opts = ownerOptionsOf(ROSTER, [], { me: 'usr_me', orgId: 'org_a', wholeOrg: true });
    assert.deepEqual(opts.map((o) => o.value).sort(), ['usr_bob', 'usr_me', 'usr_t1', 'usr_t2'], 'who may own: the active, joined members');
    const at = (p) => blankChoiceOf({ entity: 'opportunity', options: opts, users: ROSTER, ...p });
    assert.deepEqual(at({ pick: null, me: 'usr_me' }), { value: 'usr_me', held: null }, 'REGRESSION (the review of §0.369): the choice did not open on Me');
    assert.equal(blankOwnerIdOf(at({ me: 'usr_me' }).value, true), 'usr_me', 'REGRESSION (the review of §0.369): an untouched choice sent no importer — every blank row unassigned');
    assert.deepEqual(at({ me: null }), { value: null, held: null }, 'no row here: nothing to send');
    assert.equal(blankOwnerIdOf(at({ me: null }).value, true), undefined, 'the server\'s blank');
    assert.deepEqual(at({ pick: '', me: 'usr_me' }), { value: '', held: null }, 'Unassigned picked');
    assert.equal(blankOwnerIdOf(at({ pick: '', me: 'usr_me' }).value, true), null);
    assert.deepEqual(at({ pick: 'usr_bob', me: 'usr_me' }), { value: 'usr_bob', held: null });
    // Each import as it opens (Jeff, 18 Dec: "Unassigned", of the accounts'): a deal's and a contact's blank the importer's, an
    // account's nobody's — whether or not the viewer has a row here, and never a Sales Rep's, whose blanks are hers.
    const opens = (entity, me, wholeOrg) => blankOwnerIdOf(blankChoiceOf({ me, entity, options: opts, users: ROSTER }).value, wholeOrg);
    assert.deepEqual(['opportunity', 'contact', 'account'].map((e) => opens(e, 'usr_me', true)), ['usr_me', 'usr_me', null], 'REGRESSION: an account import\'s blank owner given to the importer unasked');
    assert.equal(opens('account', null, true), null);
    assert.equal(opens('account', 'usr_me', false), undefined, 'a Sales Rep\'s blank accounts are hers');
    assert.deepEqual(blankChoiceOf({ pick: 'usr_me', me: 'usr_me', entity: 'account', options: opts, users: ROSTER }), { value: 'usr_me', held: null }, 'Me, picked');
    assert.deepEqual(blankChoiceOf({ me: 'usr_me', entity: 'account', options: [], users: [], unread: 'Loading the team…' }), { value: '', held: null }, 'the team unread: Unassigned still, as it would send');
    // The team unread: no option holds even Me — the value held as the load's words, never drawn as Unassigned.
    assert.deepEqual(blankChoiceOf({ me: 'usr_me', entity: 'opportunity', options: [], users: [], unread: 'Loading the team…' }),
        { value: 'usr_me', held: { value: 'usr_me', label: 'Loading the team…' } }, 'REGRESSION (the review of §0.369): the unread team\'s Me drawn as Unassigned');
    // A member picked who may no longer own records (deactivated since the team was read again), and an id no member holds.
    for (const entity of ['opportunity', 'contact', 'account']) {
        assert.deepEqual(blankChoiceOf({ pick: 'usr_off', me: 'usr_me', entity, options: opts, users: ROSTER }), { value: 'usr_off', held: { value: 'usr_off', label: 'Otto Off (not in your choices)' } }, entity);
        assert.deepEqual(blankChoiceOf({ pick: 'usr_gone', me: 'usr_me', entity, options: opts, users: ROSTER }).held, { value: 'usr_gone', label: 'A former member (not in your choices)' }, entity);
    }
});

test('SCREENS (the review of §0.369): the blank choice drawn — the member it sends is the option selected; held, itself, disabled; never "Unassigned" while it sends a member', async () => {
    const { buildSync } = await import('esbuild');
    const { createRequire } = await import('node:module');
    const { fileURLToPath } = await import('node:url');
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const require = createRequire(import.meta.url);
    const out = buildSync({ stdin: { contents: "export { default as OwnerSelect } from './src/components/ui/OwnerSelect.jsx';", resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, m, m.exports);
    const { OwnerSelect } = m.exports;
    const opts = ownerOptionsOf(ROSTER, [], { me: 'usr_me', orgId: 'org_a', wholeOrg: true });
    // As CsvImportModal draws it: value={blankShown ?? ''} held={blankHeld} blank="Unassigned".
    const draw = (c) => renderToStaticMarkup(createElement(OwnerSelect, { options: c.options ?? opts, value: c.value ?? '', held: c.held, blank: 'Unassigned', onChange: () => {} }));
    const selected = (html) => (html.match(/<option[^>]*selected=""[^>]*>([^<]*)<\/option>/) || [])[1] ?? null;
    assert.equal(selected(draw(blankChoiceOf({ me: 'usr_me', entity: 'opportunity', options: opts, users: ROSTER }))), 'Me Rep', 'Me, as a deals import opens');
    assert.equal(selected(draw(blankChoiceOf({ me: 'usr_me', entity: 'account', options: opts, users: ROSTER }))), 'Unassigned', 'as an accounts import opens');
    assert.equal(selected(draw(blankChoiceOf({ pick: '', me: 'usr_me', entity: 'opportunity', options: opts, users: ROSTER }))), 'Unassigned');
    const unread = blankChoiceOf({ me: 'usr_me', entity: 'contact', options: [], users: [], unread: 'Loading the team…' });
    const u = draw({ ...unread, options: [] });
    assert.equal(selected(u), 'Loading the team…', `REGRESSION (the review of §0.369): drawn as another than it sends — ${u}`);
    assert.ok(u.includes('<option value="usr_me" disabled="" selected="">Loading the team…</option>'), 'held: disabled, never picked anew');
    const off = draw(blankChoiceOf({ pick: 'usr_off', me: 'usr_me', entity: 'account', options: opts, users: ROSTER }));
    assert.equal(selected(off), 'Otto Off (not in your choices)', `REGRESSION (the review of §0.369): a member picked drawn as Unassigned — ${off}`);
});

// ── GUARDS ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const { readFileSync } = await import('node:fs');
const src = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const noComments = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');

test('GUARDS: no screen sends who logged an activity — the create strips it, Quick log and the deal History send none, the rail\'s edit leaves both out; the dialog draws it by id', () => {
    const hook = noComments(src('src/hooks/useActivities.js'));
    assert.ok(hook.includes('const { author: _author, ownerId: _ownerId, ...logged } = activityData;') && hook.includes('const newActivity = { ...logged, id: newId, createdAt: new Date().toISOString() };'), 'REGRESSION (§0.369): a create sent the author');
    assert.ok(!/\bauthor\s*:/.test(noComments(src('src/components/layout/QuickLogFab.jsx'))), 'REGRESSION (§0.369): Quick log sent a name as the author');
    assert.ok(!noComments(src('src/components/layout/ModalLayer.jsx')).includes('author: currentUser'), 'REGRESSION (§0.369): the deal History sent a name as the author');
    assert.ok(noComments(src('src/components/rails/ActivityRail.jsx')).includes("            'author', 'ownerId',\n            ...untouchedActivityFields("), 'the edit leaves both out');
    const dlg = noComments(src('src/components/modals/ActivityDetailDialog.jsx'));
    assert.ok(dlg.includes("const authorWords = ownerLineWords(a, rosterById(settings?.users), 'activity', unreadWords(loads, ['users']));") && dlg.includes('authorWords={authorWords}') && !/activity\.author\b/.test(dlg), 'drawn by id, never the stored label alone');
});

test('GUARDS: the deals, contacts and accounts imports offer their blank choice to an Admin or a Manager alone, by who may own that record, and send it; each import asks its check before the first write', () => {
    const m = noComments(src('src/components/modals/CsvImportModal.jsx'));
    assert.ok(m.includes("const blankRecords = importType === 'contacts' ? unarchived(contacts) : importType === 'accounts' ? unarchived(accounts) : opportunities;"));
    assert.ok(m.includes('const blankOpts = ownerOptionsOf(users, blankRecords, { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll });'));
    for (const t of ['Opportunities', 'Contacts', 'Accounts']) assert.ok(m.includes(`result = await onImport${t}(newRecords, overwrites, { blankOwnerId: blankOwnerIdOf(blankShown, canSeeAll) });`), t);
    assert.ok(m.includes("const BLANK_CHOICE = Object.freeze({ opportunities: 'Rows with no Sales Rep go to', accounts: 'Rows with no Account Owner go to', contacts: 'New contacts go to' });"));
    assert.ok(m.includes('<OwnerSelect options={blankOpts} value={blankShown ?? \'\'} held={blankHeld} blank="Unassigned" disabled={!!teamUnread || importing}'), 'held while the team is unread; what it holds drawn as itself (the review of §0.369)');
    assert.ok(m.includes('{blankChoice && canSeeAll && ('), 'an Admin\'s or a Manager\'s alone');
    const ml = noComments(src('src/components/layout/ModalLayer.jsx'));
    assert.ok(ml.includes('onImportContacts={async (newContacts, overwrites = [], { blankOwnerId } = {}) => {') && ml.includes('...newContactRow(paired(c), currentUserId, blankOwnerId),'), 'the contacts take it');
    assert.ok(ml.includes('onImportAccounts={async (newAccounts, overwrites = [], { blankOwnerId } = {}) => {') && ml.includes('return newAccountRow(r, currentUserId, blankOwnerId); }));'), 'the accounts take it');
    assert.ok(ml.includes("...(currentUserId ? { ownerId: currentUserId } : {}),"), 'a contact import\'s new company the importer\'s (Q100 A)');
    for (const [url, check] of [['contacts', "check: 'owners'"], ['accounts', "check: 'owners'"]]) {
        const call = `precheckImport({ checkBulk: bulk.checkBulk, url: '/.netlify/functions/${url}',`;
        assert.ok(ml.includes(call) && ml.slice(ml.indexOf(call), ml.indexOf(call) + 300).includes(check), `${url}: its check`);
        assert.ok(ml.indexOf(call) < ml.indexOf(`bulk.postNew('/.netlify/functions/${url}'`, ml.indexOf(call)) && ml.indexOf(`bulk.postNew('/.netlify/functions/${url}'`, ml.indexOf(call)) > -1, `${url}: before the write`);
    }
    const lead = "precheckImport({ checkBulk: bulk.checkBulk, url: '/.netlify/functions/leads',";
    assert.ok(ml.includes(lead), 'the leads import checks too');
    const contactCheck = ml.indexOf("url: '/.netlify/functions/contacts', rows: contactsWithIds");
    const companies = ml.indexOf("bulk.postNew('/.netlify/functions/accounts', newAccts");
    assert.ok(contactCheck > -1 && companies > contactCheck, 'the contacts checked before any company is made');
});

test('GUARDS (the review of §0.369): the blank choice is drawn and sent from one value — blankChoiceOf\'s, held where its options leave it out; Import waits while the team is unread; each import\'s owner words by the viewer\'s role', () => {
    const m = noComments(src('src/components/modals/CsvImportModal.jsx'));
    assert.ok(m.includes("const BLANK_ENTITY = Object.freeze({ opportunities: 'opportunity', accounts: 'account', contacts: 'contact' });"));
    assert.ok(m.includes('const { value: blankShown, held: blankHeld } = blankChoiceOf({ pick: blankPick, me: myIdHere, entity: BLANK_ENTITY[importType], options: blankOpts, users, unread: teamUnread });'),
        'REGRESSION (the review of §0.369): the choice drawn from another value than it sends');
    assert.equal((m.match(/\bblankShown\b/g) || []).length, 5, 'drawn once, sent by the three imports — no second default');
    assert.ok(m.includes('const choiceUnread = !!(blankChoice && canSeeAll && teamUnread);'), 'the choice drawn and the team unread');
    assert.ok(m.includes('disabled={importing || choiceUnread || previewData.length === 0}') && m.includes('opacity: (importing || choiceUnread || previewData.length === 0) ? 0.5 : 1'),
        'REGRESSION (the review of §0.369): Preview imported while the choice could not show whom it sends');
    assert.ok(m.includes('disabled={importing || choiceUnread}\n') && m.includes("opacity: importing ? 0.8 : choiceUnread ? 0.5 : 1"), 'REGRESSION (the review of §0.369): the duplicates\' Import, the same');
    assert.ok(m.includes('{teamUnread} Import waits until the team is read.'), 'said in words');
    // C-3 "say this in words": the role each screen hands its words is the viewer's (an Admin's words read to a Sales Rep
    // promised a pool or a choice she does not have).
    assert.ok(m.includes('{importOwnerWords(importType, canSeeAll)}'), 'REGRESSION (the review of §0.369): the CSV import\'s owner words not by role');
    const lead = noComments(src('src/components/modals/LeadImportModal.jsx'));
    assert.ok(lead.includes("{importOwnerWords('leads', canSeeAll)}") && lead.includes('const { escapeBlocked, canSeeAll } = useApp();'), 'REGRESSION (the review of §0.369): the leads import\'s owner words not by role');
});

// ── DRIVEN ───────────────────────────────────────────────────────────────────────────────────────────────────────────
// ModalLayer's contacts and accounts import handlers, run as written (their source, its own closures handed in): the owner
// check asked before anything is sent — a refusal sends nothing (no company, no contact, no level) and names the file's
// rows; a check that passes sends the rows with their blank owner as the import chose (Jeff, 18 Dec: "offer the same choice
// on contacts and accounts imports"), never a row's place in the file; the contact import's new company the importer's.
const handlerOf = (ml, start, end) => {
    const i = ml.indexOf(start);
    assert.ok(i > -1, `the handler: ${start}`);
    return ml.slice(i, ml.indexOf(end, i)).replace(/\}\}\s*$/, '}').slice(start.indexOf('async'));
};
test('DRIVEN: the contacts and accounts imports ask the owners first — a refusal sends nothing and names the file\'s rows; a pass sends each new row\'s blank owner as chosen', async () => {
    const receipts = await import('../src/utils/importReceipt.js');
    const rowsMod = await import('../src/utils/importRows.js');
    const { importLevels, sendLevels, withoutTaken } = await import('../src/utils/importParents.js');
    const ml = src('src/components/layout/ModalLayer.jsx');
    const none = () => {};
    const settle = (r) => { if (!receipts.isClean(r)) throw new receipts.ImportError(r, 'contact'); return r; };
    const fake = (check) => {
        const did = { checks: [], posts: [] };
        return { did, bulk: {
            checkBulk: async (url, rows, o) => { did.checks.push([url, o.check, rows.map((r) => r.id)]); return check(rows); },
            postNew: async (url, rows) => { did.posts.push([url, structuredClone(rows)]); return { landed: rows, failed: [], inserted: rows.length, attempted: rows.length, error: null }; },
            putBulk: async (url, rows) => ({ updated: rows.length, notFound: [], forbidden: [], appliedIds: rows.map((r) => r.id), attempted: rows.length }),
        } };
    };
    const refuseFirst = (rows) => ({ ok: false, error: 'These rows name a deactivated member.', ids: [rows[0].id] });

    // Contacts.
    const cNames = ['requestOrg', 'stillOrg', 'newContactRow', 'currentUserId', 'currentUser', 'precheckImport', 'bulk', 'stopped', 'ImportError', 'emptyReceipt',
        'setAccounts', 'onProgress', 'setContacts', 'heldAsStamped', 'receiptFromInsert', 'receiptFromUpdate', 'applyOverwrites', 'loadContacts', 'settle', 'mergeReceipts', 'receiptFromRefused'];
    const cSrc = handlerOf(ml, 'onImportContacts={async (newContacts, overwrites = [], { blankOwnerId } = {}) => {', '\n                    onImportAccounts={');
    const contactsImport = (bulk) => new Function(...cNames, `return ${cSrc};`)(
        () => 'org_a', () => true, rowsMod.newContactRow, 'usr_adm', 'Ada Admin', precheckImport, bulk, () => ({ stopped: true }), receipts.ImportError, receipts.emptyReceipt,
        none, none, none, rowsMod.heldAsStamped, receipts.receiptFromInsert, receipts.receiptFromUpdate, none, none, settle, receipts.mergeReceipts, receipts.receiptFromRefused);
    const NEWC = () => [{ firstName: 'Ann', lastName: 'One', _row: 4, _company: { key: 'acme', name: 'Acme' } }, { firstName: 'Bo', lastName: 'Two', _row: 6 }];
    const cRefused = fake(refuseFirst);
    await assert.rejects(contactsImport(cRefused.bulk)(NEWC(), []), (e) => {
        assert.ok(e instanceof receipts.ImportError, String(e));
        assert.equal(e.receipt.error, 'Nothing was imported. These rows name a deactivated member. Row 4 of the file.');
        return true;
    });
    assert.deepEqual([cRefused.did.checks.map((c) => [c[0], c[1]]), cRefused.did.posts.length], [[['/.netlify/functions/contacts', 'owners']], 0], 'REGRESSION (§0.369): a refused owner check made a company or a contact');
    for (const [blankOwnerId, want] of [[undefined, 'usr_adm'], ['usr_bob', 'usr_bob'], [null, null]]) {
        const passed = fake(() => ({ ok: true }));
        await contactsImport(passed.bulk)(NEWC(), [], { blankOwnerId });
        const [co, cs] = passed.did.posts;
        assert.deepEqual([co[0], co[1].map((r) => [r.name, r.ownerId])], ['/.netlify/functions/accounts', [['Acme', 'usr_adm']]], 'the new company first, the importer\'s (Q100 A)');
        assert.equal(cs[0], '/.netlify/functions/contacts');
        assert.deepEqual(cs[1].map((r) => r.ownerId), [want, want], `the contacts' blank as chosen: ${String(blankOwnerId)}`);
        assert.ok(cs[1].every((r) => !('_row' in r) && !('_company' in r)), 'never a row\'s place in the file');
        assert.deepEqual(passed.did.checks[0][2], cs[1].map((r) => r.id), 'the very rows checked are sent');
    }

    // Accounts.
    const aNames = ['requestOrg', 'stillOrg', 'importLevels', 'newAccountRow', 'currentUserId', 'precheckImport', 'bulk', 'stopped', 'ImportError', 'emptyReceipt',
        'onProgress', 'sendLevels', 'setAccounts', 'receiptFromInsert', 'isClean', 'loadAccounts', 'mergeReceipts', 'applyOverwrites', 'receiptFromUpdate', 'settle', 'withoutTaken', 'receiptFromRefused'];
    const aSrc = handlerOf(ml, 'onImportAccounts={async (newAccounts, overwrites = [], { blankOwnerId } = {}) => {', '\n                    onImportOpportunities={');
    const accountsImport = (bulk) => new Function(...aNames, `return ${aSrc};`)(
        () => 'org_a', () => true, importLevels, rowsMod.newAccountRow, 'usr_adm', precheckImport, bulk, () => ({ stopped: true }), receipts.ImportError, receipts.emptyReceipt,
        none, sendLevels, none, receipts.receiptFromInsert, receipts.isClean, none, receipts.mergeReceipts, none, receipts.receiptFromUpdate, settle, withoutTaken, receipts.receiptFromRefused);
    const NEWA = () => [{ _ref: 0, name: 'Top', _row: 3 }, { _ref: 1, name: 'Named', accountOwner: 'Bob Day', _row: 5 }];
    const aRefused = fake(refuseFirst);
    await assert.rejects(accountsImport(aRefused.bulk)(NEWA(), []), (e) => e instanceof receipts.ImportError && e.receipt.error === 'Nothing was imported. These rows name a deactivated member. Row 3 of the file.');
    assert.deepEqual([aRefused.did.checks.map((c) => [c[0], c[1]]), aRefused.did.posts.length], [[['/.netlify/functions/accounts', 'owners']], 0], 'REGRESSION (§0.369): a refused owner check sent a level');
    for (const [blankOwnerId, want] of [[undefined, 'usr_adm'], ['usr_bob', 'usr_bob'], [null, null]]) {
        const passed = fake(() => ({ ok: true }));
        await accountsImport(passed.bulk)(NEWA(), [], { blankOwnerId });
        const sent = passed.did.posts.flatMap((p) => p[1]);
        assert.deepEqual(sent.map((r) => [r.name, 'ownerId' in r ? r.ownerId : 'none sent']), [['Top', want], ['Named', 'none sent']], `the accounts' blank as chosen: ${String(blankOwnerId)}`);
        assert.ok(sent.every((r) => !('_row' in r)), 'never a row\'s place in the file');
    }
});

test('DRIVEN: the check asked is the one named — checkBulk sends ?check=owners for the contacts and accounts, ?check=true else; a lead keeps its row in the file, never sent', async () => {
    const { makeBulkClient } = await import('../src/utils/bulkClient.js');
    const urls = [];
    const client = makeBulkClient(async (url, init) => { urls.push([url, init.method]); return new Response(JSON.stringify({ checked: JSON.parse(init.body).length }), { status: 200 }); });
    assert.deepEqual(await client.checkBulk('/.netlify/functions/contacts', [{ id: 'c1' }], { method: 'POST', check: 'owners' }), { ok: true, taken: [] });
    await client.checkBulk('/.netlify/functions/leads', [{ id: 'l1' }], { method: 'POST' });
    await client.checkBulk('/.netlify/functions/opportunities', [{ id: 'd1' }], { method: 'PUT', check: 'anything else' });
    assert.deepEqual(urls, [['/.netlify/functions/contacts?check=owners', 'POST'], ['/.netlify/functions/leads?check=true', 'POST'], ['/.netlify/functions/opportunities?check=true', 'PUT']]);
    const { planLeadImport } = await import('../src/utils/leadImport.js');
    const plan = planLeadImport([{ cells: ['Ann', 'One'], row: 2 }, { cells: ['', ''], row: 3 }, { cells: ['Bo', 'Two'], row: 4 }], { firstName: 0, lastName: 1 });
    assert.deepEqual(plan.leads.map((l) => l._row), [2, 4], 'each lead\'s row in the file');
});

test('DRIVEN: the leads import checks the whole file first — a refusal sends nothing and names the file\'s rows; any import whose check was cut by an org switch sends nothing, the org since switched back too', async () => {
    const receipts = await import('../src/utils/importReceipt.js');
    const rowsMod = await import('../src/utils/importRows.js');
    const { importLevels, sendLevels, withoutTaken } = await import('../src/utils/importParents.js');
    const ml = src('src/components/layout/ModalLayer.jsx');
    const none = () => {};
    const settle = (r) => { if (!receipts.isClean(r)) throw new receipts.ImportError(r, 'lead'); return r; };
    const STOPPED = { stopped: true };
    const fake = (check, org) => {
        const did = { checks: 0, posts: 0 };
        return { did, bulk: {
            checkBulk: async (url, rows, o) => { did.checks++; return check(rows, o, org); },
            postNew: async (url, rows) => { did.posts++; return { landed: rows, failed: [], inserted: rows.length, attempted: rows.length, error: null }; },
            putBulk: async (url, rows) => ({ updated: rows.length, notFound: [], forbidden: [], appliedIds: rows.map((r) => r.id), attempted: rows.length }),
        } };
    };
    // The org switched away while the check was out, and back before its answer was read: the check stopped — nothing sent.
    const awayAndBack = (rows, o, org) => { org.now = 'org_b'; const stoppedNow = !o.stillOrg(); org.now = 'org_a'; return stoppedNow ? { ok: false, stopped: true } : { ok: true }; };

    const lSrc = handlerOf(ml, 'onImport={async (newLeads) => {', '\n                />');
    const lNames = ['requestOrg', 'stillOrg', 'precheckImport', 'bulk', 'stopped', 'ImportError', 'emptyReceipt', 'setLeads', 'loadLeads', 'settle', 'receiptFromInsert'];
    const leadsImport = (bulk, org) => new Function(...lNames, `return ${lSrc};`)(
        () => org.now, (o) => o === org.now, precheckImport, bulk, () => STOPPED, receipts.ImportError, receipts.emptyReceipt, none, none, settle, receipts.receiptFromInsert);
    const LEADS = () => [{ id: 'l1', firstName: 'Ann', _row: 2 }, { id: 'l2', firstName: 'Bo', _row: 4 }];
    const refused = fake((rows) => ({ ok: false, error: 'These rows name a deactivated member.', ids: [rows[1].id] }), { now: 'org_a' });
    await assert.rejects(leadsImport(refused.bulk, { now: 'org_a' })(LEADS()), (e) => e instanceof receipts.ImportError && e.receipt.error === 'Nothing was imported. These rows name a deactivated member. Row 4 of the file.');
    assert.equal(refused.did.posts, 0, 'REGRESSION (§0.369): a refused lead check imported anyway');
    const passed = fake(() => ({ ok: true }), { now: 'org_a' });
    const sentRows = [];
    passed.bulk.postNew = async (url, rows) => { sentRows.push(...rows); return { landed: rows, failed: [], inserted: rows.length, attempted: rows.length, error: null }; };
    await leadsImport(passed.bulk, { now: 'org_a' })(LEADS());
    assert.deepEqual(sentRows.map((r) => [r.id, '_row' in r]), [['l1', false], ['l2', false]], 'the leads sent, never their rows in the file');
    const lOrg = { now: 'org_a' };
    const lBack = fake(awayAndBack, lOrg);
    assert.equal(await leadsImport(lBack.bulk, lOrg)(LEADS()), STOPPED);
    assert.equal(lBack.did.posts, 0, 'REGRESSION (§0.369): a lead check cut by an org switch imported anyway');

    // The contacts and accounts imports alike.
    const cNames = ['requestOrg', 'stillOrg', 'newContactRow', 'currentUserId', 'currentUser', 'precheckImport', 'bulk', 'stopped', 'ImportError', 'emptyReceipt',
        'setAccounts', 'onProgress', 'setContacts', 'heldAsStamped', 'receiptFromInsert', 'receiptFromUpdate', 'applyOverwrites', 'loadContacts', 'settle', 'mergeReceipts', 'receiptFromRefused'];
    const cSrc = handlerOf(ml, 'onImportContacts={async (newContacts, overwrites = [], { blankOwnerId } = {}) => {', '\n                    onImportAccounts={');
    const cOrg = { now: 'org_a' };
    const cBack = fake(awayAndBack, cOrg);
    const contactsOver = (bulk) => new Function(...cNames, `return ${cSrc};`)(
        () => cOrg.now, (o) => o === cOrg.now, rowsMod.newContactRow, 'usr_adm', 'Ada Admin', precheckImport, bulk, () => STOPPED, receipts.ImportError, receipts.emptyReceipt,
        none, none, none, rowsMod.heldAsStamped, receipts.receiptFromInsert, receipts.receiptFromUpdate, none, none, settle, receipts.mergeReceipts, receipts.receiptFromRefused);
    const ONE = () => [{ firstName: 'Ann', lastName: 'One', _row: 4, _company: { key: 'acme', name: 'Acme' } }];
    assert.equal(await contactsOver(cBack.bulk)(ONE(), []), STOPPED);
    assert.equal(cBack.did.posts, 0, 'REGRESSION (§0.369): a contact check cut by an org switch made a company or a contact');
    // Its new companies' check cut so (state §0.447).
    const coBack = fake((rows, o, org) => ('name' in rows[0] ? awayAndBack(rows, o, org) : { ok: true }), cOrg);
    assert.equal(await contactsOver(coBack.bulk)(ONE(), []), STOPPED);
    assert.deepEqual([coBack.did.checks, coBack.did.posts], [2, 0], 'REGRESSION (§0.447): a company check cut by an org switch made a company or a contact');
    const aNames = ['requestOrg', 'stillOrg', 'importLevels', 'newAccountRow', 'currentUserId', 'precheckImport', 'bulk', 'stopped', 'ImportError', 'emptyReceipt',
        'onProgress', 'sendLevels', 'setAccounts', 'receiptFromInsert', 'isClean', 'loadAccounts', 'mergeReceipts', 'applyOverwrites', 'receiptFromUpdate', 'settle', 'withoutTaken', 'receiptFromRefused'];
    const aSrc = handlerOf(ml, 'onImportAccounts={async (newAccounts, overwrites = [], { blankOwnerId } = {}) => {', '\n                    onImportOpportunities={');
    const aOrg = { now: 'org_a' };
    const aBack = fake(awayAndBack, aOrg);
    const accountsImport = new Function(...aNames, `return ${aSrc};`)(
        () => aOrg.now, (o) => o === aOrg.now, importLevels, rowsMod.newAccountRow, 'usr_adm', precheckImport, aBack.bulk, () => STOPPED, receipts.ImportError, receipts.emptyReceipt,
        none, sendLevels, none, receipts.receiptFromInsert, receipts.isClean, none, receipts.mergeReceipts, none, receipts.receiptFromUpdate, settle, withoutTaken, receipts.receiptFromRefused);
    assert.equal(await accountsImport([{ _ref: 0, name: 'Top', _row: 3 }], []), STOPPED);
    assert.equal(aBack.did.posts, 0, 'REGRESSION (§0.369): an account check cut by an org switch sent a level');
});

// The review of §0.369 (tests-1): the deals handler, run as written — the import's blank choice reaches buildOpportunityRow:
// each new row with a blank Sales Rep checked and sent with the member chosen, by id; a row naming its rep and an overwrite
// never the choice's.
test('DRIVEN (the review of §0.369): the deals import\'s blank Sales Rep goes where its choice says — the importer, a member or Unassigned, by id, as checked and as sent; a row naming its rep and an overwrite never the choice\'s', async () => {
    const { precheckDealImport } = await import('../src/utils/bulkClient.js');
    const receipts = await import('../src/utils/importReceipt.js');
    const rowsMod = await import('../src/utils/importRows.js');
    const ml = src('src/components/layout/ModalLayer.jsx');
    const none = () => {};
    const settle = (r) => { if (!receipts.isClean(r)) throw new receipts.ImportError(r, 'opportunity'); return r; };
    const names = ['todayLocal', 'requestOrg', 'stillOrg', 'buildOpportunityRow', 'currentUser', 'currentUserId', 'precheckDealImport', 'bulk', 'stopped', 'ImportError',
        'emptyReceipt', 'onProgress', 'setOpportunities', 'heldAsStamped', 'receiptFromInsert', 'receiptFromUpdate', 'isClean', 'mergeReceipts', 'loadOpportunities', 'applyOverwrites', 'settle'];
    const dSrc = handlerOf(ml, 'onImportOpportunities={async (newOpps, overwrites = [], { blankOwnerId } = {}) => {', '\n                    onImportUsers={');
    const dealsImport = (bulk) => new Function(...names, `return ${dSrc};`)(
        () => '2026-12-18', () => 'org_a', (o) => o === 'org_a', rowsMod.buildOpportunityRow, 'Ada Admin', 'usr_adm', precheckDealImport, bulk, () => ({ stopped: true }), receipts.ImportError,
        receipts.emptyReceipt, none, none, rowsMod.heldAsStamped, receipts.receiptFromInsert, receipts.receiptFromUpdate, receipts.isClean, receipts.mergeReceipts, none, none, settle);
    const NEW = () => [{ opportunityName: 'Blank', stage: 'Discovery', _row: 5 }, { opportunityName: 'Named', stage: 'Discovery', salesRep: 'Bob Day', _row: 6 }];
    const OVER = () => [{ opportunityName: 'Held', stage: 'Proposal', _existingId: 'd9', _row: 9 }];
    const ownerKey = (r) => ('ownerId' in r ? r.ownerId : 'none sent');
    for (const [choice, want] of [[undefined, 'usr_adm'], [{ blankOwnerId: 'usr_bob' }, 'usr_bob'], [{ blankOwnerId: null }, null]]) {
        const did = { checks: [], posts: [], puts: [] };
        const bulk = {
            checkBulk: async (url, rows, { method }) => { did.checks.push([method, structuredClone(rows)]); return { ok: true }; },
            postNew: async (url, rows) => { did.posts.push(structuredClone(rows)); return { landed: rows, failed: [], inserted: rows.length, attempted: rows.length }; },
            putBulk: async (url, rows) => { did.puts.push(structuredClone(rows)); return { updated: rows.length, notFound: [], forbidden: [], appliedIds: rows.map((r) => r.id), attempted: rows.length }; },
        };
        await (choice === undefined ? dealsImport(bulk)(NEW(), OVER()) : dealsImport(bulk)(NEW(), OVER(), choice));
        const label = JSON.stringify(choice ?? 'none chosen');
        assert.deepEqual(did.posts[0].map((r) => [r.opportunityName, ownerKey(r)]), [['Blank', want], ['Named', 'none sent']],
            `REGRESSION (the review of §0.369): the deals import dropped its blank choice — ${label}`);
        assert.deepEqual(did.checks.find((c) => c[0] === 'POST')[1].map(ownerKey), did.posts[0].map(ownerKey), `the very rows checked are sent — ${label}`);
        assert.ok(did.puts[0].every((r) => !('ownerId' in r)), `an overwrite keeps its owner — ${label}`);
    }
});

// The review of §0.369 (tests-3): runImport, run as written — a new contact or account carries its row in the file (`_row`),
// which the handler keeps apart and a refused owner check names it by; a conflicted row is never among the new ones; a deal's
// rows as the plan built them; the choice handed on as drawn.
test('DRIVEN (the review of §0.369): runImport hands each new contact and account its row in the file — what a refused owner check names; a conflicted row never among them; the blank choice handed on as drawn, a Sales Rep\'s none', async () => {
    const R = await import('../src/utils/importReceipt.js');
    const { failureWords } = await import('../src/utils/refusalWords.js');
    const m = src('src/components/modals/CsvImportModal.jsx');
    const start = '    const runImport = async (data, resolvedConflicts, droppedCount = 0, refused = [], rowNumbers = []) => {';
    const i = m.indexOf(start);
    assert.ok(i > -1, 'runImport');
    const fnText = m.slice(i, m.indexOf('\n    };', i) + '\n    };'.length);
    const names = ['setImporting', 'setImportProgress', 'setRefusals', 'setImportWarning', 'setRefusedRows', 'setParentsIgnored', 'importType', 'window', 'filledCells',
        'receiptFromPreflight', 'onImportContacts', 'onImportOpportunities', 'onImportAccounts', 'onImportUsers', 'inviteFrom', 'teams', 'territories',
        'mergeReceipts', 'emptyReceipt', 'receiptFromError', 'failureWords', 'setImportStats', 'setStep', 'blankOwnerIdOf', 'blankShown', 'canSeeAll'];
    const none = () => {};
    const runOf = (importType, { blankShown = 'usr_me', canSeeAll = true } = {}) => {
        const got = {};
        const take = (key) => async (rows, overwrites, o) => { got[key] = { rows: structuredClone(rows), overwrites, o }; return R.emptyReceipt(); };
        const stats = [];
        const run = new Function(...names, `${fnText}\nreturn runImport;`)(none, none, none, none, none, none, importType, {}, (x) => x,
            R.receiptFromPreflight, take('contacts'), take('opportunities'), take('accounts'), none, (x) => x, [], [],
            R.mergeReceipts, R.emptyReceipt, R.receiptFromError, failureWords, (v) => stats.push(v), none, blankOwnerIdOf, blankShown, canSeeAll);
        return { run, got, stats };
    };
    const SKIP_B = [{ incomingIndex: 1, action: 'skip', incoming: { firstName: 'B' }, existing: { id: 'x9' } }];
    for (const [type, key, rows] of [['contacts', 'contacts', [{ firstName: 'A' }, { firstName: 'B' }, { firstName: 'C' }]], ['accounts', 'accounts', [{ name: 'A' }, { name: 'B' }, { name: 'C' }]]]) {
        const r = runOf(type, { blankShown: 'usr_bob' });
        await r.run(rows, SKIP_B, 0, [], [4, 9, 12]);
        assert.deepEqual(r.got[key].rows.map((x) => [x.firstName ?? x.name, x._row]), [['A', 4], ['C', 12]],
            `REGRESSION (the review of §0.369): ${type}: a new row sent without its row in the file, or a skipped one sent`);
        assert.deepEqual(r.got[key].o, { blankOwnerId: 'usr_bob' }, `${type}: the choice as drawn`);
        assert.equal(r.stats.at(-1).error ?? null, null, 'no failure');
        const bare = runOf(type);
        await bare.run(rows, [], 0, [], []);
        assert.ok(bare.got[key].rows.every((x) => !('_row' in x)), `${type}: no row numbers, none made up`);
    }
    // Unassigned, and a Sales Rep's import (no choice: her blanks hers).
    const un = runOf('contacts', { blankShown: '' });
    await un.run([{ firstName: 'A' }], [], 0, [], [2]);
    assert.deepEqual(un.got.contacts.o, { blankOwnerId: null });
    const rep = runOf('accounts', { blankShown: 'usr_bob', canSeeAll: false });
    await rep.run([{ name: 'A' }], [], 0, [], [2]);
    assert.deepEqual(rep.got.accounts.o, { blankOwnerId: undefined });
    // A deal's rows carry the row its plan gave them (planDealImport's _row) — runImport adds none.
    const deals = runOf('opportunities');
    await deals.run([{ opportunityName: 'D', _row: 7 }, { opportunityName: 'E' }], [], 0, [], [7, 8]);
    assert.deepEqual(deals.got.opportunities.rows.map((x) => x._row ?? null), [7, null]);
});

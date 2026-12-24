// tests/account-names.test.mjs — one account of a name (state §0.378; batch plan step 44; Jeff, 15 Dec, Q22: "A" — "Refuse new
// duplicates"; guide §18b192). A create or a rename to a name another live account of the org has is refused in words, nothing
// written; pairs that stand are left as they are. THE GUARD: the accounts endpoint run with the database faked
// (tests/gates/engine.mjs), the picker and its foot mounted; the race itself runs on the real database
// (tests/integration/accounts.itest.mjs, "§0.378"; an import's, tests/integration/import-names.itest.mjs, §0.447).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { NAME_TAKEN, accountNameKey, nameTwinOf, nameTakenWords, renameTwinOf, unarchived } from '../src/utils/pickLink.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');

test('AN1 the rule: the same letters in any case, spaces at either end aside; live accounts only, never the row itself; the words by whether the caller may open it', () => {
    assert.deepEqual(['INEOS', ' ineos  ', 'Ineos'].map(accountNameKey), ['ineos', 'ineos', 'ineos']);
    assert.notEqual(accountNameKey('Shell - Port Allen'), accountNameKey('Shell Port Allen'), 'punctuation counts: not searchKey');
    const list = [{ id: 'a', name: 'INEOS' }, { id: 'b', name: 'Arkema', mergeArchived: true }, null];
    assert.equal(nameTwinOf(list, ' ineos ')?.id, 'a');
    assert.equal(nameTwinOf(list, 'Ineos', 'a'), null, 'its own row');
    assert.equal(nameTwinOf(list, 'arkema'), null, 'a record merged away is not live');
    assert.equal(nameTwinOf([...list, { id: 'z', name: '' }, { id: 'y', name: '  ' }], '   '), null, 'a blank name has no twin, not even an account stored with none');
    assert.equal(nameTakenWords({ name: ' INEOS ', canOpen: true }), 'An account named “INEOS” already exists — open it, or give this account another name.');
    assert.equal(nameTakenWords({ name: 'INEOS', canOpen: false }), "An account of this name exists that you can't open — ask an Admin.");
    // The rail: a new name, or one changed from the stored; a name kept, or changed in case alone on the row itself, asks nothing.
    const accounts = [{ id: 'x1', name: 'Acme' }, { id: 'a', name: 'INEOS' }];
    assert.equal(renameTwinOf({ accounts, name: 'ineos', selfId: 'x1', storedName: 'Acme' })?.id, 'a');
    assert.equal(renameTwinOf({ accounts, name: 'ACME', selfId: 'x1', storedName: 'Acme' }), null);
    assert.equal(renameTwinOf({ accounts, name: 'INEOS ', isNew: true })?.id, 'a', 'a new account');
    assert.equal(renameTwinOf({ accounts, name: 'Beta', isNew: true }), null);
    assert.equal(renameTwinOf({ accounts: [...accounts, { id: 'n9', name: 'Lane Co' }], name: 'Lane Co', selfId: 'n9', isNew: true }), null, 'a create that landed, the list read since: not its own twin');
    // A pair from before the rule (Jeff: leave them): one of it renamed in case alone, or saved with its name as stored, asks nothing.
    const pair = [{ id: 'p1', name: 'Itest Pair' }, { id: 'p2', name: 'ITEST PAIR' }];
    assert.equal(renameTwinOf({ accounts: pair, name: 'itest pair', selfId: 'p1', storedName: 'Itest Pair' }), null);
    assert.equal(renameTwinOf({ accounts: pair, name: 'Other', selfId: 'p1', storedName: 'Itest Pair' }), null);
    assert.equal(renameTwinOf({ accounts: [...pair, { id: 'x', name: 'Other' }], name: 'other ', selfId: 'p1', storedName: 'Itest Pair' })?.id, 'x');
});

// ── The endpoint ───────────────────────────────────────────────────────────────────────────────────────────────────────

const ADMIN = { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null };
const REP = { userId: 'user_olive', orgId: 'org_a', userRole: 'User', managedReps: [], error: null };
const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} };
const OLIVE = { id: 'usr_olive', clerkUserId: 'user_olive', orgId: 'org_a', name: 'Olive', email: 'olive@itest.invalid', role: 'User', active: true, profile: {} };
const INEOS = { id: 'acc_ineos', orgId: 'org_a', name: 'INEOS', ownerId: 'usr_olive', mergeArchived: false };
const ACME = { id: 'x1', orgId: 'org_a', name: 'Acme', ownerId: 'usr_me', mergeArchived: false, accountTier: 'account' };
// The twin read names these four columns alone (orgTreeOf, the parent rule's read, names mergeArchived beside a tier).
const isTwinRead = (op) => op.kind === 'select' && op.table === 'accounts' && !!op.fields && Object.keys(op.fields).sort().join() === 'id,mergeArchived,name,ownerId';
// rows: what a read of the accounts answers ({ twins, prior }); the insert answers the row it was handed.
const run = async (method, body, { auth = ADMIN, twins = [INEOS], prior = [ACME], execute = null, users = auth === REP ? [OLIVE, ME] : [ME, OLIVE], inserted } = {}) => {
    invalidateRoster();
    const twinsOf = typeof twins === 'function' ? twins : () => twins;
    let reads = 0;
    Object.assign(G, { ops: [], sql: true, auth, execute, rows: (op) => {
        if (op.table === 'users') return users;
        if (op.table !== 'accounts') return [];
        if (op.kind === 'insert') return inserted ?? [{ ...op.given, id: op.given?.id }];
        if (op.kind === 'update') return prior.map((r) => ({ ...r, ...op.given }));
        if (isTwinRead(op)) return twinsOf(++reads);
        return prior;
    } });
    const r = await (await load('accounts'))({ httpMethod: method, headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops };
};
const batches = (r) => r.ops.filter((o) => o.kind === 'batch');
const inserts = (r) => r.ops.filter((o) => o.kind === 'insert' && o.table === 'accounts');
const twinReads = (r) => r.ops.filter(isTwinRead).length;
const guardOnly = (op) => { if (/is not true/.test(op.sql().text)) throw Object.assign(new Error('division by zero'), { cause: { code: '22012' } }); return []; };

test('AN2 a create naming a name another live account has: refused in words, nothing written — the account named, with its id, to a caller who may open it; to a rep who may not, only that one exists', async () => {
    const admin = await run('POST', { id: 'n1', name: 'Ineos', accountTier: 'account' });
    assert.deepEqual([admin.status, admin.body], [409, { error: 'An account named “INEOS” already exists — open it, or give this account another name.', code: NAME_TAKEN, field: 'name', id: 'acc_ineos' }]);
    assert.deepEqual([inserts(admin).length, batches(admin).length], [0, 0], 'REGRESSION: a second INEOS stored');
    const rep = await run('POST', { id: 'n1', name: ' ineos ' }, { auth: REP, twins: [{ ...INEOS, ownerId: 'usr_me' }] });
    assert.deepEqual([rep.status, rep.body], [409, { error: "An account of this name exists that you can't open — ask an Admin.", code: NAME_TAKEN, field: 'name' }]);
    assert.ok(!JSON.stringify(rep.body).includes('INEOS'), 'the hidden account is not named');
    const open = await run('POST', { id: 'n1', name: 'Ineos' }, { auth: REP, twins: [{ ...INEOS, ownerId: null }] });
    assert.equal(open.body.id, 'acc_ineos', 'an unassigned account a rep may open is named');
    const hers = await run('POST', { id: 'n1', name: 'Ineos' }, { auth: REP, twins: [INEOS] });
    assert.deepEqual([hers.body.id, hers.body.error], ['acc_ineos', 'An account named “INEOS” already exists — open it, or give this account another name.'], 'her own account is named to her');
});

test('AN3 a name no live account has lands: the batch opens with the name\'s lock and its check, then the insert; a merged-away twin, a blank name and an Admin\'s restore ask nothing of it', async () => {
    const r = await run('POST', { id: 'n1', name: 'Arkema' }, { twins: [{ ...INEOS, name: 'Arkema', mergeArchived: true }] });
    assert.equal(r.status, 201);
    const [b] = batches(r);
    assert.equal(b.list.length, 3);
    const [lock, guard] = b.list.slice(0, 2).map((op) => op.sql());
    assert.match(lock.text, /pg_advisory_xact_lock\(hashtext\(\$1 \|\| lower\(btrim\(\$2\)\)\)\)/);
    assert.deepEqual(lock.params, ['accountName:org_a:', 'Arkema']);
    for (const bit of ['"org_id" = $1', '"id" <> $2', '"merge_archived" is not true', 'lower(btrim("accounts"."name")) = lower(btrim($3))']) assert.ok(guard.text.includes(bit), bit);
    assert.deepEqual(guard.params, ['org_a', 'n1', 'Arkema']);
    assert.equal(b.list[2].kind, 'insert', 'the insert last');
    const read = r.ops.find(isTwinRead).sql();
    for (const bit of ['"accounts"."org_id" = $1', '"accounts"."id" <> $2', '"accounts"."merge_archived" is not true', 'lower(btrim("accounts"."name")) = lower(btrim($3))']) assert.ok(read.text.includes(bit), `the twin read: ${bit}`);
    assert.deepEqual(read.params, ['org_a', 'n1', 'Arkema'], 'the read asks by the guard\'s own key, in this org');
    for (const name of ['', null, '  ']) {
        const blank = await run('POST', { id: 'n2', name });
        assert.deepEqual([blank.status, twinReads(blank), batches(blank).length], [201, 0, 0], `a create naming none (${JSON.stringify(name)}: stored Unnamed Account, or as sent) asks nothing`);
    }
    const restored = await run('POST', { id: 'n3', name: 'Ineos', restore: true });
    assert.deepEqual([restored.status, twinReads(restored)], [201, 0], "a delete's Undo puts its row back as stored");
});

test('AN4 a second press of a create that landed passes its own name and is answered idInUse; a refusal for the owner reads no name', async () => {
    const again = await run('POST', { id: 'n1', name: 'Arkema' }, { twins: [{ ...INEOS, id: 'n1', name: 'Arkema' }], prior: [{ id: 'n1', orgId: 'org_a' }], inserted: [] });
    assert.deepEqual([again.status, again.body.code], [409, 'idInUse']);
    const owner = await run('POST', { id: 'n1', name: 'Ineos', accountOwner: 'Nobody Here' });
    assert.deepEqual([owner.status, twinReads(owner)], [400, 0]);
});

test('AN5 a create whose name was taken between the read and the write: refused, the account that took it named; none found, tried once more, then refused in words', async () => {
    const taken = await run('POST', { id: 'n1', name: 'Ineos' }, { twins: (n) => (n === 1 ? [] : [INEOS]), execute: guardOnly });
    assert.deepEqual([taken.status, taken.body.code, taken.body.id], [409, NAME_TAKEN, 'acc_ineos']);
    const race = await run('POST', { id: 'n1', name: 'Ineos' }, { twins: [], execute: guardOnly });
    assert.deepEqual([race.status, race.body], [409, { error: 'An account of this name was being saved at the same moment — try again.', code: NAME_TAKEN, field: 'name' }]);
    assert.equal(batches(race).length, 2, 'once more, then refused');
});

test('AN6 a rename to a name another live account has is refused, nothing written; a name kept, changed in case alone, or left out asks nothing; a new name\'s batch opens with its lock and check', async () => {
    const taken = await run('PUT', { id: 'x1', name: 'Ineos' });
    assert.deepEqual([taken.status, taken.body.code, batches(taken).length], [409, NAME_TAKEN, 0]);
    for (const body of [{ id: 'x1', name: 'ACME' }, { id: 'x1', city: 'Dallas' }]) {
        const r = await run('PUT', body);
        assert.deepEqual([r.status, twinReads(r), batches(r)[0].list.map((op) => op.kind)], [200, 0, ['execute', 'update']], `${JSON.stringify(body)}: the claim (state §0.389), then the account — no name's guard`);
    }
    for (const name of ['', null]) {
        const blank = await run('PUT', { id: 'x1', name }, { twins: [{ ...INEOS, name: 'Unnamed Account' }] });
        assert.deepEqual([blank.status, twinReads(blank)], [200, 0], `a rename to none (${JSON.stringify(name)}) is stored Unnamed Account, as a create naming none, and asks nothing`);
    }
    const beta = await run('PUT', { id: 'x1', name: 'Beta' }, { twins: [] });
    assert.equal(beta.status, 200);
    const [b] = batches(beta);
    assert.deepEqual(b.list.map((op) => op.kind), ['execute', 'execute', 'execute', 'update'], "the name's lock and check, the claim (every role's since §0.389), the account");
    assert.match(b.list[1].sql().text, /"merge_archived" is not true/);
    assert.deepEqual([b.list[0].sql().params, b.list[1].sql().params], [['accountName:org_a:', 'Beta'], ['org_a', 'x1', 'Beta']], 'the new name, and the row\'s own id set aside');
    const rep = await run('PUT', { id: 'x1', name: 'Beta' }, { auth: REP, twins: [], prior: [{ ...ACME, ownerId: 'usr_olive' }] });
    assert.deepEqual(batches(rep)[0].list.map((op) => op.kind).slice(0, 4), ['execute', 'execute', 'execute', 'update'], "the name's lock and check, then the owner claim, then the account");
});

test('AN7 a rename whose guard aborted asks the name again: a twin found is refused; none, tried once more, then refused in words — never the ownership 403; a rep on another\'s row is refused for ownership first', async () => {
    const race = await run('PUT', { id: 'x1', name: 'Beta' }, { twins: [], execute: guardOnly });
    assert.deepEqual([race.status, race.body.code, batches(race).length], [409, NAME_TAKEN, 2], 'REGRESSION: a name abort answered as a missed write (403)');
    const taken = await run('PUT', { id: 'x1', name: 'Ineos' }, { twins: (n) => (n === 1 ? [] : [INEOS]), execute: guardOnly });
    assert.deepEqual([taken.status, taken.body.id], [409, 'acc_ineos']);
    const claimOnly = (op) => { if (/^with c as/.test(op.sql().text)) throw Object.assign(new Error('division by zero'), { cause: { code: '22012' } }); return []; };
    const lost = await run('PUT', { id: 'x1', name: 'Beta' }, { auth: REP, twins: [], prior: [{ ...ACME, ownerId: 'usr_olive' }], execute: claimOnly });
    assert.deepEqual([lost.status, lost.body.code, batches(lost).length], [403, undefined, 2], 'REGRESSION: a rep\'s claim refused beside a name asked answered as the name — asked again, then the claim\'s own answer');
    const other = await run('PUT', { id: 'x1', name: 'Ineos' }, { auth: REP });
    assert.deepEqual([other.status, twinReads(other)], [403, 0], 'a rep learns nothing of a name on a row they may not save');
});

// ── An import (state §0.447; the batch plan's step 106; Jeff, 15 Dec, Q22: "A", Q23: "A") ──────────────────────────────

const boom = (code) => Object.assign(new Error(code), { cause: { code } });
const LOCKS = "select pg_advisory_xact_lock(s.k) from (select distinct hashtext($1 || lower(btrim(r.name))) as k from jsonb_to_recordset($2::jsonb) as r(id text, name text) order by k) s";
const CHECK = 'select 1 / (case when (select count(*) from "accounts", jsonb_to_recordset($1::jsonb) as r(id text, name text) where "accounts"."org_id" = $2 and "accounts"."id" <> r.id and "accounts"."merge_archived" is not true and lower(btrim("accounts"."name")) = lower(btrim(r.name))) = 0 then 1 else 0 end)';
const isTwinsRead = (op) => op.kind === 'select' && op.table === 'accounts' && !!op.fields && 'rowId' in op.fields;
const live = (id, name, more = {}) => ({ id, orgId: 'org_a', name, ownerId: 'usr_me', parentAccountId: null, accountTier: 'account', mergeArchived: false, ...more });
const key = (v) => String(v).replace(/^ +| +$/g, '').toLowerCase();
// The org's accounts, kept as an import writes them. A statement on names matches as its own SQL says: a condition its text
// leaves out holds nothing back. `before(n, kept)` — what another member did before the n-th batch ran; `bad` — a name Postgres refuses.
const importing = async (body, { auth = ADMIN, standing = [], qs = {}, before = () => {}, bad = null, lost = () => false, read = null } = {}) => {
    invalidateRoster();
    const kept = standing.map((a) => ({ ...a })), seen = new Map(), landed = [];
    const twinsOf = ({ text, params }) => {
        const asked = JSON.parse(params.find((p) => typeof p === 'string' && p.startsWith('[')));
        return asked.flatMap((r) => kept.filter((a) => key(a.name) === key(r.name)
            && (!/"org_id" = \$/.test(text) || params.includes(a.orgId)) && (!/"id" <> r\.id/.test(text) || a.id !== r.id) && (!/"merge_archived" is not true/.test(text) || !a.mergeArchived)).map((a) => ({ ...a, rowId: r.id })));
    };
    // A batch lands whole or not at all: whether its names' check, or the test, refuses it is asked once, as it starts.
    const refused = () => {
        const b = G.ops.findLast((o) => o.kind === 'batch');
        if (!b) return false;
        if (!seen.has(b)) {
            before(seen.size + 1, kept);
            const check = b.list.find((o) => o.kind === 'execute' && o.sql().text === CHECK);
            seen.set(b, lost(seen.size + 1) || (!!check && twinsOf(check.sql()).length > 0));
        }
        return seen.get(b);
    };
    Object.assign(G, { ops: [], sql: true, auth, execute: () => { if (refused()) throw boom('22012'); return []; }, rows: (op) => {
        if (op.table === 'users') return auth === REP ? [OLIVE, ME] : [ME, OLIVE];
        if (op.table !== 'accounts') return [];
        if (isTwinsRead(op)) { if (read) read(); return twinsOf(op.sql()); }
        if (op.kind === 'insert') {
            if (refused()) throw boom('22012');
            if (op.given.some((r) => r.name === bad)) throw boom('22P02');
            if (op.given.some((r) => kept.some((a) => a.id === r.id))) throw boom('23505');
            kept.push(...op.given.map((r) => ({ mergeArchived: false, ...r }))); landed.push(...op.given.map((r) => r.id));
            return op.given;
        }
        if (op.kind === 'update') { const strays = kept.filter((a) => landed.includes(a.id) && a.parentAccountId && !kept.some((p) => p.id === a.parentAccountId)); for (const a of strays) Object.assign(a, op.given); return strays; }
        const q = op.sql();
        return kept.filter((a) => !/"accounts"\."id" in \(/.test(q.text) || q.params.includes(a.id));
    } });
    const r = await (await load('accounts'))({ httpMethod: 'POST', headers: {}, queryStringParameters: qs, body: JSON.stringify(body) }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), text: r.body, ops: G.ops, kept, landed };
};
const batchesOf = (r) => r.ops.filter((o) => o.kind === 'batch').map((b) => b.list.map((o) => (o.kind === 'insert' ? { ids: o.given.map((x) => x.id) } : o.sql())));
const HERE = (name) => `An account named “${name}” already exists — reload the page, then import this row again.`;
const HIDDEN = "An account of this name exists that you can't open — ask an Admin.";
const AROUND = 'The accounts around these rows changed while they were saving — import these rows again.';

test('AN11 an import makes no second account of a name: that row refused, by its row, the others land; the same file sent again after a lost answer makes none', async () => {
    const r = await importing([{ id: 'n1', name: '  ineos ' }, { id: 'n2', name: 'Arkema' }, { id: 'n3', name: 'Yak' }], { standing: [INEOS] });
    assert.equal(r.status, 201, r.text);
    assert.deepEqual([r.body.inserted, r.body.insertedIds, r.body.failed], [2, ['n2', 'n3'], [{ id: 'n1', error: HERE('INEOS'), code: NAME_TAKEN, field: 'name' }]], 'REGRESSION: a second INEOS imported');
    assert.deepEqual(r.landed, ['n2', 'n3']);
    const again = await importing([{ id: 'm1', name: 'Arkema' }, { id: 'm2', name: 'Yak' }, { id: 'm3', name: 'Zed' }], { standing: r.kept });
    assert.deepEqual([again.landed, again.body.failed.map((f) => f.id)], [['m3'], ['m1', 'm2']], 'what landed is refused in words, the rest lands');
    const all = await importing([{ id: 'n1', name: 'Ineos' }], { standing: [INEOS] });
    assert.deepEqual([all.status, all.body.inserted, all.body.insertedIds, all.body.timedOut, batchesOf(all).length, all.ops.some((o) => o.kind === 'insert')], [201, 0, [], false, 0, false], 'nothing left: nothing sent, no audit row');
});

test('AN12 the words say no more than the member may read: an account they may open is named; another rep\'s is not — nor its id, nor its owner; of a pair, the one they may open speaks', async () => {
    const HID = live('acc_hid', 'Hidden Co', { ownerId: 'usr_me' });
    const words = async (auth, standing, qs) => { const r = await importing([{ id: 'n1', name: 'HIDDEN CO ' }], { auth, standing, qs }); return [r.body.failed?.[0]?.error ?? r.body.taken?.[0]?.error, r.text]; };
    for (const qs of [{}, { check: 'owners' }]) {
        assert.equal((await words(ADMIN, [HID], qs))[0], HERE('Hidden Co'));
        const [said, body] = await words(REP, [HID], qs);
        assert.equal(said, HIDDEN);
        for (const bit of ['Hidden Co', 'acc_hid', 'usr_me']) assert.ok(!body.includes(bit), `REGRESSION: a rep told ${bit} of another rep's account`);
        assert.equal((await words(REP, [{ ...HID, ownerId: 'usr_olive' }], qs))[0], HERE('Hidden Co'), 'her own');
        assert.equal((await words(REP, [{ ...HID, ownerId: null }], qs))[0], HERE('Hidden Co'), 'one nobody owns');
        const pair = [HID, live('acc_2', 'Hidden co', { ownerId: 'usr_olive' })];
        for (const two of [pair, [...pair].reverse()]) assert.equal((await words(REP, two, qs))[0], HERE('Hidden co'), 'the one of the two she may open');
    }
});

test('AN13 every batch of an import opens with the org\'s lock and its accounts as read (under a parent), then the names\' locks, then the names\' check, then its rows — each slice of a failed one too, over the whole list', async () => {
    const top = live('p1', 'Shell');
    const rows = ['Ann Co', 'Bad Co', 'Cam Co', 'Dee Co'].map((name, i) => ({ id: `n${i + 1}`, name, ...(i === 0 ? { parentAccountId: 'p1' } : {}) }));
    const r = await importing(rows, { standing: [top], bad: 'Bad Co' });
    assert.deepEqual([r.status, r.landed, r.body.failed], [201, ['n1', 'n3', 'n4'], [{ id: 'n2', error: 'This row could not be saved.' }]], r.text);
    const all = batchesOf(r);
    assert.deepEqual(all.map((b) => b.at(-1).ids), [['n1', 'n2', 'n3', 'n4'], ['n1', 'n2'], ['n1'], ['n2'], ['n3', 'n4']], 'the failed chunk halved to the row at fault; the names of the rows that landed never held against the rest');
    const named = JSON.stringify(rows.map(({ id, name }) => ({ id, name })));
    for (const b of all) {
        assert.equal(b.length, 5);
        assert.deepEqual(b[0].params, ['accountTree:org_a']);
        assert.match(b[1].text, /^with r as \(select \* from jsonb_to_recordset\(/);
        assert.deepEqual(b.slice(2, 4), [{ text: LOCKS, params: ['accountName:org_a:', named] }, { text: CHECK, params: [named, 'org_a'] }]);
    }
    // One lock for a name, whoever takes it: a create's own key, over the same org's text.
    const single = await run('POST', { id: 'n1', name: 'Arkema' }, { twins: [] });
    const lock = batches(single)[0].list[0].sql();
    assert.deepEqual([lock.text.includes('hashtext($1 || lower(btrim($2)))'), lock.params[0]], [true, 'accountName:org_a:']);
    const flat = await importing([{ id: 'n1', name: 'Ann Co' }, { id: 'n2' }]);
    assert.deepEqual(batchesOf(flat), [[{ text: LOCKS, params: ['accountName:org_a:', '[{"id":"n1","name":"Ann Co"}]'] }, { text: CHECK, params: ['[{"id":"n1","name":"Ann Co"}]', 'org_a'] }, { ids: ['n1', 'n2'] }]], 'no parent: no org\'s lock; a row with no name asks none');
    const under = await importing([{ id: 'n1', name: 'Ineos', parentAccountId: 'p1' }, { id: 'n2', name: 'Yak' }], { standing: [INEOS, top] });
    assert.deepEqual(batchesOf(under).map((b) => b.map((s) => s.text || s.ids)), [[LOCKS, CHECK, ['n2']]], 'a refused row\'s parent holds nothing');
    const unnamed = await importing([{ id: 'n1', parentAccountId: 'p1' }], { standing: [top] });
    assert.deepEqual(batchesOf(unnamed).map((b) => [b.length, b[0].params, b[2].ids]), [[3, ['accountTree:org_a'], ['n1']]], 'a parent and no name: the org\'s lock, its accounts, the row');
    const none = await importing([{ id: 'n2' }, { id: 'n3', name: '  ' }]);
    assert.deepEqual([none.landed, batchesOf(none).length, none.ops.some(isTwinsRead)], [['n2', 'n3'], 0, false], 'no name and no parent: nothing asked');
    const one = r.ops.find(isTwinsRead).sql();
    assert.equal(one.text, 'select r.id as "rowId", "accounts"."id", "accounts"."name", "accounts"."owner_id", "accounts"."merge_archived" from "accounts" inner join jsonb_to_recordset($1::jsonb) as r(id text, name text) on (lower(btrim("accounts"."name")) = lower(btrim(r.name)) and "accounts"."id" <> r.id) where ("accounts"."org_id" = $2 and "accounts"."merge_archived" is not true)');
    assert.deepEqual([one.params, r.ops.filter(isTwinsRead).length], [[named, 'org_a'], 1], 'one read for the list, by the check\'s own key');
});

test('AN14 a name taken between the read and the write: judged again, that row refused and the rest land; lost again, refused in words with nothing landed; lost after a first part landed, said on the rest', async () => {
    const file = [{ id: 'n1', name: 'Zed' }, { id: 'n2', name: 'Yak' }];
    const once = await importing(file, { before: (n, kept) => { if (n === 1) kept.push(live('acc_z', 'ZED')); } });
    assert.deepEqual([once.status, once.landed, once.body.failed], [201, ['n2'], [{ id: 'n1', error: HERE('ZED'), code: NAME_TAKEN, field: 'name' }]], 'REGRESSION: two members importing one name both land');
    assert.equal(batchesOf(once).length, 2);
    const twice = await importing(file, { lost: () => true });
    assert.deepEqual([twice.status, twice.body, twice.landed, batchesOf(twice).length], [409, { error: AROUND, code: 'stale' }, [], 2]);
    const long = Array.from({ length: 401 }, (_, i) => ({ id: `n${i}`, name: `New ${i}` }));
    const late = await importing(long, { before: (n, kept) => { if (n === 2) kept.push(live('acc_z', 'new 400')); } });
    assert.deepEqual([late.status, late.body.inserted, late.body.failed], [201, 400, [{ id: 'n400', error: AROUND }]], late.text.slice(0, 200));
});

test('AN15 the import\'s check answers the rows of a taken name beside the count, nothing written; an owner refusal comes first and whole; a merged-away twin, the row\'s own id, a blank name and another org\'s account are no twin', async () => {
    const qs = { check: 'owners' };
    const file = [{ id: 'n1', name: 'Ineos' }, { id: 'n2', name: 'Arkema' }, { id: 'n3', name: 'Own' }, { id: 'n4', name: '' }, { id: 'n5', name: 'Away' }];
    const standing = [INEOS, live('acc_m', 'ARKEMA', { mergeArchived: true }), live('n3', 'Own'), live('acc_b', ''), live('acc_o', 'Away', { orgId: 'org_b' })];
    const r = await importing(file, { standing, qs });
    assert.deepEqual([r.status, r.body], [200, { checked: 5, taken: [{ id: 'n1', error: HERE('INEOS') }] }]);
    assert.ok(!r.ops.some((o) => o.kind !== 'select'), 'nothing written');
    assert.deepEqual((await importing(file.slice(1), { standing, qs })).body, { checked: 4, taken: [] }, 'always a list');
    assert.deepEqual((await importing([], { qs })).body, { checked: 0, taken: [] });
    const owner = await importing([...file, { id: 'n6', name: 'Six', accountOwner: 'Nobody Here' }], { standing, qs });
    assert.deepEqual([owner.status, 'taken' in owner.body, owner.ops.some(isTwinsRead)], [400, false, false]);
    const sent = await importing(file, { standing });
    assert.deepEqual([sent.landed, sent.body.failed.map((f) => [f.id, f.error])], [['n2', 'n4', 'n5'], [['n1', HERE('INEOS')], ['n3', 'That id is already in use.']]], 'the write judges alike; a row that landed before is answered as its id is');
});

test('AN16 two rows of one request that make one name are both refused; a sub-account sent under a refused row lands with no parent, counted', async () => {
    const r = await importing([{ id: 'n1', name: 'Port Allen' }, { id: 'n2', name: ' PORT ALLEN', parentAccountId: 'n4' }, { id: 'n3', name: 'Yak' }, { id: 'n4', name: 'Shell' }]);
    assert.deepEqual([r.landed, r.body.failed.map((f) => [f.id, f.error, f.code])], [['n3', 'n4'], [['n1', 'Two rows of this import make “Port Allen”. Keep one of them.', NAME_TAKEN], ['n2', 'Two rows of this import make “PORT ALLEN”. Keep one of them.', NAME_TAKEN]]]);
    const below = await importing([{ id: 'n1', name: 'Ineos' }, { id: 'n2', name: 'Ineos Lane', parentAccountId: 'n1' }], { standing: [INEOS] });
    assert.deepEqual([below.landed, below.body.failed.map((f) => f.id), below.body.linksCleared], [['n2'], ['n1'], 1]);
    assert.equal(below.kept.find((a) => a.id === 'n2').parentAccountId, null, 'REGRESSION: a sub-account under an account that was never made');
});

test('AN17 the names not read: the import and its check fail whole, nothing written', async () => {
    for (const qs of [{}, { check: 'owners' }]) {
        const r = await importing([{ id: 'n1', name: 'Ineos' }], { standing: [INEOS], qs, read: () => { throw boom('57P01'); } });
        assert.deepEqual([r.status, r.landed, r.ops.some((o) => o.kind !== 'select')], [500, [], false], 'REGRESSION: a failed read taken for no twin');
    }
});

// ── The picker ─────────────────────────────────────────────────────────────────────────────────────────────────────────

let built;
const app = () => (built ??= bundleOf(`export { default as AccountPicker } from './src/components/rails/AccountPicker.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));
const answer = (status, body) => ({ ok: status < 300, status, statusText: '', json: async () => body });
const picker = ({ value, accounts = [{ id: 'a1', name: 'Pane Shell Chemical', orgId: 'org_a' }], allowCreate = true, reply }) => {
    page();
    const { AccountPicker, AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    const did = { errors: [], picked: [], audits: [], reloads: 0, sent: [], listed: [] };
    globalThis.fetch = async (u, o) => { did.sent.push(JSON.parse(o.body)); return reply(JSON.parse(o.body)); };
    const ctx = { accounts, setAccounts: (f) => did.listed.push(typeof f === 'function' ? f([]) : f), loadAccounts: () => { did.reloads++; }, addAudit: (...a) => did.audits.push(a),
        settings: { users: [] }, myIdHere: 'usr_k', activeOrgId: 'org_a', currentUser: 'Karen Rep', userRole: 'User' };
    const screen = mount(() => createElement(AppProvider, { value: ctx }, createElement(AccountPicker, { value, allowCreate, onChange() {}, onSelectAccount: (a) => did.picked.push(a.name), onError: (e) => did.errors.push(e) })));
    screen.type(screen.one((n) => n.type === 'input', 'the field'), value);   // the field opens its list as typed
    return { screen, did, create: () => screen.press(screen.one((n) => n.props?.onClick && /as a new account/.test(screen.textOf(n)) && !n.children.some((c) => typeof c !== 'string' && c.props?.onClick), 'Create')) };
};

test('AN8 the picker\'s Create: a name another rep\'s account has is refused in the server\'s words, nothing picked, the list read again; a create that lands sends no audit entry of its own (the server writes the row, state §0.416)', async () => {
    const words = "An account of this name exists that you can't open — ask an Admin.";
    const refused = picker({ value: 'Ineos', reply: () => answer(409, { error: words, code: NAME_TAKEN, field: 'name' }) });
    refused.create();
    await settled(refused.screen.turns());
    assert.deepEqual([refused.did.errors.at(-1), refused.did.picked, refused.did.reloads, refused.did.audits], [`Couldn't create account "Ineos". ${words}`, [], 1, []]);
    const other = picker({ value: 'Ineos', reply: () => answer(400, { error: 'No.', field: 'name' }) });
    other.create();
    await settled(other.screen.turns());
    assert.deepEqual([other.did.reloads, other.did.errors.at(-1)], [0, `Couldn't create account "Ineos". No.`], 'another refusal reads nothing again');
    const landed = picker({ value: 'Lane Co', reply: (b) => answer(201, { account: { ...b, orgId: 'org_a' } }) });
    landed.create();
    await settled(landed.screen.turns());
    assert.deepEqual([landed.did.picked, landed.did.audits], [['Lane Co'], []]);
});

test('AN9 with Create off, a name a listed row matches shows the row and no refusal beside it; a name nothing matches says it is no saved account', () => {
    const partial = picker({ value: 'pane shell chem', allowCreate: false, reply: () => answer(500, {}) });
    assert.ok(partial.screen.text().includes('Pane Shell Chemical'), 'the row');
    assert.ok(!partial.screen.text().includes("isn't a saved account"), 'REGRESSION: the refusal beside the row it matches');
    assert.ok(picker({ value: 'zzz', allowCreate: false, reply: () => answer(500, {}) }).screen.text().includes("isn't a saved account"));
    const offered = picker({ value: 'pane shell chem', reply: () => answer(500, {}) });
    assert.ok(/None of these — create/.test(offered.screen.text()), 'with Create on, unchanged');
});

// ── The rail's Save: its twin lines cut from AccountRail and RUN as written ─────────────────────────────────────────────

test('AN10 the rail: a new account whose name a listed account has shows that account in the warning box, Open existing and no Create anyway, nothing sent; a rename to one is said in the bar; asked before the near-name warning and the send', async () => {
    const { readFileSync } = await import('node:fs');
    const rail = readFileSync(new URL('../src/components/rails/AccountRail.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const from = rail.indexOf('        const nameSent = isNew');   // asked only of a name the save sends since §0.379 (tests/account-rail.test.mjs AR1g)
    const { untouchedAccountFields } = await import('../src/utils/accountForm.js');
    const to = rail.indexOf('\n', rail.indexOf('        if (nameTwin) {', from));
    assert.ok(from > 0 && to > from);
    assert.ok(to < rail.indexOf('        if (isNew && !dupWarning) {') && to < rail.indexOf('const answered = await handleSaveAccount('), 'before the near-name warning and the send');
    const run = (isNew, name, account = { id: 'x1', name: 'Acme' }) => {
        const did = { warn: null, error: null, passed: false };
        new Function('renameTwinOf', 'nameTakenWords', 'unarchived', 'accounts', 'saveData', 'isNew', 'account', 'formData', 'setDupWarning', 'setSaveError', 'did',
            'wentOut', 'untouchedAccountFields', 'openedSave', 'body', `${rail.slice(from, to)}\ndid.passed = true;`)(
            renameTwinOf, nameTakenWords, unarchived, [{ id: 'x1', name: 'Acme' }, { id: 'a', name: 'INEOS' }, { id: 'g', name: 'Gone', mergeArchived: true }, { id: 'n9', name: 'Landed' }], { name }, isNew, isNew ? null : account, { id: 'n9' }, (w) => { did.warn = w; }, (e) => { did.error = e; }, did,
            { current: new Set() }, untouchedAccountFields, { current: isNew ? null : { name: account.name } }, { name });
        return did;
    };
    const made = run(true, ' ineos');
    assert.deepEqual([made.warn?.map((d) => [d.id, d.taken]), made.passed], [[['a', true]], false]);
    const renamed = run(false, 'Ineos');
    assert.deepEqual([renamed.error, renamed.warn, renamed.passed], ['An account named “INEOS” already exists — open it, or give this account another name.', null, false]);
    assert.equal(run(false, 'ACME').passed, true, 'its own name in another case');
    assert.equal(run(true, 'Beta').passed, true);
    assert.equal(run(true, 'gone').passed, true, 'a record merged away is not live');
    assert.equal(run(true, 'Landed').passed, true, 'a create that landed, the list read since, is not its own twin');
    // The box: a taken name says so and offers no Create anyway.
    const box = rail.slice(rail.indexOf('{/* Duplicate warning */}'), rail.indexOf('Cancel\n', rail.indexOf('{/* Duplicate warning */}')));
    assert.ok(box.includes('{dupWarning.some((d) => d.taken) ? `⚠ ${nameTakenWords({ name: dupWarning[0].name, canOpen: true })}`'));
    assert.ok(box.includes('{!dupWarning.some((d) => d.taken) && <button onClick={() => { setDupWarning(null); handleSave(); }}') && box.includes('Create anyway\n                            </button>}'));
});

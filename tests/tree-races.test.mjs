// tests/tree-races.test.mjs — two members' account changes in one second (state §0.395, guide §18b209; the batch plan's
// step 50).
//
// A move, a create under a parent, an import, a merge, its Undo and a delete each decide on the org's accounts as read. The
// second to write is judged again: their batches open with one lock of the org's, and a move, a create or an import asks that
// the accounts it was judged on still stand as read. A plain save writes only what it names. The rule runs on made-up
// accounts; the endpoints on the gate engine's stand-in database, each statement read as drizzle writes it. Real races:
// tests/integration/tree-races.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './gates/engine.mjs';
import { placeRests } from '../src/utils/accountParent.js';
import { cellsStanding } from '../netlify/functions/_sanitize.mjs';

const G = globalThis.__gates;
const { invalidateRoster, batchLost } = await import('../netlify/functions/_lib.mjs');
const { bulkInsert } = await import('../netlify/functions/_bulk.mjs');

const acct = (id, parentAccountId = null, accountTier = 'account', more = {}) => ({ id, orgId: 'org_a', name: 'Acct ' + id, parentAccountId, accountTier, mergeArchived: false, ownerId: 'usr_me', updatedAt: new Date(0), ...more });
const row = (id, parent, tier, merged = false) => ({ id, parent, tier, merged });
const boom = (code) => Object.assign(new Error(code), { cause: { code } });
const TREE = /^select pg_advisory_xact_lock\(hashtext\(\$1\)\)$/;
const PLACE = /^with r as \(select \* from jsonb_to_recordset\(/;
// One request on the stand-in database: its batches, as the text and values of each statement; refuse(text, n) → a code to throw.
const ask = async (f, method, body, rows, { qs = {}, refuse = () => null, role = 'Admin' } = {}) => {
    invalidateRoster();
    let n = 0;
    Object.assign(G, { ops: [], sql: true, auth: { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], error: null },
        execute: (op) => { const c = refuse(op.sql().text, n); if (c) { n++; throw boom(c); } return []; },
        rows: (op) => { const r = typeof rows === 'function' ? rows(op) : rows[op.table]; return r || (op.table === 'users' ? [{ id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Jo Admin', email: 'jo@acme.com', role, active: true }, { id: 'usr_2', clerkUserId: 'user_2', orgId: 'org_a', name: 'Sue Ray', email: 'sue@acme.com', role: 'User', active: true }] : []); } });
    const r = await (await load(f))({ httpMethod: method, headers: {}, queryStringParameters: qs, body: body && JSON.stringify(body) }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops, batches: G.ops.filter((o) => o.kind === 'batch').map((b) => b.list.map((o) => ({ ...o.sql(), op: o }))) };
};
const places = (b) => b.filter((s) => PLACE.test(s.text)).map((s) => ({ rows: JSON.parse(s.params[0]), text: s.text, params: s.params }));

test('TU1 the accounts a placement rests on: the parent and every one above it; a stored account and every one under it; a loop already in the data ends the walk', () => {
    const all = [acct('top'), acct('mid', 'top', 'business_unit'), acct('m'), acct('k', 'm', 'business_unit'), acct('kk', 'k', 'site', { mergeArchived: true }), acct('else')];
    assert.deepEqual(placeRests(all, { selfId: 'new', parentIds: ['mid'] }), { rows: [row('mid', 'top', 'business_unit'), row('top', null, 'account')], branch: [] }, 'a create: nothing stands under it');
    assert.deepEqual(placeRests(all, { selfId: 'm', parentIds: ['mid'] }), { rows: [row('m', null, 'account'), row('k', 'm', 'business_unit'), row('kk', 'k', 'site', true), row('mid', 'top', 'business_unit'), row('top', null, 'account')], branch: ['m', 'k', 'kk'] }, 'a move');
    assert.deepEqual(placeRests(all, { selfId: 'm', parentIds: [null] }).branch, ['m', 'k', 'kk'], 'a parent cleared');
    assert.deepEqual(placeRests(all, { parentIds: ['mid', 'top', 'm', 'gone'] }).rows.map((r) => r.id), ['mid', 'top', 'm'], 'an import: each once, one the org lacks none');
    assert.deepEqual(placeRests([acct('a', 'b', null), acct('b', 'a')], { parentIds: ['a'] }).rows, [row('a', 'b', null), row('b', 'a', 'account')]);
    assert.deepEqual(placeRests(undefined, {}), { rows: [], branch: [] });
});

const TWO = { accounts: [acct('p1', 'top', 'business_unit'), acct('x1'), acct('k1', 'x1', 'business_unit'), acct('top'), acct('z1')] };
const byId = (rows) => (op) => {
    if (op.table !== 'accounts') return undefined;
    if (op.kind === 'insert') return [{ ...acct('x1'), ...op.given }];
    const q = op.sql?.();
    return q && /"accounts"\."id" = /.test(q.text) ? rows.accounts.filter((a) => q.params.includes(a.id)) : rows.accounts;
};

test('TU2 a move\'s batch opens with the org\'s lock, then asks its accounts as read — in this org, whole, and none new under the branch; a create and each chunk of an import likewise; a top-level create and a plain save take no lock', async () => {
    const moved = await ask('accounts', 'PUT', { id: 'k1', parentAccountId: 'top' }, byId(TWO));
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const [b] = moved.batches;
    assert.match(b[0].text, TREE);
    assert.deepEqual(b[0].params, ['accountTree:org_a'], 'one lock an org');
    const [p] = places(b);
    assert.ok(PLACE.test(b[1].text) && /for update\) select 1 \/ count/.test(b[2].text), 'before the claim on the account');
    assert.deepEqual(p.rows, [row('k1', 'x1', 'business_unit'), row('top', null, 'account')]);
    assert.equal(p.text, 'with r as (select * from jsonb_to_recordset($1::jsonb) as r(id text, parent text, tier text, merged boolean)) select 1 / (case when (select count(*) from "accounts", r where "accounts"."org_id" = $2 and "accounts"."id" = r.id and "accounts"."parent_account_id" is not distinct from r.parent and "accounts"."account_tier" is not distinct from r.tier and ("accounts"."merge_archived" is true) = r.merged) = $3 and not exists (select 1 from "accounts" where "accounts"."org_id" = $4 and "accounts"."parent_account_id" in ($5) and "accounts"."id" not in (select r.id from r)) then 1 else 0 end)');
    assert.deepEqual(p.params.slice(1), ['org_a', 2, 'org_a', 'k1']);
    const made = await ask('accounts', 'POST', { id: 'n1', name: 'New', parentAccountId: 'p1' }, (op) => (op.table === 'accounts' && /btrim/.test(op.sql?.()?.text || '') ? [] : byId(TWO)(op)));
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const [c] = made.batches;
    assert.ok(TREE.test(c[0].text) && c[0].params[0] === 'accountTree:org_a' && PLACE.test(c[1].text) && /accountName:/.test(c[2].params[0]), 'the org\'s lock before the name\'s');
    assert.deepEqual(places(c)[0].rows.map((r) => r.id), ['p1', 'top']);
    assert.ok(!/not exists/.test(places(c)[0].text), 'nothing stands under a new account');
    const file = await ask('accounts', 'POST', [{ id: 'n1', name: 'New', parentAccountId: 'top' }, { id: 'n2', name: 'New too', parentAccountId: 'n1' }, { id: 'n3', name: 'New three', parentAccountId: 'p1' }], byId(TWO));
    assert.equal(file.status, 201, JSON.stringify(file.body));
    assert.ok(TREE.test(file.batches[0][0].text));
    assert.deepEqual(places(file.batches[0])[0].rows.map((r) => r.id), ['top', 'p1'], "the org's own, never a row of the file");
    for (const plain of [await ask('accounts', 'POST', { id: 'n1', name: 'New' }, (op) => (op.table === 'accounts' && op.kind === 'select' ? [] : byId(TWO)(op))), await ask('accounts', 'POST', [{ id: 'n1', name: 'New' }], byId(TWO)), await ask('accounts', 'PUT', { id: 'x1', phone: '1' }, byId(TWO))]) {
        assert.ok(plain.status < 300, JSON.stringify(plain.body));
        assert.ok(!plain.batches.flat().some((s) => /accountTree/.test(String(s.params[0]))));
    }
});

test('TU3 judged again once when its accounts changed, or when it lost to a write racing it; then refused in words, nothing said saved', async () => {
    const move = { id: 'k1', parentAccountId: 'top' }, create = { id: 'n1', name: 'New', parentAccountId: 'p1' };
    const rowsOf = (op) => (op.table === 'accounts' && /btrim/.test(op.sql?.()?.text || '') ? [] : byId(TWO)(op));
    const WORDS = 'The accounts around this one changed while this was saving. Nothing was saved — try again.';
    for (const [method, body, words] of [['PUT', move, WORDS], ['PUT', { ...move, name: 'Renamed' }, WORDS], ['POST', create, WORDS],
        ['POST', { ...create, accountTier: 'site', restore: true }, WORDS], ['PUT', { id: 'z1', parentAccountId: 'p1', accountTier: 'site', restore: true }, WORDS], ['POST', [create], 'The accounts these rows stand under changed while they were saving — import these rows again.']]) {
        const once = await ask('accounts', method, body, rowsOf, { refuse: (t, n) => (PLACE.test(t) && n === 0 ? '22012' : null) });
        assert.ok(once.status < 300, `${method}: the second try lands — ${JSON.stringify(once.body)}`);
        const twice = await ask('accounts', method, body, rowsOf, { refuse: (t) => (PLACE.test(t) ? '22012' : null) });
        assert.deepEqual([twice.status, twice.body.error, twice.body.code], [409, words, 'stale'], `${method} ${JSON.stringify(body)}`);
        assert.equal(twice.batches.filter((b) => places(b).length).length, 2, 'asked twice, no more');
    }
    // A deadlock or a conflict, a plain save's too: once more, then the words; any other failure is a 500.
    for (const code of ['40P01', '40001']) {
        const lock = (t) => (/for update\) select 1 \/ count/.test(t) ? code : null);
        assert.equal((await ask('accounts', 'PUT', { id: 'x1', phone: '1' }, rowsOf, { refuse: (t, n) => (n === 0 ? lock(t) : null) })).status, 200);
        assert.deepEqual([(await ask('accounts', 'PUT', { id: 'x1', phone: '1' }, rowsOf, { refuse: lock })).body.error], [WORDS]);
        const del = await ask('accounts', 'DELETE', null, rowsOf, { qs: { id: 'x1' }, refuse: lock });
        assert.deepEqual([del.status, del.body.code], [409, 'stale'], JSON.stringify(del.body));
        assert.ok(batchLost(boom(code)) && batchLost(boom('22012')) && batchLost(Object.assign(new Error(), { code })));
    }
    assert.equal(batchLost(boom('23505')), false);
    assert.equal(batchLost(undefined), false);
    const quiet = console.error; console.error = () => {};
    try { for (const [m, b, o] of [['PUT', move, {}], ['POST', create, {}], ['DELETE', null, { qs: { id: 'x1' } }]]) assert.equal((await ask('accounts', m, b, rowsOf, { ...o, refuse: () => '53300' })).status, 500, m); }
    finally { console.error = quiet; }
    // Deleted, or merged away, as it was moved: said as that.
    for (const [gone, want] of [[[], [404, undefined]], [[acct('k1', 'x1', 'business_unit', { mergeArchived: true, mergedIntoId: 'x1' })], [409, 'merged']]]) {
        let asked = 0, off = false;
        const r = await ask('accounts', 'PUT', move, (op) => {
            const got = rowsOf(op);
            if (!off || op.table !== 'accounts' || op.kind !== 'select') return got;
            const q = op.sql();
            return /merge_archived" is not true/.test(q.text) ? [] : q.text.includes('"accounts"."id" = ') && q.params.includes('k1') ? gone : got;
        }, { refuse: (t) => { if (!PLACE.test(t)) return null; if (++asked === 2) off = true; return '22012'; } });
        assert.deepEqual([r.status, r.body.code], want, JSON.stringify(r.body));
    }
    let there = true;
    const left = (gone) => (op) => (op.table === 'accounts' && op.kind === 'select' && !there ? gone : rowsOf(op));
    const lose = (t) => { if (!/for update\) select 1 \/ count/.test(t)) return null; there = false; return '40P01'; };
    there = true;
    assert.equal((await ask('accounts', 'PUT', { id: 'x1', phone: '1' }, left([]), { refuse: lose })).status, 404);
    // A rep's own move, another member's account by then: not theirs to save.
    const theirs = await ask('accounts', 'PUT', move, (op) => (op.table === 'accounts' && op.kind === 'select' && Object.keys(op.fields || {}).join() === 'id' && /owner_id/.test(op.sql().text) ? [] : rowsOf(op)), { role: 'User', refuse: (t) => (PLACE.test(t) ? '22012' : null) });
    assert.equal(theirs.status, 403, JSON.stringify(theirs.body));
});

test('TU3b a delete\'s Undo puts no account back over a move made between its two reads', async () => {
    const undo = { id: 'z1', parentAccountId: 'p1', accountTier: 'site', restore: true };
    const moved = [...TWO.accounts.filter((a) => a.id !== 'z1'), acct('z1', 'x1', 'business_unit')];
    const r = await ask('accounts', 'PUT', undo, (op) => { const got = byId(TWO)(op); return op.table === 'accounts' && op.kind === 'select' && !/"accounts"\."id" = /.test(op.sql().text) ? moved : got; });
    assert.deepEqual([r.status, r.body.error, r.batches.length], [409, '“Acct z1” was moved since the delete — not put back.', 0], JSON.stringify(r.body));
    assert.equal((await ask('accounts', 'PUT', undo, byId(TWO))).status, 200, 'where it was lifted to: put back');
});

test('TU4 a plain save writes the keys it names, and what was decided of them — never the rest of the row as read', async () => {
    const own = { ...acct('x1', 'p1', 'site'), phone: '1', city: 'Tulsa', accountOwner: 'Jo Admin' };
    const setOf = (r) => { const op = r.ops.find((o) => (o.kind === 'insert' || o.kind === 'update') && ['accounts', 'contacts'].includes(o.table)); const q = op.sql().text; const set = q.slice(q.indexOf(op.kind === 'insert' ? 'do update set' : ' set ')).split(' where ')[0]; return [...set.matchAll(/"(\w+)" = \$/g)].map((m) => m[1]).sort(); };
    const save = (body) => ask('accounts', 'PUT', body, byId({ accounts: [own, acct('p1'), acct('top')] }));
    assert.deepEqual(setOf(await save({ id: 'x1', phone: '2', accountTier: 'account' })), ['phone', 'updated_at'], 'REGRESSION: a phone number writes back the parent, tier and name it read');
    assert.deepEqual(setOf(await save({ id: 'x1', parentAccountId: 'p1', city: '' })), ['city', 'updated_at'], 'its own parent named again is no move');
    assert.deepEqual(setOf(await save({ id: 'x1', parentAccountId: 'top' })), ['account_tier', 'parent_account_id', 'updated_at'], 'a move writes both');
    assert.deepEqual(setOf(await save({ id: 'x1', ownerId: 'usr_2' })), ['account_owner', 'owner_id', 'updated_at'], 'an owner, its name beside it');
    // The territory a rule gives a save is written though the body names none.
    const ruled = await ask('accounts', 'PUT', { id: 'x1', phone: '2' }, (op) => (op.table === 'settings' ? [{ extra: { assignmentRules: [{ field: 'name', contains: 'acct', territory: 'Gulf', rep: 'Sam' }] } }] : byId({ accounts: [own] })(op)));
    assert.deepEqual(setOf(ruled), ['assigned_rep', 'assigned_territory', 'phone', 'updated_at']);
    const person = { id: 'c1', orgId: 'org_a', firstName: 'Ann', lastName: 'Lee', company: 'Acme', accountId: 'x1', ownerId: 'usr_me', assignedRep: 'Jo Admin', managers: [], directReports: [], mergeArchived: false };
    const contact = async (body) => setOf(await ask('contacts', 'PUT', body, (op) => (op.table === 'contacts' ? [person] : op.table === 'accounts' ? [acct('p1')] : undefined)));
    assert.deepEqual(await contact({ id: 'c1', phone: '2' }), ['phone', 'updated_at'], 'REGRESSION: a phone number puts a contact back on an account merged away');
    assert.deepEqual(await contact({ id: 'c1', accountId: 'p1', company: 'Acct p1' }), ['account_id', 'company', 'updated_at']);
    assert.deepEqual(await contact({ id: 'c1', ownerId: 'usr_2' }), ['assigned_rep', 'owner_id', 'updated_at']);
});

test('TU5 a delete asks for an open deal by id in its batch, after the claim that holds the row — in this org, any stage but the two closes; refused, the deal is asked again', async () => {
    const deal = { id: 'o1', orgId: 'org_a', opportunityName: 'Renewal', account: 'Acct x1', accountId: 'x1', stage: 'Proposal', contactIds: ['c1'], contacts: 'Ann Lee' };
    const OPEN = /^select 1 \/ \(case when exists/;
    const one = await ask('accounts', 'DELETE', null, byId(TWO), { qs: { id: 'x1' } });
    assert.equal(one.status, 200, JSON.stringify(one.body));
    const [b] = one.batches;
    assert.ok(TREE.test(b[0].text) && /for update\) select 1 \/ count/.test(b[1].text) && OPEN.test(b[2].text) && b[3].op.kind === 'delete');
    assert.equal(b[2].text, 'select 1 / (case when exists (select 1 from "opportunities" where ("opportunities"."org_id" = $1 and "opportunities"."account_id" = $2 and "opportunities"."stage" not in ($3, $4))) then 0 else 1 end)');
    assert.deepEqual(b[2].params, ['org_a', 'x1', 'Closed Won', 'Closed Lost']);
    let handed = false;
    const late = (rows) => (op) => (op.table === 'opportunities' && handed ? [deal] : rows(op));
    const hand = (t) => { if (!OPEN.test(t)) return null; handed = true; return '22012'; };
    const kept = await ask('accounts', 'DELETE', null, late(byId(TWO)), { qs: { id: 'x1' }, refuse: hand });
    assert.deepEqual([kept.status, /open deal \("Renewal"\)/.test(kept.body.error)], [409, true], JSON.stringify(kept.body));
    // Asked again of the account in this org; one merged into a record since gone too — the delete it refused could have landed.
    const again = kept.ops.slice(kept.ops.findIndex((o) => o.kind === 'batch') + 1).find((o) => o.table === 'accounts' && o.kind === 'select').sql().text;
    assert.match(again, /"accounts"\."id" = \$1 and "accounts"\."org_id" = \$2 and \("accounts"\."merge_archived" is not true or not exists/);
    const ann = { id: 'c1', orgId: 'org_a', firstName: 'Ann', lastName: 'Lee', ownerId: 'usr_me', mergeArchived: false };
    const people = (op) => (op.table === 'contacts' ? [ann] : undefined);
    const gone = await ask('contacts', 'DELETE', null, people, { qs: { id: 'c1' } });
    assert.equal(gone.status, 200, JSON.stringify(gone.body));
    const [c] = gone.batches;
    assert.ok(/from "contacts" where .*"merge_archived" is not true.* for update\) select 1 \/ count/.test(c[0].text) && OPEN.test(c[1].text) && c[2].op.kind === 'delete', c.map((s) => s.text).join('\n'));
    for (const s of [b[1], c[0]]) assert.match(s.text, /"updated_at"::text is not distinct from \$\d+/, 'held as read: a merge into it since handed it deals by name too');
    assert.deepEqual([/"opportunities"\."org_id" = \$1 and "opportunities"\."contact_ids" @> \$2::jsonb/.test(c[1].text), c[1].params.slice(0, 2)], [true, ['org_a', '["c1"]']]);
    handed = false;
    const held = await ask('contacts', 'DELETE', null, late(people), { qs: { id: 'c1' }, refuse: hand });
    assert.deepEqual([held.status, held.body.error], [409, 'This contact is on an open deal. Take them off the deal, or close it, before deleting.']);
    const raced = await ask('contacts', 'DELETE', null, people, { qs: { id: 'c1' }, refuse: (t) => (OPEN.test(t) ? '40P01' : null) });
    assert.deepEqual([raced.status, raced.body], [409, { error: 'This contact changed while this delete was made — nothing was deleted. Try again.', code: 'stale' }]);
    // Reassigned since the check: a rep's delete is not theirs any more.
    const lost = await ask('contacts', 'DELETE', null, (op) => (op.table === 'contacts' && op.kind === 'select' && / where .*"owner_id"/.test(op.sql().text) ? [] : people(op)), { qs: { id: 'c1' }, role: 'User', refuse: (t) => (/for update\)/.test(t) ? '22012' : null) });
    assert.equal(lost.status, 403, JSON.stringify(lost.body));
    const quiet = console.error; console.error = () => {};
    try { assert.equal((await ask('contacts', 'DELETE', null, people, { qs: { id: 'c1' }, refuse: () => '53300' })).status, 500); } finally { console.error = quiet; }
});

test('TU6 an account merge and its Undo open with the org\'s lock; the merge holds each record to its parent and tier as read, none as none; a contact merge\'s takes none', async () => {
    const pair = { accounts: [acct('y1', 'top', 'business_unit', { stamp: 's' }), acct('x1', null, null, { stamp: 's' }), acct('top')] };
    const m = await ask('merge', 'POST', { entityType: 'account', survivorId: 'y1', archivedId: 'x1' }, byId(pair));
    const [b] = m.batches;
    assert.ok(TREE.test(b[0].text) && b[0].params[0] === 'accountTree:org_a', b[0].text);
    const claim = (s, id) => { assert.match(s.text, /^with w as \(?update "accounts"/); assert.ok(s.params.includes(id)); return s; };
    const x = claim(b[1], 'x1'), y = claim(b[2], 'y1');
    assert.match(x.text, /"accounts"\."parent_account_id" is null and "accounts"\."account_tier" is null/);
    const [, pN, tN] = /"accounts"\."parent_account_id" = \$(\d+) and "accounts"\."account_tier" = \$(\d+)/.exec(y.text) || [];
    assert.deepEqual([y.params[pN - 1], y.params[tN - 1]], ['top', 'business_unit'], 'REGRESSION: merged into an account re-tiered meanwhile');
    const people = ['cy', 'cx'].map((id) => ({ id, orgId: 'org_a', firstName: 'Ann', lastName: id, stamp: 's', mergeArchived: false }));
    const cm = await ask('merge', 'POST', { entityType: 'contact', survivorId: 'cy', archivedId: 'cx' }, (op) => (op.table === 'contacts' ? people.filter((p) => op.sql().params.includes(p.id)) : undefined));
    assert.ok(cm.batches.length > 0 && cm.batches[0].length >= 2, JSON.stringify(cm.body));
    assert.ok(!cm.batches.flat().some((s) => TREE.test(s.text)), 'a contact merge waits for no account');
    const { undoOps } = await import('../netlify/functions/merge.mjs');
    const log = (entityType) => ({ id: 'mrg_1', orgId: 'org_a', entityType, survivorId: 'y1', archivedId: 'x1', rewrites: [], resolvedFields: {}, survivorSnapshot: {} });
    const text = (kind) => { G.ops = []; const { ops } = undoOps(kind, log(kind), { survivor: { id: 'y1', updatedAtText: 't' }, archived: { id: 'x1' }, tree: [], deals: [], named: [], people: { deals: new Map(), directory: [], gone: null } }, 'org_a', new Date(0)); assert.ok(ops.length >= 3); return G.ops.map((o) => o.sql?.()?.text || '').filter((t) => TREE.test(t)).length + (TREE.test(G.ops.find((o) => o.kind === 'execute').sql().text) ? 10 : 0); };
    assert.equal(text('account'), 11, 'one, and first');
    assert.equal(text('contact'), 0);
});

test('TU7 an import whose accounts changed after its first rows landed says so on the rest, in its own words; the stages\' words are the deals import\'s', async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => ({ id: 'n' + i }));
    const run = async (more) => {
        let n = 0;
        const client = { insert: () => ({ values: (slice) => ({ returning: () => slice }) }), batch: async (list) => { if (n++) throw boom('22012'); return list.map((s) => (Array.isArray(s) ? s.map((r) => ({ id: r.id })) : s)); } };
        return bulkInsert({ table: { id: 'id' }, rows, orgId: 'org_a', client, claim: () => ['held'], ...more });
    };
    const said = await run({ claimWords: 'Moved.' });
    assert.ok(said.inserted > 0 && said.failed.length > 0 && said.inserted + said.failed.length === rows.length);
    assert.deepEqual([...new Set(said.failed.map((f) => f.error))], ['Moved.']);
    assert.match((await run({})).failed[0].error, /^Your stages were changed/);
    const file = await ask('accounts', 'POST', Array.from({ length: 401 }, (_, i) => ({ id: 'n' + i, name: 'New ' + i, parentAccountId: 'p1' })), byId(TWO), { refuse: (() => { let asked = 0; return (t) => (PLACE.test(t) && ++asked > 1 ? '22012' : null); })() });
    assert.deepEqual([file.status, file.body.failed.map((f) => f.error)], [201, ['The accounts these rows stand under changed while they were saving — import these rows again.']], JSON.stringify(file.body).slice(0, 300));
});

test('TU8 an import\'s Overwrite writes the cells each row names; one a row leaves out stands as stored, the owner\'s two together, an account\'s name always', async () => {
    const rows = [{ id: 'a', phone: '1' }, { id: 'b', company: 'X', assignedRep: 'Sue Ray' }];
    assert.deepEqual(cellsStanding(rows, { ownerName: 'assignedRep', ownerId: 'ownerId' }), { phone: ['b'], company: ['a'], assignedRep: ['a'], ownerId: ['a'] });
    assert.deepEqual(cellsStanding([{ id: 'a', phone: '1' }], { ownerName: 'assignedRep', ownerId: 'ownerId' }), { phone: [] }, 'no owner sent: none decided');
    // The set of the write, by column: the ids whose stored value stands.
    const standing = (r) => {
        const op = r.ops.find((o) => o.kind === 'insert' && ['accounts', 'contacts'].includes(o.table)), { text, params } = op.sql();
        return Object.fromEntries([...text.split('do update set')[1].matchAll(/"(\w+)" = \(case when jsonb_exists\(\$(\d+)::jsonb, excluded\.id\) then "\w+"\."\1" else excluded\."\1" end\)/g)].map((m) => [m[1], JSON.parse(params[m[2] - 1])]));
    };
    const people = ['c1', 'c2'].map((id) => ({ id, orgId: 'org_a', firstName: 'Ann', lastName: id, company: 'Acct x1', accountId: 'x1', phone: '0', ownerId: 'usr_me', assignedRep: 'Jo Admin', managers: [], directReports: [], mergeArchived: false }));
    const c = await ask('contacts', 'PUT', [{ id: 'c1', phone: '2' }, { id: 'c2', company: 'Acct p1', accountId: 'p1', assignedRep: 'Sue Ray' }], (op) => (op.table === 'contacts' ? people : byId(TWO)(op)));
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.deepEqual(standing(c), { phone: ['c2'], company: ['c1'], account_id: ['c1'], assigned_rep: ['c1'], owner_id: ['c1'] }, 'REGRESSION: a phone number imported puts a contact back on an account merged away');
    const a = await ask('accounts', 'PUT', [{ id: 'x1', name: 'acct x1', phone: '2' }, { id: 'p1', industry: 'Energy', accountOwner: 'Sue Ray' }], byId(TWO));
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.deepEqual(standing(a), { name: ['x1', 'p1'], phone: ['p1'], industry: ['x1'], account_owner: ['x1'], owner_id: ['x1'] });
});

test('TU9 the deals a move takes up are named as both accounts stand when it writes', async () => {
    const r = await ask('accounts', 'PUT', { id: 'z1', parentAccountId: 'p1' }, byId(TWO));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const lift = r.batches[0].find((s) => /^update "opportunities"/.test(s.text));
    const name = '\\(select "accounts"\\."name" from "accounts" where "accounts"\\."id" = \\$(\\d+) and "accounts"\\."org_id" = \\$(\\d+)\\)';
    const at = (col) => { const m = new RegExp(`"${col}" = ${name}`).exec(lift.text); assert.ok(m, lift.text); return [lift.params[m[1] - 1], lift.params[m[2] - 1]]; };
    assert.deepEqual([at('account'), at('site')], [['p1', 'org_a'], ['z1', 'org_a']], 'REGRESSION: deals left under the name an account had before it was renamed');
    assert.deepEqual(r.batches[0].filter((s) => s === lift || /^update "accounts" .*"parent_account_id"/.test(s.text)).map((s) => s.text.split(' ')[1]), ['"accounts"', '"opportunities"'], "after the save: the account's own new name");
});

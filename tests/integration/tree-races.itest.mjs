// tests/integration/tree-races.itest.mjs
// §0.395 against the real test database (the batch plan's step 50): two members' account moves, merges, Undos, creates and
// deletes in one second. Each decides on the org's accounts as read; the second to write is judged again, so no account is
// left under a site, under one merged away or in a loop; a plain edit writes only what it names; a merge that hands a
// record an open deal as it is deleted keeps it. Real handlers both sides: the other member's request runs between the
// first one's read and its batch.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const gate  = await import('../../netlify/functions/_roleGate.mjs');
mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers['x-test-user'], orgId, userRole: event.headers['x-test-role'] || 'Admin', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: gate.requireWrite, requireRole: gate.requireRole,
    },
});

const { handler: mergeFn } = await import('../../netlify/functions/merge.mjs');
const { handler: contactsFn } = await import('../../netlify/functions/contacts.mjs');
const { handler: accountsFn } = await import('../../netlify/functions/accounts.mjs');
const { db } = await import('../../db/index.js');
const { accounts, contacts, opportunities, mergeLog, auditLog, users } = await import('../../db/schema.js');
const { eq, and } = await import('drizzle-orm');
const lib = await import('../../netlify/functions/_lib.mjs');

// ORG NAMESPACE: this file owns 'itest_tree_*', and only this file writes to it.
const A = 'itest_tree_A', B = 'itest_tree_B';
const ID = (s) => 'itest_tree_' + s;
const ADMIN = { id: 'usr_itest-tree-admin', clerkUserId: 'clerk_itest_tree_admin', orgId: A, name: 'Itest Admin', email: 'tree-admin@itest.local', role: 'Admin' };
const ask = async (fn, method, body, query = {}) => {
    const r = await fn({ httpMethod: method, headers: { 'x-test-org': A, 'x-test-role': 'Admin', 'x-test-user': ADMIN.clerkUserId, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, queryStringParameters: query });
    return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};
const save = (id, body) => ask(accountsFn, 'PUT', { id: ID(id), ...body });
const move = (id, to) => save(id, { parentAccountId: to ? ID(to) : null });
const merge = (survivorId, archivedId, entityType = 'account') => ask(mergeFn, 'POST', { entityType, survivorId: ID(survivorId), archivedId: ID(archivedId), performedBy: 'Itest Admin' });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r; };
const one = async (table, id) => (await db.select().from(table).where(and(eq(table.id, ID(id)), eq(table.orgId, A))))[0];
const at = async (id) => { const r = await one(accounts, id); return r && [r.parentAccountId ? r.parentAccountId.slice(ID('').length) : null, r.accountTier]; };
// The other member's request, between this one's read and its batch.
const raced = async (first, other) => {
    const real = db.batch; let ran = false;
    db.batch = async (list) => { if (!ran) { ran = true; await other(); } return real.call(db, list); };
    try { return await first(); } finally { db.batch = real; assert.ok(ran, 'the race ran'); }
};
// The same, for a write sent with no batch (an import's Overwrite): run before the first insert is.
const racedWrite = async (first, other) => {
    const real = db.insert; let ran = false;
    db.insert = (table) => {
        const made = real.call(db, table), values = made.values;
        made.values = (rows) => { const q = values.call(made, rows), then = q.then; q.then = (a, b) => { db.insert = real; const go = ran ? Promise.resolve() : other(); ran = true; return go.then(() => then.call(q, a, b), b); }; return q; };
        return made;
    };
    try { return await first(); } finally { db.insert = real; assert.ok(ran, 'the race ran'); }
};
const seed = (rows) => db.insert(accounts).values(rows.map(([id, parent = null, accountTier = 'account', more = {}]) => ({ id: ID(id), orgId: A, name: 'Tree ' + id, parentAccountId: parent && ID(parent), accountTier, ...more })));

const cleanup = async () => { for (const org of [A, B]) for (const t of [opportunities, contacts, accounts, mergeLog, auditLog, users]) await db.delete(t).where(eq(t.orgId, org)); };
before(async () => { await cleanup(); await db.insert(users).values(ADMIN); lib.invalidateRoster(); });
after(cleanup);

test('TR1 a phone number saved as another member moves and renames the account keeps their move, tier and name', async () => {
    await seed([['p1'], ['a1']]);
    const r = ok(await raced(() => save('a1', { phone: '555-0101', accountTier: 'account' }), async () => { ok(await save('a1', { name: 'Tree a1 new', parentAccountId: ID('p1') })); }));
    assert.deepEqual(await at('a1'), ['p1', 'business_unit'], 'REGRESSION: a plain edit puts the account back where it stood');
    const row = await one(accounts, 'a1');
    assert.deepEqual([row.name, row.phone, r.body.account.name], ['Tree a1 new', '555-0101', 'Tree a1 new'], 'its name too');
});

test('TR2 a create, an import and a move under an account made a site meanwhile are judged again and refused in words, nothing written', async () => {
    const fresh = (n) => seed([['t' + n], ['u' + n, 't' + n, 'business_unit'], ['p' + n], ['m' + n]]);
    const site = (n) => async () => { ok(await move('p' + n, 'u' + n)); assert.deepEqual(await at('p' + n), ['u' + n, 'site']); };
    await fresh(2);
    const c = await raced(() => ask(accountsFn, 'POST', { id: ID('n2'), name: 'Tree n2', parentAccountId: ID('p2') }), site(2));
    assert.deepEqual([c.status, await one(accounts, 'n2')], [400, undefined], JSON.stringify(c.body));
    assert.match(c.body.error, /site/);
    await fresh(3);
    const i = await raced(() => ask(accountsFn, 'POST', [{ id: ID('n3'), name: 'Tree n3', parentAccountId: ID('p3') }, { id: ID('n3b'), name: 'Tree n3b', parentAccountId: ID('n3') }]), site(3));
    assert.deepEqual([i.status, await one(accounts, 'n3'), await one(accounts, 'n3b')], [400, undefined, undefined], JSON.stringify(i.body));
    await fresh(4);
    const m = await raced(() => move('m4', 'p4'), site(4));
    assert.deepEqual([m.status, await at('m4')], [400, [null, 'account']], JSON.stringify(m.body));
});

test('TR3 no loop, no account under one merged away, none left under a site: a move whose chain, parent or branch changed meanwhile', async () => {
    await seed([['m5'], ['c5', 'm5', 'business_unit'], ['p5']]);
    const loop = await raced(() => move('m5', 'p5'), async () => { ok(await move('p5', 'm5')); });
    assert.deepEqual([loop.status, await at('m5'), await at('p5')], [400, [null, 'account'], ['m5', 'business_unit']], 'REGRESSION: a loop — ' + JSON.stringify(loop.body));
    await seed([['x6'], ['y6'], ['k6']]);
    const gone = await raced(() => move('k6', 'x6'), async () => { ok(await merge('y6', 'x6')); });
    assert.deepEqual([gone.status, await at('k6')], [400, [null, 'account']], 'REGRESSION: an account under one merged away — ' + JSON.stringify(gone.body));
    // An account added under the one moved, which the move makes a site.
    await seed([['t7'], ['u7', 't7', 'business_unit'], ['v7']]);
    await db.insert(accounts).values({ id: ID('b7'), orgId: B, name: 'Tree b7', parentAccountId: ID('v7'), accountTier: 'site' });
    const under = await raced(() => move('v7', 'u7'), async () => { ok(await ask(accountsFn, 'POST', { id: ID('s7'), name: 'Tree s7', parentAccountId: ID('v7') }), 201); });
    assert.deepEqual([under.status, await at('v7'), await at('s7')], [400, [null, 'account'], ['v7', 'business_unit']], JSON.stringify(under.body));
    await db.delete(accounts).where(eq(accounts.id, ID('s7')));
    ok(await move('v7', 'u7'));
    assert.deepEqual(await at('v7'), ['u7', 'site'], "another org's row naming it holds nothing");
});

test('TR4 a merge\'s Undo that puts the kept account back a site as one is made under it: the create is refused', async () => {
    await seed([['x8'], ['s8', 'x8', 'site']]);
    const { mergeLogId } = ok(await merge('s8', 'x8')).body;
    assert.deepEqual(await at('s8'), [null, 'account']);
    const r = await raced(() => ask(accountsFn, 'POST', { id: ID('n8'), name: 'Tree n8', parentAccountId: ID('s8') }), async () => { ok(await ask(mergeFn, 'POST', { reverse: true, mergeLogId })); });
    assert.deepEqual([r.status, await at('s8'), await one(accounts, 'n8')], [400, ['x8', 'site'], undefined], JSON.stringify(r.body));
});

test('TR5 a merge whose kept account was re-tiered or lifted meanwhile, by a move or a delete of the one above it, is refused whole; a move elsewhere is no matter', async () => {
    for (const [n, other] of [['9', () => move('h9', 't9')], ['10', () => ask(accountsFn, 'DELETE', null, { id: ID('h10') })]]) {
        await seed([['t' + n], ['h' + n], ['k' + n, 'h' + n, 'business_unit'], ['d' + n]]);
        const r = await raced(() => merge('k' + n, 'd' + n), async () => { ok(await other()); });
        assert.equal(r.status, 409, JSON.stringify(r.body));
        assert.equal((await one(accounts, 'd' + n)).mergeArchived, false, 'REGRESSION: merged into an account that is not where the merge read it');
        assert.equal((await db.select().from(mergeLog).where(and(eq(mergeLog.orgId, A), eq(mergeLog.archivedId, ID('d' + n))))).length, 0);
        // And the record merged away, moved meanwhile.
        await seed([['e' + n], ['f' + n]]);
        const x = await raced(() => merge('e' + n, 'f' + n), async () => { ok(await move('t' + n, null)); await db.update(accounts).set({ accountTier: 'business_unit', parentAccountId: ID('t' + n) }).where(eq(accounts.id, ID('f' + n))); });
        assert.equal(x.status, 409, JSON.stringify(x.body));
    }
    await seed([['z11'], ['z12'], ['k11'], ['d11']]);
    ok(await raced(() => merge('k11', 'd11'), async () => { ok(await move('z11', 'z12')); }));
});

test('TR6 an open deal a merge hands an account, or a contact, as they are deleted keeps them', async () => {
    await seed([['x13'], ['y13']]);
    await db.insert(opportunities).values({ id: ID('o13'), orgId: A, opportunityName: 'Tree renewal', account: 'Tree x13', accountId: ID('x13'), stage: 'Proposal', pipelineId: 'default' });
    const a = await raced(() => ask(accountsFn, 'DELETE', null, { id: ID('y13') }), async () => { ok(await merge('y13', 'x13')); });
    assert.deepEqual([a.status, !!(await one(accounts, 'y13')), (await one(opportunities, 'o13')).accountId], [409, true, ID('y13')], 'REGRESSION: a deal left on a deleted account — ' + JSON.stringify(a.body));
    assert.match(a.body.error, /open deal \("Tree renewal"\)/);
    await db.insert(contacts).values([['cx', 'Old'], ['cy', 'Kept']].map(([id, lastName]) => ({ id: ID(id), orgId: A, firstName: 'Tree', lastName })));
    await db.insert(opportunities).values({ id: ID('o14'), orgId: A, opportunityName: 'Tree upsell', account: 'Tree', stage: 'Proposal', pipelineId: 'default', contactIds: [ID('cx')], contacts: 'Tree Old' });
    const c = await raced(() => ask(contactsFn, 'DELETE', null, { id: ID('cy') }), async () => { ok(await merge('cy', 'cx', 'contact')); });
    assert.deepEqual([c.status, !!(await one(contacts, 'cy')), (await one(opportunities, 'o14')).contactIds], [409, true, [ID('cy')]], 'REGRESSION: a deal names a deleted contact — ' + JSON.stringify(c.body));
    // A deal with no account id, handed over by its name alone.
    await seed([['x15'], ['y15']]);
    await db.insert(opportunities).values({ id: ID('o15'), orgId: A, opportunityName: 'Tree unlinked', account: 'Tree x15', stage: 'Proposal', pipelineId: 'default' });
    const n = await raced(() => ask(accountsFn, 'DELETE', null, { id: ID('y15') }), async () => { ok(await merge('y15', 'x15')); });
    assert.deepEqual([n.status, !!(await one(accounts, 'y15'))], [409, true], 'REGRESSION: a deal left on the name of a deleted account — ' + JSON.stringify(n.body));
    assert.match(n.body.error, /open deal \("Tree unlinked"\)/);
    // One merged away whose survivor is gone may be deleted; a deal linked to it meanwhile is said, not "gone".
    await seed([['w15', null, 'account', { mergeArchived: true, mergedIntoId: ID('none') }]]);
    const w = await raced(() => ask(accountsFn, 'DELETE', null, { id: ID('w15') }), () => db.insert(opportunities).values({ id: ID('o16'), orgId: A, opportunityName: 'Tree late', account: 'Tree w15', accountId: ID('w15'), stage: 'Proposal', pipelineId: 'default' }));
    assert.deepEqual([w.status, /open deal \("Tree late"\)/.test(w.body.error)], [409, true], JSON.stringify(w.body));
    // Closed, won or lost, both go.
    await db.update(opportunities).set({ stage: 'Closed Won' }).where(eq(opportunities.id, ID('o13')));
    await db.update(opportunities).set({ stage: 'Closed Lost' }).where(eq(opportunities.id, ID('o14')));
    ok(await ask(contactsFn, 'DELETE', null, { id: ID('cy') })); ok(await ask(accountsFn, 'DELETE', null, { id: ID('y13') }));
    assert.deepEqual([await one(contacts, 'cy'), await one(accounts, 'y13')], [undefined, undefined]);
});

test('TR7 nothing changed meanwhile: a create, a chain in one import, a move of a branch, a clear and a delete with its Undo all land — an account stored with no tier too', async () => {
    await seed([['p20', null, null], ['q20']]);
    ok(await ask(accountsFn, 'POST', { id: ID('n20'), name: 'Tree n20', parentAccountId: ID('p20') }), 201);
    const i = ok(await ask(accountsFn, 'POST', [{ id: ID('n21'), name: 'Tree n21', parentAccountId: ID('n20') }, { id: ID('n22'), name: 'Tree n22', parentAccountId: ID('q20') }]), 201);
    assert.deepEqual([i.body.inserted, i.body.failed], [2, []]);
    assert.deepEqual([await at('n20'), await at('n21'), await at('n22')], [['p20', 'business_unit'], ['n20', 'site'], ['q20', 'business_unit']]);
    ok(await move('n20', 'q20')); ok(await move('n20', null));
    assert.deepEqual(await at('n20'), [null, 'account']);
    const d = ok(await ask(accountsFn, 'DELETE', null, { id: ID('n20') })).body;
    ok(await ask(accountsFn, 'POST', { ...d.deleted, restore: true }), 201);
    for (const c of d.children) ok(await ask(accountsFn, 'PUT', { id: c.id, parentAccountId: c.parentAccountId, accountTier: c.accountTier, restore: true }));
    assert.deepEqual([await at('n20'), await at('n21')], [[null, 'account'], ['n20', 'site']]);
});

test('TR8 two moves at the same moment, each under the other: one lands, the other is refused — never both, never a 500', async () => {
    for (let k = 0; k < 4; k++) {
        await seed([['l' + k], ['r' + k]]);
        // Both judged before either writes: the first two batches wait for each other.
        const real = db.batch, held = [];
        db.batch = (list) => (held.length < 2 ? new Promise((go, no) => { held.push(() => real.call(db, list).then(go, no)); if (held.length === 2) held.forEach((f) => f()); }) : real.call(db, list));
        let got;
        try { got = (await Promise.all([move('l' + k, 'r' + k), move('r' + k, 'l' + k)])).map((r) => r.status).sort(); } finally { db.batch = real; }
        assert.equal(held.length, 2, 'both judged before either wrote');
        assert.deepEqual(got, [200, 400]);
        assert.equal([await at('l' + k), await at('r' + k)].filter(([p]) => p === null).length, 1, 'REGRESSION: a loop');
    }
});

test('TR9 the deals a move takes up carry the names both accounts have by then', async () => {
    await seed([['t30'], ['u30', 't30', 'business_unit'], ['k30']]);
    await db.insert(opportunities).values({ id: ID('o30'), orgId: A, opportunityName: 'Tree lifted', account: 'Tree k30', accountId: ID('k30'), stage: 'Proposal', pipelineId: 'default' });
    ok(await raced(() => move('k30', 'u30'), async () => { ok(await save('u30', { name: 'Tree u30 new' })); ok(await save('k30', { name: 'Tree k30 new' })); }));
    const o = await one(opportunities, 'o30');
    assert.deepEqual([o.accountId, o.account, o.site], [ID('u30'), 'Tree u30 new', 'Tree k30 new'], 'REGRESSION: a deal left under a name its account no longer has');
});

test('TR10 an import\'s Overwrite keeps what its rows do not name, changed meanwhile: a contact moved by a merge, a phone, a new name', async () => {
    await seed([['x40'], ['y40'], ['b40', null, 'account', { phone: 'old' }]]);
    await db.insert(contacts).values(['c40', 'd40'].map((id) => ({ id: ID(id), orgId: A, firstName: 'Tree', lastName: id, company: 'Tree x40', accountId: ID('x40') })));
    ok(await racedWrite(() => ask(contactsFn, 'PUT', [{ id: ID('c40'), phone: '1' }, { id: ID('d40'), company: 'Tree b40', accountId: ID('b40') }]), async () => { ok(await merge('y40', 'x40')); }));
    const c = await one(contacts, 'c40'), d = await one(contacts, 'd40');
    assert.deepEqual([c.phone, c.accountId, c.company, d.accountId], ['1', ID('y40'), 'Tree y40', ID('b40')], 'REGRESSION: an import puts a contact back on an account merged away');
    ok(await racedWrite(() => ask(accountsFn, 'PUT', [{ id: ID('b40'), name: 'Tree b40', industry: 'Energy' }, { id: ID('y40'), phone: '2' }]), async () => { ok(await save('b40', { name: 'Tree b40 new', phone: 'new' })); }));
    const b = await one(accounts, 'b40');
    assert.deepEqual([b.name, b.phone, b.industry, (await one(accounts, 'y40')).phone], ['Tree b40 new', 'new', 'Energy', '2'], 'REGRESSION: an import puts back a phone number and a name as it read them');
});

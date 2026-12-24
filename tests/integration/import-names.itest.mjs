// tests/integration/import-names.itest.mjs
// One account of a name, an import's rows held to it (state §0.447; the batch plan's step 106; Jeff, 15 Dec, Q22: "A", Q23: "A";
// guide §18b192), against the real test database and the real endpoints:
//   N1  two imports of the same names at once, in opposite orders: one account of each, every loser refused by its row, no
//       deadlock and no 500 — ten names twenty times, then a full chunk each way
//   N2  an import beside a create, and beside a rename, of one name: one account
//   N3  an import under an account being merged, or moved: it lands right or says so, never a deadlock
//   N4  a name only another member's account has is refused in words that name nothing; org B's same name refuses nothing
//   N5  outer spaces, an accented letter, an apostrophe and 255 characters: the read, the locks and the check agree
//   N6  a backup restore and an Admin's Undo still land beside an account of the name
//   N7  400 names with one bad row over an org of 5,000 accounts: 399 land, their own names never against them; the read and the
//       check timed (said, not judged)
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { GATES } from './_gates.mjs';

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers['x-test-user'], orgId, userRole: event.headers['x-test-role'] || 'Admin', managedReps: [], error: null };
        },
        ...GATES,
    },
});

const { handler: accountsFn } = await import('../../netlify/functions/accounts.mjs');
const { handler: mergeFn } = await import('../../netlify/functions/merge.mjs');
const { handler: backupFn } = await import('../../netlify/functions/backup.mjs');
const { accountNameTwins, accountNamesStill } = await import('../../netlify/functions/_links.mjs');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { db } = await import('../../db/index.js');
const { accounts, opportunities, contacts, users, settings, auditLog, mergeLog, backups } = await import('../../db/schema.js');
const { eq, inArray, sql } = await import('drizzle-orm');

// ORG NAMESPACE: this file owns 'itest_impn_A', 'itest_impn_B' and 'itest_impn_C' — read and cleared by exact org id, never a pattern.
const A = 'itest_impn_A', B = 'itest_impn_B', C = 'itest_impn_C';
const ORGS = [A, B, C];
const ID = (s) => `itest_impn_${s}`;
const U = (s) => `usr_itest-impn-${s}`;
const CLERK = (s) => `clerk_itest_impn_${s}`;
const ADMIN = { org: A, role: 'Admin', user: CLERK('admin') }, REP = { org: A, role: 'User', user: CLERK('rep') }, BIG = { org: C, role: 'Admin', user: CLERK('big') };
const HERE = (name) => `An account named “${name}” already exists — reload the page, then import this row again.`;
const HIDDEN = "An account of this name exists that you can't open — ask an Admin.";

const ask = async (fn, who, method, body, qs = {}) => {
    const r = await fn({ httpMethod: method, headers: { 'x-test-org': who.org, 'x-test-role': who.role, 'x-test-user': who.user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), queryStringParameters: qs });
    return { status: r.statusCode, body: JSON.parse(r.body || '{}'), text: r.body };
};
const post = (body, who = ADMIN, qs) => ask(accountsFn, who, 'POST', body, qs);
let seq = 0;
const file = (names, more = {}) => names.map((name) => ({ id: ID(`n${++seq}`), name, ...more }));
const orgRows = (org = A) => db.select().from(accounts).where(eq(accounts.orgId, org));
const named = async (names, org = A) => (await orgRows(org)).filter((r) => names.includes(r.name));
const seed = (rows, org = A) => db.insert(accounts).values(rows.map((r) => ({ orgId: org, accountTier: 'account', ...r })));
const cleanup = async () => { for (const t of [opportunities, contacts, accounts, mergeLog, auditLog, backups, settings, users]) await db.delete(t).where(inArray(t.orgId, ORGS)); };

let bSeeded;
before(async () => {
    await cleanup();
    const member = (s, org, role) => ({ id: U(s), orgId: org, clerkUserId: CLERK(s), name: `Impn ${s}`, email: `impn-${s}@itest.local`, role, active: true, profile: { status: 'Active' } });
    await db.insert(users).values([member('admin', A, 'Admin'), member('rep', A, 'User'), member('b', B, 'Admin'), member('big', C, 'Admin')]);
    await db.insert(settings).values(ORGS.map((org) => ({ id: `settings_${org}`, orgId: org, extra: {} })));
    await seed([{ id: ID('b1'), name: 'Hidden Co' }, { id: ID('b2'), name: 'Only In B' }], B);
    for (const org of ORGS) invalidateRoster(org);
    bSeeded = await orgRows(B);
});
after(cleanup);

// Two imports of the same names at once: every answer a 201, each name's one account landed, the other's row refused in words.
const oneEach = async (names, at) => {
    const [x, y] = await Promise.all([post(file(names)), post(file([...names].reverse()))]);
    assert.deepEqual([x.status, y.status], [201, 201], `REGRESSION: ${at} — ${x.text.slice(0, 300)} | ${y.text.slice(0, 300)}`);
    assert.equal(x.body.inserted + y.body.inserted, names.length, at);
    const lost = [...x.body.failed, ...y.body.failed];
    assert.deepEqual([lost.length, [...new Set(lost.map((f) => f.code))]], [names.length, ['nameTaken']], `${at}: ${JSON.stringify(lost[0])}`);
    assert.deepEqual((await named(names)).map((r) => r.name).sort(), [...names].sort(), `REGRESSION: ${at} — two accounts of one name`);
};

test('N1 two imports of the same names at once, in opposite orders: one account of each, the loser refused by its row, no deadlock', async () => {
    for (let round = 1; round <= 20; round++) await oneEach(Array.from({ length: 10 }, (_, i) => `Race ${round} ${i}`), `round ${round}`);
    await oneEach(Array.from({ length: 400 }, (_, i) => `Chunk ${i}`), 'a full chunk each way');
});

test('N2 an import beside a create, and beside a rename, of one name: one account of it', async () => {
    for (let round = 1; round <= 10; round++) {
        const made = `Beside ${round}`, taken = `Renamed ${round}`, old = ID(`old${round}`);
        const [i, c] = await Promise.all([post(file([made, `Beside other ${round}`])), post(file([` ${made.toUpperCase()} `])[0])]);
        assert.ok(i.status === 201 && [201, 409].includes(c.status), `${i.text} | ${c.text}`);
        assert.equal(i.body.inserted + (c.status === 201 ? 1 : 0), 2, 'one of the two has it, the other row lands');
        await seed([{ id: old, name: `Old ${round}` }]);
        const [j, p] = await Promise.all([post(file([taken])), ask(accountsFn, ADMIN, 'PUT', { id: old, name: taken })]);
        assert.ok(j.status === 201 && [200, 409].includes(p.status), `${j.text} | ${p.text}`);
        assert.equal((await named([taken])).length, 1, 'REGRESSION: an import and a rename both have the name');
        assert.equal((await orgRows()).filter((r) => r.name.trim().toLowerCase() === made.toLowerCase()).length, 1, 'REGRESSION: an import and a create both have the name');
    }
});

test('N3 an import under an account merged, or moved under another, as it writes: each row stands under a live account that is no site, or the import says so', async () => {
    for (let round = 1; round <= 8; round++) {
        const at = (s) => ID(`${s}${round}`);
        await seed([{ id: at('p'), name: `Parent ${round}` }, { id: at('q'), name: `Kept ${round}` }, { id: at('t'), name: `Top ${round}` }, { id: at('u'), name: `Unit ${round}`, parentAccountId: at('t'), accountTier: 'business_unit' }]);
        const rows = file([`Under ${round} a`, `Under ${round} b`], { parentAccountId: at('p') });
        const other = round % 2 ? ask(mergeFn, ADMIN, 'POST', { entityType: 'account', survivorId: at('q'), archivedId: at('p'), performedBy: 'Impn admin' })
            : ask(accountsFn, ADMIN, 'PUT', { id: at('p'), parentAccountId: at('u') });
        const [i, o] = await Promise.all([post(rows), other]);
        assert.ok([201, 400, 409].includes(i.status) && i.body.error !== 'Internal server error', i.text);
        assert.ok([200, 400, 409].includes(o.status), `REGRESSION: ${o.text}`);
        const all = await orgRows(), byId = new Map(all.map((r) => [r.id, r]));
        const landed = all.filter((r) => rows.some((x) => x.id === r.id));
        assert.equal(landed.length, i.status === 201 ? 2 : 0, `whole or not at all: ${i.text}`);
        for (const r of landed) {
            const parent = byId.get(r.parentAccountId);
            assert.ok(parent && !parent.mergeArchived && parent.accountTier !== 'site', `REGRESSION: ${r.name} stands under ${JSON.stringify(parent)}`);
        }
    }
});

test("N4 a name only another member's account has is refused in words that name nothing, the rest landed; org B's account of a name refuses nothing and is not touched", async () => {
    await seed([{ id: ID('hid'), name: 'Hidden Co', ownerId: U('admin'), accountOwner: 'Impn admin' }]);
    const rows = file(['HIDDEN CO', 'Only In B', 'Rep Lane']);
    const checked = await post(rows, REP, { check: 'owners' });
    assert.deepEqual([checked.status, checked.body], [200, { checked: 3, taken: [{ id: rows[0].id, error: HIDDEN }] }]);
    assert.equal((await named(['Rep Lane'])).length, 0, 'a check writes nothing');
    const r = await post(rows, REP);
    assert.deepEqual([r.status, r.body.inserted, r.body.failed], [201, 2, [{ id: rows[0].id, error: HIDDEN, code: 'nameTaken', field: 'name' }]], r.text);
    for (const bit of ['Hidden Co', ID('hid'), U('admin')]) assert.ok(!r.text.includes(bit), `REGRESSION: a rep told ${bit}`);
    const admin = await post(file(['hidden co']));
    assert.equal(admin.body.failed[0].error, HERE('Hidden Co'), 'an Admin is told which');
    assert.deepEqual((await orgRows(B)).sort((x, y) => x.id.localeCompare(y.id)), bSeeded.sort((x, y) => x.id.localeCompare(y.id)), 'REGRESSION: org B changed');
});

test('N5 the read, the locks and the check agree on a name with outer spaces, an accented letter, an apostrophe or 255 characters', async () => {
    const long = `Long ${'x'.repeat(250)}`;
    for (const name of ['  Café École  ', "O'Brien & Sons “Ltd”", long, 'Back\\slash, "quoted" [{}]']) {
        const first = await post(file([name]));
        assert.deepEqual([first.status, first.body.inserted], [201, 1], first.text);
        const again = await post(file([` ${name.trim()} `.slice(0, 256)]));
        assert.deepEqual([again.body.inserted, again.body.failed[0]?.code], [0, 'nameTaken'], `REGRESSION: a second ${name} — ${again.text}`);
        const [x, y] = await Promise.all([post(file([`Two ${name}`.slice(0, 255)])), post(file([` Two ${name}`.slice(0, 256)]))]);
        assert.deepEqual([x.status, y.status, x.body.inserted + y.body.inserted], [201, 201, 1], `${x.text} | ${y.text}`);
    }
    // Another case of an accented letter is the same name just where Postgres reads it so — the read and the check alike.
    const [{ same }] = (await db.execute(sql`select lower('ÉTÉ CO') = lower('été co') as same`)).rows;
    assert.equal((await post(file(['ÉTÉ CO']))).body.inserted, 1);
    assert.equal((await post(file(['été co']))).body.inserted, same ? 0 : 1);
    const over = await post(file([`${long}xx`]));
    assert.deepEqual([over.body.inserted, over.body.failed[0].field], [0, 'name'], 'one its column cannot hold: said, not cut');
});

test("N6 a backup restore and an Admin's Undo of a delete put an account back beside one of its name", async () => {
    await seed([{ id: ID('pair1'), name: 'Pair Co' }, { id: ID('pair2'), name: 'PAIR CO' }]);
    assert.equal((await ask(accountsFn, ADMIN, 'DELETE', undefined, { id: ID('pair1') })).status, 200);
    const undo = await post({ id: ID('pair1'), name: 'Pair Co', accountTier: 'account', restore: true });
    assert.equal(undo.status, 201, undo.text);
    const back = await ask(backupFn, ADMIN, 'PATCH', { orgId: A, entities: { accounts: [{ id: ID('pair3'), name: 'pair co', accountTier: 'account' }] } });
    assert.equal(back.status, 200, back.text);
    assert.deepEqual((await orgRows()).filter((r) => r.name.toLowerCase() === 'pair co').map((r) => r.id).sort(), ['pair1', 'pair2', 'pair3'].map(ID));
});

test('N7 400 names with one bad row, over an org of 5,000 accounts: 399 land, the names of the rows that landed never held against the rest', async (t) => {
    for (let i = 0; i < 5000; i += 1000) await seed(Array.from({ length: 1000 }, (_, k) => ({ id: ID(`big${i + k}`), name: `Standing ${i + k}` })), C);
    const rows = file(Array.from({ length: 400 }, (_, i) => `Fresh ${i}`));
    const timed = async (what, run) => { const from = performance.now(); const out = await run(); t.diagnostic(`${what}: ${Math.round(performance.now() - from)} ms`); return out; };
    assert.equal((await timed('the read, 400 names over 5,000 accounts', () => accountNameTwins(C, rows))).size, 0);
    await timed('the locks and the check, the same', () => db.batch(accountNamesStill(C, rows)));
    rows[200].id = ID('b1');   // org B's id: in use, though this org's reads never see it
    const r = await timed('the import, its failed chunk halved to the row at fault', () => post(rows, BIG));
    assert.deepEqual([r.status, r.body.inserted, r.body.timedOut, r.body.failed], [201, 399, false, [{ id: ID('b1'), error: 'That id is already in use.' }]], r.text.slice(-400));
    assert.equal((await orgRows(C)).length, 5399);
    assert.deepEqual((await orgRows(B)).find((a) => a.id === ID('b1'))?.name, 'Hidden Co', "org B's row stands");
});

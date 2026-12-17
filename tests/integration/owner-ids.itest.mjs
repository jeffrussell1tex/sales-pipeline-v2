// tests/integration/owner-ids.itest.mjs (state §0.365; guide §18b179 rule 16; Jeff, 13 Dec: Q12 A, Q13 A; 17 Dec: D8, F7(a);
// CRITIQUE graft 6)
// The owner a save names is one ACTIVE member of THIS org — against the real test database and the five real endpoints
// (deals, tasks, leads, contacts, accounts). Proves, for each:
//   BY ID     a member named by their id is written with their own name
//   BY NAME   a member named by a typed name (any case) is written by their id, the name as the roster holds it
//   CREATE    a create naming a member by id or by name is theirs; naming none, the caller's
//   REFUSED   another org's member — by id or by the name only they hold — a deactivated member, an open invitation (and
//             one reactivated before joining), a name nobody holds, an id beside another member's name (stale), and an id
//             named anew beside the name the record holds (a stale copy's, §0.365's review): each a 4xx in words, the field
//             named, nothing written
//   HELD      a deactivated owner's record saves with the name it holds, kept theirs
//   GATE      a Sales Rep hands a deal to nobody but herself and moves no lead
//   ISOLATION both orgs read back: org B's rows untouched by every request above, org A's as the last landed save left them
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
            const userRole = event.headers?.['x-test-role'] || 'Admin';
            const userId = event.headers?.['x-test-user'] || 'clerk_itest_owner_nobody';
            return { userId, orgId, userRole, managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: gate.requireWrite, requireRole: gate.requireRole,
    },
});
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: new Proxy({}, { get: () => () => ({ subject: '', html: '' }) }) },
});
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, {
    namedExports: { dispatchWebhook: async () => {} },
});
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, {
    namedExports: { dispatchAutomations: async () => {} },
});

const FN = {};
for (const f of ['opportunities', 'tasks', 'leads', 'contacts', 'accounts']) FN[f] = (await import(`../../netlify/functions/${f}.mjs`)).handler;
const { db } = await import('../../db/index.js');
const schema = await import('../../db/schema.js');
const { users, auditLog, settings } = schema;
const { eq, and, inArray } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { OWNER_WORDS } = await import('../../src/utils/ownerDecide.js');
const { OWNER_NOT_MEMBER } = await import('../../src/utils/importerOwner.js');

// ORG NAMESPACE: this file owns 'itest_owner_A' and 'itest_owner_B' — read and cleared by exact id, never a pattern.
const A = 'itest_owner_A', B = 'itest_owner_B';
const ORGS = [A, B];
const U = {
    admin: 'usr_itest-owner-admin',   // 'Ada Admin', Admin, signed in
    rep:   'usr_itest-owner-rep',     // 'Rhea Rep', a Sales Rep, signed in
    bob:   'usr_itest-owner-bob',     // 'Bob Owner'
    cat:   'usr_itest-owner-cat',     // 'Cat Owner'
    off:   'usr_itest-owner-off',     // 'Otto Gone', deactivated
    inv:   'usr_itest-owner-inv',     // 'Ivy Invited', an open invitation
    inv2:  'usr_itest-owner-inv2',    // 'Iva Again', reactivated before she joined: active, still an invitation
    beeB:  'usr_itest-owner-bee-b',   // 'Bee Only' — org B's alone
    bobB:  'usr_itest-owner-bob-b',   // 'Bob Owner' in org B: the same name, another org
};
const CLERK = { admin: 'clerk_itest_owner_admin', rep: 'clerk_itest_owner_rep', bob: 'clerk_itest_owner_bob', cat: 'clerk_itest_owner_cat', off: 'clerk_itest_owner_off', beeB: 'clerk_itest_owner_bee_b', bobB: 'clerk_itest_owner_bob_b' };
const ADMIN = { org: A, role: 'Admin', user: CLERK.admin };
const REP = { org: A, role: 'User', user: CLERK.rep };
const NAME_OF = { [U.admin]: 'Ada Admin', [U.rep]: 'Rhea Rep', [U.bob]: 'Bob Owner', [U.cat]: 'Cat Owner', [U.off]: 'Otto Gone', [U.inv]: 'Ivy Invited', [U.inv2]: 'Iva Again', [U.beeB]: 'Bee Only', [U.bobB]: 'Bob Owner' };

// entity → [endpoint, table, the owner name column, a row's own fields]
const ENTITIES = {
    opportunity: ['opportunities', schema.opportunities, 'salesRep', (id) => ({ opportunityName: `Owner ${id}`, pipelineId: 'default', stage: 'Discovery', account: 'Owner Co' })],
    task:        ['tasks',         schema.tasks,         'assignedTo', (id) => ({ title: `Owner ${id}`, status: 'Open' })],
    lead:        ['leads',         schema.leads,         'assignedTo', (id) => ({ firstName: 'Lee', lastName: id, company: 'Owner Co', status: 'New' })],
    contact:     ['contacts',      schema.contacts,      'assignedRep', (id) => ({ firstName: 'Con', lastName: id })],
    account:     ['accounts',      schema.accounts,      'accountOwner', (id) => ({ name: `Owner Acct ${id}` })],
};
const idOf = (entity, org, n) => `${entity.slice(0, 4)}_itest_owner_${org === A ? 'a' : 'b'}_${n}`;

const ev = (who, method, body) => ({
    httpMethod: method,
    headers: { 'x-test-org': who.org, 'x-test-role': who.role, 'x-test-user': who.user, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    queryStringParameters: {},
});
const parse = (r) => ({ status: r.statusCode, body: (() => { try { return JSON.parse(r.body || '{}'); } catch { return {}; } })() });
const call = async (entity, who, method, body) => parse(await FN[ENTITIES[entity][0]](ev(who, method, body)));
const rowOf = async (entity, id) => (await db.select().from(ENTITIES[entity][1]).where(eq(ENTITIES[entity][1].id, id)))[0];
const pairOf = async (entity, id) => { const r = await rowOf(entity, id); return r ? [r.ownerId, r[ENTITIES[entity][2]]] : null; };
const orgRows = async (org) => {
    const out = {};
    for (const [entity, [, table, nameKey]] of Object.entries(ENTITIES)) {
        out[entity] = (await db.select().from(table).where(eq(table.orgId, org))).map((r) => [r.id, r.ownerId, r[nameKey]]).sort((x, y) => x[0].localeCompare(y[0]));
    }
    return out;
};

const cleanup = async () => {
    for (const [, table] of Object.values(ENTITIES)) await db.delete(table).where(inArray(table.orgId, ORGS));
    for (const t of [auditLog, settings, users]) await db.delete(t).where(inArray(t.orgId, ORGS));
};

let orgBBefore;
before(async () => {
    await cleanup();
    const u = (id, org, role, clerk, more = {}) => ({ id, orgId: org, name: NAME_OF[id], email: `${id}@itest-owner.local`, role, clerkUserId: clerk, active: true, profile: { status: 'Active' }, ...more });
    await db.insert(users).values([
        u(U.admin, A, 'Admin', CLERK.admin), u(U.rep, A, 'User', CLERK.rep), u(U.bob, A, 'User', CLERK.bob), u(U.cat, A, 'User', CLERK.cat),
        u(U.off, A, 'User', CLERK.off, { active: false, profile: { status: 'Deactivated' } }),
        u(U.inv, A, 'User', null, { active: false, profile: { status: 'Invited' } }),
        u(U.inv2, A, 'User', null, { active: true, profile: { status: 'Invited' } }),
        u(U.beeB, B, 'User', CLERK.beeB), u(U.bobB, B, 'User', CLERK.bobB),
    ]);
    // Reps see unassigned deals in A (the switch), so a rep may take one (Q13 A).
    await db.insert(settings).values({ id: A, orgId: A, extra: { unassignedDealsVisibleToReps: true } });
    for (const [entity, [, table, nameKey, own]] of Object.entries(ENTITIES)) {
        const r = (org, n, ownerId) => ({ id: idOf(entity, org, n), orgId: org, ...own(idOf(entity, org, n)), ownerId, [nameKey]: ownerId ? NAME_OF[ownerId] : null });
        await db.insert(table).values([
            r(A, 1, U.admin),   // moved by id, then by name
            r(A, 2, U.off),     // a deactivated owner's record
            r(A, 3, U.rep),     // the rep's own
            r(A, 4, null),      // nobody's
            r(B, 1, U.bobB),    // org B's — never touched
        ]);
    }
    invalidateRoster(A); invalidateRoster(B);
    orgBBefore = await orgRows(B);
});
after(cleanup);

for (const entity of Object.keys(ENTITIES)) {
    const nameKey = ENTITIES[entity][2];
    const one = idOf(entity, A, 1);

    test(`${entity} BY ID, BY NAME: the member named is written by id, their name as the roster holds it`, async () => {
        const byId = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.bob });
        assert.equal(byId.status, 200, JSON.stringify(byId.body));
        assert.deepEqual(await pairOf(entity, one), [U.bob, 'Bob Owner']);
        const byName = await call(entity, ADMIN, 'PUT', { id: one, [nameKey]: '  cat OWNER ' });
        assert.equal(byName.status, 200, JSON.stringify(byName.body));
        assert.deepEqual(await pairOf(entity, one), [U.cat, 'Cat Owner']);
        // Both, of one member: taken.
        const both = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.bob, [nameKey]: 'Bob Owner' });
        assert.equal(both.status, 200, JSON.stringify(both.body));
        assert.deepEqual(await pairOf(entity, one), [U.bob, 'Bob Owner']);
    });

    test(`${entity} REFUSED: another org's member, a deactivated one, an invitation, a name nobody holds, a stale pair — in words, nothing written`, async () => {
        const before_ = await pairOf(entity, one);
        const cases = [
            [{ ownerId: U.bobB }, 400, 'notMember', 'ownerId', OWNER_NOT_MEMBER],
            [{ ownerId: U.beeB }, 400, 'notMember', 'ownerId', OWNER_NOT_MEMBER],
            [{ [nameKey]: 'Bee Only' }, 400, 'noOne', nameKey, OWNER_WORDS.noOne('Bee Only', entity)],
            [{ ownerId: U.off }, 400, 'inactive', 'ownerId', OWNER_WORDS.inactive('Otto Gone')],
            [{ [nameKey]: 'otto gone' }, 400, 'inactive', nameKey, OWNER_WORDS.inactive('Otto Gone')],
            [{ ownerId: U.inv }, 400, 'invited', 'ownerId', OWNER_WORDS.invited('Ivy Invited')],
            [{ [nameKey]: 'Iva Again' }, 400, 'invited', nameKey, OWNER_WORDS.invited('Iva Again')],
            [{ [nameKey]: 'Nobody Here' }, 400, 'noOne', nameKey, OWNER_WORDS.noOne('Nobody Here', entity)],
            // An id and a name, both new, of two members (a window loaded before a reassignment): neither written.
            [{ ownerId: U.cat, [nameKey]: 'Rhea Rep' }, 409, 'stale', 'ownerId', OWNER_WORDS.stale],
            // An id named anew beside the name the record holds, of another member (§0.365's review): the name sent back
            // as it was read, the id a copy's from before — never taken for the id alone.
            [{ ownerId: U.cat, [nameKey]: before_[1] }, 409, 'stale', 'ownerId', OWNER_WORDS.stale],
        ];
        assert.equal(before_[1], 'Bob Owner', 'the record held by Bob, as BY ID left it');
        for (const [sent, status, code, field, words] of cases) {
            const x = await call(entity, ADMIN, 'PUT', { id: one, ...sent });
            assert.deepEqual([x.status, x.body.code, x.body.field, x.body.error], [status, code, field, words], `${entity} ${JSON.stringify(sent)}`);
            assert.deepEqual(await pairOf(entity, one), before_, `${entity} ${JSON.stringify(sent)}: nothing written`);
        }
    });

    test(`${entity} CREATE: by id, by name, or the caller's; a create naming another org's member refused`, async () => {
        const own = ENTITIES[entity][3];
        const made = async (n, extra) => call(entity, ADMIN, 'POST', { id: idOf(entity, A, n), ...own(idOf(entity, A, n)), ...extra });
        for (const [n, extra, want] of [[10, { ownerId: U.cat }, [U.cat, 'Cat Owner']], [11, { [nameKey]: 'bob owner' }, [U.bob, 'Bob Owner']], [12, {}, [U.admin, 'Ada Admin']]]) {
            const x = await made(n, extra);
            assert.ok([200, 201].includes(x.status), `${entity} ${n}: ${JSON.stringify(x.body)}`);
            assert.deepEqual(await pairOf(entity, idOf(entity, A, n)), want, `${entity} ${n}`);
        }
        for (const [n, extra, code] of [[13, { ownerId: U.beeB }, 'notMember'], [14, { [nameKey]: 'Bee Only' }, 'noOne'], [15, { ownerId: U.off }, 'inactive']]) {
            const x = await made(n, extra);
            assert.deepEqual([x.status, x.body.code], [400, code], `${entity} ${n}: ${JSON.stringify(x.body)}`);
            assert.equal(await rowOf(entity, idOf(entity, A, n)), undefined, `${entity} ${n}: nothing written`);
        }
    });

    test(`${entity} HELD: a deactivated owner's record saves with the name it holds, still theirs`, async () => {
        const two = idOf(entity, A, 2);
        const x = await call(entity, ADMIN, 'PUT', { id: two, [nameKey]: 'Otto Gone', ownerId: U.off });
        assert.equal(x.status, 200, JSON.stringify(x.body));
        assert.deepEqual(await pairOf(entity, two), [U.off, 'Otto Gone']);
    });
}

test("STALE COPY (§0.365's review): a deal moved to Cat since a window read it as Bob's — the window's old id beside the name the deal holds now is a 409 'stale', the deal unchanged; the same id beside its own member's name lands", async () => {
    const one = idOf('opportunity', A, 1);
    const moved = await call('opportunity', ADMIN, 'PUT', { id: one, salesRep: 'Cat Owner' });   // another window, by name
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const held = await rowOf('opportunity', one);
    assert.deepEqual([held.ownerId, held.salesRep], [U.cat, 'Cat Owner']);
    const stale = await call('opportunity', ADMIN, 'PUT', { id: one, ownerId: U.bob, salesRep: 'Cat Owner', nextSteps: 'from the stale copy' });
    assert.deepEqual([stale.status, stale.body.code, stale.body.field, stale.body.error], [409, 'stale', 'ownerId', OWNER_WORDS.stale], JSON.stringify(stale.body));
    const after_ = await rowOf('opportunity', one);
    assert.deepEqual([after_.ownerId, after_.salesRep, after_.nextSteps], [held.ownerId, held.salesRep, held.nextSteps], 'REGRESSION: the stale copy moved the deal back, or wrote its other fields');
    const both = await call('opportunity', ADMIN, 'PUT', { id: one, ownerId: U.bob, salesRep: 'Bob Owner' });
    assert.equal(both.status, 200, JSON.stringify(both.body));
    assert.deepEqual(await pairOf('opportunity', one), [U.bob, 'Bob Owner']);
});

test('GATE (Q13 A): a Sales Rep hands her deal to nobody else and takes it off nobody; takes an unassigned one; her blank keeps hers', async () => {
    const mine = idOf('opportunity', A, 3), open = idOf('opportunity', A, 4);
    for (const sent of [{ salesRep: 'Bob Owner' }, { ownerId: U.bob }, { ownerId: null }]) {
        const x = await call('opportunity', REP, 'PUT', { id: mine, ...sent });
        assert.deepEqual([x.status, x.body.code], [403, 'ownerGate'], JSON.stringify(sent));
        assert.equal(x.body.error, OWNER_WORDS.dealGate);
        assert.deepEqual(await pairOf('opportunity', mine), [U.rep, 'Rhea Rep']);
    }
    const blank = await call('opportunity', REP, 'PUT', { id: mine, salesRep: '', nextSteps: 'kept hers' });
    assert.equal(blank.status, 200, JSON.stringify(blank.body));
    assert.deepEqual(await pairOf('opportunity', mine), [U.rep, 'Rhea Rep']);
    assert.equal((await rowOf('opportunity', mine)).nextSteps, 'kept hers');
    const take = await call('opportunity', REP, 'PUT', { id: open, ownerId: U.rep });
    assert.equal(take.status, 200, JSON.stringify(take.body));
    assert.deepEqual(await pairOf('opportunity', open), [U.rep, 'Rhea Rep']);
});

test('GATE (§0.58): a Sales Rep moves no lead — not even an unassigned one to herself — and makes none for another', async () => {
    const mine = idOf('lead', A, 3), open = idOf('lead', A, 4);
    const away = await call('lead', REP, 'PUT', { id: mine, ownerId: U.bob });
    assert.deepEqual([away.status, away.body.code, away.body.error], [403, 'ownerGate', OWNER_WORDS.leadReassign]);
    const self = await call('lead', REP, 'PUT', { id: open, assignedTo: 'Rhea Rep' });
    assert.equal(self.status, 403);
    assert.deepEqual(await pairOf('lead', open), [null, null]);
    const other = await call('lead', REP, 'POST', { id: idOf('lead', A, 20), ...ENTITIES.lead[3]('x'), assignedTo: 'Bob Owner' });
    assert.deepEqual([other.status, other.body.code, other.body.error], [403, 'ownerGate', OWNER_WORDS.leadAssign]);
    assert.equal(await rowOf('lead', idOf('lead', A, 20)), undefined);
});

test('ISOLATION: org B reads back as it was seeded; org A holds no owner of org B, and no row of either names a member of the other', async () => {
    assert.deepEqual(await orgRows(B), orgBBefore, 'org B untouched by every request above');
    const a = await orgRows(A);
    const aMembers = new Set([U.admin, U.rep, U.bob, U.cat, U.off, U.inv, U.inv2]);
    for (const [entity, rows] of Object.entries(a)) {
        for (const [id, ownerId] of rows) assert.ok(ownerId === null || aMembers.has(ownerId), `${entity} ${id}: owner ${ownerId} is org A's`);
        assert.ok(rows.every(([, ownerId]) => ownerId !== U.inv && ownerId !== U.inv2), `${entity}: no invitation owns a record`);
    }
    // The members' own rows: nothing in either org was written by a refusal (B's two as seeded).
    const bUsers = await db.select().from(users).where(and(eq(users.orgId, B), inArray(users.id, [U.beeB, U.bobB])));
    assert.deepEqual(bUsers.map((r) => [r.id, r.name, r.active]).sort(), [[U.beeB, 'Bee Only', true], [U.bobB, 'Bob Owner', true]].sort());
});

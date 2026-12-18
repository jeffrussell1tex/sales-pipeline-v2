// tests/integration/owner-picks.itest.mjs (state §0.366, B12c-f; Jeff, 17 Dec: Q1 "Keep edits, name owner", Q2 "Check whole
// file"; CRITIQUE §6, §7)
// The owner pickers by id — against the real test database and the real endpoints (deals, tasks, leads, contacts). Proves:
//   BY ID      a member picked by id is written by id, their name as the roster holds it — the window's from as stored
//   NAMESAKES  two members of one name: the one picked by id is written, never refused as ambiguous, never the other
//   FROM       a pick from an owner the record no longer has is a 409 `stale` naming who has it now (`current`), the
//              moved words, nothing written; the next pick from that owner lands; a pick of the owner it has is no move
//   REP        a Sales Rep's stale pick of another's record is the ownership refusal — never handed `current`
//   CHECK      the deals import's ?check=true answers what the bulk write answers for each refusing file, writes nothing
//              when it passes, and a single body is no check (400, nothing written)
//   ISOLATION  org B's member id as the from refuses only a move; org B's id picked is no member here; `current` never
//              names org B; org B reads back as seeded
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
            const userId = event.headers?.['x-test-user'] || 'clerk_itest_picks_nobody';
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
for (const f of ['opportunities', 'tasks', 'leads', 'contacts']) FN[f] = (await import(`../../netlify/functions/${f}.mjs`)).handler;
const { CHECK_LIST_WORDS } = await import('../../netlify/functions/opportunities.mjs');
const { db } = await import('../../db/index.js');
const schema = await import('../../db/schema.js');
const { users, auditLog, settings } = schema;
const { eq, inArray } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { OWNER_WORDS } = await import('../../src/utils/ownerDecide.js');
const { OWNER_NOT_MEMBER } = await import('../../src/utils/importerOwner.js');

// ORG NAMESPACE: this file owns 'itest_picks_A' and 'itest_picks_B' — read and cleared by exact id, never a pattern.
const A = 'itest_picks_A', B = 'itest_picks_B';
const ORGS = [A, B];
const U = {
    admin: 'usr_itest-picks-admin',   // 'Ada Admin', Admin, signed in
    rep:   'usr_itest-picks-rep',     // 'Rhea Rep', a Sales Rep, signed in
    bob:   'usr_itest-picks-bob',     // 'Bob Owner'
    cat:   'usr_itest-picks-cat',     // 'Cat Owner'
    sam1:  'usr_itest-picks-sam1',    // 'Sam Same' — two members of one name
    sam2:  'usr_itest-picks-sam2',    // 'Sam Same'
    off:   'usr_itest-picks-off',     // 'Otto Gone', deactivated
    bobB:  'usr_itest-picks-bob-b',   // 'Bob Owner' in org B: the same name, another org
};
const CLERK = { admin: 'clerk_itest_picks_admin', rep: 'clerk_itest_picks_rep', bob: 'clerk_itest_picks_bob', cat: 'clerk_itest_picks_cat', sam1: 'clerk_itest_picks_sam1', sam2: 'clerk_itest_picks_sam2', off: 'clerk_itest_picks_off', bobB: 'clerk_itest_picks_bob_b' };
const ADMIN = { org: A, role: 'Admin', user: CLERK.admin };
const MANAGER = { org: A, role: 'Manager', user: CLERK.admin };
const REP = { org: A, role: 'User', user: CLERK.rep };
const NAME_OF = { [U.admin]: 'Ada Admin', [U.rep]: 'Rhea Rep', [U.bob]: 'Bob Owner', [U.cat]: 'Cat Owner', [U.sam1]: 'Sam Same', [U.sam2]: 'Sam Same', [U.off]: 'Otto Gone', [U.bobB]: 'Bob Owner' };

// entity → [endpoint, table, the owner name column, a row's own fields]
const ENTITIES = {
    opportunity: ['opportunities', schema.opportunities, 'salesRep', (id) => ({ opportunityName: `Picks ${id}`, pipelineId: 'default', stage: 'Discovery', account: 'Picks Co' })],
    task:        ['tasks',         schema.tasks,         'assignedTo', (id) => ({ title: `Picks ${id}`, status: 'Open' })],
    lead:        ['leads',         schema.leads,         'assignedTo', (id) => ({ firstName: 'Lee', lastName: id, company: 'Picks Co', status: 'New' })],
    contact:     ['contacts',      schema.contacts,      'assignedRep', (id) => ({ firstName: 'Con', lastName: id })],
};
const idOf = (entity, org, n) => `${entity.slice(0, 4)}_itest_picks_${org === A ? 'a' : 'b'}_${n}`;

const ev = (who, method, body, qs = {}) => ({
    httpMethod: method,
    headers: { 'x-test-org': who.org, 'x-test-role': who.role, 'x-test-user': who.user, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    queryStringParameters: qs,
});
const parse = (r) => ({ status: r.statusCode, body: (() => { try { return JSON.parse(r.body || '{}'); } catch { return {}; } })() });
const call = async (entity, who, method, body, qs) => parse(await FN[ENTITIES[entity][0]](ev(who, method, body, qs)));
const rowOf = async (entity, id) => (await db.select().from(ENTITIES[entity][1]).where(eq(ENTITIES[entity][1].id, id)))[0];
const pairOf = async (entity, id) => { const r = await rowOf(entity, id); return r ? [r.ownerId, r[ENTITIES[entity][2]]] : null; };
// A record as stored, all of it but the clock a write moves — what "nothing written" is held to.
const asStored = async (entity, id) => { const r = await rowOf(entity, id); if (!r) return null; const { updatedAt, ...rest } = r; return JSON.stringify(rest); };
const orgRows = async (org) => {
    const out = {};
    for (const [entity, [, table]] of Object.entries(ENTITIES)) {
        out[entity] = (await db.select().from(table).where(eq(table.orgId, org))).map((r) => JSON.stringify(r)).sort();
    }
    return out;
};
const setOwner = async (entity, id, ownerId) => {
    const [, table, nameKey] = ENTITIES[entity];
    await db.update(table).set({ ownerId, [nameKey]: ownerId ? NAME_OF[ownerId] : null }).where(eq(table.id, id));
};

const cleanup = async () => {
    for (const [, table] of Object.values(ENTITIES)) await db.delete(table).where(inArray(table.orgId, ORGS));
    for (const t of [auditLog, settings, users]) await db.delete(t).where(inArray(t.orgId, ORGS));
};

let orgBBefore;
before(async () => {
    await cleanup();
    const u = (id, org, role, clerk, more = {}) => ({ id, orgId: org, name: NAME_OF[id], email: `${id}@itest-picks.local`, role, clerkUserId: clerk, active: true, profile: { status: 'Active' }, ...more });
    await db.insert(users).values([
        u(U.admin, A, 'Admin', CLERK.admin), u(U.rep, A, 'User', CLERK.rep), u(U.bob, A, 'User', CLERK.bob), u(U.cat, A, 'User', CLERK.cat),
        u(U.sam1, A, 'User', CLERK.sam1), u(U.sam2, A, 'User', CLERK.sam2),
        u(U.off, A, 'User', CLERK.off, { active: false, profile: { status: 'Deactivated' } }),
        u(U.bobB, B, 'User', CLERK.bobB),
    ]);
    for (const [entity, [, table, nameKey, own]] of Object.entries(ENTITIES)) {
        const r = (org, n, ownerId) => ({ id: idOf(entity, org, n), orgId: org, ...own(idOf(entity, org, n)), ownerId, [nameKey]: ownerId ? NAME_OF[ownerId] : null });
        await db.insert(table).values([
            r(A, 1, U.bob),     // picked by id, then from a stale owner
            r(A, 2, U.bob),     // the namesakes
            r(A, 3, U.cat),     // another's, for the rep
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

    test(`${entity} BY ID: a pick from the owner the record has is written by id, the member's name as the roster holds it`, async () => {
        await setOwner(entity, one, U.bob);
        const x = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.cat, fromOwnerId: U.bob });
        assert.equal(x.status, 200, JSON.stringify(x.body));
        assert.deepEqual(await pairOf(entity, one), [U.cat, 'Cat Owner']);
        // A clear from the owner it has.
        const clear = await call(entity, ADMIN, 'PUT', { id: one, ownerId: null, fromOwnerId: U.cat });
        assert.equal(clear.status, 200, JSON.stringify(clear.body));
        assert.deepEqual(await pairOf(entity, one), [null, null]);
        // A pick from none, as a window opened on nobody's record sends it.
        const fromNone = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.bob, fromOwnerId: null });
        assert.equal(fromNone.status, 200, JSON.stringify(fromNone.body));
        assert.deepEqual(await pairOf(entity, one), [U.bob, 'Bob Owner']);
    });

    test(`${entity} NAMESAKES: of two members named alike, the one picked by id is written — never refused as ambiguous`, async () => {
        const two = idOf(entity, A, 2);
        await setOwner(entity, two, U.bob);
        for (const pick of [U.sam2, U.sam1]) {
            const from = (await pairOf(entity, two))[0];
            const x = await call(entity, ADMIN, 'PUT', { id: two, ownerId: pick, fromOwnerId: from });
            assert.equal(x.status, 200, JSON.stringify(x.body));
            assert.deepEqual(await pairOf(entity, two), [pick, 'Sam Same'], `REGRESSION: ${pick} picked, another written`);
        }
        // The typed name alone is still two members: refused, as §0.365 left it.
        const typed = await call(entity, ADMIN, 'PUT', { id: two, [nameKey]: 'Bob Owner', fromOwnerId: U.sam1 });
        assert.equal(typed.status, 200, `a name one member holds: ${JSON.stringify(typed.body)}`);
        const both = await call(entity, ADMIN, 'PUT', { id: two, [nameKey]: 'Sam Same' });
        assert.deepEqual([both.status, both.body.code], [409, 'ambiguous'], JSON.stringify(both.body));
    });

    test(`${entity} FROM (Q1): a pick from an owner the record no longer has is a 409 'stale' naming who has it now — nothing written; the next pick from that owner lands`, async () => {
        await setOwner(entity, one, U.cat);   // moved to Cat since a window read it as Bob's
        const held = await asStored(entity, one);
        for (const who of [ADMIN, MANAGER]) {
            for (const sent of [{ ownerId: U.sam1, fromOwnerId: U.bob }, { ownerId: null, fromOwnerId: U.bob }, { ownerId: U.sam1, fromOwnerId: null }]) {
                const x = await call(entity, who, 'PUT', { id: one, ...sent, ...(entity === 'task' ? { title: 'from the stale window' } : { notes: 'from the stale window' }) });
                assert.deepEqual([x.status, x.body.code, x.body.field], [409, 'stale', 'ownerId'], `${who.role} ${JSON.stringify(sent)}: ${JSON.stringify(x.body)}`);
                assert.equal(x.body.error, OWNER_WORDS.moved(entity, 'Cat Owner'));
                assert.deepEqual(x.body.current, { ownerId: U.cat, name: 'Cat Owner' }, 'who has it now');
                assert.equal(await asStored(entity, one), held, `REGRESSION: the stale pick wrote — ${JSON.stringify(sent)}`);
            }
        }
        // No move: the owner it has, from any — taken, never refused.
        const same = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.cat, fromOwnerId: U.bob });
        assert.equal(same.status, 200, JSON.stringify(same.body));
        // Nobody's now: `current` names none.
        await setOwner(entity, one, null);
        const none = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.sam1, fromOwnerId: U.cat });
        assert.deepEqual([none.status, none.body.current], [409, { ownerId: null, name: null }], JSON.stringify(none.body));
        // G1: the window adopts `current` and sends it as its from — the pick lands.
        const adopted = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.sam1, fromOwnerId: none.body.current.ownerId });
        assert.equal(adopted.status, 200, JSON.stringify(adopted.body));
        assert.deepEqual(await pairOf(entity, one), [U.sam1, 'Sam Same']);
    });

    test(`${entity} REP: a Sales Rep's stale pick of another's record is refused as not hers — never handed who has it`, async () => {
        const three = idOf(entity, A, 3);
        const held = await asStored(entity, three);
        const x = await call(entity, REP, 'PUT', { id: three, ownerId: U.rep, fromOwnerId: null });
        assert.equal(x.status, 403, JSON.stringify(x.body));
        assert.equal('current' in x.body, false, 'REGRESSION: a rep told who owns another\'s record');
        assert.equal(await asStored(entity, three), held);
    });

    test(`${entity} ISOLATION (§7): org B's member id as the from refuses only a move; org B's id picked is no member here; current never org B's`, async () => {
        await setOwner(entity, one, U.bob);
        const held = await asStored(entity, one);
        const move = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.cat, fromOwnerId: U.bobB });
        assert.deepEqual([move.status, move.body.code, move.body.current], [409, 'stale', { ownerId: U.bob, name: 'Bob Owner' }], JSON.stringify(move.body));
        assert.equal(await asStored(entity, one), held);
        const stay = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.bob, fromOwnerId: U.bobB });
        assert.equal(stay.status, 200, `no move: ${JSON.stringify(stay.body)}`);
        const foreign = await call(entity, ADMIN, 'PUT', { id: one, ownerId: U.bobB, fromOwnerId: U.bob });
        assert.deepEqual([foreign.status, foreign.body.code, foreign.body.error], [400, 'notMember', OWNER_NOT_MEMBER], JSON.stringify(foreign.body));
        assert.deepEqual(await pairOf(entity, one), [U.bob, 'Bob Owner']);
        // Org B's record, picked from org A: no record here.
        const theirs = await call(entity, ADMIN, 'PUT', { id: idOf(entity, B, 1), ownerId: U.cat, fromOwnerId: U.bobB });
        assert.ok(theirs.status >= 400 && theirs.status < 500 && !('current' in theirs.body), JSON.stringify(theirs.body));
    });
}

// ── the deals import's check (Q2 "Check whole file") ─────────────────────────────────────────────────────────────────

const dealRows = async () => (await db.select().from(schema.opportunities).where(eq(schema.opportunities.orgId, A))).map((r) => JSON.stringify(r)).sort();
const sameAnswer = (check, write, label) => {
    const strip = ({ requestId, ...rest }) => rest;
    assert.deepEqual([check.status, strip(check.body)], [write.status, strip(write.body)], `${label}: the check answers what the write answers`);
};

test('CHECK: for each refusing file, the check answers what the write answers — the overwrites (PUT) and the new deals (POST) — and neither writes', async () => {
    const one = idOf('opportunity', A, 1), four = idOf('opportunity', A, 4);
    await setOwner('opportunity', one, U.bob);
    const overwrites = [
        ['a deactivated member named', [{ id: one, nextSteps: 'x' }, { id: four, salesRep: 'Otto Gone' }]],
        ['a name nobody holds', [{ id: one, salesRep: 'Nobody Here' }]],
        ['two members of one name', [{ id: one, salesRep: 'Sam Same' }]],
        ['a stage the org has not', [{ id: one, stage: 'No Such Stage' }]],
        ['a probability over 100', [{ id: one, probability: 140 }]],
        ['another org\'s member by id', [{ id: one, ownerId: U.bobB }]],
        // The link checks (the review of §0.366): an account no org here holds, org B's contact, a pipeline the org has not.
        ['an account of no record here', [{ id: one, accountId: 'acc_itest_picks_none' }]],
        ['org B\'s contact', [{ id: one, contactIds: [idOf('contact', B, 1)] }]],
        ['a pipeline the org has not', [{ id: one, pipelineId: 'pl_itest_picks_none' }]],
    ];
    for (const [label, rows] of overwrites) {
        const before_ = await dealRows();
        const check = await call('opportunity', ADMIN, 'PUT', rows, { check: 'true' });
        assert.ok(check.status >= 400 && check.status < 500, `${label}: ${JSON.stringify(check.body)}`);
        assert.deepEqual(await dealRows(), before_, `${label}: the check wrote nothing`);
        const write = await call('opportunity', ADMIN, 'PUT', rows);
        sameAnswer(check, write, label);
        assert.deepEqual(await dealRows(), before_, `${label}: the refused write wrote nothing`);
    }
    // A rep's file handing a deal on: the same refusal (dgrows) from the check as from the write.
    await setOwner('opportunity', four, U.rep);
    const repRows = [{ id: four, salesRep: 'Bob Owner' }];
    sameAnswer(await call('opportunity', REP, 'PUT', repRows, { check: 'true' }), await call('opportunity', REP, 'PUT', repRows), 'a rep handing her deal on');
    const made = (n, more = {}) => ({ id: idOf('opportunity', A, n), opportunityName: `Picks new ${n}`, pipelineId: 'default', stage: 'Discovery', ...more });
    // The bulk create's owner rule is the single saves' since §0.369 (ownersDecided, create: true; it was §0.216's importerOwners,
    // where a name was not asked): a deactivated member and a name two members hold are refused too.
    for (const [label, rows] of [['a probability over 100', [made(30), made(31, { probability: 140 })]], ['a stage the org has not', [made(32, { stage: 'No Such Stage' })]], ['another org\'s member by id', [made(33, { ownerId: U.bobB })]],
        ['a deactivated member by name (§0.369)', [made(37, { salesRep: 'Otto Gone' })]], ['a name two members hold (§0.369)', [made(38, { salesRep: 'Sam Same' })]],
        ['an account of no record here', [made(34, { accountId: 'acc_itest_picks_none' })]], ['org B\'s contact', [made(35, { contactIds: [idOf('contact', B, 1)] })]],
        ['a pipeline the org has not', [made(36, { pipelineId: 'pl_itest_picks_none' })]]]) {
        const before_ = await dealRows();
        const check = await call('opportunity', ADMIN, 'POST', rows, { check: 'true' });
        assert.ok(check.status >= 400 && check.status < 500, `${label}: ${JSON.stringify(check.body)}`);
        assert.deepEqual(await dealRows(), before_, `${label}: the check wrote nothing`);
        const write = await call('opportunity', ADMIN, 'POST', rows);
        sameAnswer(check, write, `new deals, ${label}`);
        assert.deepEqual(await dealRows(), before_, `${label}: the refused write wrote nothing`);
    }
});

test('CHECK: a file that would be taken is answered { checked } and nothing is written; its write then lands — and one body is no check', async () => {
    const one = idOf('opportunity', A, 1);
    await setOwner('opportunity', one, U.bob);
    const before_ = await dealRows();
    const put = await call('opportunity', ADMIN, 'PUT', [{ id: one, nextSteps: 'checked first', ownerId: U.cat }], { check: 'true' });
    assert.deepEqual([put.status, put.body], [200, { checked: 1 }]);
    const post = await call('opportunity', ADMIN, 'POST', [{ id: idOf('opportunity', A, 40), opportunityName: 'Checked new', pipelineId: 'default', stage: 'Discovery', ownerId: U.cat }], { check: 'true' });
    assert.deepEqual([post.status, post.body], [200, { checked: 1 }]);
    assert.deepEqual(await dealRows(), before_, 'REGRESSION: a passing check wrote');
    // The writes the check asked.
    assert.equal((await call('opportunity', ADMIN, 'PUT', [{ id: one, nextSteps: 'checked first', ownerId: U.cat }])).status, 200);
    assert.deepEqual(await pairOf('opportunity', one), [U.cat, 'Cat Owner']);
    assert.equal((await call('opportunity', ADMIN, 'POST', [{ id: idOf('opportunity', A, 40), opportunityName: 'Checked new', pipelineId: 'default', stage: 'Discovery', ownerId: U.cat }])).status, 201);
    assert.deepEqual(await pairOf('opportunity', idOf('opportunity', A, 40)), [U.cat, 'Cat Owner']);
    // An empty file: nothing to check.
    assert.deepEqual(await call('opportunity', ADMIN, 'PUT', [], { check: 'true' }), { status: 200, body: { checked: 0 } });
    // One body (A5): a 400 in words, nothing written — never the single save.
    const held = await asStored('opportunity', one);
    for (const method of ['PUT', 'POST']) {
        const body = method === 'PUT' ? { id: one, nextSteps: 'a single body' } : { id: idOf('opportunity', A, 41), opportunityName: 'Single', pipelineId: 'default', stage: 'Discovery' };
        const x = await call('opportunity', ADMIN, method, body, { check: 'true' });
        assert.deepEqual([x.status, x.body.error], [400, CHECK_LIST_WORDS], `${method}: ${JSON.stringify(x.body)}`);
    }
    assert.equal(await asStored('opportunity', one), held, 'REGRESSION: a single-body check wrote');
    assert.equal(await rowOf('opportunity', idOf('opportunity', A, 41)), undefined, 'REGRESSION: a single-body check made a deal');
});

test('ISOLATION: org B reads back as it was seeded; org A holds no owner of org B', async () => {
    assert.deepEqual(await orgRows(B), orgBBefore, 'org B untouched by every request above');
    const aMembers = new Set([U.admin, U.rep, U.bob, U.cat, U.sam1, U.sam2, U.off]);
    for (const [entity, [, table]] of Object.entries(ENTITIES)) {
        for (const r of await db.select().from(table).where(eq(table.orgId, A))) assert.ok(r.ownerId === null || aMembers.has(r.ownerId), `${entity} ${r.id}: owner ${r.ownerId} is org A's`);
    }
});

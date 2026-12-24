// tests/integration/import-owners.itest.mjs (state §0.369; PLAN step 31; Jeff, 18 Dec: "All four imports (Recommended)",
// "Refuse whole file (Recommended)", "As creating one (Recommended)", "Pick on the import (Recommended)")
// The four bulk POST imports and an activity's owner — against the real test database and the real endpoints. Proves:
//   WHOLE      a file naming a deactivated member, an invitation, a name no member holds or org B's member refuses the
//              whole request, each row named, nothing written; its check (?check=true deals/leads, ?check=owners
//              contacts/accounts) answers the same, writing nothing; a check that passes counts the rows
//   REP        a Sales Rep's deals and leads rows name only herself — another refused whole; Unassigned refused on the
//              deals, contacts and accounts imports alike; her contacts may name another member, by the single save's
//              rule; her account blank hers
//   BLANK      a deal's, a contact's or an account's blank the importer's by id, a member chosen by id, or none where the
//              row asks (an Admin's or a Manager's — "Rows with no … go to:"); a lead's an Admin's none, a rep's hers; a
//              row asking nothing a contact's the importer's, an account's an Admin's none
//   ACTIVITY   a create is the caller's by id, her roster name, never the body's text; another member named a 400; an edit
//              never moves it; an Undo keeps the stored owner by id in this org, org B's id none
//   ISOLATION  org B's rows read back as seeded; nothing the imports made lands in org B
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
            const userId = event.headers?.['x-test-user'] || 'clerk_itest_impown_nobody';
            return { userId, orgId, userRole, managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: gate.requireWrite, requireRole: gate.requireRole,
    },
});
// No outbound email, text, webhook or automation.
const anyTemplate = new Proxy({}, { get: () => () => ({ subject: '', html: '', text: '' }) });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: anyTemplate },
});
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, {
    namedExports: { sendSms: async () => ({ success: true }), smsTemplates: anyTemplate, normalizePhone: (p) => p },
});
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, {
    namedExports: { dispatchWebhook: async () => {} },
});
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, {
    namedExports: { dispatchAutomations: async () => {} },
});

const FN = {};
for (const f of ['opportunities', 'leads', 'contacts', 'accounts', 'activities']) FN[f] = (await import(`../../netlify/functions/${f}.mjs`)).handler;
const { db } = await import('../../db/index.js');
const schema = await import('../../db/schema.js');
const { users, auditLog, settings, opportunities, leads, contacts, accounts, activities } = schema;
const { eq, inArray } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { ACTIVITY_OWNER_WORDS } = await import('../../src/utils/activityOwner.js');

// ORG NAMESPACE: this file owns 'itest_impown_A' and 'itest_impown_B' — read and cleared by exact org id, never a pattern.
const A = 'itest_impown_A', B = 'itest_impown_B';
const ORGS = [A, B];
const ID = (s) => `itest_impown_${s}`;
const U = {
    admin: 'usr_itest-impown-admin',   // 'Ada Admin', Admin, signed in
    rep:   'usr_itest-impown-rep',     // 'Rhea Rep', a Sales Rep, signed in
    bob:   'usr_itest-impown-bob',     // 'Bob Owner'
    off:   'usr_itest-impown-off',     // 'Otto Gone', deactivated
    inv:   'usr_itest-impown-inv',     // 'Ivy Asked', invited, not joined
    bobB:  'usr_itest-impown-bob-b',   // 'Bob Owner' in org B
};
const CLERK = { admin: 'clerk_itest_impown_admin', rep: 'clerk_itest_impown_rep', bob: 'clerk_itest_impown_bob', off: 'clerk_itest_impown_off', bobB: 'clerk_itest_impown_bob_b' };
const NAME_OF = { [U.admin]: 'Ada Admin', [U.rep]: 'Rhea Rep', [U.bob]: 'Bob Owner', [U.off]: 'Otto Gone', [U.inv]: 'Ivy Asked', [U.bobB]: 'Bob Owner' };
const ADMIN = { org: A, role: 'Admin', user: CLERK.admin };
const MANAGER = { org: A, role: 'Manager', user: CLERK.admin };
const REP = { org: A, role: 'User', user: CLERK.rep };

// endpoint → [table, the owner name column, a row's own fields, the check it takes]
const IMPORTS = {
    opportunities: [opportunities, 'salesRep', (id) => ({ opportunityName: `Imp ${id}`, pipelineId: 'default', stage: 'Discovery' }), 'true'],
    leads:         [leads, 'assignedTo', (id) => ({ firstName: 'Lee', lastName: id, company: 'Imp Co', status: 'New' }), 'true'],
    contacts:      [contacts, 'assignedRep', (id) => ({ firstName: 'Con', lastName: id }), 'owners'],
    accounts:      [accounts, 'accountOwner', (id) => ({ name: `Imp Acct ${id}` }), 'owners'],
};
const TABLES = [opportunities, leads, contacts, accounts, activities];

const ev = (who, method, body, qs = {}) => ({
    httpMethod: method,
    headers: { 'x-test-org': who.org, 'x-test-role': who.role, 'x-test-user': who.user, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    queryStringParameters: qs,
});
const parse = (r) => ({ status: r.statusCode, body: (() => { try { return JSON.parse(r.body || '{}'); } catch { return {}; } })() });
const call = async (f, who, method, body, qs) => parse(await FN[f](ev(who, method, body, qs)));
const rowOf = async (table, id) => (await db.select().from(table).where(eq(table.id, id)))[0];
const orgRows = async (org) => {
    const out = [];
    for (const t of TABLES) out.push(...(await db.select().from(t).where(eq(t.orgId, org))).map((r) => JSON.stringify(r)));
    return out.sort();
};
let seq = 0;
const fresh = (f) => ID(`${f.slice(0, 4)}_${++seq}`);
const rowsOf = (f, specs) => specs.map((more) => ({ id: fresh(f), ...IMPORTS[f][2](String(seq)), ...more }));

const cleanup = async () => {
    for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS));
    for (const t of [auditLog, settings, users]) await db.delete(t).where(inArray(t.orgId, ORGS));
};

let orgBBefore;
before(async () => {
    await cleanup();
    const u = (id, org, role, clerk, more = {}) => ({ id, orgId: org, name: NAME_OF[id], email: `${id}@itest-impown.local`, role, clerkUserId: clerk, active: true, profile: { status: 'Active' }, ...more });
    await db.insert(users).values([
        u(U.admin, A, 'Admin', CLERK.admin), u(U.rep, A, 'User', CLERK.rep), u(U.bob, A, 'User', CLERK.bob),
        u(U.off, A, 'User', CLERK.off, { active: false, profile: { status: 'Deactivated' } }),
        u(U.inv, A, 'User', null, { active: false, profile: { status: 'Invited' } }),
        u(U.bobB, B, 'User', CLERK.bobB),
    ]);
    // Org B's own rows: never touched.
    for (const [f, [table, nameKey, own]] of Object.entries(IMPORTS)) await db.insert(table).values({ id: ID(`b_${f}`), orgId: B, ...own('b'), ownerId: U.bobB, [nameKey]: 'Bob Owner' });
    await db.insert(activities).values({ id: ID('b_act'), orgId: B, type: 'Call', date: '2026-12-01', subject: 'B call', ownerId: U.bobB, author: 'Bob Owner' });
    invalidateRoster(A); invalidateRoster(B);
    orgBBefore = await orgRows(B);
});
after(cleanup);

const isOk = (r) => r.status === 200 || r.status === 201;

for (const [f, [table, nameKey, , check]] of Object.entries(IMPORTS)) {
    test(`${f} WHOLE: a file naming anyone who cannot own records is refused whole, each row named, nothing written — its check answers the same; a check that passes writes nothing`, async () => {
        for (const [bad, code, status] of [[{ [nameKey]: 'Otto Gone' }, 'inactive', 400], [{ ownerId: U.inv }, 'invited', 400], [{ [nameKey]: 'Nobody Here' }, 'noOne', 400],
            [{ ownerId: U.bobB }, 'notMember', 400], [{ ownerId: 'usr_itest-impown-nobody' }, 'notMember', 400]]) {
            const rows = rowsOf(f, [{}, bad, { ownerId: U.bob }]);
            const before_ = await orgRows(A);
            const checked = await call(f, ADMIN, 'POST', rows, { check });
            const written = await call(f, ADMIN, 'POST', rows);
            for (const [label, r] of [['check', checked], ['write', written]]) {
                assert.deepEqual([r.status, r.body.code, r.body.ids], [status, code, [rows[1].id]], `${f} ${label} ${JSON.stringify(bad)}: ${JSON.stringify(r.body)}`);
                assert.ok(typeof r.body.error === 'string' && r.body.error.includes('Nothing was saved.') && !/@/.test(r.body.error), `${f} ${label}: in words — ${r.body.error}`);
            }
            assert.deepEqual(await orgRows(A), before_, `REGRESSION: ${f} ${JSON.stringify(bad)} wrote a row`);
        }
        const rows = rowsOf(f, [{}, { ownerId: U.bob }, { [nameKey]: 'bob owner' }]);
        const before_ = await orgRows(A);
        assert.deepEqual(await call(f, ADMIN, 'POST', rows, { check }), { status: 200, body: { checked: 3, ...(f === 'accounts' ? { taken: [] } : {}) } });
        assert.deepEqual(await orgRows(A), before_, 'a passing check wrote nothing');
        const landed = await call(f, ADMIN, 'POST', rows);
        assert.ok(isOk(landed), JSON.stringify(landed.body));
        for (const r of rows.slice(1)) {
            const stored = await rowOf(table, r.id);
            assert.deepEqual([stored.ownerId, stored[nameKey]], [U.bob, 'Bob Owner'], `${f}: by id or by name, the roster's name beside it`);
        }
    });
}

test('BLANK: a deal\'s, a contact\'s or an account\'s blank goes where the import says — the importer by id, a member by id, or none (an Admin\'s or a Manager\'s); a lead\'s an Admin\'s none; a row asking nothing a contact\'s the importer\'s, an account\'s none', async () => {
    for (const who of [ADMIN, MANAGER]) {
        for (const f of ['opportunities', 'contacts', 'accounts']) {
            const [table, nameKey] = IMPORTS[f];
            const [mine, none, bob] = rowsOf(f, [{ ownerId: U.admin }, { ownerId: null }, { ownerId: U.bob }]);
            assert.ok(isOk(await call(f, who, 'POST', [mine, none, bob])), f);
            const m = await rowOf(table, mine.id), n = await rowOf(table, none.id), b = await rowOf(table, bob.id);
            assert.deepEqual([m.ownerId, m[nameKey]], [U.admin, 'Ada Admin'], `${f} ${who.role}: Me, by id`);
            assert.deepEqual([n.ownerId, n[nameKey] ?? null], [null, null], `${f} ${who.role}: Unassigned`);
            assert.deepEqual([b.ownerId, b[nameKey]], [U.bob, 'Bob Owner'], `${f} ${who.role}: a member chosen, by id`);
        }
        const [mine] = rowsOf('opportunities', [{}]);
        assert.ok(isOk(await call('opportunities', who, 'POST', [mine])));
        assert.deepEqual([(await rowOf(opportunities, mine.id)).ownerId, (await rowOf(opportunities, mine.id)).salesRep], [U.admin, 'Ada Admin'], `${who.role}: asking nothing, the importer's`);
    }
    const [lead] = rowsOf('leads', [{}]);
    assert.ok(isOk(await call('leads', ADMIN, 'POST', [lead])));
    assert.deepEqual([(await rowOf(leads, lead.id)).ownerId, (await rowOf(leads, lead.id)).assignedTo ?? null], [null, null], 'the unassigned pool');
    const [con] = rowsOf('contacts', [{}]);
    assert.ok(isOk(await call('contacts', ADMIN, 'POST', [con])));
    assert.deepEqual([(await rowOf(contacts, con.id)).ownerId, (await rowOf(contacts, con.id)).assignedRep], [U.admin, 'Ada Admin'], 'REVERSED §0.369: the importer\'s by id even with no id sent');
    const [acct] = rowsOf('accounts', [{}]);
    assert.ok(isOk(await call('accounts', ADMIN, 'POST', [acct])));
    assert.equal((await rowOf(accounts, acct.id)).ownerId, null, 'asking nothing: an Admin\'s none, as before §0.369');
});

test('REP: a Sales Rep\'s deals and leads name only herself — another member refused whole, Unassigned refused, her blank hers; her contacts may name another member', async () => {
    for (const f of ['opportunities', 'leads']) {
        const nameKey = IMPORTS[f][1];
        const rows = rowsOf(f, [{}, { [nameKey]: 'Bob Owner' }]);
        const before_ = await orgRows(A);
        for (const qs of [{ check: 'true' }, {}]) {
            const r = await call(f, REP, 'POST', rows, qs);
            assert.deepEqual([r.status, r.body.code, r.body.ids], [403, 'ownerGate', [rows[1].id]], `${f} ${JSON.stringify(qs)}: ${JSON.stringify(r.body)}`);
        }
        assert.deepEqual(await orgRows(A), before_, `REGRESSION: ${f} a rep's row naming another wrote`);
        const own = rowsOf(f, [{}, { ownerId: U.rep }]);
        assert.ok(isOk(await call(f, REP, 'POST', own)));
        for (const r of own) assert.deepEqual([(await rowOf(IMPORTS[f][0], r.id)).ownerId, (await rowOf(IMPORTS[f][0], r.id))[nameKey]], [U.rep, 'Rhea Rep'], `${f}: hers`);
    }
    for (const f of ['opportunities', 'contacts', 'accounts']) {
        const [ok, none] = rowsOf(f, [{ ownerId: U.rep }, { ownerId: null }]);
        for (const qs of [{ check: IMPORTS[f][3] }, {}]) {
            const unowned = await call(f, REP, 'POST', [ok, none], qs);
            assert.deepEqual([unowned.status, unowned.body.code, unowned.body.ids], [403, 'ownerGate', [none.id]], `${f} ${JSON.stringify(qs)}: ${JSON.stringify(unowned.body)}`);
        }
        assert.equal(await rowOf(IMPORTS[f][0], ok.id), undefined, `${f}: nothing written`);
    }
    const [repAcct] = rowsOf('accounts', [{}]);
    assert.ok(isOk(await call('accounts', REP, 'POST', [repAcct])));
    assert.deepEqual([(await rowOf(accounts, repAcct.id)).ownerId, (await rowOf(accounts, repAcct.id)).accountOwner], [U.rep, 'Rhea Rep'], 'a rep\'s account asking nothing: hers');
    const [con] = rowsOf('contacts', [{ assignedRep: 'Bob Owner' }]);
    assert.ok(isOk(await call('contacts', REP, 'POST', [con])));
    assert.deepEqual([(await rowOf(contacts, con.id)).ownerId, (await rowOf(contacts, con.id)).assignedRep], [U.bob, 'Bob Owner'], 'no gate on a contact');
});

test('ACTIVITY: a create is the caller\'s by id with her roster name, never the body\'s text; another member named a 400; an edit never moves it; an Undo keeps the stored owner by id', async () => {
    const act = (id, more = {}) => ({ id, type: 'Call', date: '2026-12-18', subject: 'Imp call', ...more });
    const made = await call('activities', REP, 'POST', act(ID('act1'), { author: 'Mallory' }));
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const stored = await rowOf(activities, ID('act1'));
    assert.deepEqual([stored.ownerId, stored.author], [U.rep, 'Rhea Rep'], 'REGRESSION (§0.369): the body\'s author text stored');
    const other = await call('activities', ADMIN, 'POST', act(ID('act2'), { ownerId: U.bob }));
    assert.deepEqual([other.status, other.body.error], [400, ACTIVITY_OWNER_WORDS.notCaller], JSON.stringify(other.body));
    assert.equal(await rowOf(activities, ID('act2')), undefined, 'nothing written');
    // An edit: the author text ignored, another owner refused, the stored pair kept.
    const edit = await call('activities', REP, 'PUT', { id: ID('act1'), notes: 'edited', author: 'Mallory' });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    const after1 = await rowOf(activities, ID('act1'));
    assert.deepEqual([after1.notes, after1.ownerId, after1.author], ['edited', U.rep, 'Rhea Rep']);
    const moved = await call('activities', ADMIN, 'PUT', { id: ID('act1'), ownerId: U.bob });
    assert.deepEqual([moved.status, moved.body.error], [400, ACTIVITY_OWNER_WORDS.moved], JSON.stringify(moved.body));
    assert.equal((await rowOf(activities, ID('act1'))).ownerId, U.rep);
    // An Undo: a deactivated member's activity back as theirs, by id, their roster name; org B's id is none here.
    const undo = await call('activities', ADMIN, 'POST', act(ID('act3'), { restore: true, ownerId: U.off, author: 'Old Label' }));
    assert.equal(undo.status, 201, JSON.stringify(undo.body));
    assert.deepEqual([(await rowOf(activities, ID('act3'))).ownerId, (await rowOf(activities, ID('act3'))).author], [U.off, 'Otto Gone']);
    const foreign = await call('activities', ADMIN, 'POST', act(ID('act4'), { restore: true, ownerId: U.bobB, author: 'Bob Owner' }));
    assert.equal(foreign.status, 201, JSON.stringify(foreign.body));
    assert.deepEqual([(await rowOf(activities, ID('act4'))).ownerId, (await rowOf(activities, ID('act4'))).author], [null, null], 'org B\'s member is none of A\'s');
});

test('ISOLATION: org B reads back as seeded, and nothing the imports made is in org B', async () => {
    assert.deepEqual(await orgRows(B), orgBBefore, 'REGRESSION: org B changed');
    for (const t of TABLES) {
        const inB = await db.select({ id: t.id }).from(t).where(eq(t.orgId, B));
        assert.ok(inB.every((r) => r.id.startsWith(ID('b_'))), 'only org B\'s own seeded rows');
    }
});

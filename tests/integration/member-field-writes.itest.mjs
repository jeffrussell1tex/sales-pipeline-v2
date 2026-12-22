// tests/integration/member-field-writes.itest.mjs
// §0.406 against the real test database (the batch plan's step 59): two saves of one member at the same moment. A save writes
// only the fields it changes, merged over the profile as it stands when the write lands, so both stand; a removed member is no
// one's manager after it, in their own org alone. Real handlers both sides: the other request runs after the first one has
// read the member and built its write, just before that write is sent.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
process.env.CLERK_SECRET_KEY = 'sk_test_itest_mfield_stand_in';   // the SDK below never uses it

import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const gate  = await import('../../netlify/functions/_roleGate.mjs');
mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers['x-test-user'], orgId, userRole: event.headers['x-test-role'], managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: gate.requireWrite, requireRole: gate.requireRole,
    },
});
// Clerk: a stand-in — everyone is a member, no invitation is pending. Nothing leaves this machine.
mock.module('@clerk/backend', { namedExports: {
    verifyToken: async () => ({}),
    createClerkClient: () => ({
        users: { getUser: async (id) => ({ id, emailAddresses: [] }), getOrganizationMembershipList: async () => ({ data: ORGS.map((id) => ({ organization: { id } })) }) },
        organizations: {
            getOrganizationMembershipList: async ({ userId } = {}) => ({ data: (userId || []).map((id) => ({ publicUserData: { userId: id } })) }),
            getOrganizationInvitationList: async () => ({ data: [] }),
        },
    }),
} });

const { handler: usersFn } = await import('../../netlify/functions/users.mjs');
const { handler: roleFn } = await import('../../netlify/functions/user-role.mjs');
const { db } = await import('../../db/index.js');
const { users, settings, auditLog, savedReports } = await import('../../db/schema.js');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_mfield_*', and only this file writes to it.
const A = 'itest_mfield_A', B = 'itest_mfield_B', ORGS = [A, B];
const U = (org, who) => `usr_${org}_${who}`;
const member = (org, who, role, profile = {}) => ({ id: U(org, who), orgId: org, clerkUserId: `clerk_${org}_${who}`, name: `${who} ${org}`, email: `${who}-${org.slice(-1).toLowerCase()}@itest-mfield.local`, role, active: true,
    profile: { status: 'Active', userType: role, ...profile } });
const ask = async (fn, org, who, method, body, query = {}) => {
    const [row] = await db.select({ role: users.role }).from(users).where(and(eq(users.id, U(org, who)), eq(users.orgId, org)));
    const r = await fn({ httpMethod: method, headers: { 'x-test-org': org, 'x-test-user': `clerk_${org}_${who}`, 'x-test-role': row.role }, queryStringParameters: query, body: body ? JSON.stringify(body) : null });
    return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};
const put = (body, org = A) => ask(usersFn, org, 'ann', 'PUT', body);
const putMe = (body, org = A) => ask(usersFn, org, 'rae', 'PUT', { id: U(org, 'rae'), ...body }, { me: 'true' });
const setRole = (role) => ask(roleFn, A, 'ann', 'PUT', { targetUserId: U(A, 'rae'), role });
const ok = (r) => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r; };
const one = async (org, who) => (await db.select().from(users).where(and(eq(users.id, U(org, who)), eq(users.orgId, org))))[0];
const orgText = async (org) => JSON.stringify((await db.select().from(users).where(eq(users.orgId, org))).sort((a, b) => a.id.localeCompare(b.id)));

// The other request, whole, once this one has read the member and built its write — the next update of users it sends.
const raced = async (first, other) => {
    const real = db.update; let ran = false;
    db.update = (t) => (t !== users || ran ? real.call(db, t) : (ran = true, { set: (v) => ({ where: (w) => ({ returning: async (...cols) => {
        await other();
        return real.call(db, t).set(v).where(w).returning(...cols);
    } }) }) }));
    try { return await first(); } finally { db.update = real; assert.ok(ran, 'the race ran'); }
};

const cleanup = async () => { for (const t of [users, settings, auditLog, savedReports]) await db.delete(t).where(inArray(t.orgId, ORGS)); };
before(async () => { await assertTestSchema(db); });
beforeEach(async () => {
    await cleanup();
    for (const org of ORGS) {
        await db.insert(users).values([
            member(org, 'ann', 'Admin'), member(org, 'max', 'Manager'),
            member(org, 'rae', 'User', { phone: '1', mobile: '10', emailSignature: 'Rae', legacyKey: 'kept' }),
            // Both orgs' Sue report to org A's Max: what a removal in A must not touch in B.
            member(org, 'sue', 'User', { managerId: U(A, 'max'), manager: `max ${A}`, phone: '7' }),
        ]);
        await db.insert(savedReports).values({ id: `itest_mfield_rep_${org}`, orgId: org, name: 'Mine', ownerId: U(org, 'rae') });
    }
    invalidateRoster();
});
after(cleanup);

test('FW1 an Admin\'s save and the member\'s own at the same moment both stand, whichever lands first; org B\'s rows are as they were', async () => {
    const b = await orgText(B);
    const pin = `itest_mfield_rep_${A}`;
    ok(await raced(() => put({ id: U(A, 'rae'), manager: `max ${A}`, managerId: U(A, 'max') }), async () => { ok(await putMe({ pinnedReports: [pin], mobile: '20' })); }));
    let p = (await one(A, 'rae')).profile;
    assert.deepEqual([p.managerId, p.manager, p.pinnedReports, p.mobile, p.phone, p.legacyKey], [U(A, 'max'), `max ${A}`, [pin], '20', '1', 'kept']);
    ok(await raced(() => putMe({ title: 'AE' }), async () => { ok(await put({ id: U(A, 'rae'), phone: '2', territory: 'North' })); }));
    const rae = await one(A, 'rae');
    assert.deepEqual([rae.profile.title, rae.profile.phone, rae.territory, rae.profile.pinnedReports], ['AE', '2', 'North', [pin]]);
    // Truly at once: neither waits for the other.
    for (const r of await Promise.all([put({ id: U(A, 'rae'), department: 'D' }), putMe({ city: 'C' }), put({ id: U(A, 'rae'), company: 'Co' }), putMe({ digestTime: '09:00' })])) ok(r);
    p = (await one(A, 'rae')).profile;
    assert.deepEqual([p.department, p.city, p.company, p.digestTime], ['D', 'C', 'Co', '09:00']);
    assert.equal(await orgText(B), b, 'org B as it was');
});

test('FW2 a Deactivate or a role change landing under another save stands, and the save beside it too', async () => {
    ok(await raced(() => put({ id: U(A, 'rae'), title: 'AE' }), async () => { ok(await put({ id: U(A, 'rae'), active: false })); }));
    let rae = await one(A, 'rae');
    assert.deepEqual([rae.active, rae.profile.status, rae.profile.title], [false, 'Deactivated', 'AE'], 'REGRESSION: an unrelated save switched a member back on');
    ok(await put({ id: U(A, 'rae'), active: true }));
    ok(await raced(() => putMe({ city: 'C' }), async () => { ok(await setRole('Manager')); }));
    rae = await one(A, 'rae');
    assert.deepEqual([rae.role, rae.profile.userType, rae.profile.city], ['Manager', 'Manager', 'C'], 'REGRESSION: a member\'s own save put back the role it read');
    ok(await raced(() => setRole('User'), async () => { ok(await putMe({ mobile: '30' })); }));
    rae = await one(A, 'rae');
    assert.deepEqual([rae.role, rae.profile.mobile], ['User', '30'], 'REGRESSION: a role change put back the profile it read');
});

test('FW4 a profile held as JSON text — a restore\'s, before §0.340 — keeps every field a save does not name, and is an object after it', async () => {
    await db.execute(sql`update users set profile = to_jsonb(${JSON.stringify({ phone: '555', teamId: null, status: 'Active', quotaPlans: { 2026: { annual: 4 } } })}::text) where id = ${U(A, 'rae')} and org_id = ${A}`);
    ok(await put({ id: U(A, 'rae'), title: 'AE' }));
    const { profile } = await one(A, 'rae');
    assert.deepEqual([typeof profile, profile.phone, profile.status, profile.title, profile.quotaPlans], ['object', '555', 'Active', 'AE', { 2026: { annual: 4 } }], 'REGRESSION: one save wipes the profile');
    const kind = await db.execute(sql`select jsonb_typeof(profile) as kind from users where id = ${U(A, 'rae')} and org_id = ${A}`);
    assert.equal((kind.rows || kind)[0].kind, 'object');
});

test('FW3 a member removed is no one\'s manager after it, id and name — in their org alone; a second Delete is `gone`', async () => {
    const b = await orgText(B);
    ok(await ask(usersFn, A, 'ann', 'DELETE', null, { id: U(A, 'max') }));
    const sue = (await one(A, 'sue')).profile;
    assert.deepEqual([sue.managerId, sue.manager, sue.phone, sue.status], [null, null, '7', 'Active']);
    assert.equal(await orgText(B), b, 'REGRESSION: org B\'s member lost their manager');
    const log = async () => (await db.select().from(auditLog).where(and(eq(auditLog.orgId, A), eq(auditLog.action, 'user.deleted')))).length;
    const logged = await log();
    for (const id of [U(A, 'max'), U(B, 'max')]) {
        const r = await ask(usersFn, A, 'ann', 'DELETE', null, { id });
        assert.deepEqual([r.status, r.body.code], [404, 'gone']);
    }
    assert.equal(await log(), logged, 'nothing logged');
    assert.equal(await orgText(B), b);
});

// tests/integration/audit-paging.itest.mjs
// The audit log read to its end, page by page, on the real database (state
// §0.417, guide §18b231): 1,100 rows of one org, many written in one instant and
// some a microsecond apart, are each handed out once and in order; another org's
// row is no place to read from; Security health's events are found behind 1,000
// newer rows.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const roleGate = await import('../../netlify/functions/_roleGate.mjs');
mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => ({ userId: 'clerk_itest_apage', orgId: event.headers['x-test-org'], userRole: 'Admin', managedReps: [], error: null }),
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: roleGate.requireWrite, requireRole: roleGate.requireRole,
    },
});
const { handler } = await import('../../netlify/functions/audit-log.mjs');
const { db } = await import('../../db/index.js');
const { auditLog } = await import('../../db/schema.js');
const { inArray, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_apage_*'.
const A = 'itest_apage_A', B = 'itest_apage_B', ORGS = [A, B];
const get = async (org, qs = {}) => { const r = await handler({ httpMethod: 'GET', headers: { 'x-test-org': org }, queryStringParameters: qs }); return { status: r.statusCode, body: JSON.parse(r.body) }; };
const clean = () => db.delete(auditLog).where(inArray(auditLog.orgId, ORGS));

before(async () => {
    await assertTestSchema(db);
    await clean();
    // Seven rows an instant; every third instant a microsecond past the one before, which a Date cannot tell apart —
    // the first page's last row (n 601) stands on one, with older rows of its instant behind it.
    await db.execute(sql`insert into audit_log (id, org_id, action, entity_type, entity_id, user_name, timestamp)
        select ${A} || '_' || lpad(n::text, 5, '0'), ${A}, case when n in (3, 4) then 'user.role.changed' when n = 5 then 'user.quota_set' else 'account.updated' end, 'account', 'e' || n, 'Job',
            timestamp '2026-01-01 00:00:00' + (n / 7) * interval '1 millisecond' + (case when (n / 7) % 3 = 1 then interval '1 microsecond' else interval '0' end)
        from generate_series(1, 1100) n`);
    await db.execute(sql`insert into audit_log (id, org_id, action, entity_type, entity_id, timestamp) values (${B + '_1'}, ${B}, 'user.role.changed', 'user', 'x', timestamp '2026-01-01 00:00:00.05')`);
});
after(clean);

test('IT-AP1: every row once, in order, to the end — pages of 500, 500 and 100', async () => {
    const seen = [], sizes = [];
    for (let before; ;) {
        const { status, body } = await get(A, before ? { before } : {});
        assert.equal(status, 200);
        seen.push(...body.entries.map((e) => e.id)); sizes.push(body.entries.length);
        if (!body.more) break;
        assert.ok(sizes.length < 5, 'it ends');
        before = body.entries.at(-1).id;
    }
    assert.deepEqual(sizes, [500, 500, 100]);
    assert.deepEqual(seen, Array.from({ length: 1100 }, (_, i) => `${A}_${String(1100 - i).padStart(5, '0')}`), 'REGRESSION: a row of the same instant left out, or handed out twice');
});

test('IT-AP2: another org\'s row is no place to read from, and its own log holds its own', async () => {
    assert.equal((await get(A, { before: `${B}_1` })).status, 404);
    assert.equal((await get(B, { before: `${A}_01100` })).status, 404);
    const own = await get(B);
    assert.deepEqual([own.body.entries.map((e) => e.id), own.body.more], [[`${B}_1`], false]);
});

test('IT-AP3: the security events stand behind 1,000 newer rows and are found; a quota is not one', async () => {
    const { body } = await get(A, { security: 'true' });
    assert.deepEqual([body.entries.map((e) => e.id), body.more], [[`${A}_00004`, `${A}_00003`], false]);
});

// tests/integration/rule-webhook.itest.mjs
// A rule's webhook (state §0.346; guide §18b176) through the automations endpoint, on the real (test) database. What the
// gate engine cannot prove: the PUT's held write — a Manager's save of actions carries the actions it was judged on in its
// own SQL (`is not distinct from` the stored jsonb) — lands where the rule is as read, and writes nothing where an Admin
// changed it in between: a 409 `stale`, the Admin's address standing. And a Manager's unchanged send-back of what they
// were shown keeps the stored address, never the mask.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST — see TESTING.md)

if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database. See TESTING.md.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

// The caller, by test headers: the endpoint imports verifyAuth and requireRole from auth.mjs.
const { requireRole } = await import('../../netlify/functions/_roleGate.mjs');   // the real one (§0.418)
mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: 'u_' + orgId, orgId, userRole: event.headers?.['x-test-role'] || 'Admin', managedReps: [], error: null };
        },
        requireRole,
    },
});
// The PUT awaits its link check between the read it judges on and its write — the one place a test can put an Admin's
// change in between. It names no assignee here, so the check itself has nothing to ask; `between` runs once when armed.
let between = null;
mock.module(new URL('../../netlify/functions/_links.mjs', import.meta.url).href, {
    namedExports: {
        checkLinks: async () => { const run = between; between = null; if (run) await run(); return { set: {} }; },
    },
});

const { handler } = await import('../../netlify/functions/automations.mjs');
const { RULE_CHANGED } = await import('../../src/utils/automationEvents.js');
const { db } = await import('../../db/index.js');
const { automations, auditLog } = await import('../../db/schema.js');
const { eq, and } = await import('drizzle-orm');

// ORG NAMESPACE: this file owns 'itest_rulehook_*' and ONLY this file writes to it (guide §18b25).
const A = 'itest_rulehook_A', B = 'itest_rulehook_B';
const RULE = 'auto_itest_rulehook_1', RULE_B = 'auto_itest_rulehook_b';
const STORED = 'https://hooks.example.com/k/s3cret?token=1';
const ADMINS = 'https://other.example.com/new';
const hook = (url) => ({ type: 'webhook', params: { url } });
const TASK = { type: 'create_task', params: { title: 'Call them' } };

const cleanup = async () => {
    for (const o of [A, B]) {
        await db.delete(automations).where(eq(automations.orgId, o));
        await db.delete(auditLog).where(eq(auditLog.orgId, o));
    }
};
const seed = async (actions) => {
    await db.delete(automations).where(eq(automations.orgId, A));
    await db.insert(automations).values({ id: RULE, orgId: A, name: 'Rule', triggerEvent: 'lead.created', conditions: [], actions, active: false, runCount: 0 });
};
const rowOf = (org, id) => db.select().from(automations).where(and(eq(automations.orgId, org), eq(automations.id, id))).then((r) => r[0]);
const put = async (org, role, body) => {
    const r = await handler({ httpMethod: 'PUT', headers: { 'x-test-org': org, 'x-test-role': role }, body: JSON.stringify(body), queryStringParameters: {} });
    return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};
const shownTo = async (org, role) => {
    const r = await handler({ httpMethod: 'GET', headers: { 'x-test-org': org, 'x-test-role': role }, queryStringParameters: {} });
    return JSON.parse(r.body).automations;
};

before(async () => {
    await cleanup();
    await db.insert(automations).values({ id: RULE_B, orgId: B, name: 'B rule', triggerEvent: 'lead.created', conditions: [], actions: [hook(STORED)], active: false, runCount: 0 });
});
after(cleanup);

test('IT-HOOK1 a Manager\'s unchanged send-back keeps the stored address on the real row; they read only its host', async () => {
    await seed([TASK, hook(STORED)]);
    const [shown] = await shownTo(A, 'Manager');
    assert.equal(shown.actions[1].params.url, 'https://hooks.example.com/…', 'a Manager reads the host alone');
    const r = await put(A, 'Manager', { id: RULE, name: 'Renamed', actions: shown.actions });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.automation.actions[1].params.url, 'https://hooks.example.com/…', 'the answer masked too');
    const row = await rowOf(A, RULE);
    assert.equal(row.name, 'Renamed');
    assert.deepEqual(row.actions, [TASK, hook(STORED)], 'the stored address kept, never the mask');
    const [b] = await db.select().from(automations).where(eq(automations.id, RULE_B));
    assert.deepEqual(b.actions, [hook(STORED)], 'the other org untouched');
});

test('IT-HOOK2 an Admin\'s change between a Manager\'s read and write: the Manager\'s save is a 409 `stale`, nothing written, the Admin\'s address standing', async () => {
    await seed([TASK, hook(STORED)]);
    const [shown] = await shownTo(A, 'Manager');
    between = () => db.update(automations).set({ actions: [TASK, hook(ADMINS)] }).where(and(eq(automations.orgId, A), eq(automations.id, RULE)));
    const r = await put(A, 'Manager', { id: RULE, name: 'Manager rename', actions: shown.actions });
    assert.equal(between, null, 'the change ran between the read and the write');
    assert.deepEqual([r.status, r.body.code, r.body.error], [409, 'stale', RULE_CHANGED]);
    const row = await rowOf(A, RULE);
    assert.deepEqual(row.actions, [TASK, hook(ADMINS)], 'REGRESSION: the address the Admin took off written back');
    assert.equal(row.name, 'Rule', 'nothing written');
});

test('IT-HOOK3 the held write takes a rule as read — a webhook of no address, none at all; an Admin\'s save is held too', async () => {
    // A webhook stored with no address (before §0.346 the API took one): the Manager's unchanged save lands.
    await seed([TASK, { type: 'webhook', params: {} }]);
    const [shown] = await shownTo(A, 'Manager');
    const r = await put(A, 'Manager', { id: RULE, actions: shown.actions });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual((await rowOf(A, RULE)).actions, [TASK, { type: 'webhook', params: {} }]);
    // No webhook at all: held all the same, and lands.
    await seed([TASK]);
    const plain = await put(A, 'Manager', { id: RULE, actions: [TASK, { type: 'create_task', params: { title: 'Second' } }] });
    assert.equal(plain.status, 200, JSON.stringify(plain.body));
    assert.equal((await rowOf(A, RULE)).actions.length, 2);
    // An Admin's save is held too (§0.429): a change in between is never written over.
    await seed([TASK, hook(STORED)]);
    between = () => db.update(automations).set({ actions: [TASK] }).where(and(eq(automations.orgId, A), eq(automations.id, RULE)));
    const admin = await put(A, 'Admin', { id: RULE, actions: [TASK, hook(ADMINS)] });
    assert.deepEqual([admin.status, admin.body.code, admin.body.automation.actions], [409, 'stale', [TASK]], JSON.stringify(admin.body));
    assert.deepEqual((await rowOf(A, RULE)).actions, [TASK]);
    // Another org's rule, named from A: 404, nothing written there.
    const cross = await put(A, 'Manager', { id: RULE_B, actions: [hook('https://hooks.example.com/…')] });
    assert.equal(cross.status, 404);
    const [b] = await db.select().from(automations).where(eq(automations.id, RULE_B));
    assert.deepEqual(b.actions, [hook(STORED)]);
});

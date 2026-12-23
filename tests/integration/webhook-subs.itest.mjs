// tests/integration/webhook-subs.itest.mjs
// A webhook subscription's delivery record (state §0.347; guide §18b177) through webhooks.mjs, on the real (test)
// database. What the gate engine cannot prove: the record counts in SQL — posts at once each count, and the one that
// reaches MAX_CONSECUTIVE_FAILURES alone pauses it and writes the audit row; a post answered after the pause keeps the
// pause; our own lookup failure is said, never counted; a post in flight across an address edit records nothing; an
// Admin's resume starts the count again only on a paused row; a new address starts its record fresh; and every save is
// the one rule's, refused whole in words. Org B's subscription is never touched or shown.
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
// The one sender, answered by the test: `answer` is how each post ends; `during` runs once inside a post, before it
// answers — the one place a test can put a write between the read a post was sent from and its record.
let answer = { outcome: 'answered', status: 200 };
let during = null;
const posted = [];
mock.module(new URL('../../netlify/functions/_outbound.mjs', import.meta.url).href, {
    namedExports: {
        postOutbound: async (url, init) => {
            posted.push({ url, event: init?.headers?.['X-SPT-Event'] });
            const run = during; during = null;
            if (run) await run();
            return typeof answer === 'function' ? answer(url) : answer;
        },
    },
});

const { handler, dispatchWebhook } = await import('../../netlify/functions/webhooks.mjs');
const { db } = await import('../../db/index.js');
const { webhookSubscriptions, auditLog } = await import('../../db/schema.js');
const { eq, and } = await import('drizzle-orm');
const { MAX_CONSECUTIVE_FAILURES, pausedWords, outboundSentence } = await import('../../src/utils/outboundOutcome.js');
const { subscriptionStatusOf, MAX_SUBSCRIPTIONS } = await import('../../src/utils/webhookSubs.js');

// ORG NAMESPACE: this file owns 'itest_websub_*' and ONLY this file writes to it (guide §18b25).
const A = 'itest_websub_A', B = 'itest_websub_B';
const SUB = 'wh_itest_websub_1', SUB_B = 'wh_itest_websub_b';
const URL_A = 'https://hooks.example.com/k/s3cret?token=1';
const EVENT = 'lead.created';
const FAIL = { outcome: 'answered', status: 500 };

const cleanup = async () => {
    for (const o of [A, B]) {
        await db.delete(webhookSubscriptions).where(eq(webhookSubscriptions.orgId, o));
        await db.delete(auditLog).where(eq(auditLog.orgId, o));
    }
};
const seed = async (more = {}) => {
    await db.delete(webhookSubscriptions).where(eq(webhookSubscriptions.orgId, A));
    await db.delete(auditLog).where(eq(auditLog.orgId, A));
    await db.insert(webhookSubscriptions).values({ id: SUB, orgId: A, name: 'Zapier', targetUrl: URL_A, eventTypes: [EVENT], secret: 'whsec_' + 'a'.repeat(48), active: true, ...more });
};
const rowOf = (org, id) => db.select().from(webhookSubscriptions).where(and(eq(webhookSubscriptions.orgId, org), eq(webhookSubscriptions.id, id))).then((r) => r[0]);
const pausedRows = (org) => db.select().from(auditLog).where(and(eq(auditLog.orgId, org), eq(auditLog.action, 'webhook.paused')));
const call = async (method, org, body, query = {}) => {
    const r = await handler({ httpMethod: method, headers: { 'x-test-org': org, 'x-test-role': 'Admin' }, body: typeof body === 'string' ? body : JSON.stringify(body), queryStringParameters: query });
    return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};

before(async () => {
    await cleanup();
    await db.insert(webhookSubscriptions).values({ id: SUB_B, orgId: B, name: 'B hook', targetUrl: 'https://b.example.com/h', eventTypes: [EVENT], secret: 'whsec_' + 'b'.repeat(48), active: true, failures: 4, lastError: 'kept' });
});
after(cleanup);

test('IT-SUB1 the tenth counted failure in a row pauses it — once, in the words of the one rule; a paused subscription is not posted to', async () => {
    await seed();
    answer = FAIL;
    for (let i = 1; i < MAX_CONSECUTIVE_FAILURES; i++) await dispatchWebhook(A, EVENT, { id: 'lead_' + i });
    let row = await rowOf(A, SUB);
    assert.deepEqual([row.failures, row.active, row.pausedAt, row.lastStatus, row.lastError], [MAX_CONSECUTIVE_FAILURES - 1, true, null, 500, 'The endpoint answered 500']);
    assert.equal((await pausedRows(A)).length, 0);
    await dispatchWebhook(A, EVENT, { id: 'lead_10' });
    row = await rowOf(A, SUB);
    assert.deepEqual([row.failures, row.active, row.lastError], [MAX_CONSECUTIVE_FAILURES, false, pausedWords('The endpoint answered 500')]);
    assert.ok(row.pausedAt instanceof Date);
    assert.equal(subscriptionStatusOf(row).kind, 'paused-failing');
    const audits = await pausedRows(A);
    assert.equal(audits.length, 1);
    assert.equal(audits[0].detail, `hooks.example.com · ${pausedWords('The endpoint answered 500')}`);
    assert.equal(audits[0].userId, null);
    posted.length = 0;
    await dispatchWebhook(A, EVENT, { id: 'lead_11' });
    assert.equal(posted.length, 0, 'paused: never posted to');
    const b = await rowOf(B, SUB_B);
    assert.deepEqual([b.failures, b.lastError, b.active], [4, 'kept', true], 'org B untouched');
});

test('IT-SUB2 posts at once each count in SQL; the one that crosses alone pauses it and writes the audit row', async () => {
    await seed({ failures: MAX_CONSECUTIVE_FAILURES - 3 });
    // Each answered once all six are on their way (§0.417): one that read the list after the pause rightly posts nothing, and on a
    // busy machine there were five.
    let out = 0;
    const until = Date.now() + 60000;
    answer = async () => { out += 1; while (out < 6 && Date.now() < until) await new Promise((r) => setImmediate(r)); return FAIL; };
    await Promise.all(Array.from({ length: 6 }, (_, i) => dispatchWebhook(A, EVENT, { id: 'lead_c' + i })));
    assert.equal(out, 6, 'all six on their way at once');
    const row = await rowOf(A, SUB);
    assert.equal(row.failures, MAX_CONSECUTIVE_FAILURES + 3, 'REGRESSION: a failure lost — the count read and written back');
    assert.equal(row.active, false);
    assert.equal(row.lastError, pausedWords('The endpoint answered 500'), 'the pause\'s words kept by the records after it');
    assert.equal((await pausedRows(A)).length, 1, 'REGRESSION: the pause audited more than once');
});

test('IT-SUB3 a post answered after the pause keeps the pause; our own lookup failure is said, never counted; a delivery clears the count', async () => {
    await seed({ failures: MAX_CONSECUTIVE_FAILURES - 1 });
    answer = { outcome: 'answered', status: 200 };
    during = () => db.update(webhookSubscriptions).set({ active: false, pausedAt: new Date(), failures: MAX_CONSECUTIVE_FAILURES, lastError: pausedWords('x') }).where(eq(webhookSubscriptions.id, SUB));
    await dispatchWebhook(A, EVENT, { id: 'lead_p' });
    let row = await rowOf(A, SUB);
    assert.deepEqual([row.active, row.failures, row.lastError, row.lastStatus], [false, MAX_CONSECUTIVE_FAILURES, pausedWords('x'), 200], 'REGRESSION: a delivery cleared a pause');
    assert.equal(subscriptionStatusOf(row).kind, 'paused-failing');

    await seed({ failures: 3 });
    answer = { outcome: 'unreached', why: 'lookup' };
    await dispatchWebhook(A, EVENT, { id: 'lead_l' });
    row = await rowOf(A, SUB);
    assert.deepEqual([row.failures, row.lastError, row.lastStatus, row.active], [3, outboundSentence(answer), 0, true]);
    answer = { outcome: 'answered', status: 204 };
    await dispatchWebhook(A, EVENT, { id: 'lead_d' });
    row = await rowOf(A, SUB);
    assert.deepEqual([row.failures, row.lastError, row.lastStatus], [0, null, 204]);
    assert.equal(subscriptionStatusOf(row).kind, 'active');
});

test('IT-SUB4 a post in flight across an address edit records nothing on the edited row', async () => {
    await seed({ failures: 2 });
    answer = FAIL;
    during = async () => {
        const r = await call('PUT', A, { id: SUB, targetUrl: 'https://other.example.com/new' });
        assert.equal(r.status, 200);
    };
    await dispatchWebhook(A, EVENT, { id: 'lead_e' });
    const row = await rowOf(A, SUB);
    assert.deepEqual([row.targetUrl, row.failures, row.lastStatus, row.lastError, row.lastFiredAt], ['https://other.example.com/new', 0, null, null, null],
        'REGRESSION: the old address\'s post recorded on the new one');
});

test('IT-SUB5 a resume starts the count again only on a paused row; a new address starts fresh; the PUT answers the row as stored', async () => {
    await seed({ active: false, pausedAt: new Date(), failures: 12, lastError: pausedWords('The endpoint answered 500'), lastStatus: 500, lastFiredAt: new Date() });
    let r = await call('PUT', A, { id: SUB, active: true });
    assert.equal(r.status, 200);
    let row = await rowOf(A, SUB);
    assert.deepEqual([row.active, row.failures, row.lastError, row.pausedAt, row.lastStatus], [true, 0, null, null, 500]);
    assert.deepEqual([r.body.webhook.id, r.body.webhook.active, r.body.webhook.failures, r.body.webhook.lastError, r.body.webhook.pausedAt], [SUB, true, 0, null, null]);
    assert.equal(r.body.webhook.secret, undefined, 'never the secret');
    assert.equal(subscriptionStatusOf(r.body.webhook).kind, 'resumed', 'review fix: a resumed row reads as sending again, never by its old status');

    await seed({ failures: 3, lastError: 'The endpoint answered 500', lastStatus: 500 });
    r = await call('PUT', A, { id: SUB, active: true });
    row = await rowOf(A, SUB);
    assert.deepEqual([row.failures, row.lastError], [3, 'The endpoint answered 500'], 'REGRESSION: a resume pressed on an active row cleared its count');

    r = await call('PUT', A, { id: SUB, targetUrl: ' https://New.Example.com/h ' });
    row = await rowOf(A, SUB);
    assert.deepEqual([r.status, row.targetUrl, row.failures, row.lastError, row.lastStatus, row.lastFiredAt], [200, 'https://new.example.com/h', 0, null, null, null]);
    r = await call('PUT', A, { id: SUB, name: 'Renamed', targetUrl: 'https://new.example.com/h' });
    assert.equal((await rowOf(A, SUB)).name, 'Renamed', 'the held address, named again, not asked');
});

test('IT-SUB6 every save is the one rule\'s — refused whole in words, nothing written; another org\'s id is a 404; org B never shown', async () => {
    await seed({ failures: 1 });
    const before = await rowOf(A, SUB);
    for (const [body, error] of [
        ['{not json', 'The request body is not JSON.'],
        [[1, 2], 'The request body is not a JSON object.'],
        [{ name: 'x' }, 'Webhook id is required.'],
        [{ id: SUB, rotateSecret: 'yes' }, 'rotateSecret must be true, or left out.'],
        [{ id: SUB, name: 'New', targetUrl: 'https://192.168.0.9/hook' }, 'Endpoint URL must be a public address — not a private, local or reserved one.'],
        [{ id: SUB, eventTypes: ['lead.created', 'lead.made'] }, 'Unknown event type(s): lead.made'],
        [{ id: SUB, active: 'no' }, 'Active must be true or false.'],
    ]) {
        const r = await call('PUT', A, body);
        assert.deepEqual([r.status, r.body.error], [400, error], JSON.stringify(body));
    }
    assert.deepEqual(await rowOf(A, SUB), before, 'nothing written');
    assert.equal((await call('PUT', B, { id: SUB, active: false })).status, 404);
    assert.equal((await rowOf(A, SUB)).active, true);
    const made = await call('POST', A, { name: 'Bad', targetUrl: 'https://localhost:8443/h', eventTypes: [EVENT] });
    assert.deepEqual([made.status, made.body.error], [400, 'Endpoint URL must be a public host — not a local or private name.']);
    const good = await call('POST', A, { name: ' Good ', targetUrl: 'https://Good.Example.com', eventTypes: [EVENT] });
    assert.equal(good.status, 201);
    assert.deepEqual([good.body.webhook.name, good.body.webhook.targetUrl, good.body.webhook.failures], ['Good', 'https://good.example.com/', 0]);
    assert.match(good.body.secret, /^whsec_/);
    const listA = (await call('GET', A)).body.webhooks.map((w) => w.id).sort();
    assert.ok(listA.includes(SUB) && !listA.includes(SUB_B));
    const listB = (await call('GET', B)).body.webhooks.map((w) => w.id);
    assert.deepEqual(listB, [SUB_B]);
});

// One endpoint an address and 25 an organization (state §0.431): what the write's own batch holds when saves are made at once.
const inA = () => db.select().from(webhookSubscriptions).where(eq(webhookSubscriptions.orgId, A));
test('IT-SUB7 creates at once at one address make one endpoint; the others say which has it; org B may use the same address', async () => {
    await seed();
    const body = { name: 'Once', targetUrl: 'https://once.example.com/h', eventTypes: [EVENT] };
    const all = await Promise.all(Array.from({ length: 5 }, () => call('POST', A, body)));
    assert.deepEqual(all.map((r) => r.status).sort(), [201, 409, 409, 409, 409]);
    for (const r of all.filter((x) => x.status === 409)) assert.deepEqual([r.body.code, r.body.error], ['taken', '“Once” already sends to this address. Edit that endpoint to change its events.']);
    assert.equal((await inA()).filter((r) => r.targetUrl === body.targetUrl).length, 1, 'REGRESSION: one address made twice');
    // An address moved to it is refused too, by the check and by the batch; its own, named again with a new name, is not.
    const moved = await call('PUT', A, { id: SUB, targetUrl: body.targetUrl });
    assert.deepEqual([moved.status, moved.body.code, (await rowOf(A, SUB)).targetUrl], [409, 'taken', URL_A]);
    assert.equal((await call('POST', B, body)).status, 201);
    await db.delete(webhookSubscriptions).where(and(eq(webhookSubscriptions.orgId, B), eq(webhookSubscriptions.targetUrl, body.targetUrl)));
});

test('IT-SUB8 creates at once past the limit stop at it; two moved at once to one address leave one there', async () => {
    await seed();
    const more = MAX_SUBSCRIPTIONS - 3;
    await db.insert(webhookSubscriptions).values(Array.from({ length: more }, (_, i) => ({ id: 'wh_itest_websub_f' + i, orgId: A, name: 'F' + i, targetUrl: 'https://f' + i + '.example.com/', eventTypes: [EVENT], secret: 'whsec_f', active: true })));
    const all = await Promise.all(Array.from({ length: 5 }, (_, i) => call('POST', A, { name: 'N' + i, targetUrl: 'https://n' + i + '.example.com/', eventTypes: [EVENT] })));
    assert.deepEqual(all.map((r) => r.status).sort(), [201, 201, 409, 409, 409], 'two places left');
    assert.ok(all.filter((r) => r.status === 409).every((r) => r.body.code === 'limit'), JSON.stringify(all.map((r) => r.body.code)));
    assert.equal((await inA()).length, MAX_SUBSCRIPTIONS, 'REGRESSION: more than the limit');
    const to = 'https://both.example.com/';
    const two = await Promise.all([0, 1].map((i) => call('PUT', A, { id: 'wh_itest_websub_f' + i, targetUrl: to })));
    assert.deepEqual(two.map((r) => r.status).sort(), [200, 409], 'a full list still moves its own');
    assert.equal((await inA()).filter((r) => r.targetUrl === to).length, 1);
});

test('IT-SUB9 two edits from one opening: one saves, the other is told and writes nothing; a pause between them is no change of theirs', async () => {
    await seed({ eventTypes: ['lead.created', 'opportunity.won'] });
    const from = { eventTypes: ['opportunity.won', 'lead.created'] };
    const two = await Promise.all([['lead.created'], ['opportunity.won']].map((eventTypes) => call('PUT', A, { id: SUB, eventTypes, from })));
    assert.deepEqual(two.map((r) => r.status).sort(), [200, 409]);
    const [won, lost] = [200, 409].map((s) => two.find((r) => r.status === s));
    assert.deepEqual([lost.body.code, lost.body.webhook.eventTypes], ['stale', won.body.webhook.eventTypes]);
    assert.deepEqual((await rowOf(A, SUB)).eventTypes, won.body.webhook.eventTypes);
    await call('PUT', A, { id: SUB, active: false });
    const renamed = await call('PUT', A, { id: SUB, name: 'New name', from: { name: 'Zapier' } });
    assert.deepEqual([renamed.status, renamed.body.webhook.name, renamed.body.webhook.active], [200, 'New name', false]);
});

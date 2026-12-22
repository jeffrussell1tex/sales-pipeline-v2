// tests/integration/log-races.itest.mjs
// §0.396 against the real test database (the batch plan's step 51): two members' saves of one task or one activity in one
// second. A save writes only what it names, so a title edit does not undo a teammate's Complete; a task is done for the first
// time once, whoever pressed; a save of one deleted meanwhile does not make it again; an email deleted and undone keeps who
// sent it. Real handlers both sides: the other member's request runs between the first one's read and its write.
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
// task.completed: each time it fires, recorded; nothing leaves this machine.
let fired = [];
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, { namedExports: { dispatchWebhook: async (orgId, type, data) => { fired.push(['webhook', type, data?.id]); } } });
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, { namedExports: { dispatchAutomations: async (orgId, type, data) => { fired.push(['rules', type, data?.id]); } } });

const { handler: tasksFn } = await import('../../netlify/functions/tasks.mjs');
const { handler: activitiesFn } = await import('../../netlify/functions/activities.mjs');
const { db } = await import('../../db/index.js');
const { tasks, activities, contacts, users, auditLog } = await import('../../db/schema.js');
const { eq, and } = await import('drizzle-orm');
const lib = await import('../../netlify/functions/_lib.mjs');

// ORG NAMESPACE: this file owns 'itest_logs_*', and only this file writes to it.
const A = 'itest_logs_A';
const ID = (s) => 'itest_logs_' + s;
const ADMIN = { id: 'usr_itest-logs-admin', clerkUserId: 'clerk_itest_logs_admin', orgId: A, name: 'Itest Admin', email: 'logs-admin@itest.local', role: 'Admin' };
const REP = { ...ADMIN, id: 'usr_itest-logs-rep', clerkUserId: 'clerk_itest_logs_rep', name: 'Itest Rep', email: 'logs-rep@itest.local', role: 'User' };
const ask = async (fn, method, body, { who = ADMIN, query = {} } = {}) => {
    const r = await fn({ httpMethod: method, headers: { 'x-test-org': A, 'x-test-role': who.role, 'x-test-user': who.clerkUserId, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, queryStringParameters: query });
    return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r; };
const one = async (table, id) => (await db.select().from(table).where(and(eq(table.id, ID(id)), eq(table.orgId, A))))[0];
const DONE = { status: 'Completed', completed: true, completedDate: '2026-12-22' };
const BOTH = (id) => [['webhook', 'task.completed', ID(id)], ['rules', 'task.completed', ID(id)]];
// The other member's request, between this one's read of the row and its write.
const raced = async (table, first, other) => {
    const real = db.select; let ran = false;
    db.select = (...a) => {
        const made = real.call(db, ...a), from = made.from;
        made.from = (t) => {
            const q = from.call(made, t);
            if (t !== table || ran) return q;
            const where = q.where;
            q.where = (w) => { const r = where.call(q, w), then = r.then; r.then = (yes, no) => then.call(r, async (rows) => { db.select = real; if (!ran) { ran = true; await other(); } return rows; }).then(yes, no); return r; };
            return q;
        };
        return made;
    };
    try { return await first(); } finally { db.select = real; assert.ok(ran, 'the race ran'); }
};
const task = (id, more = {}) => db.insert(tasks).values({ id: ID(id), orgId: A, title: 'Task ' + id, status: 'Open', completed: false, ownerId: ADMIN.id, assignedTo: ADMIN.name, ...more });

const cleanup = async () => { for (const t of [tasks, activities, contacts, auditLog, users]) await db.delete(t).where(eq(t.orgId, A)); };
before(async () => { await cleanup(); await db.insert(users).values([ADMIN, REP]); await db.insert(contacts).values(['c1', 'c2'].map((c) => ({ id: ID(c), orgId: A, firstName: c, lastName: 'Logs' }))); lib.invalidateRoster(); });
after(cleanup);

test('LR1 a title edit does not undo a teammate\'s Complete, nor a contact a merge moved; a notes edit leaves a colleague\'s contacts', async () => {
    await task('t1', { contactId: ID('c1'), contacts: [{ id: ID('c1'), name: 'c1 Logs', primary: true }] });
    ok(await raced(tasks, () => ask(tasksFn, 'PUT', { id: ID('t1'), title: 'New title' }), async () => {
        ok(await ask(tasksFn, 'PUT', { id: ID('t1'), ...DONE }));
        await db.update(tasks).set({ contactId: ID('c2'), contacts: [{ id: ID('c2'), name: 'c2 Logs', primary: true }] }).where(and(eq(tasks.id, ID('t1')), eq(tasks.orgId, A)));
    }));
    const t = await one(tasks, 't1');
    assert.deepEqual([t.title, t.status, t.completed, t.completedDate, t.contactId, t.contacts[0].id], ['New title', 'Completed', true, '2026-12-22', ID('c2'), ID('c2')]);
    await db.insert(activities).values({ id: ID('a1'), orgId: A, type: 'Call', notes: 'Hi', ownerId: ADMIN.id, author: ADMIN.name, contactId: ID('c1'), contactIds: [ID('c1')] });
    ok(await raced(activities, () => ask(activitiesFn, 'PUT', { id: ID('a1'), notes: 'Hello' }), async () => { ok(await ask(activitiesFn, 'PUT', { id: ID('a1'), contactIds: [ID('c2')] })); }));
    const a = await one(activities, 'a1');
    assert.deepEqual([a.notes, a.contactId, a.contactIds, a.author], ['Hello', ID('c2'), [ID('c2')], ADMIN.name]);
});

test('LR2 a task is done for the first time once: two presses in one second, and the same task reopened and done again, run the rules once', async () => {
    await task('t2'); fired = [];
    const press = () => ask(tasksFn, 'PUT', { id: ID('t2'), ...DONE });
    ok(await raced(tasks, press, async () => { ok(await press()); }));
    assert.deepEqual(fired, BOTH('t2'));
    fired = [];
    // As a screen loaded before the Complete reopens it (Snooze): the day it does not know of named as none.
    ok(await ask(tasksFn, 'PUT', { id: ID('t2'), status: 'Open', completed: false, completedDate: null }));
    assert.deepEqual([(await one(tasks, 't2')).completed, (await one(tasks, 't2')).completedDate], [false, '2026-12-22']);
    ok(await press());
    assert.equal((await one(tasks, 't2')).completed, true);
    assert.deepEqual(fired, []);
    // Truly at once: neither waits for the other to finish.
    await task('t3');
    for (const r of await Promise.all([1, 2, 3].map(() => ask(tasksFn, 'PUT', { id: ID('t3'), ...DONE })))) ok(r);
    assert.deepEqual(fired, BOTH('t3'));
});

test('LR3 a rep\'s Complete of a task handed on meanwhile is refused: nothing written, nothing fired; a save of one deleted meanwhile does not make it again', async () => {
    await task('t4', { ownerId: REP.id, assignedTo: REP.name }); fired = [];
    const late = await raced(tasks, () => ask(tasksFn, 'PUT', { id: ID('t4'), ...DONE }, { who: REP }), async () => { ok(await ask(tasksFn, 'PUT', { id: ID('t4'), ownerId: ADMIN.id, assignedTo: ADMIN.name })); });
    assert.equal(late.status, 403, JSON.stringify(late.body));
    const t = await one(tasks, 't4');
    assert.deepEqual([t.completed, t.status, t.ownerId, fired], [false, 'Open', ADMIN.id, []]);
    await task('t5');
    const gone = await raced(tasks, () => ask(tasksFn, 'PUT', { id: ID('t5'), ...DONE }), async () => { ok(await ask(tasksFn, 'DELETE', null, { query: { id: ID('t5') } })); });
    assert.deepEqual([gone.status, await one(tasks, 't5'), fired], [404, undefined, []], JSON.stringify(gone.body));
    await db.insert(activities).values({ id: ID('a2'), orgId: A, type: 'Call', notes: 'Hi', ownerId: ADMIN.id, author: ADMIN.name });
    const noLog = await raced(activities, () => ask(activitiesFn, 'PUT', { id: ID('a2'), notes: 'x' }), async () => { ok(await ask(activitiesFn, 'DELETE', null, { query: { id: ID('a2') } })); });
    assert.deepEqual([noLog.status, await one(activities, 'a2')], [404, undefined], JSON.stringify(noLog.body));
});

test('LR4 an email deleted and undone keeps its From, To, Cc and Message-ID; a task sent with no status is Open; a blank contact list is none', async () => {
    const four = async (id) => { const a = await one(activities, id); return [a.emailFrom, a.emailTo, a.emailCc, a.emailMessageId, a.contactId, a.contactIds]; };
    await db.insert(activities).values({ id: ID('m1'), orgId: A, type: 'Email', subject: 'Re: quote', notes: 'Hi', ownerId: ADMIN.id, author: ADMIN.name, contactId: ID('c1'), contactIds: [], emailFrom: 'ann@x.test', emailTo: ['jo@acme.test'], emailCc: [], emailMessageId: '<m1@x.test>' });
    const held = await one(activities, 'm1');
    ok(await ask(activitiesFn, 'DELETE', null, { query: { id: ID('m1') } }));
    ok(await ask(activitiesFn, 'POST', { ...held, restore: true }), 201);
    assert.deepEqual(await four('m1'), ['ann@x.test', ['jo@acme.test'], [], '<m1@x.test>', ID('c1'), [ID('c1')]]);
    ok(await ask(activitiesFn, 'PUT', { id: ID('m1'), contactIds: '' }));
    assert.deepEqual((await four('m1')).slice(4), [null, []]);
    ok(await ask(tasksFn, 'POST', { id: ID('t6'), title: 'No status' }), 201);
    ok(await ask(tasksFn, 'POST', { id: ID('t7'), title: 'Made done', completed: true }), 201);
    assert.deepEqual([(await one(tasks, 't6')).status, (await one(tasks, 't7')).status], ['Open', 'Completed']);
    assert.match((await one(tasks, 't7')).completedDate, /^\d{4}-\d\d-\d\d$/, 'done with no day named: the server\'s');
});

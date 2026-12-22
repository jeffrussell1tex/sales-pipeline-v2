// tests/log-writes.test.mjs — what a save of a task or an activity writes (state §0.396, guide §18b210; the batch plan's
// step 51, the server half).
//
// A save writes only the keys its body names, and what the server decided of them: one that wrote the rest of the row as it
// had read it put back a teammate's Complete, or a link a merge had moved, landed in between. A task is done for the first
// time once: the write claims it. The endpoints run on the gate engine's stand-in database, each statement read as drizzle
// writes it; two presses at once run on Postgres in tests/integration/tasks.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './gates/engine.mjs';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');

const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Jo Admin', email: 'jo@acme.com', role: 'Admin', active: true };
const SUE = { ...ME, id: 'usr_2', clerkUserId: 'user_2', name: 'Sue Ray', email: 'sue@acme.com', role: 'User' };
const CHIP = { id: 'c1', name: 'Ann Lee', primary: true };
const TASK = { id: 't1', orgId: 'org_a', title: 'Call', type: 'Call', dueDate: '2026-12-20', status: 'In-Process', completed: false, completedDate: null, assignedTo: 'Jo Admin', ownerId: 'usr_me', accountId: 'x1', opportunityId: null, contactId: 'c1', contacts: [CHIP] };
const LOG = { id: 'a1', orgId: 'org_a', type: 'Call', date: '2026-12-20', subject: null, notes: 'Hi', outcome: null, duration: null, author: 'Jo Admin', ownerId: 'usr_me', accountId: 'x1', opportunityId: null, leadId: null, contactId: 'c1', contactIds: ['c1', 'c2'] };
const LIVE = { accounts: ['x1', 'x2'], contacts: ['c1', 'c2'] };

// One request: the status, the body, every statement, and the row its write set (null: none). claimed: what a claim finds.
const ask = async (f, method, body, { stored = null, claimed = true, role = 'Admin' } = {}) => {
    invalidateRoster();
    const table = f;
    let now = stored;   // the row as it stands: a write that landed is what a later read finds
    Object.assign(G, { ops: [], sql: true, execute: null, auth: { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], error: null },
        rows: (op) => {
            if (op.table === 'users') return [{ ...ME, role }, SUE];
            if (op.table === table) return op.kind === 'insert' ? [op.given] : op.kind === 'update' ? (op.fields && !claimed ? [] : [now = { ...now, ...op.given }]) : now ? [now] : [];
            if (LIVE[op.table] && op.kind === 'select') return LIVE[op.table].filter((id) => op.sql().params.includes(id)).map((id) => ({ id, orgId: 'org_a', name: id, mergeArchived: false }));
            return [];
        } });
    const r = await (await load(f))({ httpMethod: method, headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
    const writes = G.ops.filter((o) => o.table === table && ['insert', 'update'].includes(o.kind));
    const { updatedAt, ...given } = writes.at(-1)?.given || {};
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops, writes, given };
};
const fired = (r) => r.ops.some((o) => o.table === 'webhook_subscriptions');

test('LW1 a task\'s save writes the keys it names, and what was decided of them: a title writes no Complete back; an owner their name; a row gone since is not made again', async () => {
    const put = (body, more) => ask('tasks', 'PUT', { id: 't1', ...body }, { stored: TASK, ...more });
    const title = await put({ title: 'Call Ann' });
    assert.equal(title.status, 200, JSON.stringify(title.body));
    assert.deepEqual(title.given, { title: 'Call Ann' }, 'REGRESSION: a title edit puts back the status, the links and the owner it read');
    assert.deepEqual(title.writes.map((o) => o.kind), ['update'], 'an update of the one row, never an insert');
    assert.match(title.writes[0].sql().text, /where \("tasks"\."id" = \$\d+ and "tasks"\."org_id" = \$\d+\)/);
    assert.deepEqual((await put({ ownerId: 'usr_2', assignedTo: 'Sue Ray' })).given, { assignedTo: 'Sue Ray', ownerId: 'usr_2' });
    assert.deepEqual((await put({ contacts: '' })).given, { contacts: null }, 'a blank names none');
    assert.deepEqual((await put({ contacts: [] })).given, { contacts: [] });
    assert.equal((await put({ contacts: 'c1' })).status, 400, 'any other non-list is refused');
    assert.deepEqual((await put({ status: '' })).given, { status: 'Open' }, 'the column holds none');
    assert.ok((await put({ title: 'x' }, { role: 'User' })).writes[0].sql().params.includes('usr_me'), "a rep's only while still theirs or nobody's");
    // A blank day never empties the one stored: a screen loaded before a teammate's Complete names none.
    assert.deepEqual((await put({ status: 'Open', completed: false, completedDate: null })).given, { status: 'Open', completed: false }, 'REGRESSION: a stale Snooze erased the day the task was done, and its rules ran again');
    assert.deepEqual((await put({ completedDate: '2026-12-01' })).given, { completedDate: '2026-12-01' });
});

test('LW2 a task made with no status is Open, or Completed where it is made done', async () => {
    const made = async (body) => { const r = await ask('tasks', 'POST', { id: 't2', title: 'Call', ...body }); assert.equal(r.status, 201, JSON.stringify(r.body)); return [r.given.status, r.given.completed]; };
    assert.deepEqual(await made({}), ['Open', false], 'REGRESSION: a task sent with no status is a 500');
    assert.deepEqual(await made({ completed: true }), ['Completed', true]);
    assert.deepEqual(await made({ status: 'In-Process' }), ['In-Process', false]);
});

test('LW3 a task is done for the first time once: claimed in the write\'s batch, not done and holding no day; the one that lost its claim, and a task done already, run nothing', async () => {
    const DONE = { id: 't1', status: 'Completed', completed: true, completedDate: '2026-12-22' };
    const first = await ask('tasks', 'PUT', DONE, { stored: TASK });
    assert.deepEqual([first.status, fired(first), first.body.task.completed], [200, true, true]);
    const batch = first.ops.find((o) => o.kind === 'batch');
    assert.deepEqual(batch.list.map((o) => o.kind), ['update', 'update']);
    const { text, params } = batch.list[0].sql();
    assert.match(text, /^update "tasks" set "completed" = \$1, "completed_date" = \$2 where \("tasks"\."id" = \$3 and "tasks"\."org_id" = \$4 and "tasks"\."completed" = \$5 and nullif\(btrim\("tasks"\."completed_date"\), ''\) is null\) returning "id"$/);
    assert.deepEqual(params, [true, '2026-12-22', 't1', 'org_a', false]);
    // Done with no day named: the server's day, so doing it again is no first time.
    const undated = await ask('tasks', 'PUT', { id: 't1', completed: true }, { stored: TASK });
    assert.match(undated.ops.find((o) => o.kind === 'batch').list[0].sql().params[1], /^\d{4}-\d\d-\d\d$/);
    assert.match((await ask('tasks', 'POST', { id: 't2', title: 'Call', completed: true })).given.completedDate, /^\d{4}-\d\d-\d\d$/);
    assert.equal((await ask('tasks', 'POST', { id: 't2', title: 'Call', completed: true, restore: true })).given.completedDate, null, 'an Undo as it was');
    assert.equal((await ask('tasks', 'POST', { id: 't2', title: 'Call' })).given.completedDate, null);
    const reps = (await ask('tasks', 'PUT', DONE, { stored: TASK, role: 'User' })).ops.find((o) => o.kind === 'batch').list.map((o) => o.sql());
    assert.ok(reps.every((q) => /"owner_id"/.test(q.text) && q.params.includes('usr_me')), `REGRESSION: a rep's claim marks a task handed on since — ${reps[0].text}`);
    const second = await ask('tasks', 'PUT', DONE, { stored: TASK, claimed: false });
    assert.deepEqual([second.status, fired(second), second.body.task.completed], [200, false, true], 'REGRESSION: two presses at once run the rules twice');
    for (const [body, stored] of [[{ id: 't1', title: 'x' }, { ...TASK, status: 'Completed', completed: true }], [{ id: 't1', title: 'x' }, TASK], [DONE, { ...TASK, completed: true }]]) {
        const r = await ask('tasks', 'PUT', body, { stored });
        assert.deepEqual([r.status, fired(r), r.ops.some((o) => o.kind === 'batch')], [200, false, false], JSON.stringify(body));
    }
});

test('LW4 an activity\'s save writes the keys it names: its contacts one pair, both or neither; a blank list is none; who logged it never', async () => {
    const put = (body, stored = LOG) => ask('activities', 'PUT', { id: 'a1', ...body }, { stored });
    const notes = await put({ notes: 'Hello' });
    assert.equal(notes.status, 200, JSON.stringify(notes.body));
    assert.deepEqual(notes.given, { notes: 'Hello' }, 'REGRESSION: a notes edit puts back the account and the contacts it read');
    assert.deepEqual(notes.writes.map((o) => o.kind), ['update']);
    assert.match(notes.writes[0].sql().text, /where \("activities"\."id" = \$\d+ and "activities"\."org_id" = \$\d+\)/);
    assert.deepEqual((await put({ notes: 'x' }, { ...LOG, contactIds: [], contactId: 'c1' })).given, { notes: 'x' }, 'an older one keeps its one contact');
    assert.deepEqual((await put({ contactIds: ['c2'] })).given, { contactIds: ['c2'], contactId: 'c2' });
    assert.deepEqual((await put({ contactId: 'c2' })).given, { contactIds: ['c2'], contactId: 'c2' }, 'one contact named alone is that one');
    for (const none of ['', null, []]) assert.deepEqual((await put({ contactIds: none })).given, { contactIds: [], contactId: null }, `REGRESSION: ${JSON.stringify(none)} kept the first contact`);
    assert.equal((await put({ contactIds: 'c1' })).status, 400);
    assert.deepEqual((await put({ author: 'Someone', ownerId: 'usr_me', accountId: 'x2' })).given, { accountId: 'x2' });
    const old = await ask('activities', 'POST', { id: 'a2', type: 'Call', contactIds: null, contactId: 'c1', restore: true });
    assert.deepEqual([old.status, old.given.contactIds, old.given.contactId], [201, ['c1'], 'c1'], 'the Undo of an older one keeps its contact');
});

test('LW5 a delete\'s Undo puts an email\'s From, To, Cc and Message-ID back; no other save writes them', async () => {
    const MAIL = { id: 'a3', type: 'Email', subject: 'Re: quote', notes: 'Hi', emailFrom: 'ann@x.com', emailTo: ['jo@acme.com'], emailCc: [], emailMessageId: '<m1@x.com>' };
    const four = ({ emailFrom, emailTo, emailCc, emailMessageId }) => [emailFrom, emailTo, emailCc, emailMessageId];
    const undo = await ask('activities', 'POST', { ...MAIL, restore: true });
    assert.equal(undo.status, 201, JSON.stringify(undo.body));
    assert.deepEqual(four(undo.given), ['ann@x.com', ['jo@acme.com'], [], '<m1@x.com>'], 'REGRESSION: an email deleted and undone loses who sent it');
    const call = await ask('activities', 'POST', { id: 'a4', type: 'Call', emailFrom: null, emailTo: null, emailCc: null, emailMessageId: null, restore: true });
    assert.deepEqual(four(call.given), [null, null, null, null], 'a call has none');
    assert.deepEqual(four((await ask('activities', 'POST', MAIL)).given), [undefined, undefined, undefined, undefined], 'a new one names none');
    assert.deepEqual((await ask('activities', 'PUT', { id: 'a1', emailFrom: 'b@x.com', notes: 'x' }, { stored: LOG })).given, { notes: 'x' });
});

// tests/lead-claims-server.test.mjs
//
// State §0.373, guide §18b187 — a convert marks its lead in the deal's own request, and a claim request answers only what the
// caller's lead list shows (the batch plan's step 35).
//
// A convert's lead was marked by the screen, once it had heard the deal was made: an answer lost, or come after an org
// switch, left the lead as it was. And a rep's request for a colleague's lead was a 409 where one for no lead was a 404 —
// which ids were leads, told to a member whose list withholds them.
//
// RUNS the handlers on the gate engine's stand-in database (tests/gates/engine.mjs). Real rows: tests/integration/
// opportunities.itest.mjs and lead-requests.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, load } from './gates/engine.mjs';

const G = globalThis.__gates;
const REP = 'user_r', ME = 'usr_r', OLIVE = 'usr_o';
const users = [{ id: ME, clerkUserId: REP, orgId: 'org_a', name: 'Rae Rep', email: 'r@example.test', role: 'User', active: true, profile: {} }];
const LEAD = (ownerId, more = {}) => ({ id: 'l1', orgId: 'org_a', firstName: 'Lu', lastName: 'Lead', status: 'Qualified', convertedAt: null, ownerId, assignedTo: null, score: 50, ...more });

const run = async (f, r, role = 'User') => {
    const handler = await load(f);
    let res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), f, { userId: REP, ...r }, role);
    return { status: x.status, body: JSON.parse(res.body), ops: [...G.ops] };
};

// ── A convert ────────────────────────────────────────────────────────────────

const convert = (body = {}, { lead = LEAD(ME), role, fail = null } = {}) => run('opportunities', { method: 'POST', body: { id: 'd1', opportunityName: 'Lu Lead', account: 'Acme', fromLeadId: 'l1', ...body },
    rows: (op) => {
        if (op.table === 'leads' && fail) throw fail;
        if (op.table === 'users') return users;
        if (op.table === 'opportunities') return op.kind === 'insert' ? [{ ...op.given }] : [];
        if (op.table === 'leads') return op.kind === 'select' ? (lead ? [lead] : []) : [{ ...lead, ...Object.fromEntries(Object.entries(op.given || {}).filter(([, v]) => !v?.queryChunks)) }];   // an update alone since §0.419; what its own SQL works out is no value here
        return [];
    } }, role);
const leadWrites = (r) => r.ops.filter((o) => o.table === 'leads' && o.kind !== 'select');

test('CS1 a deal made from a lead marks it Converted in the same request and hands it back; the deal\'s row never names it', async () => {
    const r = await convert();
    assert.equal(r.status, 201);
    assert.deepEqual([r.body.lead?.id, r.body.lead?.status], ['l1', 'Converted'], 'REGRESSION: left to the screen, which may never hear the deal was made');
    const deal = r.ops.find((o) => o.table === 'opportunities' && o.kind === 'insert').given;
    assert.ok(!('fromLeadId' in deal));
    const stored = r.ops.findIndex((o) => o.table === 'opportunities' && o.kind === 'insert');
    assert.ok(stored >= 0 && r.ops.findIndex((o) => o.table === 'leads') > stored, 'after the deal is stored, never before');
    const fired = r.ops.filter((o) => o.table === 'automations');
    assert.equal(fired.length, 2, 'the deal\'s rules and the conversion\'s');
});

test('CS1 a create from no lead touches none; nor one whose lead id is no id', async () => {
    for (const fromLeadId of [undefined, null, '', 7, { id: 'l1' }]) {
        const r = await convert({ fromLeadId });
        assert.deepEqual([r.status, 'lead' in r.body, r.ops.filter((o) => o.table === 'leads').length], [201, false, 0], JSON.stringify(fromLeadId));
    }
});

test('CS1 the deal stands whatever its lead says: a colleague\'s lead, one that is gone, a failed read — none marked, none handed back', async () => {
    const theirs = await convert({}, { lead: LEAD(OLIVE) });
    assert.deepEqual([theirs.status, 'lead' in theirs.body, leadWrites(theirs).length], [201, false, 0], 'REGRESSION: a rep marked a colleague\'s lead through a deal');
    const gone = await convert({}, { lead: null });
    assert.deepEqual([gone.status, 'lead' in gone.body, leadWrites(gone).length], [201, false, 0]);
    const failed = await convert({}, { fail: new Error('down') });
    assert.deepEqual([failed.status, 'lead' in failed.body], [201, false]);
});

test('CS1 a deal refused marks nothing', async () => {
    const r = await convert({ probability: 400 });
    assert.equal(r.status, 400);
    assert.equal(r.ops.filter((o) => o.table === 'leads').length, 0);
});

// ── A claim request ──────────────────────────────────────────────────────────

const SAME = 'This lead cannot be requested — it was assigned or removed since your list was read.';
const request = (lead, role, hidden = false) => run('lead-requests', { method: 'POST', body: { id: 'r1', leadId: 'l1' }, rows: (op) => ({
    users, leads: lead ? [lead] : [], settings: hidden ? [{ orgId: 'org_a', extra: { unassignedLeadsVisibleToReps: false } }] : [],
    lead_claim_requests: op.kind === 'insert' ? [{ id: 'r1', leadId: 'l1', status: 'pending' }] : [],
})[op.table] || [] }, role);

test('CS2 a rep is answered one thing for a colleague\'s lead, for one their list hides and for none; their own, and one they may ask for, as before', async () => {
    for (const [what, r] of [['a colleague\'s', await request(LEAD(OLIVE))], ['no lead', await request(null)], ['unassigned, hidden from reps', await request(LEAD(null), 'User', true)]])
        assert.deepEqual([r.status, r.body, r.ops.filter((o) => o.kind === 'insert').length], [409, { error: SAME }, 0], `REGRESSION: told apart — ${what}`);
    const mine = await request(LEAD(ME), 'User', true);
    assert.deepEqual([mine.status, mine.body.error], [409, 'This lead is already assigned.']);
    assert.equal((await request(LEAD(null))).status, 201);
});

test('CS2 a role that reads every lead is told which', async () => {
    assert.equal((await request(null, 'Admin')).status, 404);
    assert.deepEqual((await request(LEAD(OLIVE), 'Manager')).body, { error: 'This lead is already assigned.' });
    assert.equal((await request(LEAD(null), 'Admin', true)).status, 201, 'the switch hides them from reps alone');
});

test('CS3 an Approve or Deny of a request resolved since is refused with the request as stored', async () => {
    const stored = { id: 'r1', orgId: 'org_a', leadId: 'l1', requesterId: ME, status: 'approved' };
    const r = await run('lead-requests', { method: 'PUT', body: { id: 'r1', action: 'deny' }, rows: (op) => ({ users, lead_claim_requests: [stored] })[op.table] || [] }, 'Admin');
    assert.deepEqual([r.status, r.body.error, r.body.leadRequest], [409, 'This request was already approved.', stored]);
    // Resolved between its read and its write: the write touches no row, and the answer is the same.
    let reads = 0;
    const raced = await run('lead-requests', { method: 'PUT', body: { id: 'r1', action: 'deny' }, rows: (op) => {
        if (op.table === 'users') return users;
        if (op.table !== 'lead_claim_requests') return [];
        return op.kind === 'select' ? [reads++ ? stored : { ...stored, status: 'pending' }] : [];
    } }, 'Admin');
    assert.deepEqual([raced.status, raced.body.leadRequest], [409, stored]);
});

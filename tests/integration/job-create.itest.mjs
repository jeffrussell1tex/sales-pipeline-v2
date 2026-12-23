// tests/integration/job-create.itest.mjs
// §0.444 against the real test database (the batch plan's step 101): New Job is one request — its customer, its address and its
// job stored by one batch, all or none. It was three: a job refused after the first two left a customer and an address no job
// uses, and two New Jobs (or two quotes) of one new name at the same moment each made the customer. What only a real database
// shows is here: a refused batch keeps nothing, two at once meet at the lock, the primary key's own name is the one the code
// reads, a delete waits for the job being made. Each refusal, and each statement's org: tests/job-create.test.mjs.
//
// The auth mock fakes the SIGN-IN only; every handler, gate and query is the real one.
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { GATES } from './_gates.mjs';

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers['x-test-user'], orgId, userRole: event.headers['x-test-role'], managedReps: [], error: null };
        },
        ...GATES,
    },
});
// No outbound email, text, webhook or automation.
const anyTemplate = new Proxy({}, { get: () => () => ({ subject: '', html: '', text: '' }) });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, { namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: anyTemplate } });
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, { namedExports: { sendSms: async () => ({ success: true }), smsTemplates: anyTemplate, normalizePhone: (p) => p } });
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, { namedExports: { dispatchWebhook: async () => {} } });
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, { namedExports: { dispatchAutomations: async () => {} } });

const { db } = await import('../../db/index.js');
const { handler: jobFn } = await import('../../netlify/functions/dispatch-jobs.mjs');
const { handler: custFn } = await import('../../netlify/functions/dispatch-customers.mjs');
const { handler: toJob } = await import('../../netlify/functions/quote-to-job.mjs');
const { settings, users, accounts, opportunities, quotes, dispatchCustomers, dispatchServiceLocations, dispatchJobs, dispatchJobLineItems, dispatchJobStatusHistory, auditLog } = await import('../../db/schema.js');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_jobcreate_*' — its two orgs, every row id it writes and its members' ids — and ONLY
// this file writes to it (guide §18b25).
const A = 'itest_jobcreate_A', B = 'itest_jobcreate_B', ORGS = [A, B];
const ID = (s) => 'itest_jobcreate_' + s;
const ADMIN = 'clerk_itest_jobcreate_admin', REP = 'clerk_itest_jobcreate_rep', ADMIN_B = 'clerk_itest_jobcreate_b';

const call = async (fn, method, { body, qs, org = A, user = org === B ? ADMIN_B : ADMIN, role = 'Admin' } = {}) => {
    const res = await fn({ httpMethod: method, headers: { 'x-test-org': org, 'x-test-role': role, 'x-test-user': user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), queryStringParameters: qs || {} });
    return { status: res.statusCode, body: JSON.parse(res.body || 'null') };
};
const job = (id, over = {}) => ({ id: ID(id), title: 'Jobcreate ' + id, status: 'unscheduled', ...over });
const create = (id, over, opts) => call(jobFn, 'POST', { body: job(id, over), ...opts });
const press = (q, opts) => call(toJob, 'POST', { body: { quoteId: ID(q) }, ...opts });
const PLACE = { address: '9 Elm St', city: 'Reno', state: 'NV', zip: '89501' };
const rowsOf = (table, org = A) => db.select().from(table).where(eq(table.orgId, org));
const one = async (table, id) => (await db.select().from(table).where(and(eq(table.id, id), eq(table.orgId, A))))[0];
const named = async (name) => (await rowsOf(dispatchCustomers)).filter((c) => c.name === name);
const auditsOf = async (id) => (await db.select().from(auditLog).where(and(eq(auditLog.orgId, A), eq(auditLog.entityId, id)))).map((a) => a.action).sort();
// How many of each this org holds: what a refusal must leave as it was.
const counts = async () => Promise.all([dispatchJobs, dispatchCustomers, dispatchServiceLocations, dispatchJobStatusHistory, auditLog].map(async (t) => (await rowsOf(t)).length));

// Between a create's reads and its batch: `hook` runs the moment the batch is handed over, before it is sent — each of the
// next `times` batches; with `more`, statements added to its end. Another member's write inside the hook goes by execute().
const between = async (hook, press, { times = 1, more } = {}) => {
    const real = db.batch, own = Object.hasOwn(db, 'batch');
    let n = 0;
    db.batch = async (list) => { if (n >= times) return real.call(db, list); n++; await hook?.(n); return real.call(db, more ? [...list, more()] : list); };
    try { const r = await press(); assert.ok(n > 0, 'no batch was sent: nothing was staged'); return { ...r, batches: n }; } finally { if (own) db.batch = real; else delete db.batch; }
};

const TABLES = [dispatchJobStatusHistory, dispatchJobLineItems, dispatchJobs, dispatchServiceLocations, dispatchCustomers, quotes, opportunities, accounts, users, auditLog, settings];
const cleanup = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };
const bRows = async () => Object.fromEntries(await Promise.all([accounts, opportunities, dispatchCustomers, dispatchServiceLocations, dispatchJobs, auditLog].map(async (t, i) => [i, (await rowsOf(t, B)).sort((x, y) => x.id.localeCompare(y.id))])));
let bSeeded;

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values(ORGS.map((o) => ({ id: 'settings_' + o, orgId: o, extra: { dispatchEnabled: true, repsCanUseDispatch: true } })));
    await db.insert(users).values([
        { id: 'usr_itest_jobcreate_admin', orgId: A, clerkUserId: ADMIN, name: 'Ada Jobcreate', email: 'ada@itest-jobcreate.local', role: 'Admin' },
        { id: 'usr_itest_jobcreate_rep', orgId: A, clerkUserId: REP, name: 'Rea Jobcreate', email: 'rea@itest-jobcreate.local', role: 'User' },
        { id: 'usr_itest_jobcreate_b', orgId: B, clerkUserId: ADMIN_B, name: 'Bea Jobcreate', email: 'bea@itest-jobcreate.local', role: 'Admin' },
    ]);
    invalidateRoster();
    const account = (id, name, org = A, more = {}) => ({ id: ID(id), orgId: org, name, accountTier: 'account', ...more });
    await db.insert(accounts).values([account('acc_free', 'Jobcreate Free'), account('acc_race', 'Jobcreate Raced'), account('acc_own', 'Jobcreate Own Name'),
        account('acc_theirs', 'Jobcreate Their Account', A, { ownerId: 'usr_itest_jobcreate_admin' }), account('acc_b', 'Jobcreate Free', B)]);
    const customer = (id, name, n, org = A, more = {}) => ({ id: ID(id), orgId: org, name, customerNumber: `CUST-0${n}`, customerType: 'commercial', ...more });
    await db.insert(dispatchCustomers).values([customer('c1', 'Jobcreate Standing', 901), customer('c_other', 'Jobcreate Other', 902), customer('c_own', 'Jobcreate Own Name', 903),
        customer('c_twin1', 'Jobcreate Twin', 904), customer('c_twin2', 'JOBCREATE TWIN.', 905), customer('c_b', 'Jobcreate Theirs', 901, B)]);
    await db.insert(dispatchServiceLocations).values([['l1', 'c1', A], ['l_other', 'c_other', A], ['l_b', 'c_b', B]].map(([id, c, org]) => ({ id: ID(id), orgId: org, customerId: ID(c), name: 'Dock', address: '1 Main St', city: 'Dallas' })));
    const deal = (id, account, accountId, org = A, more = {}) => ({ id: ID(id), orgId: org, pipelineId: 'pipe_itest', stage: 'Closed Won', opportunityName: 'Deal ' + id, account, accountId: accountId && ID(accountId), ownerId: org === B ? 'usr_itest_jobcreate_b' : 'usr_itest_jobcreate_admin', ...more });
    await db.insert(opportunities).values([
        deal('d_own', 'Jobcreate Old Text', 'acc_own'), deal('d_twin', 'Jobcreate Twin', null), deal('d_gone', 'Jobcreate Gone Co', 'acc_deleted'),
        deal('d_theirs', 'Jobcreate Standing', null), deal('d_reps', 'Jobcreate Standing', null, A, { ownerId: 'usr_itest_jobcreate_rep', salesRep: 'Rea Jobcreate' }),
        ...['q1', 'q2'].map((q) => deal('d_' + q, 'Jobcreate Two Quotes', null)), deal('d_q3', 'Jobcreate Quote And Job', null), deal('d_b', 'Jobcreate Theirs', null, B),
    ]);
    await db.insert(quotes).values([['q1', 'd_q1'], ['q2', 'd_q2'], ['q3', 'd_q3'], ['q_own', 'd_own'], ['q_gone', 'd_gone']].map(([id, d], n) => ({ id: ID(id), orgId: A, opportunityId: ID(d), quoteNumber: `Q-JC-${n + 1}`, version: 1, name: 'Quote ' + id, status: 'Accepted', lineItems: [] })));
    bSeeded = await bRows();
});
after(async () => { await cleanup(); });

test("the primary key a create's id meets is the one the code reads by name — read off the database", async () => {
    const { rows } = await db.execute(sql`select conname from pg_constraint where conrelid = 'dispatch_jobs'::regclass and contype = 'p'`);
    assert.deepEqual(rows.map((r) => r.conname), ['dispatch_jobs_pkey'], "REGRESSION: another org's id would be tried again as a number, then a 500");
});

test('1 — a job with a new customer and a new address: all three stored, linked, answered; a batch refused at its end keeps none of them', async () => {
    const r = await create('j_all', { newCustomer: { name: 'Jobcreate Brand New' }, newLocation: PLACE });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const [c] = await named('Jobcreate Brand New'), j = await one(dispatchJobs, ID('j_all')), l = await one(dispatchServiceLocations, j.locationId);
    assert.deepEqual([j.customerId, l.customerId, l.address, l.isDefault, r.body.customer.id, r.body.location.id, r.body.customerCreated], [c.id, c.id, '9 Elm St', true, c.id, l.id, true]);
    assert.deepEqual([await auditsOf(ID('j_all')), await auditsOf(c.id)], [['dispatch_job.created'], ['dispatch_customer.created', 'dispatch_location.created']]);
    // Everything written, then the batch refused by its last statement — each time it is tried.
    const had = await counts();
    const lost = await between(null, () => create('j_lost', { newCustomer: { name: 'Jobcreate Never' }, newLocation: PLACE }), { times: 9, more: () => db.execute(sql`select 1 / (case when now() is null then 1 else 0 end)`) });
    assert.deepEqual([lost.status, lost.body.code, lost.batches], [409, 'stale', 2], JSON.stringify(lost.body));
    assert.deepEqual(await counts(), had, 'REGRESSION: a customer or an address no job uses');
});

test('1b — a job number another create took meanwhile is taken again: one job, one customer', async () => {
    const r = await between(async () => {
        const numbers = (await rowsOf(dispatchJobs)).map((j) => j.jobNumber).sort(), [, year, n] = numbers.at(-1).split('-');
        await db.insert(dispatchJobs).values({ id: ID('j_number'), orgId: A, jobNumber: `JOB-${year}-${String(Number(n) + 1).padStart(4, '0')}`, customerId: ID('c1'), title: 'Took it' }).execute();
    }, () => create('j_after', { newCustomer: { name: 'Jobcreate Renumbered' } }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.notEqual(r.body.job.jobNumber, (await one(dispatchJobs, ID('j_number'))).jobNumber);
    assert.equal((await named('Jobcreate Renumbered')).length, 1);
});

test('2 — the same create sent twice at once: one of everything; the other is told of it with the job, its customer and its address', async () => {
    for (let k = 0; k < 4; k++) {
        const name = 'Jobcreate Pair ' + k, body = { newCustomer: { name }, newLocation: PLACE };
        const two = await Promise.all([create('j_pair' + k, body), create('j_pair' + k, body)]);
        assert.deepEqual(two.map((r) => r.status).sort(), [201, 409], JSON.stringify(two.map((r) => r.body)));
        const won = two.find((r) => r.status === 201).body, lost = two.find((r) => r.status === 409).body;
        assert.deepEqual([lost.code, lost.job.jobNumber, lost.customer.id, lost.location.id], ['idInUse', won.job.jobNumber, won.customer.id, won.location.id]);
        const [c, ...more] = await named(name);
        assert.deepEqual([c.id, more], [won.customer.id, []], 'REGRESSION: a second customer of one press');
        assert.equal((await rowsOf(dispatchServiceLocations)).filter((l) => l.customerId === c.id).length, 1);
        assert.equal((await rowsOf(dispatchJobStatusHistory)).filter((h) => h.jobId === ID('j_pair' + k)).length, 1);
        assert.deepEqual([await auditsOf(ID('j_pair' + k)), await auditsOf(c.id)], [['dispatch_job.created'], ['dispatch_customer.created', 'dispatch_location.created']]);
    }
});

test('3 — two of one new name at once, three ways — two New Jobs, two quotes, a quote and a New Job: one customer, two jobs on it', async () => {
    const name = (k) => 'Jobcreate Same ' + k;
    const pairs = [0, 1, 2, 3].map((k) => [name(k), () => create(`j_same${k}a`, { newCustomer: { name: name(k) } }), () => create(`j_same${k}b`, { newCustomer: { name: name(k) } })]);
    pairs.push(['Jobcreate Two Quotes', () => press('q1'), () => press('q2')], ['Jobcreate Quote And Job', () => press('q3'), () => create('j_beside', { newCustomer: { name: 'Jobcreate Quote And Job' } })]);
    for (const [who, one1, one2] of pairs) {
        const two = await Promise.all([one1(), one2()]);
        assert.deepEqual(two.map((r) => r.status), [201, 201], `${who}: ${JSON.stringify(two.map((r) => r.body))}`);
        const made = await named(who);
        assert.equal(made.length, 1, `REGRESSION: ${who} — two customers of one new name`);
        assert.deepEqual(two.map((r) => r.body.job.customerId), [made[0].id, made[0].id]);
        assert.deepEqual(two.map((r) => r.body.customerCreated).sort(), [false, true], 'one of them made it, and says so');
    }
    // A customer made on its own beside a New Job of its name: the job takes it — staged, so the two always meet.
    const r = await between(() => call(custFn, 'POST', { body: { id: ID('c_alone'), name: 'Jobcreate Alone' } }).then((x) => assert.equal(x.status, 201, JSON.stringify(x.body))), () => create('j_alone', { newCustomer: { name: 'Jobcreate Alone' } }));
    assert.deepEqual([r.status, r.body.job?.customerId, (await named('Jobcreate Alone')).length], [201, ID('c_alone'), 1], JSON.stringify(r.body));
});

test('4 — two New Jobs for one CRM account: one customer, and the second takes it', async () => {
    const body = { newCustomer: { name: 'Jobcreate Raced', accountId: ID('acc_race') } };
    let first;
    const second = await between(async () => { first = await create('j_acct1', body); }, () => create('j_acct2', body), { times: 1 });
    assert.deepEqual([first.status, second.status], [201, 201], JSON.stringify([first.body, second.body]));
    const made = (await rowsOf(dispatchCustomers)).filter((c) => c.accountId === ID('acc_race'));
    assert.equal(made.length, 1);
    assert.deepEqual([first, second].map((r) => [r.body.job.customerId, r.body.job.accountId]), [[made[0].id, ID('acc_race')], [made[0].id, ID('acc_race')]]);
});

test('5 — the customer, or the address, deleted between the read and the batch: refused by name, nothing stored; after the job, its delete is refused', async () => {
    for (const [part, table, field] of [['customer', dispatchCustomers, 'customerId'], ['address', dispatchServiceLocations, 'locationId']]) {
        const c = ID('c_del_' + part), l = ID('l_del_' + part);
        await db.insert(dispatchCustomers).values({ id: c, orgId: A, name: 'Jobcreate Deleted ' + part, customerNumber: 'CUST-D-' + part, customerType: 'commercial' });
        await db.insert(dispatchServiceLocations).values({ id: l, orgId: A, customerId: c, name: 'Dock', address: '1', city: 'x' });
        const had = await rowsOf(dispatchJobs);
        const gone = part === 'customer' ? c : l, qs = part === 'customer' ? { id: c } : { id: l, resource: 'locations' };
        const r = await between(async () => { await db.delete(table).where(and(eq(table.id, gone), eq(table.orgId, A))).execute(); }, () => create('j_del_' + part, { customerId: c, locationId: l }));
        assert.deepEqual([r.status, r.body.field], [404, field], `REGRESSION: a job on a deleted ${part} — ${JSON.stringify(r.body)}`);
        assert.equal((await rowsOf(dispatchJobs)).length, had.length);
        // Put back, and a job made on it: the delete is refused, naming the job.
        await db.insert(table).values(part === 'customer' ? { id: c, orgId: A, name: 'Jobcreate Deleted ' + part, customerNumber: 'CUST-D-' + part, customerType: 'commercial' } : { id: l, orgId: A, customerId: c, name: 'Dock', address: '1', city: 'x' });
        assert.equal((await create('j_del_' + part, { customerId: c, locationId: l })).status, 201);
        const del = await call(custFn, 'DELETE', { qs });
        assert.equal(del.status, 409, JSON.stringify(del.body));
        assert.ok(await one(table, gone), 'it stands');
        // The two at the same moment: whichever is first, never a job on a record that is gone.
        for (let k = 0; k < 3; k++) {
            const cid = ID(`c_meet_${part}${k}`), lid = ID(`l_meet_${part}${k}`);
            await db.insert(dispatchCustomers).values({ id: cid, orgId: A, name: `Jobcreate Meet ${part}${k}`, customerNumber: `CUST-M-${part}${k}`, customerType: 'commercial' });
            await db.insert(dispatchServiceLocations).values({ id: lid, orgId: A, customerId: cid, name: 'Dock', address: '1', city: 'x' });
            const [made, dropped] = await Promise.all([create(`j_meet_${part}${k}`, { customerId: cid, locationId: lid }), call(custFn, 'DELETE', { qs: part === 'customer' ? { id: cid } : { id: lid, resource: 'locations' } })]);
            assert.deepEqual([made.status, dropped.status].sort(), made.status === 201 ? [201, 409] : [200, 404], JSON.stringify([made.body, dropped.body]));
            assert.equal(!!(await one(table, part === 'customer' ? cid : lid)), made.status === 201);
        }
    }
});

test("6 — a won deal's customer: the one of its account's own name though the deal's text differs, on both paths; a deleted account's id on neither the customer nor the job; two are refused", async () => {
    const had = (await rowsOf(dispatchCustomers)).length;
    let r = await create('j_own', { opportunityId: ID('d_own'), newCustomer: { name: 'Jobcreate Old Text', forDeal: true } });
    assert.deepEqual([r.status, r.body.job?.customerId, r.body.job?.accountId, r.body.customerCreated], [201, ID('c_own'), ID('acc_own'), false], JSON.stringify(r.body));
    r = await press('q_own');
    assert.deepEqual([r.status, r.body.job?.customerId, r.body.job?.accountId, r.body.customerCreated], [201, ID('c_own'), ID('acc_own'), false], JSON.stringify(r.body));
    assert.equal((await rowsOf(dispatchCustomers)).length, had, 'REGRESSION: a second customer beside the one of the account’s own name');
    r = await create('j_gone', { opportunityId: ID('d_gone'), newCustomer: { name: 'Jobcreate Gone Co', forDeal: true } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual([(await one(dispatchCustomers, r.body.job.customerId)).accountId, r.body.job.accountId, r.body.customerCreated], [null, null, true]);
    const quoted = await press('q_gone');
    assert.deepEqual([quoted.status, quoted.body.job?.customerId, quoted.body.job?.accountId], [201, r.body.job.customerId, null], 'the quote takes the customer New Job made');
    const before = await counts();
    for (const body of [{ newCustomer: { name: 'x', forDeal: true } }, { newCustomer: { name: 'Jobcreate Unrelated' } }, { customerId: ID('c1') }]) {
        r = await create('j_twin', { opportunityId: ID('d_twin'), ...body });
        assert.deepEqual([r.status, r.body.code, r.body.customers?.map((c) => c.id).sort()], [409, 'dealCustomers', [ID('c_twin1'), ID('c_twin2')]], JSON.stringify(r.body));
    }
    assert.deepEqual(await counts(), before);
});

test("7 — a job's deal and its customer moved by two members at once: one lands, the other is refused, and the pair stored is one the rule allows", async () => {
    for (let k = 0; k < 4; k++) {
        const id = ID('j_move' + k);
        assert.equal((await create('j_move' + k, { customerId: ID('c_twin1') })).status, 201);
        const [deal, customer] = await Promise.all([call(jobFn, 'PUT', { qs: { id }, body: { opportunityId: ID('d_twin') } }), call(jobFn, 'PUT', { qs: { id }, body: { customerId: ID('c_other') } })]);
        assert.deepEqual([deal.status, customer.status].sort(), [200, 409], JSON.stringify([deal.body, customer.body]));
        const j = await one(dispatchJobs, id);
        assert.deepEqual([j.customerId, j.opportunityId], deal.status === 200 ? [ID('c_twin1'), ID('d_twin')] : [ID('c_other'), null], 'REGRESSION: a job on a deal and a customer neither save judged together');
    }
});

test("8 — a rep where reps use Dispatch: another rep's deal is one that is not there, on the create and on the ask; their own answers", async () => {
    const rep = { user: REP, role: 'User' }, before = await counts();
    let r = await create('j_rep', { customerId: ID('c1'), opportunityId: ID('d_theirs') }, rep);
    assert.deepEqual([r.status, r.body.field], [404, 'opportunityId'], JSON.stringify(r.body));
    assert.deepEqual(await counts(), before);
    assert.deepEqual((await call(jobFn, 'GET', { qs: { dealCustomers: ID('d_theirs') }, ...rep })).body, { hold: null });
    r = await call(jobFn, 'GET', { qs: { dealCustomers: ID('d_reps') }, ...rep });
    assert.deepEqual([r.body.hold, r.body.deal.customer.id], [null, ID('c1')], JSON.stringify(r.body));
    assert.equal((await create('j_rep', { customerId: ID('c1'), opportunityId: ID('d_reps') }, rep)).status, 201);
});

test("9 — org B naming org A's customer, address, account and deal is refused; an address is its own customer's; and B stands as seeded", async () => {
    const b = { org: B }, before = await counts();
    for (const [body, status, field] of [[{ customerId: ID('c1') }, 404, 'customerId'], [{ customerId: ID('c_b'), locationId: ID('l1') }, 404, 'locationId'],
        [{ customerId: ID('c_b'), newCustomer: undefined, opportunityId: ID('d_own') }, 404, 'opportunityId'], [{ newCustomer: { name: 'x', accountId: ID('acc_free') } }, 404, 'accountId']]) {
        const r = await create('j_b', body, b);
        assert.deepEqual([r.status, r.body.field], [status, field], `REGRESSION: ${JSON.stringify(body)} — ${JSON.stringify(r.body)}`);
    }
    assert.deepEqual((await call(jobFn, 'GET', { qs: { dealCustomers: ID('d_own') }, ...b })).body, { hold: null });
    // Its create with org A's job id: the words alone.
    assert.deepEqual(await create('j_all', { newCustomer: { name: 'Jobcreate B New' } }, b), { status: 409, body: { error: 'That job id is already in use.' } });
    const stray = await create('j_stray', { customerId: ID('c1'), locationId: ID('l_other') });
    assert.deepEqual([stray.status, stray.body.field], [400, 'locationId'], "REGRESSION: a job at another customer's address");
    assert.deepEqual(await counts(), before);
    assert.deepEqual(await bRows(), bSeeded);
});

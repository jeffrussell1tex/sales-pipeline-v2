// tests/integration/dispatch-create.itest.mjs
// §0.290 against the real test database (OPEN_ITEMS §4.8, §0.289's found (1); Jeff, 23 Nov: "Fix New Job resend"): New Job
// sends up to three creates — a customer, its address, the job — and keeps each id after an answer that proved nothing, so a
// press again sends the same create (§0.263). Each was an upsert of the whole row: another member's change in between — a
// job scheduled and given a crew, a customer marked do-not-service, an address's gate code — was written over by the
// create's values, unchecked. Now each is a create: an id this org holds is 409 code 'idInUse' with the row as stored,
// nothing written, before any link is asked; another org's id the words alone. Since §0.291 (Jeff, 23 Nov: "Fix the other
// five") the five other Dispatch creates too: technicians, vehicles, equipment units, schedule blocks, service plans.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
process.env.URL = 'https://itest-dispatch-create.example.com';
delete process.env.APP_URL;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const gate  = await import('../../netlify/functions/_roleGate.mjs');

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers['x-test-user'] || 'clerk_itest_dispatch_create', orgId, userRole: event.headers['x-test-role'] || 'Dispatcher', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: gate.requireWrite, requireRole: gate.requireRole,
    },
});
const mails = [];
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: {
        sendEmail: async (o) => { mails.push(o); return { success: true, id: 'test' }; },
        emailTemplates: {
            customerAppointmentConfirmed: (d) => ({ subject: `CONFIRM ${d.jobTitle}`, html: '<p></p>' }),
            customerTechOnTheWay:         (d) => ({ subject: `ONTHEWAY ${d.jobTitle}`, html: '<p></p>' }),
        },
    },
});
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, {
    namedExports: { sendSms: async () => ({ success: true }), smsTemplates: {}, normalizePhone: (p) => p },
});
for (const k of ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']) delete process.env[k];

// The staged landing: once, when armed, the moment the press's first read of its own id answers (the look), before the handler
// goes on. The landing writes by execute(), never through the then it holds.
let armed = null;
const { QueryPromise } = await import('drizzle-orm');
const realThen = QueryPromise.prototype.then;
QueryPromise.prototype.then = function (ok, bad) {
    if (armed && typeof this.toSQL === 'function' && /^select /.test(this.toSQL().sql) && /from "dispatch_(jobs|customers|service_locations|technicians|vehicles|equipment|schedule_blocks|service_plans)"/.test(this.toSQL().sql)) {
        const h = armed; armed = null;
        return realThen.call(this, async (rows) => { await h(); return rows; }).then(ok, bad);
    }
    return realThen.call(this, ok, bad);
};
const { db } = await import('../../db/index.js');
const { handler: jobsFn } = await import('../../netlify/functions/dispatch-jobs.mjs');
const { handler: custFn } = await import('../../netlify/functions/dispatch-customers.mjs');
const FIVE_FN = Object.fromEntries(await Promise.all(['technicians', 'vehicles', 'equipment', 'schedule-blocks', 'service-plans'].map(async (f) => [f, (await import(`../../netlify/functions/dispatch-${f}.mjs`)).handler])));
const { users, dispatchVehicles, dispatchEquipment, dispatchScheduleBlocks, dispatchServicePlans, settings, dispatchJobs, dispatchJobStatusHistory, dispatchCustomers, dispatchServiceLocations, dispatchTechnicians, accounts, auditLog } = await import('../../db/schema.js');
const { eq, and, sql } = await import('drizzle-orm');

// ORG NAMESPACE: this file owns 'itest_dispatch_create_*', and only this file writes to it.
const A = 'itest_dispatch_create_A';
const B = 'itest_dispatch_create_B';
const ID = (t) => `itest_dispatch_create_${t}`;
const CUST = { [A]: ID('cust_a'), [B]: ID('cust_b') };
const ACCT = ID('acct'), TAKEN = ID('acct_taken');

const post = (fn, body, { org = A, qs = {}, role = 'Dispatcher', user = 'clerk_itest_dispatch_create_one' } = {}) => fn({
    httpMethod: 'POST', headers: { 'x-test-org': org, 'x-test-role': role, 'x-test-user': user, 'content-type': 'application/json' },
    body: JSON.stringify(body), queryStringParameters: qs,
}).then((r) => ({ status: r.statusCode, body: JSON.parse(r.body) }));
const LOC = { qs: { resource: 'locations' } };
const rowOf = async (table, id, org = A) => (await db.select().from(table).where(and(eq(table.id, id), eq(table.orgId, org))))[0];
const historyOf = async (id) => (await db.select().from(dispatchJobStatusHistory).where(eq(dispatchJobStatusHistory.jobId, id))).map((h) => [h.fromStatus, h.toStatus, h.note]);
const auditsOf = async (id) => (await db.select().from(auditLog).where(and(eq(auditLog.orgId, A), eq(auditLog.entityId, id)))).map((a) => a.action).sort();

const cleanup = async () => {
    for (const o of [A, B]) {
        await db.delete(dispatchJobStatusHistory).where(eq(dispatchJobStatusHistory.orgId, o));
        await db.delete(dispatchJobs).where(eq(dispatchJobs.orgId, o));
        await db.delete(dispatchServiceLocations).where(eq(dispatchServiceLocations.orgId, o));
        await db.delete(dispatchCustomers).where(eq(dispatchCustomers.orgId, o));
        await db.delete(dispatchScheduleBlocks).where(eq(dispatchScheduleBlocks.orgId, o));
        await db.delete(dispatchServicePlans).where(eq(dispatchServicePlans.orgId, o));
        await db.delete(dispatchEquipment).where(eq(dispatchEquipment.orgId, o));
        await db.delete(dispatchVehicles).where(eq(dispatchVehicles.orgId, o));
        await db.delete(users).where(eq(users.orgId, o));
        await db.delete(dispatchTechnicians).where(eq(dispatchTechnicians.orgId, o));
        await db.delete(accounts).where(eq(accounts.orgId, o));
        await db.delete(settings).where(eq(settings.orgId, o));
        await db.delete(auditLog).where(eq(auditLog.orgId, o));
    }
};
before(async () => {
    await cleanup();
    await db.insert(settings).values([A, B].map((o) => ({ id: 'settings_' + o, orgId: o, companyName: 'Itest Create ' + o, extra: { dispatchEnabled: true, customerNotifications: { enabled: true, statusLink: true } } })));
    await db.insert(dispatchCustomers).values([A, B].map((o) => ({ id: CUST[o], orgId: o, name: 'Itest Create Customer', customerNumber: 'CUST-0900', contactEmail: 'c@itest-dispatch-create.local', customerType: 'commercial' })));
    await db.insert(dispatchTechnicians).values({ id: ID('tech'), orgId: A, firstName: 'Itest', lastName: 'Tech' });
    await db.insert(accounts).values([{ id: ACCT, orgId: A, name: 'Itest Create Account' }, { id: TAKEN, orgId: A, name: 'Itest Create Taken' }]);
});
after(async () => { armed = null; QueryPromise.prototype.then = realThen; await cleanup(); });

// The body New Job sends.
const JOB = (id, more = {}) => ({ id, customerId: CUST[A], locationId: null, accountId: null, title: 'Boiler', trade: null, jobType: null, priority: 'normal', status: 'unscheduled',
    durationMinutes: 120, crewSize: 1, minLicense: null, needSkills: [], scheduledDate: null, opportunityId: null, equipmentIds: [], requiredVehicleType: null, servicePlanId: null, planDueDate: null, ...more });

test("a job created, its answer lost, scheduled by another member, sent again: 409 'idInUse' with the job as stored — nothing written, no move, no audit, no notice", async () => {
    const id = ID('job');
    const first = await post(jobsFn, JOB(id));
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const moved = { status: 'scheduled', scheduledDate: '2026-11-26', scheduledStart: '08:00', scheduledEnd: '10:00', timeSlot: 'exact', assignedTechId: ID('tech'), techNotes: 'Gate 4' };
    await db.update(dispatchJobs).set({ ...moved, updatedAt: new Date() }).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, A)));
    const stands = await rowOf(dispatchJobs, id);
    mails.length = 0;
    const again = await post(jobsFn, JOB(id), { user: 'clerk_itest_dispatch_create_two' });
    assert.deepEqual(await rowOf(dispatchJobs, id), stands, 'REGRESSION: a New Job sent again wrote over another member\'s schedule');
    assert.equal(again.status, 409, JSON.stringify(again.body));
    assert.deepEqual([again.body.code, again.body.error], ['idInUse', 'That job id is already in use.']);
    assert.deepEqual([again.body.job.id, again.body.job.status, again.body.job.scheduledStart, again.body.job.assignedTechId, again.body.job.coTechIds], [id, 'scheduled', '08:00', ID('tech'), []], 'the job as stored, read as a GET reads it');
    assert.deepEqual(await historyOf(id), [[null, 'unscheduled', 'Job created']]);
    assert.deepEqual(await auditsOf(id), ['dispatch_job.created']);
    assert.equal(mails.length, 0);
});

test('§0.445 a job at an address its customer has on file takes that one, a second job too; what it made is said with it, by name — and when that cannot be written, nothing is made', async () => {
    const at = { address: '9 Elm St', city: 'Reno', state: 'NV', zip: '89501' }, places = async () => (await db.select().from(dispatchServiceLocations).where(eq(dispatchServiceLocations.orgId, A))).filter((l) => l.address === at.address);
    const create = (tag, place = at) => { const { locationId: _none, ...body } = JOB(ID(tag)); return post(jobsFn, { ...body, newLocation: place }); };
    const first = await create('at1'), second = await create('at2', { address: '9 ELM  st', city: 'reno' });
    assert.deepEqual([first.status, second.status], [201, 201], JSON.stringify([first.body, second.body]));
    const [place, ...more] = await places();
    assert.deepEqual([more.length, first.body.job.locationId, second.body.job.locationId, second.body.location.id], [0, place.id, place.id, place.id], 'REGRESSION: a second copy of an address on file');
    const said = async () => (await db.select().from(auditLog).where(eq(auditLog.orgId, A))).filter((a) => a.action === 'dispatch_location.created' && a.entityName === '9 Elm St').length;
    assert.deepEqual([await said(), await auditsOf(ID('at1')), await auditsOf(ID('at2'))], [1, ['dispatch_job.created'], ['dispatch_job.created']]);
    // The batch's last statement refused: the audit row, the job and its address are undone together.
    const real = db.batch, own = Object.hasOwn(db, 'batch');
    db.batch = (list) => real.call(db, [...list, db.execute(sql`select 1 / (case when now() is null then 1 else 0 end)`)]);
    let lost;
    try { lost = await create('at3', { ...at, address: '10 Elm St' }); } finally { if (own) db.batch = real; else delete db.batch; }
    assert.equal(lost.status, 409, JSON.stringify(lost.body));
    assert.deepEqual([await rowOf(dispatchJobs, ID('at3')), await auditsOf(ID('at3')), (await db.select().from(dispatchServiceLocations).where(eq(dispatchServiceLocations.orgId, A))).filter((l) => l.address === '10 Elm St')], [undefined, [], []]);
});

test('a customer and an address sent again over another member\'s edits: 409 idInUse with each as stored, nothing written', async () => {
    const cid = ID('cust_new'), lid = ID('loc_new');
    assert.equal((await post(custFn, { id: cid, name: 'New Co', accountId: null })).status, 201);
    await db.update(dispatchCustomers).set({ doNotService: true, doNotServiceReason: 'Unpaid', contactName: 'Ann', name: 'New Co Ltd' }).where(and(eq(dispatchCustomers.id, cid), eq(dispatchCustomers.orgId, A)));
    const cust = await rowOf(dispatchCustomers, cid);
    const c2 = await post(custFn, { id: cid, name: 'New Co', accountId: null });
    assert.deepEqual(await rowOf(dispatchCustomers, cid), cust, 'REGRESSION: a customer created again lost its do-not-service');
    assert.deepEqual([c2.status, c2.body.code, c2.body.error], [409, 'idInUse', 'That customer id is already in use.']);
    assert.deepEqual([c2.body.customer.id, c2.body.customer.name, c2.body.customer.doNotService, c2.body.customer.contactName], [cid, 'New Co Ltd', true, 'Ann']);
    assert.deepEqual(await auditsOf(cid), ['dispatch_customer.created']);

    const body = { id: lid, customerId: cid, name: '1 Elm', address: '1 Elm', city: 'Reno', state: null, zip: null, isDefault: true };
    assert.equal((await post(custFn, body, LOC)).status, 201);
    await db.update(dispatchServiceLocations).set({ gateCode: '4411', notes: 'Dog' }).where(and(eq(dispatchServiceLocations.id, lid), eq(dispatchServiceLocations.orgId, A)));
    const loc = await rowOf(dispatchServiceLocations, lid);
    const audits = await auditsOf(cid);
    const l2 = await post(custFn, { ...body, isDefault: false }, LOC);
    assert.deepEqual(await rowOf(dispatchServiceLocations, lid), loc, 'REGRESSION: an address created again lost its gate code');
    assert.deepEqual([l2.status, l2.body.code, l2.body.error, l2.body.location.id, l2.body.location.gateCode], [409, 'idInUse', 'That location id is already in use.', lid, '4411']);
    assert.deepEqual(await auditsOf(cid), audits);
});

test('an id held answers before any link is asked: an account, a customer or a customer\'s account gone or taken since is no refusal of a create that landed', async () => {
    const id = ID('job_links'), cid = ID('cust_links'), gone = ID('cust_gone'), lid = ID('loc_links');
    assert.equal((await post(jobsFn, JOB(id, { accountId: ACCT }))).status, 201);
    assert.equal((await post(custFn, { id: cid, name: 'Linked', accountId: ACCT })).status, 201);
    assert.equal((await post(custFn, { id: gone, name: 'Gone' })).status, 201);
    assert.equal((await post(custFn, { id: lid, customerId: gone, name: 'x', address: 'x', city: 'y' }, LOC)).status, 201);
    await db.update(dispatchJobs).set({ accountId: null }).where(eq(dispatchJobs.id, id));
    await db.update(dispatchCustomers).set({ accountId: null }).where(eq(dispatchCustomers.id, cid));
    await db.delete(accounts).where(and(eq(accounts.id, ACCT), eq(accounts.orgId, A)));
    await db.delete(dispatchCustomers).where(and(eq(dispatchCustomers.id, gone), eq(dispatchCustomers.orgId, A)));
    assert.ok(await rowOf(dispatchServiceLocations, lid), 'the location stands without its customer (no foreign key)');
    // A customer whose account another customer stands for since: it was made first, and is answered as made.
    const tid = ID('cust_taken');
    assert.equal((await post(custFn, { id: tid, name: 'Taken', accountId: TAKEN })).status, 201);
    await db.update(dispatchCustomers).set({ accountId: null }).where(eq(dispatchCustomers.id, tid));
    assert.equal((await post(custFn, { id: ID('cust_taker'), name: 'Taker', accountId: TAKEN })).status, 201);
    for (const [fn, body, opts] of [[jobsFn, JOB(id, { accountId: ACCT }), {}], [custFn, { id: cid, name: 'Linked', accountId: ACCT }, {}],
        [custFn, { id: lid, customerId: gone, name: 'x', address: 'x', city: 'y' }, LOC], [custFn, { id: tid, name: 'Taken', accountId: TAKEN }, {}]]) {
        const r = await post(fn, body, opts);
        assert.deepEqual([r.status, r.body.code], [409, 'idInUse'], JSON.stringify(r.body));
    }
    // Not held, a link named that is not this org's is still the 404, and an account taken the 409 naming who holds it.
    const taken = await post(custFn, { id: ID('cust_taken_new'), name: 'Taken', accountId: TAKEN });
    assert.deepEqual([taken.status, taken.body.field, taken.body.code], [409, 'accountId', undefined]);
    const r = await post(jobsFn, JOB(ID('job_links_new'), { accountId: ACCT }));
    assert.deepEqual([r.status, r.body.field], [404, 'accountId']);
});

test('two of one create at once, a few times over: one lands, the other is idInUse with it — one row, one number, one "Job created", one audit', async () => {
    const madeAt = async () => (await auditsOf(CUST[A])).filter((a) => a === 'dispatch_location.created').length, before = await madeAt();
    for (let k = 0; k < 4; k++) {
        const id = ID('job_pair' + k), cid = ID('cust_pair' + k), lid = ID('loc_pair' + k);
        for (const [fn, body, opts, key, table] of [[jobsFn, JOB(id), {}, 'job', dispatchJobs], [custFn, { id: cid, name: 'Pair ' + k }, {}, 'customer', dispatchCustomers],
            [custFn, { id: lid, customerId: CUST[A], name: 'x', address: 'x', city: 'y' }, LOC, 'location', dispatchServiceLocations]]) {
            const two = await Promise.all([post(fn, body, opts), post(fn, body, opts)]);
            assert.deepEqual(two.map((r) => r.status).sort(), [201, 409], JSON.stringify(two.map((r) => r.body)));
            const locAudits = await madeAt();
            if (key === 'location') assert.equal(locAudits, before + k + 1, 'one audit a location');
            const won = two.find((r) => r.status === 201).body[key], lost = two.find((r) => r.status === 409).body;
            assert.equal(lost.code, 'idInUse');
            assert.equal(lost[key].id, won.id);
            const stored = await rowOf(table, body.id);
            for (const n of ['jobNumber', 'customerNumber']) if (n in won) assert.deepEqual([won[n], lost[key][n]], [stored[n], stored[n]], 'REGRESSION: the second press\'s number over the first\'s');
        }
        assert.deepEqual(await historyOf(id), [[null, 'unscheduled', 'Job created']]);
        assert.deepEqual(await auditsOf(id), ['dispatch_job.created']);
        assert.deepEqual(await auditsOf(cid), ['dispatch_customer.created']);
    }
});

test("another org's id is refused in the words alone — no code, no row, nothing written in either org", async () => {
    const id = ID('job_b'), cid = ID('cust_b2'), lid = ID('loc_b');
    assert.equal((await post(jobsFn, JOB(id, { customerId: CUST[B], title: "B's" }), { org: B })).status, 201);
    assert.equal((await post(custFn, { id: cid, name: "B's" }, { org: B })).status, 201);
    assert.equal((await post(custFn, { id: lid, customerId: CUST[B], name: "B's", address: 'x', city: 'y' }, { org: B, qs: LOC.qs })).status, 201);
    const bs = [await rowOf(dispatchJobs, id, B), await rowOf(dispatchCustomers, cid, B), await rowOf(dispatchServiceLocations, lid, B)];
    for (const [fn, body, opts, words] of [[jobsFn, JOB(id), {}, 'That job id is already in use.'], [custFn, { id: cid, name: "A's" }, {}, 'That customer id is already in use.'],
        [custFn, { id: lid, customerId: CUST[A], name: "A's", address: 'x', city: 'y' }, LOC, 'That location id is already in use.']]) {
        const r = await post(fn, body, opts);
        assert.deepEqual([r.status, r.body], [409, { error: words }]);
    }
    assert.deepEqual([await rowOf(dispatchJobs, id, B), await rowOf(dispatchCustomers, cid, B), await rowOf(dispatchServiceLocations, lid, B)], bs);
    for (const [t, i] of [[dispatchJobs, id], [dispatchCustomers, cid], [dispatchServiceLocations, lid]]) assert.equal(await rowOf(t, i, A), undefined);
    assert.deepEqual([await historyOf(id), await auditsOf(id), await auditsOf(cid)], [[[null, 'unscheduled', 'Job created']], [], []]);
});

test('creates of different ids at once all land, each its own number — a number taken meanwhile is tried again, never a create that wrote nothing', async () => {
    const jobs = await Promise.all([0, 1, 2, 3].map((k) => post(jobsFn, JOB(ID('job_many' + k)))));
    assert.deepEqual(jobs.map((r) => r.status), [201, 201, 201, 201], JSON.stringify(jobs.map((r) => r.body)));
    assert.equal(new Set(jobs.map((r) => r.body.job.jobNumber)).size, 4);
    const custs = await Promise.all([0, 1, 2, 3].map((k) => post(custFn, { id: ID('cust_many' + k), name: 'Many ' + k })));
    assert.deepEqual(custs.map((r) => r.status), [201, 201, 201, 201], JSON.stringify(custs.map((r) => r.body)));
    assert.equal(new Set(custs.map((r) => r.body.customer.customerNumber)).size, 4);
});

test('a job created already scheduled confirms its appointment once — not again when the create is sent again, nor by the other of two at once', async () => {
    const at = { status: 'scheduled', scheduledDate: '2026-11-27', scheduledStart: '09:00', scheduledEnd: '11:00', timeSlot: 'exact', assignedTechId: ID('tech') };
    mails.length = 0;
    const id = ID('job_told');
    assert.equal((await post(jobsFn, JOB(id, at))).status, 201);
    assert.equal(mails.length, 1, 'told once');
    const { publicToken } = await rowOf(dispatchJobs, id);
    assert.ok(publicToken);
    assert.equal((await post(jobsFn, JOB(id, at))).status, 409);
    const pair = ID('job_told_pair');
    const two = await Promise.all([post(jobsFn, JOB(pair, at)), post(jobsFn, JOB(pair, at))]);
    assert.deepEqual(two.map((r) => r.status).sort(), [201, 409]);
    assert.equal(mails.length, 2, 'REGRESSION: a create sent again told the customer again');
    assert.equal((await rowOf(dispatchJobs, id)).publicToken, publicToken);
});

// The other of two at once, staged: the winner's row lands after the press's own look for it — at its link check — so the
// insert finds the id taken and the answer is the second look's.
test('a create that lands between the press\'s look and its insert: idInUse with it, read after the insert wrote nothing', async () => {
    for (const [fn, body, opts, key, table, row] of [
        [jobsFn, JOB(ID('job_between')), {}, 'job', dispatchJobs, { id: ID('job_between'), orgId: A, jobNumber: 'JOB-BETWEEN-1', customerId: CUST[A], title: 'Theirs', status: 'unscheduled' }],
        [custFn, { id: ID('cust_between'), name: 'Mine' }, {}, 'customer', dispatchCustomers, { id: ID('cust_between'), orgId: A, customerNumber: 'CUST-BETWEEN-1', name: 'Theirs', customerType: 'commercial' }],
        [custFn, { id: ID('loc_between'), customerId: CUST[A], name: 'Mine', address: 'x', city: 'y' }, LOC, 'location', dispatchServiceLocations, { id: ID('loc_between'), orgId: A, customerId: CUST[A], name: 'Theirs', address: '9', city: 'z' }]]) {
        let landed = false;
        armed = async () => { await db.insert(table).values(row).execute(); landed = true; };
        const r = await post(fn, body, opts);
        assert.equal(landed, true, key + ': it landed after the look');
        assert.deepEqual([r.status, r.body.code, r.body[key]?.id], [409, 'idInUse', body.id], JSON.stringify(r.body));
        // Since §0.444 a job's answer holds its customer and its address (none here) as stored too.
        if (key === 'job') assert.deepEqual([r.body.customer?.id, r.body.location], [CUST[A], null]);
        assert.equal((await rowOf(table, body.id))[key === 'job' ? 'title' : 'name'], 'Theirs', 'nothing written over it');
    }
});

// ── §0.291: the five other creates ──
// Each: its create as its screen sends it, what another member does to the row since (and what must stand), the key its
// answer holds the row under, its words, its audit's entity and action.
const FIVE = (tag) => [
    { fn: 'technicians', key: 'technician', table: dispatchTechnicians, audit: 'dispatch_technician', words: 'That technician id is already in use.',
        body: { id: ID('tech_' + tag), firstName: 'Ann', lastName: 'Lee', userId: null, email: '', phone: '', employmentType: 'employee', status: 'active', homeZip: '', skills: [], laborRate: null, overtimeRate: null, assignedVehicleId: null, notes: '', workingHours: {} },
        moved: { userId: 'clerk_itest_dispatch_create_member_' + tag, status: 'on_leave', licenseLevel: 'master', notes: 'Back in May' } },
    { fn: 'vehicles', key: 'vehicle', table: dispatchVehicles, audit: 'dispatch_vehicle', words: 'That vehicle id is already in use.',
        body: { id: ID('veh_' + tag), name: 'Van 1', type: 'van', status: 'available' },
        moved: { status: 'out_of_service', assignedTechId: ID('tech'), licensePlate: 'ABC 123' } },
    { fn: 'equipment', key: 'item', table: dispatchEquipment, audit: 'dispatch_equipment', words: 'That equipment id is already in use.',
        body: { id: ID('eq_' + tag), name: 'Gauge', category: 'hvac', status: 'available' },
        moved: { status: 'checked_out', checkedOutToId: ID('tech'), checkedOutAt: new Date('2026-11-20T10:00:00Z'), serialNumber: 'S-9' } },
    { fn: 'schedule-blocks', key: 'block', table: dispatchScheduleBlocks, audit: 'dispatch_block', words: 'That block id is already in use.',
        body: { id: ID('blk_' + tag), techId: ID('tech'), blockType: 'bt_pto', startDate: '2026-12-01', endDate: '2026-12-05', allDay: true, startTime: '', endTime: '', title: '', notes: '' },
        moved: { endDate: '2026-12-02', blockType: 'bt_sick', notes: 'Back early' } },
    { fn: 'service-plans', key: 'plan', table: dispatchServicePlans, audit: 'dispatch_plan', words: 'That plan id is already in use.',
        body: { id: ID('plan_' + tag), name: 'Gold', cadence: 'annual', active: true, coveredJobTypes: [], leadDays: 14, renewalLeadDays: 60, anchorMode: 'fixed' },
        moved: { active: false, price: '120.00', discountPercent: '10.00', notes: 'Retired' } },
];

test("§0.291 the five other creates: sent again over another member's change, each is 409 'idInUse' with the row as stored — nothing written, no second audit", async () => {
    for (const c of FIVE('again')) {
        const first = await post(FIVE_FN[c.fn], c.body, { role: 'Admin' });
        assert.equal(first.status, 201, `${c.fn}: ${JSON.stringify(first.body)}`);
        await db.update(c.table).set(c.moved).where(and(eq(c.table.id, c.body.id), eq(c.table.orgId, A)));
        const stands = await rowOf(c.table, c.body.id);
        const again = await post(FIVE_FN[c.fn], c.body, { role: 'Admin', user: 'clerk_itest_dispatch_create_two' });
        assert.deepEqual(await rowOf(c.table, c.body.id), stands, `REGRESSION: ${c.fn}: a create sent again wrote over another member's change`);
        assert.deepEqual([again.status, again.body.code, again.body.error, again.body[c.key]?.id], [409, 'idInUse', c.words, c.body.id], c.fn);
        for (const [k, v] of Object.entries(c.moved)) if (typeof v === 'string') assert.equal(String(again.body[c.key][k]), v, `${c.fn}: ${k} as stored`);
        assert.deepEqual(await auditsOf(c.body.id), [`${c.audit}.created`], c.fn);
    }
});

test('§0.291 a technician create sent again names the member the login is as stored; a link gone or a login taken since is no refusal of a create that landed', async () => {
    await db.insert(users).values({ id: ID('usr_mem'), orgId: A, clerkUserId: 'clerk_itest_dispatch_create_mem', name: 'Mem Ber', email: 'm@itest-dispatch-create.local', role: 'Technician', active: true });
    const t = { ...FIVE('link')[0].body, userId: ID('usr_mem') };
    const veh = FIVE('gone')[1].body, eq1 = { ...FIVE('gone')[2].body, checkedOutToId: ID('tech_away') }, blk = { ...FIVE('gone')[3].body, techId: ID('tech_away') };
    await db.insert(dispatchTechnicians).values({ id: ID('tech_away'), orgId: A, firstName: 'A', lastName: 'Way' });
    // The app's picker sends a member's app id ('usr_…'); this org's member is read by it.
    const made = await post(FIVE_FN.technicians, { ...t, userId: 'clerk_itest_dispatch_create_mem' }, { role: 'Admin' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal(made.body.technician.memberId, ID('usr_mem'));
    assert.equal((await post(FIVE_FN.vehicles, { ...veh, assignedTechId: ID('tech_away') }, { role: 'Admin' })).status, 201);
    assert.equal((await post(FIVE_FN.equipment, eq1, { role: 'Admin' })).status, 201);
    assert.equal((await post(FIVE_FN['schedule-blocks'], blk, { role: 'Admin' })).status, 201);
    // Since: the technician they name is gone, and the login is another technician's.
    await db.delete(dispatchTechnicians).where(and(eq(dispatchTechnicians.id, ID('tech_away')), eq(dispatchTechnicians.orgId, A)));
    await db.update(dispatchTechnicians).set({ userId: null }).where(and(eq(dispatchTechnicians.id, t.id), eq(dispatchTechnicians.orgId, A)));
    await db.insert(dispatchTechnicians).values({ id: ID('tech_taker'), orgId: A, firstName: 'T', lastName: 'Aker', userId: 'clerk_itest_dispatch_create_mem' });
    for (const [f, body] of [['technicians', { ...t, userId: 'clerk_itest_dispatch_create_mem' }], ['vehicles', { ...veh, assignedTechId: ID('tech_away') }], ['equipment', eq1], ['schedule-blocks', blk]]) {
        const r = await post(FIVE_FN[f], body, { role: 'Admin' });
        assert.deepEqual([r.status, r.body.code], [409, 'idInUse'], `${f}: ${JSON.stringify(r.body)}`);
    }
    // Not held: the links are still asked, and the login.
    for (const [f, body, status, field] of [['equipment', { ...FIVE('newlink')[2].body, checkedOutToId: ID('tech_away') }, 404, 'checkedOutToId'], ['service-plans', { ...FIVE('newlink')[4].body, discountPercent: 150 }, 400, 'discountPercent'], ['vehicles', { ...FIVE('newlink')[1].body, assignedTechId: ID('tech_away') }, 404, 'assignedTechId'], ['schedule-blocks', { ...FIVE('newlink')[3].body, techId: ID('tech_away') }, 404, 'techId'],
        ['technicians', { ...FIVE('newlink')[0].body, userId: 'clerk_itest_dispatch_create_mem' }, 409, 'userId']]) {
        const r = await post(FIVE_FN[f], body, { role: 'Admin' });
        assert.deepEqual([r.status, r.body.field, r.body.code], [status, field, undefined], `${f}: ${JSON.stringify(r.body)}`);
    }
    // The held one names its member.
    await db.update(dispatchTechnicians).set({ userId: null }).where(and(eq(dispatchTechnicians.id, ID('tech_taker')), eq(dispatchTechnicians.orgId, A)));
    await db.update(dispatchTechnicians).set({ userId: 'clerk_itest_dispatch_create_mem' }).where(and(eq(dispatchTechnicians.id, t.id), eq(dispatchTechnicians.orgId, A)));
    const named = await post(FIVE_FN.technicians, t, { role: 'Admin' });
    assert.deepEqual([named.status, named.body.technician?.memberId, named.body.technician?.userId], [409, ID('usr_mem'), 'clerk_itest_dispatch_create_mem'], JSON.stringify(named.body));
});

test('§0.291 review: a block all day again after hours were typed is all day, its hours none — it was stored partial with no hours, blocking nothing; a partial one keeps both', async () => {
    for (const [tag, sent, want] of [['again', { allDay: true, startTime: '08:00', endTime: '12:00' }, [true, null, null]], ['part', { allDay: false, startTime: '08:00', endTime: '12:00' }, [false, '08:00', '12:00']],
        ['half', { allDay: false, startTime: '08:00', endTime: '' }, [true, null, null]], ['none', {}, [true, null, null]]]) {
        const { allDay: _a, startTime: _s, endTime: _e, ...rest } = FIVE('day_' + tag)[3].body;
        const r = await post(FIVE_FN['schedule-blocks'], { ...rest, ...sent }, { role: 'Admin' });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        const row = await rowOf(dispatchScheduleBlocks, rest.id);
        assert.deepEqual([row.allDay, row.startTime, row.endTime], want, tag);
    }
});

test('§0.291 two of one create at once: one lands, the other is idInUse with it, one audit; one landed between the look and the insert the same', async () => {
    for (const c of FIVE('pair')) {
        const two = await Promise.all([0, 1].map(() => post(FIVE_FN[c.fn], c.body, { role: 'Admin' })));
        assert.deepEqual(two.map((r) => r.status).sort(), [201, 409], `${c.fn}: ${JSON.stringify(two.map((r) => r.body))}`);
        const lost = two.find((r) => r.status === 409).body;
        assert.deepEqual([lost.code, lost[c.key]?.id], ['idInUse', c.body.id], c.fn);
        assert.deepEqual(await auditsOf(c.body.id), [`${c.audit}.created`], c.fn);
    }
    for (const c of FIVE('between')) {
        const theirs = { technicians: { firstName: 'Theirs', lastName: 'X' }, vehicles: { name: 'Theirs' }, equipment: { name: 'Theirs', category: 'x' }, 'schedule-blocks': { techId: ID('tech'), startDate: '2026-12-09', endDate: '2026-12-09' }, 'service-plans': { name: 'Theirs' } }[c.fn];
        let landed = false;
        armed = async () => { await db.insert(c.table).values({ id: c.body.id, orgId: A, ...theirs }).execute(); landed = true; };
        const r = await post(FIVE_FN[c.fn], c.body, { role: 'Admin' });
        assert.equal(landed, true, c.fn);
        assert.deepEqual([r.status, r.body.code, r.body[c.key]?.id], [409, 'idInUse', c.body.id], `${c.fn}: ${JSON.stringify(r.body)}`);
        const row = await rowOf(c.table, c.body.id);
        for (const [k, v] of Object.entries(theirs)) assert.equal(row[k], v, `${c.fn}: nothing written over it`);
        assert.deepEqual(await auditsOf(c.body.id), [], c.fn);
    }
});

test("§0.291 another org's id: the words alone, no code, no row, nothing written in either org", async () => {
    for (const c of FIVE('orgb')) {
        const bBody = c.fn === 'schedule-blocks' ? { ...c.body, techId: ID('tech_b') } : c.body;
        if (c.fn === 'schedule-blocks') await db.insert(dispatchTechnicians).values({ id: ID('tech_b'), orgId: B, firstName: 'B', lastName: 'T' });
        assert.equal((await post(FIVE_FN[c.fn], bBody, { org: B, role: 'Admin' })).status, 201, c.fn);
        const theirs = await rowOf(c.table, c.body.id, B);
        const r = await post(FIVE_FN[c.fn], c.body, { role: 'Admin' });
        assert.deepEqual([r.status, r.body], [409, { error: c.words }], c.fn);
        assert.deepEqual([await rowOf(c.table, c.body.id, B), await rowOf(c.table, c.body.id, A)], [theirs, undefined], c.fn);
        assert.deepEqual(await auditsOf(c.body.id), [], c.fn);
    }
});

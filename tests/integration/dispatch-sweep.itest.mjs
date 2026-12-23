// tests/integration/dispatch-sweep.itest.mjs (state §0.439, guide §18b253)
// The Dispatch security sweep against the real test database: two presses of Create invoice make one; an edit judged on a
// draft another member just issued is refused; a job is not deleted under its invoice, nor an invoice made under a deleted
// job; the end of a visit is the server's, kept when its invoice is paid, cleared when the job goes back to work; a job moved
// to another customer drops its status link; a customer, a location, a plan and a unit in use stay — and another
// organization's rows hold nothing here, and are never touched.
//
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
            return { userId: event.headers['x-test-user'] || 'clerk_itest_dsweep', orgId, userRole: event.headers['x-test-role'] || 'Admin', managedReps: [], error: null };
        },
        ...GATES,
    },
});
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, { namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: {} } });
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, { namedExports: { sendSms: async () => ({ success: true }), smsTemplates: {}, normalizePhone: (p) => p } });

// Another request's write, staged the moment the read of a row "as it stands" (its last edit as text) answers, before the
// handler sees it (dispatch-race.itest.mjs's seam).
let armed = null;
const { QueryPromise } = await import('drizzle-orm');
const realThen = QueryPromise.prototype.then;
QueryPromise.prototype.then = function (ok, bad) {
    if (armed && typeof this.toSQL === 'function' && armed.at.test(this.toSQL().sql)) {
        const { then: other } = armed; armed = null;
        return realThen.call(this, async (rows) => { await other(); return rows; }).then(ok, bad);
    }
    return realThen.call(this, ok, bad);
};

const { db } = await import('../../db/index.js');
const T = await import('../../db/schema.js');
const { eq, and, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');
const fn = Object.fromEntries(await Promise.all(['dispatch-jobs', 'invoices', 'dispatch-customers', 'dispatch-equipment', 'dispatch-service-plans'].map(async (f) => [f, (await import(`../../netlify/functions/${f}.mjs`)).handler])));

const A = 'itest_dsweep_A', B = 'itest_dsweep_B';
const ID = (s) => 'itest_dsweep_' + s;
const TABLES = ['invoices', 'dispatchJobLineItems', 'dispatchJobStatusHistory', 'dispatchJobs', 'dispatchServiceLocations', 'dispatchCustomers', 'dispatchServicePlans', 'dispatchEquipment', 'dispatchTechnicians', 'settings', 'auditLog'];
const cleanup = async () => { for (const t of TABLES) for (const org of [A, B]) await db.delete(T[t]).where(eq(T[t].orgId, org)); };
const call = async (f, method, org, { id, body, qs = {}, role } = {}) => {
    const r = await fn[f]({ httpMethod: method, headers: { 'x-test-org': org, ...(role ? { 'x-test-role': role } : {}) }, queryStringParameters: { ...(id ? { id } : {}), ...qs }, body: body === undefined ? null : JSON.stringify(body) });
    return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};
const row = async (t, id) => (await db.select().from(T[t]).where(eq(T[t].id, id)))[0];
const invoicesOf = (jobId) => db.select().from(T.invoices).where(and(eq(T.invoices.orgId, A), eq(T.invoices.jobId, jobId)));
const seed = async (tag, over = {}) => {
    const id = ID('job_' + tag);
    await db.insert(T.dispatchJobs).values({ id, orgId: A, jobNumber: 'JOB-DSW-' + tag, customerId: ID('cust'), title: 'Job ' + tag, status: 'completed', ...over });
    await db.insert(T.dispatchJobLineItems).values({ id: ID('line_' + tag), orgId: A, jobId: id, itemType: 'labor', description: 'Labor', quantity: '1', unitPrice: '100.00', totalPrice: '100.00' });
    return id;
};
const make = (jobId) => call('invoices', 'POST', A, { body: { jobId } });

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(T.settings).values([A, B].map((org) => ({ id: 'settings_' + org, orgId: org, companyName: 'Itest Sweep', extra: { dispatchEnabled: true } })));
    await db.insert(T.dispatchCustomers).values([
        { id: ID('cust'), orgId: A, name: 'Sweep Customer', customerType: 'commercial' }, { id: ID('cust2'), orgId: A, name: 'Sweep Second', customerType: 'commercial' },
        { id: ID('cust_free'), orgId: A, name: 'Sweep Free', customerType: 'commercial' }, { id: ID('cust_b'), orgId: B, name: 'Sweep B', customerType: 'commercial' },
    ]);
});
after(async () => { armed = null; QueryPromise.prototype.then = realThen; await cleanup(); });

test('two presses of Create invoice at once make one: the other is refused, naming it', async () => {
    const jobId = await seed('twice');
    const said = await Promise.all([make(jobId), make(jobId), make(jobId)]);
    assert.deepEqual(said.map((r) => r.status).sort(), [201, 409, 409], JSON.stringify(said.map((r) => r.body.error)));
    const kept = await invoicesOf(jobId);
    assert.equal(kept.length, 1, 'REGRESSION: two live invoices on one job');
    for (const r of said.filter((x) => x.status === 409)) assert.deepEqual([r.body.error, r.body.invoice.id], [`${kept[0].invoiceNumber} is already open on this job. Void it to start another.`, kept[0].id]);
});

test('an edit judged on a draft that was issued meanwhile writes nothing and hands the invoice back; a delete of one likewise', async () => {
    const jobId = await seed('stale');
    const { invoice } = (await make(jobId)).body;
    const issue = async () => { await db.update(T.invoices).set({ status: 'issued', updatedAt: new Date() }).where(eq(T.invoices.id, invoice.id)).execute(); };
    armed = { at: /^select .*"updated_at"::text.* from "invoices"/, then: issue };
    const edit = await call('invoices', 'PUT', A, { id: invoice.id, body: { lineItems: [{ description: 'Extra', itemType: 'fee', quantity: 1, unitPrice: 900 }] } });
    assert.equal(armed, null, 'the other write ran between the read and this one');
    assert.deepEqual([edit.status, edit.body.code, edit.body.invoice.status], [409, 'stale', 'issued']);
    assert.equal((await row('invoices', invoice.id)).total, '100.00', 'REGRESSION: an issued invoice was rewritten');
    // Pressed again on what stands, it is refused by its status; an issue then a pay in turn both land.
    assert.equal((await call('invoices', 'PUT', A, { id: invoice.id, body: { lineItems: [] } })).status, 422);
    const second = await seed('stale2');
    const draft = (await make(second)).body.invoice;
    armed = { at: /^select .* from "invoices" where/, then: async () => { await db.update(T.invoices).set({ status: 'issued', updatedAt: new Date() }).where(eq(T.invoices.id, draft.id)).execute(); } };
    const gone = await call('invoices', 'DELETE', A, { id: draft.id });
    assert.deepEqual([gone.status, gone.body.code], [409, 'stale']);
    assert.ok(await row('invoices', draft.id), 'REGRESSION: an issued invoice was deleted');
});

test('a job stays while its invoice stands, and goes whole once it is void; an invoice is never made on a job deleted meanwhile', async () => {
    const jobId = await seed('kept');
    const { invoice } = (await make(jobId)).body;
    const held = await call('dispatch-jobs', 'DELETE', A, { id: jobId });
    assert.deepEqual([held.status, held.body.code], [409, 'inUse']);
    assert.ok(await row('dispatchJobs', jobId) && await row('dispatchJobLineItems', ID('line_kept')), 'nothing deleted');
    assert.equal((await call('invoices', 'PUT', A, { id: invoice.id, body: { status: 'void' } })).status, 200);
    assert.equal((await call('dispatch-jobs', 'DELETE', A, { id: jobId })).status, 200);
    assert.equal(await row('dispatchJobs', jobId), undefined);
    assert.equal(await row('dispatchJobLineItems', ID('line_kept')), undefined, 'its lines went with it');
    // At once: whichever is first, never a live invoice of no job.
    for (const n of [1, 2, 3]) {
        const id = await seed('race' + n);
        const [inv, del] = await Promise.all([make(id), call('dispatch-jobs', 'DELETE', A, { id })]);
        const job = await row('dispatchJobs', id), live = await invoicesOf(id);
        assert.ok(job ? del.status === 409 && inv.status === 201 && live.length === 1 : del.status === 200 && live.length === 0, `REGRESSION: ${inv.status} ${del.status} job ${!!job} invoices ${live.length}`);
        assert.equal(!!(await row('dispatchJobLineItems', ID('line_race' + n))), !!job, 'the lines go with the job or not at all');
    }
});

test("a visit ends as it finishes, and stays ended when its invoice is paid; back to work it has no end; one finished before this rule keeps the day it was last changed", async () => {
    const jobId = await seed('end', { status: 'on_site' });
    const put = (body) => call('dispatch-jobs', 'PUT', A, { id: jobId, body: { id: jobId, ...body } });
    assert.equal((await put({ status: 'completed' })).status, 200);
    const end = (await row('dispatchJobs', jobId)).actualEnd;
    assert.ok(end && Math.abs(Date.now() - end.getTime()) < 120000, `the end is now: ${end}`);
    await put({ techNotes: 'left the key' });
    const { invoice } = (await make(jobId)).body;
    await call('invoices', 'PUT', A, { id: invoice.id, body: { status: 'issued' } });
    await call('invoices', 'PUT', A, { id: invoice.id, body: { status: 'paid', paidAt: '2026-12-20' } });
    assert.equal(+(await row('dispatchJobs', jobId)).actualEnd, +end, 'REGRESSION: paying an invoice opened a closed status link again');
    await put({ status: 'on_site' });
    assert.equal((await row('dispatchJobs', jobId)).actualEnd, null);
    const endOf = async (id) => (await db.select({ e: sql`actual_end::text` }).from(T.dispatchJobs).where(eq(T.dispatchJobs.id, id)))[0].e;
    const OLD = { updatedAt: new Date('2026-10-01T12:00:00Z') };
    const old = await seed('old', OLD), noted = await seed('noted', OLD);
    await make(old);
    assert.equal(await endOf(old), '2026-10-01 12:00:00');
    assert.equal((await call('dispatch-jobs', 'PUT', A, { id: noted, body: { id: noted, techNotes: 'left the key' } })).status, 200);
    assert.equal(await endOf(noted), '2026-10-01 12:00:00', 'REGRESSION: a note opened a closed status link again');
    assert.equal((await call('dispatch-jobs', 'PUT', A, { id: noted, body: { id: noted, status: 'completed' } })).status, 200);
    assert.equal(await endOf(noted), '2026-10-01 12:00:00', 'the status it holds already');
    // Cancelled then, completed today: it ended today.
    const late = await seed('late', { ...OLD, status: 'cancelled', actualEnd: OLD.updatedAt });
    assert.equal((await call('dispatch-jobs', 'PUT', A, { id: late, body: { id: late, status: 'completed' } })).status, 200);
    assert.ok(Math.abs(Date.now() - (await row('dispatchJobs', late)).actualEnd.getTime()) < 120000, 'REGRESSION: a visit completed today ended when it was cancelled');
});

test("a job moved to another customer drops its status link; saved for the same one it keeps it", async () => {
    const jobId = await seed('link', { status: 'scheduled', publicToken: 'itestDsweepToken0123456789abcdef' });
    const put = (customerId) => call('dispatch-jobs', 'PUT', A, { id: jobId, body: { id: jobId, customerId } });
    assert.equal((await put(ID('cust'))).status, 200);
    assert.equal((await row('dispatchJobs', jobId)).publicToken, 'itestDsweepToken0123456789abcdef');
    assert.equal((await put(ID('cust2'))).status, 200);
    assert.equal((await row('dispatchJobs', jobId)).publicToken, null, "REGRESSION: the first customer's link showed the second's visit");
});

test("a customer, a location, a plan and a unit in use stay; another organization's rows hold nothing here and are never deleted", async () => {
    await db.insert(T.dispatchServiceLocations).values([{ id: ID('loc'), orgId: A, customerId: ID('cust'), name: 'Dock', address: '1 Main', city: 'Dallas' }, { id: ID('loc_free'), orgId: A, customerId: ID('cust'), name: 'Yard', address: '2 Main', city: 'Dallas' }]);
    await db.insert(T.dispatchServicePlans).values([{ id: ID('plan'), orgId: A, name: 'Gold' }, { id: ID('plan_free'), orgId: A, name: 'Silver' }]);
    await db.insert(T.dispatchEquipment).values([{ id: ID('unit'), orgId: A, name: 'Meter', status: 'checked_out', checkedOutToId: 'tech_x' }, { id: ID('unit_free'), orgId: A, name: 'Pump', status: 'available', checkedOutToId: '' }]);
    await db.update(T.dispatchCustomers).set({ servicePlanId: ID('plan') }).where(eq(T.dispatchCustomers.id, ID('cust2')));
    await seed('uses', { locationId: ID('loc') });
    const cases = [['dispatch-customers', {}, 'dispatchCustomers', 'cust'], ['dispatch-customers', { resource: 'locations' }, 'dispatchServiceLocations', 'loc'], ['dispatch-service-plans', {}, 'dispatchServicePlans', 'plan'], ['dispatch-equipment', {}, 'dispatchEquipment', 'unit']];
    for (const [f, qs, table, key] of cases) {
        assert.equal((await call(f, 'DELETE', B, { id: ID(key + '_free'), qs })).status, 200);
        assert.ok(await row(table, ID(key + '_free')), `REGRESSION: org B deleted org A's ${key}`);
    }
    // Org B's job names org A's free customer and location: it is not A's, and holds nothing of A's.
    await db.insert(T.dispatchJobs).values({ id: ID('job_b'), orgId: B, jobNumber: 'JOB-B', customerId: ID('cust_free'), locationId: ID('loc_free'), title: 'B' });
    for (const [f, qs, table, key] of cases) {
        const held = await call(f, 'DELETE', A, { id: ID(key), qs });
        assert.equal(held.status, 409, `${key}: ${JSON.stringify(held.body)}`);
        assert.ok(await row(table, ID(key)), key);
        assert.equal((await call(f, 'DELETE', A, { id: ID(key + '_free'), qs })).status, 200);
        assert.equal(await row(table, ID(key + '_free')), undefined, `${key}_free is gone`);
    }
});

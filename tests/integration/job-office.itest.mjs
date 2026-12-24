// tests/integration/job-office.itest.mjs
// §0.445 against the real test database (the batch plan's step 102): an office save of a job and its address land together or
// not at all, on what the save was judged by. What only a real database shows is here: the rows each address rule leaves, two
// saves at once, a record deleted or changed between the read and the batch, a job deleted beside its own move, and a list
// held as JSON text read as one held as a list. Each refusal, and each statement's order and org: tests/job-office-put.test.mjs.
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
const { handler: techFn } = await import('../../netlify/functions/dispatch-technicians.mjs');
const { settings, users, accounts, invoices, dispatchCustomers, dispatchServiceLocations, dispatchTechnicians, dispatchJobs, dispatchJobStatusHistory, auditLog } = await import('../../db/schema.js');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_joboffice_*' — its two orgs, every row id it writes and its members' ids — and ONLY
// this file writes to it (guide §18b25).
const A = 'itest_joboffice_A', B = 'itest_joboffice_B', ORGS = [A, B];
const ID = (s) => 'itest_joboffice_' + s;
const ADMIN = 'clerk_itest_joboffice_admin', ADMIN_B = 'clerk_itest_joboffice_b';

const call = async (fn, method, { body, qs, org = A, user = org === B ? ADMIN_B : ADMIN, role = 'Admin' } = {}) => {
    const res = await fn({ httpMethod: method, headers: { 'x-test-org': org, 'x-test-role': role, 'x-test-user': user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), queryStringParameters: qs || {} });
    return { status: res.statusCode, body: JSON.parse(res.body || 'null') };
};
const put = (id, body, opts) => call(jobFn, 'PUT', { qs: { id: ID(id) }, body, ...opts });
const rowsOf = (table, org = A) => db.select().from(table).where(eq(table.orgId, org));
const one = async (table, id) => (await db.select().from(table).where(and(eq(table.id, id), eq(table.orgId, A))))[0];
const jobOf = (id) => one(dispatchJobs, ID(id)), placeOf = (id) => one(dispatchServiceLocations, id);
const audits = async (id) => (await db.select().from(auditLog).where(and(eq(auditLog.orgId, A), eq(auditLog.entityId, id)))).map((a) => a.action).sort();
const four = (l) => l && [l.address, l.city, l.state, l.zip];
const said = (r) => `answered ${r.status}: ${JSON.stringify(r.body)}`;

const DOCK = { address: '1 Main St', city: 'Dallas', state: 'TX', zip: '' }, OAK = { address: '3 Oak St', city: 'Dallas', state: 'TX', zip: '75201' }, ELM = { address: '4 Elm St', city: 'Plano', state: 'TX', zip: '75023' };
// A customer of its own, its dock, and jobs there: each test's, so none reads another's rows.
const customer = async (tag, { jobs = 1, org = A, ...more } = {}) => {
    await db.insert(dispatchCustomers).values({ id: ID('c_' + tag), orgId: org, name: 'Joboffice ' + tag, customerNumber: 'CUST-JO-' + tag, customerType: 'commercial', ...more });
    await db.insert(dispatchServiceLocations).values({ id: ID('l_' + tag), orgId: org, customerId: ID('c_' + tag), name: '1 Main St', address: '1 Main St', city: 'Dallas', state: 'TX', gateCode: '4411', isDefault: true });
    for (let n = 1; n <= jobs; n++) await job(`${tag}${n}`, { customerId: ID('c_' + tag), locationId: ID('l_' + tag), orgId: org });
};
const job = (id, over) => db.insert(dispatchJobs).values({ id: ID(id), orgId: A, jobNumber: 'JOB-JO-' + id, title: 'Joboffice ' + id, status: 'scheduled', scheduledDate: '2026-12-28', ...over });
const placesOf = async (tag) => (await rowsOf(dispatchServiceLocations)).filter((l) => l.customerId === ID('c_' + tag));

// Between a save's reads and its batch: `hook` runs the moment the first batch is handed over, before it is sent. Another
// member's write inside it goes by execute().
const between = async (hook, press) => {
    const real = db.batch, own = Object.hasOwn(db, 'batch');
    let n = 0;
    db.batch = async (list) => { if (!n++) await hook(); return real.call(db, list); };
    try { const r = await press(); assert.ok(n > 0, 'no batch was sent: nothing was staged — ' + said(r)); return { ...r, batches: n }; } finally { if (own) db.batch = real; else delete db.batch; }
};

const TABLES = [dispatchJobStatusHistory, invoices, dispatchJobs, dispatchServiceLocations, dispatchTechnicians, dispatchCustomers, accounts, users, auditLog, settings];
const cleanup = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };
const bRows = async () => Object.fromEntries(await Promise.all([accounts, dispatchCustomers, dispatchServiceLocations, dispatchJobs, dispatchJobStatusHistory, auditLog].map(async (t, i) => [i, (await rowsOf(t, B)).sort((x, y) => x.id.localeCompare(y.id))])));
let bSeeded;

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values(ORGS.map((o) => ({ id: 'settings_' + o, orgId: o, extra: { dispatchEnabled: true } })));
    await db.insert(users).values([
        { id: 'usr_itest_joboffice_admin', orgId: A, clerkUserId: ADMIN, name: 'Ada Joboffice', email: 'ada@itest-joboffice.local', role: 'Admin' },
        { id: 'usr_itest_joboffice_b', orgId: B, clerkUserId: ADMIN_B, name: 'Bea Joboffice', email: 'bea@itest-joboffice.local', role: 'Admin' },
    ]);
    invalidateRoster();
    await db.insert(accounts).values([{ id: ID('acc'), orgId: A, name: 'Joboffice Account', accountTier: 'account' }]);
    await customer('b', { org: B });
    bSeeded = await bRows();
});
after(async () => { await cleanup(); });

test('1 — an address two jobs go to, corrected on one: a new one for it, the other job and the first address as they were; corrected again, now its alone, it is put right in place', async () => {
    await customer('two', { jobs: 2 });
    const was = await placeOf(ID('l_two'));
    let r = await put('two1', { title: 'Joboffice moved', newLocation: OAK, fromAddress: DOCK });
    assert.equal(r.status, 200, said(r));
    const j = await jobOf('two1'), made = await placeOf(j.locationId);
    assert.deepEqual([j.title, four(made), made.isDefault, made.name, r.body.location.id, r.body.job.locationId], ['Joboffice moved', ['3 Oak St', 'Dallas', 'TX', '75201'], false, '3 Oak St', made.id, made.id]);
    assert.deepEqual([(await jobOf('two2')).locationId, await placeOf(ID('l_two'))], [ID('l_two'), was], 'REGRESSION: every other job at the address moved with it');
    assert.deepEqual([await audits(ID('two1')), await audits(ID('c_two'))], [['dispatch_job.updated'], ['dispatch_location.created']]);
    r = await put('two1', { newLocation: ELM, fromAddress: OAK });
    assert.deepEqual([r.status, (await jobOf('two1')).locationId, four(await placeOf(made.id)), (await placesOf('two')).length], [200, made.id, ['4 Elm St', 'Plano', 'TX', '75023'], 2], said(r));
    assert.equal((await audits(ID('two1'))).length, 1, 'no column of the job changed: nothing is said of the job');
});

test('2 — an address of one job alone, corrected: the row put right, its gate code kept; sent again nothing is written; cleared, the job names none and the row stays; the customer’s own typed takes it', async () => {
    await customer('sole');
    let r = await put('sole1', { newLocation: OAK, fromAddress: DOCK });
    const l = await placeOf(ID('l_sole'));
    assert.deepEqual([r.status, four(l), l.name, l.gateCode, l.isDefault, (await jobOf('sole1')).locationId, (await placesOf('sole')).length], [200, ['3 Oak St', 'Dallas', 'TX', '75201'], '3 Oak St', '4411', true, ID('l_sole'), 1], said(r));
    const stands = [await jobOf('sole1'), l];
    r = await put('sole1', { newLocation: OAK, fromAddress: DOCK });
    assert.deepEqual([r.status, r.body.location?.id, await jobOf('sole1'), await placeOf(ID('l_sole'))], [200, ID('l_sole'), ...stands], said(r));
    r = await put('sole1', { newLocation: ELM, fromAddress: DOCK });
    assert.deepEqual([r.status, r.body.code, four(r.body.location), four(await placeOf(ID('l_sole')))], [409, 'stale', four(l), four(l)], 'REGRESSION: an address changed since written over — ' + said(r));
    r = await put('sole1', { locationId: null, fromAddress: OAK });
    assert.deepEqual([r.status, r.body.location, (await jobOf('sole1')).locationId, four(await placeOf(ID('l_sole')))], [200, null, null, four(l)], said(r));
    r = await put('sole1', { newLocation: { address: '3 OAK  st', city: 'dallas' }, fromAddress: null });
    assert.deepEqual([r.status, (await jobOf('sole1')).locationId, (await placesOf('sole')).length], [200, ID('l_sole'), 1], 'REGRESSION: a second copy of an address on file — ' + said(r));
});

test('2b — a job standing on another customer’s address, given its own: the other’s stays; a ZIP taken off an address two jobs go to is taken off for one; a job whose customer row is gone: its address corrected, a new one refused in words', async () => {
    await customer('other');
    await customer('stray');
    const at = async (id, locationId) => db.update(dispatchJobs).set({ locationId }).where(and(eq(dispatchJobs.id, ID(id)), eq(dispatchJobs.orgId, A)));
    await at('stray1', ID('l_other'));
    const theirs = await placeOf(ID('l_other'));
    let r = await put('stray1', { newLocation: OAK, fromAddress: null });   // the editor shows it as none of its own
    const own = await placeOf((await jobOf('stray1')).locationId);
    assert.deepEqual([r.status, own.customerId, four(own), await placeOf(ID('l_other')), (await jobOf('other1')).locationId], [200, ID('c_stray'), ['3 Oak St', 'Dallas', 'TX', '75201'], theirs, ID('l_other')], 'REGRESSION: another customer’s address corrected — ' + said(r));
    await customer('zip', { jobs: 2 });
    const whole = { ...DOCK, zip: '75201' };
    await db.update(dispatchServiceLocations).set({ zip: '75201' }).where(and(eq(dispatchServiceLocations.id, ID('l_zip')), eq(dispatchServiceLocations.orgId, A)));
    const shared = await placeOf(ID('l_zip'));
    r = await put('zip1', { newLocation: DOCK, fromAddress: whole });
    const bare = await placeOf((await jobOf('zip1')).locationId);
    assert.deepEqual([r.status, four(bare), await placeOf(ID('l_zip')), (await jobOf('zip2')).locationId], [200, ['1 Main St', 'Dallas', 'TX', null], shared, ID('l_zip')], 'REGRESSION: the ZIP taken off the other job’s address — ' + said(r));
    assert.notEqual(bare.id, ID('l_zip'));
    await customer('nobody', { jobs: 2 });
    await at('nobody2', null);
    await db.delete(dispatchCustomers).where(and(eq(dispatchCustomers.id, ID('c_nobody')), eq(dispatchCustomers.orgId, A)));
    r = await put('nobody1', { newLocation: OAK, fromAddress: DOCK });
    assert.deepEqual([r.status, (await jobOf('nobody1')).locationId, four(await placeOf(ID('l_nobody')))], [200, ID('l_nobody'), ['3 Oak St', 'Dallas', 'TX', '75201']], 'REGRESSION: its address can never be corrected — ' + said(r));
    r = await put('nobody2', { newLocation: ELM, fromAddress: null });
    assert.deepEqual([r.status, r.body, (await jobOf('nobody2')).locationId, (await placesOf('nobody')).length], [404, { error: 'This job’s customer is no longer in Dispatch, so it can’t be given a new address. Nothing was saved.', field: 'customerId' }, null, 1], said(r));
});

test('3 — two saves of one job at once, each with an address: one lands, the other is refused with the address that stands, and no address is left that no job uses', async () => {
    for (let k = 0; k < 4; k++) {
        const tag = 'race' + k;
        await customer(tag, { jobs: 2 });   // two there: each save would make an address of its own
        const both = await Promise.all([OAK, ELM].map((newLocation) => put(tag + 1, { newLocation, fromAddress: DOCK })));
        assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], both.map(said).join('\n'));
        const won = both.find((r) => r.status === 200), lost = both.find((r) => r.status === 409);
        assert.deepEqual([lost.body.code, lost.body.location.id], ['stale', won.body.location.id]);
        assert.deepEqual([(await jobOf(tag + 1)).locationId, (await placesOf(tag)).length], [won.body.location.id, 2], 'REGRESSION: an address no job uses');
    }
});

test('4 — what a save stood on, changed between its read and its batch: judged again on what stands — an address another job took, one put right meanwhile, an address changed by another member', async () => {
    await customer('taken');
    let r = await between(() => job('taken2', { customerId: ID('c_taken'), locationId: ID('l_taken') }).execute(), () => put('taken1', { newLocation: OAK, fromAddress: DOCK }));
    assert.deepEqual([r.status, r.batches, four(await placeOf(ID('l_taken')))[0], (await jobOf('taken2')).locationId], [200, 2, '1 Main St', ID('l_taken')], 'REGRESSION: the job that had just taken the address moved with it — ' + said(r));
    assert.notEqual((await jobOf('taken1')).locationId, ID('l_taken'));
    // One on file, corrected to another street that moment: the job is not sent there.
    await customer('onfile', { jobs: 2 });
    await db.insert(dispatchServiceLocations).values({ id: ID('l_onfile2'), orgId: A, customerId: ID('c_onfile'), name: 'Shop', ...OAK });
    const other = (id, set) => db.update(dispatchServiceLocations).set(set).where(and(eq(dispatchServiceLocations.id, id), eq(dispatchServiceLocations.orgId, A))).execute();
    r = await between(() => other(ID('l_onfile2'), { address: '99 Far Rd' }), () => put('onfile1', { newLocation: OAK, fromAddress: DOCK }));
    assert.deepEqual([r.status, r.batches, r.body.location?.address], [200, 2, '3 Oak St'], said(r));
    assert.notEqual((await jobOf('onfile1')).locationId, ID('l_onfile2'), 'REGRESSION: the job sent to 99 Far Rd');
    // Its own, changed by another member: refused, over a title they gave it alike.
    await customer('alike');
    r = await between(async () => { await other(ID('l_alike'), { address: '5 Fir St' }); await db.update(dispatchJobs).set({ title: 'Alike' }).where(and(eq(dispatchJobs.id, ID('alike1')), eq(dispatchJobs.orgId, A))).execute(); },
        () => put('alike1', { title: 'Alike', newLocation: OAK, fromAddress: DOCK }));
    assert.deepEqual([r.status, r.body.code, r.body.location?.address, (await placeOf(ID('l_alike'))).address], [409, 'stale', '5 Fir St', '5 Fir St'], 'REGRESSION: an address never written answered as saved — ' + said(r));
});

test('5 — a job moved to another customer: its account theirs, never the first one’s address; the customer, or the address, deleted between the read and the batch, or an invoice raised: refused, the job as it was', async () => {
    await customer('from');
    let r;
    const moveTo = (tag) => put('from1', { customerId: ID('c_' + tag), locationId: ID('l_' + tag) });
    await customer('to', { jobs: 0, accountId: ID('acc') });
    r = await put('from1', { customerId: ID('c_to') });
    assert.deepEqual([r.status, r.body.field], [400, 'locationId'], said(r));
    const stood = await jobOf('from1');
    for (const [part, table, field] of [['cust', dispatchCustomers, 'customerId'], ['place', dispatchServiceLocations, 'locationId']]) {
        await customer(part, { jobs: 0 });
        const gone = ID((part === 'cust' ? 'c_' : 'l_') + part);
        r = await between(() => db.delete(table).where(and(eq(table.id, gone), eq(table.orgId, A))).execute(), () => moveTo(part));
        assert.deepEqual([r.status, r.body.field, await jobOf('from1')], [404, field, stood], `REGRESSION: a job on a deleted ${part} — ${said(r)}`);
    }
    r = await between(() => db.insert(invoices).values({ id: ID('inv'), orgId: A, jobId: ID('from1'), customerId: ID('c_from'), invoiceNumber: 'INV-JO-1', status: 'draft', lineItems: [] }).execute(), () => moveTo('to'));
    assert.deepEqual([r.status, r.body.field, await jobOf('from1')], [409, 'customerId', stood], 'REGRESSION: a job moved from under its invoice — ' + said(r));
    await db.update(invoices).set({ status: 'void' }).where(and(eq(invoices.id, ID('inv')), eq(invoices.orgId, A)));
    r = await moveTo('to');
    const now = await jobOf('from1');
    assert.deepEqual([r.status, now.customerId, now.locationId, now.accountId], [200, ID('c_to'), ID('l_to'), ID('acc')], said(r));
});

test('6 — a job deleted as its save lands: no move is recorded of a job that is gone, and the save says so; one that stands records its move once', async () => {
    await customer('gone', { jobs: 2 });
    const moves = async (id) => (await rowsOf(dispatchJobStatusHistory)).filter((h) => h.jobId === ID(id)).map((h) => [h.fromStatus, h.toStatus, h.changedBy, h.note, h.createdAt instanceof Date]);
    let r = await put('gone1', { status: 'en_route', fromStatus: 'scheduled', statusNote: 'Left early' });
    assert.deepEqual([r.status, await moves('gone1')], [200, [['scheduled', 'en_route', ADMIN, 'Left early', true]]], said(r));
    // Between the write and the move: the job deleted the moment the move is recorded.
    const real = db.execute, own = Object.hasOwn(db, 'execute');
    let staged = 0;
    db.execute = async (q) => { if (!staged++) await db.delete(dispatchJobs).where(and(eq(dispatchJobs.id, ID('gone2')), eq(dispatchJobs.orgId, A))).execute(); return real.call(db, q); };
    try { r = await put('gone2', { status: 'en_route', fromStatus: 'scheduled' }); } finally { if (own) db.execute = real; else delete db.execute; }
    assert.ok(staged > 0, 'the move was never recorded: nothing was staged — ' + said(r));
    assert.deepEqual([r.status, r.body, await moves('gone2')], [404, { error: 'This job was deleted while it was being saved.' }, []], 'REGRESSION: a history of no job');
});

test('7 — a list held as JSON text in its jsonb column, as rows from before §0.445 are, reads as one held as a list; a save writes the list', async () => {
    await customer('lists', { jobs: 2 });
    const text = (v) => sql`to_jsonb(${JSON.stringify(v)}::text)`;
    const kind = async (id, col) => (await db.execute(sql`select jsonb_typeof(${dispatchJobs[col]}) as k from ${dispatchJobs} where ${dispatchJobs.id} = ${ID(id)} and ${dispatchJobs.orgId} = ${A}`)).rows[0].k;
    const LISTS = { coTechIds: ['t2'], assignedEquipmentIds: ['e1', 'e2'], needSkills: ['hvac'] };
    for (const [id, held] of [['lists1', (v) => v], ['lists2', text]]) {
        await db.update(dispatchJobs).set({ assignedTechId: 't1', ...Object.fromEntries(Object.entries(LISTS).map(([k, v]) => [k, held(v)])) }).where(and(eq(dispatchJobs.id, ID(id)), eq(dispatchJobs.orgId, A)));
        assert.equal(await kind(id, 'assignedEquipmentIds'), held === text ? 'string' : 'array', id);
        const seen = { fromCrew: { assignedTechId: 't1', coTechIds: ['t2'] }, fromUnits: ['e2', 'e1'] };
        let r = await put(id, { title: 'As seen', ...seen });
        assert.equal(r.status, 200, `${id}: ${said(r)}`);
        for (const fromUnits of [['e1'], ['e1', 'e2', 'e3'], []]) {
            r = await put(id, { title: 'Not as seen', ...seen, fromUnits });
            assert.deepEqual([r.status, r.body.code, r.body.error], [409, 'stale', 'This job’s reserved equipment changed since this screen loaded it. Nothing was saved.'], `REGRESSION: ${id} ${fromUnits}: ${said(r)}`);
        }
        r = await put(id, { coTechIds: ['t2'], assignedEquipmentIds: ['e1'], needSkills: [], tags: null });
        assert.deepEqual([r.status, await kind(id, 'coTechIds'), await kind(id, 'assignedEquipmentIds'), await kind(id, 'needSkills'), await kind(id, 'tags')], [200, 'array', 'array', 'array', 'array'], `${id}: ${said(r)}`);
    }
    // A technician's: the same skills, sent as the list they are, change nothing and are not said to have.
    const WEEK = { mon: { on: true, start: '08:00', end: '17:00' } };
    await db.insert(dispatchTechnicians).values({ id: ID('tech'), orgId: A, firstName: 'Ana', lastName: 'Field', skills: text(['hvac']), workingHours: text(WEEK) });
    const tech = (body) => call(techFn, 'PUT', { qs: { id: ID('tech') }, body });
    let r = await tech({ skills: ['hvac'], workingHours: WEEK });
    assert.deepEqual([r.status, await audits(ID('tech'))], [200, []], 'REGRESSION: a list held as text said to have changed — ' + said(r));
    r = await tech({ skills: ['hvac', 'gas'] });
    assert.deepEqual([r.status, r.body.technician.skills, await audits(ID('tech'))], [200, ['hvac', 'gas'], ['dispatch_technician.updated']], said(r));
});

test("8 — org B: org A's job is not found, org A's address and customer are none of its own; and B stands as seeded", async () => {
    await customer('mine');
    const mine = [await jobOf('mine1'), await placeOf(ID('l_mine'))], b = { org: B };
    let r = await put('mine1', { newLocation: OAK, fromAddress: DOCK }, b);
    assert.equal(r.status, 404, said(r));
    for (const [body, field] of [[{ locationId: ID('l_mine') }, 'locationId'], [{ customerId: ID('c_mine') }, 'customerId']]) {
        r = await put('b1', body, b);
        assert.deepEqual([r.status, r.body.field], [404, field], `REGRESSION: ${JSON.stringify(body)} — ${said(r)}`);
    }
    assert.deepEqual([await jobOf('mine1'), await placeOf(ID('l_mine'))], mine);
    assert.deepEqual(await bRows(), bSeeded, 'org B, after every case here');
});

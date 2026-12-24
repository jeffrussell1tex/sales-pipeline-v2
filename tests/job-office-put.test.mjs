// tests/job-office-put.test.mjs
//
// An office save of a job says what it saw and lands whole (state §0.445; the batch plan's step 102). The Jobs editor wrote the
// address first and alone, over the row every other job there reads; a save named neither the units nor the links it relied on;
// a job deleted beside a save was answered as saved. This suite RUNS dispatch-jobs.mjs's edit, and the rules beside it in the
// technicians', time off's, the invoices' and the public status page's functions, over the store of tests/job-create.test.mjs.
// What a real database does with two at once is tests/integration/job-office.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { getTableColumns, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { ROOT } from './gates/engine.mjs';
import { A, B, call, put, lost, linksOf, settings, ACC, CUS, LOC } from './helpers/dispatchStore.mjs';
const schema = await import(new URL('db/schema.ts', ROOT).href);

const JOB = (more = {}) => ({ id: 'j1', ...A, jobNumber: 'JOB-2026-0001', customerId: 'c1', locationId: 'l1', accountId: null, opportunityId: null, title: 'Tune-up', status: 'scheduled', scheduledDate: '2026-12-28',
    assignedTechId: 't1', coTechIds: [], assignedEquipmentIds: ['e1'], techNotes: null, completionNotes: null, ...more });
const DOCK = LOC('l1', 'c1', { name: '1 Main St', state: 'TX', zip: null, gateCode: '4411', accessNotes: 'Ring twice', isDefault: true, createdAt: '2026-11-01' });
const AT_DOCK = { address: '1 Main St', city: 'Dallas', state: 'TX', zip: '' };
const OAK = { address: '3 Oak St', city: 'Dallas', state: 'TX', zip: '75201' };
const T = (more = {}) => ({ dispatch_customers: [CUS('c1', 'Acme'), CUS('c2', 'Beta', { accountId: 'acc2' })], accounts: [ACC('acc2', 'Beta')], dispatch_service_locations: [DOCK, LOC('l2', 'c2', { name: 'Yard', address: '2 Elm St', city: 'Reno' })], dispatch_jobs: [JOB()], ...more });
const places = (...own) => [DOCK, ...own, LOC('l2', 'c2', { name: 'Yard', address: '2 Elm St', city: 'Reno' })];
const two = [JOB(), JOB({ id: 'j2', jobNumber: 'JOB-2026-0002' })];   // two jobs at the dock
const inBatch = (r) => r.batches.at(-1).list.map((o) => (o.kind === 'execute' ? shortOf(o.sql().text) : `${o.kind} ${o.table}`));
// A batch's openings, by what each asks.
const shortOf = (t) => (/for (no key )?update|for (key )?share/.test(t) ? `lock ${/from "(\w+)"/.exec(t)[1]}` : /not exists \(select 1 from "invoices"/.test(t) ? 'no invoice' : /not exists \(select 1 from "dispatch_jobs"/.test(t) ? 'no other job' : `holds ${/from "(\w+)"/.exec(t)[1]}`);
const audits = (r) => r.given('audit_log').map((a) => [a.action, a.detail]);
const updated = (r, table = 'dispatch_jobs') => r.ops.filter((o) => o.kind === 'update' && o.table === table).map((o) => Object.fromEntries(Object.entries(o.given).filter(([k, v]) => k !== 'updatedAt' && !v?.queryChunks)));
const refused = (r, status, field, error) => assert.deepEqual([r.status, r.body.field, r.body.error, r.wrote], [status, field, error, []]);

test('JO1 — an address other jobs go to, corrected on one: a new one of its customer’s for this job, the shared row untouched; the job and it one batch, each thing it stands on locked and asked first — the customer, the address, the job — RUN', async () => {
    const r = await put({ title: 'T2', newLocation: OAK, fromAddress: AT_DOCK }, { tables: T({ dispatch_jobs: two }) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(inBatch(r), ['lock dispatch_customers', 'holds dispatch_customers', 'lock dispatch_service_locations', 'holds dispatch_service_locations', 'lock dispatch_jobs', 'holds dispatch_jobs', 'insert dispatch_service_locations', 'update dispatch_jobs'], 'REGRESSION: out of order, or not one batch');
    const [made] = r.given('dispatch_service_locations');
    assert.deepEqual([made.orgId, made.customerId, made.name, made.address, made.city, made.state, made.zip, made.isDefault], ['org_a', 'c1', '3 Oak St', '3 Oak St', 'Dallas', 'TX', '75201', false]);
    assert.deepEqual([updated(r), updated(r, 'dispatch_service_locations')], [[{ title: 'T2', locationId: made.id }], []], 'REGRESSION: every other job at the address moved with it');
    assert.deepEqual([r.body.job.locationId, r.body.location.id, r.body.location.address], [made.id, made.id, '3 Oak St']);
    assert.deepEqual(audits(r), [['dispatch_location.created', '3 Oak St, Dallas'], ['dispatch_job.updated', 'locationId, title']]);
    // The address held as it was read, and the job: this org's, on what the save saw.
    const asked = r.batches[0].list.filter((o) => o.kind === 'execute').map((o) => o.sql());
    assert.deepEqual(asked.map((q) => q.params.includes('org_a')), asked.map(() => true));
    assert.deepEqual(['l1', 'c1', '1 Main St', 'Dallas', 'TX', null].filter((v) => !asked[3].params.includes(v)), [], 'REGRESSION: an address changed that moment is not asked for');
    assert.deepEqual(['customer_id', 'address', 'city', 'state', 'zip'].filter((c) => !new RegExp(`"dispatch_service_locations"\\."${c}" (=|is not distinct from) \\$\\d+`).test(asked[3].text)), [], 'each as it is stored');
    assert.ok(asked[5].params.includes(linksOf(JOB())), 'REGRESSION: the job is not held on the links it was judged by');
});

test('JO2 — an address of this job alone is put right in place, whatever the street: its gate code and notes kept, its name only where it was the street; no column of the job changed, so the job is as it was and nothing is said of it — RUN', async () => {
    const r = await put({ newLocation: OAK, fromAddress: AT_DOCK }, { tables: T() });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(inBatch(r), ['lock dispatch_service_locations', 'holds dispatch_service_locations', 'no other job', 'lock dispatch_jobs', 'holds dispatch_jobs', 'update dispatch_service_locations']);
    assert.deepEqual(updated(r, 'dispatch_service_locations'), [{ ...OAK, name: '3 Oak St' }]);
    assert.deepEqual([r.body.location.id, r.body.location.gateCode, r.body.location.accessNotes, r.body.job.id], ['l1', '4411', 'Ring twice', 'j1']);
    assert.deepEqual([audits(r), updated(r)], [[['dispatch_location.updated', 'name, address, zip']], []]);
    const named = await put({ title: 'T2', newLocation: OAK, fromAddress: AT_DOCK }, { tables: T({ dispatch_service_locations: [{ ...DOCK, name: 'Dock 4' }] }) });
    assert.deepEqual([updated(named, 'dispatch_service_locations'), named.body.location.name, updated(named)], [[OAK], 'Dock 4', [{ title: 'T2' }]], 'REGRESSION: the street written over the name it was given');
    // Of this org, by its own id: another org's job at the same id counts for nothing here.
    const beside = await put({ newLocation: OAK, fromAddress: AT_DOCK }, { tables: T({ dispatch_jobs: [JOB(), JOB({ id: 'j9', ...B })] }) });
    assert.deepEqual(updated(beside, 'dispatch_service_locations').length, 1);
});

test('JO3 — the same place better written is put right in place, other jobs there or not; an address the customer has on file is that one; a ZIP typed over one on file with none is kept, on a row of its own — RUN', async () => {
    const written = await put({ newLocation: { ...AT_DOCK, address: '1 MAIN  St', zip: '75202' }, fromAddress: AT_DOCK }, { tables: T({ dispatch_jobs: two }) });
    assert.deepEqual([written.status, updated(written, 'dispatch_service_locations'), written.given('dispatch_service_locations'), inBatch(written).includes('no other job')], [200, [{ address: '1 MAIN  St', city: 'Dallas', state: 'TX', zip: '75202', name: '1 MAIN  St' }], [], false]);
    const onFile = LOC('l3', 'c1', { name: 'Shop', address: '3 Oak St', state: 'TX', zip: '75201', gateCode: '9' });
    const r = await put({ newLocation: { address: '3 oak st', city: 'dallas', state: '', zip: '' }, fromAddress: AT_DOCK }, { tables: T({ dispatch_service_locations: places(onFile) }) });
    assert.deepEqual([r.status, r.wrote, updated(r), r.body.location.id, audits(r)], [200, ['update dispatch_jobs', 'insert audit_log'], [{ locationId: 'l3' }], 'l3', [['dispatch_job.updated', 'locationId']]], 'REGRESSION: a second copy of an address on file');
    assert.deepEqual(inBatch(r).filter((x) => x === 'holds dispatch_service_locations').length, 2, 'both held as read, the one it leaves and the one it takes');
    const zipped = await put({ newLocation: OAK, fromAddress: AT_DOCK }, { tables: T({ dispatch_jobs: two, dispatch_service_locations: places({ ...onFile, zip: null }) }) });
    assert.deepEqual([zipped.given('dispatch_service_locations').map((l) => l.zip), updated(zipped, 'dispatch_service_locations')], [['75201'], []], 'REGRESSION: the ZIP typed dropped unsaid');
    // Another customer's at that street is not theirs, nor another org's.
    const theirs = await put({ newLocation: OAK, fromAddress: AT_DOCK }, { tables: T({ dispatch_jobs: two, dispatch_service_locations: places(LOC('l8', 'c2', OAK), { ...LOC('l9', 'c1', OAK), ...B }) }) });
    assert.equal(theirs.given('dispatch_service_locations').length, 1);
});

test('JO4 — an old job on an address of another customer’s: corrected, it takes one of its own customer’s and the other’s is never written; cleared, it has none; the public page shows its customer’s address, never the other’s — RUN', async () => {
    const old = T({ dispatch_jobs: [JOB({ locationId: 'l2' })], dispatch_customers: [CUS('c1', 'Acme', { serviceAddress: '7 Hill Rd', serviceCity: 'Plano', serviceState: 'TX', billingAddress: '8 Bank St', billingCity: 'Austin' }), CUS('c2', 'Beta')] });
    // The editor shows it as none of its own (tests/dispatch-board.test.mjs DB26), and that is what its Save saw.
    for (const typed of [OAK, { address: '2 Elm St', city: 'Reno', state: '', zip: '' }]) {
        const r = await put({ newLocation: typed, fromAddress: null }, { tables: old });
        assert.deepEqual([r.status, updated(r, 'dispatch_service_locations'), r.given('dispatch_service_locations').map((l) => l.customerId)], [200, [], ['c1']], 'REGRESSION: another customer’s address corrected');
    }
    const cleared = await put({ locationId: null, fromAddress: null }, { tables: old });
    assert.deepEqual([cleared.status, updated(cleared), cleared.body.location, updated(cleared, 'dispatch_service_locations')], [200, [{ locationId: null }], null, []]);
    const behind = await put({ status: 'on_site', fromStatus: 'en_route' }, { tables: old, update: () => [] });
    assert.deepEqual([behind.body.code, behind.body.location], ['stale', null], 'REGRESSION: another customer’s address answered as the job’s own');
    const page = async (job, tables = old) => (await call('dispatch-status', { method: 'GET', qs: { t: 'a'.repeat(32) } }, { tables: { ...tables, dispatch_jobs: [{ ...job, publicToken: 'a'.repeat(32) }] } })).body;
    const where = (html) => /Where<\/span><span class="v">([^<]*)</.exec(html)[1];
    assert.equal(where(await page(JOB({ locationId: 'l2' }))), '7 Hill Rd, Plano, TX', 'REGRESSION: another customer’s address on a public page');
    const own = await page(JOB());
    assert.equal(where(own), '1 Main St, Dallas, TX', 'the job’s own');
    assert.ok(!own.includes('4411') && !own.includes('Ring twice'), 'REGRESSION: a gate code on a public page');
    assert.equal(where(await page(JOB({ locationId: null }))), '7 Hill Rd, Plano, TX');
});

test('JO5 — an address changed since the screen loaded it: refused with the one that stands, nothing written; one already as typed writes nothing, the rest of the save lands; both done already, 200 and nothing written — RUN', async () => {
    const r = await put({ title: 'T2', newLocation: OAK, fromAddress: { address: '9 Old Rd', city: 'Dallas' } }, { tables: T() });
    assert.deepEqual([r.status, r.body.code, r.body.error, r.body.location.id, r.body.job.id, r.wrote], [409, 'stale', 'This job’s address changed since this screen loaded it. Nothing was saved.', 'l1', 'j1', []], 'REGRESSION: another member’s address written over');
    const none = await put({ newLocation: OAK, fromAddress: null }, { tables: T() });
    assert.deepEqual([none.status, none.body.location.id, none.wrote], [409, 'l1', []], 'seen with none of its own');
    const bare = await put({ newLocation: OAK, fromAddress: null }, { tables: T({ dispatch_jobs: [JOB({ locationId: null })] }) });
    assert.deepEqual([bare.status, bare.given('dispatch_service_locations').length, updated(bare).length], [200, 1, 1]);
    const landed = { newLocation: AT_DOCK, fromAddress: { address: '9 Old Rd', city: 'Dallas' } };   // an earlier press of it landed, its answer lost
    const again = await put(landed, { tables: T() });
    assert.deepEqual([again.status, again.body.location.id, again.body.job.id, again.wrote], [200, 'l1', 'j1', []], 'REGRESSION: the member’s own press refused, or written twice');
    assert.deepEqual([(await put({ ...landed, title: 'Tune-up' }, { tables: T() })).wrote, updated(await put({ ...landed, title: 'T2' }, { tables: T() }))], [[], [{ title: 'T2' }]]);
});

test('JO6 — a batch that lost what it stood on writes neither the address nor the job, is judged once more, then said — stale, never done, over a job another member gave the same title; a job refused writes no address — RUN', async () => {
    const r = await put({ title: 'T2', newLocation: OAK, fromAddress: AT_DOCK }, { tables: T({ dispatch_jobs: [JOB({ title: 'T2' })] }), execute: () => lost('22012') });
    assert.deepEqual([r.status, r.body.code, r.batches.length, r.stood('dispatch_service_locations'), r.given('audit_log')], [409, 'stale', 2, [], []], 'REGRESSION: an address never written read as saved');
    assert.deepEqual([r.body.location.address, r.body.job.title], ['1 Main St', 'T2'], 'what stands, for the screen to show');
    let tries = 0;
    const second = await put({ title: 'T2', newLocation: OAK, fromAddress: AT_DOCK }, { tables: T(), execute: () => (tries++ ? null : lost('40P01')) });
    assert.deepEqual([second.status, second.batches.length, second.stood('dispatch_service_locations').length, updated(second).at(-1).title], [200, 2, 0, 'T2']);
    const failed = await put({ newLocation: OAK, fromAddress: AT_DOCK }, { tables: T(), execute: () => lost('08006') });
    assert.deepEqual([failed.status, failed.batches.length], [500, 1], 'any other failure is the handler’s, not asked again');
    for (const [bad, field] of [[{ status: 'nope' }, 'status'], [{ durationMinutes: 0 }, 'durationMinutes'], [{ title: ' ' }, 'title']]) {
        const x = await put({ ...bad, newLocation: OAK, fromAddress: AT_DOCK }, { tables: T() });
        assert.deepEqual([x.status, x.body.field, x.wrote], [400, field, []], 'REGRESSION: a job refused after its address was written');
    }
    const long = await put({ newLocation: { ...OAK, city: 'x'.repeat(600) }, fromAddress: AT_DOCK }, { tables: T() });
    assert.deepEqual([long.status, long.wrote], [400, []], 'an address its columns cannot hold');
});

test('JO7 — an address cleared: the job names none and the row stays; sent again, nothing is written; the address part is refused in words where it is none — RUN', async () => {
    const r = await put({ locationId: null, fromAddress: AT_DOCK }, { tables: T() });
    assert.deepEqual([r.status, updated(r), r.body.location, r.wrote], [200, [{ locationId: null }], null, ['update dispatch_jobs', 'insert audit_log']]);
    assert.ok(inBatch(r).includes('holds dispatch_service_locations'), 'held as it was seen');
    const again = await put({ locationId: null, fromAddress: AT_DOCK }, { tables: T({ dispatch_jobs: [JOB({ locationId: null })] }) });
    assert.deepEqual([again.status, again.body.location, again.wrote], [200, null, []]);
    const behind = await put({ locationId: null, fromAddress: OAK }, { tables: T() });
    assert.deepEqual([behind.status, behind.body.code, behind.body.location.id, behind.wrote], [409, 'stale', 'l1', []]);
    const at = (body) => put(body, { tables: T() });
    refused(await at({ newCustomer: { name: 'X' } }), 400, 'newCustomer', 'A job’s customer is changed by customerId.');
    for (const locationId of ['l1', null]) refused(await at({ newLocation: OAK, locationId, fromAddress: AT_DOCK }), 400, 'newLocation', 'A job names its address or a new one, not both.');
    for (const from of ['1 Main St', [], { address: 1 }]) refused(await at({ newLocation: OAK, fromAddress: from }), 400, 'fromAddress', 'fromAddress is the address the job was seen with — its street, city, state and ZIP — or null.');
    refused(await at({ newLocation: { city: 'Dallas' } }), 400, 'address', 'The job address is required.');
    refused(await at({ newLocation: { address: '3 Oak St' } }), 400, 'city', 'City is required when a job address is entered.');
    refused(await at({ newLocation: { ...OAK, gateCode: '1' } }), 400, 'gateCode', 'newLocation has no gateCode.');
});

test('JO8 — the units a save saw are held in the write, their order aside, and said when they moved; a refusal carries the address the job stands on — RUN', async () => {
    const r = await put({ assignedEquipmentIds: ['e2'], fromUnits: ['e1', 'e0'] }, { tables: T({ dispatch_equipment: [{ id: 'e2', ...A }] }), update: () => [] });
    const q = r.ops.find((o) => o.kind === 'update').sql(), ids = '"assigned_equipment_ids"';
    const [, a, b] = /@> \$(\d+)::jsonb and [\s\S]*<@ \$(\d+)::jsonb/.exec(q.text) || [];
    assert.ok(a && q.text.includes(ids), 'REGRESSION: units reserved since are given away unsaid');
    assert.deepEqual([q.params[a - 1], q.params[b - 1]], ['["e1","e0"]', '["e1","e0"]']);
    assert.deepEqual([r.status, r.body.code, r.body.error, r.body.location.id], [409, 'stale', 'This job’s reserved equipment changed since this screen loaded it. Nothing was saved.', 'l1']);
    refused(await put({ title: 'x', fromUnits: 'e1' }, { tables: T() }), 400, 'fromUnits', 'fromUnits is the reserved equipment the job was seen with — a list.');
    const done = await put({ status: 'en_route', fromStatus: 'scheduled' }, { tables: T({ dispatch_jobs: [JOB({ status: 'en_route', locationId: null })] }), update: () => [] });
    assert.deepEqual([done.status, done.body.code, done.body.location], [409, 'already', null], 'none of its own, said as none');
});

test('JO9 — a link the job held when it was read, dropped by another member since: asked again, and refused as any named anew — never written back — RUN', async () => {
    const rows = [JOB()];   // its technician is no record of the org any more
    const r = await put({ assignedTechId: 't1', title: 'T2' }, { tables: T({ dispatch_jobs: rows }), update: () => { rows[0] = JOB({ assignedTechId: null }); return []; } });
    assert.deepEqual([r.status, r.body.field, r.wrote], [404, 'assignedTechId', ['update dispatch_jobs']], 'REGRESSION: a technician taken off the job, and deleted, put back on it');
    // Cleared by '', it names none.
    const none = await put({ assignedVehicleId: '', opportunityId: '' }, { tables: T({ dispatch_jobs: [JOB({ assignedVehicleId: 'v1' })] }) });
    assert.deepEqual([none.status, updated(none)], [200, [{ opportunityId: null, assignedVehicleId: null }]]);
});

test('JO10 — a job moved to another customer: never with the first one’s address, its account the new customer’s, never while an invoice bills the first — asked before, and held in the batch — RUN', async () => {
    refused(await put({ customerId: 'c2' }, { tables: T() }), 400, 'locationId', 'That address is not one of this customer’s — pick one of theirs.');
    const r = await put({ customerId: 'c2', locationId: 'l2' }, { tables: T({ dispatch_jobs: [JOB({ accountId: 'acc1' })] }) });
    assert.deepEqual([r.status, updated(r), r.body.location.id], [200, [{ customerId: 'c2', locationId: 'l2', accountId: 'acc2' }], 'l2'], JSON.stringify(r.body));
    assert.deepEqual(inBatch(r), ['lock dispatch_customers', 'holds dispatch_customers', 'lock dispatch_service_locations', 'holds dispatch_service_locations', 'lock dispatch_jobs', 'holds dispatch_jobs', 'no invoice', 'update dispatch_jobs'], 'REGRESSION: a customer or an address deleted that moment is named by the job');
    const merged = await put({ customerId: 'c2', locationId: null }, { tables: T({ accounts: [ACC('acc2', 'Beta', { mergeArchived: true })] }) });
    assert.deepEqual([merged.status, updated(merged), merged.body.location], [200, [{ customerId: 'c2', locationId: null, accountId: null }], null], 'an account merged away is none');
    // With an address typed: the one its screen saw was the other customer's, and is not asked for.
    const typed = await put({ customerId: 'c2', newLocation: OAK, fromAddress: AT_DOCK }, { tables: T() });
    assert.deepEqual([typed.status, typed.given('dispatch_service_locations').map((l) => l.customerId), updated(typed, 'dispatch_service_locations')], [200, ['c2'], []]);
    const INV = (status, more) => ({ invoiceNumber: 'INV-2026-0007', number: 'INV-2026-0007', jobId: 'j1', status, ...A, ...more });
    refused(await put({ customerId: 'c2', locationId: 'l2' }, { tables: T({ invoices: [INV('issued')] }) }), 409, 'customerId', 'INV-2026-0007 on this job is billed to its customer. Void it before moving the job to another. Nothing was saved.');
    refused(await put({ customerId: 'c2', locationId: 'l2' }, { tables: T({ invoices: [INV('draft')] }) }), 409, 'customerId', 'INV-2026-0007 on this job is billed to its customer. Void it before moving the job to another. Nothing was saved.');
    refused(await put({ customerId: 'c2', locationId: 'l2' }, { tables: T({ invoices: [INV('paid')] }) }), 409, 'customerId', 'INV-2026-0007 on this job is paid, so the job stays with its customer. Nothing was saved.');   // no invoice goes from paid to void
    assert.equal((await put({ customerId: 'c2', locationId: 'l2' }, { tables: T({ invoices: [INV('void'), INV('issued', B)] }) })).status, 200, 'a void one, or another org’s, bills nobody here');
    assert.equal((await put({ customerId: 'c1', title: 'T2' }, { tables: T({ invoices: [INV('issued')] }) })).status, 200, 'the customer it has');
    assert.match(r.batches[0].list[6].sql().text, /"invoices"\."org_id" = \$\d+ and "invoices"\."job_id" = \$\d+ and "invoices"\."status" <> 'void'/);
});

test('JO11 — a duration of nothing and a crew of nobody are refused where named anew, on a create and an edit; one the job holds is never asked — RUN', async () => {
    for (const [body, field, error] of [[{ durationMinutes: -1 }, 'durationMinutes', 'Duration must be more than 0.'], [{ durationMinutes: 0 }, 'durationMinutes', 'Duration must be more than 0.'], [{ crewSize: -2 }, 'crewSize', 'Crew size must be 1 or more.'], [{ crewSize: 1.5 }, 'crewSize', 'Crew size must be 1 or more.']]) {
        refused(await put(body, { tables: T() }), 400, field, error);
        refused(await call('dispatch-jobs', { method: 'POST', body: { id: 'j5', customerId: 'c1', title: 'New', ...body } }, { tables: T() }), 400, field, error);
    }
    assert.equal((await put({ title: 'T2', durationMinutes: -1 }, { tables: T({ dispatch_jobs: [JOB({ durationMinutes: -1 })] }) })).status, 200);
});

test('JO12 — a job deleted as its save landed: its move is recorded from its own row, no message goes, and the save says so — an office move and a technician’s — RUN', async () => {
    const TELL = { settings: settings({ customerNotifications: { enabled: true, onTheWayEmail: true, statusLink: false } }), dispatch_customers: [CUS('c1', 'Acme', { contactEmail: 'dock@acme.test' })], dispatch_technicians: [{ id: 't1', ...A, userId: 'user_me', firstName: 'Ana', lastName: 'Field', status: 'active' }] };
    const move = async (role, gone) => {
        const rows = [JOB({ stamp: 's1' })];
        const r = await call('dispatch-jobs', { method: 'PUT', qs: { id: 'j1' }, body: { status: 'en_route' }, env: { RESEND_API_KEY: 're_test' } }, { role, tables: T({ ...TELL, dispatch_jobs: rows }), update: (op) => (op.table === 'dispatch_jobs' && gone ? rows.splice(0) : undefined) });
        return { ...r, sent: r.ops.filter((o) => o.kind === 'fetch').length, moves: r.ops.filter((o) => o.kind === 'execute' && /insert into "dispatch_job_status_history"/.test(o.sql().text)).map((o) => o.sql()) };
    };
    for (const role of ['Admin', 'Technician']) {
        const r = await move(role, true);
        assert.deepEqual([r.status, r.body, r.sent], [404, { error: 'This job was deleted while it was being saved.' }, 0], `REGRESSION: ${role}: a job that is gone answered as saved, its customer told`);
        assert.equal(r.moves.length, 1);
        assert.match(r.moves[0].text.replace(/\s+/g, ' '), /insert into "dispatch_job_status_history" \(.*\) select .* from "dispatch_jobs" where "dispatch_jobs"\."id" = \$\d+ and "dispatch_jobs"\."org_id" = \$\d+ for share$/, 'REGRESSION: a history of no job');
        assert.deepEqual(['scheduled', 'en_route', 'user_me', 'j1', 'org_a'].filter((v) => !r.moves[0].params.includes(v)), []);
        const kept = await move(role, false);
        assert.deepEqual([kept.status, kept.sent > 0], [200, true], `${role}: ${JSON.stringify(kept.body)}`);
    }
});

test('JO13 — a technician’s notes over a co-technician’s saved since: refused, theirs still in the box; as the card was filled, sent again or naming none, saved — RUN', async () => {
    const tables = (stored) => T({ dispatch_technicians: [{ id: 't1', ...A, userId: 'user_me', firstName: 'Ana', lastName: 'Field', status: 'active' }], dispatch_jobs: [JOB({ status: 'on_site', stamp: 's1', ...stored })] });
    const send = (body, stored = { techNotes: 'Bo: valve stuck', completionNotes: 'Bo: done' }) => put(body, { role: 'Technician', tables: tables(stored) });
    const words = 'Another member changed the notes on this job. Nothing was saved — yours are still in the box.';
    for (const body of [{ techNotes: 'Mine', fromTechNotes: null }, { status: 'completed', techNotes: 'Mine', fromTechNotes: '' }, { completionNotes: '', fromCompletionNotes: 'Older' }]) {
        const r = await send(body);
        assert.deepEqual([r.status, r.body.code, r.body.error, r.body.job.techNotes, r.wrote], [409, 'stale', words, 'Bo: valve stuck', []], `REGRESSION: ${JSON.stringify(body)}: a co-technician's notes written over`);
    }
    for (const [body, stored] of [[{ techNotes: 'Mine', fromTechNotes: 'Bo: valve stuck' }], [{ techNotes: 'Bo: valve stuck', fromTechNotes: null }], [{ techNotes: 'Mine' }], [{ techNotes: 'Mine', fromTechNotes: '' }, { techNotes: null }], [{ status: 'completed', fromTechNotes: 'Older' }]]) {
        const r = await send(body, stored);
        assert.equal(r.status, 200, `${JSON.stringify(body)}: ${JSON.stringify(r.body)}`);
        assert.ok(!updated(r).some((u) => 'fromTechNotes' in u));
    }
});

test('JO14 — hours that end before they start block nothing: refused on time off and on a working week, a day as stored never asked — RUN', async () => {
    const BLOCK = { id: 'b1', ...A, techId: 't1', blockType: 'bt_pto', title: 'Leave', startDate: '2026-12-01', endDate: '2026-12-01', allDay: false, startTime: '14:00', endTime: '09:00', stamp: 's1' };
    const lists = { settings: settings({ timeOffTypes: [{ id: 'bt_pto', name: 'PTO' }] }), dispatch_technicians: [{ id: 't1', ...A, firstName: 'Ana', lastName: 'Field', status: 'active', skills: '["hvac"]', certifications: ['epa'], workingHours: { mon: { on: true, start: '17:00', end: '08:00' }, tue: { on: true, start: '08:00', end: '17:00' } } }] };
    const off = (method, body, held = BLOCK) => call('dispatch-schedule-blocks', { method, qs: method === 'PUT' ? { id: 'b1' } : {}, body }, { tables: { ...lists, dispatch_schedule_blocks: method === 'PUT' ? [held] : [] } });
    const words = 'The end time must be after the start time.';
    refused(await off('POST', { id: 'b2', techId: 't1', blockType: 'bt_pto', startDate: '2026-12-01', allDay: false, startTime: '14:00', endTime: '09:00' }), 400, 'endTime', words);
    refused(await off('PUT', { endTime: '13:00' }), 400, 'endTime', words);
    assert.equal((await off('PUT', { title: 'Away' })).status, 200, 'held from before the rule');
    assert.equal((await off('PUT', { endTime: '16:00' })).status, 200);
    const tech = (body) => call('dispatch-technicians', { method: 'PUT', qs: { id: 't1' }, body }, { tables: lists });
    const week = lists.dispatch_technicians[0].workingHours;
    refused(await tech({ workingHours: { ...week, tue: { on: true, start: '17:00', end: '08:00' } } }), 400, 'workingHours', 'Tuesday: the end time must be after the start time.');
    assert.equal((await tech({ workingHours: { ...week, tue: { on: true, start: '09:00', end: '17:00' } } })).status, 200, 'Monday as stored is not asked');
    // Lists held as JSON text before §0.445 and sent as the lists they are: nothing changed, nothing said.
    const same = await tech({ skills: ['hvac'], certifications: ['epa'] });
    assert.deepEqual([same.status, same.given('audit_log')], [200, []], 'REGRESSION: a list stored as text said to have changed');
    assert.equal((await tech({ skills: ['hvac', 'gas'] })).given('audit_log').length, 1);
});

test('JO15 — a part the customers do not have is refused, never answered by the customers themselves — RUN', async () => {
    for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
        const r = await call('dispatch-customers', { method, qs: { resource: 'lineitems', id: 'c1' }, body: method === 'GET' ? undefined : { id: 'c9', name: 'X' } }, { tables: T() });
        assert.deepEqual([r.status, r.body.error, r.wrote], [405, 'Not a part of customers.', []], `REGRESSION: ${method}: the customer itself was reached`);
    }
    assert.deepEqual((await call('dispatch-customers', { method: 'GET', qs: { resource: 'locations' } }, { tables: T() })).body.locations.map((l) => l.id), ['l1', 'l2']);
});

test('JO16 — an invoice is made on the customer and the account its job was read with: a job moved that moment is billed to neither — RUN', async () => {
    const tables = T({ dispatch_jobs: [JOB({ accountId: 'acc1' })] });
    const r = await call('invoices', { method: 'POST', body: { jobId: 'j1', lineItems: [] } }, { tables });
    const held = r.batches[0].list[1].sql();
    for (const [col, v] of [['customer_id', 'c1'], ['account_id', 'acc1']]) {
        const [, n] = new RegExp(`"${col}" is not distinct from \\$(\\d+)::text`).exec(held.text) || [];
        assert.equal(held.params[n - 1], v, `REGRESSION: ${col} not held`);
    }
    const moved = await call('invoices', { method: 'POST', body: { jobId: 'j1', lineItems: [] } }, { tables, execute: () => lost('22012') });
    assert.deepEqual([moved.status, moved.body.error, moved.stood('invoices')], [409, 'This job changed while its invoice was being made. Nothing was saved — reload to see the job.', []]);
});

test('JO17 — a list in a jsonb column is the list, never JSON text of one: as written by each save here, and in no function of Dispatch’s', async () => {
    const lists = await put({ coTechIds: null, needSkills: [], tags: ['a'], customFields: { k: 1 }, assignedEquipmentIds: ['e1'] }, { tables: T() });
    assert.deepEqual(updated(lists), [{ needSkills: [], tags: ['a'], customFields: { k: 1 }, coTechIds: [], assignedEquipmentIds: ['e1'] }]);
    const made = (await call('dispatch-jobs', { method: 'POST', body: { id: 'j5', customerId: 'c1', title: 'New' } }, { tables: T() })).given('dispatch_jobs')[0];
    assert.deepEqual(['coTechIds', 'needSkills', 'equipmentIds', 'assignedEquipmentIds', 'tags', 'customFields'].map((k) => made[k]), [[], [], [], [], [], {}]);
    const keys = new Set(Object.values(schema).filter((t) => is(t, PgTable)).flatMap((t) => (/^dispatch_/.test(t[Symbol.for('drizzle:Name')]) ? Object.entries(getTableColumns(t)).filter(([, c]) => c.columnType === 'PgJsonb').map(([k]) => k) : [])));
    assert.ok(keys.size >= 10, `the columns read (${keys.size})`);
    const texts = [];
    for (const f of readdirSync(new URL('netlify/functions/', ROOT)).filter((n) => /^(dispatch-|quote-to-job|_customerNotify|_jobDeal)/.test(n))) {
        const src = readFileSync(new URL(`netlify/functions/${f}`, ROOT), 'utf8');
        for (const [line, key] of src.matchAll(/^.*?\b(\w+)\s*[:=](?!=)[^,;]*JSON\.stringify\(.*$/gm)) if (keys.has(key) && !line.includes('::jsonb`')) texts.push(`${f}: ${line.trim()}`);
        assert.ok(!/to_jsonb\(/.test(src), `${f}: a text put into a jsonb column`);
    }
    assert.deepEqual(texts, []);
});

test('JO18 — a state or a ZIP taken off an address other jobs go to is taken off for this job alone: they keep theirs; one on file is taken only as typed; of this job alone, taken off in place — RUN', async () => {
    const WHOLE = { ...AT_DOCK, zip: '75201' }, whole = { ...DOCK, zip: '75201' };
    const off = (typed, jobs, ...own) => put({ newLocation: { ...WHOLE, ...typed }, fromAddress: WHOLE }, { tables: T({ dispatch_jobs: jobs, dispatch_service_locations: [whole, ...own] }) });
    for (const typed of [{ zip: '' }, { state: '' }, { state: '', zip: '' }]) {
        const r = await off(typed, two), [made] = r.given('dispatch_service_locations');
        assert.deepEqual([r.status, updated(r, 'dispatch_service_locations')], [200, []], `REGRESSION: ${JSON.stringify(typed)}: taken off every other job’s address`);
        assert.deepEqual([made.customerId, made.address, made.state || '', made.zip || '', updated(r)], ['c1', '1 Main St', { ...WHOLE, ...typed }.state, { ...WHOLE, ...typed }.zip, [{ locationId: made.id }]]);
        const alone = await off(typed, [JOB()]);
        assert.deepEqual([alone.status, alone.given('dispatch_service_locations'), alone.body.location.id, updated(alone, 'dispatch_service_locations').map((l) => [l.state || '', l.zip || ''])], [200, [], 'l1', [[made.state || '', made.zip || '']]]);
        assert.ok(inBatch(alone).includes('no other job'), 'held as this job’s alone');
    }
    // A second copy on file: with the ZIP it is what was corrected; without, it is the one typed.
    const copy = await off({ zip: '' }, two, { ...whole, id: 'l3' });
    assert.deepEqual([copy.status, copy.given('dispatch_service_locations').map((l) => l.zip), updated(copy, 'dispatch_service_locations')], [200, [null], []], 'REGRESSION: the ZIP taken off, back from the other copy');
    const bare = await off({ zip: '' }, two, { ...DOCK, id: 'l3' });
    assert.deepEqual([bare.status, bare.given('dispatch_service_locations'), updated(bare)], [200, [], [{ locationId: 'l3' }]]);
});

test('JO19 — a job whose customer is gone: its address corrected, cleared, or one of theirs taken; a new one is refused in words, nothing written — asked again where the customer went that moment — RUN', async () => {
    // The batch refuses what holds a customer that is not there, as the database does.
    const gone = (body, more = {}, customers = [CUS('c1', 'Beta', B)]) => put(body, { tables: T({ dispatch_customers: customers, ...more }), execute: (op) => { if (/exists \(select 1 from "dispatch_customers"/.test(op.sql().text) && !customers.some((c) => c.id === 'c1' && c.orgId === 'org_a')) lost('22012'); } });
    const fixed = await gone({ title: 'T2', newLocation: OAK, fromAddress: AT_DOCK });
    assert.deepEqual([fixed.status, updated(fixed, 'dispatch_service_locations'), updated(fixed)], [200, [{ ...OAK, name: '3 Oak St' }], [{ title: 'T2' }]], `REGRESSION: its address can never be corrected: ${JSON.stringify(fixed.body)}`);
    const better = await gone({ newLocation: { ...AT_DOCK, zip: '75202' }, fromAddress: AT_DOCK }, { dispatch_jobs: two });
    assert.deepEqual([better.status, updated(better, 'dispatch_service_locations').length], [200, 1]);
    const cleared = await gone({ locationId: null, fromAddress: AT_DOCK });
    assert.deepEqual([cleared.status, updated(cleared), cleared.body.location], [200, [{ locationId: null }], null]);
    const shop = { dispatch_service_locations: places(LOC('l3', 'c1', OAK)) };
    for (const body of [{ newLocation: OAK, fromAddress: AT_DOCK }, { locationId: 'l3' }]) {
        const taken = await gone(body, shop);
        assert.deepEqual([taken.status, updated(taken), taken.body.location.id], [200, [{ locationId: 'l3' }], 'l3']);
    }
    const words = 'This job’s customer is no longer in Dispatch, so it can’t be given a new address. Nothing was saved.';
    refused(await gone({ title: 'T2', newLocation: OAK, fromAddress: AT_DOCK }, { dispatch_jobs: two }), 404, 'customerId', words);
    refused(await gone({ newLocation: OAK, fromAddress: null }, { dispatch_jobs: [JOB({ locationId: null })] }), 404, 'customerId', words);
    // Deleted between the read and the batch: a new address holds them there, and the second asking says so.
    const customers = [CUS('c1', 'Acme')];
    const since = await put({ newLocation: OAK, fromAddress: AT_DOCK }, { tables: T({ dispatch_jobs: two, dispatch_customers: customers }), execute: (op) => { if (/exists \(select 1 from "dispatch_customers"/.test(op.sql().text)) { customers.length = 0; lost('22012'); } } });
    assert.deepEqual([since.status, since.body.error, since.batches.length, since.stood('dispatch_service_locations')], [404, words, 1, []], 'REGRESSION: an address of a customer deleted that moment');
});

test('JO20 — an address of another customer’s an old job still holds, sent again as held, is asked of no one: beside a technician, a vehicle, a unit, a plan or a level named anew the save lands; named anew, or its customer, it is asked — RUN', async () => {
    const own = (id) => ({ id, ...A, name: id, status: 'available' });
    const old = (job = {}) => T({ settings: settings({ dispatchLicenses: ['Apprentice', 'Lead'], revs: { dispatchLicenses: 'r1' } }), dispatch_jobs: [JOB({ locationId: 'l2', assignedTechId: null, assignedEquipmentIds: [], ...job })],
        dispatch_technicians: [own('t1')], dispatch_vehicles: [own('v1')], dispatch_equipment: [own('e1')], dispatch_service_plans: [own('p1')] });
    for (const anew of [{ assignedTechId: 't1' }, { coTechIds: ['t1'], assignedTechId: 't1' }, { assignedVehicleId: 'v1' }, { assignedEquipmentIds: ['e1'] }, { servicePlanId: 'p1' }, { minLicense: 'Lead' }]) {
        const r = await put({ locationId: 'l2', ...anew }, { tables: old() });
        assert.deepEqual([r.status, r.batches.length, updated(r)], [200, 1, [{ locationId: 'l2', ...anew }]], `REGRESSION: refused for good — ${JSON.stringify([anew, r.body.error])}`);
        assert.ok(!inBatch(r).some((x) => /service_locations/.test(x)), 'the address it holds is not asked');
    }
    for (const [body, job] of [[{ locationId: 'l1', assignedTechId: 't1' }, {}], [{ customerId: 'c2', locationId: 'l2', assignedTechId: 't1' }, {}]]) {
        const r = await put(body, { tables: old(job) });
        assert.deepEqual([r.status, inBatch(r).filter((x) => /service_locations/.test(x))], [200, ['lock dispatch_service_locations', 'holds dispatch_service_locations']], JSON.stringify([body, r.body.error]));
    }
});

// tests/dispatch-sweep.test.mjs (state §0.439, guide §18b253)
// The security sweep of Dispatch, the price book and saved reports: what a Technician is told of a record they reach, what a
// write refuses in words, what a delete leaves standing, and what the audit log says of who may read whose jobs. The real
// handlers run on the gate matrix's engine (no database, no network). The database's half — two invoices at once, a job's
// delete beside its invoice, the end of a visit — is tests/integration/dispatch-sweep.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOT, load } from './gates/engine.mjs';
import { shapeRefusal, blankRefusal } from '../netlify/functions/_inputs.mjs';
import { readFileSync } from 'node:fs';
import { techJob, techLine, techCustomer, techUnit, techPlan, techSelf } from '../netlify/functions/_techView.mjs';
import { isDay } from '../src/utils/dateLocal.js';
import { isYmd } from '../src/utils/invoices.js';
import { noticeEnding } from '../src/utils/customerNotifications.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);
const o = { orgId: 'org_a' };
const ON = { settings: [{ ...o, extra: { dispatchEnabled: true, timeOffTypes: [{ id: 'bt_pto', name: 'PTO' }] } }], users: [{ id: 'usr_me', ...o, clerkUserId: 'user_me', name: 'Me Admin' }] };
const TECH = { id: 'tech_me', ...o, userId: 'user_me', firstName: 'Ana', lastName: 'Field', status: 'active', employmentType: 'employee', laborRate: '40.00', overtimeRate: '60.00', notes: 'late twice', skills: ['hvac'] };
const JOB = { id: 'j1', ...o, jobNumber: 'JOB-2026-0001', customerId: 'c1', title: 'Tune-up', jobType: 'maintenance', status: 'on_site', assignedTechId: 'tech_me', coTechIds: '[]',
    photosCount: 2, laborCost: '80.00', invoiceStatus: 'issued', publicToken: 'tok', customerPoNumber: 'PO-7', stamp: 's1' };
const BLOCK = { id: 'b1', ...o, techId: 'tech_me', blockType: 'bt_pto', title: 'Leave', startDate: '2026-12-01', endDate: '2026-12-03', allDay: true, startTime: null, endTime: null, notes: null, stamp: 's1' };

// One request; rows by table, or a function of the operation. An update answers the row as written.
async function run(f, method, { role = 'Admin', rows = {}, body, qs = {}, execute } = {}) {
    invalidateRoster();
    const all = { ...ON, ...(typeof rows === 'function' ? {} : rows) };
    G.ops = []; G.clerk = {}; G.execute = execute || null;
    G.rows = typeof rows === 'function' ? (op) => rows(op) ?? all[op.table] ?? []
        : (op) => (op.kind === 'update' ? (all[op.table] || []).map((r) => ({ ...r, ...plainOf(op.given) })) : all[op.table] || []);
    G.auth = { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], orgRole: null, error: null };
    const res = await (await load(f))({ httpMethod: method, headers: {}, queryStringParameters: qs, path: '/.netlify/functions/' + f, body: body === undefined ? null : JSON.stringify(body) }, {});
    const written = (kind, table) => G.ops.filter((x) => x.kind === kind && x.table === table).map((x) => x.given);
    return { status: res.statusCode, said: JSON.parse(res.body || '{}'), written, audit: written('insert', 'audit_log') };
}
const plainOf = (given) => Object.fromEntries(Object.entries(given || {}).filter(([, v]) => v === null || typeof v !== 'object' || Array.isArray(v) || v instanceof Date));
const hours = (b) => [b.allDay, b.startTime, b.endTime];
const refused = (r, status, error, field) => assert.deepEqual([r.status, r.said.error, r.said.field], [status, error, field]);

test('a list or named values sent in another shape is refused by name; none is none; a field its create requires is not emptied', () => {
    const at = (shapes, data) => { const r = shapeRefusal(shapes, data, {}); return r && [r.statusCode, JSON.parse(r.body).field]; };
    for (const [shape, good, bad] of [
        ['words', [[], ['a'], ['a', 7], null, undefined], ['abc', 5, {}, [{}], [null], [['a']]]],
        ['list', [[], [{ a: 1 }], null], ['abc', {}, 5]],
        ['record', [{}, { a: [1] }, null], [[], 'abc', 5]],
        ['records', [{}, { mon: { on: true }, tue: null }, null], [[], 'x', { mon: 'on' }, { mon: [] }]],
    ]) {
        for (const v of good) assert.equal(at({ k: shape }, { k: v }), null, `${shape} ${JSON.stringify(v)}`);
        for (const v of bad) assert.deepEqual(at({ k: shape }, { k: v }), [400, 'k'], `REGRESSION — ${shape} took ${JSON.stringify(v)}`);
    }
    assert.equal(JSON.parse(shapeRefusal({ needSkills: 'words' }, { needSkills: 'hvac' }, {}).body).error, 'Need skills must be a list of words.');
    for (const v of ['', '   ', null, undefined]) assert.equal(JSON.parse(blankRefusal({ customerId: v }, ['title', 'customerId'], {}).body).error, 'Customer cannot be blank.');
    for (const data of [{}, { title: 'x' }, { title: 0 }]) assert.equal(blankRefusal(data, ['title', 'customerId'], {}), null);
});

test('a day is one the calendar has: an invoice and time off take no 30 February', () => {
    for (const d of ['2026-02-28', '2028-02-29', '2026-12-31']) assert.ok(isDay(d) && isYmd(d), d);
    for (const d of ['2026-02-29', '2026-02-30', '2026-13-01', '2026-4-1', 'soon', '', null, 20261201, '2026-12-01T00:00:00Z']) assert.ok(!isDay(d) && !isYmd(d), `REGRESSION — ${d}`);
});

test('what a Technician is told: each view hands on only the fields it names — no money, no link, no note about them — RUN', async () => {
    const all = (extra) => ({ id: 'x', madeLater: 'secret', ...extra });
    assert.deepEqual(techJob(all({ title: 'T', laborCost: 1, materialCost: 1, totalCost: 1, invoiceAmount: 1, invoiceStatus: 'paid', invoicePaidAt: 'x', customerPoNumber: 'x', publicToken: 'x', customerNotifications: [], quoteId: 'q', opportunityId: 'd', accountId: 'a' })), { id: 'x', title: 'T' });
    assert.deepEqual(techLine(all({ description: 'Filter', quantity: '2', unitPrice: '9', totalPrice: '18', taxable: true })), { id: 'x', description: 'Filter', quantity: '2' });
    assert.deepEqual(techCustomer(all({ name: 'Acme', creditLimit: 1, paymentMethod: 'x', taxExempt: true, taxExemptId: 'x', accountId: 'a' })), { id: 'x', name: 'Acme' });
    assert.deepEqual(techUnit(all({ name: 'Meter', purchasePrice: 1, purchaseDate: 'x' })), { id: 'x', name: 'Meter' });
    assert.deepEqual(techPlan(all({ name: 'Gold', price: 1, billingPeriod: 'x', discountPercent: 1 })), { id: 'x', name: 'Gold' });
    assert.deepEqual(techSelf(all({ firstName: 'Ana', laborRate: 1, overtimeRate: 1, notes: 'late twice' })), { id: 'x', firstName: 'Ana' });
    assert.equal(techJob(null), null);
    const own = { dispatch_technicians: [TECH], dispatch_jobs: [JOB] };
    const hidden = ['laborCost', 'invoiceStatus', 'publicToken', 'customerPoNumber'];
    for (const [what, r] of [['the list', (await run('dispatch-jobs', 'GET', { role: 'Technician', rows: own })).said.jobs[0]],
        ['their save', (await run('dispatch-jobs', 'PUT', { role: 'Technician', rows: own, qs: { id: 'j1' }, body: { techNotes: 'done' } })).said.job],
        ['a refused move', (await run('dispatch-jobs', 'PUT', { role: 'Technician', rows: own, qs: { id: 'j1' }, body: { status: 'en_route' } })).said.job]]) {
        assert.equal(r?.title, 'Tune-up', what);
        for (const k of hidden) assert.ok(!(k in r), `REGRESSION — ${what} told a Technician ${k}`);
    }
    const office = (await run('dispatch-jobs', 'GET', { role: 'Dispatcher', rows: own })).said.jobs[0];
    for (const k of hidden) assert.ok(k in office, `the office reads ${k}`);
    assert.ok(!('laborRate' in (await run('dispatch-technicians', 'GET', { role: 'Technician', rows: own })).said.technicians[0]));
    assert.equal((await run('dispatch-technicians', 'GET', { role: 'Dispatcher', rows: own })).said.technicians[0].laborRate, '40.00');
    assert.ok(!('laborCost' in (await run('dispatch-jobs', 'GET', { role: 'Technician', rows: own, qs: { id: 'j1' } })).said.job), 'REGRESSION — one job, opened, told a Technician its cost');
    // Their job's lines, customer, plan and units.
    const reached = { ...own, dispatch_job_line_items: [{ id: 'l1', ...o, jobId: 'j1', description: 'Filter', unitPrice: '9' }, { id: 'l2', ...o, jobId: 'j1', itemType: 'discount', description: 'Discount (10%)', quantity: '1' }], dispatch_customers: [{ id: 'c1', ...o, name: 'Acme', creditLimit: '500', servicePlanId: 'p1' }],
        dispatch_service_plans: [{ id: 'p1', ...o, name: 'Gold', price: '99' }], dispatch_equipment: [{ id: 'e1', ...o, name: 'Meter', checkedOutToId: 'tech_me', purchasePrice: '300' }] };
    for (const [f, key, field, qs] of [['dispatch-jobs', 'lineItems', 'unitPrice', { resource: 'lineitems', jobId: 'j1' }], ['dispatch-customers', 'customers', 'creditLimit'], ['dispatch-service-plans', 'plans', 'price'], ['dispatch-equipment', 'equipment', 'purchasePrice']]) {
        const rows = { ...reached, dispatch_jobs: [{ ...JOB, servicePlanId: 'p1' }] };
        const told = (await run(f, 'GET', { role: 'Technician', rows, qs })).said[key], read = (await run(f, 'GET', { role: 'Dispatcher', rows, qs })).said[key], [theirs] = told, [offices] = read;
        if (key === 'lineItems') assert.deepEqual([told.length, read.length], [1, 2], "REGRESSION — a Technician was told the deal's discount");
        assert.ok(theirs?.id && !(field in theirs), `REGRESSION — ${f} told a Technician ${field}`);
        assert.ok(field in offices, `${f}: the office reads ${field}`);
    }
    // The price book and the shared reports: none for a role that sells and reports nothing, as its other CRM lists.
    for (const [f, key, table] of [['products', 'products', 'products'], ['saved-reports', 'reports', 'saved_reports']]) {
        const rows = { [table]: [{ id: 'r1', ...o, name: 'Floor', isShared: true, dims: [], config: {} }] };
        for (const role of ['Technician', 'Nonsense']) assert.deepEqual([(await run(f, 'GET', { role, rows })).said[key].length, G.ops.length], [0, 0], `${f} ${role}`);
        for (const role of ['ReadOnly', 'User']) assert.equal((await run(f, 'GET', { role, rows })).said[key].length, 1, `${f} ${role}`);
    }
});

test('a finished visit is its record: no signature or photo after it, a count below 0 refused, and it ends as it finishes — RUN', async () => {
    const put = (status, body) => run('dispatch-jobs', 'PUT', { role: 'Technician', rows: { dispatch_technicians: [TECH], dispatch_jobs: [{ ...JOB, status }] }, qs: { id: 'j1' }, body });
    for (const status of ['completed', 'cancelled']) for (const body of [{ customerSignature: true }, { photosCount: 9 }]) {
        const r = await put(status, body);
        refused(r, 409, 'This job is finished, so its signature and photos can no longer change. Nothing was saved.', undefined);
        assert.deepEqual(r.written('update', 'dispatch_jobs'), []);
    }
    assert.equal((await put('completed', { techNotes: 'left the key' })).status, 200, 'its notes still take words');
    refused(await put('on_site', { photosCount: -1 }), 400, 'Photos count cannot be below 0.', 'photosCount');
    assert.equal((await put('on_site', { photosCount: 0 })).status, 200);
    assert.ok((await put('on_site', { status: 'completed' })).written('update', 'dispatch_jobs')[0].actualEnd instanceof Date, 'REGRESSION — a visit finished in the field had no end');
});

test('the office saves no job without its customer or its title, and no list that is not one; a new job carries no invoice figure — RUN', async () => {
    const put = (body) => run('dispatch-jobs', 'PUT', { role: 'Dispatcher', rows: { dispatch_jobs: [JOB] }, qs: { id: 'j1' }, body });
    refused(await put({ title: ' ' }), 400, 'Title cannot be blank.', 'title');
    refused(await put({ customerId: null }), 400, 'Customer cannot be blank.', 'customerId');
    refused(await put({ tags: 'urgent' }), 400, 'Tags must be a list of words.', 'tags');
    const post = (body) => run('dispatch-jobs', 'POST', { role: 'Dispatcher', body: { id: 'j2', customerId: 'c1', title: 'New', ...body },
        rows: ({ kind, table, given }) => (table === 'dispatch_jobs' ? (kind === 'insert' ? [given] : []) : table === 'dispatch_customers' ? [{ id: 'c1', ...o, name: 'Acme' }] : undefined) });
    refused(await post({ customFields: [] }), 400, 'Custom fields must be named values.', 'customFields');
    const made = (await post({ invoiceStatus: 'paid', invoiceAmount: '900', invoicePaidAt: '2026-12-01' })).written('insert', 'dispatch_jobs')[0];
    assert.deepEqual([made.invoiceStatus, made.invoiceAmount, made.invoicePaidAt, made.actualEnd], ['none', null, null, null], 'REGRESSION — a new job filed as paid');
    assert.ok((await post({ status: 'completed' })).written('insert', 'dispatch_jobs')[0].actualEnd instanceof Date);
    // A part answers its own methods: a PUT to a job's line items edited the job.
    for (const [resource, methods] of [['lineitems', ['PUT', 'PATCH']], ['history', ['POST', 'PUT', 'DELETE']], ['other', ['GET', 'PUT']]]) for (const m of methods) {
        const r = await run('dispatch-jobs', m, { role: 'Dispatcher', rows: { dispatch_jobs: [JOB] }, qs: { resource, id: 'j1', jobId: 'j1' }, body: m === 'GET' ? undefined : { title: 'Moved' } });
        assert.deepEqual([r.status, r.written('update', 'dispatch_jobs')], [405, []], `REGRESSION — ${m} ${resource}`);
    }
});

test('time off: real days, the end after the start by the days it will have, hours whole or none, and never over a block changed since — RUN', async () => {
    const put = (body, rows = { dispatch_schedule_blocks: [BLOCK] }) => run('dispatch-schedule-blocks', 'PUT', { role: 'Dispatcher', rows, qs: { id: 'b1' }, body });
    const stored = async (body) => plainOf((await put(body)).written('update', 'dispatch_schedule_blocks')[0]);
    refused(await put({ startDate: 'soon' }), 400, 'Start date is not a day the calendar has.', 'startDate');
    refused(await put({ endDate: '2026-02-30' }), 400, 'End date is not a day the calendar has.', 'endDate');
    refused(await put({ startDate: '' }), 400, 'Start date cannot be blank.', 'startDate');
    refused(await put({ endDate: '2026-11-30' }), 400, 'The end date cannot be before the start date.', 'endDate');   // one end alone, against the stored other
    refused(await put({ startDate: '2026-12-04' }), 400, 'The end date cannot be before the start date.', 'endDate');
    assert.equal((await stored({ endDate: '' })).endDate, '2026-12-01', 'no end is its first day');
    assert.equal((await stored({ startDate: '2026-12-03' })).startDate, '2026-12-03');
    assert.deepEqual(hours(await stored({ allDay: false })), [true, null, null], 'REGRESSION — a partial day with no hours blocked nothing');
    assert.deepEqual(hours(await stored({ allDay: false, startTime: '09:00', endTime: '11:00' })), [false, '09:00', '11:00']);
    assert.ok(!('allDay' in await stored({ notes: 'x' })) && !('endDate' in await stored({ notes: 'x' })), 'a note asks nothing of the days');
    // A day held from before the rule is never asked again.
    assert.equal((await put({ startDate: '2026-02-30', notes: 'x' }, { dispatch_schedule_blocks: [{ ...BLOCK, startDate: '2026-02-30', endDate: '2026-03-02' }] })).status, 200);
    const missed = (now) => { let reads = 0; return ({ kind, table }) => (table !== 'dispatch_schedule_blocks' ? undefined : kind === 'update' ? [] : reads++ ? now : [BLOCK]); };
    const stale = await put({ endDate: '2026-12-05' }, missed([{ ...BLOCK, endDate: '2026-12-09' }]));
    assert.deepEqual([stale.status, stale.said.code, stale.said.block.endDate, stale.audit.length], [409, 'stale', '2026-12-09', 0]);
    assert.equal((await put({ endDate: '2026-12-05' }, missed([]))).status, 404);
    const post = (body) => run('dispatch-schedule-blocks', 'POST', { role: 'Dispatcher', body: { id: 'b2', techId: 'tech_me', blockType: 'bt_pto', startDate: '2026-12-01', ...body } });
    refused(await post({ startDate: 'soon' }), 400, 'Start date is not a day the calendar has.', 'startDate');
    refused(await post({ endDate: '2026-11-30' }), 400, 'The end date cannot be before the start date.', 'endDate');
    // What changed, by name; a save that changes nothing leaves no row.
    assert.equal((await put({ title: 'Holiday' })).audit[0].detail, 'Updated by Dispatcher: title · now bt_pto · 2026-12-01 → 2026-12-03');
    const same = await put({ title: 'Leave' });
    assert.deepEqual([same.status, same.audit.length], [200, 0]);
});

test("a technician's save says what it changed, and a sign-in linked, unlinked or moved in words — RUN", async () => {
    const members = [{ id: 'usr_2', ...o, clerkUserId: 'user_two', name: 'Two', active: true }];
    const put = async (held, body) => (await run('dispatch-technicians', 'PUT', { role: 'Admin', qs: { id: 'tech_me' }, body,
        rows: ({ kind, table, given, fields }) => (table === 'dispatch_technicians' ? (kind === 'update' ? [{ ...TECH, ...held, ...given }] : fields ? [] : [{ ...TECH, ...held }]) : table === 'users' ? members : undefined) })).audit;
    assert.equal((await put({}, { laborRate: '55.00' }))[0].detail, 'Updated by Admin: labor rate');
    assert.equal((await put({}, { status: 'inactive' }))[0].detail, 'Updated by Admin: status active → inactive');
    assert.equal((await put({}, { userId: null }))[0].detail, 'Updated by Admin: sign-in unlinked');
    assert.equal((await put({ userId: null }, { userId: 'usr_2' }))[0].detail, 'Updated by Admin: sign-in linked');
    assert.equal((await put({}, { userId: 'usr_2' }))[0].detail, 'Updated by Admin: sign-in moved to another member');
    assert.deepEqual(await put({}, { firstName: 'Ana' }), []);
    // Another member's change, landed between this save's read and its write, is not said as this one's.
    const beside = async (body) => (await run('dispatch-technicians', 'PUT', { role: 'Admin', qs: { id: 'tech_me' }, body,
        rows: ({ kind, table, given, fields }) => (table === 'dispatch_technicians' ? (kind === 'update' ? [{ ...TECH, laborRate: '99.00', userId: 'user_two', ...given }] : fields ? [] : [TECH]) : table === 'users' ? members : undefined) })).audit;
    assert.equal((await beside({ status: 'inactive' }))[0].detail, 'Updated by Admin: status active → inactive', "REGRESSION — another member's change said under this one's name");
    assert.deepEqual(await beside({ firstName: 'Ana' }), []);
    const [row] = await put({}, { laborRate: '55.00' });
    assert.deepEqual([row.action, row.entityName], ['dispatch_technician.updated', 'Ana Field']);
    const tech = (body) => run('dispatch-technicians', 'PUT', { rows: { dispatch_technicians: [TECH] }, qs: { id: 'tech_me' }, body });
    refused(await tech({ lastName: '' }), 400, 'Last name cannot be blank.', 'lastName');
    refused(await tech({ workingHours: { mon: 'all' } }), 400, 'Working hours must be named values.', 'workingHours');
    assert.equal((await run('dispatch-technicians', 'DELETE', { rows: { dispatch_technicians: [TECH] }, qs: { id: 'tech_me' } })).audit[0].detail, 'A sign-in was linked to it');
});

test('a delete leaves what other records name: a customer, a location, a unit still out, a plan customers are on — RUN', async () => {
    const del = (f, table, counts, qs = {}) => run(f, 'DELETE', { qs: { id: 'x1', ...qs }, rows: (op) => (op.kind === 'delete' ? (counts === null ? [{ id: 'x1', name: 'Acme', customerNumber: 'C-1' }] : []) : op.kind === 'select' && counts && op.table in counts ? counts[op.table] : undefined) });
    refused(await del('dispatch-customers', 'dispatch_customers', { dispatch_jobs: [{ n: 2 }], invoices: [{ n: 1 }] }), 409, '2 jobs and 1 invoice name this customer, so it stays on record. Nothing was deleted.', undefined);
    refused(await del('dispatch-customers', 'dispatch_customers', { dispatch_jobs: [{ n: 1 }], invoices: [{ n: 0 }] }), 409, '1 job names this customer, so it stays on record. Nothing was deleted.', undefined);
    refused(await del('dispatch-customers', 'dispatch_service_locations', { dispatch_jobs: [{ n: 3 }] }, { resource: 'locations' }), 409, '3 jobs name this location, so it stays on record. Nothing was deleted.', undefined);
    refused(await del('dispatch-equipment', 'dispatch_equipment', { dispatch_equipment: [{ id: 'x1', status: 'checked_out', checkedOutToId: 't1' }] }), 409, 'This item is checked out. Set its status to Available, save, then delete it. Nothing was deleted.', undefined);   // its status since §0.446
    for (const f of ['dispatch-customers', 'dispatch-equipment', 'dispatch-service-plans']) {
        const r = await del(f, '', null);
        assert.deepEqual([r.status, r.audit.length], [200, 1], f);
    }
    const loc = (body) => run('dispatch-customers', 'PUT', { rows: { dispatch_service_locations: [{ id: 'l1', ...o, customerId: 'c1', name: 'Dock', address: '1 Main', city: 'Dallas' }] }, qs: { id: 'l1', resource: 'locations' }, body });
    for (const [k, said] of [['name', 'Name'], ['address', 'Address'], ['city', 'City']]) refused(await loc({ [k]: '' }), 400, `${said} cannot be blank.`, k);
    // Already gone: nothing deleted, nothing said to have been.
    const none = await del('dispatch-customers', '', { dispatch_jobs: [{ n: 0 }], invoices: [{ n: 0 }] });
    assert.deepEqual([none.status, none.audit.length], [200, 0]);
});

test('an invoice: paid by a figure, refused in words when it changed meanwhile, its payment in the log — RUN', async () => {
    const INV = { id: 'i1', ...o, jobId: 'j1', invoiceNumber: 'INV-2026-0001', status: 'issued', total: '100.00', taxRate: '0', lineItems: [], stamp: 's1' };
    const pay = (amountPaid, rows = { invoices: [INV], dispatch_jobs: [JOB] }) => run('invoices', 'PUT', { rows, qs: { id: 'i1' }, body: { status: 'paid', paidAt: '2026-12-20', ...(amountPaid === undefined ? {} : { amountPaid }) } });
    for (const bad of [true, 'abc', -1, [], {}, '1,000']) refused(await pay(bad), 400, 'Amount paid must be a number, 0 or more.', 'amountPaid');
    for (const [sent, kept] of [[undefined, '100.00'], [null, '100.00'], ['', '100.00'], ['  ', '100.00'], [0, '0.00'], [' 40.5 ', '40.50']]) assert.equal((await pay(sent)).written('update', 'invoices')[0].amountPaid, kept, JSON.stringify(sent));
    assert.match((await pay(40)).audit[0].detail, / · \$40\.00 received 2026-12-20$/);
    const missed = (now) => { let reads = 0; return ({ kind, table }) => (table === 'dispatch_jobs' ? [JOB] : table !== 'invoices' ? undefined : kind !== 'select' ? [] : reads++ ? now : [INV]); };
    const stale = await pay(40, missed([{ ...INV, status: 'void' }]));
    assert.deepEqual([stale.status, stale.said.code, stale.said.error, stale.said.invoice.status, stale.audit.length], [409, 'stale', 'INV-2026-0001 was changed meanwhile — it is void now. Nothing was saved.', 'void', 0]);
    assert.equal((await pay(40, missed([]))).status, 404);
    const unpaid = await run('invoices', 'DELETE', { qs: { id: 'i1' }, rows: (() => { let reads = 0; return ({ kind, table }) => (table === 'dispatch_jobs' ? [JOB] : table !== 'invoices' ? undefined : kind === 'delete' ? [] : reads++ ? [INV] : [{ ...INV, status: 'draft' }]); })() });
    assert.deepEqual([unpaid.status, unpaid.said.code, unpaid.audit.length], [409, 'stale', 0], 'REGRESSION — a draft issued meanwhile was said to be deleted');
    // A create beaten by another's, or by the job's delete: the batch aborts, and the invoice that stands is named.
    const create = (beside) => { let live = 0; return run('invoices', 'POST', { body: { jobId: 'j1', lineItems: [] }, execute: () => { throw Object.assign(new Error('division by zero'), { code: '22012' }); },
        rows: ({ kind, table, fields }) => (table === 'dispatch_jobs' ? [JOB] : table !== 'invoices' ? undefined : kind !== 'select' ? [] : fields ? [] : live++ ? beside : []) }); };
    refused(await create([{ ...INV, status: 'draft' }]), 409, 'INV-2026-0001 is already open on this job. Void it to start another.', undefined);
    refused(await create([]), 409, 'This job changed while its invoice was being made. Nothing was saved — reload to see the job.', undefined);
});

test('a job with an invoice not void is not deleted, the words by how it stands; its lines go only with it — RUN', async () => {
    const del = (status, late) => { let asked = 0; return run('dispatch-jobs', 'DELETE', { qs: { id: 'j1' }, rows: ({ kind, table }) => (table === 'dispatch_jobs' ? (kind === 'delete' && late ? [] : [JOB])
        : table === 'invoices' ? (status && (!late || asked++) ? [{ invoiceNumber: 'INV-1', status }] : []) : undefined) }); };
    refused(await del('draft'), 409, 'INV-1 on this job is a draft. Void it before deleting the job. Nothing was deleted.', undefined);
    refused(await del('issued'), 409, 'INV-1 on this job is issued. Void it before deleting the job. Nothing was deleted.', undefined);
    const paid = await del('paid');
    refused(paid, 409, 'INV-1 on this job is paid, so the job stays on record. Nothing was deleted.', undefined);
    assert.ok(!G.ops.some((x) => x.kind === 'delete'));
    const late = await del('draft', true);   // raised between the read and the delete
    assert.deepEqual([late.status, late.said.code, late.audit.length], [409, 'inUse', 0]);
    const gone = await del(null);
    assert.deepEqual([gone.status, gone.audit[0].action], [200, 'dispatch_job.deleted']);
    // Read, then deleted by another request before this one's delete: not there to delete, nor after it (state §0.446).
    const already = await run('dispatch-jobs', 'DELETE', { qs: { id: 'j1' }, rows: ({ kind, table }) => (table === 'dispatch_jobs' ? (kind === 'delete' || G.ops.some((x) => x.kind === 'delete') ? [] : [JOB]) : table === 'invoices' ? [] : undefined) });
    assert.deepEqual([already.status, already.audit.length], [200, 0], 'one another request deleted is not said to be deleted by this one');
});

test("a customer's notice: what the trail says when it did not go, or may have — never the service's own text — RUN", async () => {
    const err = (x) => Object.assign(new Error('550 mailbox pat@acme.test unavailable'), x);
    assert.deepEqual(noticeEnding(err({}), 'email'), { error: 'The email service did not answer — the email may have been sent', unknown: true });
    assert.deepEqual(noticeEnding(err({ status: 500 }), 'sms'), { error: 'The text service did not answer — the text may have been sent', unknown: true });
    assert.deepEqual(noticeEnding(err({ status: 422 }), 'email'), { error: 'The email service refused it' });
    assert.deepEqual(noticeEnding(err({ notSent: true }), 'email'), { error: 'The email service is not set up on this site' });
    const { notifyCustomer } = await import(new URL('netlify/functions/_customerNotify.mjs', ROOT).href);
    const notice = async (key) => {
        G.ops = []; G.execute = null; G.rows = { settings: [{ ...o, extra: { dispatchEnabled: true, customerNotifications: { enabled: true, statusLink: false, confirmationSms: false } } }], dispatch_customers: [{ id: 'c1', ...o, name: 'Acme', contactEmail: 'pat@acme.test' }], dispatch_technicians: [], dispatch_jobs: [JOB] };
        if (key) process.env.RESEND_API_KEY = key;
        try { return (await notifyCustomer({ orgId: 'org_a', before: null, after: { ...JOB, status: 'scheduled', scheduledDate: '2026-12-28' } })).sent.map((x) => [x.channel, x.ok, x.error, x.unknown]); } finally { delete process.env.RESEND_API_KEY; }
    };
    assert.deepEqual(await notice('re_test'), [['email', false, 'The email service did not answer — the email may have been sent', true]], 'the network failed under the send');
    assert.deepEqual(await notice(), [['email', false, 'The email service is not set up on this site', undefined]]);
});

test("a shared report's audit row says a share by what it was and is, not by the keys sent — RUN", async () => {
    const REPORT = { id: 'r1', ...o, ownerId: 'user_me', name: 'Wins', dims: [], config: {}, isShared: false };
    const put = async (held, body) => (await run('saved-reports', 'PUT', { body: { id: 'r1', ...body }, rows: ({ kind, table, given }) => (table === 'saved_reports' ? [{ ...REPORT, ...held, ...(kind === 'update' ? given : {}) }] : undefined) })).audit[0]?.action;
    assert.equal(await put({}, { isShared: true }), 'saved_report.shared');
    assert.equal(await put({}, { isShared: true, name: 'Wins 2' }), 'saved_report.shared', 'REGRESSION — a share beside a new name was "updated"');
    assert.equal(await put({ isShared: true }, { isShared: false }), 'saved_report.unshared');
    assert.notEqual(await put({ isShared: true }, { isShared: true }), 'saved_report.shared');
    assert.equal(await put({}, { name: 'Wins 2' }), 'saved_report.updated');
});

// What each held write asks of the database, as drizzle writes it: the itest runs these; the harness reads them here.
test('each held write carries its condition in its own SQL', async () => {
    G.sql = true;
    try {
        const texts = (pick) => G.ops.filter(pick).map((x) => { const q = x.sql(); return q.text.replace(/\s+/g, ' ') + ' ' + JSON.stringify(q.params); });
        const one = (kind, table) => { const t = texts((x) => x.kind === kind && x.table === table); assert.equal(t.length, 1, `${kind} ${table}: ${t.length}`); return t[0]; };
        const has = (text, ...parts) => { for (const p of parts) assert.ok(text.includes(p), `REGRESSION — not asked: ${p}\n${text}`); };
        const INV = { id: 'i1', ...o, jobId: 'j1', invoiceNumber: 'INV-1', status: 'draft', total: '1.00', taxRate: '0', lineItems: [], stamp: '2026-12-01 10:00:00' };
        await run('invoices', 'PUT', { rows: { invoices: [INV], dispatch_jobs: [JOB] }, qs: { id: 'i1' }, body: { notes: 'x' } });
        has(one('update', 'invoices'), '"updated_at"', '2026-12-01 10:00:00');
        has(one('update', 'dispatch_jobs'), '"actual_end" = case when "dispatch_jobs"."status" in (', 'then coalesce("dispatch_jobs"."actual_end", "dispatch_jobs"."updated_at") else "dispatch_jobs"."actual_end" end');
        await run('invoices', 'DELETE', { rows: { invoices: [INV], dispatch_jobs: [JOB] }, qs: { id: 'i1' } });
        has(one('delete', 'invoices'), '"invoices"."status" = $3', '"draft"');
        // A create: the job locked, then asked to be there with no live invoice, then the insert, then the mirror.
        await run('invoices', 'POST', { body: { jobId: 'j1', lineItems: [] }, rows: ({ kind, table, given }) => (table === 'dispatch_jobs' ? [JOB] : table === 'invoices' ? (kind === 'insert' ? [{ ...INV, ...given }] : []) : undefined) });
        const batch = G.ops.find((x) => x.kind === 'batch').list;
        assert.deepEqual(batch.map((x) => x.kind), ['execute', 'execute', 'insert', 'update']);
        has(batch[0].sql().text, 'for update');
        has(batch[1].sql().text.replace(/\s+/g, ' '), 'select 1 / (case when exists (select 1 from "dispatch_jobs" where', 'and not exists (select 1 from "invoices" where "invoices"."org_id" =', '<> \'void\') then 1 else 0 end)');
        // The office's save: the end of a visit, and the link.
        const put = async (body) => { await run('dispatch-jobs', 'PUT', { role: 'Dispatcher', rows: { dispatch_jobs: [JOB], dispatch_customers: [{ id: 'c2', ...o, name: 'Two' }] }, qs: { id: 'j1' }, body }); return one('update', 'dispatch_jobs'); };
        has(await put({ status: 'completed' }), '"actual_end" = case when "dispatch_jobs"."status" = $', 'then coalesce("dispatch_jobs"."actual_end", "dispatch_jobs"."updated_at") else timezone(\'utc\', now()) end');
        has(await put({ customerId: 'c2' }), '"public_token" = case when "dispatch_jobs"."customer_id" = ', 'then "dispatch_jobs"."public_token" end');
        const back = await put({ status: 'on_site' });
        has(back, '"actual_end" = $'); assert.ok(!back.includes('case when') && back.includes('null'), back);
        // Every other write of a job's last change keeps the end of one finished before the end was kept.
        const KEPT = ['"actual_end" = case when "dispatch_jobs"."status" in (', 'then coalesce("dispatch_jobs"."actual_end", "dispatch_jobs"."updated_at") else "dispatch_jobs"."actual_end" end'];
        has(await put({ techNotes: 'x' }), ...KEPT);
        for (const [status, body] of [['completed', { techNotes: 'left the key' }], ['scheduled', { status: 'en_route' }]]) {
            await run('dispatch-jobs', 'PUT', { role: 'Technician', rows: { dispatch_technicians: [TECH], dispatch_jobs: [{ ...JOB, status }] }, qs: { id: 'j1' }, body });
            has(one('update', 'dispatch_jobs'), ...KEPT);
        }
        const MERGE = readFileSync(new URL('netlify/functions/merge.mjs', ROOT), 'utf8');
        assert.equal(MERGE.split('actualEnd: endKept').length - 1, 2, 'a merge and its Undo, each');
        // The notice's link is made only while the job is still the customer's it was sent to.
        const { notifyCustomer } = await import(new URL('netlify/functions/_customerNotify.mjs', ROOT).href);
        G.ops = []; G.rows = { settings: [{ ...o, extra: { dispatchEnabled: true, customerNotifications: { enabled: true, statusLink: true, confirmationSms: false } } }], dispatch_customers: [{ id: 'c1', ...o, name: 'Acme' }], dispatch_technicians: [], dispatch_jobs: [] };
        await notifyCustomer({ orgId: 'org_a', before: null, after: { ...JOB, publicToken: null, status: 'scheduled', scheduledDate: '2026-12-28' } });
        has(texts((x) => x.kind === 'update' && x.table === 'dispatch_jobs')[0], 'coalesce("dispatch_jobs"."public_token"', '"dispatch_jobs"."customer_id" = $');
        // A job's delete: locked first; deleted while no invoice keeps it; its lines and history only once it is gone.
        await run('dispatch-jobs', 'DELETE', { qs: { id: 'j1' }, rows: { dispatch_jobs: [JOB] } });
        assert.deepEqual(G.ops.find((x) => x.kind === 'batch').list.map((x) => [x.kind, x.table]), [['execute', ''], ['delete', 'dispatch_jobs'], ['delete', 'dispatch_job_line_items'], ['delete', 'dispatch_job_status_history'],
            ['update', 'dispatch_equipment'], ['update', 'dispatch_equipment']]);   // its units go back (state §0.446; tests/dispatch-holds.test.mjs)
        has(one('delete', 'dispatch_jobs'), 'not exists (select "id" from "invoices" where', '"void"');
        has(texts((x) => x.kind === 'select' && x.table === 'invoices')[0], '"invoices"."status" <> $', '"void"');   // a void one keeps nothing
        for (const t of ['dispatch_job_line_items', 'dispatch_job_status_history']) has(one('delete', t), 'not exists (select "id" from "dispatch_jobs" where');
        // The others.
        const del = async (f, table, qs = {}) => { await run(f, 'DELETE', { qs: { id: 'x1', ...qs }, rows: { [table]: [{ id: 'x1', ...o, name: 'X' }] } }); return one('delete', table); };
        has(await del('dispatch-customers', 'dispatch_customers'), 'not exists (select "id" from "dispatch_jobs" where ("dispatch_jobs"."org_id" =', '"dispatch_jobs"."customer_id" =', 'not exists (select "id" from "invoices" where ("invoices"."org_id" =', '"invoices"."customer_id" =');
        has(await del('dispatch-customers', 'dispatch_service_locations', { resource: 'locations' }), 'not exists (select "id" from "dispatch_jobs" where', '"dispatch_jobs"."location_id" =');
        has(await del('dispatch-equipment', 'dispatch_equipment'), '"dispatch_equipment"."status" is distinct from \'checked_out\' or ', '("dispatch_equipment"."checked_out_to_id" is null or "dispatch_equipment"."checked_out_to_id" = ', '("dispatch_equipment"."checked_out_job_id" is null or');
        has(await del('dispatch-service-plans', 'dispatch_service_plans'), 'not exists (select "id" from "dispatch_customers" where');
        // Time off: held to the block as read when the days or hours are named.
        const block = async (body) => { await run('dispatch-schedule-blocks', 'PUT', { rows: { dispatch_schedule_blocks: [{ ...BLOCK, stamp: '2026-12-01 09:00:00' }] }, qs: { id: 'b1' }, body }); return one('update', 'dispatch_schedule_blocks'); };
        has(await block({ endDate: '2026-12-05' }), '2026-12-01 09:00:00');
        has(await block({ allDay: true }), '2026-12-01 09:00:00');
        assert.ok(!(await block({ notes: 'x' })).includes('2026-12-01 09:00:00'));
    } finally { G.sql = false; }
});

test('a status page is closed while Dispatch is off — RUN', async () => {
    const get = async (extra) => { G.ops = []; G.execute = null; G.rows = { dispatch_jobs: [{ ...JOB, publicToken: 'a'.repeat(32) }], dispatch_customers: [{ id: 'c1', ...o, name: 'Acme' }], settings: [{ ...o, extra }] }; return (await (await load('dispatch-status'))({ httpMethod: 'GET', headers: {}, queryStringParameters: { t: 'a'.repeat(32) } }, {})).statusCode; };
    assert.deepEqual([await get({ dispatchEnabled: true }), await get({}), await get({ dispatchEnabled: false })], [200, 404, 404]);
});

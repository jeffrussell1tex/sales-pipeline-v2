// tests/integration/dispatch-holds.itest.mjs
// §0.446 against the real test database (the batch plan's step 104): a Dispatch write and the delete of what it names, or the
// save that drops its licence level, sent at once — one lands and the other says why, never a record naming nothing; a vehicle and
// its technician written at once agree on both rows after. Only two real connections show it: that a hold waits for a delete and a
// delete for a hold, that each statement of a batch reads what committed before it, and that a deadlock is asked again. Each
// refusal's words, and each statement's order and org: tests/dispatch-holds.test.mjs.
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
const { settings, users, dispatchCustomers, dispatchTechnicians, dispatchVehicles, dispatchEquipment, dispatchServicePlans, dispatchPlanVisits, dispatchScheduleBlocks, dispatchJobs, dispatchJobStatusHistory, auditLog } = await import('../../db/schema.js');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { assertTestSchema } = await import('./_schema-guard.mjs');
const FN = Object.fromEntries(await Promise.all(['dispatch-jobs', 'dispatch-technicians', 'dispatch-vehicles', 'dispatch-equipment', 'dispatch-service-plans', 'dispatch-plan-visits', 'dispatch-customers', 'settings']
    .map(async (f) => [f, (await import(new URL(`../../netlify/functions/${f}.mjs`, import.meta.url).href)).handler])));

// ORG NAMESPACE: this file owns 'itest_dispatch_holds_*' — its two orgs, every row id it writes and its members' ids — and ONLY
// this file writes to it (guide §18b25).
const A = 'itest_dispatch_holds_A', B = 'itest_dispatch_holds_B', ORGS = [A, B];
const ID = (s) => 'itest_dispatch_holds_' + s;
const ADMIN = 'clerk_itest_dispatch_holds_admin', ADMIN_B = 'clerk_itest_dispatch_holds_b';
const ROUNDS = 20;

const call = async (f, method, { id, body, org = A } = {}) => {
    const res = await FN[f]({ httpMethod: method, headers: { 'x-test-org': org, 'x-test-role': 'Admin', 'x-test-user': org === B ? ADMIN_B : ADMIN, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), queryStringParameters: id ? { id } : {} }, {}, () => {});
    return { status: res.statusCode, body: JSON.parse(res.body || 'null') };
};
const rowsOf = (table, org = A) => db.select().from(table).where(eq(table.orgId, org));
const one = async (table, id, org = A) => (await db.select().from(table).where(and(eq(table.id, id), eq(table.orgId, org))))[0];
const said = (...rs) => rs.map((r) => `${r.status} ${JSON.stringify(r.body)?.slice(0, 300)}`).join(' | ');

const tech = (id, more = {}) => db.insert(dispatchTechnicians).values({ id: ID(id), orgId: A, firstName: 'Holds', lastName: id, status: 'active', ...more });
const van = (id, more = {}) => db.insert(dispatchVehicles).values({ id: ID(id), orgId: A, name: 'Holds ' + id, ...more });
const unit = (id, more = {}) => db.insert(dispatchEquipment).values({ id: ID(id), orgId: A, name: 'Holds ' + id, ...more });
const plan = (id, more = {}) => db.insert(dispatchServicePlans).values({ id: ID(id), orgId: A, name: 'Holds ' + id, ...more });
const job = (id, more = {}) => db.insert(dispatchJobs).values({ id: ID(id), orgId: A, jobNumber: 'JOB-DH-' + id, customerId: ID('cust'), title: 'Holds ' + id, status: 'scheduled', ...more });
const LEVELS = ['Apprentice', 'Journeyman', 'Lead'];
const levels = (list) => db.execute(sql`update ${settings} set extra = jsonb_set(extra, '{dispatchLicenses}', ${JSON.stringify(list)}::jsonb) where ${settings.orgId} = ${A}`);

const TABLES = [dispatchJobStatusHistory, dispatchJobs, dispatchPlanVisits, dispatchScheduleBlocks, dispatchEquipment, dispatchVehicles, dispatchTechnicians, dispatchCustomers, dispatchServicePlans, users, auditLog, settings];
const cleanup = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };
const bRows = async () => { const out = []; for (const t of TABLES) out.push((await rowsOf(t, B)).sort((x, y) => x.id.localeCompare(y.id))); return out; };
let bSeeded;

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values(ORGS.map((o) => ({ id: o, orgId: o, extra: { dispatchEnabled: true, dispatchLicenses: LEVELS } })));
    await db.insert(users).values([
        { id: 'usr_itest_dispatch_holds_admin', orgId: A, clerkUserId: ADMIN, name: 'Ada Holds', email: 'ada@itest-dispatch-holds.local', role: 'Admin' },
        { id: 'usr_itest_dispatch_holds_b', orgId: B, clerkUserId: ADMIN_B, name: 'Bea Holds', email: 'bea@itest-dispatch-holds.local', role: 'Admin' },
    ]);
    invalidateRoster();
    await db.insert(dispatchCustomers).values({ id: ID('cust'), orgId: A, name: 'Holds Customer', customerNumber: 'CUST-DH-1' });
    // The other org: a record of each kind, naming the very ids this one's tests use.
    const b = { orgId: B };
    await tech('b_t', { ...b, licenseLevel: 'Lead', assignedVehicleId: ID('pair_v1') });
    await van('b_v', { ...b, assignedTechId: ID('gone_t') });
    await unit('b_e', { ...b, status: 'checked_out', checkedOutToId: ID('gone_t'), checkedOutJobId: ID('gone_j') });
    await db.insert(dispatchCustomers).values({ id: ID('b_c'), ...b, name: 'Holds B', customerNumber: 'CUST-DH-1', preferredTechId: ID('gone_t'), servicePlanId: ID('gone_p') });
    await job('b_j', { ...b, assignedTechId: ID('gone_t'), servicePlanId: ID('gone_p'), minLicense: 'Lead' });
    bSeeded = await bRows();
});
after(async () => { await cleanup(); });

test('1 — a technician’s delete and a job naming them, at once: one lands, never a job naming no one', async () => {
    const seen = new Set();
    for (let n = 0; n < ROUNDS; n++) {
        const t = ID(`t1_${n}`), j = ID(`j1_${n}`);
        await tech(`t1_${n}`);
        const naming = n % 2 ? { assignedTechId: t } : { coTechIds: [t] };
        const [gone, made] = await Promise.all([call('dispatch-technicians', 'DELETE', { id: t }), call('dispatch-jobs', 'POST', { body: { id: j, title: 'Boiler', customerId: ID('cust'), ...naming } })]);
        const there = await one(dispatchTechnicians, t), stored = await one(dispatchJobs, j);
        assert.equal(!!stored, !!there, `REGRESSION — round ${n}: ${stored ? 'a job naming a technician who is gone' : 'neither landed'} — ${said(gone, made)}`);
        assert.deepEqual([gone.status, made.status], there ? [409, 201] : [200, 404], said(gone, made));
        seen.add(there ? 'the job' : 'the delete');
    }
    console.log(`round winners: ${[...seen].join(', ')}`);
});

test('2 — a licence level dropped and given at once, to a technician and to a job: one lands, never a record on a level the list lacks', async () => {
    await tech('t2', { licenseLevel: 'Journeyman' }); await job('j2');
    for (let n = 0; n < ROUNDS; n++) {
        await levels(LEVELS);
        const [f, table, id, field] = n % 2 ? ['dispatch-technicians', dispatchTechnicians, ID('t2'), 'licenseLevel'] : ['dispatch-jobs', dispatchJobs, ID('j2'), 'minLicense'];
        await db.update(table).set({ [field]: null }).where(eq(table.id, id));
        const [dropped, given] = await Promise.all([call('settings', 'PUT', { body: { dispatchLicenses: ['Apprentice', 'Journeyman'] } }), call(f, 'PUT', { id, body: { [field]: 'Lead' } })]);
        const list = (await one(settings, A)).extra.dispatchLicenses, held = (await one(table, id))[field];
        assert.equal(held === 'Lead', list.includes('Lead'), `REGRESSION — round ${n}: ${JSON.stringify([held, list])} — ${said(dropped, given)}`);
        assert.deepEqual([dropped.status, given.status], held === 'Lead' ? [409, 200] : [200, 400], said(dropped, given));
    }
    await db.update(dispatchTechnicians).set({ licenseLevel: null }).where(eq(dispatchTechnicians.id, ID('t2')));
    await db.update(dispatchJobs).set({ minLicense: null }).where(eq(dispatchJobs.id, ID('j2')));
});

test('3 — a co-technician and a reserved unit are read however the job holds its lists: a list, JSON text of one, one id', async () => {
    await tech('t3'); await unit('e3'); await job('j3');
    const T = ID('t3'), E = ID('e3');
    const as = (v) => [sql`${JSON.stringify([v, 'other'])}::jsonb`, sql`to_jsonb(${JSON.stringify([v])}::text)`, sql`to_jsonb(${v}::text)`];
    for (const [n, coTechIds] of as(T).entries()) {
        await db.update(dispatchJobs).set({ coTechIds, assignedEquipmentIds: as(E)[n] }).where(eq(dispatchJobs.id, ID('j3')));
        const [t, e] = [await call('dispatch-technicians', 'DELETE', { id: T }), await call('dispatch-equipment', 'DELETE', { id: E })];
        assert.deepEqual([t.status, t.body.code, t.body.error], [409, 'inUse', '1 job names this technician, so they stay on record. Set their status to Inactive instead. Nothing was deleted.'], `held as ${n}: ${said(t)}`);
        assert.deepEqual([e.status, e.body.code, /^1 open job has this item reserved/.test(e.body.error)], [409, 'inUse', true], `held as ${n}: ${said(e)}`);
    }
    // Lists that hold nothing, or no list: neither is kept, and neither breaks the read.
    for (const none of [sql`'[]'::jsonb`, sql`to_jsonb('not json ['::text)`, null]) {
        await db.update(dispatchJobs).set({ coTechIds: none, assignedEquipmentIds: none }).where(eq(dispatchJobs.id, ID('j3')));
        await tech('t3b'); await unit('e3b');
        const [t, e] = [await call('dispatch-technicians', 'DELETE', { id: ID('t3b') }), await call('dispatch-equipment', 'DELETE', { id: ID('e3b') })];
        assert.deepEqual([t.status, e.status], [200, 200], said(t, e));
    }
});

test('4 — a vehicle given to a technician on one screen and the technician another vehicle on the other, at once: a vehicle’s technician has it on their own row after, no 500', async () => {
    await tech('pair_t1'); await tech('pair_t2'); await van('pair_v1'); await van('pair_v2');
    const [t1, t2, v1, v2] = ['pair_t1', 'pair_t2', 'pair_v1', 'pair_v2'].map(ID);
    const presses = [
        () => [call('dispatch-vehicles', 'PUT', { id: v1, body: { assignedTechId: t1 } }), call('dispatch-technicians', 'PUT', { id: t1, body: { assignedVehicleId: v2 } })],
        () => [call('dispatch-vehicles', 'PUT', { id: v1, body: { assignedTechId: t1 } }), call('dispatch-vehicles', 'PUT', { id: v2, body: { assignedTechId: t1 } })],
        () => [call('dispatch-vehicles', 'PUT', { id: v1, body: { assignedTechId: t2 } }), call('dispatch-vehicles', 'PUT', { id: v2, body: { assignedTechId: t1 } })],
    ];
    for (let n = 0; n < ROUNDS; n++) {
        const answers = await Promise.all(presses[n % presses.length]());
        for (const r of answers) assert.ok(r.status === 200 || (r.status === 409 && r.body.code === 'stale'), `REGRESSION — round ${n}: ${said(...answers)}`);
        assert.ok(answers.some((r) => r.status === 200), said(...answers));
        const techs = (await rowsOf(dispatchTechnicians)).filter((t) => [t1, t2].includes(t.id)), vans = (await rowsOf(dispatchVehicles)).filter((v) => [v1, v2].includes(v.id));
        for (const v of vans.filter((x) => x.assignedTechId)) assert.equal(techs.find((t) => t.id === v.assignedTechId).assignedVehicleId, v.id, `REGRESSION — round ${n}: the two rows of ${v.name} disagree — ${said(...answers)}`);
    }
    // One at a time: given, moved, taken off, from either side.
    const both = async () => [(await one(dispatchTechnicians, t1)).assignedVehicleId, (await one(dispatchTechnicians, t2)).assignedVehicleId, (await one(dispatchVehicles, v1)).assignedTechId, (await one(dispatchVehicles, v2)).assignedTechId];
    for (const [f, id, body, after_] of [['dispatch-technicians', t1, { assignedVehicleId: null }, null], ['dispatch-technicians', t2, { assignedVehicleId: null }, [null, null, null, null]],
        ['dispatch-vehicles', v1, { assignedTechId: t1 }, [v1, null, t1, null]], ['dispatch-technicians', t1, { assignedVehicleId: v2 }, [v2, null, null, t1]], ['dispatch-vehicles', v2, { assignedTechId: t2 }, [null, v2, null, t2]], ['dispatch-vehicles', v2, { assignedTechId: null }, [null, null, null, null]]]) {
        const r = await call(f, 'PUT', { id, body });
        assert.equal(r.status, 200, said(r));
        if (after_) assert.deepEqual(await both(), after_, JSON.stringify(body));
    }
    // Rows that never agreed: a vehicle's older column names one whose own row has another. That one taken from them, neither is theirs.
    for (const [to, after_] of [[null, [null, null, null, null]], [t2, [null, v2, null, t2]]]) {
        await db.update(dispatchTechnicians).set({ assignedVehicleId: v2 }).where(eq(dispatchTechnicians.id, t1));
        await db.update(dispatchVehicles).set({ assignedTechId: t1 }).where(eq(dispatchVehicles.id, v1));
        const r = await call('dispatch-vehicles', 'PUT', { id: v2, body: { assignedTechId: to } });
        assert.deepEqual([r.status, await both()], [200, after_], `REGRESSION — an older column counted again: ${said(r)}`);
    }
    // Two vehicles that named t1, and a vehicle given to each on one screen: the one taken leaves t1 none, drawn as nobody's before.
    for (const [own2, col1, col2, f, id, body] of [[null, t1, t1, 'dispatch-vehicles', v1, { assignedTechId: null }], [v1, t1, null, 'dispatch-technicians', t2, { assignedVehicleId: null }]]) {
        await db.update(dispatchTechnicians).set({ assignedVehicleId: null }).where(eq(dispatchTechnicians.id, t1));
        await db.update(dispatchTechnicians).set({ assignedVehicleId: own2 }).where(eq(dispatchTechnicians.id, t2));
        await db.update(dispatchVehicles).set({ assignedTechId: col1 }).where(eq(dispatchVehicles.id, v1));
        await db.update(dispatchVehicles).set({ assignedTechId: col2 }).where(eq(dispatchVehicles.id, v2));
        const r = await call(f, 'PUT', { id, body });
        assert.deepEqual([r.status, await both()], [200, [null, null, null, null]], `REGRESSION — an older column turned into theirs: ${said(r)}`);
    }
});

test('5 — a plan’s delete beside a visit recorded for it, and beside a customer put on it: one lands; a visit of a deleted customer keeps no plan', async () => {
    for (let n = 0; n < ROUNDS; n++) {
        const p = ID(`p5_${n}`), visit = n % 2 === 0;
        await plan(`p5_${n}`);
        const [gone, named] = await Promise.all([call('dispatch-service-plans', 'DELETE', { id: p }), visit
            ? call('dispatch-plan-visits', 'POST', { body: { customerId: ID('cust'), planId: p, dueDate: '2026-12-01', action: 'skipped' } })
            : call('dispatch-customers', 'PUT', { id: ID('cust'), body: { servicePlanId: p } })]);
        const there = !!(await one(dispatchServicePlans, p));
        const names = visit ? (await rowsOf(dispatchPlanVisits)).some((v) => v.planId === p) : (await one(dispatchCustomers, ID('cust'))).servicePlanId === p;
        assert.equal(names, there, `REGRESSION — round ${n}: ${said(gone, named)}`);
        assert.deepEqual([gone.status, named.status], there ? [409, visit ? 201 : 200] : [200, 404], said(gone, named));
        await db.update(dispatchCustomers).set({ servicePlanId: null }).where(eq(dispatchCustomers.id, ID('cust')));
    }
    await plan('p5');
    await db.insert(dispatchPlanVisits).values({ id: ID('pv5'), orgId: A, customerId: ID('cust_gone'), planId: ID('p5'), dueDate: '2026-12-01', action: 'skipped' });
    const r = await call('dispatch-service-plans', 'DELETE', { id: ID('p5') });
    assert.deepEqual([r.status, await one(dispatchServicePlans, ID('p5'))], [200, undefined], said(r));
});

test('5b — a technician’s delete beside a save that sends their link again as the row holds it: they are gone, and no row names them', async () => {
    const seen = new Set();
    for (let n = 0; n < ROUNDS * 3; n++) {
        const t = ID(`t5b_${n}`), row = ID(`r5b_${n}`);
        const [f, table, key] = [['dispatch-customers', dispatchCustomers, 'preferredTechId'], ['dispatch-vehicles', dispatchVehicles, 'assignedTechId'], ['dispatch-equipment', dispatchEquipment, 'checkedOutToId']][n % 3];
        await tech(`t5b_${n}`);
        await db.insert(table).values({ id: row, orgId: A, name: 'Holds ' + n, [key]: t, ...(table === dispatchCustomers ? { customerNumber: 'CUST-DH-5B-' + n } : {}) });
        const [gone, sent] = await Promise.all([call('dispatch-technicians', 'DELETE', { id: t }), call(f, 'PUT', { id: row, body: { notes: 'again', [key]: t } })]);
        assert.deepEqual([await one(dispatchTechnicians, t), (await one(table, row))[key]], [undefined, null], `REGRESSION — round ${n}: a row naming a technician who is gone — ${said(gone, sent)}`);
        assert.equal(gone.status, 200, said(gone, sent));
        assert.ok(sent.status === 200 || (sent.status === 404 && sent.body.field === key) || (sent.status === 409 && sent.body.code === 'stale'), said(gone, sent));
        seen.add(`${f} ${sent.status}`);
    }
    console.log(`round answers: ${[...seen].join(', ')}`);
});

test('6 — what a delete takes with it, in this org alone: a technician’s links, a job’s units; every row of the other org as seeded', async () => {
    const T = ID('gone_t'), J = ID('gone_j'), P = ID('gone_p');
    await tech('gone_t'); await tech('t6'); await plan('gone_p'); await job('gone_j');
    await van('v6', { assignedTechId: T });
    await unit('e6_back', { checkedOutToId: T });
    await unit('e6_job', { status: 'checked_out', checkedOutJobId: J, checkedOutAt: new Date() }); await unit('e6_theirs', { status: 'checked_out', checkedOutJobId: J, checkedOutToId: ID('t6'), checkedOutAt: new Date() });
    await db.update(dispatchCustomers).set({ preferredTechId: T }).where(eq(dispatchCustomers.id, ID('cust')));
    const was = await one(dispatchEquipment, ID('e6_theirs'));
    for (const [f, id] of [['dispatch-technicians', T], ['dispatch-jobs', J], ['dispatch-service-plans', P]]) { const r = await call(f, 'DELETE', { id }); assert.equal(r.status, 200, said(r)); }
    assert.deepEqual([(await one(dispatchVehicles, ID('v6'))).assignedTechId, (await one(dispatchEquipment, ID('e6_back'))).checkedOutToId, (await one(dispatchCustomers, ID('cust'))).preferredTechId], [null, null, null]);
    const back = await one(dispatchEquipment, ID('e6_job'));
    assert.deepEqual([back.status, back.checkedOutJobId, back.checkedOutAt], ['available', null, null]);
    assert.deepEqual(await one(dispatchEquipment, ID('e6_theirs')), { ...was, checkedOutJobId: null });
    assert.deepEqual(await bRows(), bSeeded, 'REGRESSION — another org’s rows were changed');
});

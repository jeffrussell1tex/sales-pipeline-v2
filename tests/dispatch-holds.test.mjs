// tests/dispatch-holds.test.mjs (state §0.446, guide §18b258)
// What a Dispatch write stands on is still so when it lands, and what a record names is not deleted from under it: a licence level
// dropped, or a technician, vehicle, unit, plan or customer deleted, between a save's check and its write; every delete kept by
// what names its record, in words; a vehicle and its technician written on both rows. The real handlers, over the store of
// tests/helpers/dispatchStore.mjs, which works each statement out from its own SQL and refuses a batch as Postgres would. Two
// real connections at once are tests/integration/dispatch-holds.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A, B, CUS, call, lost, settings } from './helpers/dispatchStore.mjs';
import { vehicleIdOf, techIdsOf, settledPairs } from '../src/utils/vehiclePair.js';

const TECH = (id, more = {}) => ({ id, ...A, firstName: 'Ana', lastName: id, userId: null, licenseLevel: 'Journeyman', status: 'active', assignedVehicleId: null, ...more });
const VAN = (id, more = {}) => ({ id, ...A, name: id, type: 'van', status: 'available', assignedTechId: null, ...more });
const UNIT = (id, more = {}) => ({ id, ...A, name: id, category: 'general', status: 'available', checkedOutToId: null, checkedOutJobId: null, checkedOutAt: null, ...more });
const PLAN = (id, more = {}) => ({ id, ...A, name: id, cadence: 'annual', coveredJobTypes: [], ...more });
const JOB = (id, more = {}) => ({ id, ...A, jobNumber: `JOB-${id}`, customerId: 'c1', title: 'Tune-up', status: 'scheduled', minLicense: null, assignedTechId: null, coTechIds: [], assignedVehicleId: null, assignedEquipmentIds: [], servicePlanId: null, ...more });
const VISIT = (id, more = {}) => ({ id, ...A, customerId: 'c1', planId: 'x1', dueDate: '2026-12-01', action: 'skipped', ...more });
const OFF = (id, more = {}) => ({ id, ...A, techId: 'x1', blockType: 'bt_pto', startDate: '2026-12-28', endDate: '2026-12-28', ...more });
const LISTS = (levels = ['Apprentice', 'Journeyman', 'Lead'], more = {}) => settings({ dispatchLicenses: levels, revs: { dispatchLicenses: 'r1' }, ...more });
const fleet = () => ({ settings: LISTS(), dispatch_customers: [CUS('c1', 'Acme'), CUS('c2', 'Beta')], dispatch_technicians: [TECH('t1'), TECH('t2')], dispatch_vehicles: [VAN('v1'), VAN('v2')], dispatch_equipment: [UNIT('e1')], dispatch_service_plans: [PLAN('p1')], dispatch_jobs: [JOB('j1')], dispatch_schedule_blocks: [], dispatch_plan_visits: [], invoices: [] });

const kinds = (r, n = 0) => (r.batches[n]?.list || []).map((o) => [o.kind, o.table].filter(Boolean).join(' '));
const sqlOf = (r, n = 0) => r.batches[n].list.map((o) => o.sql().text.replace(/\s+/g, ' '));
const row = (r, table, id) => r.standing(table).find((x) => x.id === id);
// A change another member's save makes as this one's batch opens: after its checks, before its write.
const meanwhile = (change, times = 1) => { let n = 0; return (op, batch) => { if (batch === n + 1 && n < times) { n++; change(); } }; };
const drop = (tables, table, id) => { tables[table] = tables[table].filter((x) => x.id !== id); };

// ── The level's race ───────────────────────────────────────────────────────────────────────────────────────────────
const LEVELLED = [
    ['a technician made', 'dispatch-technicians', 'POST', {}, { id: 'n1', firstName: 'Bo', lastName: 'New', licenseLevel: 'Lead' }, 'licenseLevel', 'dispatch_technicians', 'n1'],
    ['a technician edited', 'dispatch-technicians', 'PUT', { id: 't1' }, { licenseLevel: 'Lead' }, 'licenseLevel', 'dispatch_technicians', 't1'],
    ['a job made', 'dispatch-jobs', 'POST', {}, { id: 'n1', title: 'Boiler', customerId: 'c1', minLicense: 'Lead' }, 'minLicense', 'dispatch_jobs', 'n1'],
    ['a job edited', 'dispatch-jobs', 'PUT', { id: 'j1' }, { minLicense: 'Lead' }, 'minLicense', 'dispatch_jobs', 'j1'],
];
test('DH1 — a licence level dropped between a write’s check and the write: refused in words, nothing stored; one still there lands; the list held first, shared — RUN', async () => {
    for (const [what, f, method, qs, body, field, table, id] of LEVELLED) {
        const tables = fleet(), before = row({ standing: (t) => tables[t] }, table, id)?.[field] ?? null;
        const raced = await call(f, { method, qs, body }, { tables, execute: meanwhile(() => { tables.settings = LISTS(['Apprentice', 'Journeyman'], { revs: { dispatchLicenses: 'r2' } }); }) });
        assert.deepEqual([raced.status, raced.body.field, raced.batches.length], [400, field, 1], `REGRESSION — ${what} on a level that was dropped: ${JSON.stringify(raced.body)}`);
        assert.equal(row(raced, table, id)?.[field] ?? null, before, what);
        assert.deepEqual(raced.stood('audit_log'), [], what);
        const kept = await call(f, { method, qs, body }, { tables: fleet() });
        assert.deepEqual([kept.status, row(kept, table, id)[field], kept.batches.length], [method === 'POST' ? 201 : 200, 'Lead', 1], what);
        assert.match(sqlOf(kept)[0], /^with s as \(select "settings"\."id" from "settings" where "settings"\."org_id" = \$1 and .* for share\) select 1 \/ count\(\*\) from s$/, `${what}: the list held before anything else`);
        // Another list saved in between is no drop of this one.
        const other = fleet();
        assert.equal((await call(f, { method, qs, body }, { tables: other, execute: meanwhile(() => { other.settings = LISTS(undefined, { revs: { dispatchLicenses: 'r1', teams: 'r9' } }); }) })).batches.length, 1, what);
    }
    // The level a row holds is never asked again, dropped or not.
    for (const [f, qs, body, over] of [['dispatch-technicians', { id: 't1' }, { licenseLevel: 'Old', phone: '1' }, { dispatch_technicians: [TECH('t1', { licenseLevel: 'Old' })] }], ['dispatch-jobs', { id: 'j1' }, { minLicense: 'Old', title: 'T' }, { dispatch_jobs: [JOB('j1', { minLicense: 'Old' })] }]]) {
        const r = await call(f, { method: 'PUT', qs, body }, { tables: { ...fleet(), ...over } });
        assert.deepEqual([r.status, r.batches.length], [200, 0], `${f}: the single statement it was`);
    }
    // The list changing under both tries: said, never a 500.
    for (const [what, f, method, qs, body] of LEVELLED) {
        const tables = fleet(); let n = 1;
        const twice = await call(f, { method, qs, body }, { tables, execute: meanwhile(() => { tables.settings = LISTS(undefined, { revs: { dispatchLicenses: `r${++n}` } }); }, 2) });
        assert.deepEqual([twice.status, twice.body.code, twice.batches.length], [409, 'stale', 2], what);
        assert.match(twice.body.error, /Nothing was saved/, what);
    }
});

test('DH2 — a settings save dropping a level a technician or an open job takes in that instant: 409 inUse, the list as it was; asked again after the row is its own and before the renames — RUN', async () => {
    const save = (tables, dispatchLicenses, execute) => call('settings', { method: 'PUT', body: { dispatchLicenses } }, { tables, execute });
    const base = () => ({ ...fleet(), settings: LISTS(['Apprentice', 'Journeyman', 'Lead', 'Master']).map((s) => ({ id: 'org_a', ...s })) });
    for (const [what, take, words] of [
        ['a technician', (t) => t.dispatch_technicians.push(TECH('t9', { licenseLevel: 'Lead' })), /1 technician/],
        ['an open job', (t) => t.dispatch_jobs.push(JOB('j9', { minLicense: 'Lead' })), /1 (open )?job/],
    ]) {
        const tables = base();
        const r = await save(tables, ['Apprentice', 'Journeyman', 'Master'], meanwhile(() => take(tables)));
        assert.deepEqual([r.status, r.body.code, r.body.field, r.batches.length], [409, 'inUse', 'dispatchLicenses', 1], `REGRESSION — a level ${what} had just taken was dropped: ${JSON.stringify(r.body)}`);
        assert.match(r.body.error, words);
        assert.deepEqual([r.stood('settings'), r.stood('audit_log')], [[], []], what);
    }
    // A finished job's level goes, and so does another org's.
    const free = base();
    free.dispatch_jobs.push(JOB('j9', { minLicense: 'Lead', status: 'completed' }), { ...JOB('j8', { minLicense: 'Lead' }), ...B }); free.dispatch_technicians.push({ ...TECH('t8', { licenseLevel: 'Lead' }), ...B });
    const dropped = await save(free, ['Apprentice', 'Journeyman', 'Master']);
    assert.deepEqual([dropped.status, kinds(dropped)], [200, ['insert settings', 'execute']], JSON.stringify(dropped.body));
    // Dropped and renamed onto at once: Master goes and Journeyman takes its name, with everyone who holds it.
    const both = await save(base(), ['Apprentice', { name: 'Master', was: 'Journeyman' }, 'Lead']);
    assert.deepEqual([both.body.levelsRenamed?.technicians, both.body.levelsRenamed?.jobs], [2, 1], `REGRESSION — the hold's own answer read as a rename's rows: ${JSON.stringify(both.body)}`);
    assert.deepEqual([both.status, kinds(both)], [200, ['insert settings', 'execute', 'update dispatch_technicians', 'update dispatch_jobs', 'update settings']], 'REGRESSION — asked after the renames, the save refuses itself');
    // Nothing dropped, nothing asked.
    assert.deepEqual(kinds(await save(base(), ['Apprentice', 'Journeyman', 'Lead', 'Master', 'Chief'])), ['insert settings']);
});

// ── What a write names, there when it lands ────────────────────────────────────────────────────────────────────────
const NAMED = [   // what, function, method, qs, body, the field, the record's table and id, the row written
    ...['POST', 'PUT'].flatMap((m) => { const at = m === 'POST' ? [{}, { id: 'n1', title: 'Boiler', customerId: 'c1' }, 'n1'] : [{ id: 'j1' }, {}, 'j1']; return [
        ['a job’s lead', { assignedTechId: 't1' }, 'dispatch_technicians', 't1'], ['a job’s co-technician', { assignedTechId: 't1', coTechIds: ['t2'] }, 'dispatch_technicians', 't2', 'coTechIds'],
        ['a job’s vehicle', { assignedVehicleId: 'v1' }, 'dispatch_vehicles', 'v1'], ['a job’s unit', { assignedEquipmentIds: ['e1'] }, 'dispatch_equipment', 'e1'], ['a job’s plan', { servicePlanId: 'p1' }, 'dispatch_service_plans', 'p1'],
    ].map(([what, names, table, id, field = Object.keys(names)[0]]) => [`${what}, ${m}`, 'dispatch-jobs', m, at[0], { ...at[1], ...names }, field, table, id, 'dispatch_jobs', at[2]]); }),
    ['a technician’s vehicle, POST', 'dispatch-technicians', 'POST', {}, { id: 'n1', firstName: 'Bo', lastName: 'New', assignedVehicleId: 'v1' }, 'assignedVehicleId', 'dispatch_vehicles', 'v1', 'dispatch_technicians', 'n1'],
    ['a technician’s vehicle, PUT', 'dispatch-technicians', 'PUT', { id: 't1' }, { assignedVehicleId: 'v1' }, 'assignedVehicleId', 'dispatch_vehicles', 'v1', 'dispatch_technicians', 't1'],
    ['a vehicle’s technician, POST', 'dispatch-vehicles', 'POST', {}, { id: 'n1', name: 'Van 9', assignedTechId: 't1' }, 'assignedTechId', 'dispatch_technicians', 't1', 'dispatch_vehicles', 'n1'],
    ['a vehicle’s technician, PUT', 'dispatch-vehicles', 'PUT', { id: 'v1' }, { assignedTechId: 't1' }, 'assignedTechId', 'dispatch_technicians', 't1', 'dispatch_vehicles', 'v1'],
    ['a unit’s technician, POST', 'dispatch-equipment', 'POST', {}, { id: 'n1', name: 'Meter', checkedOutToId: 't1' }, 'checkedOutToId', 'dispatch_technicians', 't1', 'dispatch_equipment', 'n1'],
    ['a unit’s technician, PUT', 'dispatch-equipment', 'PUT', { id: 'e1' }, { checkedOutToId: 't1' }, 'checkedOutToId', 'dispatch_technicians', 't1', 'dispatch_equipment', 'e1'],
    ['a unit checked out to a technician', 'dispatch-equipment', 'PUT', { id: 'e1', action: 'checkout' }, { checkedOutToId: 't1' }, 'checkedOutToId', 'dispatch_technicians', 't1', 'dispatch_equipment', 'e1'],
    ['a unit checked out to a job', 'dispatch-equipment', 'PUT', { id: 'e1', action: 'checkout' }, { checkedOutJobId: 'j1' }, 'checkedOutJobId', 'dispatch_jobs', 'j1', 'dispatch_equipment', 'e1'],
    ['a customer’s plan, POST', 'dispatch-customers', 'POST', {}, { id: 'n1', name: 'New', servicePlanId: 'p1' }, 'servicePlanId', 'dispatch_service_plans', 'p1', 'dispatch_customers', 'n1'],
    ['a customer’s plan, PUT', 'dispatch-customers', 'PUT', { id: 'c1' }, { servicePlanId: 'p1' }, 'servicePlanId', 'dispatch_service_plans', 'p1', 'dispatch_customers', 'c1'],
    ['a customer’s preferred technician, POST', 'dispatch-customers', 'POST', {}, { id: 'n1', name: 'New', preferredTechId: 't1' }, 'preferredTechId', 'dispatch_technicians', 't1', 'dispatch_customers', 'n1'],
    ['a customer’s preferred technician, PUT', 'dispatch-customers', 'PUT', { id: 'c1' }, { preferredTechId: 't1' }, 'preferredTechId', 'dispatch_technicians', 't1', 'dispatch_customers', 'c1'],
    ['a recorded visit’s plan', 'dispatch-plan-visits', 'POST', {}, { customerId: 'c1', planId: 'p1', dueDate: '2026-12-01', action: 'skipped' }, 'planId', 'dispatch_service_plans', 'p1', 'dispatch_plan_visits'],
    ['a recorded visit’s customer', 'dispatch-plan-visits', 'POST', {}, { customerId: 'c1', planId: 'p1', dueDate: '2026-12-01', action: 'skipped' }, 'customerId', 'dispatch_customers', 'c1', 'dispatch_plan_visits'],
    ['a time-off entry’s technician', 'dispatch-schedule-blocks', 'POST', {}, { id: 'n1', techId: 't1', blockType: 'bt_pto', startDate: '2026-12-28' }, 'techId', 'dispatch_technicians', 't1', 'dispatch_schedule_blocks', 'n1'],
];
test('DH3 — a record deleted between a write’s check and the write: refused naming the field, nothing stored; one still there lands — RUN, every write that names one', async () => {
    for (const [what, f, method, qs, body, field, table, id, into, own] of NAMED) {
        const tables = fleet(), was = JSON.stringify(tables[into].filter((x) => x.id !== id));
        const raced = await call(f, { method, qs, body }, { tables, execute: meanwhile(() => drop(tables, table, id)) });
        assert.deepEqual([raced.status, raced.body.field, raced.batches.length], [404, field, 1], `REGRESSION — ${what}: stored naming a record that was gone — ${JSON.stringify(raced.body)}`);
        assert.equal(JSON.stringify(raced.standing(into).filter((x) => x.id !== id)), was, what);
        assert.deepEqual(raced.stood('audit_log'), [], what);
        const kept = await call(f, { method, qs, body }, { tables: fleet() });
        assert.deepEqual([kept.status, kept.batches.length], [method === 'POST' ? 201 : 200, 1], `${what}: ${JSON.stringify(kept.body)}`);
        if (own) assert.deepEqual(row(kept, into, own)[field], body[field], what);
        // The other org's record of that id is none of this one's: refused before any batch.
        const theirs = fleet(); theirs[table] = theirs[table].map((x) => (x.id === id ? { ...x, ...B } : x));
        const other = await call(f, { method, qs, body }, { tables: theirs });
        assert.deepEqual([other.status, other.batches.length], [404, 0], what);
    }
});
test('DH3b — refused by the hold twice, a write says so and keeps nothing; a deadlock is one of them; anything else is the 500 it is — RUN', async () => {
    const seen = new Set();
    for (const [what, f, method, qs, body] of NAMED) {
        if (seen.has(f + method) || seen.add(f + method) === null) continue;
        for (const code of ['22012', '40P01', '40001']) {
            const once = await call(f, { method, qs, body }, { tables: fleet(), execute: (op, batch) => batch === 1 && lost(code) });
            assert.deepEqual([once.status, once.batches.length], [method === 'POST' ? 201 : 200, 2], `${what} ${code}: asked again, once`);
            const twice = await call(f, { method, qs, body }, { tables: fleet(), execute: () => lost(code) });
            assert.deepEqual([twice.status, twice.body.code, twice.batches.length, twice.stood('audit_log')], [409, 'stale', 2, []], `REGRESSION — ${what} ${code}`);
            if (f !== 'dispatch-jobs') assert.equal(twice.body.error, 'What this names changed while it was being saved. Nothing was saved — press Save again.');
            else if (method === 'POST') assert.equal(twice.body.error, 'Dispatch’s customers, technicians or lists changed while this job was being saved. Nothing was saved — press Save again.');
            else assert.equal(twice.body.job.id, 'j1', 'the job as it stands, for the screen to take');
        }
        const down = await call(f, { method, qs, body }, { tables: fleet(), execute: () => lost('08006') });
        assert.deepEqual([down.status, down.batches.length], [500, 1], what);
    }
});
test('DH4 — a link a row holds is never asked again, deleted since or not; a write naming nothing anew is the one statement it was — RUN', async () => {
    const held = { ...fleet(), dispatch_technicians: [], dispatch_vehicles: [], dispatch_equipment: [], dispatch_service_plans: [],
        dispatch_jobs: [JOB('j1', { assignedTechId: 'gone', coTechIds: ['gone2'], assignedVehicleId: 'gone', assignedEquipmentIds: ['gone'], servicePlanId: 'gone' })],
        dispatch_customers: [CUS('c1', 'Acme', { servicePlanId: 'gone', preferredTechId: 'gone' })] };
    const job = await call('dispatch-jobs', { method: 'PUT', qs: { id: 'j1' }, body: { title: 'Boiler', assignedTechId: 'gone', coTechIds: ['gone2'], assignedVehicleId: 'gone', assignedEquipmentIds: ['gone'], servicePlanId: 'gone' } }, { tables: held });
    assert.deepEqual([job.status, row(job, 'dispatch_jobs', 'j1').title, job.batches.length], [200, 'Boiler', 0]);
    const customer = await call('dispatch-customers', { method: 'PUT', qs: { id: 'c1' }, body: { name: 'Acme 2', servicePlanId: 'gone', preferredTechId: 'gone' } }, { tables: held });
    assert.deepEqual([customer.status, row(customer, 'dispatch_customers', 'c1').name, customer.batches.length], [200, 'Acme 2', 1], 'its row alone is asked (DH15)');
    const unit = await call('dispatch-equipment', { method: 'PUT', qs: { id: 'e1' }, body: { name: 'Meter 2', checkedOutToId: 'gone' } }, { tables: { ...held, dispatch_equipment: [UNIT('e1', { status: 'checked_out', checkedOutToId: 'gone' })] } });
    assert.deepEqual([unit.status, unit.batches.length], [200, 1]);
    for (const [f, qs, body] of [['dispatch-technicians', { id: 't1' }, { phone: '1' }], ['dispatch-vehicles', { id: 'v1' }, { make: 'Ford' }], ['dispatch-equipment', { id: 'e1' }, { make: 'Fluke' }], ['dispatch-customers', { id: 'c1' }, { notes: 'x' }], ['dispatch-jobs', { id: 'j1' }, { title: 'x' }]]) {
        const r = await call(f, { method: 'PUT', qs, body }, { tables: fleet() });
        assert.deepEqual([r.status, r.batches.length], [200, 0], f);
    }
});
test('DH5 — what a job’s batch holds, and in what order: the levels, the vehicle, the technicians in one statement, the units, the plan, each shared; then the customer — RUN', async () => {
    const names = { minLicense: 'Lead', assignedTechId: 't1', coTechIds: ['t2', 't1'], assignedVehicleId: 'v1', assignedEquipmentIds: ['e1'], servicePlanId: 'p1' };
    const first = ['settings', 'dispatch_vehicles', 'dispatch_technicians', 'dispatch_equipment', 'dispatch_service_plans'];
    const tableOf = (text) => / from "(\w+)"/.exec(text)[1];
    for (const r of [await call('dispatch-jobs', { method: 'POST', body: { id: 'n1', title: 'Boiler', customerId: 'c1', ...names } }, { tables: fleet() }),
                     await call('dispatch-jobs', { method: 'PUT', qs: { id: 'j1' }, body: { customerId: 'c2', ...names } }, { tables: { ...fleet(), dispatch_service_locations: [] } })]) {
        const texts = sqlOf(r);
        assert.deepEqual(texts.slice(0, 5).map(tableOf), first);
        for (const t of texts.slice(0, 5)) assert.match(t, / for share\) select 1 \/ /, t);
        assert.match(texts[2], /in \(\$2, \$3\) order by "dispatch_technicians"\."id" for share\) select 1 \/ \(case when \(select count\(\*\) from s\) = \$4 then 1 else 0 end\)$/, 'the lead and the co-technicians, each id once');
        assert.deepEqual(r.batches[0].list[2].sql().params, ['org_a', 't1', 't2', 2]);
        assert.match(texts[5], /from "dispatch_customers" where .* for update$/);
    }
    // A row the same batch goes on to write is held for update, never shared: two saves each waiting on the other's share.
    const van = await call('dispatch-vehicles', { method: 'PUT', qs: { id: 'v1' }, body: { assignedTechId: 't1' } }, { tables: fleet() });
    assert.deepEqual(kinds(van), ['execute', 'execute', 'execute', 'update dispatch_vehicles', 'update dispatch_vehicles', 'update dispatch_technicians', 'update dispatch_vehicles'], 'the older pairs settled once the rows are held, before the vehicle’s own write');
    assert.match(sqlOf(van)[0], /from "dispatch_vehicles" where .* for update$/); assert.match(sqlOf(van)[1], /from "dispatch_technicians" where .* for update$/);
    const tech = await call('dispatch-technicians', { method: 'PUT', qs: { id: 't1' }, body: { assignedVehicleId: 'v1', licenseLevel: 'Lead' } }, { tables: fleet() });
    assert.deepEqual(kinds(tech), ['execute', 'execute', 'execute', 'update dispatch_vehicles', 'update dispatch_technicians', 'update dispatch_vehicles']);
    assert.match(sqlOf(tech)[1], /from "dispatch_vehicles" where .* for update$/);
    const out = await call('dispatch-equipment', { method: 'PUT', qs: { id: 'e1', action: 'checkout' }, body: { checkedOutToId: 't1', checkedOutJobId: 'j1' } }, { tables: fleet() });
    assert.deepEqual([sqlOf(out).slice(0, 4).map(tableOf), kinds(out).at(-1)], [['dispatch_technicians', 'dispatch_equipment', 'dispatch_jobs', 'dispatch_jobs'], 'update dispatch_equipment'], 'the technician, the unit, then the job, as every batch locks');
});

// ── The deletes ────────────────────────────────────────────────────────────────────────────────────────────────────
const del = (f, id, tables, hooks = {}) => call(f, { method: 'DELETE', qs: { id } }, { tables: { ...fleet(), ...tables }, ...hooks });
const STAYS = { technician: 'so they stay on record. Set their status to Inactive instead. Nothing was deleted.', vehicle: 'so it stays on record. Set its status to Out of service instead. Nothing was deleted.', plan: 'so it stays on record. Mark it inactive instead. Nothing was deleted.' };
const KEPT = [   // function, the record's table and row, who holds it, the words
    ['dispatch-technicians', 'dispatch_technicians', TECH('x1'), 'technician', [
        [{ dispatch_jobs: [JOB('j1', { assignedTechId: 'x1', status: 'cancelled' })] }, '1 job names'],
        [{ dispatch_jobs: [JOB('j1', { coTechIds: ['t2', 'x1'] })] }, '1 job names'],
        [{ dispatch_jobs: [JOB('j1', { coTechIds: '["x1"]', status: 'completed' })] }, '1 job names'],   // as text, as older jobs hold it
        [{ dispatch_jobs: [JOB('j1', { assignedTechId: 'x1', coTechIds: ['x1'] })] }, '1 job names'],
        [{ dispatch_schedule_blocks: [OFF('b1')] }, '1 time-off entry names'],
        [{ dispatch_equipment: [UNIT('e1', { status: 'checked_out', checkedOutToId: 'x1' })] }, '1 checked-out unit names'],
        [{ dispatch_jobs: [JOB('j1', { assignedTechId: 'x1' })], dispatch_schedule_blocks: [OFF('b1')] }, '1 job and 1 time-off entry name'],
        [{ dispatch_jobs: [JOB('j1', { assignedTechId: 'x1' }), JOB('j2', { coTechIds: ['x1'] }), JOB('j3', { assignedTechId: 'x1' })], dispatch_schedule_blocks: [OFF('b1'), OFF('b2')], dispatch_equipment: [UNIT('e1', { status: 'checked_out', checkedOutToId: 'x1' })] }, '3 jobs, 2 time-off entries and 1 checked-out unit name'],
    ]],
    ['dispatch-vehicles', 'dispatch_vehicles', VAN('x1'), 'vehicle', [
        [{ dispatch_technicians: [TECH('t1', { assignedVehicleId: 'x1' })] }, '1 technician names'],
        [{ dispatch_jobs: [JOB('j1', { assignedVehicleId: 'x1', status: 'completed' })] }, '1 job names'],
        [{ dispatch_technicians: [TECH('t1', { assignedVehicleId: 'x1' })], dispatch_jobs: ['1', '2', '3', '4'].map((n) => JOB(n, { assignedVehicleId: 'x1' })) }, '1 technician and 4 jobs name'],
    ]],
    ['dispatch-service-plans', 'dispatch_service_plans', PLAN('x1'), 'plan', [
        [{ dispatch_customers: [CUS('c1', 'Acme', { servicePlanId: 'x1' })] }, '1 customer names'],
        [{ dispatch_jobs: [JOB('j1', { servicePlanId: 'x1', status: 'completed' })] }, '1 job names'],
        [{ dispatch_plan_visits: [VISIT('pv1')] }, '1 recorded visit names'],
        [{ dispatch_customers: [CUS('c1', 'Acme', { servicePlanId: 'x1' }), CUS('c2', 'Beta', { servicePlanId: 'x1' })], dispatch_jobs: ['1', '2', '3', '4', '5'].map((n) => JOB(n, { servicePlanId: 'x1' })), dispatch_plan_visits: [VISIT('pv1')] }, '2 customers, 5 jobs and 1 recorded visit name'],
    ]],
];
test('DH6 — a technician, a vehicle or a plan is kept by each thing that names it, alone and together, in words; let go when nothing of this org does — RUN', async () => {
    for (const [f, table, own, what, cases] of KEPT) {
        for (const [holders, words] of cases) {
            // Beside as many of another org's, which the words do not count.
            const r = await del(f, 'x1', { [table]: [own], ...Object.fromEntries(Object.entries(holders).map(([t, list]) => [t, [...list, ...list.map((x) => ({ ...x, ...B, id: `b_${x.id}` }))]])) });
            assert.deepEqual([r.status, r.body.error, r.body.code], [409, `${words} this ${what}, ${STAYS[what]}`, 'inUse'], `REGRESSION — ${what}: ${words}`);
            assert.ok(row(r, table, 'x1'), what); assert.deepEqual(r.stood('audit_log'), [], what);
            // The same rows of another org hold nothing here.
            const theirs = await del(f, 'x1', { [table]: [own], dispatch_customers: [CUS('c1', 'Acme')], ...Object.fromEntries(Object.entries(holders).map(([t, list]) => [t, list.map((x) => ({ ...x, ...B, id: `b_${x.id}` }))])) });
            assert.deepEqual([theirs.status, row(theirs, table, 'x1')], [200, undefined], `${what}, ${words}: another org's`);
            // One made as the delete opens is seen: asked in the delete's own statement, after the lock.
            const tables = { ...fleet(), [table]: [own] };
            const raced = await call(f, { method: 'DELETE', qs: { id: 'x1' } }, { tables, execute: meanwhile(() => Object.assign(tables, holders)) });
            assert.deepEqual([raced.status, raced.body.code], [409, 'inUse'], what);
        }
        const free = await del(f, 'x1', { [table]: [own] });
        assert.deepEqual([free.status, row(free, table, 'x1'), free.stood('audit_log').length], [200, undefined, 1], what);
        assert.deepEqual(kinds(free).slice(0, 3).filter((k) => k !== 'update dispatch_vehicles'), ['execute', `delete ${table}`]);
        assert.match(sqlOf(free)[0], / for update$/, 'the row locked first');
        assert.deepEqual([(await del(f, 'none', {})).status, (await del(f, 'none', {})).stood('audit_log')], [200, []], 'one already gone, as before');
    }
    // A plan whose only recorded visit is a deleted customer's: nothing draws it.
    assert.equal((await del('dispatch-service-plans', 'x1', { dispatch_service_plans: [PLAN('x1')], dispatch_plan_visits: [VISIT('pv1', { customerId: 'gone' })] })).status, 200);
});
test('DH7 — a technician’s delete takes with it, in this org alone and only once they are gone, the links it leaves: a vehicle’s, a unit’s no longer out, a customer’s preference — RUN', async () => {
    const tables = () => ({ dispatch_technicians: [TECH('x1'), TECH('t1')], dispatch_vehicles: [VAN('v1', { assignedTechId: 'x1' }), VAN('v2', { assignedTechId: 't1' }), { ...VAN('v3', { assignedTechId: 'x1' }), ...B }],
        dispatch_equipment: [UNIT('e1', { checkedOutToId: 'x1' }), { ...UNIT('e3', { checkedOutToId: 'x1' }), ...B }], dispatch_customers: [CUS('c1', 'Acme', { preferredTechId: 'x1' }), { ...CUS('c3', 'Theirs', { preferredTechId: 'x1' }), ...B }] });
    const links = (r) => [['dispatch_vehicles', 'assignedTechId'], ['dispatch_equipment', 'checkedOutToId'], ['dispatch_customers', 'preferredTechId']].map(([t, k]) => r.standing(t).map((x) => x[k]));
    const r = await del('dispatch-technicians', 'x1', tables());
    assert.deepEqual([r.status, links(r)], [200, [[null, 't1', 'x1'], [null, 'x1'], [null, 'x1']]], 'REGRESSION — records left naming no one, or another org’s changed');
    assert.deepEqual(kinds(r), ['execute', 'update dispatch_vehicles', 'delete dispatch_technicians', 'update dispatch_vehicles', 'update dispatch_equipment', 'update dispatch_customers']);
    const kept = await del('dispatch-technicians', 'x1', { ...tables(), dispatch_jobs: [JOB('j1', { assignedTechId: 'x1' })] });
    assert.deepEqual([kept.status, links(kept)], [409, [['x1', 't1', 'x1'], ['x1', 'x1'], ['x1', 'x1']]], 'REGRESSION — cleared under a technician who stays');
});
test('DH8 — a unit is kept while it is checked out, by its status and a holder, or an open job has it reserved; one back on the shelf goes, whatever it still names — RUN', async () => {
    const OUT = 'This item is checked out. Set its status to Available, save, then delete it. Nothing was deleted.';
    const unit = (more, tables = {}) => del('dispatch-equipment', 'x1', { dispatch_equipment: [UNIT('x1', more)], ...tables });
    for (const [more, assignedEquipmentIds] of [[{ status: 'checked_out', checkedOutToId: 't1' }, []], [{ status: 'checked_out', checkedOutJobId: 'j1' }, []], [{ status: 'checked_out', checkedOutJobId: 'j1' }, ['x1']]]) {
        const r = await unit(more, { dispatch_jobs: [JOB('j1', { assignedEquipmentIds })] });
        assert.deepEqual([r.status, r.body.error, r.body.code, !!row(r, 'dispatch_equipment', 'x1')], [409, OUT, 'inUse', true]);
    }
    for (const more of [{ status: 'available', checkedOutToId: 't1' }, { status: 'maintenance', checkedOutJobId: 'j1' }, { status: 'checked_out' }, { status: 'checked_out', checkedOutToId: '' }]) { const r = await unit(more); assert.deepEqual([r.status, row(r, 'dispatch_equipment', 'x1')], [200, undefined], `REGRESSION — kept for good: ${JSON.stringify(more)}`); }
    const reserved = (n, more = {}) => Array.from({ length: n }, (_, i) => JOB(`j${i}`, { assignedEquipmentIds: ['e9', 'x1'], ...more }));
    const one = await unit({}, { dispatch_jobs: reserved(1) }), two = await unit({}, { dispatch_jobs: reserved(2, { assignedEquipmentIds: '["x1"]' }) });
    assert.deepEqual([one.status, one.body.error, one.body.code], [409, '1 open job has this item reserved, so it stays on record. Take it off that job first. Nothing was deleted.', 'inUse']);
    assert.deepEqual([two.status, two.body.error], [409, '2 open jobs have this item reserved, so it stays on record. Take it off them first. Nothing was deleted.']);
    for (const status of ['completed', 'cancelled']) assert.equal((await unit({}, { dispatch_jobs: reserved(1, { status }) })).status, 200, status);
    assert.equal((await unit({}, { dispatch_jobs: reserved(1).map((j) => ({ ...j, ...B })) })).status, 200, "another org's job");
    // Its status moved off Checked out is its check-in: the form has no other.
    const edit = (body, more = {}) => call('dispatch-equipment', { method: 'PUT', qs: { id: 'x1' }, body }, { tables: { ...fleet(), dispatch_equipment: [UNIT('x1', { status: 'checked_out', checkedOutToId: 't1', checkedOutJobId: 'j1', checkedOutAt: '2026-12-01', ...more })] } });
    const holder = (r) => { const u = row(r, 'dispatch_equipment', 'x1'); return [u.status, u.checkedOutToId, u.checkedOutJobId, u.checkedOutAt]; };
    assert.deepEqual(holder(await edit({ status: 'available' })), ['available', null, null, null]);
    assert.deepEqual(holder(await edit({ status: 'maintenance' })), ['maintenance', null, null, null]);
    assert.deepEqual(holder(await edit({ status: 'checked_out', notes: 'x' })), ['checked_out', 't1', 'j1', '2026-12-01']);
    assert.deepEqual(holder(await edit({ notes: 'x' })), ['checked_out', 't1', 'j1', '2026-12-01']);
    assert.deepEqual(holder(await edit({ status: 'available', checkedOutToId: 't2' }))[1], 't2', 'a body that names a holder is taken at its word');
});
test('DH9 — a job’s delete gives back the units out on it: one on the job alone is available again, one a technician has stays theirs; a job that stays takes none — RUN', async () => {
    const units = () => ({ dispatch_jobs: [JOB('j1'), JOB('j2')], dispatch_equipment: [UNIT('e1', { status: 'checked_out', checkedOutJobId: 'j1', checkedOutAt: '2026-12-01' }), UNIT('e2', { status: 'checked_out', checkedOutJobId: 'j1', checkedOutToId: 't1', checkedOutAt: '2026-12-01' }),
        UNIT('e3', { status: 'maintenance', checkedOutJobId: 'j1' }), UNIT('e4', { status: 'checked_out', checkedOutJobId: 'j2', checkedOutAt: '2026-12-01' }), { ...UNIT('e5', { status: 'checked_out', checkedOutJobId: 'j1' }), ...B }] });
    const now = (r) => r.standing('dispatch_equipment').map((u) => [u.status, u.checkedOutJobId, u.checkedOutToId, u.checkedOutAt]);
    const r = await del('dispatch-jobs', 'j1', units());
    assert.deepEqual([r.status, now(r)], [200, [['available', null, null, null], ['checked_out', null, 't1', '2026-12-01'], ['maintenance', null, null, null], ['checked_out', 'j2', null, '2026-12-01'], ['checked_out', 'j1', null, null]]], 'REGRESSION — a unit out on a job that is gone');
    const billed = await del('dispatch-jobs', 'j1', { ...units(), invoices: [{ id: 'i1', ...A, jobId: 'j1', invoiceNumber: 'INV-1', status: 'paid' }] });
    assert.deepEqual([billed.status, now(billed)[0]], [409, ['checked_out', 'j1', null, '2026-12-01']]);
    // An invoice raised as the delete opens keeps the job, and its units with it.
    const tables = { ...fleet(), ...units() };
    const raced = await call('dispatch-jobs', { method: 'DELETE', qs: { id: 'j1' } }, { tables, execute: meanwhile(() => { tables.invoices = [{ id: 'i1', ...A, jobId: 'j1', invoiceNumber: 'INV-1', status: 'draft' }]; }) });
    assert.deepEqual([raced.status, now(raced)[0], now(raced)[1]], [409, ['checked_out', 'j1', null, '2026-12-01'], ['checked_out', 'j1', 't1', '2026-12-01']], 'REGRESSION — taken back from a job that stays');
});
test('DH10 — a delete that loses a deadlock is asked again, once, then said; never a 500 — RUN, each delete', async () => {
    for (const [f, table, own] of [['dispatch-technicians', 'dispatch_technicians', TECH('x1')], ['dispatch-vehicles', 'dispatch_vehicles', VAN('x1')], ['dispatch-equipment', 'dispatch_equipment', UNIT('x1')], ['dispatch-service-plans', 'dispatch_service_plans', PLAN('x1')], ['dispatch-jobs', 'dispatch_jobs', JOB('x1')]]) {
        const once = await del(f, 'x1', { [table]: [own] }, { delete: (op, batch) => batch === 1 && op.table === table && lost('40P01') });
        assert.deepEqual([once.status, once.batches.length, row(once, table, 'x1'), once.stood('audit_log').length], [200, 2, undefined, 1], f);
        const twice = await del(f, 'x1', { [table]: [own] }, { delete: (op) => op.table === table && lost('40P01') });
        assert.deepEqual([twice.status, twice.body, twice.batches.length, !!row(twice, table, 'x1')], [409, { error: 'It changed while it was being deleted. Nothing was deleted — try again.', code: 'stale' }, 2, true], `REGRESSION — ${f}: a 500, or asked for ever`);
        assert.equal((await del(f, 'x1', { [table]: [own] }, { delete: (op) => op.table === table && lost('08006') })).status, 500);
    }
});

// ── A vehicle's two sides ──────────────────────────────────────────────────────────────────────────────────────────
// t1 has v1 and t2 has v2, on both rows; the other org's rows name the same ids.
const paired = () => ({ ...fleet(), dispatch_technicians: [TECH('t1', { assignedVehicleId: 'v1' }), TECH('t2', { assignedVehicleId: 'v2' }), TECH('t3'), { ...TECH('tb', { assignedVehicleId: 'v1' }), ...B }],
    dispatch_vehicles: [VAN('v1', { assignedTechId: 't1' }), VAN('v2', { assignedTechId: 't2' }), VAN('v3'), { ...VAN('vb', { assignedTechId: 't1' }), ...B }] });
const sides = (r) => ({ ...Object.fromEntries(r.standing('dispatch_technicians').map((t) => [t.id, t.assignedVehicleId])), ...Object.fromEntries(r.standing('dispatch_vehicles').map((v) => [v.id, v.assignedTechId])) });
const AS_WAS = { t1: 'v1', t2: 'v2', t3: null, tb: 'v1', v1: 't1', v2: 't2', v3: null, vb: 't1' };
test('DH11 — a vehicle given to a technician, or to no one, is written on both rows: theirs, whoever had it, the vehicle they had — RUN', async () => {
    const give = (id, assignedTechId, tables = paired()) => call('dispatch-vehicles', { method: 'PUT', qs: { id }, body: { assignedTechId } }, { tables });
    const moved = await give('v1', 't2');
    assert.deepEqual([moved.status, moved.body.vehicle.id, moved.body.vehicle.assignedTechId, sides(moved)], [200, 'v1', 't2', { ...AS_WAS, t1: null, t2: 'v1', v1: 't2', v2: null }], 'REGRESSION — the technician’s row does not hold it, or another still does');
    for (const none of [null, '']) assert.deepEqual(sides(await give('v1', none)), { ...AS_WAS, t1: null, v1: null }, 'None empties both');
    const shared = paired(); shared.dispatch_technicians[2].assignedVehicleId = 'v1';
    assert.deepEqual(sides(await give('v1', null, shared)), { ...AS_WAS, t1: null, v1: null }, 'and everyone who had it');
    // Named again as it is held: the other side put right where they disagree (every org's before this).
    const apart = paired(); apart.dispatch_technicians[0].assignedVehicleId = null;
    assert.deepEqual(sides(await give('v1', 't1', apart)), AS_WAS);
    // A held technician deleted since: the save lands, no one moves.
    const gone = paired(); gone.dispatch_vehicles[0].assignedTechId = 'gone'; gone.dispatch_vehicles[2].assignedTechId = 't1';
    const held = await call('dispatch-vehicles', { method: 'PUT', qs: { id: 'v1' }, body: { make: 'Ford', assignedTechId: 'gone' } }, { tables: gone });
    assert.deepEqual([held.status, row(held, 'dispatch_vehicles', 'v1').make, sides(held)], [200, 'Ford', { ...AS_WAS, v1: 'gone' }], 't1 has v1 on their own row, so v3 no longer names them');
    // Two sides that never agreed (every org's before this): the vehicle taken from them leaves no older column of theirs to count
    // in its place (every way they can stand: DH16).
    const older = () => { const t = paired(); t.dispatch_technicians[0].assignedVehicleId = 'v3'; return t; };
    for (const none of [null, '']) assert.deepEqual(sides(await give('v3', none, older())), { ...AS_WAS, t1: null, v1: null }, 'REGRESSION — a vehicle nobody gave them now');
    assert.deepEqual(sides(await give('v3', 't2', older())), { ...AS_WAS, t1: null, t2: 'v3', v1: null, v2: null, v3: 't2' }, 'REGRESSION — a vehicle nobody gave them now');
    assert.deepEqual(sides(await give('v2', null, older())), { ...AS_WAS, t1: 'v3', t2: null, v1: null, v2: null }, 'who did not have it keeps what they have');
    const made = await call('dispatch-vehicles', { method: 'POST', body: { id: 'n1', name: 'Van 9', assignedTechId: 't1' } }, { tables: paired() });
    assert.deepEqual([made.status, made.body.vehicle.id, sides(made)], [201, 'n1', { ...AS_WAS, t1: 'n1', v1: null, n1: 't1' }]);
    assert.equal(made.stood('audit_log').length, 1, 'the write’s own row alone');
});
test('DH12 — a technician given a vehicle, or none, likewise: the vehicle names them, and no other of theirs — RUN', async () => {
    const give = (id, assignedVehicleId, tables = paired()) => call('dispatch-technicians', { method: 'PUT', qs: { id }, body: { assignedVehicleId } }, { tables });
    const moved = await give('t2', 'v1');
    assert.deepEqual([moved.status, moved.body.technician.id, moved.body.technician.assignedVehicleId, sides(moved)], [200, 't2', 'v1', { ...AS_WAS, t2: 'v1', v1: 't2', v2: null }], 'the one who had it keeps it on their own row: two may share a van');
    for (const none of [null, '']) assert.deepEqual(sides(await give('t1', none)), { ...AS_WAS, t1: null, v1: null }, 'None empties both');
    assert.deepEqual(sides(await give('t3', null)), AS_WAS);
    const gone = paired(); gone.dispatch_technicians[0].assignedVehicleId = 'gone';
    const held = await call('dispatch-technicians', { method: 'PUT', qs: { id: 't1' }, body: { phone: '1', assignedVehicleId: 'gone' } }, { tables: gone });
    assert.deepEqual([held.status, row(held, 'dispatch_technicians', 't1').phone, sides(held)], [200, '1', { ...AS_WAS, t1: 'gone', v1: null }], 'a vehicle that is gone moves nothing: v1, theirs no more by their own row, was drawn as no one’s');
    const made = await call('dispatch-technicians', { method: 'POST', body: { id: 'n1', firstName: 'Bo', lastName: 'New', assignedVehicleId: 'v3' } }, { tables: paired() });
    assert.deepEqual([made.status, made.body.technician.id, sides(made)], [201, 'n1', { ...AS_WAS, n1: 'v3', v3: 'n1' }]);
});
test('DH13 — a create that wrote nothing — its id another org’s, or the same create landed beside it — moves no one, from either side — RUN', async () => {
    const van = { method: 'POST', body: { id: 'vb', name: 'Van 9', assignedTechId: 't2' } }, tech = { method: 'POST', body: { id: 'tb', firstName: 'Bo', lastName: 'New', assignedVehicleId: 'v2' } };
    for (const [f, ask] of [['dispatch-vehicles', van], ['dispatch-technicians', tech]]) {
        const theirs = await call(f, ask, { tables: paired() });
        assert.deepEqual([theirs.status, theirs.body.code, sides(theirs)], [409, undefined, AS_WAS], `REGRESSION — ${f}: moved by a create refused`);
        // The same id, landed here as this one's batch opens, given to no one.
        const tables = paired(), table = f === 'dispatch-vehicles' ? 'dispatch_vehicles' : 'dispatch_technicians';
        const beside = await call(f, { ...ask, body: { ...ask.body, id: 'n1' } }, { tables, execute: meanwhile(() => { tables[table].push(f === 'dispatch-vehicles' ? VAN('n1') : TECH('n1')); }) });
        assert.deepEqual([beside.status, beside.body.code, sides(beside)], [409, 'idInUse', { ...AS_WAS, n1: null }], f);
    }
    // …nor from one who has the vehicle that landed: an older column of theirs, which counted for nothing, is all that goes.
    const tables = paired(); tables.dispatch_vehicles[2].assignedTechId = 't3';
    const theirs = await call('dispatch-vehicles', { ...van, body: { ...van.body, id: 'n1' } }, { tables, execute: meanwhile(() => { tables.dispatch_vehicles.push(VAN('n1')); tables.dispatch_technicians[2].assignedVehicleId = 'n1'; }) });
    assert.deepEqual([theirs.body.code, sides(theirs)], ['idInUse', { ...AS_WAS, t3: 'n1', n1: null }]);
});

test('DH16 — however the two rows of a pair stand, each save and each delete moves whom it names and no one else, by the rule the screens read: no older row, drawn as nobody’s, turns into someone’s vehicle — RUN', async () => {
    const techs = ['t1', 't2'], vans = ['v1', 'v2'], ours = (list) => list.filter((x) => x.orgId === A.orgId), seen = new Set();
    // Another org's, naming the very ids: none counts here, and none is touched.
    const THEIRS = [{ ...TECH('tb', { assignedVehicleId: 'v1' }), ...B }, { ...VAN('a1', { assignedTechId: 't1' }), ...B }, { ...VAN('a2', { assignedTechId: 't1' }), ...B }];
    // Who has what, and whom a vehicle is drawn with who is not in the list.
    const drawn = (ts, vs) => ({ has: Object.fromEntries(ts.map((t) => [t.id, vehicleIdOf(t, vs, ts)])), unlisted: vs.filter((v) => techIdsOf(v, vs, ts).includes('gone')).map((v) => v.id) });
    for (const own1 of [null, 'v1', 'v2']) for (const own2 of [null, 'v1', 'v2']) for (const col1 of [null, 't1', 't2']) for (const col2 of [null, 't1', 't2', 'gone']) {
        // One of each two that differ only by which technician is which.
        const swapped = [own2, own1, ...[col1, col2].map((t) => ({ t1: 't2', t2: 't1' })[t] ?? t)];
        if (JSON.stringify(swapped) < JSON.stringify([own1, own2, col1, col2])) continue;
        const stand = () => ({ ...fleet(), dispatch_technicians: [TECH('t1', { assignedVehicleId: own1 }), TECH('t2', { assignedVehicleId: own2 }), THEIRS[0]],
            dispatch_vehicles: [VAN('v1', { assignedTechId: col1 }), VAN('v2', { assignedTechId: col2 }), ...THEIRS.slice(1)] });
        const was = drawn(ours(stand().dispatch_technicians), ours(stand().dispatch_vehicles));
        const ask = async (f, r, change) => {
            const what = `${r.method} ${f} ${r.qs.id} ${JSON.stringify(r.body)}, over ${JSON.stringify({ t1: own1, t2: own2, v1: col1, v2: col2 })}`;
            const want = structuredClone(was); change(want.has, want);
            const got = await call(f, r, { tables: stand() });
            assert.equal(got.status, 200, what);
            const ts = got.standing('dispatch_technicians'), vs = got.standing('dispatch_vehicles');
            assert.deepEqual(drawn(ours(ts), ours(vs)), want, `REGRESSION — ${what}`);
            assert.deepEqual(settledPairs(ours(vs), ours(ts)), ours(vs), `left to turn up later — ${what}`);
            assert.deepEqual([...ts, ...vs].filter((x) => x.orgId === B.orgId), THEIRS, `another org's — ${what}`);
            seen.add(what);
        };
        const off = (want, id) => { want.unlisted = want.unlisted.filter((v) => v !== id); };
        for (const id of vans) {
            for (const to of [null, ...techs]) await ask('dispatch-vehicles', { method: 'PUT', qs: { id }, body: { assignedTechId: to } }, (has, want) => { off(want, id); for (const t of techs) if (has[t] === id) has[t] = null; if (to) has[to] = id; });
            if (own1 !== id && own2 !== id) await ask('dispatch-vehicles', { method: 'DELETE', qs: { id } }, (has, want) => { off(want, id); for (const t of techs) if (has[t] === id) has[t] = null; });
        }
        for (const id of techs) {
            const other = techs.find((t) => t !== id), theirs = { t1: own1, t2: own2 }[other];
            // Two may share a vehicle, each by their own row (DH12); one who had it by the vehicle's alone gives way.
            for (const to of [null, ...vans]) await ask('dispatch-technicians', { method: 'PUT', qs: { id }, body: { assignedVehicleId: to } }, (has, want) => { if (to) { off(want, to); if (has[other] === to && theirs !== to) has[other] = null; } has[id] = to; });
            await ask('dispatch-technicians', { method: 'DELETE', qs: { id } }, (has) => { delete has[id]; });
        }
    }
    assert.equal(seen.size, 850);
    // A blank is none, as the rule reads it: what the vehicle names counts, and is left.
    const blank = await call('dispatch-vehicles', { method: 'PUT', qs: { id: 'v2' }, body: { assignedTechId: null } }, { tables: { ...fleet(), dispatch_technicians: [TECH('t1', { assignedVehicleId: '' })], dispatch_vehicles: [VAN('v1', { assignedTechId: 't1' }), VAN('v2')] } });
    assert.equal(row(blank, 'dispatch_vehicles', 'v1').assignedTechId, 't1');
    // The ids compared as the screens sort them, whatever order the database keeps its text in; only a vehicle that names someone.
    const [settle] = blank.batches[0].list.filter((o) => o.kind === 'update');
    assert.match(settle.sql().text, /"another"\."id" collate "C" < "dispatch_vehicles"\."id" collate "C"/);
    assert.match(settle.sql().text, /"dispatch_vehicles"\."assigned_tech_id" is not null/, 'a row it does not change is not locked');
    // A create too: what its technician had by their own row uncovers no one's.
    for (const [f, body] of [['dispatch-vehicles', { id: 'n1', name: 'Van 9', assignedTechId: 't2' }], ['dispatch-technicians', { id: 'n1', firstName: 'Bo', lastName: 'New', assignedVehicleId: 'v1' }]]) {
        const tables = { ...fleet(), dispatch_technicians: [TECH('t1'), TECH('t2', { assignedVehicleId: 'v1' })], dispatch_vehicles: [VAN('v1', { assignedTechId: 't1' }), VAN('v2')] };
        const made = await call(f, { method: 'POST', body }, { tables });
        assert.deepEqual([made.status, drawn(made.standing('dispatch_technicians'), made.standing('dispatch_vehicles')).has.t1], [201, null], `REGRESSION — ${f}: Ann given a van by a create that did not name them`);
    }
});

// ── What the review found ──────────────────────────────────────────────────────────────────────────────────────────
test('DH14 — a delete kept by what is gone by the time it is counted: asked again and done, never "deleted" over a record that stands; kept so twice, said; one another member deleted is done — RUN, each delete', async () => {
    const held = [   // function, query, the record, who holds it as the delete runs
        ['dispatch-technicians', {}, 'dispatch_technicians', TECH('x1'), 'dispatch_jobs', JOB('j1', { assignedTechId: 'x1' })],
        ['dispatch-vehicles', {}, 'dispatch_vehicles', VAN('x1'), 'dispatch_jobs', JOB('j1', { assignedVehicleId: 'x1' })],
        ['dispatch-service-plans', {}, 'dispatch_service_plans', PLAN('x1'), 'dispatch_jobs', JOB('j1', { servicePlanId: 'x1' })],
        ['dispatch-equipment', {}, 'dispatch_equipment', UNIT('x1'), 'dispatch_jobs', JOB('j1', { assignedEquipmentIds: ['x1'] })],
        ['dispatch-customers', {}, 'dispatch_customers', CUS('x1', 'Acme'), 'dispatch_jobs', JOB('j1', { customerId: 'x1' })],
        ['dispatch-customers', { resource: 'locations' }, 'dispatch_service_locations', { id: 'x1', ...A, customerId: 'c1', name: 'Dock' }, 'dispatch_jobs', JOB('j1', { locationId: 'x1' })],
        ['dispatch-jobs', {}, 'dispatch_jobs', JOB('x1'), 'invoices', { id: 'i1', ...A, jobId: 'x1', invoiceNumber: 'INV-1', status: 'draft' }],
    ];
    for (const [f, more, table, own, by, holder] of held) {
        const what = `${f} ${more.resource || ''}`, ask = async (times) => {
            const tables = { ...fleet(), dispatch_jobs: [], [table]: [own, { ...own, ...B, id: 'b_x1' }] };
            return call(f, { method: 'DELETE', qs: { id: 'x1', ...more } }, { tables,
                execute: (op, batch) => { if (batch <= times) tables[by] = [...(tables[by] || []).filter((x) => x.id !== holder.id), holder]; },
                delete: (op) => { if (op.table === table) tables[by] = tables[by].filter((x) => x.id !== holder.id); } });
        };
        const once = await ask(1);
        assert.deepEqual([once.status, once.body, once.batches.length, row(once, table, 'x1'), once.stood('audit_log').length], [200, { ok: true }, 2, undefined, 1], `REGRESSION — ${what}: said deleted, and it stands`);
        const twice = await ask(2);
        assert.deepEqual([twice.status, twice.body, twice.batches.length, !!row(twice, table, 'x1'), twice.stood('audit_log')],
            [409, { error: 'It changed while it was being deleted. Nothing was deleted — try again.', code: 'stale' }, 2, true, []], `REGRESSION — ${what}`);
        // Another member's delete of it lands first; another org's record of the id is none of this one's.
        const tables = { ...fleet(), dispatch_jobs: [], [table]: [own] };
        const beaten = await call(f, { method: 'DELETE', qs: { id: 'x1', ...more } }, { tables, execute: meanwhile(() => { tables[table] = [{ ...own, ...B }]; }) });
        assert.deepEqual([beaten.status, beaten.batches.length, beaten.stood('audit_log')], [200, 1, []], what);
    }
    // A unit whose check-in lands between the delete and the read of it.
    const tables = { ...fleet(), dispatch_equipment: [UNIT('x1', { status: 'checked_out', checkedOutToId: 't1' })] };
    const back = await call('dispatch-equipment', { method: 'DELETE', qs: { id: 'x1' } }, { tables, delete: () => { tables.dispatch_equipment = tables.dispatch_equipment.map((u) => ({ ...u, status: 'available', checkedOutToId: null })); } });
    assert.deepEqual([back.status, back.batches.length, row(back, 'dispatch_equipment', 'x1')], [200, 2, undefined]);
});
test('DH15 — a holder sent again as the row holds it, deleted in between and taken off the row: refused naming it, never put back; moved to another in between, asked anew — RUN, each write', async () => {
    const resent = [   // function, body, the row, the key, the record it names
        ['dispatch-customers', {}, 'dispatch_customers', CUS('x1', 'Acme', { preferredTechId: 't1' }), 'preferredTechId', 'dispatch_technicians', 't1', 't2'],
        ['dispatch-vehicles', {}, 'dispatch_vehicles', VAN('x1', { assignedTechId: 't1' }), 'assignedTechId', 'dispatch_technicians', 't1', 't2'],
        ['dispatch-equipment', {}, 'dispatch_equipment', UNIT('x1', { status: 'checked_out', checkedOutToId: 't1' }), 'checkedOutToId', 'dispatch_technicians', 't1', 't2'],
        ['dispatch-equipment', { action: 'checkout' }, 'dispatch_equipment', UNIT('x1', { status: 'checked_out', checkedOutToId: 't1' }), 'checkedOutToId', 'dispatch_technicians', 't1', 't2'],
        ['dispatch-equipment', {}, 'dispatch_equipment', UNIT('x1', { status: 'checked_out', checkedOutJobId: 'j1' }), 'checkedOutJobId', 'dispatch_jobs', 'j1', 'j2'],
    ];
    for (const [f, more, table, own, key, names, id, next] of resent) {
        const what = `${f} ${key} ${more.action || ''}`, ask = (tables, hooks) => call(f, { method: 'PUT', qs: { id: 'x1', ...more }, body: { notes: 'New', [key]: id } }, { tables, ...hooks });
        const tables = { ...fleet(), [table]: [own] };
        const raced = await ask(tables, { execute: meanwhile(() => { drop(tables, names, id); tables[table] = [{ ...own, [key]: null }]; }) });
        assert.deepEqual([raced.status, raced.body.field, raced.batches.length, row(raced, table, 'x1')[key], raced.stood('audit_log')], [404, key, 1, null, []], `REGRESSION — ${what}: put back naming no one`);
        const moved = { ...fleet(), dispatch_jobs: [JOB('j1'), JOB('j2')], [table]: [own] };
        const again = await ask(moved, { execute: meanwhile(() => { moved[table] = [{ ...own, [key]: next }]; }) });
        assert.deepEqual([again.status, again.batches.length, row(again, table, 'x1')[key]], [200, 2, id], what);
        const plain = await ask({ ...fleet(), [table]: [own, { ...own, ...B, [key]: null }] });
        assert.deepEqual([plain.status, plain.batches.length, plain.batches[0].list.filter((o) => o.kind === 'execute').every((o) => o.sql().params.includes('org_a'))], [200, 1, true], what);
        // The row is locked first, so what the write goes over is what was asked.
        assert.ok(sqlOf(plain).some((t) => new RegExp(`^with s as \\(select "${table}"\\."id" from "${table}" where .* = \\$\\d+ for update\\) select 1 / count\\(\\*\\) from s$`).test(t)), `${what}: ${sqlOf(plain).join(' | ')}`);
    }
});

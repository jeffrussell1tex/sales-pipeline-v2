// tests/dispatch-vehicle.test.mjs
//
// State §0.446 (the batch plan's step 104) — the Dispatch tab reads whose vehicle is whose by one rule (src/utils/vehiclePair.js):
// one given in Settings, on the vehicle's side alone, left its technician "No vehicle assigned". And a customer whose service plan
// was deleted is not under contract. The whole tab, mounted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { open, goTo, answered, pickTime, row, ANN, BOB } from './helpers/dispatchTab.mjs';
import { bundleOf } from './helpers/mounted.mjs';

const VAN = { id: 'v1', name: 'Van 1', type: 'van', status: 'available', assignedTechId: 't1' };   // given in Settings: Ann's own row says nothing
const TRUCK = { id: 'v2', name: 'Truck 2', type: 'bucket_truck', status: 'available', assignedTechId: null };
const NEEDS_VAN = row('j1', 'Boiler', { scheduledDate: '2099-09-15', requiredVehicleType: 'van' });

// The fake server's technicians as stored: a PUT merged into the row and answered, as the endpoint does. Each body kept.
// `since`: what another screen wrote on the row after this one read it.
const mounted = async (more = {}) => {
    const { vehicles = [VAN, TRUCK], techs = [ANN, BOB], made, since, ...given } = more, stored = new Map(techs.map((t) => [t.id, t])), bodies = [];
    const st = await open({ techs, ...given, answer: (path, { method, body }) => {
        if (method === 'GET' && path === 'dispatch-vehicles') return { vehicles };
        if (method === 'GET' || !path.startsWith('dispatch-technicians')) return undefined;
        bodies.push(body); stored.set(body.id, { ...stored.get(body.id), ...since, ...body });
        return (method === 'POST' && made?.(stored.get(body.id))) || { technician: stored.get(body.id) };
    } });
    return Object.assign(st, { bodies });
};
const pickTech = async (st, name) => { st.s.press(st.s.all((n) => n.type === 'div' && n.props.onClick && st.s.textOf(n).startsWith(name)).at(-1)); await st.s.turns(4); };
const vehicle = (st) => st.s.field('Assigned vehicle').props.value;
const saveTech = async (st) => { st.s.press(st.s.one((n) => n.type === 'button' && /^(Save|Create)/.test(st.s.textOf(n)), 'Save')); await st.s.turns(8); };
/** One technician's card in the crew builder, its words. */
const card = (st, name) => { const found = st.s.all((n) => n.type === 'div' && n.props.style?.marginBottom === 8 && st.s.textOf(n).includes(name) && /No licence/.test(st.s.textOf(n))); assert.equal(found.length, 1, `${found.length} cards of ${name}`); return st.s.textOf(found[0]); };

test('DV1 a van given on the vehicle’s side alone is its technician’s: a job that needs one is not blocked for them, and another’s own row keeps theirs', async () => {
    const st = await mounted({ view: 'queue', jobs: [NEEDS_VAN] });
    assert.ok(card(st, 'Ann Lee').includes('No licence · Van 1') && card(st, 'Ann Lee').includes('Van · Van 1'), card(st, 'Ann Lee'));
    assert.ok(!card(st, 'Ann Lee').includes('No vehicle assigned'), 'REGRESSION: blocked with a van of their own');
    assert.match(card(st, 'Bob Ray'), /No vehicle .*No vehicle assigned · job needs a Van/);
    // The technician's own row decides: Bob has it, whatever the vehicle says.
    const own = await mounted({ view: 'queue', jobs: [NEEDS_VAN], techs: [ANN, { ...BOB, assignedVehicleId: 'v1' }] });
    assert.ok(!card(own, 'Bob Ray').includes('No vehicle assigned') && card(own, 'Ann Lee').includes('No vehicle assigned'));
});

test('DV2 a vehicle that is no longer there earns nothing; one that is, three points', () => {
    const TAB = readFileSync(new URL('../src/Tabs/DispatchTab.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const B = bundleOf(`${TAB.replaceAll("from '../", "from './src/").replaceAll("from './settings", "from './src/Tabs/settings")}\nexport { scoreTech };`);
    const score = (id) => B.scoreTech({ id: 't1', dispatchSkills: [], dispatchCerts: [], vehicle: id }, { id: 'j1', needSkills: [] }, [], [], { vehicles: [VAN] }).score;
    assert.equal(score('v_gone'), score(null), 'REGRESSION: a deleted van scored as a van');
    assert.equal(score('v1'), score(null) + 3);
});

test('DV3 the technician form opens on their vehicle whichever side names it, reads as saved, and an untouched Save sends nothing of it', async () => {
    const st = await mounted({ view: 'techs' });
    await pickTech(st, 'Ann Lee');
    assert.equal(vehicle(st), 'v1', 'REGRESSION: "— None —" over a van they have');
    await pickTech(st, 'Bob Ray');
    assert.deepEqual([st.asked, vehicle(st)], [[], ''], 'nothing was typed: another is opened unasked');
    await pickTech(st, 'Ann Lee');
    await saveTech(st); await saveTech(st);
    assert.deepEqual(st.bodies, [{ id: 't1' }, { id: 't1' }], 'neither the first Save nor the next');
    // The answer names no vehicle on their row: it still stands, on the form and in the list, and reads as saved.
    assert.equal(vehicle(st), 'v1', 'REGRESSION: the van gone from the form after a save that did not touch it');
    await pickTech(st, 'Bob Ray');
    assert.deepEqual([st.asked, vehicle(st)], [[], ''], 'REGRESSION: the form reads as unsaved after its Save');
    // It was never on Ann's own row, so given to Bob it is Ann's no more.
    st.s.type(st.s.field('Assigned vehicle'), 'v1');
    await saveTech(st);
    await pickTech(st, 'Ann Lee');
    assert.equal(vehicle(st), '', 'REGRESSION: the van kept as Ann’s own by a save that did not send it');
});

test('DV4 a vehicle picked or taken off shows at once on every technician and on the board, as the server left both sides', async () => {
    const st = await mounted({ view: 'techs', jobs: [NEEDS_VAN], techs: [{ ...ANN, assignedVehicleId: 'v2' }, BOB], vehicles: [VAN, { ...TRUCK, assignedTechId: 't2' }] });
    // Ann's row says the truck, so the van nobody's row names is theirs no more; Bob has none.
    await pickTech(st, 'Ann Lee');
    assert.equal(vehicle(st), 'v2');
    st.s.type(st.s.field('Assigned vehicle'), '');
    await saveTech(st);
    assert.deepEqual([st.bodies, vehicle(st)], [[{ id: 't1', assignedVehicleId: null }], ''], 'REGRESSION: the van the vehicle still names comes back over "None"');
    await pickTech(st, 'Bob Ray');
    assert.deepEqual([st.asked, vehicle(st)], [[], ''], 'REGRESSION: the truck an older row names Bob on, turned into theirs when Ann let it go');
    st.s.type(st.s.field('Assigned vehicle'), 'v1');
    await saveTech(st);
    assert.deepEqual([st.bodies.at(-1), vehicle(st)], [{ id: 't2', assignedVehicleId: 'v1' }, 'v1']);
    st.s.type(st.s.field('Assigned vehicle'), '');
    await saveTech(st);
    assert.equal(vehicle(st), '', 'the van let go, and no truck in its place');
    await pickTech(st, 'Ann Lee');
    assert.deepEqual([st.asked, vehicle(st)], [[], '']);
    await goTo(st, 'Queue');
    assert.ok(card(st, 'Ann Lee').includes('No vehicle assigned') && card(st, 'Bob Ray').includes('No vehicle assigned'), 'the board reads what was saved');
});

test('DV5 a technician made with a vehicle takes it from whoever it named; made by an earlier press, too', async () => {
    for (const made of [undefined, (t) => answered(409, { error: 'That technician id is already in use.', code: 'idInUse', technician: t })]) {
        const st = await mounted({ view: 'techs', made });
        await pickTech(st, 'Ann Lee');
        assert.equal(vehicle(st), 'v1');
        st.s.press(st.s.one((n) => n.type === 'button' && st.s.textOf(n) === '+ New', '+ New'));
        for (const [f, v] of [['First name *', 'Cal'], ['Last name *', 'Fox'], ['Assigned vehicle', 'v1']]) st.s.type(st.s.field(f), v);
        await saveTech(st);
        assert.equal(vehicle(st), 'v1');
        // Taken off again: the van names nobody, so it is not Ann's by the row this page loaded.
        st.s.type(st.s.field('Assigned vehicle'), '');
        await saveTech(st);
        await pickTech(st, 'Ann Lee');
        assert.deepEqual([st.asked, vehicle(st)], [[], ''], 'REGRESSION: Ann still drawn with the van that was given to Cal');
    }
});

/** Ann's shift pattern, its Monday changed, saved in Work Schedules. */
const saveHours = async (st) => {
    await goTo(st, 'Work Schedules');
    st.s.press(st.s.all((n) => n.type === 'span' && st.s.textOf(n) === 'Edit shift pattern')[0]); await st.s.turns(3);
    pickTime(st.s, 'Mon start', '07:00');
    st.s.press(st.s.button('Save pattern')); await st.s.turns(8);
};
test('DV8 the answer to a shift pattern’s save is the technician’s as their form’s is: a van it says they no longer have is drawn nowhere, by that save or the next; one the vehicle’s side alone names stands', async () => {
    const taken = await mounted({ view: 'schedule', jobs: [NEEDS_VAN], techs: [{ ...ANN, assignedVehicleId: 'v1' }, BOB], since: { assignedVehicleId: null } });
    await saveHours(taken);
    assert.deepEqual([taken.bodies.length, Object.keys(taken.bodies[0]), taken.bodies[0].id], [1, ['id', 'workingHours'], 't1']);
    await goTo(taken, 'Queue');
    assert.ok(card(taken, 'Ann Lee').includes('No vehicle assigned'), `REGRESSION: crewed for a van they no longer have: ${card(taken, 'Ann Lee')}`);
    await goTo(taken, 'Technicians');
    await pickTech(taken, 'Ann Lee');
    assert.equal(vehicle(taken), '', 'REGRESSION: the form opens on a van they no longer have');
    taken.s.type(taken.s.field('Notes'), 'Called');
    await saveTech(taken);
    assert.deepEqual([taken.bodies.at(-1), vehicle(taken)], [{ id: 't1', notes: 'Called' }, '']);
    const side = await mounted({ view: 'schedule', jobs: [NEEDS_VAN], since: { assignedVehicleId: null } });
    await saveHours(side);
    await goTo(side, 'Queue');
    assert.ok(card(side, 'Ann Lee').includes('Van · Van 1'), card(side, 'Ann Lee'));
});

test('DV9 a vehicle let go leaves none an older row names: not to whoever it still names, on the form or in the crew builder', async () => {
    // Given to Ann in Settings and to Bob here before the two agreed: Bob's own row has it.
    const st = await mounted({ view: 'techs', jobs: [NEEDS_VAN], techs: [ANN, { ...BOB, assignedVehicleId: 'v1' }] });
    await pickTech(st, 'Bob Ray');
    st.s.type(st.s.field('Assigned vehicle'), '');
    await saveTech(st);
    assert.deepEqual(st.bodies, [{ id: 't2', assignedVehicleId: null }]);
    await pickTech(st, 'Ann Lee');
    assert.equal(vehicle(st), '', 'REGRESSION: Bob’s van turned into Ann’s, which no one gave them');
    await goTo(st, 'Queue');
    assert.ok(card(st, 'Ann Lee').includes('No vehicle assigned') && card(st, 'Bob Ray').includes('No vehicle assigned'));
});

test('DV6 a customer whose plan was deleted has no renewal and is not under contract; one with the old label is', async () => {
    const PLAN = { id: 'pl1', name: 'Gold', active: true, cadence: 'monthly', visitsPerYear: 4, price: '1200.00', billingPeriod: 'annual' };
    const soon = (() => { const d = new Date(); d.setDate(d.getDate() + 10); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
    const cust = (id, name, more) => ({ id, name, customerNumber: id, agreementExpiry: soon, ...more });
    const drawn = async (customers) => { const { s } = await open({ view: 'customers', plans: [PLAN], customers }); return s.text(); };
    const covered = await drawn([cust('c1', 'Acme', { servicePlanId: 'pl1' })]), labelled = await drawn([cust('c1', 'Acme', { serviceAgreement: 'gold' })]);
    const gone = await drawn([cust('c1', 'Acme', { servicePlanId: 'pl_gone' })]);
    assert.ok(covered.includes('1 under contract · $1K contract value') && covered.includes('Renews in 10 days'), covered);
    assert.ok(labelled.includes('1 under contract Mass-schedule') && labelled.includes('Renews in 10 days'), labelled);
    assert.ok(gone.includes('0 under contract Mass-schedule'), 'REGRESSION: a deleted plan counted as a contract');
    assert.ok(!gone.includes('Renews in') && !gone.includes('Renewal ≤ 30 days') && !/\b10d\b/.test(gone), 'REGRESSION: a renewal of a contract that is gone');
});

test('DV7 a save whose answer says their vehicle is gone draws none: on the form, which reads as saved, and in the crew builder; one the vehicle’s side alone names stands', async () => {
    for (const named of ['t1', null]) {   // on both rows; on Ann's own alone
        const gone = await mounted({ view: 'techs', jobs: [NEEDS_VAN], techs: [{ ...ANN, assignedVehicleId: 'v1' }, BOB], vehicles: [{ ...VAN, assignedTechId: named }, TRUCK], since: { assignedVehicleId: null } });
        await pickTech(gone, 'Ann Lee');
        assert.equal(vehicle(gone), 'v1');
        gone.s.type(gone.s.field('Notes'), 'Called');
        await saveTech(gone);
        assert.deepEqual([gone.bodies, vehicle(gone)], [[{ id: 't1', notes: 'Called' }], ''], 'REGRESSION: a van the answer says they no longer have, drawn again');
        await pickTech(gone, 'Bob Ray');
        assert.deepEqual([gone.asked, vehicle(gone)], [[], ''], 'REGRESSION: the form reads as unsaved after its Save');
        await goTo(gone, 'Queue');
        assert.ok(card(gone, 'Ann Lee').includes('No vehicle assigned'), `REGRESSION: crewed for a van they no longer have: ${card(gone, 'Ann Lee')}`);
    }
    // Moved to another vehicle meanwhile: that one, and the first is nobody's.
    const moved = await mounted({ view: 'techs', jobs: [NEEDS_VAN], techs: [{ ...ANN, assignedVehicleId: 'v1' }, BOB], since: { assignedVehicleId: 'v2' } });
    await pickTech(moved, 'Ann Lee');
    moved.s.type(moved.s.field('Notes'), 'Called');
    await saveTech(moved);
    assert.equal(vehicle(moved), 'v2');
    await goTo(moved, 'Queue');
    assert.match(card(moved, 'Ann Lee'), /Truck 2 is a Bucket truck/);
    // The vehicle's side alone names Ann: their own row said nothing before, and says nothing now.
    const side = await mounted({ view: 'techs', jobs: [NEEDS_VAN], since: { assignedVehicleId: null } });
    await pickTech(side, 'Ann Lee');
    side.s.type(side.s.field('Notes'), 'Called');
    await saveTech(side);
    await pickTech(side, 'Bob Ray');
    await pickTech(side, 'Ann Lee');
    assert.deepEqual([side.asked, vehicle(side)], [[], 'v1']);
    // Taken off here, it is let go, though their own row reads as it did.
    const off = await mounted({ view: 'techs' });
    await pickTech(off, 'Ann Lee');
    off.s.type(off.s.field('Assigned vehicle'), '');
    await saveTech(off);
    assert.deepEqual([off.bodies, vehicle(off)], [[{ id: 't1', assignedVehicleId: null }], ''], 'REGRESSION: a van taken off comes back by the vehicle’s side');
    await goTo(side, 'Queue');
    assert.ok(card(side, 'Ann Lee').includes('Van · Van 1'), card(side, 'Ann Lee'));
});

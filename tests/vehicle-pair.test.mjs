// tests/vehicle-pair.test.mjs
//
// Whose vehicle is whose, one rule over the two columns that keep the pair (src/utils/vehiclePair.js; state §0.446), and
// the plan's figures an edit compares by number (src/utils/techChanges.js). Both RUN, on rows as the server answers them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vehicleIdOf, techIdsOf, settledPairs } from '../src/utils/vehiclePair.js';
import { techChanges } from '../src/utils/techChanges.js';

const tech = (id, assignedVehicleId = null) => ({ id, assignedVehicleId });
const van = (id, assignedTechId = null) => ({ id, assignedTechId });
// Each technician's vehicle, then each vehicle's technicians.
const pairs = (techs, vehicles) => [
    Object.fromEntries(techs.map((t) => [t.id, vehicleIdOf(t, vehicles, techs)])),
    Object.fromEntries(vehicles.map((v) => [v.id, techIdsOf(v, vehicles, techs)])),
];

test('VP1 a pair named on either side is one pair; none is none', () => {
    assert.deepEqual(pairs([tech('t1', 'v1'), tech('t2'), tech('t3')], [van('v1'), van('v2', 't2'), van('v3')]),
        [{ t1: 'v1', t2: 'v2', t3: null }, { v1: ['t1'], v2: ['t2'], v3: [] }],
        'a van given in Settings alone is its technician\'s too');
    assert.deepEqual(pairs([tech('t1', '')], [van('v1', 't1')]), [{ t1: 'v1' }, { v1: ['t1'] }], 'a blank is none');
    assert.equal(vehicleIdOf(tech('t1', 'v_gone'), [van('v1', 't1')], [tech('t1', 'v_gone')]), 'v_gone', 'a held one the list lacks is still what the row says');
});

test('VP2 the technician\'s own row decides where the two sides disagree', () => {
    assert.deepEqual(pairs([tech('t1', 'v2'), tech('t2')], [van('v1', 't1'), van('v2', 't2')]),
        [{ t1: 'v2', t2: null }, { v1: [], v2: ['t1'] }],
        't1 has v2, so v1 is nobody\'s and v2 is not t2\'s');
});

test('VP3 two vehicles naming one technician: the first by id that no one has as their own, whatever the order', () => {
    const two = [van('v2', 't1'), van('v1', 't1')];
    assert.deepEqual(pairs([tech('t1')], two), [{ t1: 'v1' }, { v2: [], v1: ['t1'] }]);
    assert.deepEqual(pairs([tech('t1'), tech('t2', 'v1')], two), [{ t1: 'v2', t2: 'v1' }, { v2: ['t1'], v1: ['t2'] }], 'v1 is t2\'s own');
});

test('VP4 one vehicle on two technicians\' rows is both\'s, in the list\'s order', () => {
    assert.deepEqual(pairs([tech('t2', 'v1'), tech('t1', 'v1')], [van('v1', 't1')]), [{ t2: 'v1', t1: 'v1' }, { v1: ['t2', 't1'] }]);
});

test('VP5 a technician the list lacks is held on the vehicle, and gives way to one who has it', () => {
    assert.deepEqual(techIdsOf(van('v1', 't_gone'), [van('v1', 't_gone')], [tech('t1')]), ['t_gone']);
    assert.deepEqual(techIdsOf(van('v1', 't_gone'), [van('v1', 't_gone')], [tech('t1', 'v1')]), ['t1']);
    assert.deepEqual(techIdsOf(van('v1', 't1'), null, null), ['t1'], 'the technicians not read');
});

test('VP6 nothing unknown meets nothing assigned: no technician, no id, no lists', () => {
    assert.deepEqual([vehicleIdOf(null, [van('v1')], []), vehicleIdOf({ id: null }, [van('v1')], []), vehicleIdOf(tech('t1'), null, null)], [null, null, null]);
    assert.deepEqual([techIdsOf(null, [], [tech('t1')]), techIdsOf({ id: null }, [], [tech('t1')])], [[], []]);
});

test('VP7 the two readings agree for every way two technicians and two vehicles can name each other', () => {
    const ofVan = [null, 't1', 't2', 't_gone'], ofTech = [null, 'v1', 'v2'];
    let seen = 0;
    for (const a of ofTech) for (const b of ofTech) for (const c of ofVan) for (const d of ofVan) {
        const techs = [tech('t1', a), tech('t2', b)], vehicles = [van('v1', c), van('v2', d)];
        const [has, by] = pairs(techs, vehicles), said = JSON.stringify([a, b, c, d]);
        for (const v of vehicles) assert.deepEqual(by[v.id].filter((id) => id !== 't_gone'), techs.filter((t) => has[t.id] === v.id).map((t) => t.id), said);
        for (const t of techs) if (t.assignedVehicleId) assert.equal(has[t.id], t.assignedVehicleId, said);
        seen++;
    }
    assert.equal(seen, 144);
});

test('VP9 the vehicles settled: whose is whose reads the same for every way the rows can stand, and each technician a vehicle still names has it', () => {
    const ofVan = [null, 't1', 't2', 't_gone'], ofTech = [null, 'v1', 'v2'];
    let emptied = 0;
    for (const a of ofTech) for (const b of ofTech) for (const c of ofVan) for (const d of ofVan) {
        const techs = [tech('t1', a), tech('t2', b)], vehicles = [van('v2', d), van('v1', c)], was = JSON.stringify(vehicles);
        const now = settledPairs(vehicles, techs), said = JSON.stringify([a, b, c, d]);
        assert.deepEqual(pairs(techs, now), pairs(techs, vehicles), said);
        for (const v of now) assert.ok(!v.assignedTechId || techIdsOf(v, now, techs).includes(v.assignedTechId), `REGRESSION: ${v.id} names one who has another, or shares none of it: ${said}`);
        assert.equal(JSON.stringify(vehicles), was, 'the list it was given is left as it was');
        emptied += now.filter((v, i) => v !== vehicles[i]).length;
    }
    assert.equal(emptied, 106);
    assert.deepEqual([settledPairs(null, null), settledPairs([van('v1', 't1')], null)], [[], [van('v1', 't1')]], 'the technicians not read: nothing is known to be off');
});

test('VP8 a plan\'s price, hours and discount are compared as numbers: one passed through is no change, one changed is', () => {
    const from = { id: 'p1', name: 'Gold', price: '1200.00', includedHours: '4.50', discountPercent: '10.00' };
    assert.deepEqual(techChanges({ ...from, price: 1200, includedHours: 4.5, discountPercent: 10 }, from), { id: 'p1' },
        'REGRESSION: a field only passed through was sent, and put an old price back');
    assert.deepEqual(techChanges({ ...from, price: 1300, includedHours: 5, discountPercent: 0 }, from), { id: 'p1', price: 1300, includedHours: 5, discountPercent: 0 });
    assert.deepEqual(techChanges({ ...from, price: null, discountPercent: '' }, from), { id: 'p1', price: null, discountPercent: '' }, 'cleared is a change');
    assert.deepEqual(techChanges({ id: 'p1', price: 0 }, { id: 'p1', price: null }), { id: 'p1', price: 0 }, 'free is not "no price"');
});

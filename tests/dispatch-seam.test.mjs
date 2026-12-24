// tests/dispatch-seam.test.mjs
//
// The Jobs editor over the server it is saved by (state §0.445; the batch plan's step 102). Its Save, the one sender
// (src/utils/jobSend.js) and dispatch-jobs.mjs's edit each have a suite of their own, over a stand-in of the others: what one
// calls an address "seen" and the other reads it as is asked here, the mounted tab sending to the real handler. Only the
// database is a stand-in (tests/helpers/dispatchStore.mjs), kept from one request to the next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A, call, lost, CUS, LOC } from './helpers/dispatchStore.mjs';
import { editing, pickJob, saveJob, discard, fourOf, statusOf, row, answered } from './helpers/dispatchTab.mjs';
import { seenIn, sameAppointment, sameCrew, sameUnits } from '../src/utils/jobChanges.js';

const JOB = (id, title, more = {}) => ({ ...A, ...row(id, title, more) });
const BARN = LOC('l1', 'c1', { name: '1 Barn Rd', address: '1 Barn Rd', city: 'Waco', state: 'TX', zip: '76701', gateCode: '4411' });
const FAR = LOC('l9', 'c9', { address: '9 Other', city: 'Reno' });
const at = (l) => [l.address, l.city, l.state || '', l.zip || ''];

// The tab over the handler. `db`: the rows as they stand, a landed save's kept. `through`: what the network makes of an answer;
// `reaches`: whether a request, by its count, gets there at all.
const over = async (title, jobs, { places = [BARN], through = (r) => r, reaches = () => true } = {}) => {
    const db = { dispatch_customers: [CUS('c1', 'Acme'), CUS('c9', 'Zed')], dispatch_service_locations: places, dispatch_jobs: jobs };
    const st = { db, wrote: [], sent: [] };
    const answer = async (path, init, { sent }) => {
        st.sent = sent;
        if (init.method !== 'PUT') return undefined;
        if (!reaches(st.sent.length)) return cut();
        const { body } = init, id = body.id, now = () => db.dispatch_jobs.find((j) => j.id === id);
        // The job as the save saw it, which the store does not read off the statement: tests/integration/job-office.itest.mjs does.
        const { seen = {} } = seenIn(body), j = now();
        const moved = (seen.status !== undefined && j.status !== seen.status) || (seen.appointment && !sameAppointment(j, seen.appointment))
            || (seen.crew && !sameCrew(j, seen.crew)) || (seen.units && !sameUnits(j, { assignedEquipmentIds: seen.units }));
        const r = await call('dispatch-jobs', { method: 'PUT', qs: { id }, body }, { tables: db,
            update: (op) => (moved && op.table === 'dispatch_jobs' ? [] : undefined),
            execute: (op) => { if (moved && /exists \(select 1 from "dispatch_jobs"/.test(op.sql().text) && !/not exists/.test(op.sql().text)) lost('22012'); } });
        if (r.status < 400) for (const o of r.ops) {
            if (o.kind === 'insert' && o.table === 'dispatch_service_locations') db[o.table] = [...db[o.table], ...[].concat(o.given)];
            if (o.kind === 'update') { const set = Object.fromEntries(Object.entries(o.given).filter(([, v]) => !v?.queryChunks)), of = o.table === 'dispatch_jobs' ? id : r.body.location?.id;
                db[o.table] = db[o.table].map((x) => (x.id === of ? { ...x, ...set } : x)); }
        }
        st.wrote.push([r.status, ...r.wrote.filter((w) => !w.endsWith('audit_log'))]);
        return through(answered(r.status, r.body), st.wrote.length);
    };
    Object.assign(st, await editing(title, { jobs, locations: places, customers: db.dispatch_customers, answer }), { db });
    st.stands = (id) => { const j = db.dispatch_jobs.find((x) => x.id === id), l = db.dispatch_service_locations.find((x) => x.id === j.locationId); return [j.title, ...(l ? at(l) : ['none'])]; };
    return st;
};
const cut = () => new TypeError('Failed to fetch');   // landed, its answer lost
const type = (s, four) => ['Street', 'City *', 'State', 'Zip'].forEach((l, i) => s.type(s.field(l), four[i]));
const OAK = ['3 Oak St', 'Hico', 'TX', ''];

test('SM1 — an address two jobs share, corrected on one: that job alone goes there, saved with its other changes in one request; pressed again nothing is sent; cleared, it has none — RUN', async () => {
    const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1' }), JOB('j2', 'Chiller', { locationId: 'l1' })]), { s } = st;
    s.type(s.field('Title *'), 'Boiler 2'); type(s, OAK); await saveJob(st);
    assert.equal(statusOf(s), 'Saved');
    assert.deepEqual([st.stands('j1'), st.stands('j2')], [['Boiler 2', ...OAK], ['Chiller', ...at(BARN)]], 'REGRESSION: another job moved with it');
    await saveJob(st);
    assert.deepEqual([statusOf(s), st.sent.length], ['No changes to save.', 1], 'REGRESSION: the form is not what was stored');
    // Its own alone now: another street is put on the same row.
    type(s, ['4 Oak St', 'Hico', 'TX', '76457']); await saveJob(st);
    assert.deepEqual([statusOf(s), st.stands('j1'), st.db.dispatch_service_locations.length], ['Saved', ['Boiler 2', '4 Oak St', 'Hico', 'TX', '76457'], 2]);
    type(s, ['', '', '', '']); await saveJob(st);
    assert.deepEqual([statusOf(s), st.stands('j1'), fourOf(s)], ['Saved', ['Boiler 2', 'none'], ['', '', '', '']]);
    await pickJob(st, 'Chiller');
    assert.deepEqual(fourOf(s), at(BARN));
});

test('SM2 — a job left on another customer’s address: shown as none, given one of its own by a Save, and drawn by its customer when cleared — never refused for an address the form cannot show — RUN', async () => {
    const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l9' })], { places: [FAR] }), { s } = st;
    assert.deepEqual(fourOf(s), ['', '', '', '']);
    type(s, OAK); await saveJob(st);
    assert.equal(statusOf(s), 'Saved', 'REGRESSION: "This job’s address changed", for ever');
    assert.deepEqual([st.stands('j1'), at(st.db.dispatch_service_locations[0])], [['Boiler', ...OAK], at(FAR)]);
});

test('SM3 — a Save that landed with its answer lost, then another: never "it changed" by their own press, the later change stored — with an address, without one, and one that cleared it — RUN', async () => {
    const lostFirst = (r, n) => (n === 1 ? cut() : r);
    for (const [how, first, stood] of [['typed', (s) => type(s, OAK), OAK], ['cleared', (s) => type(s, ['', '', '', '']), ['none']], ['untouched', () => {}, at(BARN)]]) {
        const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1', status: 'scheduled', scheduledDate: '2026-12-28' })], { through: lostFirst }), { s } = st;
        s.type(s.field('Status'), 'unscheduled'); first(s); await saveJob(st);
        assert.match(statusOf(s), /may have been saved/, how);
        s.type(s.field('Title *'), 'Boiler 2'); await saveJob(st);
        assert.deepEqual([statusOf(s), st.stands('j1'), st.db.dispatch_jobs[0].status], ['Saved', ['Boiler 2', ...stood], 'unscheduled'], `REGRESSION: ${how}: refused by their own press`);
    }
    // …and one whose answer came unreadable: sent again with the next Save, which writes nothing of it.
    const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1' }), JOB('j2', 'Chiller')], { through: (r, n) => (n === 1 ? answered(200, new Error('cut')) : r) }), { s } = st;
    type(s, OAK); await saveJob(st);
    s.type(s.field('Title *'), 'Boiler 2'); await saveJob(st);
    assert.deepEqual([statusOf(s), st.stands('j1'), st.wrote.at(-1)], ['Saved', ['Boiler 2', ...OAK], [200, 'update dispatch_jobs']]);
    await pickJob(st, 'Chiller'); await pickJob(st, 'Boiler 2');
    assert.deepEqual(fourOf(s), OAK, 'REGRESSION: the list never told where the job goes');
});

test('SM4 — another member’s address and another member’s time: refused in words, theirs shown where the member typed none, the typed kept; pressed again knowing, it lands — RUN', async () => {
    const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1', status: 'scheduled', scheduledDate: '2026-12-28' })]), { s } = st;
    st.db.dispatch_service_locations = [{ ...BARN, address: '1 Barn Lane' }];   // put right by another member since
    type(s, OAK); await saveJob(st);
    assert.equal(statusOf(s), 'This job’s address changed since this screen loaded it. Nothing was saved.');
    assert.deepEqual([fourOf(s), st.stands('j1')], [OAK, ['Boiler', '1 Barn Lane', 'Waco', 'TX', '76701']]);
    await saveJob(st);
    assert.deepEqual([statusOf(s), st.stands('j1')], ['Saved', ['Boiler', ...OAK]]);
    const b = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1', status: 'scheduled', scheduledDate: '2026-12-28' })]);
    b.db.dispatch_jobs = [{ ...b.db.dispatch_jobs[0], scheduledDate: '2026-12-30', locationId: null }];
    b.s.type(b.s.field('Status'), 'unscheduled'); b.s.type(b.s.field('Scheduled date'), '2026-12-29'); await saveJob(b);
    assert.match(statusOf(b.s), /^This job’s time changed since this screen loaded it\. Nothing was saved\./);
    assert.deepEqual(fourOf(b.s), ['', '', '', ''], 'REGRESSION: an address another member took off is still shown');
});

test('SM5 — a Save whose answer was lost, then everything put back as it was: it goes back, whether that Save landed or not, and the next Save sends its own change alone — RUN', async () => {
    const four = at(BARN);
    for (const landed of [true, false]) {
        const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1', status: 'scheduled', scheduledDate: '2026-12-28' })], { through: (r, n) => (landed && n === 1 ? cut() : r), reaches: (n) => landed || n > 1 }), { s } = st;
        const fill = (title, date, status, where) => { s.type(s.field('Title *'), title); s.type(s.field('Scheduled date'), date); s.type(s.field('Status'), status); type(s, where); };
        fill('WRONG', '2027-01-05', 'unscheduled', ['9 Wrong', 'Hico', 'TX', '']); await saveJob(st);
        assert.match(statusOf(s), /may have been saved/);
        fill('Boiler', '2026-12-28', 'scheduled', four); await saveJob(st);
        const { scheduledDate, status } = st.db.dispatch_jobs[0];
        assert.deepEqual([statusOf(s), st.stands('j1'), scheduledDate, status], ['Saved', ['Boiler', ...four], '2026-12-28', 'scheduled'], `REGRESSION: "No changes to save." over what the lost Save left (landed: ${landed})`);
        assert.deepEqual([s.field('Title *').props.value, fourOf(s), st.typed.current], ['Boiler', four, false]);
        s.type(s.field('Description'), 'Gate code'); await saveJob(st);
        assert.deepEqual(st.sent.at(-1)[2], { id: 'j1', description: 'Gate code' });
    }
    // A title alone, which names nothing it saw; with another field typed too.
    for (const more of ['', 'Gate code']) {
        const st = await over('Boiler', [JOB('j1', 'Boiler')], { through: (r, n) => (n === 1 ? cut() : r) }), { s } = st;
        s.type(s.field('Title *'), 'WRONG'); await saveJob(st);
        s.type(s.field('Title *'), 'Boiler'); s.type(s.field('Description'), more); await saveJob(st);
        assert.deepEqual([statusOf(s), st.stands('j1')[0], s.field('Title *').props.value], ['Saved', 'Boiler', 'Boiler'], 'REGRESSION: the lost title stays');
    }
    // An address cleared, and put back.
    const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1' })], { through: (r, n) => (n === 1 ? cut() : r) });
    type(st.s, ['', '', '', '']); await saveJob(st);
    type(st.s, four); await saveJob(st);
    assert.deepEqual([statusOf(st.s), st.stands('j1')], ['Saved', ['Boiler', ...four]]);
});

test('SM6 — what is put back while a Save is out is still to be sent when it lands, its answer read or not; the job opened anew meanwhile shows as it was stored — RUN', async () => {
    const four = at(BARN), wrong = ['9 Wrong', 'Hico', 'TX', ''];
    for (const answerOf of [(r) => r, () => answered(200, new Error('cut'))]) {
        let land;
        const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1' }), JOB('j2', 'Chiller')], { through: (r, n) => (n === 1 ? new Promise((go) => { land = () => go(answerOf(r)); }) : r) }), { s } = st;
        s.type(s.field('Title *'), 'WRONG'); type(s, wrong); await saveJob(st);
        s.type(s.field('Title *'), 'Boiler'); type(s, four); land(); await s.turns(10);
        assert.deepEqual([statusOf(s), s.field('Title *').props.value, fourOf(s), st.typed.current], ['Saved', 'Boiler', four, true], 'REGRESSION: written over by the Save it was put back from');
        await saveJob(st);
        assert.deepEqual([statusOf(s), st.stands('j1'), st.typed.current], ['Saved', ['Boiler', ...four], false]);
    }
    let land;
    const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1' }), JOB('j2', 'Chiller')], { through: (r, n) => (n === 1 ? new Promise((go) => { land = () => go(r); }) : r) }), { s } = st;
    s.type(s.field('Title *'), 'Boiler 2'); type(s, OAK); await saveJob(st);
    await pickJob(st, 'Chiller'); await discard(st); await pickJob(st, 'Boiler');
    land(); await s.turns(10);
    assert.deepEqual([s.field('Title *').props.value, fourOf(s), st.typed.current], ['Boiler 2', OAK, false], 'REGRESSION: what the list held then, taken for something typed');
});

test('SM7 — a Save that goes twice: an address taken off by one lost press and put back by a second is put back by the next, and a job on an address the form was never told is shown on it, its answer read or not — RUN', async () => {
    const four = at(BARN);
    const st = await over('Boiler', [JOB('j1', 'Boiler', { locationId: 'l1' })], { through: (r, n) => (n < 3 ? cut() : r) }), { s } = st;
    s.type(s.field('Title *'), 'Boiler 2'); type(s, ['', '', '', '']); await saveJob(st);   // landed
    type(s, four); await saveJob(st);   // refused, that lost too: the job holds the title it sent by the first
    await saveJob(st);
    assert.deepEqual([statusOf(s), st.stands('j1'), fourOf(s)], ['Saved', ['Boiler 2', ...four], four], 'REGRESSION: "Saved", and the address put back is gone');
    // Typed with no ZIP, the one on file with its ZIP taken, that answer lost: the second request names no address.
    for (const last of [(r) => r, () => answered(200, new Error('cut'))]) {
        const b = await over('Boiler', [JOB('j1', 'Boiler'), JOB('j2', 'Chiller')], { through: (r, n) => (n === 1 ? cut() : r.ok ? last(r) : r) });
        type(b.s, [...four.slice(0, 3), '']); await saveJob(b);
        b.s.type(b.s.field('Title *'), 'Boiler 2'); await saveJob(b);
        assert.deepEqual([statusOf(b.s), b.stands('j1'), b.sent.at(-1)[2]], ['Saved', ['Boiler 2', ...four], { id: 'j1', title: 'Boiler 2' }]);
        assert.deepEqual([fourOf(b.s), b.typed.current], [four, false], 'REGRESSION: the form keeps what was typed over what the refusal said the job has');
        const sent = b.sent.length; await saveJob(b);
        assert.deepEqual([statusOf(b.s), b.sent.length], ['No changes to save.', sent], 'REGRESSION: the address sent once more over nothing');
        await pickJob(b, 'Chiller'); await pickJob(b, 'Boiler 2');
        assert.deepEqual(fourOf(b.s), four);
    }
});

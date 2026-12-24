// tests/dispatch-board.test.mjs — the dispatch board, the queue and New Job, mounted and pressed (state §0.444; the batch
// plan's steps 100 and 101). Each case draws the whole Dispatch tab over a fake server that keeps the jobs it is sent, on
// Tuesday 15 September 2026: what a drop on each place of the week does, whose hours are counted, who may be scheduled, and
// what a New Job sends.
import test, { mock, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { open, answered, tech, row, at, ANN, BOB, CAL, DAY, WEEK, goTo, pickJob, editing, saveJob, fourOf, statusOf, banner, discard } from './helpers/dispatchTab.mjs';
import { sentOf } from '../src/utils/jobChanges.js';

before(() => mock.timers.enable({ apis: ['Date'], now: new Date(2026, 8, 15, 10).getTime() }));
after(() => mock.timers.reset());

const starts = (s, words) => (n) => s.textOf(n).startsWith(words);

// ── The week board's drops ──────────────────────────────────────────────────────────────────────────────────────────

const DATES = ['2026-09-13', '2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18', '2026-09-19'];
/** The week's places: a card, and each place a drop lands on, as drawn. */
const week = (st) => {
    const { s } = st, drops = (test) => s.one((n) => n.type === 'div' && n.props.onDrop && test(n), 'place');
    const rowOf = (name) => s.one((n) => n.type === 'div' && n.children.length === 8 && n.children[0].props?.onDrop && s.textOf(n.children[0]).startsWith(name), `row ${name}`);
    const places = {
        cell: (name, date) => rowOf(name).children[1 + DATES.indexOf(date)],
        tech: (name) => rowOf(name).children[0],
        header: (date) => s.one((n) => n.type === 'div' && n.props.onDrop && new RegExp(`^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) ${Number(date.slice(-2))}$`, 'i').test(s.textOf(n)), `header ${date}`),
        space: (date) => drops((n) => n.props['data-day-space'] === date),
        needs: () => rowOf('Needs a crew').children[0],
    };
    const card = (name, title) => s.all((n) => n.props.draggable && s.textOf(n).startsWith(title), [rowOf(name)])[0];
    const drag = (place) => ({ preventDefault() {}, dataTransfer: { setData() {} } });
    const drop = async (name, title, place, ...where) => {
        card(name, title).props.onDragStart(drag()); s.settle();
        places[place](...where).props.onDragOver(drag()); s.settle();
        const lit = s.all((n) => n.props.style?.outline?.startsWith?.('2px dashed')).length;
        places[place](...where).props.onDrop(drag()); s.settle();
        await s.turns(8);
        return lit;
    };
    return { ...places, card, drop, rowOf };
};
const bodies = (st) => st.sent.map(([, , b]) => sentOf(b));

test('DB1 a drop on a technician\'s name hands the job over on its own day; on a day\'s header or the space under the rows it moves the day and keeps the crew — one place lit at a time', async () => {
    const fresh = () => open({ jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1', 't3'])], techs: [ANN, BOB, CAL] });
    const byName = await fresh();
    assert.equal(await week(byName).drop('Ann Lee', 'Boiler', 'tech', 'Bob Ray'), 1);
    assert.deepEqual(bodies(byName), [{ assignedTechId: 't2', coTechIds: ['t3'] }], byName.s.text().slice(0, 500));
    assert.ok(week(byName).card('Bob Ray', 'Boiler') && !week(byName).card('Ann Lee', 'Boiler'), 'the board shows it on the other row');
    const oneCell = await fresh();
    assert.equal(await week(oneCell).drop('Ann Lee', 'Boiler', 'cell', 'Bob Ray', '2026-09-16'), 1, 'one day of a row lit, not the row');
    assert.deepEqual(bodies(oneCell), [{ scheduledDate: '2026-09-16', assignedTechId: 't2', coTechIds: ['t3'] }]);
    for (const place of ['header', 'space']) {
        const st = await fresh();
        assert.equal(await week(st).drop('Cal Fox', 'Boiler', place, '2026-09-17'), 1);
        assert.deepEqual(bodies(st), [{ scheduledDate: '2026-09-17' }], `REGRESSION: a drop on the ${place} did not move the day`);
        assert.deepEqual([st.jobs[0].assignedTechId, st.jobs[0].coTechIds, st.jobs[0].scheduledStart], ['t1', ['t3'], '09:00']);
    }
    // The whole crew is asked on the new day: Cal is off on the Thursday.
    const off = await open({ jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1', 't3'])], techs: [ANN, { ...CAL, workingHours: { tue: DAY() } }] });
    await week(off).drop('Ann Lee', 'Boiler', 'header', '2026-09-17');
    assert.deepEqual(off.sent, []);
    assert.ok(off.s.text().includes('Cal Fox is not rostered on Thursday.'), off.s.text().slice(0, 600));
});

test('DB2 "Needs a crew" is drawn with nothing on it; a drop there asks first, naming the job, the crew and the time — Cancel sends nothing, a yes takes the crew off as a Release does', async () => {
    const st = await open({ jobs: [at('j1', 'Boiler', '2026-09-15', '09:30', ['t1', 't2'])] });
    assert.match(st.s.text(), /Needs a crew 0 job ?s/, 'REGRESSION: nowhere to drop a job whose crew comes off');
    assert.ok(st.s.text().includes('onto “Needs a crew” to take its crew off'), 'the hint says so');
    await week(st).drop('Ann Lee', 'Boiler', 'needs');
    assert.deepEqual([st.sent, st.asked.length], [[], 1], 'nothing is sent before the answer — Cancel is no answer');
    const { words, go, danger, labels } = st.asked[0];
    for (const said of ['Boiler', 'Ann Lee, Bob Ray', 'It is no longer booked for Tue, Sep 15 at 9:30 AM; that start stays as its preferred time.']) assert.ok(words.includes(said), `${said}: ${words}`);
    assert.deepEqual([danger, labels], [true, { confirm: 'Take the crew off' }]);
    await go(); await st.s.turns(8);
    assert.deepEqual(st.sent[0][2], { id: 'j1', status: 'unscheduled', assignedTechId: null, coTechIds: [], fromStatus: 'scheduled',
        fromAppointment: { scheduledDate: '2026-09-15', scheduledStart: '09:30', scheduledEnd: '11:00', timeSlot: 'exact', durationMinutes: 120 }, fromCrew: { assignedTechId: 't1', coTechIds: ['t2'] }, fromUnits: [] });
    assert.equal(st.jobs[0].scheduledStart, '09:30', 'the start it said stays');
    assert.deepEqual([st.sent.length, st.audit.map((a) => a.slice(0, 3))], [1, [['dispatch.crew.release', 'dispatch_job', 'j1']]]);
    assert.ok(st.audit[0][4].includes('Ann Lee, Bob Ray'), 'the Audit log names who came off');
    assert.ok(week(st).card('Needs a crew', 'Boiler') && /Needs a crew 1 job(?! ?s)/.test(st.s.text()), st.s.text().slice(0, 900));
    // On a day of that row: that day too.
    const moved = await open({ jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'])] });
    await week(moved).drop('Ann Lee', 'Boiler', 'cell', 'Needs a crew', '2026-09-18');
    await moved.asked[0].go(); await moved.s.turns(8);
    assert.deepEqual([moved.jobs[0].scheduledDate, moved.jobs[0].assignedTechId, moved.jobs[0].status], ['2026-09-18', null, 'unscheduled']);
    // Its units go with its crew: none is asked for on the new day, where another job holds the only one, and none is reserved there.
    const units = await open({ jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'], { equipmentIds: ['Tester'], assignedEquipmentIds: ['u1'] }), at('j2', 'Drain', '2026-09-18', '09:00', ['t2'], { equipmentIds: ['Tester'], assignedEquipmentIds: ['u1'] })],
        answer: (path) => (path === 'dispatch-equipment' ? { equipment: [{ id: 'u1', name: 'Tester 1', category: 'Tester', status: 'available' }] } : undefined) });
    await week(units).drop('Ann Lee', 'Boiler', 'cell', 'Needs a crew', '2026-09-18');
    assert.equal(units.asked.length, 1, 'REGRESSION: a crew kept on a job for a unit it gives up');
    await units.asked[0].go(); await units.s.turns(8);
    assert.deepEqual([units.sent[0][2].assignedEquipmentIds, units.jobs[0].scheduledDate], [[], '2026-09-18']);
    assert.ok(!/Reserved:/.test(units.s.text()), 'nor said to be reserved');
});

test('DB3 taking the crew off: a refusal is said and nothing moves; an answer that proves nothing is kept as sent and said as maybe; a job moved since is redrawn as stored', async () => {
    const run = async (answer) => {
        const st = await open({ jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'])], answer: (path, init) => (init.method === 'PUT' ? answer() : undefined) });
        await week(st).drop('Ann Lee', 'Boiler', 'needs');
        await st.asked[0].go(); await st.s.turns(8);
        return { st, text: st.s.text(), on: (name) => !!week(st).card(name, 'Boiler') };
    };
    const no = await run(() => answered(403, { error: 'Forbidden' }));
    assert.deepEqual([no.on('Ann Lee'), no.on('Needs a crew'), no.st.audit], [true, false, []]);
    assert.ok(no.text.includes('Your role cannot reschedule jobs.'));
    const maybe = await run(() => new TypeError('Failed to fetch'));
    assert.deepEqual([maybe.on('Ann Lee'), maybe.on('Needs a crew'), maybe.st.audit], [false, true, []], maybe.text.slice(0, 700));
    assert.match(maybe.text, /may have been moved/);
    // It gave up its time with its crew, on this screen too: given to Bob next, it is held with none.
    await week(maybe.st).drop('Needs a crew', 'Boiler', 'tech', 'Bob Ray');
    assert.deepEqual(bodies(maybe.st)[1], { assignedTechId: 't2', coTechIds: [] });
    assert.match(maybe.st.s.text(), /Boiler TBD/, 'REGRESSION: drawn at the time it gave up');
    const stale = await run(() => answered(409, { error: 'This job’s crew changed since this screen loaded it. Nothing was saved.', code: 'stale', job: at('j1', 'Boiler', '2026-09-16', '13:00', ['t2']) }));
    assert.deepEqual([stale.on('Ann Lee'), stale.on('Bob Ray')], [false, true]);
    assert.ok(stale.text.includes('Boiler: This job’s crew changed'), stale.text.slice(0, 500));
});

test('DB4 a job under way or done is not dragged; no one on leave is given one; a done job is no clash', async () => {
    const st = await open({ jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'], { status: 'en_route' }), at('j2', 'Chiller', '2026-09-15', '13:00', ['t1']), at('j3', 'Old one', '2026-09-15', '13:00', ['t2'], { status: 'cancelled' })],
        techs: [ANN, BOB, { ...CAL, status: 'on_leave' }] });
    await week(st).drop('Ann Lee', 'Boiler', 'needs');
    assert.deepEqual([st.asked, st.sent], [[], []]);
    assert.ok(st.s.text().includes('This job is en route — change it from Jobs.'));
    await week(st).drop('Ann Lee', 'Chiller', 'tech', 'Cal Fox');
    assert.ok(st.s.text().includes('Cal Fox is on leave.') && st.sent.length === 0, st.s.text().slice(0, 400));
    await week(st).drop('Ann Lee', 'Chiller', 'tech', 'Bob Ray');
    assert.equal(st.jobs[1].assignedTechId, 't2', 'REGRESSION: a cancelled job still held their time');
});

// ── Hours, counts and cards ─────────────────────────────────────────────────────────────────────────────────────────

const barOf = (st, name) => st.s.textOf(week(st).tech(name)).replace(name, '').replace(/ /g, '');
test('DB5 a technician\'s hours are of the week drawn, counted from every job as it now stands — a job moved, taken off or hidden by a filter', async () => {
    const st = await open({ jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'], { needSkills: ['sk'] }), at('j2', 'Chiller', '2026-09-16', '09:00', ['t1']), at('j3', 'Later', '2026-09-22', '09:00', ['t1']), at('j4', 'Off', '2026-09-17', '09:00', ['t1'], { status: 'cancelled' })],
        techs: [{ ...ANN, skills: ['sk'] }, { ...BOB, skills: ['sk'] }], settings: { dispatchSkills: [{ id: 'sk', name: 'Gas' }] } });
    assert.deepEqual([barOf(st, 'Ann Lee'), barOf(st, 'Bob Ray')], ['4/45hrs', '0/45hrs']);
    await week(st).drop('Ann Lee', 'Boiler', 'tech', 'Bob Ray');
    assert.deepEqual([barOf(st, 'Ann Lee'), barOf(st, 'Bob Ray')], ['2/45hrs', '2/45hrs'], 'REGRESSION: the hours of the load, not of the board');
    // The skill filter leaves Boiler alone on the board; Ann's week still holds Chiller.
    const { s } = st;
    s.one((n) => n.type === 'span' && s.textOf(n) === 'All skills▾').props.onClick({ stopPropagation() {}, currentTarget: { getBoundingClientRect: () => ({ left: 0, bottom: 0 }) } }); s.settle();
    s.press(s.all((n) => n.props.onClick && s.textOf(n) === 'Gas').at(-1));
    assert.ok(!week(st).card('Ann Lee', 'Chiller'), 'the filter is on');
    assert.equal(barOf(st, 'Ann Lee'), '2/45hrs', 'REGRESSION: the hours of what the filter left');
    // Next week: its own.
    s.press(s.button('›'));
    assert.equal(barOf(st, 'Ann Lee'), '2/45hrs');
    s.press(s.button('›'));
    assert.equal(barOf(st, 'Ann Lee'), '0/45hrs', 'REGRESSION: this week\'s hours on every week');
});

test('DB6 one job with a date and no crew is one job on the day board: one card, one in the count, one urgent; one at midnight has a start', async () => {
    const st = await open({ range: 'today', jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', [], { priority: 'emergency' }), at('j2', 'Midnight', '2026-09-15', '00:00', ['t1']), row('j3', 'Done', { status: 'completed' })] });
    const text = st.s.text();
    assert.equal(text.split('Boiler').length - 1, 1, `REGRESSION: listed twice: ${text.slice(0, 1200)}`);
    assert.match(text, /1 urgent unassigned/);
    assert.ok(!/2 urgent/.test(text) && !text.includes('Done'), 'a completed job is not to schedule');
});

test('DB7 every card draws the job\'s title and names its customer — under it, or in the hover', async () => {
    const jobs = [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1']), row('j2', 'Chiller')];
    const day = await open({ range: 'today', jobs }), text = day.s.text();
    for (const [a, b] of [['Boiler', 'Acme'], ['Chiller', 'Acme']]) assert.ok(text.indexOf(b, text.indexOf(a)) > text.indexOf(a) && text.includes(a), text.slice(0, 900));
    const wk = await open({ jobs });
    assert.equal(week(wk).card('Ann Lee', 'Boiler').props.title, 'Boiler · Acme');
    assert.match(wk.s.textOf(week(wk).card('Ann Lee', 'Boiler')), /^Boiler 9a · 2 ?h · Acme$/);
    const month = await open({ range: 'month', jobs });
    assert.equal(month.s.one((n) => n.props.title === 'Boiler · Acme' && month.s.textOf(n) === 'Boiler', 'card').type, 'div');
    const queue = await open({ view: 'queue', jobs });
    assert.match(queue.s.text(), /Chiller \$0\.0k Acme/);
});

test('DB8 the overbooking count is the jobs that overlap; the header counts the technicians who can work', async () => {
    const st = await open({ range: 'today', techs: [ANN, { ...BOB, status: 'on_leave' }, { ...CAL, status: 'inactive' }],
        jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1']), at('j2', 'Chiller', '2026-09-15', '10:00', ['t1']), at('j3', 'Third', '2026-09-15', '10:00', ['t1'], { status: 'cancelled' })] });
    assert.match(st.s.text(), /2 jobs overbooked/);
    assert.match(st.s.text(), /1 tech available/);
});

// ── Schedule now ────────────────────────────────────────────────────────────────────────────────────────────────────

const HELD = (crew, more = {}) => row('j1', 'Boiler', { assignedTechId: crew[0], coTechIds: crew.slice(1), scheduledDate: '2026-09-15', scheduledStart: '09:00', ...more });
const scheduleNow = async (st) => { st.s.press(st.s.button('Schedule now')); await st.s.turns(8); };

test('DB9 Schedule now judges a held technician too: one booked that hour, on leave or off is asked about by name, and what was accepted is what the Audit log names', async () => {
    const booked = await open({ view: 'queue', jobs: [HELD(['t1', 't2']), at('j9', 'Other', '2026-09-15', '08:00', ['t2'])] });
    await scheduleNow(booked);
    assert.deepEqual(booked.sent, [], 'REGRESSION: a held technician booked that hour was scheduled over, unasked');
    assert.match(booked.s.text(), /Bob Ray does not meet the requirements for this job:/);
    assert.ok(!/Ann Lee does not meet/.test(booked.s.text()));
    booked.s.press(booked.s.button('Override and assign')); await booked.s.turns(8);
    assert.deepEqual([booked.jobs[0].status, booked.jobs[0].assignedTechId, booked.jobs[0].coTechIds], ['scheduled', 't1', ['t2']]);
    assert.equal(booked.audit[0][0], 'dispatch.schedule.override');
    assert.match(booked.audit[0][4], /OVERRIDE: Bob Ray: [^|]*Double-booked[^|]*$/);
    // Cancel: nothing sent, the crew kept.
    const away = await open({ view: 'queue', jobs: [HELD(['t1', 't2'])], techs: [ANN, { ...BOB, status: 'on_leave' }] });
    await scheduleNow(away);
    assert.match(away.s.text(), /On leave/);
    away.s.press(away.s.all((n) => n.type === 'button' && away.s.textOf(n) === 'Cancel').at(-1));
    assert.deepEqual([away.sent, away.audit], [[], []]);
    const off = await open({ view: 'queue', jobs: [HELD(['t1'])], blocks: [{ id: 'b1', techId: 't1', blockType: 'pto', startDate: '2026-09-15', endDate: '2026-09-15', allDay: true }], settings: { dispatchBlockTypes: [{ id: 'pto', label: 'PTO' }] } });
    await scheduleNow(off);
    assert.deepEqual(off.sent, []); assert.match(off.s.text(), /Off ·/);
    // One in no list at all: named, and the press stops there — no Override answers for them.
    const gone = await open({ view: 'queue', jobs: [HELD(['t1', 't_gone'])] });
    await scheduleNow(gone);
    assert.deepEqual(gone.sent, [], 'REGRESSION: scheduled with a technician this org no longer has');
    assert.match(gone.s.text(), /A technician \(not in your technicians\) is on this job’s crew\. Take the crew off and choose again\./);
});

test('DB10 an override accepted for one start is asked again for another; one accepted is not asked twice', async () => {
    const st = await open({ view: 'queue', jobs: [row('j1', 'Boiler', { scheduledDate: '2026-09-15', scheduledStart: '09:00', minLicense: 'Senior' })], techs: [ANN], settings: { dispatchLicenses: ['Tech', 'Senior'] } });
    st.s.press(st.s.button('Override')); st.s.press(st.s.button('Override and assign'));
    await scheduleNow(st);
    assert.equal(st.jobs[0].status, 'scheduled', 'accepted for this day and start: not asked again');
    assert.match(st.audit[0][4], /OVERRIDE: Ann Lee: /);
    const later = await open({ view: 'queue', jobs: [row('j1', 'Boiler', { scheduledDate: '2026-09-15', scheduledStart: '09:00', minLicense: 'Senior' })], techs: [ANN], settings: { dispatchLicenses: ['Tech', 'Senior'] } });
    later.s.press(later.s.button('Override')); later.s.press(later.s.button('Override and assign'));
    later.s.type(later.s.all((n) => n.type === 'input' && n.props.type === 'date')[0], '2026-09-16');
    await scheduleNow(later);
    assert.deepEqual(later.sent, [], 'REGRESSION: accepted for Tuesday, scheduled on Wednesday unasked');
    assert.match(later.s.text(), /Ann Lee does not meet the requirements/);
});

test('DB11 the queue under a filter says so and clears it; no technician left says the filter, not "No techs configured"; hours and clashes still count every job', async () => {
    const st = await open({ jobs: [HELD(['t2']), row('j2', 'Chiller', { needSkills: ['sk'] })], techs: [ANN, BOB], settings: { dispatchSkills: [{ id: 'sk', name: 'Gas' }] } });
    const { s } = st;
    s.one((n) => n.type === 'span' && s.textOf(n) === 'All skills▾').props.onClick({ stopPropagation() {}, currentTarget: { getBoundingClientRect: () => ({ left: 0, bottom: 0 }) } }); s.settle();
    s.press(s.all((n) => n.props.onClick && s.textOf(n) === 'Gas').at(-1));
    s.press(s.one((n) => n.type === 'button' && s.textOf(n).startsWith('Queue')));
    assert.match(s.text(), /Filtered: Gas · Clear/, s.text().slice(0, 900));
    assert.match(s.text(), /No technician matches the filter: Gas\./);
    assert.ok(!s.text().includes('No techs configured'));
    s.press(s.button('Clear'));
    assert.ok(!s.text().includes('Filtered:') && s.text().includes('Boiler'), 'cleared where it is said');
});

test('DB11b Clear keeps the job on screen, its crew being chosen and its answer still out — none of it goes to the job the whole list starts with', async () => {
    const picked = async (held) => {
        let answerIt;
        const st = await open({ jobs: [row('j0', 'Plain first'), row('j1', 'Gas job', { needSkills: ['sk'] })], techs: [{ ...ANN, skills: ['sk'] }, BOB], settings: { dispatchSkills: [{ id: 'sk', name: 'Gas' }] },
            answer: (path, init) => (init.method === 'PUT' && held ? new Promise((r) => { answerIt = r; }).then(() => undefined) : undefined) });
        const { s } = st;
        s.one((n) => n.type === 'span' && s.textOf(n) === 'All skills▾').props.onClick({ stopPropagation() {}, currentTarget: { getBoundingClientRect: () => ({ left: 0, bottom: 0 }) } }); s.settle();
        s.press(s.all((n) => n.props.onClick && s.textOf(n) === 'Gas').at(-1));
        s.press(s.one((n) => n.type === 'button' && s.textOf(n).startsWith('Queue')));
        s.press(s.button('Override')); s.press(s.button('Override and assign'));
        const hold = async () => { s.press(s.button('Wait for group schedule')); await s.turns(8); };
        if (held) await hold();
        s.press(s.button('Clear'));
        assert.ok(!s.text().includes('Filtered:'));
        if (held) { answerIt(); await s.turns(8); assert.ok(!s.all((n) => n.type === 'button' && s.textOf(n) === 'Wait for group schedule').length, 'REGRESSION: the crew just held is offered for the next job'); } else await hold();
        assert.deepEqual(st.sent.map(([, , b]) => [b.id, b.assignedTechId]), [['j1', 't1']], 'REGRESSION: one job\'s crew put on another, or dropped');
    };
    await picked(false); await picked(true);
});

test('DB12 Day impact is the day chosen, by name, and asks for one when none is', async () => {
    const jobs = [row('j1', 'Boiler'), at('j2', 'Tuesday job', '2026-09-15', '09:00', ['t1']), at('j3', 'Wednesday job', '2026-09-16', '13:00', ['t1'])];
    const none = await open({ view: 'queue', jobs, techs: [ANN] });
    assert.match(none.s.text(), /Day Impact Choose a date to see who is busy that day\./);
    const dated = await open({ view: 'queue', jobs: [{ ...jobs[0], scheduledDate: '2026-09-16' }, jobs[1], jobs[2]], techs: [ANN] });
    assert.match(dated.s.text(), /Day Impact · Wed, Sep 16/);
    const bars = dated.s.all((n) => n.type === 'div' && n.props.style?.position === 'absolute' && /%$/.test(String(n.props.style.left)) && n.props.style.width).length;
    assert.equal(bars, 1, 'REGRESSION: every day\'s jobs drawn on one');
});

// ── Mass-schedule ───────────────────────────────────────────────────────────────────────────────────────────────────

const plan = (st) => { st.s.press(st.s.all((n) => n.type === 'button' && /Mass-schedule/.test(st.s.textOf(n)))[0]); return st.s.text(); };
test('DB13 Mass-schedule reads who is busy off every job, never what a filter hid; what it places fills the hours it reads next', async () => {
    const settings = { dispatchSkills: [{ id: 'sk', name: 'Gas' }] };
    // One day of Ann's shift is one hour longer than the hidden job: nothing fits beside it.
    const st = await open({ settings, techs: [{ ...ANN, skills: ['sk'], workingHours: { wed: DAY('08:00', '11:00') } }],
        jobs: [row('j1', 'Boiler', { needSkills: ['sk'] }), at('j2', 'Hidden', '2026-09-16', '08:00', ['t1'])] });
    const { s } = st;
    s.one((n) => n.type === 'span' && s.textOf(n) === 'All skills▾').props.onClick({ stopPropagation() {}, currentTarget: { getBoundingClientRect: () => ({ left: 0, bottom: 0 }) } }); s.settle();
    s.press(s.all((n) => n.props.onClick && s.textOf(n) === 'Gas').at(-1));
    assert.match(plan(st), /No technician free in this window/, 'REGRESSION: planned over a job the filter hid');
    // Two jobs, one 3-hour shift: the second has nowhere to go.
    const two = await open({ techs: [{ ...ANN, workingHours: { wed: DAY('08:00', '11:00') } }], jobs: [row('j1', 'Boiler'), row('j2', 'Chiller')] });
    assert.match(plan(two), /No technician free in this window/);
});

test('DB14 Mass-schedule names a held member it cannot place, and a job dated outside the days — never planned without them', async () => {
    const run = async (job, techs = [ANN, BOB], blocks = []) => plan(await open({ jobs: [job], techs, blocks }));
    assert.match(await run(HELD(['t1', 't_gone'], { scheduledDate: '2026-09-17' })), /Held crew: a held technician is no longer in your list/);
    assert.match(await run(HELD(['t1', 't2'], { scheduledDate: '2026-09-17' }), [ANN, { ...BOB, status: 'inactive' }]), /Held crew: Bob Ray is inactive/);
    assert.match(await run(HELD(['t1', 't2'], { scheduledDate: '2026-09-17' }), [ANN, BOB], [{ id: 'b1', techId: 't2', blockType: 'pto', startDate: '2026-09-17', endDate: '2026-09-17', allDay: true }]), /Held crew: Bob Ray off that day/);
    assert.match(await run(row('j1', 'Boiler', { scheduledDate: '2026-10-30' })), /Dated 2026-10-30 — outside these days/);
});

test('DB14b a job under way with its crew is not to schedule, whatever start it holds: Mass-schedule never puts it back to Scheduled; one with no crew still needs one', async () => {
    for (const status of ['en_route', 'on_site', 'paused']) {
        const st = await open({ jobs: [row('j1', 'Boiler', { status, scheduledDate: '2026-09-17', assignedTechId: 't1' })], techs: [ANN] });
        assert.ok(!/Schedule 1 job/.test(plan(st)), `REGRESSION: a job ${status} offered to schedule`);
        assert.deepEqual(st.sent, []);
    }
    const bare = await open({ jobs: [row('j1', 'Boiler', { status: 'on_site', scheduledDate: '2026-09-15' })], techs: [ANN] });
    assert.ok(week(bare).card('Needs a crew', 'Boiler'));
});

// ── Time off, shifts and customers ──────────────────────────────────────────────────────────────────────────────────

test('DB15 time off over a completed job sends nothing for it; one under way is named and stays; only work not begun goes back', async () => {
    const run = async (jobs) => {
        const st = await open({ view: 'schedule', techs: [ANN], jobs, settings: { dispatchBlockTypes: [{ id: 'pto', label: 'PTO' }] },
            answer: (path, init) => (path.startsWith('dispatch-schedule-blocks') && init.method === 'POST' ? { block: init.body } : undefined) });
        const { s } = st;
        s.press(s.one((n) => n.type === 'div' && n.children.length === 8 && s.textOf(n.children[0]).startsWith('Ann Lee')).children[3]);
        s.press(s.all((n) => n.type === 'button' && /^Save/.test(s.textOf(n))).at(-1)); await s.turns(8);
        return st;
    };
    const done = await run([at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'], { status: 'completed' })]);
    assert.deepEqual(done.sent.map(([m, p]) => [m, p.split('?')[0]]), [['POST', 'dispatch-schedule-blocks']], `REGRESSION: a completed job asked about or sent: ${done.s.text().slice(-600)}`);
    const st = await run([at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'], { status: 'on_site' }), at('j2', 'Chiller', '2026-09-15', '13:00', ['t1'])]);
    assert.match(st.s.text(), /committed to 1 job during/);
    assert.match(st.s.text(), /Boiler — still in progress; not returned to the queue\./);
    st.s.press(st.s.button('Accept & re-crew')); await st.s.turns(12);
    assert.deepEqual(st.sent.filter(([m]) => m === 'PUT').map(([, , b]) => b.id), ['j2']);
});

test('DB16 a shift saved in Work schedules is the board\'s at once', async () => {
    const st = await open({ view: 'schedule', techs: [ANN], jobs: [HELD(['t1'])], answer: (path, init) => (path.startsWith('dispatch-technicians') && init.method === 'PUT' ? { technician: { ...ANN, workingHours: { mon: DAY() } } } : undefined) });
    const { s } = st;
    s.press(s.one((n) => n.type === 'span' && s.textOf(n) === 'Edit shift pattern'));
    s.press(s.all((n) => n.type === 'button' && /^Save/.test(s.textOf(n))).at(-1)); await s.turns(8);
    s.press(s.one((n) => n.type === 'button' && s.textOf(n).startsWith('Queue')));
    assert.match(s.text(), /Not rostered on Tue/, 'REGRESSION: the builder read the old shift until a reload');
    s.press(s.one((n) => n.type === 'button' && s.textOf(n) === 'Job Board'));
    assert.equal(barOf(st, 'Ann Lee'), '2/9hrs', 'their hours stand, against the new shift');
});

test('DB16b a customer renamed in Customers is renamed on the cards of their jobs, at once', async () => {
    const st = await open({ view: 'customers', jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'])], answer: (path, init) => (path.startsWith('dispatch-customers') && init.method === 'PUT' ? { customer: { id: 'c1', name: init.body.name } } : undefined) });
    const { s } = st;
    s.press(s.button('Edit details')); s.type(s.field('Name *'), 'Acme North'); s.press(s.button('Save changes')); await s.turns(8);
    assert.equal(st.sent[0][2].name, 'Acme North');
    s.press(s.one((n) => n.type === 'button' && s.textOf(n) === 'Job Board'));
    assert.equal(week(st).card('Ann Lee', 'Boiler').props.title, 'Boiler · Acme North', 'REGRESSION: the old name until a reload');
});

// ── New Job ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const NORTH = { id: 'c2', name: 'North Co', customerNumber: 'CUST-0002', accountId: 'a2', serviceAddress: '9 Hill', serviceCity: 'Waco', serviceState: 'TX', serviceZip: '76701', billingAddress: 'PO Box 1', billingCity: 'Austin' };
const LISTS = { customers: [{ id: 'c1', name: 'Acme', customerNumber: 'CUST-0001' }, NORTH], accounts: [{ id: 'a2', name: 'North Co' }, { id: 'a3', name: 'Zed Air', address: '4 Pine', city: 'Reno', state: 'NV', zip: '89501' }] };
/** A server that stores a New Job whole, and answers a create of an id it holds with the job it holds. `ways`: how each create
 * in turn is met — 'lost' (stored, no answer), 'unread' (stored, an answer that is no JSON), a refusal, or stored and told. */
const jobServer = ({ ways = [], ask = { hold: null }, ...given } = {}) => {
    const asks = [];
    let made = 0;
    const answer = async (path, init, st) => {
        if (path.startsWith('dispatch-jobs?dealCustomers=')) { asks.push(path.split('=')[1]); return typeof ask === 'function' ? ask() : ask; }
        if (init.method !== 'POST' || path !== 'dispatch-jobs') return undefined;
        const b = init.body, held = st.jobs.find((j) => j.id === b.id);
        if (held) return answered(409, { error: 'That job id is already in use.', code: 'idInUse', job: held, customer: held.is, location: held.where });
        const way = ways.shift();
        if (way && typeof way === 'object') return way;
        if (typeof way === 'function') { const own = await way(st, b); if (own) return own; }
        const { newCustomer: n, newLocation: l, ...sent } = b;
        const is = n ? { id: `dcust_${++made}`, name: n.name, accountId: n.accountId ?? null, customerNumber: 'CUST-0009' } : [...LISTS.customers, ...st.jobs.map((j) => j.is)].find((c) => c?.id === b.customerId);
        const where = l ? { id: `dloc_${b.id}`, customerId: is.id, ...l } : null;
        const job = { ...row(b.id, b.title), ...sent, customerId: is.id, locationId: where?.id ?? null, jobNumber: `JOB-${st.jobs.length + 1}` };
        st.jobs.push(Object.defineProperties(job, { is: { value: is }, where: { value: where } }));
        if (way === 'lost') return new TypeError('Failed to fetch');
        return answered(201, way === 'unread' ? new SyntaxError('no JSON') : { job, customer: is, location: where, customerCreated: !!n });
    };
    return open({ view: 'queue', ...LISTS, answer, ...given }).then((st) => Object.assign(st, { asks }));
};
const box = (s) => s.one((n) => n.type === 'input' && n.props.role === 'combobox', 'Customer');
const typeName = (s, words) => s.type(box(s), words);
const pickRow = (s, words) => { box(s).props.onFocus(); s.settle(); const r = s.all((n) => n.props.onMouseDown && n.type === 'div' && s.textOf(n).startsWith(words) && !s.textOf(n).includes('more —')); assert.equal(r.length, 1, `${r.length} rows of ${words}: ${s.text().slice(-1500)}`); r[0].props.onMouseDown({ preventDefault() {} }); s.settle(); };
const titleOf = (s, words) => s.type(s.field('Job Title *'), words);
const create = async (st) => { st.s.press(st.s.button('Create Job')); await st.s.turns(8); };
const isOpen = (s) => s.all((n) => n.type === 'button' && s.textOf(n) === 'Create Job').length === 1;
const fill = (st, name, title) => { st.s.press(st.s.button('+ New job')); typeName(st.s, name); titleOf(st.s, title); };
const PLAIN = { trade: null, jobType: null, priority: 'normal', status: 'unscheduled', durationMinutes: 120, crewSize: 1, minLicense: null, needSkills: [], scheduledDate: null, opportunityId: null, equipmentIds: [], requiredVehicleType: null, servicePlanId: null, planDueDate: null };

test('DB17 a New Job is one request, whoever its customer is and with an address; the job drawn is the one stored, its customer in the list', async () => {
    const pressed = async (fillIn) => {
        const st = await jobServer();
        st.s.press(st.s.button('+ New job')); fillIn(st.s); titleOf(st.s, 'Fix boiler');
        await create(st);
        assert.deepEqual(st.sent.map(([m, p]) => [m, p]), [['POST', 'dispatch-jobs']], 'REGRESSION: a customer or an address was made on its own');
        assert.ok(!isOpen(st.s), st.s.text().slice(-600));
        assert.match(st.sent[0][2].id, /^djob_/);
        const { id: _id, title, ...rest } = st.sent[0][2];
        assert.equal(title, 'Fix boiler');
        for (const [k, v] of Object.entries(PLAIN)) { assert.deepEqual(rest[k], v, k); delete rest[k]; }
        return [rest, st];
    };
    assert.deepEqual((await pressed((s) => { typeName(s, 'North'); pickRow(s, 'North Co'); }))[0], { customerId: 'c2', accountId: 'a2' }, 'picked');
    assert.deepEqual((await pressed((s) => typeName(s, 'acme')))[0], { customerId: 'c1', accountId: null }, 'typed in full: that customer');
    assert.deepEqual((await pressed((s) => typeName(s, 'zed air')))[0], { newCustomer: { name: 'Zed Air' } }, 'an account typed in full, in its own spelling');
    const [body, st] = await pressed((s) => { typeName(s, 'New Co'); s.type(s.field('Job Address'), '1 Elm'); s.type(s.field('City *'), 'Troy'); });
    assert.deepEqual(body, { newCustomer: { name: 'New Co' }, newLocation: { address: '1 Elm', city: 'Troy', state: null, zip: null } });
    const { s } = st;
    assert.match(s.text(), /Fix boiler/);
    s.press(s.one((n) => n.type === 'button' && s.textOf(n) === 'Customers')); await s.turns(6);
    assert.match(s.text(), /New Co/, 'REGRESSION: the customer made with the job is not in the list');
    const [picked] = await pressed((s2) => { typeName(s2, 'Zed'); pickRow(s2, 'Zed Air'); });
    assert.deepEqual(picked, { newCustomer: { name: 'Zed Air', accountId: 'a3' }, newLocation: { address: '4 Pine', city: 'Reno', state: 'NV', zip: '89501' } }, 'a CRM account picked goes by its id');
    // Stored otherwise than typed: the board and Jobs hold the stored one.
    const other = await jobServer({ ways: [(st2, b) => { const job = { ...row(b.id, 'Fix the boiler'), jobNumber: 'JOB-7' }; st2.jobs.push(job); return answered(201, { job, customer: LISTS.customers[0], location: null, customerCreated: false }); }] });
    fill(other, 'Acme', 'fix the boiler ');
    await create(other);
    assert.match(other.s.text(), /Fix the boiler/, 'REGRESSION: the card is built from the form');
    other.s.press(other.s.one((n) => n.type === 'button' && other.s.textOf(n) === 'Jobs')); await other.s.turns(6);
    assert.match(other.s.text(), /Fix the boiler Acme · unscheduled/, 'REGRESSION: a new job is not in Jobs until a reload');
    // An answer that is no JSON: the job as sent, on the board and in Jobs.
    const unread = await jobServer({ ways: ['unread'] });
    fill(unread, 'New Co', 'Fix pump');
    await create(unread);
    assert.ok(!isOpen(unread.s));
    assert.match(unread.s.text(), /Fix pump/);
    unread.s.press(unread.s.one((n) => n.type === 'button' && unread.s.textOf(n) === 'Jobs')); await unread.s.turns(6);
    assert.match(unread.s.text(), /Fix pump/, 'REGRESSION: a job made under an unreadable answer is not in Jobs');
});

test('DB18 a title corrected after a lost answer is the same job, one stored: what was not saved is named, its record a press away', async () => {
    const st = await jobServer({ ways: ['lost'] }), { s } = st;
    fill(st, 'New Co', 'Fix boiler');
    await create(st);
    assert.match(s.text(), /The job may have been created/, s.text().slice(-500));
    assert.ok(isOpen(s));
    titleOf(s, 'Fix the boiler'); s.type(s.field('Crew Size'), '2');
    await create(st);
    const [one, two] = st.sent.map(([, , b]) => b);
    assert.equal(two.id, one.id, 'REGRESSION: a second job, a second customer');
    assert.equal(st.jobs.length, 1);
    assert.ok(!isOpen(s));
    assert.match(s.text(), /The job was already created by an earlier press\. Not saved: title, crew size — open it to change them\./);
    assert.match(s.text(), /New Co/);
    s.press(s.button('Open job')); await s.turns(6);
    assert.match(s.text(), /JOB-1/);
    // Pressed again just as it was: it stands as sent, nothing said.
    const same = await jobServer({ ways: ['lost'] });
    fill(same, 'New Co', 'Fix boiler');
    await create(same); await create(same);
    assert.equal(same.sent[1][2].id, same.sent[0][2].id);
    assert.ok(!isOpen(same.s) && !/already created/.test(same.s.text()));
    // The next New Job is a job of its own.
    fill(same, 'New Co', 'Fix boiler'); await create(same);
    assert.notEqual(same.sent[2][2].id, same.sent[0][2].id);
    assert.equal(same.jobs.length, 2);
    // For a customer picked before and after, too: the same words are another job once the first landed.
    const known = await jobServer({ ways: ['lost'] });
    fill(known, 'Acme', 'Fix boiler'); await create(known); await create(known);
    fill(known, 'Acme', 'Fix boiler'); await create(known);
    assert.deepEqual([known.jobs.length, new Set(known.sent.map(([, , b]) => b.id)).size], [2, 2], 'REGRESSION: the second of two alike is answered as the first');
});

test('DB18b closed over a press that may have landed, the same job filled in again is that job; another is its own; a refusal of the first press gives the id up, one after a lost answer does not', async () => {
    const shut = (st) => { st.s.press(st.s.button('Cancel')); st.asked.at(-1)?.go(); st.s.settle(); assert.ok(!isOpen(st.s)); };
    const st = await jobServer({ ways: ['lost'] });
    fill(st, 'New Co', 'Fix boiler'); await create(st); shut(st);
    fill(st, 'Acme', 'Other work'); await create(st);
    fill(st, 'New Co', 'Fix boiler'); await create(st);
    const ids = st.sent.map(([, , b]) => b.id);
    assert.notEqual(ids[1], ids[0]);
    assert.equal(ids[2], ids[0], 'REGRESSION: the form filled in again made the job twice');
    assert.equal(st.jobs.length, 2);
    const no = () => answered(400, { error: 'title must be text.', field: 'title' });
    const first = await jobServer({ ways: [no()] });
    fill(first, 'New Co', 'Fix boiler'); await create(first);
    assert.match(first.s.text(), /title must be text\./);
    assert.ok(isOpen(first.s) && first.jobs.length === 0 && !/JOB-/.test(first.s.text()), 'refused: nothing listed');
    await create(first);
    assert.notEqual(first.sent[1][2].id, first.sent[0][2].id);
    const later = await jobServer({ ways: [answered(502, new SyntaxError('a page')), no()] });
    fill(later, 'New Co', 'Fix boiler'); await create(later);
    assert.match(later.s.text(), /may have been created/);
    await create(later); await create(later);
    assert.equal(new Set(later.sent.map(([, , b]) => b.id)).size, 1, 'REGRESSION: a 401 on the second press and the third made a second job');
});

test('DB18c after a lost answer only what this form changed is "Not saved" — never what another member, or the server, changed since', async () => {
    const said = (st) => /The job was already created[^.]*\.(?: Not saved: [^.]*\.)?/.exec(st.s.text())?.[0] ?? '';
    // Another member scheduled it since: shown as stored, nothing of this press lost.
    const moved = await jobServer({ ways: ['lost'] });
    fill(moved, 'New Co', 'Fix boiler'); await create(moved);
    Object.assign(moved.jobs[0], { status: 'scheduled', scheduledDate: '2026-09-18', scheduledStart: '09:00', assignedTechId: 't1' });
    await create(moved);
    assert.equal(said(moved), 'The job was already created by an earlier press — shown as stored.', 'REGRESSION: told to undo another member\'s work');
    // Its title alone, still to schedule: a change of theirs all the same.
    const named = await jobServer({ ways: ['lost'] });
    fill(named, 'New Co', 'Fix boiler'); await create(named);
    named.jobs[0].title = 'Fix the big boiler';
    await create(named);
    assert.equal(said(named), 'The job was already created by an earlier press — shown as stored.', 'REGRESSION: the job drawn is not the one sent, and nothing says why');
    // A won deal's own, left off by the server.
    const OPPS = [{ id: 'o1', stage: 'Closed Won', opportunityName: 'Boiler deal', account: 'North Co', accountId: 'a2' }];
    const left = await jobServer({ opportunities: OPPS, ask: { hold: null, deal: { customer: NORTH, makes: null, refusal: null } }, ways: [answered(404, { error: 'gone', field: 'opportunityId' }), 'lost'] });
    left.s.press(left.s.one((n) => n.type === 'button' && /Create job/i.test(left.s.textOf(n)))); await left.s.turns(6);
    titleOf(left.s, 'Fix pump'); await create(left); await create(left);
    assert.equal(left.jobs.length, 1);
    assert.ok(!isOpen(left.s) && !/Not saved/.test(said(left)), said(left));
    // A customer the server read by its name, in its own spelling.
    const spelt = await jobServer({ ways: [(st, b) => { const is = { id: 'c8', name: 'Delta Corp.', accountId: null }; st.jobs.push(Object.defineProperties({ ...row(b.id, b.title), customerId: 'c8' }, { is: { value: is }, where: { value: null } })); return answered(502, new SyntaxError('a page')); }] });
    fill(spelt, 'delta corp', 'Fix boiler'); await create(spelt); await create(spelt);
    assert.ok(!isOpen(spelt.s) && !/Not saved/.test(said(spelt)), said(spelt));
    // Its title corrected between two lost answers: the job holds the first, and the correction was never saved.
    const twice = await jobServer({ ways: ['lost'] });
    let cut = 0; const real = globalThis.fetch;
    fill(twice, 'New Co', 'Fix boiler'); await create(twice);
    globalThis.fetch = async (url, init = {}) => { if (init.method === 'POST' && !cut++) throw new TypeError('Failed to fetch'); return real(url, init); };
    titleOf(twice.s, 'Fix the boiler'); await create(twice); await create(twice);
    assert.match(said(twice), /Not saved: title — open it to change them\./, 'REGRESSION: a correction lost, unsaid');
});

test('DB19 a link the server says is gone is left off where it was copied, and said where it was picked; a hold the server answers is the field\'s', async () => {
    const OPPS = [{ id: 'o1', stage: 'Closed Won', opportunityName: 'Boiler deal', account: 'North Co', accountId: 'a2' }];
    const gone = (field) => answered(404, { error: 'That link names nothing here.', field });
    const acct = await jobServer({ ways: [gone('accountId')] });
    acct.s.press(acct.s.button('+ New job')); typeName(acct.s, 'North'); pickRow(acct.s, 'North Co'); titleOf(acct.s, 'Fix boiler');
    await create(acct);
    assert.deepEqual(acct.sent.map(([, , b]) => b.accountId ?? null), ['a2', null]);
    assert.equal(acct.sent[1][2].id, acct.sent[0][2].id);
    assert.ok(!isOpen(acct.s));
    const deal = await jobServer({ opportunities: OPPS, ways: [gone('opportunityId')] });
    fill(deal, 'Acme', 'Fix boiler');
    deal.s.type(deal.s.field('Linked Opportunity (optional)'), 'o1'); await deal.s.turns(4);
    assert.deepEqual(deal.asks, ['o1']);
    await create(deal);
    assert.equal(deal.sent.length, 1);
    assert.match(deal.s.text(), /That link names nothing here\./);
    assert.ok(isOpen(deal.s));
    // A won deal's own, gone since: saved without it. Under an answer that cannot be read the job stands as it was sent, on no deal.
    const copied = await jobServer({ opportunities: OPPS, ask: { hold: null, deal: { customer: NORTH, makes: null, refusal: null } }, ways: [gone('opportunityId'), 'unread'] });
    copied.s.press(copied.s.one((n) => n.type === 'button' && /Create job/i.test(copied.s.textOf(n)))); await copied.s.turns(6);
    titleOf(copied.s, 'Fix pump');
    await create(copied);
    assert.deepEqual(copied.sent.map(([, , b]) => b.opportunityId ?? null), ['o1', null]);
    assert.ok(!isOpen(copied.s) && /Fix pump/.test(copied.s.text()));
    assert.match(copied.s.text(), /Boiler deal/, 'REGRESSION: the job drawn claims a deal it was not saved with');
    const PICK = 'More than one dispatch customer stands for this deal — “North Co” (CUST-0002), “North West” (CUST-0005). Pick one of them for the job.';
    const held = await jobServer({ opportunities: OPPS, ways: [answered(409, { error: PICK, code: 'dealCustomers', customers: [NORTH, { id: 'c5', name: 'North West', customerNumber: 'CUST-0005', accountId: null }] })] });
    fill(held, 'New Co', 'Fix boiler');
    held.s.type(held.s.field('Linked Opportunity (optional)'), 'o1'); await held.s.turns(4);
    await create(held);
    assert.equal(held.s.text().split(PICK).length - 1, 2, 'under the field and under the form');
    pickRow(held.s, 'North West');   // made since the list loaded: the answer's own row
    await create(held);
    assert.equal(held.sent[1][2].customerId, 'c5');
});

test('DB20 the org switched while a New Job is out: the answer says and lists nothing, and no second request goes', async () => {
    let let1;
    const st = await jobServer({ ways: [() => new Promise((r) => { let1 = r; })] });
    st.s.press(st.s.button('+ New job')); typeName(st.s, 'North'); pickRow(st.s, 'North Co'); titleOf(st.s, 'Fix boiler');
    await create(st);
    st.org('org_b'); st.s.redraw(); await st.s.turns(6);
    let1(answered(404, { error: 'gone', field: 'accountId' }));   // a copied link's refusal: sent again without it, here
    await st.s.turns(8);
    assert.equal(st.sent.length, 1, 'REGRESSION: the next request would carry the other org\'s token');
    assert.ok(!/Fix boiler|gone/.test(st.s.text()));
});

test('DB21 a won deal\'s job shows whose it is, as the server answers, and Save says only that it is the deal\'s — until a name is typed or a record picked', async () => {
    const OPPS = [{ id: 'o1', stage: 'Closed Won', opportunityName: 'Boiler deal', account: 'north co. old text', accountId: 'a9' }];
    const bridge = async (ask, more = {}) => {
        const st = await jobServer({ opportunities: OPPS, ask, ...more });
        st.s.press(st.s.one((n) => n.type === 'button' && /Create job/i.test(st.s.textOf(n)), 'Create job')); await st.s.turns(6);
        return st;
    };
    const found = await bridge({ hold: null, deal: { customer: { id: 'c2', name: 'North Co', customerNumber: 'CUST-0002', accountId: 'a2' }, makes: null, refusal: null } });
    assert.equal(box(found.s).props.value, 'North Co', 'REGRESSION: the screen\'s own finding');
    assert.match(found.s.text(), /This deal's dispatch customer — “North Co” \(CUST-0002\)/);
    assert.equal(found.s.field('Job Address').props.value, '9 Hill', 'its service address');
    found.s.press(found.s.button('Cancel'));
    assert.ok(found.asked.length === 0 && !isOpen(found.s), 'REGRESSION: "Discard changes?" over a form nobody touched');
    found.s.press(found.s.one((n) => n.type === 'button' && /Create job/i.test(found.s.textOf(n)))); await found.s.turns(6);
    await create(found);
    assert.deepEqual(found.sent[0][2].newCustomer, { name: 'North Co', forDeal: true });
    assert.ok(!('customerId' in found.sent[0][2]) && found.sent[0][2].opportunityId === 'o1');
    const makes = await bridge({ hold: null, deal: { customer: null, makes: 'North Company', refusal: null } });
    assert.match(makes.s.text(), /A new dispatch customer “North Company” will be created on save/);
    typeName(makes.s, 'Someone Else');
    assert.ok(!/North Company/.test(makes.s.text()));
    await create(makes);
    assert.deepEqual(makes.sent[0][2].newCustomer, { name: 'Someone Else' });
    const picked = await bridge({ hold: null, deal: { customer: null, makes: 'North Company', refusal: null } });
    typeName(picked.s, 'Acme'); pickRow(picked.s, 'Acme');
    await create(picked);
    assert.equal(picked.sent[0][2].customerId, 'c1');
    // Two customers for it: said, both in the list though the screen holds one, and no Create.
    const two = [{ id: 'c2', name: 'North Co', customerNumber: 'CUST-0002', accountId: 'a9' }, { id: 'c6', name: 'North Too', customerNumber: 'CUST-0006', accountId: 'a9' }];
    const many = await bridge({ hold: { error: 'Pick one of them for the job.', code: 'dealCustomers', customers: two }, deal: { customer: null, makes: null, refusal: { error: 'More than one is linked. Pick the one you mean from the list.', customers: two } } });
    assert.match(many.s.text(), /More than one is linked\./);
    box(many.s).props.onFocus(); many.s.settle();
    assert.ok(!/\+ Create “/.test(many.s.text()));
    pickRow(many.s, 'North Too');
    await create(many);
    assert.equal(many.sent[0][2].customerId, 'c6');
    // The ask failed: said, and the server decides at Save.
    const failed = await bridge(() => answered(500, { error: 'down' }));
    assert.match(failed.s.text(), /could not be read — Save will ask again\./);
    await create(failed);
    assert.equal(failed.sent[0][2].newCustomer.forDeal, true);
});

test('DB21b a won deal\'s card draws a customer only where its account is here and one customer is linked to it', async () => {
    const OPPS = [{ id: 'o1', stage: 'Closed Won', opportunityName: 'Linked deal', account: 'old text', accountId: 'a2' }, { id: 'o2', stage: 'Closed Won', opportunityName: 'Named deal', account: 'Acme', accountId: 'a77' },
        { id: 'o3', stage: 'Closed Won', opportunityName: 'Twice deal', account: 'Zed Air', accountId: 'a3' }];
    const st = await jobServer({ opportunities: OPPS, customers: [{ id: 'c4', name: 'Zed East', accountId: 'a3' }, { id: 'c5', name: 'Zed West', accountId: 'a3' }, { id: 'c1', name: 'ACME INC', customerNumber: 'CUST-0001' }, NORTH, { id: 'c3', name: 'Acme', customerNumber: 'CUST-0003' }] });
    assert.match(st.s.text(), /North Co/);
    assert.ok(!/ACME INC|Zed East|Zed West/.test(st.s.text()), 'REGRESSION: one of two customers drawn as the deal\'s');
});

test('DB22 a plan visit\'s job goes to the customer\'s service address', async () => {
    const PLAN = { id: 'p1', name: 'Gold', intervalDays: 30, active: true };
    const st = await jobServer({ view: 'due', customers: [{ ...NORTH, address: 'never', servicePlanId: 'p1', planStartDate: '2026-01-15', serviceAgreement: 'gold' }], plans: [PLAN] });
    const { s } = st;
    s.press(s.one((n) => n.type === 'button' && /^Create visit$/.test(s.textOf(n)), 'Create visit'));
    assert.deepEqual(['Job Address', 'City *', 'State', 'Zip'].map((l) => s.field(l).props.value), ['9 Hill', 'Waco', 'TX', '76701']);
    await create(st);
    assert.deepEqual([st.sent[0][2].customerId, st.sent[0][2].servicePlanId, st.sent[0][2].newLocation.address], ['c2', 'p1', '9 Hill']);
});

// ── One Save, one address (state §0.445; the batch plan's step 102) ─────────────────────────────────────────────────

const BARN = { id: 'l1', customerId: 'c1', name: '1 Barn Rd', address: '1 Barn Rd', city: 'Waco', state: 'TX', zip: '76701' };
const BARN_AT = { address: '1 Barn Rd', city: 'Waco', state: 'TX', zip: '76701' };

test('DB23 a changed address goes with the job in the one request, naming the one it was seen at; an untouched one is never sent', async () => {
    const st = await editing('Boiler', { jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'], { locationId: 'l1' }), at('j2', 'Chiller', '2026-09-16', '09:00', ['t1'], { locationId: 'l1' })], locations: [BARN] });
    const { s } = st;
    assert.deepEqual(fourOf(s), ['1 Barn Rd', 'Waco', 'TX', '76701']);
    assert.ok(!s.text().includes('Changes this job only.'));
    s.type(s.field('Title *'), 'Boiler swap'); await saveJob(st);
    assert.deepEqual(st.sent, [['PUT', 'dispatch-jobs?id=j1', { id: 'j1', title: 'Boiler swap' }]], 'REGRESSION: an address nobody touched is written over');
    s.type(s.field('Street'), '2 Barn Rd'); s.type(s.field('Title *'), 'Boiler');
    assert.match(s.text(), /Changes this job only\./);
    assert.ok(!s.text().includes('Other jobs at the same location'));
    await saveJob(st);
    assert.deepEqual(st.sent.slice(1), [['PUT', 'dispatch-jobs?id=j1', { id: 'j1', title: 'Boiler', newLocation: { ...BARN_AT, address: '2 Barn Rd' }, fromAddress: BARN_AT }]], 'REGRESSION: two requests, or an address sent over whatever it is now');
    assert.equal(statusOf(s), 'Saved');
    assert.ok(!s.text().includes('Changes this job only.'), 'it is the job’s now');
});

test('DB24 what cannot be is refused before anything is sent: a city with no street, a street with no city, no hours, no crew — never one the job holds already', async () => {
    const st = await editing('Boiler', { jobs: [row('j1', 'Boiler', { crewSize: 0 }), row('j2', 'Chiller')] }), { s } = st;
    const refused = async (words) => { await saveJob(st); assert.equal(statusOf(s), words); assert.deepEqual(st.sent, [], words); };
    s.type(s.field('City *'), 'Waco'); await refused('Street address is required when a city, state or ZIP is entered.');
    s.type(s.field('Street'), '1 Elm'); s.type(s.field('City *'), ' '); await refused('City is required when an address is set.');
    s.type(s.field('Street'), '');
    for (const hrs of ['', '0', '-1']) { s.type(s.field('Duration (hrs)'), hrs); await refused('Duration must be more than 0.'); }
    s.type(s.field('Duration (hrs)'), '3');
    s.type(s.field('Crew size'), '-2'); await refused('Crew size must be 1 or more.');
    await pickJob(st, 'Chiller'); await discard(st); s.type(s.field('Crew size'), ''); await refused('Crew size must be 1 or more.');
    await pickJob(st, 'Boiler'); await discard(st); s.type(s.field('Duration (hrs)'), '3'); await saveJob(st);
    assert.deepEqual([statusOf(s), st.sent.map(([, , b]) => sentOf(b))], ['Saved', [{ durationMinutes: 180 }]], 'REGRESSION: a crew of 0 stored long ago stops every other edit');
    await saveJob(st);
    assert.deepEqual([statusOf(s), st.sent.length], ['No changes to save.', 1]);
});

test('DB25 the four cleared take the job off its address, and the form says where the visit goes then; none and none typed is no address sent', async () => {
    const st = await editing('Boiler', { jobs: [row('j1', 'Boiler', { locationId: 'l1' }), row('j2', 'Chiller')], locations: [BARN] }), { s } = st;
    for (const l of ['Street', 'City *', 'State', 'Zip']) s.type(s.field(l), '');
    assert.match(s.text(), /No address of its own — the visit goes to the customer’s service address\./);
    await saveJob(st);
    assert.deepEqual(st.sent.map(([, , b]) => b), [{ id: 'j1', locationId: null, fromAddress: BARN_AT }], 'REGRESSION: a cleared address was dropped, and "Saved" said');
    assert.equal(statusOf(s), 'Saved'); assert.deepEqual(fourOf(s), ['', '', '', '']);
    await pickJob(st, 'Chiller');
    assert.match(s.text(), /No address of its own — the visit goes to the customer’s service address\./);
    s.type(s.field('Title *'), 'Chiller 2'); await saveJob(st);
    assert.deepEqual(st.sent[1][2], { id: 'j2', title: 'Chiller 2' });
    s.type(s.field('Street'), '3 Oak'); s.type(s.field('City *'), 'Hico'); await saveJob(st);
    assert.deepEqual(st.sent[2][2], { id: 'j2', newLocation: { address: '3 Oak', city: 'Hico', state: '', zip: '' }, fromAddress: null });
});

test('DB26 an address the list lacks is said, never shown as none nor sent; one of another customer is not this job’s', async () => {
    const st = await editing('Boiler', { jobs: [row('j1', 'Boiler', { locationId: 'l_gone' }), row('j2', 'Chiller', { locationId: 'l9' })], locations: [BARN, { ...BARN, id: 'l9', customerId: 'c9', address: '9 Other' }] }), { s } = st;
    assert.match(s.text(), /The address couldn’t be read\. Reload to see it\./);
    assert.ok(!s.text().includes('No address of its own') && !s.all((n) => n.type === 'label' && s.textOf(n) === 'Street').length);
    s.type(s.field('Title *'), 'Boiler 2'); await saveJob(st);
    assert.deepEqual(st.sent.map(([, , b]) => b), [{ id: 'j1', title: 'Boiler 2' }]);
    await pickJob(st, 'Chiller');
    assert.deepEqual(fourOf(s), ['', '', '', ''], 'REGRESSION: another customer’s address shown as this job’s');
    s.type(s.field('Street'), '3 Oak'); s.type(s.field('City *'), 'Hico'); await saveJob(st);
    assert.equal(st.sent[1][2].fromAddress, null, 'seen with none of its own, as the server reads it (tests/job-office-put.test.mjs JO4)');
});

test('DB27 another job opened while a Save is out stays open as it is, and the answer is said on the banner by the job’s number; so is one after Jobs was left', async () => {
    let answerIt;
    const slow = { jobs: [row('j1', 'Boiler'), row('j2', 'Chiller')], answer: (path, init) => (init.method === 'PUT' ? new Promise((r) => { answerIt = r; }) : undefined) };
    const refusal = () => answered(400, { error: 'title must be text.', field: 'title' });
    for (const [how, words] of [[() => undefined, 'J1: Saved'], [refusal, 'J1: title must be text.'], [() => new TypeError('Failed to fetch'), 'J1: The job may have been saved']]) {
        const st = await editing('Boiler', slow), { s } = st;
        s.type(s.field('Title *'), 'Boiler 2'); s.press(s.button('Save changes')); await s.turns(2);
        await pickJob(st, 'Chiller'); await discard(st); s.type(s.field('Title *'), 'Chiller typed');
        answerIt(how()); await s.turns(10);
        assert.equal(s.field('Title *').props.value, 'Chiller typed', 'REGRESSION: the answer moved the form back, or filled it');
        assert.equal(statusOf(s), '', 'REGRESSION: one job’s words under another');
        assert.ok(banner(s).startsWith(words), `${words}: ${banner(s)}`);
        s.press(s.button('Open job')); await s.turns(4); await discard(st);
        assert.equal(s.field('Status').props.value, 'unscheduled'); assert.notEqual(s.field('Title *').props.value, 'Chiller typed');
    }
    const left = await editing('Boiler', slow);
    left.s.type(left.s.field('Title *'), 'Boiler 2'); left.s.press(left.s.button('Save changes')); await left.s.turns(2);
    await goTo(left, 'Queue'); await discard(left);
    answerIt(refusal()); await left.s.turns(10);
    assert.match(banner(left.s), /^J1: title must be text\./, 'REGRESSION: said to a form that has gone');
    // No answer of an org left behind.
    const org = await editing('Boiler', slow);
    org.s.type(org.s.field('Title *'), 'Boiler 2'); org.s.press(org.s.button('Save changes')); await org.s.turns(2);
    org.org('org_b'); org.s.settle(); await org.s.turns(8);
    answerIt(refusal()); await org.s.turns(10);
    assert.equal(banner(org.s), '');
});

test('DB28 a job moved since: a typed address stays and goes from the one it has now; an untouched one, and an untouched time, are taken as they stand', async () => {
    const now = { ...at('j1', 'Boiler', '2026-09-16', '13:00', ['t2'], { locationId: 'l2' }) }, there = { ...BARN, id: 'l2', address: '7 New', zip: null };
    let first = true;
    const given = { jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'], { locationId: 'l1' })], locations: [BARN],
        answer: (path, init, st) => { if (init.method !== 'PUT' || !first) return undefined; first = false; st.jobs[0] = now; st.locations.push(there); return answered(409, { error: 'This job’s address changed since this screen loaded it. Nothing was saved.', code: 'stale', job: now, location: there }); } };
    const st = await editing('Boiler', given), { s } = st;
    s.type(s.field('Street'), '2 Barn Rd'); await saveJob(st);
    assert.equal(statusOf(s), 'This job’s address changed since this screen loaded it. Nothing was saved.');
    assert.deepEqual([fourOf(s)[0], s.field('Scheduled date').props.value], ['2 Barn Rd', '2026-09-16']);
    await saveJob(st);
    assert.deepEqual(st.sent[1][2], { id: 'j1', newLocation: { ...BARN_AT, address: '2 Barn Rd' }, fromAddress: { address: '7 New', city: 'Waco', state: 'TX', zip: '' } }, 'made knowing');
    // Untouched, and typed while the answer was out.
    first = true;
    let let_;
    const other = await editing('Boiler', { ...given, answer: async (path, init, st2) => { if (init.method !== 'PUT') return undefined; await new Promise((r) => { let_ = r; }); return given.answer(path, init, st2); } });
    other.s.type(other.s.field('Title *'), 'Boiler 2'); other.s.press(other.s.button('Save changes')); await other.s.turns(2);
    other.s.type(other.s.field('Scheduled date'), '2026-09-30');
    let_(); await other.s.turns(10);
    assert.deepEqual([fourOf(other.s)[0], other.s.field('Title *').props.value, other.s.field('Scheduled date').props.value], ['7 New', 'Boiler 2', '2026-09-16']);
    assert.match(statusOf(other.s), /Nothing was saved\. Its time is shown as it is now — choose yours again\.$/, 'REGRESSION: a day typed while the answer was out was dropped unsaid');
});

test('DB29 a Save whose answer was lost, pressed again: their own change is not "someone else", what was typed since is saved, another member’s field stays', async () => {
    let lost = true;
    const st = await editing('Boiler', { jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1'], { locationId: 'l1' })], locations: [BARN], answer: (path, init, st2) => {
        if (init.method !== 'PUT') return undefined;
        const b = init.body, j = st2.jobs[0];
        if (lost) { lost = false; Object.assign(j, sentOf(b), { priority: 'emergency' }); st2.locations.push({ ...BARN, id: 'l2', ...b.newLocation }); j.locationId = 'l2'; return new TypeError('Failed to fetch'); }
        const where = st2.locations.find((l) => l.id === j.locationId);
        return b.fromAddress && b.fromAddress.address !== where.address ? answered(409, { error: 'This job’s address changed since this screen loaded it. Nothing was saved.', code: 'stale', job: { ...j }, location: where }) : undefined;
    } }), { s } = st;
    s.type(s.field('Street'), '2 Barn Rd'); s.type(s.field('Title *'), 'Boiler 2'); await saveJob(st);
    assert.match(statusOf(s), /^The job may have been saved/);
    s.type(s.field('Description'), 'Gate code'); await saveJob(st);
    assert.equal(statusOf(s), 'Saved', 'REGRESSION: told another member had changed the address — their own press');
    assert.deepEqual([st.sent.length, st.sent[2][2]], [3, { id: 'j1', description: 'Gate code' }]);
    assert.deepEqual([fourOf(s)[0], s.field('Priority').props.value, st.jobs[0].priority], ['2 Barn Rd', 'emergency', 'emergency']);
});

test('DB30 Mass-schedule asks from the job the plan was made on; one unit serves two days; a kind none is left of is not sent, and named', async () => {
    const TESTER = { id: 'u1', name: 'Tester 1', category: 'Tester', status: 'available' };
    const run = async (st) => { st.s.press(st.s.button(st.s.all((n) => n.type === 'button' && /^Schedule \d+ jobs?$/.test(st.s.textOf(n))).map((n) => st.s.textOf(n))[0])); await st.s.turns(16); };
    // Another press's answer lands under the open panel: the board has the job on its way now, the plan was made before that.
    const under = async (jobs, stored, given = {}) => {
        let answerIt;
        const st = await open({ view: 'queue', jobs, techs: [ANN, BOB], ...given, answer: (path, init) => (init.method === 'PUT' && !answerIt ? new Promise((r) => { answerIt = () => r({ job: stored }); }) : undefined) });
        await scheduleNow(st); plan(st); answerIt(); await st.s.turns(8);
        st.sent.splice(0); await run(st);
        return st;
    };
    const st = await under([HELD(['t1'], { scheduledDate: '2026-09-16' })], at('j1', 'Boiler', '2026-09-16', '09:00', ['t1'], { status: 'en_route' }));
    assert.deepEqual([st.sent.length, st.sent[0][2].fromStatus, st.sent[0][2].fromAppointment.scheduledStart], [1, 'unscheduled', '09:00'], 'REGRESSION: a job on its way put back to Scheduled, the server told it was seen so');
    // Ann alone, two hours a day: one job on each of two days, both needing the one tester.
    const day = (d) => ({ equipmentIds: ['Tester'], scheduledDate: d });
    const two = await open({ equipment: [TESTER], techs: [ANN], jobs: [row('j1', 'Boiler', day('2026-09-16')), row('j2', 'Chiller', day('2026-09-17'))] });
    plan(two); await run(two);
    assert.deepEqual(two.jobs.map((j) => [j.status, j.assignedEquipmentIds]), [['scheduled', ['u1']], ['scheduled', ['u1']]], 'REGRESSION: a unit used on one day was held for the week');
    // Both in one morning, a tester each: the second is given the one the first did not take.
    const both = await open({ equipment: [TESTER, { ...TESTER, id: 'u2', name: 'Tester 2' }], techs: [ANN, BOB], jobs: [row('j1', 'Boiler', { ...day('2026-09-16'), durationMinutes: 480 }), row('j2', 'Chiller', { ...day('2026-09-16'), durationMinutes: 480 })] });
    plan(both); await run(both);
    assert.deepEqual(both.jobs.map((j) => j.assignedEquipmentIds), [['u1'], ['u2']], 'REGRESSION: one tester booked to two jobs at once');
    // The one tester was taken meanwhile: nothing sent without it.
    const short = await under([row('j9', 'Other', { assignedTechId: 't2', scheduledDate: '2026-10-30', scheduledStart: '09:00' }), row('j1', 'Boiler', day('2026-09-16'))],
        at('j9', 'Other', '2026-09-16', '08:00', ['t2'], { equipmentIds: ['Tester'], assignedEquipmentIds: ['u1'] }), { equipment: [TESTER] });
    assert.deepEqual(short.sent, [], 'REGRESSION: scheduled without the equipment it needs');
    assert.match(short.s.text(), /1 failed — Boiler: Not scheduled — no Tester is free then\./);
});

test('DB31 a refused Hold says Not held, a Release Not released, a schedule Not scheduled — a press that may have landed says that alone', async () => {
    const say = async (press, answer) => {
        const st = await open({ view: 'queue', techs: [ANN], jobs: [press === 'Wait for group schedule' ? row('j1', 'Boiler') : HELD(['t1'])], answer: (path, init) => (init.method === 'PUT' ? answer() : undefined) }), { s } = st;
        if (press === 'Wait for group schedule') { s.press(s.button('Override')); s.press(s.button('Override and assign')); }
        s.press(s.button(press)); await s.turns(8);
        return s.all((n) => /^(Not |The job may|The held|The release)/.test(s.textOf(n))).map((n) => s.textOf(n)).at(-1);
    };
    const no = () => answered(400, { error: 'A level is not in your list.' });
    assert.equal(await say('Schedule now', no), 'Not scheduled — A level is not in your list.');
    assert.equal(await say('Wait for group schedule', no), 'Not held — A level is not in your list.', 'REGRESSION: a hold refused as "Not scheduled"');
    assert.equal(await say('Release crew', no), 'Not released — A level is not in your list.');
    assert.match(await say('Schedule now', () => new TypeError('Failed to fetch')), /^The job may have been scheduled/);
});

test('DB32 a card shows where the visit goes: the job’s own address, else its customer’s service address, else where they are billed', async () => {
    const C = [{ id: 'c1', name: 'Acme', serviceAddress: '9 Hill', serviceCity: 'Waco', billingAddress: 'PO Box 1', billingCity: 'Austin' }, { id: 'c2', name: 'Bare', billingAddress: 'PO Box 2', billingCity: 'Hico' }];
    const st = await open({ range: 'today', customers: C, locations: [{ ...BARN, city: 'Troy' }], jobs: [row('j1', 'Boiler', { locationId: 'l1' }), row('j2', 'Chiller'), row('j3', 'Drain', { customerId: 'c2' })] });
    for (const w of ['1 Barn Rd, Troy', '9 Hill, Waco', 'PO Box 2, Hico']) assert.ok(st.s.text().includes(w), `REGRESSION: no ${w}: ${st.s.text().slice(0, 900)}`);
    assert.ok(!st.s.text().includes('PO Box 1'));
    // One saved in Jobs is on the board at once.
    await goTo(st, 'Jobs'); await pickJob(st, 'Boiler'); st.s.type(st.s.field('Street'), '5 Elm'); await saveJob(st);
    await goTo(st, 'Job Board');
    assert.ok(st.s.text().includes('5 Elm, Troy') && !st.s.text().includes('1 Barn Rd'));
    // An address another member corrected, seen by a refusal: on every card it is on.
    const both = await open({ range: 'today', customers: C, locations: [BARN], jobs: [row('j1', 'Boiler', { locationId: 'l1' }), row('j2', 'Chiller', { locationId: 'l1' })],
        answer: (path, init, st2) => (init.method === 'PUT' ? answered(409, { error: 'x', code: 'stale', job: st2.jobs[0], location: { ...BARN, address: '1A Barn Rd' } }) : undefined) });
    await goTo(both, 'Jobs'); await pickJob(both, 'Boiler'); both.s.type(both.s.field('Street'), '5 Elm'); await saveJob(both);
    await goTo(both, 'Job Board'); await discard(both);
    assert.deepEqual([both.s.text().split('1A Barn Rd').length - 1, both.s.text().includes('1 Barn Rd')], [2, false]);
});

test('DB33 a board with no row to draw says why: the filter that matches no one, by name; no technicians yet', async () => {
    for (const range of ['week', 'today']) {
        const st = await open({ range, techs: [ANN], settings: { dispatchLicenses: ['Tech', 'Senior'] }, jobs: [row('j1', 'Boiler')] }), { s } = st;
        s.one((n) => n.type === 'span' && s.textOf(n) === 'All licenses▾').props.onClick({ stopPropagation() {}, currentTarget: { getBoundingClientRect: () => ({ left: 0, bottom: 0 }) } }); s.settle();
        s.press(s.all((n) => n.props.onClick && s.textOf(n) === 'Senior').at(-1));
        assert.match(s.text(), /No technician matches the filter: Senior\./, `REGRESSION: ${range}`);
        assert.ok(!s.text().includes('No technicians yet.'));
        const none = await open({ range, techs: [] });
        assert.match(none.s.text(), /No technicians yet\./, range);
    }
});

test('DB34 New Job: an address goes in whole or not at all, one with no street never; its city, state and ZIP show while any holds text', async () => {
    const accounts = [{ id: 'a3', name: 'Zed Air', address: '4 Pine', city: 'Reno', state: 'NV', zip: '89501' }, { id: 'a4', name: 'City Only', city: 'Reno' }];
    const four = (s) => ['Job Address', 'City *', 'State', 'Zip'].map((l) => { try { return s.field(l).props.value; } catch { return null; } });
    const st = await jobServer({ accounts }), { s } = st;
    s.press(s.button('+ New job')); typeName(s, 'City Only'); pickRow(s, 'City Only');
    assert.deepEqual(four(s), ['', null, null, null], 'REGRESSION: a city with no street, unseen');
    typeName(s, 'Zed'); pickRow(s, 'Zed Air');
    assert.deepEqual(four(s), ['4 Pine', 'Reno', 'NV', '89501']);
    s.type(s.field('Job Address'), '');
    assert.deepEqual(four(s), ['', 'Reno', 'NV', '89501'], 'REGRESSION: a city hidden and sent with nothing said');
    typeName(s, 'Zed'); pickRow(s, 'Zed Air');
    assert.deepEqual(four(s), ['', 'Reno', 'NV', '89501'], 'what is there stands');
    titleOf(s, 'Fix'); await create(st);
    assert.match(s.text(), /Street address is required when a city, state or ZIP is entered\./); assert.deepEqual(st.sent, []);
    // A customer’s job, from Customers: the same rule.
    const cust = await jobServer({ view: 'customers', customers: [{ id: 'c1', name: 'Acme', serviceCity: 'Waco', serviceZip: '76701' }] });
    cust.s.press(cust.s.button('Schedule job'));
    assert.deepEqual(four(cust.s), ['', null, null, null]);
});

test('DB35 a link that opens a job is taken once: Jobs opened again opens on none', async () => {
    const st = await open({ jobs: [at('j1', 'Boiler', '2026-09-15', '09:00', ['t1']), at('j2', 'Chiller', '2026-09-16', '09:00', ['t1'])] }), { s } = st;
    s.press(week(st).card('Ann Lee', 'Boiler')); await s.turns(4);
    assert.equal(s.field('Title *').props.value, 'Boiler');
    await goTo(st, 'Job Board'); await goTo(st, 'Jobs');
    assert.match(s.text(), /Select a job to edit\./, 'REGRESSION: the last link opened again');
    await goTo(st, 'Job Board'); s.press(week(st).card('Ann Lee', 'Boiler')); await s.turns(4);
    assert.equal(s.field('Title *').props.value, 'Boiler', 'the same link again opens it again');
});

test('DB36 an exact time is a start’s: with none it cannot be picked, and one stored so is drawn as it is', async () => {
    const st = await editing('Boiler', { jobs: [row('j1', 'Boiler', { timeSlot: 'exact' }), row('j2', 'Chiller', { timeSlot: 'morning' }), at('j3', 'Drain', '2026-09-15', '09:00', ['t1'])] }), { s } = st;
    const window = () => { const f = s.field('Time window'); return [f.props.value, !!f.props.disabled, f.children.filter((o) => o.props.value === 'exact').map((o) => !!o.props.disabled)]; };
    assert.deepEqual(window(), ['exact', false, [true]], 'REGRESSION: shown as any time');
    await pickJob(st, 'Chiller'); assert.deepEqual(window(), ['morning', false, [true]]);
    await pickJob(st, 'Drain'); assert.deepEqual(window(), ['exact', true, [false]]);
});

test('DB37 "copy address" on a customer fills the service address whole, or leaves it', async () => {
    const accounts = [{ id: 'a1', name: 'Acme', address: '4 Pine', city: 'Reno', state: 'NV', zip: '89501' }];
    const copied = async (service) => {
        const st = await open({ view: 'customers', accounts, customers: [{ id: 'c1', name: 'Acme', accountId: 'a1', ...service }] }), { s } = st;
        s.press(s.button('Edit details')); s.press(s.one((n) => n.type === 'span' && s.textOf(n) === 'copy address'));
        s.press(s.button('Save changes')); await s.turns(8);
        return st.sent.map(([, , b]) => [b.serviceAddress, b.serviceCity, b.serviceState, b.serviceZip]);
    };
    assert.deepEqual(await copied({}), [['4 Pine', 'Reno', 'NV', '89501']]);
    assert.deepEqual((await copied({ serviceCity: 'Waco' })).flat().filter(Boolean), [], 'REGRESSION: one address’s street with another’s city');
});

test('DB38 the addresses are read with the rest: a failed read is named, and a technician’s page asks for none', async () => {
    const st = await open({ answer: (path) => (path.includes('resource=locations') ? answered(500, { error: 'Internal server error' }) : undefined) });
    assert.match(st.s.text(), /Dispatch data failed to load — addresses: /);
    const tech_ = await open({ role: 'Technician' });
    assert.deepEqual(tech_.read.filter((p) => p.includes('locations')), []);
    const office = await open();
    assert.deepEqual(office.read.filter((p) => p.includes('locations')), ['dispatch-customers?resource=locations'], 'once, for the org');
});

test('DB39 a lost Schedule now is not this editor’s own: a title saved in Jobs after it goes alone, its status and its time never sent back', async () => {
    let n = 0;
    const st = await open({ view: 'queue', techs: [ANN], jobs: [HELD(['t1'])], answer: (path, init) => (init.method === 'PUT' && n++ === 0 ? new TypeError('Failed to fetch') : undefined) }), { s } = st;
    await scheduleNow(st);
    assert.equal(st.sent[0][2].status, 'scheduled');
    await goTo(st, 'Jobs'); await pickJob(st, 'Boiler'); s.type(s.field('Title *'), 'Boiler 2'); await saveJob(st);
    assert.deepEqual(st.sent.slice(1).map(([, , b]) => b), [{ id: 'j1', title: 'Boiler 2' }], 'REGRESSION: a schedule that may have landed undone by a title');
});

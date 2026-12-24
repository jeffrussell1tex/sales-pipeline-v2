// tests/job-editor-save.test.mjs
//
// Saving a job with no category (state §0.113). Jeff set a preferred start
// time and Save answered "Internal server error". Bisected field by field in
// the pane: the start time was innocent — `jobType: null` and `trade: null`
// each 500 alone. Both columns are NOT NULL (defaults 'hvac'/'repair'); the
// create path writes '' for "— None —", but the Jobs editor's save sent null,
// so ANY job without a category could not be saved from the editor. Now the
// server coerces a null to '' on the dispatcher PUT (matching create) and the
// editor sends '' in the first place. The behaviour itself is proved against
// the test database in tests/integration/customer-notify.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { editorFields, jobChanges, sentOf, seenIn, movedWords, pressLanded, sameAppointment } from '../src/utils/jobChanges.js';
import { editing, saveJob, statusOf, pickTime, answered as answerOf } from './helpers/dispatchTab.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

test('dispatcher PUT: a null trade or jobType becomes the empty string the column accepts', () => {
    const f = code(read('netlify/functions/dispatch-jobs.mjs'));
    assert.ok(f.includes("            scalarFields.forEach(f => { if (f in data) updates[f] = data[f]; });\n            for (const f of ['trade', 'jobType']) if (f in data && data[f] == null) updates[f] = '';"),
        'the coercion runs right after the scalar copy, on the dispatcher path');
    assert.ok(f.includes("                trade:            data.trade            ?? '',"), 'create already wrote the empty string');
});

test('the Jobs editor sends the empty string for "— None —", never null', () => {
    // Moved in §0.286: the editor's Save body is jobChanges over editorFields (src/utils/jobChanges.js) — the same
    // expressions, run here on the real builder.
    const jc = code(read('src/utils/jobChanges.js'));
    // That the editor sends it is run below, on the mounted tab (state §0.445).
    assert.ok(jc.includes("    jobType:         job.jobType || '',"));
    assert.ok(jc.includes("    trade:           job.trade || '',"));
    assert.ok(!jc.includes('jobType:         job.jobType || null,'));
    const none = editorFields({ title: 'T', jobType: null, trade: undefined }, null);
    assert.equal(none.jobType, '', 'a null type sends the empty string');
    assert.equal(none.trade, '', 'an unset trade sends the empty string');
    // "— None —" picked over a category: the empty string is sent, never null; an untouched none is not sent at all.
    const opened = { id: 'j1', title: 'T', status: 'unscheduled', jobType: 'repair', trade: '' };
    assert.deepEqual(jobChanges(editorFields(opened, null), editorFields({ ...opened, jobType: '' }, null), 'j1'), { id: 'j1', jobType: '' });
    assert.equal(jobChanges(editorFields(opened, null), editorFields({ ...opened, trade: null }, null), 'j1'), null, 'none held, none picked: nothing to save');
});

// ── RUN (state §0.289): the editor's whole Save, on the mounted tab since §0.445 — it was cut out of DispatchTab.jsx by its
// text. Its one request is jobSend.js's; the address that goes in it is dispatch-board.test.mjs's DB23-DB29. ──
const FIELD = { title: 'Title *', status: 'Status', priority: 'Priority', durationHrs: 'Duration (hrs)', scheduledDate: 'Scheduled date', timeSlot: 'Time window' };
const START = 'Preferred start time';
// One editor, opened on `job`: `type` into its form, `press` its Save over one answer → the job body sent (null when none was);
// `shown` is what its form shows, `said` the words under it.
const editorOf = async (job) => {
    let answer = null;
    const st = await editing(job.title, { jobs: [job], answer: (path, init) => (init.method === 'PUT' ? answer(init.body) : undefined) }), { s } = st;
    const ed = {
        st,
        type: (typed) => { for (const [k, v] of Object.entries(typed)) if (k === 'scheduledStart') pickTime(s, START, v); else s.type(s.field(FIELD[k]), v); return ed; },
        press: async (a) => { answer = typeof a === 'function' ? a : () => a; const n = st.sent.length; await saveJob(st); return st.sent[n]?.[2] ?? null; },
        get said() { return statusOf(s); },
        shown: (k) => (k === 'scheduledStart' ? s.textOf(s.one((n) => n.type === 'button' && n.props['aria-label'] === START, START)).replace('×', '') : s.field(FIELD[k]).props.value),
    };
    return ed;
};
const pressed = async (job, typed, answer) => (await editorOf(job)).type(typed).press(answer);
// The server over the job as stored (officeWrite and missedOfficeJob, dispatch-jobs.mjs): where the body named is where the job
// stands → written; else an earlier press that landed ('already'), or the refusal in its own words (movedWords over seenIn).
const server = (now) => (body) => {
    const { seen } = seenIn(body);
    const stands = (seen.status === undefined || now.status === seen.status) && (!seen.appointment || sameAppointment(now, seen.appointment));
    if (stands) return answerOf(200, { job: { ...now, ...sentOf(body) } });
    return pressLanded(now, sentOf(body), seen)
        ? answerOf(409, { error: 'already', code: 'already', job: now })
        : answerOf(409, { error: movedWords(now, seen), code: 'stale', job: now });
};
// Booked 09:00–10:30 for a two-hour job: the form reads its end as 11:00, the job holds 10:30.
const JOB = { id: 'j1', title: 'Boiler', status: 'scheduled', priority: 'normal', jobType: 'repair', trade: 'hvac', durationMinutes: 120, crewSize: 1, customerId: 'c1',
    assignedTechId: 't1', coTechIds: ['t2'], scheduledDate: '2026-09-15', scheduledStart: '09:00', scheduledEnd: '10:30', timeSlot: 'exact', locationId: null };
const BOOKED = { scheduledDate: '2026-09-15', scheduledStart: '09:00', scheduledEnd: '10:30', timeSlot: 'exact', durationMinutes: 120 };
const TIME = 'This job’s time changed since this screen loaded it. Nothing was saved.';
const DROPPED = ' Its time is shown as it is now — choose yours again.';
const QUEUED = { ...JOB, status: 'unscheduled', scheduledDate: null, scheduledStart: null, scheduledEnd: null, timeSlot: null };
const NO_TIME = { scheduledDate: '', scheduledStart: '', scheduledEnd: '', timeSlot: 'anytime', durationMinutes: 120 };
// The job rescheduled by another member since the editor opened, its status unmoved.
const LATER = { ...JOB, scheduledDate: '2026-09-18', scheduledStart: '11:00', scheduledEnd: '13:00' };

test('the Jobs editor names the appointment it saw with one it sends — as stored, never the form’s reading of it; the crew, which it never sends, never — RUN', async () => {
    const landed = answerOf(200, { job: JOB });
    assert.deepEqual(await pressed(JOB, { title: 'Boiler (rush)' }, landed), { id: 'j1', title: 'Boiler (rush)' },
        'no appointment sent, none named: another member’s stands beside the title');
    const moved = { id: 'j1', scheduledDate: '2026-09-15', scheduledStart: '13:00', scheduledEnd: '15:00', timeSlot: 'exact' };
    assert.deepEqual(await pressed(JOB, { scheduledStart: '13:00' }, landed), { ...moved, fromAppointment: BOOKED },
        'a new start: the appointment whole, and the one it saw, its end as stored — never 11:00, the form’s reading');
    assert.deepEqual(await pressed(JOB, { durationHrs: '3' }, landed),
        { id: 'j1', durationMinutes: 180, scheduledDate: '2026-09-15', scheduledStart: '09:00', scheduledEnd: '12:00', timeSlot: 'exact', fromAppointment: BOOKED },
        'a longer job moves its end: the appointment it was seen at');
    assert.deepEqual(await pressed(JOB, { scheduledStart: '', status: 'unscheduled' }, landed),
        { id: 'j1', status: 'unscheduled', scheduledDate: '2026-09-15', scheduledStart: null, scheduledEnd: null, timeSlot: 'anytime', fromStatus: 'scheduled', fromAppointment: BOOKED },
        'with a status move: where it stood too');
    assert.deepEqual(await pressed(JOB, { status: 'completed' }, landed), { id: 'j1', status: 'completed', fromStatus: 'scheduled' },
        'a status that puts nothing on the schedule, alone: where it stood');
    // A job with no time, its slot none: named as the server compares it.
    assert.deepEqual(await pressed(QUEUED, { timeSlot: 'morning' }, landed),
        { id: 'j1', scheduledDate: null, scheduledStart: null, scheduledEnd: null, timeSlot: 'morning', fromAppointment: NO_TIME });
    // The length of a job with no start moves no time of it — named all the same (the review).
    assert.deepEqual(await pressed(QUEUED, { durationHrs: '3' }, landed), { id: 'j1', durationMinutes: 180, fromAppointment: NO_TIME });
    // Put on the schedule, its time untouched: the time it goes on at.
    assert.deepEqual(await pressed(QUEUED, { status: 'scheduled' }, landed), { id: 'j1', status: 'scheduled', fromStatus: 'unscheduled', fromAppointment: NO_TIME });
    // One stored with a start and a slot the form reads as 'exact', no length: named as stored (moved here from crew-scoring, state §0.445).
    assert.deepEqual((await pressed({ ...JOB, timeSlot: 'morning', durationMinutes: null }, { scheduledStart: '13:00' }, landed)).fromAppointment,
        { ...BOOKED, timeSlot: 'morning', durationMinutes: '' });
    // A job kept from a press whose answer proved nothing (_maybe) was never seen as stored: none named.
    assert.deepEqual(await pressed({ ...JOB, _maybe: true }, { scheduledStart: '13:00' }, landed), moved);
});

// Rewritten in §0.289 (the review): the start typed was kept beside the day another member moved the job to — an appointment
// nobody chose, sent by the next Save. The stored appointment is shown whole now, and said.
test('the Jobs editor over a job rescheduled since: refused, open on the stored appointment whole — said, for the member to choose again — everything else typed kept; its next Save names the appointment it now sees — RUN', async () => {
    const ed = (await editorOf(JOB)).type({ scheduledStart: '13:00', title: 'Boiler (rush)' });
    const first = await ed.press((body) => { ed.type({ priority: 'high' }); return server(LATER)(body); });   // a priority typed while it was out
    assert.deepEqual(first.fromAppointment, BOOKED);
    assert.equal(ed.said, TIME + DROPPED);
    assert.match(ed.st.s.text(), /Boiler Acme · 2026-09-18/, 'the job as stored adopted: the list shows its day');
    assert.deepEqual(['scheduledDate', 'scheduledStart', 'timeSlot', 'title', 'priority'].map(ed.shown), ['2026-09-18', '11:00 AM', 'exact', 'Boiler (rush)', 'high'], 'their time whole; what was typed kept, while the Save was out too');
    // Chosen again: the appointment named as it now stands.
    const landed = { ...LATER, title: 'Boiler (rush)', priority: 'high', scheduledStart: '13:00', scheduledEnd: '15:00' };
    assert.deepEqual(await ed.type({ scheduledStart: '13:00' }).press(server(LATER)), { id: 'j1', title: 'Boiler (rush)', priority: 'high',
        scheduledDate: '2026-09-18', scheduledStart: '13:00', scheduledEnd: '15:00', timeSlot: 'exact',
        fromAppointment: { scheduledDate: '2026-09-18', scheduledStart: '11:00', scheduledEnd: '13:00', timeSlot: 'exact', durationMinutes: 120 } });
    assert.equal(ed.said, 'Saved');
    // The base after it is the job as stored: another time names the one just saved.
    assert.deepEqual((await ed.type({ scheduledStart: '14:00' }).press(answerOf(200, { job: landed }))).fromAppointment,
        { scheduledDate: '2026-09-18', scheduledStart: '13:00', scheduledEnd: '15:00', timeSlot: 'exact', durationMinutes: 120 });
    // Saved again with no time chosen: only what else was typed, no appointment sent, none named — theirs stands.
    const plain = (await editorOf(JOB)).type({ scheduledStart: '13:00', title: 'Boiler (rush)' });
    await plain.press(server(LATER));
    assert.deepEqual(await plain.press(server(LATER)), { id: 'j1', title: 'Boiler (rush)' });
});

test('the Jobs editor says a time was dropped only where one was: a status refusal, a length moved, or no time typed keeps or shows without the words — RUN', async () => {
    // Moved by status alone, its time as seen: the time typed is kept, to be sent again.
    const enRoute = { ...JOB, status: 'en_route' };
    const a = (await editorOf(JOB)).type({ scheduledStart: '13:00', status: 'paused' });
    await a.press(server(enRoute));
    assert.equal(a.said, 'This job is en route now — it changed since this screen loaded it. Nothing was saved.');
    assert.equal(a.shown('scheduledStart'), '1:00 PM');
    assert.deepEqual((await a.press(server(enRoute))).fromStatus, 'en_route');
    // Made longer since, its day, start, end and slot as seen: refused for its time; the start typed is kept, its end worked
    // out from the stored length.
    const longer = { ...JOB, durationMinutes: 180 };
    const b = (await editorOf(JOB)).type({ scheduledStart: '13:00' });
    await b.press(server(longer));
    assert.equal(b.said, TIME);
    assert.equal(b.shown('scheduledStart'), '1:00 PM');
    const again = await b.press(server(longer));
    assert.equal(again.scheduledEnd, '16:00'); assert.equal(again.fromAppointment.durationMinutes, 180);
    // Put on the schedule with no time typed, given a time since: the stored one is shown, nothing of the member's dropped —
    // never 'already' for the status it now holds (pressLanded: the time it named is not the job's).
    const given = { ...QUEUED, status: 'scheduled', scheduledDate: '2026-09-18', scheduledStart: '11:00', scheduledEnd: '13:00', timeSlot: 'exact' };
    const c = (await editorOf(QUEUED)).type({ status: 'scheduled' });
    await c.press(server(given));
    assert.equal(c.said, 'This job is scheduled now — it changed since this screen loaded it. Nothing was saved.'); assert.equal(c.shown('scheduledStart'), '11:00 AM');
    // An earlier press of the same Save that landed: 'already', "Saved", the job as stored the base.
    const d = (await editorOf(JOB)).type({ scheduledStart: '13:00' });
    await d.press(answerOf(500, {}));
    assert.match(d.said, /^The job may have been saved/);
    await d.press(server({ ...JOB, scheduledStart: '13:00', scheduledEnd: '15:00' }));
    assert.equal(d.said, 'Saved');
    assert.equal((await d.type({ scheduledStart: '14:00' }).press(answerOf(200, { job: JOB }))).fromAppointment.scheduledStart, '13:00');
    // A refusal that is not 'stale' keeps the form as typed, in its own words.
    const e = (await editorOf(JOB)).type({ scheduledStart: '13:00' });
    await e.press(answerOf(400, { error: 'No. Nothing was saved.' }));
    assert.deepEqual([e.shown('scheduledStart'), e.said], ['1:00 PM', 'No. Nothing was saved.']);
});

test('a landed Save whose answer cannot be read keeps what it set — never what it saw — and the next Save names that appointment — RUN', async () => {
    const ed = (await editorOf(JOB)).type({ scheduledStart: '13:00' });
    await ed.press(answerOf(200, new SyntaxError("Unexpected token '<'")));
    assert.equal(ed.said, 'Saved');
    assert.deepEqual(await ed.type({ scheduledDate: '2026-09-17' }).press(answerOf(200, { job: JOB })),
        { id: 'j1', scheduledDate: '2026-09-17', scheduledStart: '13:00', scheduledEnd: '15:00', timeSlot: 'exact',
            fromAppointment: { scheduledDate: '2026-09-15', scheduledStart: '13:00', scheduledEnd: '15:00', timeSlot: 'exact', durationMinutes: 120 } });
});

test('a landed Save over another member’s appointment still keeps a start typed while it was out: only a refused one shows the stored appointment whole — RUN', async () => {
    const ed = (await editorOf(JOB)).type({ title: 'Boiler (rush)' });
    const sent = await ed.press((body) => { ed.type({ scheduledStart: '13:00' }); return server(LATER)(body); });
    assert.deepEqual(sent, { id: 'j1', title: 'Boiler (rush)' });
    assert.equal(ed.said, 'Saved');
    assert.deepEqual([ed.shown('scheduledStart'), ed.shown('scheduledDate')], ['1:00 PM', '2026-09-18']);
});

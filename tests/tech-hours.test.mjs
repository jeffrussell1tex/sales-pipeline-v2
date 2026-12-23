// tests/tech-hours.test.mjs
//
// A technician's hours in a week, counted when drawn (state §0.444; src/utils/techHours.js). They were added up once as
// Dispatch loaded: a job scheduled since was not counted, and no week but that one ever was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekOf, hoursInWeek } from '../src/utils/techHours.js';

// Two clock changes of this zone are in the weeks below: 8 March (23 hours) and 1 November (25).
process.env.TZ = 'America/Chicago';
const job = (over = {}) => ({ id: 'j1', scheduledDate: '2026-09-15', durationHrs: 3, assignedTechIds: ['t_ann'], status: 'scheduled', ...over });

test('a week runs Sunday to Saturday, by the calendar — across a month, a year and both clock changes', () => {
    assert.equal(new Date(2026, 2, 8, 12).getTimezoneOffset() === new Date(2026, 2, 7, 12).getTimezoneOffset(), false, 'the zone changes its clocks here');
    for (const [day, week] of [
        ['2026-09-13', ['2026-09-13', '2026-09-19']], ['2026-09-19', ['2026-09-13', '2026-09-19']],
        ['2026-12-31', ['2026-12-27', '2027-01-02']], ['2027-01-01', ['2026-12-27', '2027-01-02']],
        ['2026-03-08', ['2026-03-08', '2026-03-14']], ['2026-03-14', ['2026-03-08', '2026-03-14']], ['2026-03-07', ['2026-03-01', '2026-03-07']],
        ['2026-11-01', ['2026-11-01', '2026-11-07']], ['2026-11-07', ['2026-11-01', '2026-11-07']],
    ]) assert.deepEqual(weekOf(day), week, day);
    for (const none of ['', null, undefined, 'TBD']) assert.equal(weekOf(none), null);
});

test('the hours are the week’s of the day asked about: its Sunday and its Saturday in it, the days beside them not', () => {
    const jobs = [
        job({ id: 'before', scheduledDate: '2026-03-07', durationHrs: 100 }),
        job({ id: 'sun', scheduledDate: '2026-03-08', durationHrs: 1 }), job({ id: 'sat', scheduledDate: '2026-03-14', durationHrs: 4 }),
        job({ id: 'after', scheduledDate: '2026-03-15', durationHrs: 50 }),
    ];
    for (const day of ['2026-03-08', '2026-03-11', '2026-03-14']) assert.equal(hoursInWeek(jobs, 't_ann', day), 5, day);
    assert.equal(hoursInWeek(jobs, 't_ann', '2026-03-07'), 100);
    assert.equal(hoursInWeek(jobs, 't_ann', '2026-03-15'), 50);
});

test('a job counts for each of its crew, held or finished, and never once cancelled or with no day', () => {
    const jobs = [
        job({ id: 'a', assignedTechIds: ['t_ann', 't_bob'], durationHrs: 3 }),
        job({ id: 'held', status: 'unscheduled', start: null, durationHrs: 1.5 }),
        job({ id: 'done', status: 'completed', durationHrs: 2 }),
        job({ id: 'off', status: 'cancelled', durationHrs: 40 }),
        job({ id: 'undated', scheduledDate: null, durationHrs: 40 }),
        job({ id: 'none', assignedTechIds: undefined, durationHrs: 40 }), null,
    ];
    assert.equal(hoursInWeek(jobs, 't_ann', '2026-09-15'), 6.5);
    assert.equal(hoursInWeek(jobs, 't_bob', '2026-09-15'), 3);
    assert.equal(hoursInWeek(jobs, 't_zed', '2026-09-15'), 0);
});

test('the job being placed is left out; one with no length is two hours; the answer is to one decimal', () => {
    const jobs = [job({ id: 'a', durationHrs: 1 / 3 }), job({ id: 'b', durationHrs: 1 / 3 }), job({ id: 'c', durationHrs: null })];
    assert.equal(hoursInWeek(jobs, 't_ann', '2026-09-15'), 2.7);
    assert.equal(hoursInWeek(jobs, 't_ann', '2026-09-15', { except: 'c' }), 0.7);
    assert.equal(hoursInWeek(jobs, 't_ann', '', {}), 0);
    assert.equal(hoursInWeek(jobs, '', '2026-09-15'), 0);
    assert.equal(hoursInWeek(null, 't_ann', '2026-09-15'), 0);
});

// The hour a member's digest and alerts come at (state §0.424; guide §18b238): src/utils/localHour.js, RUN over every quarter
// of an hour the jobs run at — ordinary days, half-hour zones, and both clock changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DUE_WITHIN_MIN, coveredBy, dueDayOf } from '../src/utils/localHour.js';

const QUARTER = 15 * 60000;
// Every quarter hour from `from` for `hours`, and the runs `time` was due at: [instant, day].
const runs = (time, zone, from, hours) => {
    const out = [];
    for (let t = Date.parse(from), end = t + hours * 3600000; t < end; t += QUARTER) {
        const day = dueDayOf(time, zone, new Date(t));
        if (day) out.push([new Date(t).toISOString().slice(0, 16) + 'Z', day]);
    }
    return out;
};

test('LH6: what happened is covered by one day\'s message — the day\'s own until its time, then the next\'s; a clock change leaves no gap', () => {
    const at = (iso, zone = 'UTC', time = '08:00') => coveredBy(new Date(iso), time, zone);
    assert.deepEqual([at('2026-12-31T07:59:59Z'), at('2026-12-31T08:00:00Z'), at('2026-12-31T23:59:00Z'), at('2027-01-01T00:01:00Z')], ['2026-12-31', '2027-01-01', '2027-01-01', '2027-01-01']);
    assert.deepEqual([at('2026-12-22T02:29:00Z', 'Asia/Kolkata'), at('2026-12-22T02:30:00Z', 'Asia/Kolkata')], ['2026-12-22', '2026-12-23']);
    // Each quarter hour of the five days around both clock changes belongs to the message sent next, and the day never goes back.
    for (const from of ['2026-03-06T00:00:00Z', '2026-10-30T00:00:00Z']) {
        const sent = new Map(runs('08:00', 'America/Chicago', from, 144).map(([t, day]) => [day, Date.parse(t.replace('Z', ':00Z')) - 45 * 60000]));   // each day's first run
        for (let t = Date.parse(from), last = ''; t < Date.parse(from) + 96 * 3600000; t += QUARTER) {
            const day = coveredBy(new Date(t), '08:00', 'America/Chicago');
            assert.ok(day >= last && sent.get(day) > t, new Date(t).toISOString());
            assert.ok(sent.get(day) - t <= 25 * 3600000, new Date(t).toISOString());
            last = day;
        }
    }
});

test('LH1: a time comes once a day, at its own minute, and stays due for four runs', () => {
    assert.equal(DUE_WITHIN_MIN, 60);
    assert.deepEqual(runs('08:00', 'America/Chicago', '2026-12-22T00:00:00Z', 24), [
        ['2026-12-22T14:00Z', '2026-12-22'], ['2026-12-22T14:15Z', '2026-12-22'], ['2026-12-22T14:30Z', '2026-12-22'], ['2026-12-22T14:45Z', '2026-12-22']]);
    assert.equal(runs('08:30', 'UTC', '2026-12-22T00:00:00Z', 24)[0][0], '2026-12-22T08:30Z', 'the minutes too, not the hour alone');
    // A run a few seconds late is the same run.
    assert.equal(dueDayOf('08:00', 'UTC', new Date('2026-12-22T08:00:09Z')), '2026-12-22');
    assert.equal(dueDayOf('08:00', 'UTC', new Date('2026-12-22T09:00:09Z')), null);
});

test('LH2: a half-hour zone is reached on time, not half an hour late', () => {
    assert.equal(runs('08:00', 'Asia/Kolkata', '2026-12-22T00:00:00Z', 24)[0][0], '2026-12-22T02:30Z');
    assert.equal(runs('08:00', 'Asia/Kathmandu', '2026-12-22T00:00:00Z', 24)[0][0], '2026-12-22T02:15Z');
});

test('LH3: a time a clock change skips still comes that day; one it repeats is due on the one day', () => {
    // 8 March 2026: Chicago goes from 01:59 to 03:00 (08:00Z).
    const spring = runs('02:30', 'America/Chicago', '2026-03-08T00:00:00Z', 24);
    assert.deepEqual([spring[0], spring.length], [['2026-03-08T08:00Z', '2026-03-08'], 4], 'REGRESSION: the skipped hour never came');
    // 1 November 2026: 01:59 back to 01:00 (07:00Z). First due at the first 01:30 (06:30Z); every run it is due at names that day.
    const fall = runs('01:30', 'America/Chicago', '2026-11-01T00:00:00Z', 24);
    assert.equal(fall[0][0], '2026-11-01T06:30Z');
    assert.deepEqual([...new Set(fall.map(([, day]) => day))], ['2026-11-01']);
    assert.deepEqual(runs('08:00', 'America/Chicago', '2026-11-01T00:00:00Z', 24).map(([at]) => at)[0], '2026-11-01T14:00Z');
});

test('LH4: near midnight the day is the one the time belongs to', () => {
    assert.deepEqual(runs('23:45', 'UTC', '2026-12-22T12:00:00Z', 24), [
        ['2026-12-22T23:45Z', '2026-12-22'], ['2026-12-23T00:00Z', '2026-12-22'], ['2026-12-23T00:15Z', '2026-12-22'], ['2026-12-23T00:30Z', '2026-12-22']]);
    assert.deepEqual(runs('00:00', 'UTC', '2026-12-22T12:00:00Z', 24).map(([, day]) => day), ['2026-12-23', '2026-12-23', '2026-12-23', '2026-12-23']);
});

test('LH5: no time, or one that cannot be read, is 08:00; an unknown zone is UTC', () => {
    for (const time of [undefined, null, '', '8', '25:00', '08:75', 'noon', 8, { toString: 1 }]) assert.equal(runs(time, 'UTC', '2026-12-22T00:00:00Z', 24)[0]?.[0], '2026-12-22T08:00Z', JSON.stringify(time));
    assert.equal(runs('8:00', 'UTC', '2026-12-22T00:00:00Z', 24)[0][0], '2026-12-22T08:00Z');
    for (const zone of [undefined, null, '', 'Not/AZone', { toString: 1 }]) assert.equal(runs('08:00', zone, '2026-12-22T00:00:00Z', 24)[0][0], '2026-12-22T08:00Z', JSON.stringify(zone));
});

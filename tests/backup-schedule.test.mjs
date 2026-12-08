// tests/backup-schedule.test.mjs
//
// A backup schedule is one rule (state §0.340, batch 4d stage A; Jeff, 7 Dec: every org backed up — no saved schedule is
// Daily 03:00 UTC, kept 30 days; cadences Daily, Weekly on a picked weekday, Every 12 hours (the time and +12 h); only
// 7/14/30/60/90 days kept; an unreadable retention deletes at 90 days and says so — §0.341, Jeff: "Backup ceiling now"). src/utils/backupSchedule.js is read by
// the schedule's PUT (scheduleRefusal), its GET (readSchedule's notes), the scheduled job (dueSlot, slotIsDue), the
// Settings health check (backupsHealthy) and the screen (backupFileName, backupWhen) — the same module on both sides.
//
// Before: the PUT stored any frequency, any text of ten characters as the time and any number as the retention
// (0, negative, NaN); Weekly named no weekday; nothing read the schedule; the 48 h health check went red for every
// Weekly org most of the week; the snapshot's name was its UTC minute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
    FREQUENCIES, WEEKDAYS, RETENTIONS, DEFAULT_SCHEDULE, SCHEDULE_FIELDS,
    scheduleRefusal, scheduleMerged, readSchedule, retentionReadable, notifyAddressOk, RETENTION_CEILING_DAYS, scheduleWords, retentionHeldWords,
    dueSlot, slotIsDue, backupsHealthy, backupFileName, backupWhen, HEALTH_GRACE_MS,
} from '../src/utils/backupSchedule.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const at = (iso) => new Date(iso);
const iso = (d) => (d instanceof Date ? d.toISOString() : d);

// 7 Dec 2026 is a Monday (weekday 1); 6 Dec a Sunday.
const MON = '2026-12-07';

// ── THE LISTS ────────────────────────────────────────────────────────────────
test('the lists: three cadences, the days of the week from Sunday, five retentions, the default every org without a saved schedule runs on', () => {
    assert.deepEqual([...FREQUENCIES], ['Daily', 'Weekly', 'Every 12 hours']);
    assert.equal(WEEKDAYS.length, 7);
    assert.equal(WEEKDAYS[0], 'Sunday');
    assert.equal(WEEKDAYS[1], 'Monday');
    assert.equal(WEEKDAYS[6], 'Saturday');
    assert.deepEqual([...RETENTIONS], [7, 14, 30, 60, 90]);
    assert.deepEqual({ ...DEFAULT_SCHEDULE }, { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' });
    assert.ok(Object.isFrozen(DEFAULT_SCHEDULE) && Object.isFrozen(FREQUENCIES) && Object.isFrozen(RETENTIONS), 'no caller can change the rule');
    assert.deepEqual([...SCHEDULE_FIELDS], ['frequency', 'weekday', 'timeUtc', 'retentionDays', 'notifyOnFailure']);
});

test('retentionReadable: only the five', () => {
    for (const n of [7, 14, 30, 60, 90]) assert.equal(retentionReadable(n), true, String(n));
    for (const v of [0, -5, 45, 30.5, '30', NaN, null, undefined, Infinity, true]) assert.equal(retentionReadable(v), false, String(v));
});

// ── THE PUT'S CHECK ──────────────────────────────────────────────────────────
const refused = (body, stored, field, words) => {
    const r = scheduleRefusal(body, stored);
    assert.ok(r, `refused: ${JSON.stringify(body)}`);
    assert.equal(r.field, field, `${JSON.stringify(body)} names ${field}`);
    assert.equal(typeof r.error, 'string');
    assert.ok(r.error.length > 0);
    if (words) assert.match(r.error, words);
    return r;
};
const taken = (body, stored = null) => assert.equal(scheduleRefusal(body, stored), null, `taken: ${JSON.stringify(body)} over ${JSON.stringify(stored)}`);

test('scheduleRefusal: a body naming nothing, or every field right, is taken', () => {
    taken({});
    taken({}, { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' });
    taken({ frequency: 'Daily', timeUtc: '22:15', retentionDays: 90, notifyOnFailure: 'ops@example.com' });
    taken({ frequency: 'Every 12 hours', timeUtc: '00:00', retentionDays: 7 });
    taken({ frequency: 'Weekly', weekday: 0, timeUtc: '23:59', retentionDays: 14, notifyOnFailure: '' });
    taken({ frequency: 'Weekly', weekday: 6 });
    // Keys the rule does not know are not its to refuse (the server reads only the five).
    taken({ saved: false, timeUtc: '04:00' });
});

test('scheduleRefusal: a body that is not an object is refused', () => {
    for (const body of [null, undefined, [], 'Daily', 42]) refused(body, null, 'schedule');
});

test('scheduleRefusal: frequency is one of the three, in words', () => {
    for (const v of ['Hourly', 'daily', 'Monthly', '', null, 3, ['Daily']]) {
        refused({ frequency: v }, null, 'frequency', /\(not Daily, Weekly or Every 12 hours\)/);
    }
    for (const v of FREQUENCIES) if (v !== 'Weekly') taken({ frequency: v });
});

test('scheduleRefusal: Weekly needs a weekday 0-6 — read on the merged schedule', () => {
    // No weekday anywhere: refused naming the weekday.
    refused({ frequency: 'Weekly' }, null, 'weekday', /day of the week/);
    refused({ frequency: 'Weekly' }, { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' }, 'weekday');
    // The stored weekday counts: Weekly named alone over a stored Tuesday is taken.
    taken({ frequency: 'Weekly' }, { frequency: 'Daily', weekday: 2, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' });
    // A weekday named alone over a stored Weekly.
    taken({ weekday: 3 }, { frequency: 'Weekly', weekday: 1, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' });
    // Clearing the weekday of a Weekly schedule: refused; of a Daily one, taken.
    refused({ weekday: null }, { frequency: 'Weekly', weekday: 1, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' }, 'weekday');
    taken({ weekday: null }, { frequency: 'Daily', weekday: 1, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' });
    taken({ frequency: 'Daily', weekday: null });
    // Weekly named over a stored day off the list: the pairing is asked anew, so the day is.
    refused({ frequency: 'Weekly' }, { frequency: 'Daily', weekday: 9, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' }, 'weekday');
});

test('scheduleRefusal: a weekday named anew is a whole number 0-6', () => {
    for (const v of [7, -1, 2.5, '3', true, NaN]) refused({ frequency: 'Weekly', weekday: v }, null, 'weekday', /\(not a day of the week\)/);
    for (const v of [0, 1, 2, 3, 4, 5, 6]) taken({ frequency: 'Weekly', weekday: v });
    // Named on a Daily schedule it is still checked when it is not none.
    refused({ weekday: 8 }, null, 'weekday');
});

test('scheduleRefusal: the time is any HH:MM from 00:00 to 23:59', () => {
    for (const v of ['00:00', '03:00', '03:07', '12:30', '23:59']) taken({ timeUtc: v });
    for (const v of ['24:00', '3:00', '03:60', '0300', '', null, ' 03:00', '03:00\n', '03:00 ', '3am', 300, '99:99']) {
        refused({ timeUtc: v }, null, 'timeUtc', /\(not a time from 00:00 to 23:59\)/);
    }
});

test('scheduleRefusal: the retention is one of 7, 14, 30, 60 or 90 days — never 0, a negative, a fraction or text', () => {
    for (const v of RETENTIONS) taken({ retentionDays: v });
    for (const v of [0, -5, 45, '30', NaN, null, 30.5, Infinity, '']) {
        refused({ retentionDays: v }, null, 'retentionDays', /\(not 7, 14, 30, 60 or 90 days\)/);
    }
});

test('scheduleRefusal: notify on failure is none or ONE email address — no list, no space, no line break, no second @', () => {
    taken({ notifyOnFailure: '' });
    taken({ notifyOnFailure: null });
    taken({ notifyOnFailure: 'ops@example.com' });
    taken({ notifyOnFailure: 'first.last+backups@sub.example.co.uk' });
    for (const v of [
        'a@b.com, c@d.com', 'a@b.com;c@d.com', 'a@b.com,c@d.com', 'a@b.com c@d.com', 'a b@c.com', 'ops@example.com\r\nBcc: x@y.com',
        'ops@example.com\n', 'a@b@c.com', 'not-an-email', 'ops@example', ' ops@example.com', 'ops@example.com ', '\tops@example.com',
        'ops\u0000@example.com', '<ops@example.com>', '"ops"@example.com', 42, ['ops@example.com'], { to: 'ops@example.com' },
        `${'a'.repeat(250)}@example.com`,
    ]) refused({ notifyOnFailure: v }, null, 'notifyOnFailure', /\(not one email address\)/);
    // The roster's placeholders are well formed and reach no one.
    refused({ notifyOnFailure: 'someone@placeholder.local' }, null, 'notifyOnFailure', /reaches no one/);
    refused({ notifyOnFailure: 'x@no-email.invalid' }, null, 'notifyOnFailure', /reaches no one/);
    assert.equal(notifyAddressOk('ops@example.com'), true);
    assert.equal(notifyAddressOk('a@b.com, c@d.com'), false);
    assert.equal(notifyAddressOk(''), false, 'none is not an address');
});

test('scheduleRefusal: a held odd value is never asked again — a save naming other fields is taken', () => {
    const odd = { frequency: 'Hourly', weekday: 9, timeUtc: '25:99', retentionDays: 45, notifyOnFailure: 'a, b' };
    taken({ retentionDays: 14 }, odd);
    taken({ timeUtc: '04:00' }, odd);
    taken({ notifyOnFailure: 'ops@example.com' }, odd);
    taken({ frequency: 'Daily' }, odd);
    // A Weekly row stored before the weekday column (weekday null): its time and retention still change.
    const preColumn = { frequency: 'Weekly', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' };
    taken({ timeUtc: '05:30' }, preColumn);
    taken({ retentionDays: 60 }, preColumn);
    taken({ notifyOnFailure: '' }, preColumn);
    // Naming the frequency or the weekday asks the pairing.
    refused({ frequency: 'Weekly' }, preColumn, 'weekday');
    taken({ weekday: 4 }, preColumn);
    // The odd value named again as it stands is a value named anew.
    refused({ retentionDays: 45 }, odd, 'retentionDays');
});

test('scheduleRefusal: the first refusal, in field order', () => {
    refused({ frequency: 'Hourly', timeUtc: 'x', retentionDays: 0 }, null, 'frequency');
    refused({ timeUtc: 'x', retentionDays: 0 }, null, 'timeUtc');
    refused({ retentionDays: 0, notifyOnFailure: 'x' }, null, 'retentionDays');
});

test('scheduleMerged: what a save would store — the body over the stored row, the default where there is no row', () => {
    assert.deepEqual(scheduleMerged({}, null), { ...DEFAULT_SCHEDULE });
    assert.deepEqual(scheduleMerged({ timeUtc: '05:00' }, null), { ...DEFAULT_SCHEDULE, timeUtc: '05:00' });
    const stored = { frequency: 'Weekly', weekday: 2, timeUtc: '01:15', retentionDays: 60, notifyOnFailure: 'ops@example.com' };
    assert.deepEqual(scheduleMerged({ retentionDays: 7 }, stored), { ...stored, retentionDays: 7 });
    assert.deepEqual(scheduleMerged({ notifyOnFailure: null }, stored), { ...stored, notifyOnFailure: '' }, 'none is stored as the empty address');
    // A stored null is kept as null (not the default): a field not named keeps what is stored.
    assert.deepEqual(scheduleMerged({ timeUtc: '02:00' }, { ...stored, retentionDays: null }), { ...stored, timeUtc: '02:00', retentionDays: null });
    // Only the five fields.
    assert.deepEqual(Object.keys(scheduleMerged({ saved: true, id: 'x' }, stored)).sort(), [...SCHEDULE_FIELDS].sort());
});

// ── THE READ (revision 13) ───────────────────────────────────────────────────
test('readSchedule: no saved schedule is the default, said by no note; a readable one is as stored', () => {
    assert.deepEqual(readSchedule(null), { schedule: { ...DEFAULT_SCHEDULE }, notes: [], fallbacks: [] });
    assert.deepEqual(readSchedule(undefined).schedule, { ...DEFAULT_SCHEDULE });
    const weekly = { frequency: 'Weekly', weekday: 1, timeUtc: '03:07', retentionDays: 90, notifyOnFailure: 'ops@example.com' };
    assert.deepEqual(readSchedule(weekly), { schedule: weekly, notes: [], fallbacks: [] });
    // A weekday on a cadence that names none is not the job's.
    assert.deepEqual(readSchedule({ ...weekly, frequency: 'Daily' }).schedule, { ...weekly, frequency: 'Daily', weekday: null });
    assert.deepEqual(readSchedule({ ...weekly, frequency: 'Every 12 hours', weekday: 4 }).notes, []);
});

test('readSchedule: each fallback of revision 13, said', () => {
    const base = { frequency: 'Daily', weekday: null, timeUtc: '04:30', retentionDays: 30, notifyOnFailure: '' };
    let r = readSchedule({ ...base, frequency: 'Hourly' });
    assert.equal(r.schedule.frequency, 'Daily');
    assert.equal(r.schedule.timeUtc, '04:30', 'at its own time');
    assert.deepEqual(r.fallbacks, ['frequency']);
    assert.equal(r.notes.length, 1);
    assert.match(r.notes[0], /Hourly/);
    assert.match(r.notes[0], /backed up daily/);

    r = readSchedule({ ...base, frequency: 'Weekly', weekday: null });
    assert.deepEqual(r.schedule, { ...base, frequency: 'Daily', weekday: null });
    assert.deepEqual(r.notes, ['Weekly has no day picked — backed up daily until one is.']);
    assert.deepEqual(r.fallbacks, ['weekday']);

    r = readSchedule({ ...base, frequency: 'Weekly', weekday: 9 });
    assert.equal(r.schedule.frequency, 'Daily');
    assert.equal(r.schedule.weekday, null);
    assert.match(r.notes[0], /backed up daily/);

    for (const t of ['25:99', '9:30', '', null, 'abc']) {
        r = readSchedule({ ...base, timeUtc: t });
        assert.equal(r.schedule.timeUtc, '03:00', String(t));
        assert.deepEqual(r.fallbacks, ['timeUtc']);
        assert.match(r.notes[0], /03:00 UTC/);
    }

    for (const n of [45, 0, -1, null, '30']) {
        r = readSchedule({ ...base, retentionDays: n });
        assert.equal(r.schedule.retentionDays, 90, `${n}: the 90-day ceiling (§0.341) — never null, never kept for ever`);
        assert.deepEqual(r.fallbacks, ['retentionDays']);
        assert.ok(r.notes[0].endsWith('(not 7, 14, 30, 60 or 90 days) — backups older than 90 days are deleted until one is picked.'), r.notes[0]);
    }

    r = readSchedule({ ...base, notifyOnFailure: 'a@b.com, c@d.com' });
    assert.equal(r.schedule.notifyOnFailure, '');
    assert.deepEqual(r.fallbacks, ['notifyOnFailure']);
    assert.match(r.notes[0], /no failure email is sent/);
    assert.deepEqual(readSchedule({ ...base, notifyOnFailure: null }).notes, [], 'none is no fallback');

    // Every field off at once: every note, in field order.
    r = readSchedule({ frequency: 'x', weekday: 'y', timeUtc: 'z', retentionDays: 'w', notifyOnFailure: 'v' });
    assert.deepEqual(r.schedule, { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 90, notifyOnFailure: '' });
    assert.deepEqual(r.fallbacks, ['frequency', 'timeUtc', 'retentionDays', 'notifyOnFailure']);
    assert.equal(r.notes.length, 4);
});

// ── THE CEILING (§0.341; Jeff, 8 Dec: "stay with 90 day deletion policy", "Backup ceiling now") ──────────────────────
test('the retention ceiling is the longest retention offered — 90 days — and a held retention the job cannot read runs at it, said with what was saved', () => {
    assert.equal(RETENTION_CEILING_DAYS, 90);
    assert.equal(RETENTION_CEILING_DAYS, Math.max(...RETENTIONS), 'the ceiling is the longest choice: no choice outlives it');
    assert.equal(retentionHeldWords(365), 'The retention saved (365) is not 7, 14, 30, 60 or 90 days');
    assert.equal(retentionHeldWords(null), 'The retention saved (none) is not 7, 14, 30, 60 or 90 days');
    assert.equal(retentionHeldWords('30'), 'The retention saved ("30") is not 7, 14, 30, 60 or 90 days');
});

test('scheduleWords (the schedule audit row, B-3): the schedule the job runs, each held value it falls back on named beside it', () => {
    const base = { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' };
    assert.equal(scheduleWords(base), 'Daily at 03:00 UTC · keep 30 days');
    assert.equal(scheduleWords({ ...base, frequency: 'Weekly', weekday: 1, notifyOnFailure: 'ops@example.com' }), 'Weekly on Monday at 03:00 UTC · keep 30 days · failures mailed');
    assert.equal(scheduleWords({ ...base, retentionDays: 365 }), 'Daily at 03:00 UTC · keep 90 days (365 saved is not 7, 14, 30, 60 or 90)',
        'REGRESSION (B-3): "keep 365 days" — the job deletes at 90');
    assert.equal(scheduleWords({ ...base, retentionDays: null }), 'Daily at 03:00 UTC · keep 90 days (none saved is not 7, 14, 30, 60 or 90)', 'never "keep null days"');
    assert.equal(scheduleWords({ ...base, frequency: 'Monthly' }), 'Daily ("Monthly" saved is not Daily, Weekly or Every 12 hours) at 03:00 UTC · keep 30 days');
    assert.equal(scheduleWords({ ...base, frequency: 'Weekly', weekday: null }), 'Daily (Weekly saved with no day) at 03:00 UTC · keep 30 days');
    assert.equal(scheduleWords({ ...base, frequency: 'Weekly', weekday: 9 }), 'Daily (Weekly saved with day 9) at 03:00 UTC · keep 30 days');
    assert.equal(scheduleWords({ ...base, timeUtc: '25:00' }), 'Daily at 03:00 UTC ("25:00" saved is not a time from 00:00 to 23:59) · keep 30 days');
    assert.equal(scheduleWords({ ...base, notifyOnFailure: 'a@b.com, c@d.com' }), 'Daily at 03:00 UTC · keep 30 days · failures not mailed (the address saved is not one that reaches someone)');
    assert.equal(scheduleWords(null), 'Daily at 03:00 UTC · keep 30 days', 'no saved schedule: the default, no fallback');
});

// ── THE SLOT ─────────────────────────────────────────────────────────────────
const slot = (schedule, now) => iso(dueSlot(schedule, at(now)));
const DAILY_3 = { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' };

test('dueSlot Daily: today\'s time at or before now, else yesterday\'s — UTC throughout', () => {
    assert.equal(slot(DAILY_3, `${MON}T10:00:00Z`), `${MON}T03:00:00.000Z`);
    assert.equal(slot(DAILY_3, `${MON}T03:00:00Z`), `${MON}T03:00:00.000Z`, 'at the minute: that slot');
    assert.equal(slot(DAILY_3, `${MON}T02:59:59Z`), '2026-12-06T03:00:00.000Z');
    // Across UTC midnight, both sides.
    const late = { ...DAILY_3, timeUtc: '23:30' };
    assert.equal(slot(late, '2026-12-08T00:01:00Z'), `${MON}T23:30:00.000Z`);
    assert.equal(slot(late, `${MON}T23:29:00Z`), '2026-12-06T23:30:00.000Z');
    const midnight = { ...DAILY_3, timeUtc: '00:00' };
    assert.equal(slot(midnight, `${MON}T23:59:59Z`), `${MON}T00:00:00.000Z`);
    assert.equal(slot(midnight, '2026-12-08T00:00:00Z'), '2026-12-08T00:00:00.000Z');
    // Across a month and a year.
    assert.equal(slot(DAILY_3, '2027-01-01T01:00:00Z'), '2026-12-31T03:00:00.000Z');
    // Any HH:MM is honoured.
    assert.equal(slot({ ...DAILY_3, timeUtc: '03:07' }, `${MON}T03:07:00Z`), `${MON}T03:07:00.000Z`);
});

test('dueSlot Weekly: the picked weekday\'s time, at or before now — seven days back when today is the day but the time has not come', () => {
    const monday = { ...DAILY_3, frequency: 'Weekly', weekday: 1 };
    assert.equal(slot(monday, `${MON}T10:00:00Z`), `${MON}T03:00:00.000Z`);
    assert.equal(slot(monday, `${MON}T02:00:00Z`), '2026-11-30T03:00:00.000Z', 'today is Monday, the time not come: last Monday');
    assert.equal(slot(monday, '2026-12-13T23:00:00Z'), `${MON}T03:00:00.000Z`, 'Sunday after');
    assert.equal(slot(monday, '2026-12-14T03:00:00Z'), '2026-12-14T03:00:00.000Z');
    const sunday = { ...DAILY_3, frequency: 'Weekly', weekday: 0, timeUtc: '23:45' };
    assert.equal(slot(sunday, `${MON}T00:30:00Z`), '2026-12-06T23:45:00.000Z');
    const saturday = { ...DAILY_3, frequency: 'Weekly', weekday: 6 };
    assert.equal(slot(saturday, `${MON}T10:00:00Z`), '2026-12-05T03:00:00.000Z');
});

test('dueSlot Every 12 hours: the time and the time + 12 h, either side of UTC midnight', () => {
    const twelve = { ...DAILY_3, frequency: 'Every 12 hours' };
    assert.equal(slot(twelve, `${MON}T10:00:00Z`), `${MON}T03:00:00.000Z`);
    assert.equal(slot(twelve, `${MON}T15:00:00Z`), `${MON}T15:00:00.000Z`);
    assert.equal(slot(twelve, `${MON}T16:00:00Z`), `${MON}T15:00:00.000Z`);
    assert.equal(slot(twelve, `${MON}T02:00:00Z`), '2026-12-06T15:00:00.000Z');
    // A time after noon: its second slot is the next morning's.
    const evening = { ...DAILY_3, frequency: 'Every 12 hours', timeUtc: '20:00' };
    assert.equal(slot(evening, `${MON}T07:00:00Z`), '2026-12-06T20:00:00.000Z');
    assert.equal(slot(evening, `${MON}T09:00:00Z`), `${MON}T08:00:00.000Z`);
    assert.equal(slot(evening, `${MON}T21:00:00Z`), `${MON}T20:00:00.000Z`);
    assert.equal(slot(evening, '2026-12-08T00:30:00Z'), `${MON}T20:00:00.000Z`);
    const noon = { ...DAILY_3, frequency: 'Every 12 hours', timeUtc: '12:00' };
    assert.equal(slot(noon, `${MON}T11:59:00Z`), `${MON}T00:00:00.000Z`);
});

test('dueSlot: the fallbacks — never no slot (Weekly with no day is daily at its time; an unreadable schedule Daily 03:00)', () => {
    assert.equal(slot({ ...DAILY_3, frequency: 'Weekly', weekday: null, timeUtc: '05:00' }, `${MON}T10:00:00Z`), `${MON}T05:00:00.000Z`);
    assert.equal(slot({ ...DAILY_3, frequency: 'Weekly', weekday: 12, timeUtc: '05:00' }, `${MON}T04:00:00Z`), '2026-12-06T05:00:00.000Z');
    assert.equal(slot({ frequency: 'Hourly', timeUtc: 'abc' }, `${MON}T10:00:00Z`), `${MON}T03:00:00.000Z`);
    assert.equal(slot(null, `${MON}T10:00:00Z`), `${MON}T03:00:00.000Z`, 'no saved schedule: the default');
    assert.equal(dueSlot(DAILY_3, new Date('nope')), null, 'an unreadable now is no slot');
    assert.equal(iso(dueSlot(DAILY_3, `${MON}T10:00:00Z`)), `${MON}T03:00:00.000Z`, 'an instant as text');
});

test('dueSlot is UTC whatever the process\'s zone: the same slots in Chicago and Tokyo, a clock change moves nothing', () => {
    const MODULE_URL = new URL('../src/utils/backupSchedule.js', import.meta.url).href;
    const script = `
import { dueSlot, backupFileName } from ${JSON.stringify(MODULE_URL)};
const s = { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' };
const w = { ...s, frequency: 'Weekly', weekday: 0 };
console.log(JSON.stringify({
  tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  spring: dueSlot(s, new Date('2026-03-08T10:00:00Z')).toISOString(),
  springBefore: dueSlot(s, new Date('2026-03-08T02:00:00Z')).toISOString(),
  fall: dueSlot(s, new Date('2026-11-01T10:00:00Z')).toISOString(),
  weekly: dueSlot(w, new Date('2026-11-02T01:00:00Z')).toISOString(),
  name: backupFileName('2026-12-08T03:45:00Z', 'UTC'),
}));`;
    for (const tz of ['America/Chicago', 'Asia/Tokyo']) {
        const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: tz }, encoding: 'utf8' });
        const r = JSON.parse(out.trim().split('\n').pop());
        assert.ok(r.tz.includes(tz.split('/')[1]), `the child runs in ${tz} (reported ${r.tz})`);
        assert.equal(r.spring, '2026-03-08T03:00:00.000Z', `${tz}: the spring-forward day`);
        assert.equal(r.springBefore, '2026-03-07T03:00:00.000Z');
        assert.equal(r.fall, '2026-11-01T03:00:00.000Z', `${tz}: the fall-back day`);
        assert.equal(r.weekly, '2026-11-01T03:00:00.000Z', `${tz}: Sunday's slot`);
        assert.equal(r.name, 'Accelerep_backup_2026-12-08_03-45.json');
    }
    // Two daily slots either side of a clock change are 24 h apart.
    const a = dueSlot(DAILY_3, at('2026-03-08T10:00:00Z')), b = dueSlot(DAILY_3, at('2026-03-09T10:00:00Z'));
    assert.equal(b - a, 24 * 3600e3);
});

// ── DUE-NESS ─────────────────────────────────────────────────────────────────
test('slotIsDue: due while no scheduled snapshot exists at or after the slot', () => {
    const s = at(`${MON}T03:00:00Z`);
    assert.equal(slotIsDue(s, null), true, 'none yet');
    assert.equal(slotIsDue(s, '2026-12-06T03:01:00.000Z'), true, 'only an older one');
    assert.equal(slotIsDue(s, `${MON}T03:00:00.000Z`), false, 'one at the slot');
    assert.equal(slotIsDue(s, `${MON}T03:04:12.345678Z`), false, 'one after (microseconds as the database writes them)');
    assert.equal(slotIsDue(s.toISOString(), `${MON}T03:04:00Z`), false, 'a slot as text');
    assert.equal(slotIsDue(s, 'garbage'), true, 'an unreadable newest proves nothing: due (the slot claim stops a double)');
    assert.equal(slotIsDue(s, '2026-12-07 03:04:00'), true, 'a time naming no zone is not read on the process\'s clock');
    assert.equal(slotIsDue(null, null), false, 'no slot, nothing due');
    assert.equal(slotIsDue(new Date('nope'), null), false);
});

test('a schedule changed between slots: to a later time waits for it; to an earlier one catches up once (intended)', () => {
    const due = (schedule, now, newest) => slotIsDue(dueSlot(schedule, at(now)), newest);
    // Daily 03:00 taken at 03:01 today; at 06:00 the Admin moves it to 22:00.
    const taken0301 = `${MON}T03:01:00.000Z`;
    const later = { ...DAILY_3, timeUtc: '22:00' };
    assert.equal(due(later, `${MON}T06:15:00Z`, taken0301), false, 'yesterday 22:00 is covered by this morning\'s');
    assert.equal(due(later, `${MON}T21:59:00Z`, taken0301), false);
    assert.equal(due(later, `${MON}T22:00:00Z`, taken0301), true, 'today 22:00 is due');
    // Daily 03:00, last taken yesterday 03:01; at 02:00 the Admin moves it to 01:00: today's 01:00 is due now.
    const earlier = { ...DAILY_3, timeUtc: '01:00' };
    assert.equal(due(earlier, `${MON}T02:00:00Z`, '2026-12-06T03:01:00.000Z'), true, 'caught up once');
    assert.equal(due(earlier, `${MON}T02:15:00Z`, `${MON}T02:00:30.000Z`), false, 'and not again');
    // Daily 03:00 → 05:00 at 04:00, today's 03:00 taken: nothing until 05:00.
    assert.equal(due({ ...DAILY_3, timeUtc: '05:00' }, `${MON}T04:00:00Z`, taken0301), false);
    assert.equal(due({ ...DAILY_3, timeUtc: '05:00' }, `${MON}T05:00:00Z`, taken0301), true);
    // Weekly Monday → Sunday on a Tuesday, Monday's taken: nothing until Sunday.
    const sunday = { ...DAILY_3, frequency: 'Weekly', weekday: 0 };
    assert.equal(due(sunday, '2026-12-08T10:00:00Z', taken0301), false);
    assert.equal(due(sunday, '2026-12-13T03:00:00Z', taken0301), true);
});

// ── HEALTH (revision 14) ─────────────────────────────────────────────────────
test('backupsHealthy: the newest stored ready snapshot covers the latest slot whose 2 h grace has passed — 26 h Daily, 14 h twice a day, 7 d + 2 h Weekly', () => {
    assert.equal(HEALTH_GRACE_MS, 2 * 3600e3);
    const ok = (schedule, newest, now) => backupsHealthy(schedule, newest, at(now));
    const daily = `${MON}T03:01:00.000Z`;
    assert.equal(ok(DAILY_3, daily, `${MON}T12:00:00Z`), true);
    assert.equal(ok(DAILY_3, daily, '2026-12-08T04:59:00Z'), true, 'tomorrow\'s slot inside its grace');
    assert.equal(ok(DAILY_3, daily, '2026-12-08T05:00:00Z'), false, 'tomorrow\'s slot missed by 2 h');
    const twelve = { ...DAILY_3, frequency: 'Every 12 hours' };
    assert.equal(ok(twelve, daily, `${MON}T16:59:00Z`), true);
    assert.equal(ok(twelve, daily, `${MON}T17:00:00Z`), false);
    const monday = { ...DAILY_3, frequency: 'Weekly', weekday: 1 };
    assert.equal(ok(monday, daily, '2026-12-12T12:00:00Z'), true, 'a Weekly org is not red mid-week');
    assert.equal(ok(monday, daily, '2026-12-14T04:59:00Z'), true);
    assert.equal(ok(monday, daily, '2026-12-14T05:00:00Z'), false);
    // A manual snapshot after the slot counts.
    assert.equal(ok(DAILY_3, `${MON}T15:00:00.000Z`, '2026-12-08T04:00:00Z'), true);
    // The first snapshot just before its slot's grace: the slot before it is what is asked.
    assert.equal(ok(DAILY_3, '2026-12-06T03:05:00.000Z', `${MON}T04:59:00Z`), true);
    // Nothing stored, or unreadable: not healthy.
    assert.equal(ok(DAILY_3, null, `${MON}T12:00:00Z`), false);
    assert.equal(ok(DAILY_3, 'garbage', `${MON}T12:00:00Z`), false);
    assert.equal(ok(DAILY_3, '2026-12-07 03:01:00', `${MON}T12:00:00Z`), false, 'no zone, not read');
    // A held odd frequency is measured as Daily (its fallback); no saved schedule is the default.
    assert.equal(ok({ ...DAILY_3, frequency: 'Hourly' }, daily, '2026-12-08T04:59:00Z'), true);
    assert.equal(ok({ ...DAILY_3, frequency: 'Hourly' }, daily, '2026-12-08T05:00:00Z'), false);
    assert.equal(ok(null, daily, '2026-12-08T05:00:00Z'), false);
    assert.equal(backupsHealthy(DAILY_3, daily, new Date('nope')), false);
});

// ── THE FILE NAME AND THE WORDS (revision 15) ────────────────────────────────
test('backupFileName: Accelerep_backup_YYYY-MM-DD_HH-MM.json in the member\'s zone — the day across UTC midnight is theirs', () => {
    assert.equal(backupFileName('2026-12-08T03:45:00.000Z', 'America/Chicago'), 'Accelerep_backup_2026-12-07_21-45.json');
    assert.equal(backupFileName('2026-12-08T03:45:00.000Z', 'UTC'), 'Accelerep_backup_2026-12-08_03-45.json');
    assert.equal(backupFileName('2026-12-08T03:45:00.000Z', 'Asia/Tokyo'), 'Accelerep_backup_2026-12-08_12-45.json');
    assert.equal(backupFileName('2026-12-08T06:05:00Z', 'America/Chicago'), 'Accelerep_backup_2026-12-08_00-05.json', 'midnight is 00, never 24');
    assert.equal(backupFileName('2026-07-08T03:45:00Z', 'America/Chicago'), 'Accelerep_backup_2026-07-07_22-45.json', 'summer time');
    assert.equal(backupFileName('2026-12-08T03:45:00.123456Z', 'America/Chicago'), 'Accelerep_backup_2026-12-07_21-45.json', 'microseconds');
    assert.equal(backupFileName('2026-12-07T21:45:00-06:00', 'America/Chicago'), 'Accelerep_backup_2026-12-07_21-45.json', 'an offset');
    assert.equal(backupFileName(at('2026-12-08T03:45:00Z'), 'America/Chicago'), 'Accelerep_backup_2026-12-07_21-45.json', 'a Date');
    // documents.mjs's safeName leaves it as it is: the header's name and the screen's agree.
    const safeName = (s = '') => s.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 180);
    const n = backupFileName('2026-12-08T03:45:00Z', 'America/Chicago');
    assert.equal(safeName(n), n);
});

test('backupFileName: a zone Intl cannot read, or an instant that cannot be read, is null (the server answers 400)', () => {
    for (const z of ['Mars/Olympus', '', null, undefined, 42, 'America/Chicago\r\n']) assert.equal(backupFileName('2026-12-08T03:45:00Z', z), null, String(z));
    for (const v of [null, '', 'garbage', '2026-12-08 03:45:00', '2026-12-08', 1765165500000, new Date('nope')]) {
        assert.equal(backupFileName(v, 'UTC'), null, `${v}: never read on the process's clock`);
    }
});

test('backupWhen: the member\'s own day and time, in words', () => {
    assert.equal(backupWhen('2026-12-08T03:45:00.000Z', 'America/Chicago'), 'Dec 7, 2026, 9:45 PM');
    assert.equal(backupWhen('2026-12-08T03:45:00.000Z', 'Asia/Tokyo'), 'Dec 8, 2026, 12:45 PM');
    assert.equal(backupWhen('2026-12-08T06:05:00Z', 'America/Chicago'), 'Dec 8, 2026, 12:05 AM');
    assert.equal(backupWhen('2026-12-08T03:45:00Z', 'UTC'), 'Dec 8, 2026, 3:45 AM');
    assert.equal(backupWhen('2026-12-08T03:45:00Z', 'Mars/Olympus'), null);
    assert.equal(backupWhen('garbage', 'UTC'), null);
    assert.equal(backupWhen('2026-12-08 03:45:00', 'UTC'), null);
});

// ── THE WIRING ───────────────────────────────────────────────────────────────
test('WIRING: the module is pure — nothing from netlify/ or db/, no clock of its own, the day by dayInZone', () => {
    const src = read('src/utils/backupSchedule.js');
    const imports = [...src.matchAll(/^import[^;]*from\s+'([^']+)';/gm)].map((m) => m[1]);
    assert.ok(imports.length > 0, 'the scan reads its imports');
    for (const p of imports) assert.ok(p.startsWith('./') && !/netlify|db\//.test(p), `a sibling util only: ${p}`);
    assert.ok(!/Date\.now\(/.test(src) && !/new Date\(\s*\)/.test(src), 'every instant is handed in — the browser\'s clock and the function\'s are not the rule\'s');
    assert.ok(/import \{[^}]*\bdayInZone\b[^}]*\} from '\.\/dateLocal\.js';/.test(src), 'the day in a zone is dateLocal\'s');
    assert.ok(/import \{[^}]*\bisTimezone\b[^}]*\} from '\.\/reportDelivery\.js';/.test(src), 'a zone is read by reportDelivery\'s isTimezone');
});

test('WIRING: this file runs in the harness — in SUITES', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/backup-schedule.test.mjs'), 'SUITES runs this file');
});

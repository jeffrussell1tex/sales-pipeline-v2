// tests/export-schedule.test.mjs
//
// An export schedule is one rule (state §0.342; OPEN_ITEMS §1 item 7.4 part 4e — Jeff, 8 Dec: "Picked Admins", "Like
// Backups", "Next slot after save", "It stops", "Accept all"). src/utils/exportSchedule.js is read by the schedule's
// endpoint (scheduleSaveDecided: what a save may write), the job (readExportCadence, exportDueSlot, exportSlotDue), the
// run (recipientStanding, makerOf, makerStanding, exportRunRefusal) and the screen (exportScheduleChanges,
// scheduleStateOf, nextExportSlot) — the same module on both sides. Pure: no clock of its own, every instant handed in.
//
// Before: a schedule's cadence was free text nothing could run ("Quarterly" undefined, "On request" never runs); an Edit
// sent enabled:true and status:'ok' with every field, so saving a paused schedule unchanged turned it on; a body could
// write status and lastError; nothing said who a run reaches, or what happens when its maker leaves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as X from '../src/utils/exportSchedule.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const at = (iso) => new Date(iso);
const iso = (d) => (d instanceof Date ? d.toISOString() : d);

// 7 Dec 2026 is a Monday (weekday 1).
const ADMIN = { id: 'usr_a', clerkUserId: 'user_a', name: 'Ann Admin', role: 'Admin', active: true, email: 'ann@example.com' };
const ADMIN2 = { id: 'usr_b', clerkUserId: 'user_b', name: 'Bo Admin', role: 'Admin', active: true, email: 'bo@example.com' };
const REP = { id: 'usr_k', clerkUserId: 'user_k', name: 'Karen Smith', role: 'User', active: true, email: 'karen@example.com' };
const GONE = { id: 'usr_g', clerkUserId: 'user_g', name: 'Gil Gone', role: 'Admin', active: false, email: 'gil@example.com' };
const NOMAIL = { id: 'usr_n', clerkUserId: 'user_n', name: 'Nia Nomail', role: 'Admin', active: true, email: 'nia@placeholder.local' };
const NOLOGIN = { id: 'usr_x', clerkUserId: null, name: 'Xi Invited', role: 'Admin', active: true, email: 'xi@example.com' };
const ROSTER = [ADMIN, ADMIN2, REP, GONE, NOMAIL, NOLOGIN];

const SCHED = Object.freeze({
    id: 'sch_1', name: 'Weekly accounts', scope: 'accounts', format: 'CSV', destination: 'email', enabled: true,
    frequency: 'Weekly', weekday: 1, dayOfMonth: null, timeUtc: '06:00', cadence: 'Weekly · Mondays 06:00 UTC',
    recipientIds: ['usr_a'], createdBy: 'user_a', status: 'ok', failureKind: null,
});
// The one schedule the shared database holds (OPEN_ITEMS §1 item 7.4 part 4e's map): free text, paused, download.
const HELD = Object.freeze({
    id: 'sch_old', name: 'Old', scope: 'accounts', format: 'CSV', destination: 'download', enabled: false,
    frequency: null, weekday: null, dayOfMonth: null, timeUtc: null, cadence: 'Weekly · Mondays 06:00 UTC',
    recipientIds: null, createdBy: 'user_a', status: 'ok', failureKind: null,
});

// ── THE LISTS ────────────────────────────────────────────────────────────────
test('the lists: six scopes, two formats, three frequencies (Quarterly dropped), days 1-28, Email the one destination, the fields a save may name and the server\'s own', () => {
    assert.deepEqual([...X.EXPORT_SCOPES], ['accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'leads']);
    assert.deepEqual([...X.RUN_FORMATS], ['CSV', 'JSON']);
    assert.deepEqual([...X.EXPORT_FREQUENCIES], ['Daily', 'Weekly', 'Monthly']);
    assert.equal(X.MONTH_DAY_MAX, 28);
    assert.deepEqual([...X.EXPORT_DESTINATIONS], ['email']);
    assert.deepEqual([...X.CADENCE_FIELDS], ['frequency', 'weekday', 'dayOfMonth', 'timeUtc']);
    assert.deepEqual([...X.EXPORT_SCHEDULE_FIELDS], ['name', 'scope', 'format', 'destination', 'frequency', 'weekday', 'dayOfMonth', 'timeUtc', 'recipientIds']);
    for (const k of ['status', 'lastError', 'lastRunAt', 'lastSize', 'activeSince', 'failureKind', 'createdBy', 'cadence', 'orgId', 'createdAt', 'updatedAt']) {
        assert.ok(X.EXPORT_SERVER_FIELDS.includes(k), `${k} is the server's`);
    }
    assert.equal(X.MAX_RECIPIENTS, 10, 'Jeff, 8 Dec: "Accept all" (1) — up to 10 Admins a schedule');
    assert.equal(X.EXPORT_FILE_DAYS, 7, 'Jeff: "7 days"');
    assert.equal(X.EXPORT_RUN_EVERY_MIN, 15);
    for (const l of [X.EXPORT_SCOPES, X.RUN_FORMATS, X.EXPORT_FREQUENCIES, X.EXPORT_DESTINATIONS, X.EXPORT_SCHEDULE_FIELDS, X.EXPORT_SERVER_FIELDS, X.NEW_EXPORT_SCHEDULE]) assert.ok(Object.isFrozen(l));
    assert.equal(X.NEW_EXPORT_SCHEDULE.destination, 'email');
    assert.ok(X.EXPORT_FREQUENCIES.includes(X.NEW_EXPORT_SCHEDULE.frequency));
});

test('no copy of the backup rule\'s time and instant patterns: the primitives are shared, not copied', () => {
    const s = read('src/utils/exportSchedule.js');
    assert.ok(!/TIME_RE\s*=/.test(s) && !/INSTANT_RE\s*=/.test(s), 'the patterns stay backupSchedule.js\'s');
    assert.ok(/from '\.\/backupSchedule\.js'/.test(s));
});

// ── READING A STORED CADENCE ─────────────────────────────────────────────────
test('readExportCadence: the fields read as a cadence; never a fallback — a value it cannot read is none, said in words', () => {
    assert.deepEqual(X.readExportCadence(SCHED), { cadence: { frequency: 'Weekly', weekday: 1, dayOfMonth: null, timeUtc: '06:00' }, held: false, notes: [] });
    assert.deepEqual(X.readExportCadence({ frequency: 'Daily', weekday: 3, dayOfMonth: 9, timeUtc: '02:00' }).cadence, { frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: '02:00' }, 'a field the frequency does not use is not read');
    assert.deepEqual(X.readExportCadence({ frequency: 'Monthly', dayOfMonth: 28, timeUtc: '00:00' }).cadence, { frequency: 'Monthly', weekday: null, dayOfMonth: 28, timeUtc: '00:00' });
    const held = X.readExportCadence(HELD);
    assert.equal(held.cadence, null);
    assert.equal(held.held, true);
    assert.deepEqual(held.notes, ['Saved before exports ran on a schedule ("Weekly · Mondays 06:00 UTC") — pick when it runs.']);
    const cases = [
        [{ frequency: 'Quarterly', timeUtc: '00:00' }, 'Frequency: "Quarterly" (not Daily, Weekly or Monthly)'],
        [{ frequency: 'Weekly', weekday: null, timeUtc: '06:00' }, 'Weekly has no day picked'],
        [{ frequency: 'Weekly', weekday: 7, timeUtc: '06:00' }, 'Weekly\'s day: 7 (not a day of the week)'],
        [{ frequency: 'Monthly', dayOfMonth: 31, timeUtc: '06:00' }, 'Monthly\'s day: 31 (not a day from 1 to 28)'],
        [{ frequency: 'Monthly', dayOfMonth: null, timeUtc: '06:00' }, 'Monthly has no day picked'],
        [{ frequency: 'Daily', timeUtc: '24:00' }, 'Time of day: "24:00" (not a time from 00:00 to 23:59)'],
        [{ frequency: 'Daily', timeUtc: null }, 'Time of day: none (not a time from 00:00 to 23:59)'],
    ];
    for (const [row, words] of cases) {
        const r = X.readExportCadence(row);
        assert.equal(r.cadence, null, JSON.stringify(row));
        assert.equal(r.held, false);
        assert.ok(r.notes.some((n) => n.startsWith(words)), `${JSON.stringify(row)} → ${r.notes}`);
    }
    assert.deepEqual(X.readExportCadence(null), { cadence: null, held: false, notes: ['No time is picked — pick when it runs.'] });
});

test('exportCadenceWords: the server\'s words for a cadence, each within the column', () => {
    assert.equal(X.exportCadenceWords({ frequency: 'Daily', timeUtc: '02:00' }), 'Daily · 02:00 UTC');
    assert.equal(X.exportCadenceWords({ frequency: 'Weekly', weekday: 1, timeUtc: '06:00' }), 'Weekly · Mondays 06:00 UTC');
    assert.equal(X.exportCadenceWords({ frequency: 'Monthly', dayOfMonth: 1, timeUtc: '00:00' }), 'Monthly · day 1 · 00:00 UTC');
    assert.equal(X.exportCadenceWords(null), null);
    for (let d = 0; d < 7; d++) assert.ok(X.exportCadenceWords({ frequency: 'Weekly', weekday: d, timeUtc: '23:59' }).length <= 100);
});

// ── THE SLOTS ────────────────────────────────────────────────────────────────
test('exportDueSlot: the latest slot at or before now, in UTC — Daily, Weekly, Monthly (28 Feb, the January roll, the exact minute)', () => {
    const daily = { frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: '02:00' };
    assert.equal(iso(X.exportDueSlot(daily, at('2026-12-07T02:00:00.000Z'))), '2026-12-07T02:00:00.000Z', 'the exact minute is due');
    assert.equal(iso(X.exportDueSlot(daily, at('2026-12-07T01:59:59.999Z'))), '2026-12-06T02:00:00.000Z');
    const weekly = { frequency: 'Weekly', weekday: 1, dayOfMonth: null, timeUtc: '06:00' };
    assert.equal(iso(X.exportDueSlot(weekly, at('2026-12-07T06:00:00.000Z'))), '2026-12-07T06:00:00.000Z');
    assert.equal(iso(X.exportDueSlot(weekly, at('2026-12-07T05:59:00.000Z'))), '2026-11-30T06:00:00.000Z');
    assert.equal(iso(X.exportDueSlot(weekly, at('2026-12-12T12:00:00.000Z'))), '2026-12-07T06:00:00.000Z');
    const monthly = (d, t = '00:00') => ({ frequency: 'Monthly', weekday: null, dayOfMonth: d, timeUtc: t });
    assert.equal(iso(X.exportDueSlot(monthly(28), at('2027-03-01T00:00:00.000Z'))), '2027-02-28T00:00:00.000Z', 'day 28 in February');
    assert.equal(iso(X.exportDueSlot(monthly(5), at('2027-01-04T23:00:00.000Z'))), '2026-12-05T00:00:00.000Z', 'January rolls back to December');
    assert.equal(iso(X.exportDueSlot(monthly(5), at('2027-01-05T00:00:00.000Z'))), '2027-01-05T00:00:00.000Z');
    assert.equal(iso(X.exportDueSlot(monthly(1, '06:30'), at('2026-12-31T23:59:00.000Z'))), '2026-12-01T06:30:00.000Z', 'a 31-day month');
    assert.equal(X.exportDueSlot(null, at('2026-12-07T00:00:00.000Z')), null, 'no cadence, no slot');
    assert.equal(X.exportDueSlot(daily, 'not a time'), null);
    assert.equal(X.exportDueSlot(daily, '2026-12-07 02:00:00'), null, 'a time naming no zone is never read');
});

test('exportSlotDue: only a slot strictly after active_since ("Next slot after save"), not yet counted; a stamp it cannot read is not due — under "At most once" a doubt never sends', () => {
    const slot = '2026-12-07T06:00:00.000Z';
    assert.equal(X.exportSlotDue(slot, '2026-12-07T05:00:00.000Z', null), true);
    assert.equal(X.exportSlotDue(slot, slot, null), false, 'a slot equal to active_since is not due — a save at 06:00:00 does not fire at once');
    assert.equal(X.exportSlotDue(slot, '2026-12-07T06:00:00.001Z', null), false);
    assert.equal(X.exportSlotDue(slot, null, null), false, 'never turned on: never runs on its own');
    assert.equal(X.exportSlotDue(slot, 'garbage', null), false);
    assert.equal(X.exportSlotDue(slot, '2026-11-01T00:00:00.000Z', '2026-12-07T06:00:00.000Z'), false, 'this slot was counted');
    assert.equal(X.exportSlotDue(slot, '2026-11-01T00:00:00.000Z', '2026-11-30T06:00:00.000Z'), true, 'an earlier slot counted, this one not');
    assert.equal(X.exportSlotDue(slot, '2026-11-01T00:00:00.000Z', 'garbage'), false, 'an unreadable last slot is not due');
    assert.equal(X.exportSlotDue(null, '2026-11-01T00:00:00.000Z', null), false);
    // Three missed days take ONE slot, the latest: the due slot is the latest at or before now, and once it is counted
    // nothing earlier is ever due.
    const daily = { frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: '02:00' };
    const now = at('2026-12-10T09:00:00.000Z');
    const due = X.exportDueSlot(daily, now);
    assert.equal(iso(due), '2026-12-10T02:00:00.000Z');
    assert.equal(X.exportSlotDue(due, '2026-12-06T12:00:00.000Z', '2026-12-07T02:00:00.000Z'), true);
    assert.equal(X.exportSlotDue(X.exportDueSlot(daily, now), '2026-12-06T12:00:00.000Z', iso(due)), false, 'once taken, the missed days before it are never due');
});

test('nextExportSlot: the first slot after now and after active_since', () => {
    const weekly = { frequency: 'Weekly', weekday: 1, dayOfMonth: null, timeUtc: '06:00' };
    assert.equal(iso(X.nextExportSlot(weekly, at('2026-12-07T06:00:00.000Z'), '2026-12-01T00:00:00.000Z')), '2026-12-14T06:00:00.000Z');
    assert.equal(iso(X.nextExportSlot(weekly, at('2026-12-07T05:00:00.000Z'), '2026-12-01T00:00:00.000Z')), '2026-12-07T06:00:00.000Z');
    assert.equal(iso(X.nextExportSlot(weekly, at('2026-12-07T05:00:00.000Z'), '2026-12-07T06:00:00.000Z')), '2026-12-14T06:00:00.000Z', 'not the slot active_since equals');
    const monthly = { frequency: 'Monthly', weekday: null, dayOfMonth: 28, timeUtc: '00:00' };
    assert.equal(iso(X.nextExportSlot(monthly, at('2027-12-28T00:00:00.000Z'), '2027-01-01T00:00:00.000Z')), '2028-01-28T00:00:00.000Z', 'December rolls to January');
    assert.equal(X.nextExportSlot(null, at('2026-12-07T00:00:00.000Z'), null), null);
});

test('the slot rules hold under any process zone: Chicago and Kolkata answer as UTC', () => {
    const script = `import * as X from ${JSON.stringify(new URL('src/utils/exportSchedule.js', ROOT).href)};
        const c = { frequency: 'Monthly', weekday: null, dayOfMonth: 1, timeUtc: '00:30' };
        const d = X.exportDueSlot(c, new Date('2026-12-01T00:29:00.000Z'));
        const n = X.nextExportSlot(c, new Date('2026-12-01T00:29:00.000Z'), '2026-01-01T00:00:00.000Z');
        console.log(d.toISOString() + ' ' + n.toISOString() + ' ' + X.exportSlotDue(d, '2026-01-01T00:00:00.000Z', null));`;
    for (const tz of ['America/Chicago', 'Asia/Kolkata', 'UTC']) {
        const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: tz }, encoding: 'utf8' }).trim();
        assert.equal(out, '2026-11-01T00:30:00.000Z 2026-12-01T00:30:00.000Z true', tz);
    }
});

// ── WHO A RUN REACHES ────────────────────────────────────────────────────────
test('recipientStanding: an active Admin of this workspace with an address that reaches them — else the words why', () => {
    assert.equal(X.recipientStanding(ADMIN), null);
    assert.equal(X.recipientStanding(REP), 'not an Admin');
    assert.equal(X.recipientStanding(GONE), 'deactivated');
    assert.equal(X.recipientStanding(NOMAIL), 'has no email address that reaches them');
    assert.equal(X.recipientStanding(null), 'not a member of this workspace');
    assert.equal(X.recipientStanding({ ...ADMIN, active: undefined }), null, 'a row stored before the active flag reads active');
});

test('makerOf: a non-empty maker matched only to a member with a login — never null === null (CLAUDE.md\'s collision)', () => {
    assert.equal(X.makerOf(ROSTER, 'user_a'), ADMIN);
    assert.equal(X.makerOf(ROSTER, null), null, 'no maker on record takes no login-less member');
    assert.equal(X.makerOf(ROSTER, ''), null);
    assert.equal(X.makerOf([NOLOGIN], undefined), null);
    assert.equal(X.makerOf(ROSTER, 'user_zz'), null);
    assert.equal(X.makerStanding(null, null), 'has no maker on record');
    assert.equal(X.makerStanding(null, 'user_zz'), 'is no longer a member');
    assert.equal(X.makerStanding(GONE, 'user_g'), 'is deactivated');
    assert.equal(X.makerStanding(REP, 'user_k'), 'is no longer an Admin');
    assert.equal(X.makerStanding(ADMIN, 'user_a'), null);
    const s = read('src/utils/exportSchedule.js');
    assert.equal((s.match(/clerkUserId === /g) || []).length, 1, 'one comparison of a maker, inside makerOf');
});

test('exportRunRefusal: what the run itself refuses — a scope, format or destination it cannot run (a held download)', () => {
    assert.equal(X.exportRunRefusal(SCHED), null);
    assert.equal(X.exportRunRefusal({ ...SCHED, format: 'json' }), null, 'the runner reads the format upper-cased, as the ad-hoc run does');
    assert.match(X.exportRunRefusal({ ...SCHED, scope: 'constructor' }).words, /^Entity: "constructor" \(not one of /);
    assert.match(X.exportRunRefusal({ ...SCHED, format: 'XLSX' }).words, /^Format: "XLSX" \(not CSV or JSON\)/);
    assert.equal(X.exportRunRefusal(HELD).words, 'Destination: "download" (not offered for a schedule — edit it and pick Email).');
    assert.equal(X.exportRunRefusal(HELD).kind, 'setup');
});

// ── WHAT A SAVE MAY WRITE ────────────────────────────────────────────────────
const NEW = { id: 'sch_new', name: 'Nightly contacts', scope: 'contacts', format: 'CSV', frequency: 'Daily', timeUtc: '02:00' };
const decide = (method, body, stored = null, clerkId = 'user_a') => X.scheduleSaveDecided({ method, body, stored, caller: { clerkId }, roster: ROSTER });

test('a create: name, scope and a whole cadence; the caller emailed by default; Email; turned on; active from now; the cadence worded by the server', () => {
    const d = decide('POST', NEW);
    assert.equal(d.refusal, undefined, JSON.stringify(d.refusal));
    assert.deepEqual(d.values, { name: 'Nightly contacts', scope: 'contacts', format: 'CSV', destination: 'email', enabled: true, frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: '02:00', recipientIds: ['usr_a'], cadence: 'Daily · 02:00 UTC' });
    assert.equal(d.activate, true);
    for (const [miss, field] of [['name', 'name'], ['scope', 'scope'], ['frequency', 'frequency'], ['timeUtc', 'timeUtc']]) {
        const { [miss]: _, ...body } = NEW;
        assert.equal(decide('POST', body).refusal?.field, field, miss);
    }
    assert.equal(decide('POST', { ...NEW, enabled: false }).activate, false, 'a schedule made paused is not active');
    assert.equal(decide('POST', { ...NEW, enabled: false }).values.enabled, false);
    // The caller is no recipient that reaches anyone: the default refuses in words.
    const nomail = X.scheduleSaveDecided({ method: 'POST', body: NEW, stored: null, caller: { clerkId: 'user_n' }, roster: ROSTER });
    assert.equal(nomail.refusal.field, 'recipientIds');
    assert.match(nomail.refusal.error, /Pick an Admin to email/);
});

test('a body naming any server field is refused in words — nothing written (Jeff: "Accept all")', () => {
    for (const k of X.EXPORT_SERVER_FIELDS) {
        const r = decide('PUT', { id: 'sch_1', [k]: 'x' }, SCHED).refusal;
        assert.ok(r && r.status === 400 && r.field === k, k);
        assert.ok(r.error.includes(`"${k}"`), r.error);
    }
    assert.match(decide('PUT', { id: 'sch_1', cadence: 'Daily' }, SCHED).refusal.error, /pick those instead/);
    assert.equal(decide('PUT', { id: 'sch_1', name: 'x', whatever: 1 }, SCHED).refusal, undefined, 'an unknown key is ignored, as the backup schedule\'s merge does');
    assert.equal(decide('PUT', 'not an object', SCHED).refusal.field, 'schedule');
    assert.equal(decide('PUT', [1], SCHED).refusal.field, 'schedule');
});

test('each field named anew is checked; a value as stored is never asked again', () => {
    const bad = [
        [{ name: '   ' }, 'name'], [{ name: 'x'.repeat(256) }, 'name'], [{ scope: 'users' }, 'scope'], [{ scope: 'constructor' }, 'scope'],
        [{ format: 'XLSX' }, 'format'], [{ destination: 'webhook' }, 'destination'], [{ destination: 'download' }, 'destination'],
        [{ frequency: 'Quarterly' }, 'frequency'], [{ weekday: 7 }, 'weekday'], [{ weekday: 1.5 }, 'weekday'],
        [{ frequency: 'Monthly', dayOfMonth: 29 }, 'dayOfMonth'], [{ timeUtc: '6:00' }, 'timeUtc'], [{ recipientIds: 'usr_a' }, 'recipientIds'],
        [{ recipientIds: [''] }, 'recipientIds'], [{ recipientIds: Array.from({ length: 11 }, (_, i) => `usr_${i}`) }, 'recipientIds'],
    ];
    for (const [b, field] of bad) assert.equal(decide('PUT', { id: 'sch_1', ...b }, SCHED).refusal?.field, field, JSON.stringify(b));
    assert.match(decide('PUT', { id: 'sch_1', destination: 'webhook' }, SCHED).refusal.error, /^Destination: "webhook" \(not offered/);
    assert.equal(decide('PUT', { id: 'sch_1', name: 'x'.repeat(255) }, SCHED).refusal, undefined, '255 code points fit');
    // A held value named as it stands is never asked again.
    const odd = { ...SCHED, scope: 'users', format: 'json', destination: 'download' };
    assert.equal(decide('PUT', { id: 'sch_1', scope: 'users', format: 'json', destination: 'download', name: 'Renamed' }, odd).refusal, undefined);
    assert.deepEqual(decide('PUT', { id: 'sch_1', scope: 'users', format: 'json', destination: 'download', name: 'Renamed' }, odd).values, { name: 'Renamed' }, 'a value as stored writes nothing');
    assert.equal(decide('PUT', { id: 'sch_1', format: 'json' }, SCHED).values.format, 'JSON', 'a format named anew is stored upper-cased');
});

test('recipients named anew: each an active Admin of this workspace with an address — named by member name, never an id; an id held is never asked again', () => {
    const r = decide('PUT', { id: 'sch_1', recipientIds: ['usr_a', 'usr_k'] }, SCHED).refusal;
    assert.equal(r.field, 'recipientIds');
    assert.equal(r.error, 'Send to: Karen Smith (not an Admin).');
    assert.equal(decide('PUT', { id: 'sch_1', recipientIds: ['usr_a', 'usr_g', 'usr_n'] }, SCHED).refusal.error, 'Send to: Gil Gone (deactivated); Nia Nomail (has no email address that reaches them).');
    const other = decide('PUT', { id: 'sch_1', recipientIds: ['usr_a', 'usr_other_org'] }, SCHED).refusal;
    assert.equal(other.error, 'Send to: 1 pick is not a member of this workspace.', 'another org\'s id echoes nothing of it');
    assert.ok(!other.error.includes('usr_other_org'));
    // Held: Gil was picked while an Admin; a save that keeps him (and names another change) is not asked about him.
    const held = { ...SCHED, recipientIds: ['usr_a', 'usr_g'] };
    assert.equal(decide('PUT', { id: 'sch_1', recipientIds: ['usr_g', 'usr_a', 'usr_b'] }, held).refusal, undefined);
    assert.deepEqual(decide('PUT', { id: 'sch_1', recipientIds: ['usr_b', 'usr_b', 'usr_a'] }, SCHED).values.recipientIds, ['usr_b', 'usr_a'], 'deduplicated, in the order picked');
});

test('the cadence: a frequency named nulls what it does not use; the merged cadence must read whenever a cadence field is named; the held row asks for a frequency', () => {
    const d = decide('PUT', { id: 'sch_1', frequency: 'Monthly', dayOfMonth: 15 }, SCHED);
    assert.deepEqual(d.values, { frequency: 'Monthly', weekday: null, dayOfMonth: 15, cadence: 'Monthly · day 15 · 06:00 UTC' });
    assert.equal(d.activate, true, 'a cadence change moves active_since: the next slot after this save');
    assert.equal(decide('PUT', { id: 'sch_1', frequency: 'Monthly' }, SCHED).refusal.field, 'dayOfMonth');
    const h = decide('PUT', { id: 'sch_old', timeUtc: '07:00' }, HELD).refusal;
    assert.equal(h.field, 'frequency');
    assert.match(h.error, /^Pick a frequency too — this schedule was saved before exports ran on a schedule/);
    assert.equal(decide('PUT', { id: 'sch_1', name: 'Renamed' }, SCHED).activate, false, 'a rename never moves active_since');
    assert.deepEqual(decide('PUT', { id: 'sch_1', name: 'Renamed' }, SCHED).values, { name: 'Renamed' });
});

test('Pause and Enable travel alone; the enable rule asks only a save that turns it on or names a run field (U24)', () => {
    assert.match(decide('PUT', { id: 'sch_1', enabled: false, name: 'x' }, SCHED).refusal.error, /Turn a schedule on or off with Pause \/ Enable/);
    const pause = decide('PUT', { id: 'sch_1', enabled: false }, SCHED);
    assert.deepEqual(pause.values, { enabled: false });
    assert.equal(pause.activate, false);
    // The held row: Pause always; Enable refused in words — it cannot run.
    assert.equal(decide('PUT', { id: 'sch_old', enabled: false }, { ...HELD, enabled: true }).refusal, undefined);
    assert.match(decide('PUT', { id: 'sch_old', enabled: true }, HELD).refusal.error, /^Pick when it runs first — this schedule was saved before exports ran on a schedule/);
    const enable = decide('PUT', { id: 'sch_1', enabled: true }, { ...SCHED, enabled: false });
    assert.deepEqual(enable.values, { enabled: true });
    assert.equal(enable.activate, true, 'turned on: the next slot after this save');
    // No recipient standing now: Enable is refused naming them; a rename is never asked.
    const lost = { ...SCHED, enabled: false, recipientIds: ['usr_g'] };
    assert.equal(decide('PUT', { id: 'sch_1', enabled: true }, lost).refusal.error, 'Pick an Admin to email — Gil Gone (deactivated).');
    assert.equal(decide('PUT', { id: 'sch_1', name: 'Renamed' }, { ...lost, enabled: true }).refusal, undefined, 'a save naming no run field is never asked about held values');
    assert.equal(decide('PUT', { id: 'sch_1', enabled: 'yes' }, SCHED).refusal.field, 'enabled');
});

test('"It stops": another Admin\'s save of a schedule whose maker is not standing takes it over — the maker stop cleared, active from now; the maker\'s own save once an Admin again ends it too (Jeff: "Accept all" (5))', () => {
    const demoted = { ...SCHED, createdBy: 'user_k', recipientIds: ['usr_a'], failureKind: 'maker', status: 'failing' };
    const t = decide('PUT', { id: 'sch_1', name: 'Mine now' }, demoted, 'user_b');
    assert.equal(t.takeover, true);
    assert.equal(t.values.createdBy, 'user_b');
    assert.ok(t.clears.includes('maker'));
    assert.equal(t.activate, true);
    // A takeover before the stop was written (the maker left since the last slot): still a takeover.
    const notYet = decide('PUT', { id: 'sch_1', name: 'Mine now' }, { ...demoted, failureKind: null, status: 'ok' }, 'user_b');
    assert.equal(notYet.takeover, true);
    // An untouched save of a stopped row still takes it over (the screen sends one).
    assert.equal(decide('PUT', { id: 'sch_1' }, demoted, 'user_b').takeover, true);
    // A takeover leaving no standing recipient is refused, naming them.
    const r = decide('PUT', { id: 'sch_1' }, { ...demoted, recipientIds: ['usr_k'] }, 'user_b').refusal;
    assert.equal(r.error, 'Pick an Admin to email — Karen Smith (not an Admin).');
    // No maker on record: any Admin's save takes it over.
    assert.equal(decide('PUT', { id: 'sch_1', name: 'x' }, { ...SCHED, createdBy: null }, 'user_b').takeover, true);
    // The maker standing: no takeover by another Admin's save.
    const plain = decide('PUT', { id: 'sch_1', name: 'x' }, SCHED, 'user_b');
    assert.equal(plain.takeover, false);
    assert.equal(plain.values.createdBy, undefined);
    // The re-promoted maker's own save ends the stop, keeping them the maker.
    const back = decide('PUT', { id: 'sch_1', name: 'x' }, { ...SCHED, failureKind: 'maker', status: 'failing' }, 'user_a');
    assert.equal(back.takeover, false);
    assert.ok(back.clears.includes('maker'));
    assert.equal(back.activate, true);
    assert.equal(back.values.createdBy, undefined);
    // A paused takeover: cleared, not activated.
    assert.equal(decide('PUT', { id: 'sch_1' }, { ...demoted, enabled: false }, 'user_b').activate, false);
});

test('clears: a save clears only the failure it resolves — a run failure stands until a good run', () => {
    const rec = { ...SCHED, failureKind: 'recipients', status: 'failing', recipientIds: ['usr_g'] };
    assert.deepEqual(decide('PUT', { id: 'sch_1', recipientIds: ['usr_b'] }, rec).clears, ['recipients', 'setup']);
    assert.deepEqual(decide('PUT', { id: 'sch_1', name: 'x' }, rec).clears, [], 'a rename clears nothing');
    assert.deepEqual(decide('PUT', { id: 'sch_1', timeUtc: '07:00' }, { ...SCHED, failureKind: 'mail' }).clears, ['recipients', 'setup'], 'never run or mail');
});

test('exportScheduleChanges: only the fields changed; an untouched save is {}; recipients compared as a set; never a server field or enabled', () => {
    assert.deepEqual(X.exportScheduleChanges(SCHED, { ...SCHED }), {});
    assert.deepEqual(X.exportScheduleChanges(SCHED, { ...SCHED, recipientIds: ['usr_a'] }), {});
    assert.deepEqual(X.exportScheduleChanges({ ...SCHED, recipientIds: ['usr_a', 'usr_b'] }, { ...SCHED, recipientIds: ['usr_b', 'usr_a'] }), {});
    assert.deepEqual(X.exportScheduleChanges(SCHED, { ...SCHED, name: 'New', timeUtc: '07:00', enabled: false, status: 'x' }), { name: 'New', timeUtc: '07:00' });
    assert.deepEqual(X.exportScheduleChanges({ ...SCHED, format: 'json' }, { ...SCHED, format: 'json' }), {}, 'a held json untouched sends nothing');
    assert.deepEqual(X.exportScheduleChanges(HELD, { ...HELD }), {});
});

test('scheduleStateOf: Paused, Not running (held), Stops at its next run (the maker left), Maker not known, Failing, Active — and whether it counts as running (U20)', () => {
    const now = at('2026-12-07T00:00:00.000Z');
    const live = { ...SCHED, makerName: 'Ann Admin', makerStanding: null };
    assert.equal(X.scheduleStateOf(live, now).label, 'Active');
    assert.equal(X.scheduleStateOf(live, now).running, true);
    assert.equal(X.scheduleStateOf({ ...live, enabled: false }, now).label, 'Paused');
    assert.equal(X.scheduleStateOf({ ...live, enabled: false }, now).running, false);
    assert.equal(X.scheduleStateOf({ ...HELD, enabled: true, makerName: 'Ann Admin', makerStanding: null }, now).label, 'Not running');
    const stops = X.scheduleStateOf({ ...live, makerName: 'Karen Smith', makerStanding: 'is no longer an Admin' }, now);
    assert.equal(stops.label, 'Stops at its next run');
    assert.equal(stops.running, false);
    assert.equal(stops.words, 'Karen Smith, who made it, is no longer an Admin — save it to take it over.');
    const unknown = X.scheduleStateOf({ ...SCHED }, now);
    assert.equal(unknown.label, 'Maker not known', 'a failed label read is never Active');
    assert.equal(unknown.running, false);
    const failing = X.scheduleStateOf({ ...live, status: 'failing', failureKind: 'mail', lastError: 'Not sent.' }, now);
    assert.equal(failing.label, 'Failing');
    assert.equal(failing.words, 'Not sent.');
    const stopped = X.scheduleStateOf({ ...live, makerName: 'Karen Smith', makerStanding: 'is no longer an Admin', status: 'failing', failureKind: 'maker', lastError: 'Stopped: …' }, now);
    assert.equal(stopped.label, 'Stopped');
});

test('exportWhenWords: the next run in the member\'s zone on that date (daylight saving right), none while paused or held; a zone it cannot read is said as UTC', () => {
    const row = { ...SCHED, activeSince: '2026-11-01T00:00:00.000Z' };
    // Monday 06:00 UTC: 12:00 AM in Chicago in winter (CST, -6), 1:00 AM in summer (CDT, -5).
    assert.deepEqual(X.exportWhenWords(row, at('2026-12-07T07:00:00.000Z'), 'America/Chicago'),
        { cadence: 'Weekly · Mondays 06:00 UTC', next: 'Dec 14, 2026, 12:00 AM', zone: 'America/Chicago', notes: [] });
    assert.equal(X.exportWhenWords(row, at('2027-06-01T00:00:00.000Z'), 'America/Chicago').next, 'Jun 7, 2027, 1:00 AM');
    assert.equal(X.exportWhenWords({ ...row, enabled: false }, at('2026-12-07T07:00:00.000Z'), 'America/Chicago').next, null);
    const held = X.exportWhenWords({ ...HELD, enabled: true }, at('2026-12-07T07:00:00.000Z'), 'America/Chicago');
    assert.equal(held.next, null);
    assert.equal(held.cadence, null);
    assert.equal(held.notes.length, 1);
    const bad = X.exportWhenWords(row, at('2026-12-07T07:00:00.000Z'), 'Not/AZone');
    assert.equal(bad.zone, 'UTC');
    assert.equal(bad.next, 'Dec 14, 2026, 6:00 AM');
});

// ── §0.342's review: the save rule (five lenses, two skeptics a finding) ────────────────────────────────────────────────

test('§0.342 review #6: a \'maker\' stop ends with any Admin\'s save once its maker is an active Admin again — no takeover, the maker kept, active from now', () => {
    const back = { ...SCHED, failureKind: 'maker', status: 'failing' };   // its maker (user_a) an active Admin again
    const other = decide('PUT', { id: 'sch_1', name: 'S2' }, back, 'user_b');
    assert.equal(other.takeover, false);
    assert.equal(other.values.createdBy, undefined, 'the maker kept');
    assert.ok(other.clears.includes('maker'), 'the stop ends');
    assert.equal(other.activate, true, 'the next slot after this save');
    const untouched = decide('PUT', { id: 'sch_1' }, back, 'user_b');
    assert.deepEqual([untouched.clears.includes('maker'), untouched.activate], [true, true], 'an untouched Save ends it too');
    const paused = decide('PUT', { id: 'sch_1' }, { ...back, enabled: false }, 'user_b');
    assert.deepEqual([paused.clears.includes('maker'), paused.activate], [true, false]);
    assert.deepEqual(decide('PUT', { id: 'sch_1', name: 'S2' }, SCHED, 'user_b').clears, [], 'no stop: nothing cleared');
    assert.deepEqual(decide('PUT', { id: 'sch_1' }, { ...back, failureKind: 'recipients' }, 'user_b').clears, [], 'another kind is not the maker\'s');
});

test('§0.342 review #8: a weekday or day of the month on a frequency that does not use it is never written — a save that changes nothing writes nothing', () => {
    const daily = { ...SCHED, frequency: 'Daily', weekday: null };
    daily.cadence = X.exportCadenceWords(daily);
    const w = decide('PUT', { id: 'sch_1', weekday: 1 }, daily);
    assert.deepEqual([w.values, w.activate, w.clears], [{}, false, []]);
    const m = decide('PUT', { id: 'sch_1', dayOfMonth: 5 }, SCHED);
    assert.deepEqual([m.values, m.activate, m.clears], [{}, false, []]);
    assert.equal(decide('PUT', { id: 'sch_1', frequency: 'Weekly', weekday: 3 }, daily).values.weekday, 3, 'named with its frequency: written');
});

test('§0.342 review #19 (U24): a paused schedule\'s save naming a run field is never asked whether it could run', () => {
    const paused = { ...SCHED, enabled: false, recipientIds: ['usr_a', 'usr_g'] };
    assert.equal(decide('PUT', { id: 'sch_1', recipientIds: ['usr_g'] }, paused).refusal, undefined, 'a list that could not run, on a paused schedule');
    assert.equal(decide('PUT', { id: 'sch_old', destination: 'email' }, HELD).refusal, undefined, 'the held row made Email while paused, with no cadence yet');
    assert.match(decide('PUT', { id: 'sch_1', recipientIds: ['usr_g'] }, { ...paused, enabled: true }).refusal.error, /^Pick an Admin to email — Gil Gone \(deactivated\)\.$/, 'enabled: refused');
});

// ── §0.342 harness survivors, group C ──
// Each test below holds one line of src/utils/exportSchedule.js (or dsrRules.js) that the mutation harness changed while
// every suite still passed. Each runs the rule itself — no source text read.
const k342_decide = (method, body, stored = null, clerkId = 'user_a', roster = ROSTER) => X.scheduleSaveDecided({ method, body, stored, caller: { clerkId }, roster });

test('K342-1: a save naming 11 Admins is refused at the cap, in its own words — the 11th is never taken (§0.342 harness: more than 10 recipients taken)', () => {
    // Eleven active Admins of this workspace, each with an address: only the cap can refuse them. The older test's eleven
    // were not members, so the "not a member" words refused them whether the cap held or not.
    const admins = Array.from({ length: 11 }, (_, i) => ({ id: `usr_c${i}`, clerkUserId: `user_c${i}`, name: `Admin ${i}`, role: 'Admin', active: true, email: `c${i}@example.com` }));
    const roster = [ADMIN, ...admins];
    const eleven = k342_decide('PUT', { id: 'sch_1', recipientIds: admins.map((m) => m.id) }, SCHED, 'user_a', roster);
    assert.deepEqual(eleven.refusal, { status: 400, field: 'recipientIds', error: 'Send to: pick at most 10 Admins.' });
    const ten = k342_decide('PUT', { id: 'sch_1', recipientIds: admins.slice(0, 10).map((m) => m.id) }, SCHED, 'user_a', roster);
    assert.equal(ten.refusal, undefined, 'ten fit');
    assert.equal(ten.values.recipientIds.length, 10);
});

test('K342-2: a create with no entity is refused naming it — a paused one too, which the enable rule never asks (§0.342 harness: a paused create with no entity taken)', () => {
    const { scope: _s, ...noScope } = NEW;
    const paused = k342_decide('POST', { ...noScope, enabled: false });
    assert.deepEqual(paused.refusal, { status: 400, field: 'scope', error: 'Entity: pick what it exports.' });
    assert.equal(k342_decide('POST', { ...NEW, enabled: false }).refusal, undefined, 'with its entity, the paused create is taken');
});

test('K342-3: a value named that normalizes to the value stored writes nothing — "csv" over "CSV", a name with spaces round it (§0.342 harness: a held value normalized to as stored written again)', () => {
    const csv = k342_decide('PUT', { id: 'sch_1', format: 'csv' }, SCHED);
    assert.equal(csv.refusal, undefined);
    assert.deepEqual([csv.values, csv.activate, csv.clears], [{}, false, []], 'no run field named: nothing written, nothing cleared');
    const spaced = k342_decide('PUT', { id: 'sch_1', name: '  Weekly accounts  ' }, SCHED);
    assert.deepEqual(spaced.values, {});
    const recips = k342_decide('PUT', { id: 'sch_1', recipientIds: ['usr_a', 'usr_a'] }, SCHED);
    assert.deepEqual([recips.values, recips.clears], [{}, []], 'a duplicated pick of the stored list is the stored list');
});

test('K342-4: a paused schedule\'s cadence that cannot read is refused naming its field — never saved with no words (§0.342 harness: a cadence that cannot read saved on a paused schedule)', () => {
    const paused = { ...SCHED, enabled: false };
    const r = k342_decide('PUT', { id: 'sch_1', frequency: 'Monthly' }, paused).refusal;
    assert.deepEqual(r, { status: 400, field: 'dayOfMonth', error: 'Monthly has no day picked.' });
    const t = k342_decide('PUT', { id: 'sch_1', frequency: 'Weekly', weekday: null }, paused).refusal;
    assert.deepEqual(t, { status: 400, field: 'weekday', error: 'Weekly has no day picked.' });
    assert.equal(k342_decide('PUT', { id: 'sch_1', frequency: 'Monthly', dayOfMonth: 3 }, paused).refusal, undefined, 'a whole cadence is taken while paused');
});

test('K342-5: a readable cadence on a schedule its run refuses (a held download, an entity it cannot export) is Not running, never Active (§0.342 harness: a readable cadence with a held destination said Active)', () => {
    const now = at('2026-12-07T00:00:00.000Z');
    const live = { ...SCHED, makerName: 'Ann Admin', makerStanding: null };
    const dl = X.scheduleStateOf({ ...live, destination: 'download' }, now);
    assert.deepEqual([dl.label, dl.tone, dl.running], ['Not running', 'warn', false]);
    assert.equal(dl.words, 'Destination: "download" (not offered for a schedule — edit it and pick Email).');
    const scope = X.scheduleStateOf({ ...live, scope: 'quotes' }, now);
    assert.deepEqual([scope.label, scope.running], ['Not running', false]);
});

test('K342-6: the screen\'s ask reads the caller\'s login — a takeover the server would refuse is refused before it is sent; a create emails its maker (§0.342 harness: the caller\'s login not read)', () => {
    // Its maker (Karen) is no Admin; Bo's untouched Save takes it over, and the server then asks whether it can run —
    // its one pick, Karen, cannot be emailed.
    const demoted = { ...SCHED, createdBy: 'user_k', recipientIds: ['usr_k'], makerName: 'Karen Smith', makerStanding: 'is no longer an Admin' };
    assert.deepEqual(X.exportScheduleRefusal({ id: 'sch_1' }, demoted, { roster: ROSTER, me: 'usr_b' }),
        { field: 'recipientIds', words: 'Pick an Admin to email — Karen Smith (not an Admin).' });
    // A new schedule sent with no picks emails its maker by the server's default — taken, as the server takes it.
    assert.equal(X.exportScheduleRefusal({ id: null, name: 'Nightly', scope: 'contacts', frequency: 'Daily', timeUtc: '02:00' }, null, { roster: ROSTER, me: 'usr_a' }), null);
});

test('K342-7: a completed erasure\'s refusal says every export leaves the person out too (§0.342 harness: a completed erasure\'s refusal says nothing of exports)', async () => {
    // The words export-dsr.mjs answers a change to a completed erasure with (409 completedErasure); since §0.342 every
    // export from Settings → Data leaves the person out (Jeff, 8 Dec: "Every export").
    const DR = await import(new URL('src/utils/dsrRules.js', ROOT).href);
    assert.equal(DR.ERASURE_DONE_WORDS, 'A completed erasure stays as it is until an Admin reopens it — a restore, every new backup and every export leave this person out by it.');
});

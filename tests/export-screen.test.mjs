// tests/export-screen.test.mjs
//
// Settings → Data → Export runs its schedules (state §0.342; OPEN_ITEMS §1 item 7.4 part 4e; Jeff, 8 Dec: "Picked Admins",
// "Stored, emailed link", "Next slot after save", "It stops", "7 days", "Yes, once", "Skip the presser"). The page said
// "Manual trigger available immediately", "Automated delivery (S3, SFTP, Snowflake) is on the roadmap" and "manual trigger
// only in this release; automated delivery coming soon"; its window saved a free-text cadence nothing ran, a Webhook and a
// Browser download nothing delivered, and `enabled` and `status` with every save. Here:
//   WORDS      what the page says now — and none of the old claims
//   FIELDS     when it runs: Daily, Weekly on a day, Monthly on a day 1–28, a time by the house TimeDropdown on the job's
//              15-minute step (never type="time"); a held value drawn as itself, disabled — RENDERED
//   PICKER     whom it emails: the active Admins, one with no address said; a held pick by name, never an id — RENDERED
//   SAVE       the window's save: the server's own rule asked first, said beside its field; an edit sends its changes
//              alone (never enabled, status or cadence); an untouched edit sends nothing; a stopped one takes it over — RUN
//   RUN NOW    one press per schedule; its run id held after an answer that proved nothing; "already in use" an earlier
//              press that ran; nothing said after an org switch — RUN
//   TOGGLE     an Enable that cannot run said and not sent; a takeover asked first, naming its own button — RUN
//   ROWS       a run's kind, status and file; a schedule's next run — RUN
//   DOWNLOAD   a run's file by a short signed link with the member's zone; its words kept until that file is had — RUN
//   WIRING     the panel waits for the team; an export's email opens it for an Admin only; in SUITES
// The screen's handlers are extracted from the source and run with their names handed in; its module-scope pieces are
// bundled by esbuild as the app builds them and rendered — no network, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, `missing: ${a.slice(0, 80)}`); const j = s.indexOf(b, i + a.length); assert.ok(j >= 0, `missing end: ${b.slice(0, 80)}`); return s.slice(i, j); };
const count = (s, x) => s.split(x).length - 1;
const unescape = (h) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const XS = await import(new URL('src/utils/exportSchedule.js', ROOT).href);
const XR = await import(new URL('src/utils/exportRun.js', ROOT).href);
const W = await import(new URL('src/utils/refusalWords.js', ROOT).href);
const { pressNoticeOf } = await import(new URL('src/utils/pressNotice.js', ROOT).href);

const FILE = 'src/Tabs/settings/data/ExportDetail.jsx';
const EX = read(FILE);
const require = createRequire(import.meta.url);
const SCREEN = (() => {
    const out = buildSync({ stdin: { contents: `export * from './${FILE}';`, resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '*/utils/storage', './storage'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const STORAGE = { dbFetch: async () => { throw new Error('no fetch here'); }, dbWrite: async () => ({ ok: false }), requestOrg: () => 'org_a', stillOrg: () => true };
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (/(\/utils\/storage|^\.\/storage)$/.test(id) ? STORAGE : require(id)), m, m.exports);
    return m.exports;
})();
const render = (C, props) => unescape(renderToStaticMarkup(createElement(C, props)));
const answerOf = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (body instanceof Error) throw body; return body; } });

const ME = { id: 'usr_me', clerkUserId: 'user_me', name: 'Ann Admin', role: 'Admin', active: true, email: 'ann@example.test' };
const NOMAIL = { id: 'usr_nm', clerkUserId: 'user_nm', name: 'Nia Nomail', role: 'Admin', active: true, email: '' };
const REP = { id: 'usr_rep', clerkUserId: 'user_rep', name: 'Karen Smith', role: 'User', active: true, email: 'karen@example.test' };
const ROSTER = [ME, NOMAIL, REP];
const SCHED = Object.freeze({ id: 'sch_1', name: 'Weekly accounts', scope: 'accounts', format: 'CSV', destination: 'email', frequency: 'Weekly', weekday: 1,
    dayOfMonth: null, timeUtc: '06:00', recipientIds: ['usr_me'], enabled: true, status: 'ok', createdBy: 'user_me', cadence: 'Weekly · Mondays 06:00 UTC',
    activeSince: '2026-12-01T00:00:00.000Z', lastSlotAt: null, makerName: 'Ann Admin', makerStanding: null, failureKind: null });

// ── WORDS ─────────────────────────────────────────────────────────────────────
test('WORDS: the page says a schedule runs, stores its file 7 days and emails the Admins picked a link — none of the old claims', () => {
    for (const old of ['manual trigger', 'Manual trigger', 'on the roadmap', 'coming soon', 'S3, SFTP, Snowflake', 'Run ad-hoc export', 'Browser download', 'Quarterly', 'On request'])
        assert.ok(!EX.includes(old), `REGRESSION: "${old}"`);
    assert.ok(!/value="webhook"/.test(EX) && !/<option[^>]*>\s*Webhook/.test(EX), 'REGRESSION: a webhook offered');
    assert.ok(!/type="time"/.test(EX), 'REGRESSION: the native time picker (CLAUDE.md memory: the house TimeDropdown)');
    assert.ok(EX.includes('sub="What it exports, when it runs, and which Admins are emailed a link to its file."'));
    assert.ok(EX.includes('desc={`Each runs at its time (UTC) and on Run now; its file is kept here ${EXPORT_FILE_DAYS} days and the Admins picked are emailed a link to this page. Times in your time (${zone}).`}'));
    assert.equal(SCREEN.RUN_HINT, 'It runs within about 15 minutes of its time. A new schedule, or one turned on again, first runs at its next time after the save — never at once; a run missed while the job was down runs once, late.');
    assert.ok(EX.includes("Each run's file is kept {EXPORT_FILE_DAYS} days in Recent activity below; the email holds no records — only a link to this page. People a completed GDPR erasure names are left out. A pick who is not an active Admin with an email address when it runs is skipped and named on the run."));
    assert.ok(EX.includes("{`Made by ${'makerName' in existing ? (existing.makerName || 'a member no longer here') : 'a maker not known'}. If its maker is no longer an active Admin, it stops until another Admin saves it.`}"));
    assert.ok(EX.includes("{stopped && <b style={{ marginLeft:6 }}>{existing.makerStanding != null ? 'Saving makes you its maker.' : 'Saving starts it again.'}</b>}"), 'moved by §0.342 review #7: a stop ending with no takeover says so');
    assert.ok(EX.includes('desc="Download a one-time export of any entity directly to your browser. People a completed GDPR erasure names are left out."'), 'the ad-hoc card names erasure');
    assert.ok(SCREEN.ERASURE_BACKUP_WORDS.includes('An export file a run stored before then keeps them until it is deleted, 7 days after its run, and is not handed out once this request is marked Completed (an Accounts file excepted — it names no person). Once this request is marked Completed, every new backup, every restore and every export from this page (a scheduled run, a Run now, a Download now) leave out'));
    // The header's ad-hoc button is gone (the card has its own); its words close by their own Close.
    assert.ok(!EX.includes('key="adhoc"'), 'REGRESSION: the header\'s second ad-hoc button');
    assert.ok(between(EX, '{adhocError && (', '\n                )}').includes('<button onClick={() => setAdhocError(null)}'), 'the ad-hoc words close by their own Close');
});

// ── FIELDS ────────────────────────────────────────────────────────────────────
const said = () => null;
test('FIELDS: Daily, Weekly on a day, Monthly on a day from 1 to 28 — the time by the TimeDropdown on the job\'s step, the next run in the member\'s time — RENDERED', () => {
    const F = SCREEN.ExportScheduleFields;
    const monthly = render(F, { draft: { frequency: 'Monthly', weekday: null, dayOfMonth: 28, timeUtc: '06:00' }, onChange: () => {}, held: null, zone: 'America/Chicago', said });
    const days = [...monthly.matchAll(/<option value="(\d+)"[^>]*>\d+<\/option>/g)].map((m) => Number(m[1]));
    assert.deepEqual(days, Array.from({ length: 28 }, (_, i) => i + 1), 'exactly the days 1 to 28');
    assert.ok(monthly.includes('Day of the month (UTC)') && !monthly.includes('Day of the week'));
    assert.ok(/Next run: .+ your time \(America\/Chicago\)\./.test(monthly), 'the next run in the member\'s time');
    assert.ok(monthly.includes(SCREEN.RUN_HINT));
    const weekly = render(F, { draft: { frequency: 'Weekly', weekday: 5, dayOfMonth: null, timeUtc: '22:00' }, onChange: () => {}, held: null, zone: 'UTC', said });
    assert.deepEqual([...weekly.matchAll(/<option value="(\d)"[^>]*>(\w+)<\/option>/g)].map((m) => m[2]), XS.WEEKDAYS.slice(), 'the seven days');
    assert.ok(weekly.includes('<option value="5" selected="">Friday</option>'));
    const daily = render(F, { draft: { frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: '02:00' }, onChange: () => {}, held: null, zone: 'UTC', said });
    assert.ok(!daily.includes('Day of the') && daily.includes('aria-label="Time of day (UTC)"'), 'Daily asks no day');
    assert.ok(EX.includes('stepMinutes={EXPORT_RUN_EVERY_MIN} clearable={false} ariaLabel="Time of day (UTC)"/>'), 'the job\'s 15-minute step, never cleared');
});

test('FIELDS: a value the lists lack is drawn as itself, disabled — a schedule saved before exports ran on one, a day off the list — RENDERED', () => {
    const F = SCREEN.ExportScheduleFields;
    const held = render(F, { draft: { frequency: null, weekday: null, dayOfMonth: null, timeUtc: null }, onChange: () => {}, held: 'Weekly · Mondays 06:00 UTC', zone: 'UTC', said });
    assert.ok(held.includes('<option value="__held__" disabled="" selected="">"Weekly · Mondays 06:00 UTC" (saved before exports ran on a schedule — pick one)</option>'), held.slice(0, 400));
    assert.ok(held.includes('No time is picked — pick when it runs.'), 'its note, no next run');
    const off = render(F, { draft: { frequency: 'Monthly', weekday: null, dayOfMonth: 31, timeUtc: '06:00' }, onChange: () => {}, held: null, zone: 'UTC', said });
    assert.ok(off.includes('<option value="__held__" disabled="" selected="">31 (not a day from 1 to 28)</option>'));
    const noDay = render(F, { draft: { frequency: 'Weekly', weekday: null, dayOfMonth: null, timeUtc: '06:00' }, onChange: () => {}, held: null, zone: 'UTC', said });
    assert.ok(noDay.includes('<option value="__held__" disabled="" selected="">No day picked</option>'));
    // Every held option of the window is its own value, disabled (CLAUDE.md: "X (not in your …)").
    const modal = between(EX, 'const NewExportModal = ', 'export const nextRunWords = ');
    assert.equal(count(modal, '<option value={HELD_VALUE} disabled>'), 3, 'Entity, Format, Destination');
    assert.equal(count(between(EX, 'export const ExportScheduleFields = ', 'export const RecipientsPicker = '), '<option value={HELD_VALUE} disabled>'), 3, 'Frequency, Day of the week, Day of the month');
    assert.ok(modal.includes('{`${heldShown(draft.destination)} (not offered — pick Email to run it)`}') && modal.includes('<option value="email">Email the Admins picked a link to this page</option>'));
});

// ── PICKER ────────────────────────────────────────────────────────────────────
test('PICKER: the active Admins offered — one with no address said as skipped; a held pick by name, never an id; a member gone said so — RENDERED', () => {
    const P = SCREEN.RecipientsPicker;
    const h = render(P, { ids: ['usr_me', 'usr_rep', 'usr_gone'], roster: ROSTER, onChange: () => {}, said });
    assert.ok(h.includes('Ann Admin</span>') && h.includes('Nia Nomail (no email — skipped until they have one)'));
    assert.ok(h.includes('Karen Smith (not an active Admin now)') && h.includes('A member no longer in this workspace'));
    assert.ok(!h.includes('usr_') && !h.includes('user_'), 'REGRESSION: an id drawn');
    assert.equal(count(h, 'type="checkbox"'), 4, 'two Admins, two held picks — the rep is never offered anew');
    assert.equal(count(h, 'checked=""'), 3, 'what the schedule holds is ticked');
    // Unticking a held pick takes it off; nothing re-adds it (it is drawn only while held).
    const got = [];
    const onChange = (v) => got.push(v);
    const pickerFn = between(EX, 'export const RecipientsPicker = ', '\nconst NewExportModal = ');
    assert.ok(pickerFn.includes('const live = (roster || []).filter(recipientEligible);') && pickerFn.includes('const held = ids.filter(id => !live.some(m => m.id === id));'));
    const toggle = new Function('ids', 'onChange', `${between(pickerFn, '    const toggle = ', ';\n')};\nreturn toggle;`)(['usr_me', 'usr_rep'], onChange);
    toggle('usr_rep', false);
    assert.deepEqual(got, [['usr_me']]);
    // A new schedule emails its maker by default (Jeff: "its maker by default"), when they may be emailed.
    assert.ok(EX.includes('const meEligible = !!me && (roster || []).some(m => m && m.id === me && recipientEligible(m));')
        && EX.includes('{ ...NEW_EXPORT_SCHEDULE, recipientIds: meEligible ? [me] : [] }'));
    assert.deepEqual([ME, NOMAIL, REP, { ...ME, active: false }, null].map(XS.recipientEligible), [true, true, false, false, false]);
});

// ── SAVE ──────────────────────────────────────────────────────────────────────
const saveOf = ({ existing = null, draft, name = 'Weekly accounts', stopped = false, answer = '' }) => {
    const did = { sent: [], said: [], refused: [], closed: 0, saving: [] };
    const fn = between(EX, '    const handleSave = async () => {', '\n    };\n\n    const heldScope') + '\n    };';
    const h = new Function('nameRef', 'setSaveError', 'existing', 'exportScheduleChanges', 'draft', 'stopped', 'onClose', 'exportScheduleRefusal', 'roster', 'me', 'setRefusal', 'setSaving', 'onSave', 'newId', 'EXPORT_SCHEDULE_FIELDS',
        `${fn}\nreturn handleSave;`)({ current: { value: name } }, (v) => did.said.push(v), existing, XS.exportScheduleChanges, draft, stopped, () => { did.closed++; },
        XS.exportScheduleRefusal, ROSTER, 'usr_me', (v) => did.refused.push(v), (v) => did.saving.push(v), async (b, id) => { did.sent.push([b, id]); return answer; }, 'sch_NEW', XS.EXPORT_SCHEDULE_FIELDS);
    return h().then(() => did);
};
test('SAVE: the server\'s rule asked first — said beside its field, nothing sent; an edit sends its changes alone; untouched, nothing; a stopped one takes it over — RUN', async () => {
    const draftOf = (s) => ({ scope: s.scope, format: s.format, destination: s.destination, frequency: s.frequency, weekday: s.weekday, dayOfMonth: s.dayOfMonth, timeUtc: s.timeUtc, recipientIds: s.recipientIds });
    const created = await saveOf({ draft: { ...XS.NEW_EXPORT_SCHEDULE, recipientIds: ['usr_me'] } });
    assert.deepEqual(created.sent, [[{ id: null, name: 'Weekly accounts', ...XS.NEW_EXPORT_SCHEDULE, recipientIds: ['usr_me'] }, 'sch_NEW']]);
    for (const k of ['enabled', 'status', 'cadence']) assert.ok(!(k in created.sent[0][0]), `REGRESSION: a create sends "${k}" — the server refuses it`);
    const noOne = await saveOf({ draft: { ...XS.NEW_EXPORT_SCHEDULE, recipientIds: [] } });
    assert.deepEqual([noOne.sent, noOne.refused.map((r) => r.field), noOne.saving], [[], ['recipientIds'], []], 'no Admin picked: said beside the picker, nothing sent');
    const rep = await saveOf({ draft: { ...XS.NEW_EXPORT_SCHEDULE, recipientIds: ['usr_rep'] } });
    assert.deepEqual([rep.sent, rep.refused], [[], [{ field: 'recipientIds', words: 'Send to: Karen Smith (not an Admin).' }]], 'by member name, never an id');
    const untouched = await saveOf({ existing: SCHED, draft: draftOf(SCHED) });
    assert.deepEqual([untouched.sent, untouched.closed], [[], 1], 'an untouched edit closes and sends nothing');
    const moved = await saveOf({ existing: SCHED, draft: { ...draftOf(SCHED), frequency: 'Monthly', dayOfMonth: 1 } });
    assert.deepEqual(moved.sent, [[{ id: 'sch_1', frequency: 'Monthly', dayOfMonth: 1 }, 'sch_NEW']], 'only what changed');
    const renamed = await saveOf({ existing: SCHED, draft: draftOf(SCHED), name: 'Monday accounts' });
    assert.deepEqual(renamed.sent, [[{ id: 'sch_1', name: 'Monday accounts' }, 'sch_NEW']]);
    // A schedule whose maker left: the untouched Save still sends — the save takes it over.
    const STOPPED = { ...SCHED, createdBy: 'user_gone', makerName: null, makerStanding: 'is no longer a member' };
    const taken = await saveOf({ existing: STOPPED, draft: draftOf(STOPPED), stopped: true });
    assert.deepEqual(taken.sent, [[{ id: 'sch_1' }, 'sch_NEW']], 'a takeover sends the schedule alone');
    // A held entity drawn as itself, untouched: its save sends nothing of it.
    const HELD = { ...SCHED, scope: 'quotes' };
    const keep = await saveOf({ existing: HELD, draft: draftOf(HELD), name: 'Renamed' });
    assert.deepEqual(keep.sent.map(([b]) => b), [{ id: 'sch_1', name: 'Renamed' }], 'an untouched held value is never sent');
    // The order: the clear, the rule, then the wait.
    const fn = between(EX, '    const handleSave = async () => {', '\n    };\n\n    const heldScope');
    assert.ok(fn.includes("setSaveError('');") && fn.indexOf("setSaveError('');") < fn.indexOf('const r = exportScheduleRefusal(') && fn.includes('if (r) { setRefusal(r); return; }') && fn.indexOf('if (r) { setRefusal(r); return; }') < fn.indexOf('setSaving(true);'));
});

// ── RUN NOW ───────────────────────────────────────────────────────────────────
const runNowOf = () => {
    const st = { sent: [], notices: [], runs: [{ id: 'run_old' }], schedules: [SCHED], busy: [], org: 'org_a', answers: [] };
    const busyScheds = { current: new Set() };
    const heldRunNow = { current: {} };
    let n = 0;
    const fn = between(EX, '    const handleRunNow = async (sched) => {', '\n    };\n') + '\n    };';
    const h = new Function('busyScheds', 'requestOrg', 'setBusyIds', 'heldRunNow', 'crypto', 'setPressNotices', 'pressNoticeOf', 'dbFetch', 'stillOrg',
        'maybeSaid', 'failureWords', 'landedBefore', 'setRuns', 'heardRefusal', 'refusalWords', 'setSchedules', 'runNowWords', 'runsWith', `${fn}\nreturn handleRunNow;`)(
        busyScheds, () => 'org_a', (v) => st.busy.push(v), heldRunNow, { randomUUID: () => `uuid-${++n}` },
        (f) => { st.notices = f(st.notices); }, pressNoticeOf,
        async (url, init) => { st.sent.push([url, init?.method || 'GET', init?.body ? JSON.parse(init.body) : undefined]); const a = st.answers.shift(); if (st.switchOn) st.org = 'org_b'; if (a instanceof Error) throw a; return a; },
        (o) => o === st.org, W.maybeSaid, W.failureWords, W.landedBefore,
        (f) => { st.runs = typeof f === 'function' ? f(st.runs) : f; }, W.heardRefusal, W.refusalWords,
        (f) => { st.schedules = f(st.schedules); }, SCREEN.runNowWords, SCREEN.runsWith);
    return { st, h, busyScheds, heldRunNow };
};
test('RUN NOW: its id held after an answer that proved nothing and sent again; "already in use" an earlier press that ran; a refusal said, the id dropped; landed, its run and schedule adopted and said — RUN', async () => {
    const r = runNowOf();
    r.st.answers.push(new TypeError('Failed to fetch'));
    await r.h(SCHED);
    assert.deepEqual(r.st.sent, [['/.netlify/functions/export-schedules?run=1', 'POST', { id: 'sch_1', runId: 'run_uuid-1' }]], '{ id, runId } alone');
    assert.deepEqual(r.st.notices.map((x) => [x.title, x.words]), [['Run now — "Weekly accounts"', 'It may have been run — reload the page to see whether it was: The server could not be reached.']]);
    assert.equal(r.heldRunNow.current.sch_1, 'run_uuid-1', 'the id held');
    // The press again: the same id; the server's "already in use" for this org — the earlier press ran.
    r.st.answers.push(answerOf(409, { error: 'That run id is already in use.', code: 'idInUse' }), answerOf(200, { runs: [{ id: 'run_uuid-1' }] }));
    await r.h(SCHED);
    assert.deepEqual(r.st.sent.slice(1).map(([u, m, b]) => [u, m, b?.runId]), [['/.netlify/functions/export-schedules?run=1', 'POST', 'run_uuid-1'], ['/.netlify/functions/export-runs', 'GET', undefined]]);
    assert.equal(r.st.notices[1].words, 'It already ran from an earlier press — see Recent activity.');
    assert.deepEqual([r.st.runs, r.heldRunNow.current.sch_1], [[{ id: 'run_uuid-1' }], undefined]);
    // The server's own refusal: said, the id given up.
    r.st.answers.push(answerOf(409, { error: 'This schedule stopped: it is no longer an Admin.', code: 'stopped' }));
    await r.h(SCHED);
    assert.deepEqual([r.st.notices[2].words, r.st.sent[3][2].runId, r.heldRunNow.current.sch_1], ['It did not run — This schedule stopped: it is no longer an Admin.', 'run_uuid-2', undefined]);
    // A 502: may have run — the id held.
    r.st.answers.push(answerOf(502, new SyntaxError('<html>')));
    await r.h(SCHED);
    assert.deepEqual([r.st.notices[3].words, r.heldRunNow.current.sch_1], ['It may have been run — reload the page to see whether it was: The server returned 502.', 'run_uuid-3']);
    // Landed: the run and the schedule as answered, said by the run's own words.
    const RUN = { id: 'run_uuid-3', scheduleId: 'sch_1', triggeredBy: 'user_me', status: 'ok', mailState: 'partial', missedNames: ['Nia Nomail'], unsureNames: [], errorMsg: 'Not sent to Nia Nomail (the mail service refused it).' };
    r.st.answers.push(answerOf(200, { outcome: 'partial', run: RUN, schedule: { ...SCHED, lastRunAt: '2026-12-08T03:00:00.000Z' } }));
    await r.h(SCHED);
    assert.deepEqual([r.st.runs[0], r.st.schedules[0].lastRunAt, r.heldRunNow.current.sch_1], [RUN, '2026-12-08T03:00:00.000Z', undefined]);
    assert.equal(r.st.notices[4].words, 'It ran: Sent — not to Nia Nomail. Not sent to Nia Nomail (the mail service refused it).');
    assert.equal(r.st.notices.length, 5, 'each press said once, kept until its ✕ (pressNoticeOf)');
});

test('RUN NOW: one request per schedule — a press while its request is out sends nothing; an answer after an org switch says nothing — RUN', async () => {
    const r = runNowOf();
    r.busyScheds.current.add('sch_1');
    await r.h(SCHED);
    assert.deepEqual([r.st.sent, r.st.notices], [[], []], 'REGRESSION: a second press while the first is out');
    r.busyScheds.current.clear();
    r.st.switchOn = true;
    r.st.answers.push(answerOf(200, { run: { id: 'run_x', status: 'ok', mailState: 'sent' }, schedule: SCHED }));
    await r.h(SCHED);
    assert.deepEqual([r.st.notices, r.st.runs], [[], [{ id: 'run_old' }]], 'REGRESSION: another org\'s answer said on this one\'s screen');
    assert.deepEqual([...r.busyScheds.current], [], 'let go of, whatever the answer');
    // The row's links share the busy look; Edit too (§0.342 U33).
    assert.ok(EX.includes("title={isBusy ? 'Saving…' : s.enabled ? 'Runs once now; its next scheduled run is unchanged' : 'Runs once now; the schedule stays paused'}>Run now</span>"));
});

// ── TOGGLE ────────────────────────────────────────────────────────────────────
test('TOGGLE: an Enable that cannot run is said and not sent; a press over a schedule whose maker left is asked first, naming its own button — RUN', () => {
    const did = { flipped: [], said: [], asked: [] };
    const fn = between(EX, '    const askToggle = (sched) => {', '\n    };\n') + '\n    };';
    const h = new Function('busyScheds', 'exportScheduleRefusal', 'roster', 'me', 'errorSched', 'setActionError', 'showConfirm', 'handleToggle', `${fn}\nreturn askToggle;`)(
        { current: new Set() }, XS.exportScheduleRefusal, ROSTER, 'usr_me', { current: null }, (v) => did.said.push(v),
        (msg, ok, danger, labels) => did.asked.push([msg, danger, labels, ok]), (s) => did.flipped.push(s.id));
    h({ ...SCHED, enabled: false, recipientIds: ['usr_rep'] });
    assert.deepEqual([did.flipped, did.said], [[], ['"Weekly accounts" was not enabled — Pick an Admin to email — Karen Smith (not an Admin).']]);
    h({ ...SCHED, enabled: false, frequency: null, weekday: null, timeUtc: null });
    assert.equal(did.said[1], '"Weekly accounts" was not enabled — Pick when it runs first — this schedule was saved before exports ran on a schedule.');
    h({ ...SCHED, enabled: false });
    h(SCHED);
    assert.deepEqual(did.flipped, ['sch_1', 'sch_1'], 'a runnable Enable and a Pause go to the flip');
    h({ ...SCHED, makerName: 'Bo Gone', makerStanding: 'is deactivated' });
    assert.deepEqual(did.asked.map(([m, d, l]) => [m, d, l]), [['Bo Gone, who made "Weekly accounts", is deactivated. Pausing it makes you its maker.', false, { confirm: 'Pause and take over' }]], 'never the red Delete');
    did.asked[0][3]();
    assert.deepEqual(did.flipped, ['sch_1', 'sch_1', 'sch_1'], 'the flip on its confirm');
    assert.ok(EX.includes('<span onClick={() => askToggle(s)} '), 'the row asks first');
});

// ── ROWS ──────────────────────────────────────────────────────────────────────
test('ROWS: a run\'s kind, status and file; a schedule\'s next run; a Run now\'s words — RUN', () => {
    const NOW = '2026-12-08T03:00:00.000Z';
    assert.deepEqual([{ triggeredBy: 'export-job', scheduleId: 'sch_1' }, { triggeredBy: 'user_me', scheduleId: 'sch_1' }, { triggeredBy: 'user_me', scheduleId: null }, null].map(XR.runKindOf), ['slot', 'runNow', 'adhoc', null]);
    const st = (r) => { const s = XR.runStatusOf(r, NOW); return [s.label, s.tone]; };
    assert.deepEqual(st({ status: 'running', createdAt: '2026-12-08T02:50:00.000Z', triggeredBy: 'export-job' }), ['Running…', 'info']);
    assert.deepEqual(st({ status: 'running', createdAt: '2026-12-08T02:40:00.000Z', triggeredBy: 'export-job' }), ['Not finished', 'warn'], 'past 15 minutes: never Running… for ever');
    assert.deepEqual(st({ status: 'ok', triggeredBy: 'user_me', scheduleId: null }), ['Done', 'ok']);
    assert.deepEqual(st({ status: 'failed', triggeredBy: 'user_me', scheduleId: null }), ['Failed', 'danger']);
    assert.deepEqual(st({ status: 'ok', mailState: 'sent', triggeredBy: 'export-job', scheduleId: 's' }), ['Sent', 'ok']);
    assert.deepEqual(st({ status: 'ok', mailState: 'partial', missedNames: ['Bo', 'Cy'], triggeredBy: 'export-job', scheduleId: 's' }), ['Sent — not to Bo, Cy', 'warn']);
    assert.deepEqual(st({ status: 'ok', mailState: 'partial', missedNames: [], unsureNames: ['Bo'], triggeredBy: 'export-job', scheduleId: 's' }), ['Sent — may have reached Bo', 'warn']);
    assert.deepEqual(st({ status: 'failed', mailState: 'unknown', triggeredBy: 'export-job', scheduleId: 's' }), ['May have been sent', 'warn'], 'never "Failed" over a send that may have gone');
    assert.deepEqual(st({ status: 'failed', mailState: null, triggeredBy: 'export-job', scheduleId: 's' }), ['Failed', 'danger']);
    const file = (r) => XR.runFileOf(r).label;
    assert.deepEqual([file({ scheduleId: null, triggeredBy: 'u', status: 'ok' }), file({ scheduleId: 's', hasFile: true }), file({ scheduleId: 's', hasFile: false, fileGone: true }), file({ scheduleId: 's', hasFile: false, fileGone: false })],
        ['Handed over', 'Download', 'Deleted 7 days after its run', '—']);
    assert.equal(XR.runFileOf({ scheduleId: 's', hasFile: 'true' }).download, false, 'only a true the server answered');
    // The Next run column.
    const next = (s) => SCREEN.nextRunWords(s, NOW, 'UTC');
    assert.equal(next({ ...SCHED, enabled: false }), 'Paused');
    assert.equal(next({ ...SCHED, makerStanding: 'is deactivated' }), '— (stops)');
    assert.equal(next({ ...SCHED, frequency: null, weekday: null, timeUtc: null }), '—');
    assert.equal(next({ ...SCHED, retrying: { attempt: 1, of: 3 } }), "Trying again on the job's next pass (attempt 2 of 3)");
    assert.equal(next({ ...SCHED, frequency: 'Daily', weekday: null, timeUtc: '02:00', activeSince: '2026-12-07T00:00:00.000Z', lastSlotAt: '2026-12-07T02:00:00.000Z' }).startsWith('Due now (missed '), true);
    assert.equal(next({ ...SCHED, frequency: 'Daily', weekday: null, timeUtc: '02:00', activeSince: '2026-12-08T02:30:00.000Z' }).startsWith('Due now'), false, 'a slot at or before the save is never due');
    assert.equal(SCREEN.runNowWords(null, NOW), 'It ran — reload the page to see its run.');
    assert.equal(SCREEN.runNowWords({ run: { status: 'ok', mailState: 'sent', triggeredBy: 'u', scheduleId: 's' } }, NOW), 'It ran: Sent.');
    // The table draws them.
    for (const x of ['{nextRunWords(s, now, zone)}', 'const st = runStatusOf(r, now); const file = runFileOf(r);', '<DPill tone={st.tone}>{st.label}</DPill>', '{runByWords(r, schedules)}',
        "['When','Name','By','Status','Rows','Format','Size','Duration','File']", "['Name','Entity','When it runs','Email to','Format','Last run','Next run','Status','']"])
        assert.ok(EX.includes(x), x);
    assert.ok(EX.includes("roster.find(m => m && m.id === id)?.name || 'A member no longer here'"), 'Email to by name, never an id');
    assert.ok(EX.includes('const runningCount = schedules.filter(s => scheduleStateOf(s, now).running).length;') && EX.includes('{failing.map(f => { const st = scheduleStateOf(f, now); return ('), 'the badge counts what runs; every failing schedule listed');
});

// ── DOWNLOAD ──────────────────────────────────────────────────────────────────
test('DOWNLOAD: a run\'s file by its short signed link, the member\'s zone asked; its words kept until that file is had; nothing after a switch; one at a time — RUN', async () => {
    const did = { asked: [], banner: null, drawn: [] };
    const fn = between(EX, '    const handleDownload = async (r) => {', '\n    };\n') + '\n    };';
    const downloading = { current: null };
    let answer = '';
    const h = new Function('downloading', 'requestOrg', 'downloadByLink', 'zone', 'setDownloadError', 'setDownloadingId', `${fn}\nreturn handleDownload;`)(
        downloading, () => 'org_a', async (path, asked) => { did.asked.push([path, asked]); return answer; }, 'America/Chicago',
        (v) => { did.banner = typeof v === 'function' ? v(did.banner) : v; }, (v) => did.drawn.push(v));
    const RUN = { id: 'xr_0123456789abcdef01234567', name: 'Weekly accounts · 2026-12-08 06:00 UTC' };
    answer = 'This file was deleted 7 days after its run.';
    await h(RUN);
    assert.deepEqual(did.asked, [['/.netlify/functions/export-runs?id=xr_0123456789abcdef01234567&link=1&zone=America%2FChicago', 'org_a']]);
    assert.deepEqual(did.banner, { id: RUN.id, words: '"Weekly accounts · 2026-12-08 06:00 UTC" was not downloaded — This file was deleted 7 days after its run.' });
    assert.deepEqual(did.drawn, [RUN.id, null], 'drawn while it is out, then let go');
    answer = '';
    await h({ id: 'xr_other', name: 'x' });
    assert.equal(did.banner.id, RUN.id, 'another file had: the words about this one stand');
    await h(RUN);
    assert.equal(did.banner, null, 'that file had: its words go');
    answer = null;
    did.banner = { id: 'b', words: 'w' };
    await h(RUN);
    assert.deepEqual(did.banner, { id: 'b', words: 'w' }, 'after a switch: nothing said');
    downloading.current = 'busy';
    await h(RUN);
    assert.equal(did.asked.length, 4, 'one at a time');
    assert.ok(EX.includes("import { downloadByLink } from '../../../utils/signedDownload.js';") && !EX.includes('data.url'), 'the one link rule, never a copy');
});

// ── WIRING ────────────────────────────────────────────────────────────────────
test('WIRING: the panel waits for the team; an export\'s email opens it for an Admin, anyone else told; in SUITES', () => {
    const av = read('src/Tabs/AdminView.jsx');
    assert.ok(av.includes("if (id === 'export')   return <PanelGate id=\"export\" onBack={onBack}><ExportDetail   onBack={onBack}/></PanelGate>;"));
    assert.ok(read('src/utils/listLoads.js').includes("    export: ['users'],"));
    const app = read('src/App.jsx');
    const opener = between(app, "        if (link.kind === 'exports' || link.kind === 'backups') {", '\n        }');
    assert.ok(opener.includes("if (userRole !== 'Admin') { setUndoToast({ error: APP_LINK_WORDS[link.kind] }); return; }") && opener.includes("userRole !== 'Admin'") && opener.indexOf("userRole !== 'Admin'") < opener.indexOf("setSettingsOpenPanel(link.kind === 'backups' ? 'backup' : 'export');"), 'REGRESSION: the export page opened for a member who is no Admin');
    assert.ok(app.includes('doneWithAppLink();') && app.indexOf("if (link.kind === 'exports' || link.kind === 'backups') {") > app.indexOf('doneWithAppLink();'), 'after the org check');
    assert.ok(EX.includes('const { settings, currentUserId, showConfirm, setPressNotices } = useApp();') && EX.includes('const roster = settings?.users || [];') && EX.includes('const me = currentUserId || null;'), 'the context read by key');
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/export-screen.test.mjs'), 'SUITES runs this file');
});

// ── §0.342's review (five lenses, two skeptics a finding) ─────────────────────────────────────────────────────────────
test('REVIEW #11, #12: a run says what happened — an ad-hoc run that failed handed nothing over; a run that emailed no one is not "Sent" — RUN', () => {
    const file = (r) => XR.runFileOf(r).label;
    assert.deepEqual([file({ scheduleId: null, triggeredBy: 'u', status: 'ok' }), file({ scheduleId: null, triggeredBy: 'u', status: 'failed' }), file({ scheduleId: null, triggeredBy: 'u', status: 'running' })],
        ['Handed over', '—', '—']);
    const PRESSER = { status: 'ok', mailState: 'sent', sentNames: [], triggeredBy: 'user_me', scheduleId: 's', errorMsg: 'not mailed: Ann Admin (pressed Run now)' };
    const st = XR.runStatusOf(PRESSER, '2026-12-08T03:00:00.000Z');
    assert.deepEqual([st.label, st.tone], ['Done — no one emailed', 'info']);
    assert.equal(SCREEN.runNowWords({ run: PRESSER }, '2026-12-08T03:00:00.000Z'), 'It ran: Done — no one emailed. Not mailed: Ann Admin (pressed Run now)');
    assert.equal(XR.runStatusOf({ ...PRESSER, sentNames: ['Bo Admin'] }, null).label, 'Sent');
});

test('REVIEW #13: a paused schedule\'s window promises no next run — RENDERED', () => {
    const F = SCREEN.ExportScheduleFields;
    const draft = { frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: '02:00' };
    const paused = render(F, { draft, onChange: () => {}, held: null, zone: 'UTC', said, enabled: false });
    assert.ok(!paused.includes('Next run:') && paused.includes('Paused — it runs at its time once enabled.'), paused);
    assert.ok(render(F, { draft, onChange: () => {}, held: null, zone: 'UTC', said, enabled: true }).includes('Next run:'));
    assert.ok(EX.includes('enabled={existing ? existing.enabled === true : true}'), 'the window hands it the schedule\'s own');
});

test('REVIEW #7, #14: a \'maker\'-stopped row\'s untouched Save sends; the server\'s refusal over a field is said beside it — RUN', async () => {
    assert.ok(EX.includes("const stopped = !!existing && (existing.failureKind === 'maker' || existing.makerStanding != null);"), 'a stop stands until a save, its maker an Admin again or not');
    const draftOf = (s) => ({ scope: s.scope, format: s.format, destination: s.destination, frequency: s.frequency, weekday: s.weekday, dayOfMonth: s.dayOfMonth, timeUtc: s.timeUtc, recipientIds: s.recipientIds });
    const back = { ...SCHED, failureKind: 'maker', status: 'failing', makerStanding: null };
    assert.deepEqual((await saveOf({ existing: back, draft: draftOf(back), stopped: true })).sent, [[{ id: 'sch_1' }, 'sch_NEW']]);
    const words = 'The schedule was not saved — Send to: Bo Admin (deactivated).';
    const field = await saveOf({ existing: SCHED, draft: draftOf(SCHED), name: 'Renamed', answer: { words, field: 'recipientIds' } });
    assert.deepEqual([field.refused, field.said], [[{ field: 'recipientIds', words }], ['']], 'beside the picker, not over the buttons');
    const none = await saveOf({ existing: SCHED, draft: draftOf(SCHED), name: 'Renamed', answer: { words, field: 'createdBy' } });
    assert.deepEqual([none.refused, none.said], [[], ['', words]], 'a field the window does not draw: over the buttons');
    const text = await saveOf({ existing: SCHED, draft: draftOf(SCHED), name: 'Renamed', answer: 'The schedule may have been saved.' });
    assert.deepEqual(text.said, ['', 'The schedule may have been saved.']);
    const fn = between(EX, '    const saveSchedule = async (payload, newId) => {', '\n    };\n');
    assert.ok(fn.includes("return typeof refused?.field === 'string' ? { words, field: refused.field } : words;"), 'a heard refusal over a field answered with its field');
});

test('REVIEW #10: Recent activity holds every run whose file is still kept, beside the newest 20 — the 7 days it promises', () => {
    const runs = read('netlify/functions/export-runs.mjs');
    assert.ok(runs.includes('const rows = await runsOut(orgId, { limit: 20, withFiles: true });'), 'the page\'s read');
    const out = read('netlify/functions/_exportRun.mjs');
    const fn = between(out, 'export async function runsOut(', '\n}\n');
    assert.ok(fn.includes('withFiles ? or(newest, HOLDS_FILE)'), fn);
    assert.ok(EX.includes('Ad-hoc and scheduled runs — the newest 20, and every run whose file is still kept.'), 'said as it is');
});

// ── §0.342 harness survivors, group C ──
// Each test below holds one line of src/Tabs/settings/data/ExportDetail.jsx that the mutation harness changed while every
// suite still passed. The window (NewExportModal, at module scope but not exported) is bundled from the file as it stands,
// with one export line added, and rendered; the screen's handlers and its table's row are taken from the source and run
// with their names handed in, as the tests above do.
const k342_esbuild = require('esbuild');
let k342_modalBuilt = null;
const k342_Modal = () => {
    if (k342_modalBuilt) return k342_modalBuilt;
    const src = readFileSync(new URL(FILE, ROOT), 'utf8') + '\nexport { NewExportModal as K342NewExportModal };\n';
    const out = buildSync({ stdin: { contents: src, resolveDir: fileURLToPath(new URL('src/Tabs/settings/data/', ROOT)), sourcefile: 'ExportDetail.jsx', loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '*/utils/storage', './storage'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const STORAGE = { dbFetch: async () => { throw new Error('no fetch here'); }, dbWrite: async () => ({ ok: false }), requestOrg: () => 'org_a', stillOrg: () => true };
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (/(\/utils\/storage|^\.\/storage)$/.test(id) ? STORAGE : require(id)), m, m.exports);
    k342_modalBuilt = m.exports.K342NewExportModal;
    assert.equal(typeof k342_modalBuilt, 'function', 'the window bundled');
    return k342_modalBuilt;
};
const k342_modal = (existing) => render(k342_Modal(), { onClose: () => {}, onSave: async () => '', existing, roster: ROSTER, me: 'usr_me', zone: 'UTC' });
const k342_box = (html, name) => { const m = html.match(new RegExp(`<input type="checkbox"([^>]*)/><span>${name}</span>`)); assert.ok(m, `no box for ${name}`); return m[1].includes('checked=""'); };

test('K342-8: a new schedule\'s window starts with its maker ticked, when they may be emailed — RENDERED (§0.342 harness: a new schedule\'s default emails no one)', () => {
    const h = k342_modal(null);
    assert.equal(k342_box(h, 'Ann Admin'), true, 'its maker (an active Admin) picked by default');
    assert.equal(k342_box(h, 'Nia Nomail \\(no email — skipped until they have one\\)'), false, 'no one else');
    // The member opening it is no Admin: nobody is picked for them.
    const rep = render(k342_Modal(), { onClose: () => {}, onSave: async () => '', existing: null, roster: ROSTER, me: 'usr_rep', zone: 'UTC' });
    assert.equal(k342_box(rep, 'Ann Admin'), false);
});

test('K342-9: a held entity is drawn selected as itself, disabled — never the first entity — RENDERED (§0.342 harness: a held entity drawn as the first entity)', () => {
    const h = k342_modal({ ...SCHED, scope: 'quotes' });
    assert.ok(h.includes('<option value="__held__" disabled="" selected="">"quotes" (not an entity it exports)</option>'), 'the held entity is the one shown');
    assert.ok(!h.includes('<option value="accounts" selected="">'), 'REGRESSION: Accounts drawn over a held entity');
    // An entity on the list is drawn as itself.
    assert.ok(k342_modal(SCHED).includes('<option value="accounts" selected="">Accounts</option>'));
});

test('K342-10: the window\'s Name takes no more than its column — RENDERED (§0.342 harness: a schedule\'s name typed past its column)', async () => {
    const { COLUMN_MAX } = await import(new URL('src/utils/columnFit.js', ROOT).href);
    const max = COLUMN_MAX['export_schedules.name'];
    assert.ok(Number.isInteger(max) && max > 0);
    const input = k342_modal(null).match(/<input[^>]*placeholder="e\.g\. Weekly accounts"[^>]*\/>/);
    assert.ok(input, 'the Name input drawn');
    assert.ok(input[0].includes(`maxLength="${max}"`), input[0]);
});

test('K342-11: a schedule that cannot run shows no next run — Maker not known, Not running (§0.342 harness: a schedule that cannot run shows a next run)', () => {
    const NOW = '2026-12-08T03:00:00.000Z';
    const { makerName: _n, makerStanding: _s, ...unknown } = SCHED;   // the GET's maker labels absent: the read failed
    assert.equal(XS.scheduleStateOf(unknown, NOW).label, 'Maker not known');
    assert.equal(SCREEN.nextRunWords(unknown, NOW, 'UTC'), '—');
    const held = { ...SCHED, destination: 'download' };
    assert.equal(XS.scheduleStateOf(held, NOW).label, 'Not running');
    assert.equal(SCREEN.nextRunWords(held, NOW, 'UTC'), '—');
    // A Failing one still names its next run (it is tried again at its time).
    assert.notEqual(SCREEN.nextRunWords({ ...SCHED, status: 'failing', failureKind: 'mail' }, NOW, 'UTC'), '—');
});

test('K342-12: the failing banner lists every schedule in danger by its state — a stopped or stopping one, never a paused one — RUN (§0.342 harness: the failing banner leaves out a stopped schedule)', () => {
    const line = between(EX, 'const failing    = ', '\n');
    const failingOf = new Function('schedules', 'scheduleStateOf', 'now', `${line}\nreturn failing;`);
    const rows = [
        { ...SCHED, id: 'leaving', makerName: 'Bo Gone', makerStanding: 'is deactivated', status: 'ok' },   // stops at its next run
        { ...SCHED, id: 'stopped', failureKind: 'maker', status: 'ok', lastError: 'Stopped.' },
        { ...SCHED, id: 'paused', enabled: false, status: 'failing', failureKind: 'mail' },
        { ...SCHED, id: 'fine' },
        { ...SCHED, id: 'mail', status: 'failing', failureKind: 'mail' },
    ];
    assert.deepEqual(failingOf(rows, XS.scheduleStateOf, new Date('2026-12-08T03:00:00.000Z')).map((s) => s.id), ['leaving', 'stopped', 'mail']);
});

test('K342-13: Recent activity offers Download only for a run whose file is kept — a deleted one says so — RENDERED (§0.342 harness: a Download offered on a run whose file is gone)', () => {
    const jsx = between(EX, 'const st = runStatusOf(r, now); const file = runFileOf(r); return (', '\n                            ); })}').slice('const st = runStatusOf(r, now); const file = runFileOf(r); return ('.length);
    const code = k342_esbuild.transformSync(`const k342_row = (r, i) => { const st = runStatusOf(r, now); const file = runFileOf(r); return (${jsx}); };`, { loader: 'jsx', jsx: 'transform' }).code;
    const T = new Proxy({}, { get: () => '#000' });
    const DPill = ({ children }) => createElement('span', null, children);
    const rowOf = new Function('React', 'runStatusOf', 'runFileOf', 'now', 'runs', 'T', 'fmtTs', 'runByWords', 'schedules', 'DPill', 'fmtSize', 'handleDownload', 'downloadingId', `${code}\nreturn k342_row;`)(
        require('react'), XR.runStatusOf, XR.runFileOf, '2026-12-08T07:00:00.000Z', [1, 2], T, () => 'when', () => 'by', [SCHED], DPill, () => 'size', () => {}, null);
    const cell = (r) => { const h = renderToStaticMarkup(createElement('table', null, createElement('tbody', null, rowOf(r, 0)))); return h.slice(h.lastIndexOf('<td')); };
    const base = { id: 'xr_1', name: 'Weekly accounts', scheduleId: 'sch_1', triggeredBy: 'export-job', status: 'ok', mailState: 'sent', format: 'CSV', rowCount: 3 };
    const gone = cell({ ...base, hasFile: false, fileGone: true });
    assert.ok(gone.includes('Deleted 7 days after its run') && !gone.includes('Download'), gone);
    assert.ok(cell({ ...base, hasFile: true }).includes('>Download</span>'), 'a kept file is offered');
    assert.ok(!cell({ ...base, hasFile: false, fileGone: false }).includes('Download'), 'no file yet: none offered');
});

test('K342-14: Run now\'s "already in use" answered after an org switch says nothing and adopts no runs on the new org\'s screen — RUN (§0.342 harness: "already in use" after an org switch said and adopted)', async () => {
    const r = runNowOf();
    r.heldRunNow.current.sch_1 = 'run_held';
    r.st.switchOn = true;
    r.st.answers.push(answerOf(409, { error: 'That run id is already in use.', code: 'idInUse' }), answerOf(200, { runs: [{ id: 'run_held' }] }));
    await r.h(SCHED);
    assert.deepEqual(r.st.sent.map(([u, m]) => [u, m]), [['/.netlify/functions/export-schedules?run=1', 'POST'], ['/.netlify/functions/export-runs', 'GET']]);
    assert.deepEqual([r.st.notices, r.st.runs], [[], [{ id: 'run_old' }]], 'REGRESSION: the old org\'s runs and words on the new org\'s screen');
    assert.equal(r.heldRunNow.current.sch_1, undefined, 'the id given up: that press ran');
});

test('K342-15: a Download answered after an org switch leaves this file\'s words as they stand — RUN (§0.342 harness: a switch away clears this file\'s words)', async () => {
    const fn = between(EX, '    const handleDownload = async (r) => {', '\n    };\n') + '\n    };';
    const st = { banner: null };
    const h = new Function('downloading', 'requestOrg', 'downloadByLink', 'zone', 'setDownloadError', 'setDownloadingId', `${fn}\nreturn handleDownload;`)(
        { current: null }, () => 'org_a', async () => null, 'UTC', (v) => { st.banner = typeof v === 'function' ? v(st.banner) : v; }, () => {});
    const RUN = { id: 'xr_1', name: 'Weekly accounts' };
    st.banner = { id: 'xr_1', words: '"Weekly accounts" was not downloaded — gone.' };
    await h(RUN);
    assert.deepEqual(st.banner, { id: 'xr_1', words: '"Weekly accounts" was not downloaded — gone.' }, 'REGRESSION: an answer after a switch cleared words on the new org\'s screen');
});

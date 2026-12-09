// tests/export-run.test.mjs
//
// An export run is one rule (state §0.342; OPEN_ITEMS §1 item 7.4 part 4e — Jeff, 8 Dec: "Every export", "At most once",
// "Its recipients", "Skip the presser", "Accept all"). src/utils/exportRun.js is read by _exportRun.mjs (the scheduled
// run and Run now), export-runs.mjs (the ad-hoc file) and the screen (the words). Pure.
//
// Before: an ad-hoc export handed over every row of its table — an erased person included; a run had no recipients,
// no mail state, and no rule for a send whose answer never came.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../src/utils/exportRun.js';
import { erasedPlan, erasedEmailsOf, activeAddressesOf } from '../src/utils/backupRestore.js';
import { EXPORT_SCOPES } from '../src/utils/exportSchedule.js';
import { runByWords } from '../src/utils/runMaker.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');

// ── A WHOLE ORG, ONE PERSON ERASED ───────────────────────────────────────────
// Jane (jane@x.com) is erased: a contact and a lead. Bo (bo@x.com) is erased but an active member holds his address.
const ERASURES = [
    { type: 'erasure', status: 'completed', subject: 'jane@x.com' },
    { type: 'erasure', status: 'completed', subject: 'bo@x.com' },
    { type: 'erasure', status: 'completed', subject: 'no address here' },
    { type: 'erasure', status: 'pending', subject: 'kim@x.com' },
];
const FULL = {
    accounts: [{ id: 'a1', accountName: 'Acme', email: 'jane@x.com' }],
    contacts: [
        { id: 'c1', firstName: 'Jane', lastName: 'Doe', email: 'jane@x.com' },
        { id: 'c2', firstName: 'Kim', lastName: 'Lee', email: 'kim@x.com' },
        { id: 'c3', firstName: 'Bo', lastName: 'Bell', email: 'bo@x.com' },
    ],
    leads: [{ id: 'l1', firstName: 'Jane', lastName: 'Doe', email: 'Jane <jane@x.com>' }, { id: 'l2', email: 'zed@x.com' }],
    users: [{ id: 'u1', email: 'bo@x.com', active: true, profile: {} }, { id: 'u2', email: 'old@x.com', active: false, profile: { personalEmail: 'jane@x.com' } }],
    opportunities: [
        { id: 'o1', contactIds: ['c1', 'c2'], contacts: 'Jane Doe, Kim Lee' },
        { id: 'o2', contactIds: ['c2'], contacts: 'Kim Lee' },
    ],
    tasks: [
        { id: 't1', contactId: 'c1', contacts: [{ id: 'c1', name: 'Jane Doe' }] },
        { id: 't2', contactId: 'c2', contacts: [{ id: 'c1', name: 'Jane Doe' }, { id: 'c2', name: 'Kim Lee' }] },
        { id: 't3', contactId: null, contacts: [] },
    ],
    activities: [
        { id: 'ac1', emailFrom: 'jane@x.com' },
        { id: 'ac2', contactId: 'c1', contactIds: ['c1'] },
        { id: 'ac3', contactId: 'c2', contactIds: ['c1', 'c2'], leadId: 'l1' },
        { id: 'ac4', emailTo: '["kim@x.com"]' },
    ],
    quotes: [{ id: 'q1', billingContact: 'Jane Doe' }],
    dispatch: {
        technicians: [{ id: 'tech1', email: 'tech@x.com' }],
        customers: [{ id: 'cu1', contactEmail: 'jane@x.com' }, { id: 'cu2', contactEmail: 'kim@x.com' }],
        serviceLocations: [{ id: 'sl1', customerId: 'cu1' }],
        jobs: [{ id: 'j1', customerId: 'cu1' }],
        jobLineItems: [], jobStatusHistory: [],
    },
};

// What the run reads for a scope, out of the whole org: the plan's tables, the erasures when it reads them.
function readFor(scope) {
    const tables = {};
    for (const t of R.READ_PLAN[scope].tables) {
        if (t === 'technicians' || t === 'customers') (tables.dispatch ||= {})[t] = FULL.dispatch[t];
        else tables[t] = FULL[t];
    }
    if (R.READ_PLAN[scope].erasures) tables.erasures = ERASURES;
    return tables;
}

test('the lists: one read plan a scope — accounts alone, every other scope with the five person tables and the erasures', () => {
    assert.deepEqual(Object.keys(R.READ_PLAN), [...EXPORT_SCOPES]);
    assert.deepEqual(R.READ_PLAN.accounts, { tables: ['accounts'], erasures: false });
    for (const s of EXPORT_SCOPES.filter((x) => x !== 'accounts')) {
        assert.deepEqual(R.READ_PLAN[s], { tables: [...new Set([s, ...R.PERSON_TABLES])], erasures: true }, s);
    }
    assert.deepEqual([...R.PERSON_TABLES], ['contacts', 'leads', 'users', 'technicians', 'customers']);
    assert.deepEqual([...R.MAIL_STATES], ['marked', 'sent', 'partial', 'unknown', 'refused']);
    assert.equal(R.EXPORT_JOB_MAKER, 'export-job');
    assert.equal(R.EXPORT_JOB_NAME, 'Export job');
    assert.equal(R.EXPORT_MAX_ATTEMPTS, 3);
    assert.ok(Object.isFrozen(R.READ_PLAN) && Object.isFrozen(R.MAIL_STATES) && Object.isFrozen(R.FAILURE_WHY));
});

test('T1 every scope\'s file from its read plan is the full snapshot\'s rows for that scope — the erasure rule needs nothing the plan leaves out', () => {
    const full = erasedPlan(FULL, erasedEmailsOf(ERASURES), { active: activeAddressesOf(FULL.users) });
    for (const scope of EXPORT_SCOPES) {
        const plan = R.exportPlan(scope, readFor(scope));
        assert.deepEqual(plan.rows, full.entities[scope], scope);
    }
    // The fixture does leave someone out of each scope but accounts — T1 proves something.
    assert.deepEqual(R.exportPlan('contacts', readFor('contacts')).rows.map((r) => r.id), ['c2', 'c3'], 'Jane out; Bo kept (an active member holds his address)');
    assert.deepEqual(R.exportPlan('leads', readFor('leads')).rows.map((r) => r.id), ['l2'], 'a display name around the address read');
    assert.deepEqual(R.exportPlan('tasks', readFor('tasks')).rows.map((r) => r.id), ['t2', 't3']);
    assert.deepEqual(R.exportPlan('activities', readFor('activities')).rows.map((r) => r.id), ['ac3', 'ac4']);
    assert.deepEqual(R.exportPlan('opportunities', readFor('opportunities')).rows[0], { id: 'o1', contactIds: ['c2'], contacts: 'Kim Lee' });
});

test('accounts: every row untouched, nothing counted — an erasure does not reach an account', () => {
    const plan = R.exportPlan('accounts', { accounts: FULL.accounts });
    assert.equal(plan.rows, FULL.accounts);
    assert.equal(plan.counts, null);
});

test('the counts: only what THIS file lost, with the active-kept and the erasures naming no address — said in the audit row\'s words', () => {
    const c = R.exportPlan('contacts', readFor('contacts')).counts;
    assert.deepEqual(c, { people: 1, records: 0, fields: 0, unread: 0, activeKept: 1, noAddress: 1 });
    const t = R.exportPlan('tasks', readFor('tasks')).counts;
    assert.deepEqual(t, { people: 0, records: 1, fields: 1, unread: 0, activeKept: 1, noAddress: 1 }, 'a contact left out of contacts is not counted on a tasks file');
    const words = R.erasedRunWords(c);
    assert.ok(words.some((w) => w.startsWith('1 person was left out')), words.join(' | '));
    assert.ok(words.some((w) => w.startsWith('1 erased address belongs to an active member here')));
    assert.ok(words.some((w) => w.startsWith('1 completed erasure request names no single email address')));
    assert.deepEqual(R.erasedRunWords(null), []);
    // An org with no completed erasure: nothing left out, nothing said.
    const clean = R.exportPlan('contacts', { ...readFor('contacts'), erasures: [] });
    assert.equal(clean.rows.length, 3);
    assert.deepEqual(R.erasedRunWords(clean.counts), []);
});

test('an erasure read that is not a list is never "no one erased": exportPlan throws', () => {
    assert.throws(() => R.exportPlan('contacts', { ...readFor('contacts'), erasures: undefined }), /erasures/);
    assert.throws(() => R.exportPlan('contacts', { ...readFor('contacts'), contacts: null }), /contacts/);
    assert.throws(() => R.exportPlan('users', {}), /scope/);
});

// ── WHO A RUN REACHES ────────────────────────────────────────────────────────
const ROSTER = [
    { id: 'usr_a', clerkUserId: 'user_a', name: 'Ann Admin', role: 'Admin', active: true, email: 'ann@example.com' },
    { id: 'usr_b', clerkUserId: 'user_b', name: 'Bo Admin', role: 'Admin', active: true, email: 'bo@example.com' },
    { id: 'usr_k', clerkUserId: 'user_k', name: 'Karen Smith', role: 'User', active: true, email: 'karen@example.com' },
    { id: 'usr_g', clerkUserId: 'user_g', name: 'Gil Gone', role: 'Admin', active: false, email: 'gil@example.com' },
    { id: 'usr_n', clerkUserId: 'user_n', name: 'Nia Nomail', role: 'Admin', active: true, email: 'nia@no-email.invalid' },
];

test('exportRunnersOf: the maker by the one guard; each recipient checked again now; the skipped named by name, never an id', () => {
    const s = { createdBy: 'user_a', recipientIds: ['usr_a', 'usr_b', 'usr_k', 'usr_g', 'usr_n', 'usr_gone', 'usr_a'] };
    const r = R.exportRunnersOf(ROSTER, s);
    assert.deepEqual(r.maker, { ok: true, name: 'Ann Admin', why: null });
    assert.deepEqual(r.to, [{ id: 'usr_a', name: 'Ann Admin', email: 'ann@example.com' }, { id: 'usr_b', name: 'Bo Admin', email: 'bo@example.com' }]);
    assert.deepEqual(r.skipped, [
        { id: 'usr_k', name: 'Karen Smith', why: 'not an Admin' },
        { id: 'usr_g', name: 'Gil Gone', why: 'deactivated' },
        { id: 'usr_n', name: 'Nia Nomail', why: 'has no email address that reaches them' },
        { id: 'usr_gone', name: 'A member no longer here', why: 'not a member of this workspace' },
    ]);
    assert.deepEqual(R.exportRunnersOf(ROSTER, { createdBy: 'user_k', recipientIds: [] }).maker, { ok: false, name: 'Karen Smith', why: 'is no longer an Admin' });
    assert.deepEqual(R.exportRunnersOf(ROSTER, { createdBy: null, recipientIds: null }).maker, { ok: false, name: null, why: 'has no maker on record' });
    assert.deepEqual(R.exportRunnersOf(ROSTER, { createdBy: null, recipientIds: null }).to, []);
    // "Skip the presser": Run now's presser, by app id, is not mailed — said by name.
    const pressed = R.exportRunnersOf(ROSTER, s, { presser: 'usr_b' });
    assert.deepEqual(pressed.to.map((m) => m.id), ['usr_a']);
    assert.deepEqual(pressed.skipped[0], { id: 'usr_b', name: 'Bo Admin', why: 'pressed Run now' });
    assert.equal(R.skippedWords(pressed.skipped), 'not mailed: Bo Admin (pressed Run now); Karen Smith (not an Admin); Gil Gone (deactivated); Nia Nomail (has no email address that reaches them); A member no longer here (not a member of this workspace)');
    assert.equal(R.skippedWords([]), null);
});

// ── AT MOST ONCE ─────────────────────────────────────────────────────────────
test('outcomeOfSend: known not sent only on a refusal the mail service said (a 4xx) or no call made; anything else may have gone', () => {
    assert.equal(R.outcomeOfSend(null), 'sent');
    assert.equal(R.outcomeOfSend(Object.assign(new Error('x'), { notSent: true })), 'refused');
    assert.equal(R.outcomeOfSend(Object.assign(new Error('x'), { status: 422 })), 'refused');
    assert.equal(R.outcomeOfSend(Object.assign(new Error('x'), { status: 429 })), 'refused');
    assert.equal(R.outcomeOfSend(Object.assign(new Error('x'), { status: 500 })), 'unknown');
    assert.equal(R.outcomeOfSend(new Error('network')), 'unknown');
    assert.equal(R.outcomeOfSend(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), 'unknown');
});

test('settleOf: all sent ok; partly sent ok, the missed named; none sent and one unknown failed "may have been"; all refused failed — never "sent again"', () => {
    const o = (name, outcome) => ({ id: name, name, outcome });
    assert.deepEqual(R.settleOf([o('Ann', 'sent'), o('Bo', 'sent')]), { status: 'ok', mailState: 'sent', words: null });
    const part = R.settleOf([o('Ann', 'sent'), o('Bo', 'refused'), o('Cy', 'unknown'), o('Di', 'notTried')]);
    assert.equal(part.status, 'ok');
    assert.equal(part.mailState, 'partial');
    assert.equal(part.words, 'Sent to Ann. Not sent to Bo (the mail service refused it); Di (not tried — out of time). May have been sent to Cy (no answer came back). Not sent again.');
    const unk = R.settleOf([o('Ann', 'unknown'), o('Bo', 'refused')]);
    assert.deepEqual(unk, { status: 'failed', mailState: 'unknown', words: 'May have been sent to Ann (no answer came back). Not sent to Bo (the mail service refused it). Not sent again.' });
    const ref = R.settleOf([o('Ann', 'refused'), o('Bo', 'notTried')]);
    assert.deepEqual(ref, { status: 'failed', mailState: 'refused', words: 'Not sent to Ann (the mail service refused it); Bo (not tried — out of time).' });
    assert.deepEqual(R.settleOf([]), { status: 'failed', mailState: 'refused', words: 'Not sent: no Admin to email.' });
});

test('FAILURE_WHY: fixed words, never an error\'s own text', () => {
    for (const k of ['read', 'store', 'record', 'dates', 'setup', 'deadline']) assert.equal(typeof R.FAILURE_WHY[k], 'string', k);
    assert.match(R.FAILURE_WHY.deadline, /nothing was sent/);
    const s = read('src/utils/exportRun.js');
    assert.ok(!/\.message\b/.test(s), 'no error message is read into words here');
});

// ── NAMES ────────────────────────────────────────────────────────────────────
test('exportRunName: the schedule\'s name, then the slot in UTC — Run now marked; cut to the column', () => {
    assert.equal(R.exportRunName('Weekly accounts', '2026-12-07T06:00:00.000Z', 'slot'), 'Weekly accounts · 2026-12-07 06:00 UTC');
    assert.equal(R.exportRunName('Weekly accounts', '2026-12-07T06:04:31.000Z', 'runNow'), 'Weekly accounts · Run now · 2026-12-07 06:04 UTC');
    const long = R.exportRunName('é'.repeat(300), '2026-12-07T06:00:00.000Z', 'slot');
    assert.equal([...long].length, 255);
    assert.ok(long.endsWith(' · 2026-12-07 06:00 UTC'));
    assert.equal(R.exportRunName('x', '2026-12-07 06:00:00', 'slot'), null, 'a time naming no zone is never read');
});

test('exportFileName: today\'s shape, in the member\'s day; a zone or scope it cannot read is none', () => {
    assert.equal(R.exportFileName('contacts', 'CSV', '2026-12-08T03:00:00.000Z', 'America/Chicago'), 'accelerep-export-contacts-2026-12-07.csv');
    assert.equal(R.exportFileName('contacts', 'json', '2026-12-08T03:00:00.000Z', 'UTC'), 'accelerep-export-contacts-2026-12-08.json');
    assert.equal(R.exportFileName('contacts', 'CSV', '2026-12-08T03:00:00.000Z', 'Not/AZone'), null);
    assert.equal(R.exportFileName('users', 'CSV', '2026-12-08T03:00:00.000Z', 'UTC'), null);
    assert.equal(R.exportFileName('contacts', 'XLSX', '2026-12-08T03:00:00.000Z', 'UTC'), null);
    for (const n of [R.exportFileName('activities', 'CSV', '2026-12-08T03:00:00.000Z', 'Asia/Kolkata')]) assert.match(n, R.EXPORT_FILE_NAME_RE);
});

test('the ids: Run now takes only run_<uuid>; a slot is xr_ + 24 hex; the store takes either', () => {
    assert.ok(R.RUN_NOW_ID_RE.test('run_0b8f6c1e-2d3a-4f5b-9c7d-1e2f3a4b5c6d'));
    for (const bad of ['xr_0123456789abcdef01234567', 'run_itest_1', 'run_x', '']) assert.ok(!R.RUN_NOW_ID_RE.test(bad), bad);
    assert.ok(R.SLOT_RUN_ID_RE.test('xr_0123456789abcdef01234567'));
    assert.ok(!R.SLOT_RUN_ID_RE.test('xr_0123456789abcdef0123456'));
    assert.ok(R.EXPORT_RUN_ID_RE.test('xr_0123456789abcdef01234567') && R.EXPORT_RUN_ID_RE.test('run_0b8f6c1e-2d3a-4f5b-9c7d-1e2f3a4b5c6d'));
    assert.ok(!R.EXPORT_RUN_ID_RE.test('run_itest_1'));
});

test('runByWords: a scheduled run is its schedule\'s, by its current name — a deleted one said; a member\'s run as before', () => {
    const scheds = [{ id: 'sch_1', name: 'Weekly accounts' }];
    assert.equal(runByWords({ triggeredBy: 'export-job', scheduleId: 'sch_1' }, scheds), 'Schedule "Weekly accounts"');
    assert.equal(runByWords({ triggeredBy: 'export-job', scheduleId: 'sch_gone' }, scheds), 'A schedule since deleted');
    assert.equal(runByWords({ triggeredBy: 'export-job', scheduleId: null }), 'A schedule since deleted');
    assert.equal(runByWords({ triggeredBy: 'user_1', byName: 'Pat Smith' }, scheds), 'Pat Smith');
    assert.equal(runByWords({ triggeredBy: null }), 'system');
});

// tests/export-page.test.mjs — THE GUARD (state §0.433, guide §18b246; the batch plan's step 86): Settings → Data → Export says
// what happened, asks before what cannot be put back, and a completed erasure is reopened only with a reason.
//
//   EP1 reopen    an Admin's, one statement with its record; the reason asked; nothing else of it changed
//   EP2 window    its Reopen window: refused, unsure, landed
//   EP3 asks      a schedule's Delete and an erasure's Mark complete ask first
//   EP4 again     a create pressed again with changes, a landed save that answers no row
//   EP5 lists     a kept file stays listed; a finished request is Done; one download at a time, drawn
//   EP6 size      a file too large to hand over is refused before its run is recorded
//   EP7 mail      a report's email says why it came
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load, ROOT } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { reopenRefusal, REASON_MAX, ERASURE_DONE_WORDS, ALREADY_WORDS, STALE_WORDS } from '../src/utils/dsrRules.js';

const G = globalThis.__gates;
G.sql = true;
const DONE = Object.freeze({ id: 'dsr_1', orgId: 'org_a', subject: 'gone@x.test', type: 'erasure', status: 'completed', notes: null, slaDeadline: '2026-12-01T12:00:00.000Z', completedAt: '2026-11-20T10:00:00.000Z' });
const OPEN = Object.freeze({ ...DONE, status: 'in-progress', completedAt: null });

// ── EP1 ──────────────────────────────────────────────────────────────────────
const put = async (body, { stored = DONE, after = OPEN, wrote = true, readFails = false, role = 'Admin' } = {}) => {
    const was = { ...G };
    let reads = 0;
    Object.assign(G, { ops: [], auth: { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], error: null },
        execute: () => (wrote ? [{ id: 'audit_1', orgId: 'org_a', action: 'dsr.reopened' }] : []),
        rows: (op) => {
            if (op.table !== 'dsr_queue' || op.kind !== 'select') return [];
            if (reads++ === 0) return [stored];
            if (readFails) throw new Error('TEST read down');
            return after ? [after] : [];
        } });
    try {
        const r = await (await load('export-dsr'))({ httpMethod: 'PUT', headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
        return { status: r.statusCode, body: JSON.parse(r.body), ran: G.ops.filter((o) => o.kind === 'execute').map((o) => o.sql()), other: G.ops.filter((o) => ['insert', 'update', 'delete'].includes(o.kind)).length };
    } finally { Object.assign(G, { rows: was.rows, ops: was.ops, auth: was.auth, execute: was.execute }); }
};

test('EP1 the reason: some text, 500 characters at most, a character a code point', () => {
    for (const reason of [undefined, null, '', '   ', 7, ['x']]) assert.deepEqual(reopenRefusal({ reason }), { field: 'reason', error: 'Reason: type why it is being reopened.' }, String(reason));
    assert.equal(reopenRefusal({ reason: 'é😀'.repeat(REASON_MAX / 2) }), null);
    assert.deepEqual(reopenRefusal({ reason: 'x'.repeat(501) }), { field: 'reason', error: 'Reason: 501 characters (the most is 500).' });
});

test('EP1 a completed erasure is reopened by one statement that writes its record too — this org\'s, only while it stands completed', async () => {
    const r = await put({ id: 'dsr_1', status: 'in-progress', reason: ' Wrong person ' });
    assert.deepEqual([r.status, r.body.dsr.status, r.body.dsr.completedAt, r.ran.length, r.other], [200, 'in-progress', null, 1, 0], JSON.stringify(r.body));
    const [{ text, params }] = r.ran;
    assert.match(text, /with changed as \(update dsr_queue set status = 'in-progress', completed_at = null, updated_at = localtimestamp\s+where id = \$\d+ and org_id = \$\d+ and type = 'erasure' and status = 'completed' returning id, subject as name\)\s+insert into audit_log/);
    for (const v of ['dsr_1', 'org_a', 'dsr.reopened', 'dsr', 'erasure · completed → in-progress · why: Wrong person', 'user_me']) assert.ok(params.includes(v), v);
    // It landed: a read that fails after it is no failure of it.
    const blind = await put({ id: 'dsr_1', status: 'in-progress', reason: 'x' }, { readFails: true });
    assert.deepEqual([blind.status, blind.body.dsr.status, blind.body.dsr.completedAt], [200, 'in-progress', null]);
});

test('EP1 refused with nothing written: no reason, another role, any other change of a completed erasure; a press that lost says how it stands', async () => {
    for (const [body, opts, want] of [
        [{ status: 'in-progress' }, {}, [400, undefined, 'Reason: type why it is being reopened.']],
        [{ status: 'in-progress', reason: 'x'.repeat(501) }, {}, [400, undefined, 'Reason: 501 characters (the most is 500).']],
        [{ status: 'in-progress', reason: 'x', subject: 'b@x.test' }, {}, [409, 'completedErasure', ERASURE_DONE_WORDS]],
        [{ status: 'in-progress', reason: 'x' }, { stored: OPEN }, [409, 'already', ALREADY_WORDS]],
        [{ status: 'in-progress', reason: 'x' }, { role: 'Manager' }, [403, undefined, undefined]],
    ]) {
        const r = await put({ id: 'dsr_1', ...body }, opts);
        assert.deepEqual([r.status, r.body.code, want[2] && r.body.error, r.ran.length, r.other], [...want, 0, 0], JSON.stringify(body));
    }
    for (const [after, want] of [[OPEN, [409, 'already', ALREADY_WORDS]], [{ ...DONE, subject: 'c@x.test' }, [409, 'stale', STALE_WORDS]], [null, [404, undefined, 'Request not found']]]) {
        const r = await put({ id: 'dsr_1', status: 'in-progress', reason: 'x' }, { wrote: false, after });
        assert.deepEqual([r.status, r.body.code, r.body.error], want);
    }
});

// ── the page ─────────────────────────────────────────────────────────────────
page();
globalThis.Node ??= class Node {};
globalThis.window.__getClerkToken = async () => 't';
const B = bundleOf(`export { ExportDetail, runsWith } from './src/Tabs/settings/data/ExportDetail.jsx'; export { AppProvider } from './src/AppContext.jsx';
export { setRequestOrg } from './src/utils/storage.js';`);
const res = (status, body) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => { if (body === undefined) throw new SyntaxError('Unexpected token <'); return body; } });
const later = () => { let give; const p = new Promise((r) => { give = r; }); return Object.assign(p, { give }); };
const ME = { id: 'usr_me', clerkUserId: 'user_me', name: 'Ann Admin', role: 'Admin', active: true, email: 'ann@example.test' };
const SCHED = Object.freeze({ id: 'sch_1', name: 'Weekly accounts', scope: 'accounts', format: 'CSV', destination: 'email', frequency: 'Weekly', weekday: 1, dayOfMonth: null, timeUtc: '06:00', recipientIds: ['usr_me'], enabled: true, status: 'ok', makerName: 'Ann Admin', makerStanding: null, activeSince: '2026-01-01T00:00:00.000Z' });
const KEPT = Object.freeze({ id: 'xr_1', name: 'Weekly accounts · slot', scheduleId: 'sch_1', triggeredBy: 'export-job', status: 'ok', mailState: 'sent', format: 'CSV', rowCount: 3, sizeBytes: 10, hasFile: true, createdAt: '2026-12-22T06:00:00.000Z' });
// The page over the lists `has` (read again as they then stand) and `answer` for every other request.
const open = async (answer, has = {}) => {
    const lists = { schedules: [SCHED], runs: [KEPT, { ...KEPT, id: 'xr_2', name: 'Older slot' }], dsrQueue: [DONE], ...has };
    const st = { sent: [], confirms: [], lists, name: { value: '', focus() {} } };
    B.setRequestOrg('org_a');
    globalThis.fetch = async (url, init = {}) => {
        const m = init.method || 'GET', u = String(url);
        if (m === 'GET' && !u.includes('link=1')) {
            if (lists.fails) return res(500, {});
            return res(200, u.includes('export-schedules') ? { schedules: lists.schedules } : u.includes('export-runs') ? { runs: lists.runs } : { dsrQueue: lists.dsrQueue });
        }
        st.sent.push([m, u.split('/').pop(), init.body ? JSON.parse(init.body) : null]);
        const a = await answer(m, u, st.sent.at(-1)[2]);
        if (a instanceof Error) throw a;
        return a;
    };
    const ctx = { settings: { users: [ME] }, currentUserId: 'usr_me', showConfirm: (words, go, danger, labels) => st.confirms.push({ words, go, danger, labels }), setPressNotices() {}, escapeBlocked: () => false };
    const s = st.s = mount(() => createElement(B.AppProvider, { value: ctx }, createElement(B.ExportDetail, { onBack() {} })),
        { nodeOf: (type, props) => (props?.placeholder === 'e.g. Weekly accounts' ? st.name : { getBoundingClientRect: () => ({ top: 0, bottom: 30, left: 0, right: 200, width: 200, height: 30 }), contains: () => false, focus() {}, addEventListener() {}, removeEventListener() {} }) });
    await s.turns(10);
    st.on = (words) => s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n).trim() === words);
    st.press = async (words, i = 0) => { const b = st.on(words)[i]; assert.ok(b, `${words} is offered`); b.props.onClick({ preventDefault() {}, stopPropagation() {} }); await s.turns(8); };
    st.has = (words) => s.text().includes(words);
    st.box = (type) => s.all((n) => n.type === type);
    return st;
};
const REASON = (e) => e.box('textarea')[0];

test('EP2 Reopen asks why, sends the status and the reason alone, and the row and the words about it follow', async () => {
    const e = await open((m, u, b) => (b.status === 'completed' ? res(200, { dsr: DONE, notice: '3 records here still hold this address' }) : res(200, { dsr: OPEN })), { dsrQueue: [OPEN] });
    await e.press('Mark complete'); e.confirms[0].go(); await e.s.turns(8);
    assert.ok(e.has('3 records here still hold this address') && e.has('Done'));
    await e.press('Reopen');
    assert.ok(e.has('Reopen this erasure?') && e.has('It goes back to In progress. New backups, restores and exports will include the records holding this address again.'));
    await e.press('Reopen request');
    assert.ok(e.has('Reason: type why it is being reopened.') && e.sent.length === 1, 'refused here, nothing sent');
    e.s.type(REASON(e), ' Wrong person ');
    await e.press('Reopen request');
    assert.deepEqual(e.sent[1], ['PUT', 'export-dsr', { id: 'dsr_1', status: 'in-progress', reason: 'Wrong person' }]);
    assert.ok(!e.has('Reopen this erasure?') && e.on('Mark complete').length === 1 && e.on('Reopen').length === 0);
    assert.ok(!e.has('3 records here still hold this address'), 'REGRESSION: every new backup still said to leave them out');
});

test('EP2 a refusal keeps the window and the reason; an answer that proves nothing says it may have been; an earlier press that landed closes it', async () => {
    const run = async (a) => { const e = await open(() => a); await e.press('Reopen'); e.s.type(REASON(e), 'Mine'); await e.press('Reopen request'); return e; };
    const no = await run(res(403, { error: 'Admin only' }));
    assert.ok(no.has('The request was not reopened — Admin only') && REASON(no).props.value === 'Mine' && no.on('Reopen').length === 1);
    const stale = await run(res(409, { code: 'stale', error: STALE_WORDS, dsr: { ...DONE, subject: 'c@x.test' } }));
    assert.ok(stale.has(`The request was not reopened — ${STALE_WORDS}`) && stale.has('c@x.test'), 'shown as it stands');
    for (const lost of [new TypeError('Failed to fetch'), res(502, undefined)]) {
        const e = await run(lost);
        assert.ok(e.has('The request may have been reopened — reload the page to see whether it was: ') && REASON(e).props.value === 'Mine');
    }
    for (const a of [res(409, { code: 'already', error: ALREADY_WORDS, dsr: OPEN }), res(200, undefined)]) {
        const e = await run(a);
        assert.ok(!e.has('Reopen this erasure?') && e.on('Mark complete').length === 1);
    }
    // While its save is out: one request, held, nothing closes it. Typed work is asked about.
    const out = later(), e = await open(() => out);
    await e.press('Reopen'); e.s.type(REASON(e), 'Mine'); await e.press('Reopen request');
    assert.deepEqual([e.on('Reopening…')[0].props.disabled, REASON(e).props.readOnly, e.on('Cancel')[0].props.disabled], [true, true, true]);
    e.on('Reopening…')[0].props.onClick(); await e.s.turns(4);
    assert.equal(e.sent.length, 1);
    out.give(res(200, { dsr: OPEN })); await e.s.turns(8);
    assert.ok(!e.has('Reopen this erasure?'));
    // An answer after an org switch changes nothing on the screen now shown.
    const gone = later(), sw = await open(() => gone);
    await sw.press('Reopen'); sw.s.type(REASON(sw), 'Mine'); await sw.press('Reopen request');
    B.setRequestOrg('org_b'); gone.give(res(200, { dsr: OPEN })); await sw.s.turns(8); B.setRequestOrg('org_a');
    assert.equal(sw.on('Mark complete').length, 0, 'REGRESSION: the old org\'s answer drawn');
});

test('EP2 Reopen is offered where it does something: never on an access request, nor on an erasure naming no address, nor while its Mark complete is out', async () => {
    const e = await open(() => res(200, {}), { dsrQueue: [{ ...DONE, type: 'access' }, { ...DONE, id: 'dsr_2', subject: 'Jane Smith' }, { ...DONE, id: 'dsr_3' }] });
    assert.equal(e.on('Reopen').length, 1, 'REGRESSION: one reopened that could not be completed again');
    const out = later(), f = await open(() => out, { dsrQueue: [OPEN] });
    await f.press('Mark complete'); f.confirms[0].go(); await f.s.turns(8);
    assert.equal(f.on('Reopen')[0].props.disabled, true, 'REGRESSION: a reopening sent before the completion landed, and lost');
    out.give(res(200, { dsr: DONE })); await f.s.turns(8);
    assert.equal(f.on('Reopen')[0].props.disabled, false);
});

test('EP2 another completed erasure of the same address keeps its person out: the window says so, and so do the words about it', async () => {
    const e = await open((m, u, b) => (b.status === 'completed' ? res(200, { dsr: DONE, notice: '3 records here still hold this address' }) : res(200, { dsr: OPEN })), { dsrQueue: [OPEN, { ...DONE, id: 'dsr_7', subject: 'Gone@X.test' }] });
    await e.press('Mark complete'); e.confirms[0].go(); await e.s.turns(8);
    await e.press('Reopen');
    assert.ok(e.has('This person stays left out until request dsr_7, which names the same address, is reopened too.') && !e.has('will include the records holding this address again'));
    e.s.type(REASON(e), 'Mine'); await e.press('Reopen request');
    assert.ok(e.on('Mark complete').length === 1 && e.has('3 records here still hold this address'), 'still left out');
    // How a request stands is known once it is reopened: no words left asking for a reload to see.
    let n = 0;
    const f = await open(() => (n++ ? res(200, { dsr: OPEN }) : res(502, undefined)), { dsrQueue: [OPEN] });
    await f.press('Mark complete'); f.confirms[0].go(); await f.s.turns(8);
    assert.ok(f.has('Request dsr_1 may have been marked complete'));
    await f.press('Reopen'); f.s.type(REASON(f), 'Mine'); await f.press('Reopen request');
    assert.ok(!f.has('may have been marked complete'), 'REGRESSION: a reload asked for to learn what is known');
});

test('EP3 a schedule\'s Delete asks first, and an erasure\'s Mark complete; an access request\'s does not', async () => {
    const out = later(), e = await open(() => out, { dsrQueue: [OPEN, { ...OPEN, id: 'dsr_2', type: 'access', subject: 'k@x.test' }] });
    await e.press('Delete');
    assert.deepEqual([e.confirms.map((c) => c.words), e.sent, e.has('Weekly accounts')], [['Delete the scheduled export "Weekly accounts"? It will not run again. Files it already made stay in Recent activity until 7 days after their run. This cannot be undone.'], [], true]);
    e.confirms[0].go(); await e.s.turns(4);
    assert.deepEqual(e.sent, [['DELETE', 'export-schedules?id=sch_1', null]]);
    out.give(res(200, { success: true })); await e.s.turns(6);
    assert.equal(e.on('Delete').length, 0);
    const busy = later(), b = await open(() => busy);
    await b.press('Pause'); await b.press('Delete');
    assert.deepEqual([b.confirms.length, b.sent.length], [0, 1], 'while its Pause is out: nothing asked');
    const f = await open(() => res(200, { dsr: { ...OPEN, status: 'completed' } }), { dsrQueue: [OPEN, { ...OPEN, id: 'dsr_2', type: 'access', subject: 'k@x.test' }] });
    await f.press('Mark complete', 0);
    assert.equal(f.sent.length, 0, 'REGRESSION: an erasure completed unasked');
    assert.deepEqual([f.confirms[0].words, f.confirms[0].danger, f.confirms[0].labels], ['Mark the erasure request for gone@x.test complete? Every new backup, restore and export will leave this person out. It deletes nothing: delete the person\'s records yourself. An Admin can reopen it with a reason.', false, { confirm: 'Mark complete' }]);
    await f.press('Mark complete', 1);
    assert.deepEqual([f.confirms.length, f.sent.map((x) => x[2].id)], [1, ['dsr_2']]);
});

test('EP4 a schedule pressed again after an answer that proved nothing: changed since, the window goes on as its Edit; a blank name is said', async () => {
    let n = 0;
    const e = await open((m, u, b) => (n++ ? (m === 'POST' ? res(409, { code: 'idInUse', error: 'x' }) : res(200, { schedule: { ...SCHED, ...b } })) : (e.lists.schedules = [{ ...SCHED, ...b }, SCHED], new TypeError('x'))));
    await e.press('+ New');
    await e.press('Create schedule');
    assert.ok(e.has('Name: a schedule needs a name.') && e.sent.length === 0, 'REGRESSION: a press that did nothing said nothing');
    const name = e.s.all((x) => x.type === 'input' && x.props.placeholder === 'e.g. Weekly accounts')[0];
    e.name.value = 'Mine'; e.s.type(name, 'Mine');
    assert.ok(!e.has('Name: a schedule needs a name.'), 'typing clears it');
    await e.press('Create schedule');
    assert.ok(e.has('The schedule may have been saved'));
    const id = e.sent[0][2].id;
    e.s.type(e.box('select').find((x) => e.s.textOf(x).includes('Contacts')), 'contacts');
    await e.press('Create schedule');
    assert.ok(e.has('Edit scheduled export') && e.has('The schedule was already created by an earlier press. What you changed since is in the form, not saved yet'), e.s.text().slice(-300));
    await e.press('Save changes');
    assert.deepEqual(e.sent.at(-1), ['PUT', 'export-schedules', { id, scope: 'contacts' }], 'the change alone');
    assert.ok(!e.has('Edit scheduled export'));
});

test('EP4 pressed again over another Admin\'s change: theirs stands as stored, and only what was changed here since is sent', async () => {
    const go = async (since) => {
        let n = 0;
        const e = await open((m, u, b) => (n++ ? (m === 'POST' ? res(409, { code: 'idInUse', error: 'x' }) : res(200, { schedule: { ...SCHED, ...b } })) : (e.lists.schedules = [{ ...SCHED, ...b, timeUtc: '09:00' }], res(502, undefined))));
        await e.press('+ New');
        e.name.value = 'Mine'; e.s.type(e.s.all((x) => x.type === 'input' && x.props.placeholder === 'e.g. Weekly accounts')[0], 'Mine');
        await e.press('Create schedule');
        assert.ok(e.has('The schedule may have been saved'));
        if (since) e.s.type(e.box('select').find((x) => e.s.textOf(x).includes('Contacts')), 'contacts');
        await e.press('Create schedule');
        return e;
    };
    const same = await go(false);
    assert.deepEqual([same.has('Edit scheduled export'), same.sent.length], [false, 2], 'REGRESSION: their time read as a change of this window\'s');
    const mine = await go(true);
    // The form alone, to its Save: the page behind it lists a schedule of 06:00 UTC, 6:00 AM to a reader in UTC (GitHub's machine).
    const form = mine.s.text().split('Edit scheduled export')[1]?.split('Save changes')[0] ?? '';
    assert.ok(/Time of day \(UTC\)\s*9:00 AM/.test(form) && !/6:00 AM/.test(form), `the form shows the time as stored: ${form}`);
    await mine.press('Save changes');
    assert.deepEqual(mine.sent.at(-1), ['PUT', 'export-schedules', { id: mine.sent[0][2].id, scope: 'contacts' }], 'REGRESSION: their time put back');
});

test('EP4 a day the frequency has no use for is no change: picked under Weekly or Monthly, then back to Daily, the press that finds it saved closes the window', async () => {
    for (const [freq, option, day] of [['Weekly', 'Wednesday', '3'], ['Monthly', '15', '15']]) {
        let n = 0;
        const e = await open((m, u, b) => (n++ ? res(409, { code: 'idInUse', error: 'x' }) : (e.lists.schedules = [{ ...SCHED, ...b, weekday: null, dayOfMonth: null }], res(502, undefined))));
        const pick = (has, v) => e.s.type(e.box('select').find((x) => e.s.textOf(x).includes(has)), v);
        await e.press('+ New');
        e.name.value = 'Mine'; e.s.type(e.s.all((x) => x.type === 'input' && x.props.placeholder === 'e.g. Weekly accounts')[0], 'Mine');
        pick('Monthly', 'Daily');
        await e.press('Create schedule');
        assert.ok(e.has('The schedule may have been saved'));
        pick('Monthly', freq); pick(option, day); pick('Monthly', 'Daily');
        await e.press('Create schedule');
        assert.equal(e.sent.length, 2);
        assert.equal(e.sent[1][2][freq === 'Weekly' ? 'weekday' : 'dayOfMonth'], Number(day), 'the day still in what was sent');
        assert.ok(!e.has('What you changed since') && e.on('Create schedule').length === 0 && e.on('Save changes').length === 0, `REGRESSION: ${freq}'s day read as a change of a Daily schedule`);
    }
});

test('EP4 a schedule saved but not read again says so, the window up', async () => {
    const e = await open(() => { e.lists.fails = true; return res(200, {}); });
    await e.press('+ New');
    e.name.value = 'Mine'; e.s.type(e.s.all((x) => x.type === 'input' && x.props.placeholder === 'e.g. Weekly accounts')[0], 'Mine');
    await e.press('Create schedule');
    assert.ok(e.has('The schedule was saved, but it could not be read again — reload the page to see it.') && e.on('Create schedule').length === 1);
});

test('EP5 a run whose file is kept stays listed past the newest 20; the rest are cut', () => {
    const runs = Array.from({ length: 30 }, (_, i) => ({ ...KEPT, id: 'r' + i, hasFile: i >= 25 }));
    const next = B.runsWith(runs, { ...KEPT, id: 'new' }).map((r) => r.id);
    assert.deepEqual(next, ['new', ...runs.slice(0, 19).map((r) => r.id), 'r25', 'r26', 'r27', 'r28', 'r29']);
    assert.deepEqual(B.runsWith(runs.slice(0, 2), { ...KEPT, id: 'r1' }).map((r) => r.id), ['r1', 'r0'], 'never twice');
});

test('EP5 a finished request reads Done, never Overdue; a Download out is drawn, and holds the others', async () => {
    const out = later(), e = await open(() => out, { dsrQueue: [DONE, { ...OPEN, id: 'dsr_2' }] });
    assert.deepEqual([e.has('Done'), e.s.text().split('Overdue').length - 1], [true, 1], 'the open one alone is overdue');
    const inkOf = (words) => e.s.all((n) => n.type === 'td' && e.s.textOf(n).includes(words))[0].props.style.color;
    assert.notEqual(inkOf('Done'), inkOf('Overdue'), 'nor in its red');
    await e.press('Download');
    assert.deepEqual([e.on('Downloading…').length, e.on('Download')[0].props['aria-disabled']], [1, true]);
    await e.press('Download');
    assert.equal(e.sent.length, 1);
    out.give(res(409, { error: 'This run kept no file.' })); await e.s.turns(8);
    assert.deepEqual([e.on('Downloading…').length, e.on('Download').length, e.on('Download')[0].props['aria-disabled']], [0, 2, false]);
});

// ── EP6, EP7 ─────────────────────────────────────────────────────────────────
test('EP6 Download now of a file over 4 MB is refused in words before its run is recorded; one under it is handed over whole', async () => {
    const asked = async (chars) => {
        const was = { ...G };
        const row = { id: 'acc_1', orgId: 'org_a', name: 'x'.repeat(chars) };
        Object.assign(G, { ops: [], auth: { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null },
            rows: (op) => (op.table === 'accounts' ? [row] : op.table === 'export_runs' && op.kind === 'insert' ? [{ id: 'run_1', orgId: 'org_a' }] : []) });
        try {
            const r = await (await load('export-runs'))({ httpMethod: 'POST', headers: {}, queryStringParameters: {}, body: JSON.stringify({ id: 'run_00000000-0000-4000-8000-000000000001', scope: 'accounts', format: 'JSON' }) }, {});
            return { status: r.statusCode, size: r.body.length, body: JSON.parse(r.body), wrote: G.ops.filter((o) => o.kind === 'insert').length, detail: G.ops.find((o) => o.table === 'audit_log' && o.kind === 'insert')?.given.detail };
        } finally { Object.assign(G, { rows: was.rows, ops: was.ops, auth: was.auth }); }
    };
    const big = await asked(4.2 * 1024 * 1024);
    assert.deepEqual([big.status, big.body.code, big.wrote], [413, 'tooLarge', 0]);
    assert.equal(big.body.error, 'This export is 4.2 MB, more than Download now can hand over (4 MB). Nothing was exported. Make a scheduled export of accounts below and press Run now on it: its file is kept on this page for 7 days.');
    const fits = await asked(3.9 * 1024 * 1024);
    assert.ok(fits.status === 200 && fits.size < 6e6, `${fits.status} ${fits.size}`);
    assert.match(fits.detail, /^accounts · JSON · 1 row · 3\.9 MB$/);
});

test('EP7 a delivered report says who put its reader on it — never notification settings that cannot stop it', async () => {
    const { emailTemplates } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
    const { html } = emailTemplates.reportDelivery({ name: 'Q4 <b>', source: 'Opportunities', count: 1, orgId: 'org_a' });
    assert.ok(html.includes('You&#39;re receiving this because you are picked on the delivery of the report &quot;Q4 &lt;b&gt;&quot; in Accelerep; its owner or an Admin can take you off it.'), html.slice(-700));
    assert.ok(!html.includes('Manage notification preferences'));
});

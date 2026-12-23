// THE GUARD: a restore from its first read to its answer (state §0.436, guide §18b249): what the database refused, did not answer
// for, or was never sent is each said as that; a restore that runs out of time or loses the database stops, says so and is gone on
// from; what names a record that has not landed keeps it; Dispatch's plans, plan visits and time off come back; a member comes back
// under their own role, never their own manager. Run over the real handler on the gate engine, no text of it read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOT, ask, load } from './gates/engine.mjs';

const at = (p) => import(new URL(p, ROOT).href);
const R = await at('src/utils/backupRestore.js');
const N = await at('src/utils/memberName.js');
const L = await at('netlify/functions/_links.mjs');
const T = await at('src/utils/jobTime.js');
const { statementMs, withinTime } = await at('db/withinTime.js');
const { backupStoreSeam } = await at('netlify/functions/_backupStore.mjs');
const schema = await at('db/schema.js');
const G = globalThis.__gates;
const backup = await load('backup');

const idOnly = (op) => op.kind === 'select' && op.fields && Object.keys(op.fields).join() === 'id';
const list = (op) => [].concat(op.given);
const coded = (code, more = {}) => Object.assign(new Error('Failed query: a value'), { cause: Object.assign(new Error('the driver quotes "Pat Smith"'), { code, ...more }) });
// A restore of `entities`. answer(op): what the database answers, null for the plain one (an insert writes its rows, a read finds none).
async function restore(entities, answer = () => null, status = 200) {
    let res;
    const rows = (op) => answer(op) ?? (op.kind === 'insert' ? list(op).map((r) => ({ id: r.id })) : op.fields && 'strays' in op.fields ? [{ strays: 0 }] : []);
    G.sql = true;
    try { await ask(async (e, c) => (res = await backup(e, c)), 'backup', { method: 'PATCH', qs: {}, body: { orgId: 'org_a', entities }, rows }, 'Admin'); } finally { G.sql = false; }
    assert.equal(res.statusCode, status, res.body);
    return JSON.parse(res.body);
}
const sent = (table) => G.ops.filter((o) => o.kind === 'insert' && o.table === table).map((o) => list(o).map((r) => r.id));
const audit = () => G.ops.find((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.restored').given.detail;
const importRow = () => G.ops.findLast((o) => o.kind === 'update' && o.table === 'backups').given;
const people = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ id: `c${i + from}`, firstName: 'A' }));

test('RR1 a row the database refuses is said by its table, the first one named with why in fixed words — never the driver\'s, which quote a value', async () => {
    const fails = (code, more) => (op) => { if (op.table === 'products' && op.kind === 'insert' && list(op).some((r) => r.id === 'p2')) throw coded(code, more); return null; };
    const file = { products: ['p1', 'p2', 'p3'].map((id) => ({ id, name: id })) };
    const r = await restore(file, fails('23502', { column: 'list_price' }));
    assert.deepEqual([r.imported, r.unreached, r.unfinished], [2, 0, false]);
    assert.deepEqual(r.errors, ['products: 1 record could not be restored — it has a value that cannot be stored, or lacks one that is required. First: p2 — "listPrice" is required and missing (23502).']);
    assert.deepEqual(sent('products'), [['p1', 'p2', 'p3'], ['p1'], ['p2'], ['p3']], 'the chunk, then row by row');
    assert.match(audit(), /^2 records imported · 1 error · refused: products 1$/);
    assert.equal(importRow().status, 'partial');
    for (const [code, why] of [['22001', 'a text is longer than its field takes'], ['22003', 'a number is out of range'], ['22P02', 'a value is of the wrong kind'], ['22007', 'a date cannot be read'], ['22021', 'a character that cannot be stored'], ['54000', 'a value is too large'], ['23514', 'the database refused it']]) {
        const said = await restore(file, fails(code));
        assert.ok(said.errors[0].endsWith(` First: p2 — ${why} (${code}).`), said.errors[0]);
        assert.ok(!/Pat Smith|Failed query/.test(JSON.stringify(said)), 'REGRESSION: the driver\'s words were handed out');
    }
    const two = await restore(file, (op) => { if (op.table === 'products' && op.kind === 'insert' && (list(op).length > 1 || op.given.id !== 'p1')) throw coded('22001'); return null; });
    assert.match(two.errors[0], /^products: 2 records .* First: p2 — /, 'the first refused, not the last');
    const none = await restore({ leads: [{ firstName: 'L' }] }, undefined, 500);
    assert.match(none.errors[0], /First: one with no id — it names no record\.$/);
    assert.match(R.refusedWords('x', 2, { id: 'z'.repeat(90), why: 'w' }), /: 2 records .* each has .* First: z{60} — w\.$/);
});

test('RR2 which failures are the file\'s: a data, integrity or size code, or a value the driver cannot encode; a code of the database\'s own state, or none, is no answer', () => {
    const CODES = ['22P02', '22001', '23502', '23505', '54000', '42703', '42P01', '08006', '40001', '40P01', '53300', '57014', '58030', 'XX000'];
    assert.deepEqual(CODES.filter((c) => R.isRefusal(coded(c))), ['22P02', '22001', '23502', '23505', '54000', '42703', '42P01']);
    assert.deepEqual(CODES.filter((c) => R.isAppFault(coded(c))), ['42703', '42P01']);
    assert.deepEqual(CODES.filter((c) => R.isSilent(coded(c))), ['08006', '53300', '57014']);
    const late = Object.assign(new Error('x'), { cause: new DOMException('timed out', 'TimeoutError') });
    assert.deepEqual([late.cause.code, R.isRefusal(late), R.isSilent(late)], [23, false, true], 'REGRESSION: a time-out\'s own number 23 read as a code');
    assert.deepEqual([R.isRefusal(new TypeError('x')), R.isSilent(new TypeError('x')), R.isRefusal(new Error('x')), R.isRefusal(null), R.isRefusal(Object.assign(new Error('x'), { code: '23505' }))], [true, false, false, false, true]);
});

test('RR3 a row with no answer is counted apart: may have been written, never refused, never already here — RUN', async () => {
    const r = await restore({ leads: ['l1', 'l2', 'l3'].map((id) => ({ id, firstName: id })) }, (op) => {
        if (op.table !== 'leads' || op.kind !== 'insert') return null;
        if (list(op).length > 1 || op.given.id === 'l2') throw new Error('fetch failed');
        return op.given.id === 'l3' ? [] : null;   // another org holds its id
    });
    assert.deepEqual([r.imported, r.unreached, r.unfinished], [1, 1, false]);
    assert.deepEqual(r.errors, [R.unreachedWords(1), R.LINKS_KEPT_WORDS]);
    assert.deepEqual(r.notes, [R.alreadyWords(1)]);
    assert.match(audit(), /^1 record(s)? imported · 1 already here · .*not reached: leads 1$/, 'REGRESSION: the Audit log says nothing of the rows already here');
    assert.equal(R.unreachedWords(1), '1 record may not have been written — the database did not answer, or did not take it for a reason of its own. Restore again: a record already here is left as it is.');
    assert.equal(R.unreachedWords(2), '2 records may not have been written — the database did not answer, or did not take them for a reason of its own. Restore again: a record already here is left as it is.');
    assert.ok(R.isAlreadyWords(R.alreadyWords(1)) && R.isAlreadyWords(R.alreadyWords(2)) && !R.isAlreadyWords(R.unreachedWords(2)));
});

test('RR3b a member brought back whose team and pins could not be checked is said so: the member stands, as the file had them — RUN', async () => {
    const r = await restore({ users: [{ id: 'usr_1', name: 'Ann Lee', email: 'ann@x.test', role: 'User', profile: { teamId: 't_gone' } }] }, (op) => { if (op.table === 'users' && op.kind === 'select' && op.fields?.kind) throw new Error('fetch failed'); return null; });
    assert.equal(r.imported, 1, JSON.stringify(r));
    assert.ok(r.errors.includes('links: not checked on users.profile — the restore stands, those links as the file had them.'), `REGRESSION: a clean-up that failed goes unsaid: ${JSON.stringify(r.errors)}`);
});

test('RR4 a fault of the app\'s own is said as that: no row by row, none of the table\'s rest sent, what names its rows kept and no "restore again" — RUN', async () => {
    const r = await restore({ accounts: people(120).map((a) => ({ ...a, name: a.id })), contacts: [{ id: 'k1', firstName: 'K', accountId: 'c7' }] }, (op) => { if (op.table === 'accounts' && op.kind === 'insert') throw coded('42703'); return null; });
    assert.equal(sent('accounts').length, 1, 'REGRESSION: every row was sent to be refused again');
    assert.deepEqual([r.imported, r.unreached, r.unfinished], [1, 0, false]);
    assert.deepEqual(r.errors, ["accounts: 120 records could not be restored — the app could not store them. The fault is the app's, not the file's (42703).", R.LINKS_KEPT_FAULT_WORDS]);
    assert.ok(!r.errors.join().includes('restore again'));
    const link = G.ops.find((o) => o.kind === 'update' && o.table === 'contacts' && 'accountId' in o.given).sql();
    assert.ok(link.params.some((p) => typeof p === 'string' && p.startsWith('["c1",') && p.includes('"c7"')), 'REGRESSION: a link to a record the next restore brings back was cleared');
    assert.match(audit(), /refused: accounts 120$/);
    // One the second chunk meets: the first chunk's rows stand, and none is said to have been here.
    const part = await restore({ accounts: people(60).map((a) => ({ ...a, name: a.id })) }, (op) => { if (op.table === 'accounts' && op.kind === 'insert' && list(op)[0].id === 'c51') throw coded('42703'); return null; });
    assert.deepEqual([part.imported, part.notes], [50, []]);
    assert.match(part.errors[0], /^accounts: 10 records could not be restored — the app could not store them/);
});

test('RR4b two runs said as one: what both restored; the first\'s own words, less what the second tried again and what it found here', () => {
    const one = { imported: 51, unreached: 0, unfinished: true, errors: [R.unsentWords(72, 'time'), R.unreachedWords(1), R.refusedWords('leads', 1), R.LINKS_KEPT_WORDS, R.LINKS_KEPT_FAULT_WORDS, R.LISTS_WAIT_WORDS, 'owners: not checked on tasks — the restore stands, each owner there as the file had it.'], notes: ['n1', R.alreadyWords(2)] };
    const two = { imported: 72, unreached: 0, unfinished: false, errors: [R.refusedWords('leads', 1)], notes: [R.alreadyWords(53), 'n1', 'n2'], joins: { already: 53, ofFile: [], unread: [], stayed: [] }, snapId: 'bk_2' };
    one.joins = { already: 2, ofFile: [], unread: [], stayed: [] };
    assert.deepEqual(R.answersJoined(one, two), { imported: 123, unreached: 0, unfinished: false, errors: [R.LISTS_WAITED_WORDS, one.errors[6], two.errors[0]], notes: ['n1', 'n1', 'n2', R.alreadyWords(2)], joins: { already: 2, ofFile: [], unread: [] }, snapId: 'bk_2' }, 'a count each run gives is both runs\'');
    // Found here by the second run past what the first wrote: a number or an email another record holds. Carried to a third.
    const past = R.answersJoined(one, { ...two, joins: { ...two.joins, already: 56 } });
    assert.ok(past.notes.includes(R.alreadyWords(5)), 'REGRESSION: records that did not come back were said nowhere');
    assert.deepEqual(R.answersJoined(past, { ...two, imported: 1, notes: [], joins: { ...two.joins, already: 128 } }).joins.already, 5);
    // An erasure's: of the whole file once; what was here, the first's; the emails kept, the second's.
    const [out, old, cut1, cut3] = [R.erasedPlanNotes({ people: 1 }), R.erasedPlanNotes({ stayed: 40 }), R.erasedPlanNotes({ unread: 1 }), R.erasedPlanNotes({ unread: 3 })];
    const ran = (unread, stayed) => ({ imported: 1, unreached: 0, errors: [], notes: [...out, ...unread, ...stayed], joins: { already: 0, ofFile: out, unread, stayed } });
    assert.deepEqual(R.answersJoined(ran(cut1, []), ran(cut3, old)).notes, [...out, ...cut3], 'REGRESSION: the first run\'s own rows were called records to delete');
    assert.deepEqual(R.answersJoined(ran(cut1, old), ran([], [])).notes, [...out, ...cut1, ...old]);
    assert.equal(R.answersJoined(null, two), two);
    const kept = ['x: not checked', R.LINKS_KEPT_FAULT_WORDS, R.LISTS_WAIT_WORDS, R.LINKS_KEPT_WORDS, R.SCORES_WAIT_WORDS];
    assert.deepEqual(R.answersJoined({ ...one, errors: kept }, { ...two, errors: [] }).errors, ['x: not checked', R.LISTS_WAITED_WORDS], 'REGRESSION: the first run\'s records were never checked against the lists, and nothing said so; the scores the second run worked out');
    assert.deepEqual(R.answersJoined({ ...one, errors: kept }, { ...two, errors: [R.LISTS_WAIT_WORDS, R.SCORES_WAIT_WORDS] }).errors, ['x: not checked', R.LISTS_WAIT_WORDS, R.SCORES_WAIT_WORDS], 'still so: said once');
    const thrice = R.answersJoined(R.answersJoined({ ...one, errors: kept }, { ...two, errors: [] }), { ...two, errors: [] });
    assert.deepEqual(thrice.errors, ['x: not checked', R.LISTS_WAITED_WORDS]);
});

test('RR4c a Dispatch customer on an account still to come keeps it, and is placed on it once: no answer for it, or a fault of the app\'s — RUN', async () => {
    const file = { accounts: [{ id: 'a1', name: 'A' }], dispatch: { customers: [{ id: 'dc1', name: 'C', accountId: 'a1' }, { id: 'dc2', name: 'D', accountId: 'a1' }, { id: 'dc3', name: 'E', accountId: 'a_gone' }] } };
    for (const fault of [new Error('fetch failed'), coded('42703')]) {
        const r = await restore(file, (op) => { if (op.table === 'accounts' && op.kind === 'insert') throw fault; return null; });
        const rows = G.ops.find((o) => o.kind === 'insert' && o.table === 'dispatch_customers').given;
        assert.deepEqual(rows.map((c) => c.accountId), ['a1', null, null], 'REGRESSION: the link was cleared for good while the answer said it was kept');
        assert.ok(r.notes.includes('1 link that named no record of this organization was cleared.'), JSON.stringify(r.notes));
    }
});

// The clock a restore runs on, moved by what the database is asked.
async function timed(run) {
    const real = Date.now, t = { now: 1_800_000_000_000 };
    Date.now = () => t.now;
    try { return await run(t, t.now); } finally { Date.now = real; }
}

test('RR5 a restore out of time stops sending, checks what landed on time of its own, records itself and says what is left; run again, it goes on from there — RUN', async () => {
    const file = { opportunities: [{ id: 'd1', opportunityName: 'D', stage: 'Discovery', accountId: 'c3' }], accounts: people(120).map((a) => ({ ...a, name: a.id })), leads: [{ id: 'l1', firstName: 'L' }], dispatch: { customers: [{ id: 'dc1', name: 'C' }] } };
    const left = {};
    const first = await timed((t, began) => restore(file, (op) => {
        if (op.sql) left[`${op.kind} ${op.table}`] = statementMs();
        if (op.kind === 'insert' && op.table === 'accounts') t.now = began + T.RESTORE_LAND_MS - T.RESTORE_SPARE_MS + 1;
        return null;
    }));
    assert.deepEqual(sent('accounts').map((c) => c.length), [50], 'REGRESSION: it went on sending past its time');
    assert.deepEqual([sent('leads'), sent('dispatch_customers')], [[], []]);
    assert.ok(!G.ops.some((o) => o.table === 'dispatch_customers' && o.fields && 'accountId' in o.fields), 'nothing is read to place a customer it will not send');
    assert.deepEqual([first.imported, first.unreached, first.unfinished], [51, 0, true]);
    assert.deepEqual(first.errors, ['72 records are not restored yet — the restore ran out of time. Press Restore the rest: what is restored stays, and a record already here is left as it is.', R.LINKS_KEPT_WORDS]);
    assert.deepEqual(first.notes, []);
    assert.match(audit(), /not sent: accounts 70, leads 1, dispatch\.customers 1$/);
    assert.equal(importRow().status, 'partial');
    assert.ok(left['update opportunities'] === T.RESTORE_STEP_MS && left['insert audit_log'] === T.RESTORE_STEP_MS, JSON.stringify(left));
    // Again: what is here is not sent, and is said as already here.
    const here = new Set(['d1', ...people(50).map((a) => a.id)]);
    const second = await restore(file, (op) => (idOnly(op) && ['opportunities', 'accounts'].includes(op.table) ? [...here].filter((id) => op.sql().params.includes(id)).map((id) => ({ id })) : null));
    assert.deepEqual(sent('accounts').map((c) => c[0]), ['c51', 'c101'], 'REGRESSION: the rows of the first run were sent again');
    assert.deepEqual([second.imported, second.unfinished, second.errors, second.notes], [72, false, [], [R.alreadyWords(51)]]);
});

test('RR5a its time runs from the request\'s start, what a stored file took to read counted; stopped or done early, what is left to ask has the clean-up\'s time — RUN', async () => {
    const id = 'bk_0123456789abcdef01234567', key = `backups/org_a/${id}.json`;
    let slow;
    await timed(async (t) => {
        backupStoreSeam.client = { send: async () => ({ Body: { transformToString: async () => { t.now += T.RESTORE_LAND_MS; return JSON.stringify({ orgId: 'org_a', entities: { contacts: people(1) } }); } } }) };
        try { await ask(async (e, c) => (slow = await backup(e, c)), 'backup', { method: 'PATCH', qs: { id }, rows: (op) => (op.table === 'backups' ? [{ id, orgId: 'org_a', type: 'manual', status: 'ready', objectKey: key, createdAt: '2026-12-07 03:00:00', stale: false }] : []) }, 'Admin'); } finally { backupStoreSeam.client = null; }
    });
    assert.deepEqual([JSON.parse(slow.body).unfinished, sent('contacts')], [true, []], 'REGRESSION: a restore begun late ran past the request');
    // Stopped by the clock inside a chunk not answered: which of its rows are here is asked on the clean-up's time.
    const asked = [];
    await timed((t, began) => restore({ contacts: people(3) }, (op) => {
        if (idOnly(op) && op.table === 'contacts') asked.push(statementMs());
        if (op.kind === 'insert' && op.table === 'contacts') { t.now = began + T.RESTORE_LAND_MS - 1_000; throw new Error('fetch failed'); }
        return null;
    }, 500));
    assert.ok(asked.length > 1 && asked.every((ms) => ms === T.RESTORE_STEP_MS), JSON.stringify(asked));
    // Landed whole just inside its time: the checks after have their own.
    const checks = [];
    await timed((t, began) => restore({ contacts: [{ id: 'k1', firstName: 'K', accountId: 'a1' }] }, (op) => {
        if (op.kind === 'insert' && op.table === 'contacts') t.now = began + T.RESTORE_LAND_MS - T.RESTORE_SPARE_MS;
        if (op.kind === 'update' && op.table === 'contacts') checks.push(statementMs());
        return null;
    }));
    assert.ok(checks.length && checks.every((ms) => ms === T.RESTORE_STEP_MS), JSON.stringify(checks));
});

test('RR5c the time ends among a chunk\'s refused rows: the rest were not sent, never maybe written — RUN', async () => {
    const r = await timed((t, began) => restore({ contacts: people(5) }, (op) => {
        if (op.kind !== 'insert' || op.table !== 'contacts') return null;
        if (list(op).length > 1) throw coded('22001');
        if (op.given.id === 'c2') t.now = began + T.RESTORE_LAND_MS;
        return null;
    }));
    assert.deepEqual([r.imported, r.unreached, r.unfinished, r.errors[0]], [2, 0, true, R.unsentWords(3, 'time')]);
});

test('RR5b past its clean-up\'s time every check fails at once, each said, and the restore still records itself and answers — RUN', async () => {
    const left = [];
    const r = await timed((t, began) => restore({ contacts: [{ id: 'k1', firstName: 'K', accountId: 'a1', ownerId: 'u1' }] }, (op) => {
        if (op.kind === 'insert' && op.table === 'contacts') t.now = began + T.RESTORE_CLEAN_MS + 1;
        else if (op.kind === 'update' && op.table === 'contacts') { left.push(statementMs()); throw new Error('timed out'); }
        else if (op.kind === 'insert' && op.table === 'audit_log') left.push(statementMs());
        return null;
    }));
    assert.deepEqual([left[0], left.at(-1)], [1, T.RESTORE_END_MS - T.RESTORE_CLEAN_MS - 1], 'none waits, and its record has time left');
    assert.ok(r.errors.some((e) => /^links: not checked on contacts\.accountId/.test(e)) && r.errors.some((e) => /^owners: not checked on contacts/.test(e)), JSON.stringify(r.errors));
    assert.ok(T.RESTORE_LAND_MS < T.RESTORE_CLEAN_MS && T.RESTORE_CLEAN_MS < T.RESTORE_END_MS && T.RESTORE_END_MS + 4_000 < 60_000, 'inside the 60 s a request has, the audit post counted');
});

test('RR5d a date that could not be read is counted where its row landed, never where it was not sent — RUN', async () => {
    const r = await timed((t, began) => restore({ contacts: people(60).map((c) => ({ ...c, createdAt: 'no date' })) }, (op) => { if (op.kind === 'insert' && op.table === 'contacts') t.now = began + T.RESTORE_LAND_MS; return null; }));
    assert.deepEqual([r.imported, r.notes], [50, [R.datesFellBackWords(50)]]);
});

test('RR5e the members go first, so one who comes back under a number is here before the records that name them — RUN', async () => {
    await restore({ contacts: people(1), opportunities: [{ id: 'd1', opportunityName: 'D' }], users: [{ id: 'u1', name: 'A', email: 'a@itest.invalid' }] });
    assert.equal(G.ops.find((o) => o.kind === 'insert' && o.table !== 'backups').table, 'users');
});

test('RR6 four statements in a row with no answer: it stops sending; one the database refuses is an answer — RUN', async () => {
    const dead = await restore({ contacts: people(60), leads: [{ id: 'l1', firstName: 'L' }] }, (op) => { if (op.kind === 'insert' && op.table === 'contacts') throw new Error('fetch failed'); return null; }, 500);
    assert.deepEqual(sent('contacts').map((c) => c.length), [50, 1, 1, 1], 'REGRESSION: it went on asking a database that does not answer');
    assert.deepEqual(sent('leads'), []);
    assert.deepEqual([dead.unreached, dead.unfinished], [50, true], 'the chunk\'s rows may have been written; the rest were not sent');
    assert.ok(dead.errors.includes(R.unsentWords(11, 'gone')) && /the database stopped answering/.test(R.unsentWords(11, 'gone')), JSON.stringify(dead.errors));
    assert.equal(G.ops.filter((o) => idOnly(o) && o.table === 'leads').length, 1, 'none is asked which rows are here, but of what it waits for');
    // What is here is never said as not restored, in the answer or the audit row; where that could not be read, it is said so.
    const three = { contacts: people(5), leads: ['l1', 'l2', 'l3'].map((id) => ({ id, firstName: id })) };
    const gone = (then) => (op) => { if (op.kind === 'insert' && op.table === 'contacts') throw new Error('fetch failed'); return op.table === 'leads' && idOnly(op) ? then() : null; };
    const held = await restore(three, gone(() => [{ id: 'l1' }, { id: 'l2' }]));
    assert.ok(held.errors.includes(R.unsentWords(1, 'gone')) && held.notes.includes(R.alreadyWords(2)) && held.unfinished, JSON.stringify(held));
    assert.match(audit(), /not sent: leads 1$/);
    const unread = await restore(three, gone(() => { throw new Error('fetch failed'); }), 500);
    assert.ok(unread.errors.includes('3 records were not sent — the database stopped answering. Some may be here already. Press Restore the rest: what is restored stays, and a record already here is left as it is.'), JSON.stringify(unread.errors));
    let k = 0;
    const calm = await restore({ contacts: people(12) }, (op) => { if (op.kind !== 'insert' || op.table !== 'contacts') return null; if (list(op).length > 1 || ++k % 3) throw new Error('fetch failed'); return null; });
    assert.deepEqual([calm.imported, calm.unfinished], [4, false], 'a row written is an answer');
    let n = 0;
    await restore({ contacts: people(20) }, (op) => { if (op.kind !== 'insert' || op.table !== 'contacts') return null; if (list(op).length > 1) throw new Error('fetch failed'); throw ++n % 2 ? new Error('fetch failed') : coded('22001'); }, 500);
    assert.equal(sent('contacts').length, 21, 'an answer in between: every row is asked');
});

test('RR7 a restore that fails before its first write says nothing was restored, writes nothing; a stored file that cannot be read likewise — RUN', async () => {
    const file = { users: [{ id: 'u1', name: 'A', email: 'a@itest.invalid' }], contacts: people(1) };
    const quiet = () => G.ops.every((o) => o.kind === 'select');
    for (const field of ['teams', 'clerkUserId']) {
        const r = await restore(file, (op) => { if (op.kind === 'select' && op.fields && field in op.fields) throw new Error('fetch failed'); return null; }, 503);
        assert.deepEqual(r, { code: 'notStarted', error: 'Nothing was restored — the database did not answer while this workspace was being read. Try again.' });
        assert.ok(quiet(), 'REGRESSION: something was written');
    }
    const fault = await restore(file, (op) => { if (op.kind === 'select') throw coded('42703'); return null; }, 500);
    assert.match(fault.error, /^Nothing was restored — this workspace could not be read\. Try again\. If it happens again, the reference is [0-9a-f-]{36}\.$/);
    assert.ok(!('requestId' in fault), 'REGRESSION: the window reads a requestId as records that may have been written');
    const id = 'bk_0123456789abcdef01234567', key = `backups/org_a/${id}.json`;
    for (const body of [null, 'not json']) {
        backupStoreSeam.client = { send: async () => { if (body === null) throw new Error('the store'); return { Body: { transformToString: async () => body } }; } };
        let res;
        try { await ask(async (e, c) => (res = await backup(e, c)), 'backup', { method: 'PATCH', qs: { id }, rows: (op) => (op.table === 'backups' ? [{ id, orgId: 'org_a', type: 'manual', status: 'ready', objectKey: key, createdAt: '2026-12-07 03:00:00', stale: false }] : []) }, 'Admin'); } finally { backupStoreSeam.client = null; }
        assert.equal(res.statusCode, 503);
        assert.match(JSON.parse(res.body).error, /^Nothing was restored — the snapshot's stored file could not be read\. Try again\. If it happens again, the reference is /);
        assert.ok(quiet());
    }
});

test('RR7b a restore that throws after its first write is a 500 of its own, never "nothing was restored", and marks its row failed on time left for it — RUN', async () => {
    const warn = console.warn; let left = 0, res;
    try {
        await timed((t, began) => ask(async (e, c) => (res = await backup(e, c)), 'backup', { method: 'PATCH', qs: {}, body: { orgId: 'org_a', entities: { products: [{ id: 'p1', name: 'P' }] } }, rows: (op) => {
            if (op.kind === 'update' && op.table === 'backups') left = statementMs();
            if (op.kind === 'insert' && op.table === 'products') { t.now = began + T.RESTORE_CLEAN_MS + 1; console.warn = () => { throw new Error('unforeseen'); }; throw coded('22001'); }
            return [];
        } }, 'Admin'));
    } finally { console.warn = warn; }
    assert.equal(res.statusCode, 500);
    assert.ok(!/Nothing was restored/.test(res.body) && JSON.parse(res.body).code !== 'notStarted', res.body);
    assert.deepEqual([importRow().status, left], ['failed', T.RESTORE_END_MS - T.RESTORE_CLEAN_MS - 1]);
});

test('RR7c what it waits for is asked again: a row here after all is not waited for; a read that fails waits for them all — RUN', async () => {
    const lost = (then) => { let reads = 0; return restore({ contacts: people(1), leads: [{ id: 'l1', firstName: 'L' }] }, (op) => {
        if (op.table !== 'leads') return null;
        if (op.kind === 'insert') throw new Error('fetch failed');
        if (!idOnly(op)) return null;
        reads++;
        if (reads === 2) throw new Error('fetch failed');   // the read right after the insert
        return reads === 3 ? then() : null;
    }); };
    assert.ok(!(await lost(() => [{ id: 'l1' }])).errors.includes(R.LINKS_KEPT_WORDS), 'it is here');
    assert.ok((await lost(() => { throw new Error('fetch failed'); })).errors.includes(R.LINKS_KEPT_WORDS), 'REGRESSION: a read that failed took it for here');
});

// _links.mjs's own clean-up over made-up tables: { its answer, every op }.
async function clean(restored, tables, waiting = [], fn = 'clearStrayLinks', wrote = () => [{ id: 'x' }]) {
    G.ops = []; G.sql = true;
    G.rows = (op) => (op.kind === 'update' ? wrote(op) : op.fields && 'strays' in op.fields ? [{ strays: 0 }] : typeof tables[op.table] === 'function' ? tables[op.table](op) : tables[op.table] || []);
    try { return await L[fn]('org_a', new Map(restored), new Map(waiting)); } finally { G.sql = false; }
}
const patched = () => JSON.stringify(G.ops.filter((o) => o.kind === 'update' && o.table === 'users').map((o) => o.sql().params));   // a member's patch rides in its SQL
const wrote = (table) => G.ops.filter((o) => o.kind === 'update' && o.table === table).map((o) => o.given);

test('RR8 what names a record the restore still waits for keeps it: a column, a list, a required link, a line\'s product, a manager, a team, a settings list — RUN', async () => {
    const S = schema;
    const run = (waiting) => clean([[S.contacts, ['k1']], [S.quotes, ['q1']], [S.users, ['u1']], [S.settings, ['org_a']], [S.dispatchServicePlans, ['pl1']], [S.dispatchScheduleBlocks, ['b1']]], {
        quotes: (op) => (op.fields.lineItems ? [{ id: 'q1', lineItems: [{ productId: 'p_wait' }] }] : [{ id: 'q1' }]),
        users: (op) => (op.fields.profile ? [{ id: 'u1', kind: 'object', profile: { managerId: 'u_wait', teamId: 't_gone' } }] : []),
        settings: [{ id: 'org_a', extra: { teams: [{ id: 't1', name: 'E', repIds: ['u_wait'] }] }, asRead: '{}' }],
        dispatch_service_plans: [{ id: 'pl1', visitTemplateId: 'tpl_gone', coveredJobTypes: [] }],
        dispatch_schedule_blocks: (op) => (op.fields.blockType ? [{ blockType: 'gone' }] : []),
    }, waiting);
    const bare = await run([]);
    assert.ok(wrote('quotes').some((g) => g.lineItems[0].productId === null) && wrote('users').length === 1 && wrote('settings').length === 1 && wrote('dispatch_service_plans').length === 1, 'with nothing awaited each stray is cleared');
    assert.deepEqual([bare.quotesWithoutDeal, bare.timeOffTypesOff], [1, 1]);
    await run([[S.products, ['p_wait']], [S.users, ['u_wait']], [S.accounts, ['a_wait']], [S.opportunities, ['d_wait']], [S.contacts, ['k_wait']]]);
    assert.deepEqual([wrote('quotes'), wrote('settings')], [[], []], 'REGRESSION: a link to a record still to come was cleared for good');
    assert.ok(!patched().includes('managerId'));
    const waits = G.ops.filter((o) => o.sql).map((o) => o.sql()).filter((q) => /jsonb_array_elements_text\(\$\d+::jsonb\)/.test(q.text)).map((q) => q.params.filter((p) => /_wait"\]$/.test(p)));
    assert.deepEqual([...new Set(waits.flat())].sort(), ['["a_wait"]', '["d_wait"]', '["k_wait"]'], 'a column, a list and a required link each ask it');
    const required = G.ops.map((o) => o.sql?.()).find((q) => q && /from "quotes"/.test(q.text) && /_wait/.test(JSON.stringify(q.params)));
    assert.match(required.text, /NOT EXISTS .* and NOT \(false OR "quotes"\."opportunity_id" IN \(/s);
    const lists = await run([[S.settings, ['org_a']]]);
    assert.deepEqual([wrote('dispatch_service_plans'), lists.timeOffTypesOff], [[], 0], 'no list to judge by');
    assert.ok(!patched().includes('teamId'), 'REGRESSION: a team was cleared while the org\'s list was still to come');
});

test('RR9 a plan\'s links into the org\'s lists: a template and a job type it lacks cleared, the rest kept, the row only as read; an org with no settings row judges none; a lost type over is history — RUN', async () => {
    const S = schema, plan = { id: 'pl1', visitTemplateId: 'tpl_gone', coveredJobTypes: ['jt1', 'jt_gone'] };
    const settings = [{ id: 's', extra: { dispatchJobTemplates: [{ id: 'tpl1', name: 'T' }], dispatchJobTypes: [{ id: 'jt1', name: 'J' }] } }];
    const got = await clean([[S.dispatchServicePlans, ['pl1']]], { dispatch_service_plans: [plan], settings });
    assert.deepEqual([got.cleared, got.failed, wrote('dispatch_service_plans')], [2, [], [{ visitTemplateId: null, coveredJobTypes: ['jt1'] }]]);
    const q = G.ops.find((o) => o.kind === 'update' && o.table === 'dispatch_service_plans').sql();
    assert.ok(q.params.includes('org_a') && q.params.includes('tpl_gone') && q.params.includes('["jt1","jt_gone"]'), JSON.stringify(q));
    await clean([[S.dispatchServicePlans, ['pl1']]], { dispatch_service_plans: [{ ...plan, visitTemplateId: 'tpl1', coveredJobTypes: '["jt1"]' }], settings });
    assert.deepEqual(wrote('dispatch_service_plans'), [], 'each of the org\'s, a list as text too');
    const none = await clean([[S.dispatchServicePlans, ['pl1']], [S.users, ['u1']]], { dispatch_service_plans: [plan], users: [{ id: 'u1', kind: 'object', profile: { teamId: 't1' } }] });
    assert.deepEqual([none.cleared, wrote('dispatch_service_plans'), wrote('users')], [0, [], []], 'REGRESSION: every one was cleared against no list');
    const missed = await clean([[S.dispatchServicePlans, ['pl1']]], { dispatch_service_plans: [plan], settings }, [], 'clearStrayLinks', () => []);
    assert.equal(missed.cleared, 0, 'a plan saved meanwhile is not written, and not counted');
    const failed = await clean([[S.dispatchServicePlans, ['pl1']]], { dispatch_service_plans: () => { throw new Error('no'); }, settings });
    assert.deepEqual(failed.failed, ['dispatch_service_plans.visit_template_id, covered_job_types']);
    const blocks = await clean([[S.dispatchScheduleBlocks, ['b1', 'b2']]], { settings: [{ id: 's', dispatchBlockTypes: [{ id: 'bt1', label: 'Leave' }] }], dispatch_schedule_blocks: (op) => (op.fields.blockType ? [{ blockType: 'bt1' }, { blockType: 'bt_gone' }] : []) });
    assert.equal(blocks.timeOffTypesOff, 1, 'the one its list lacks alone');
    const unread = await clean([[S.dispatchScheduleBlocks, ['b1']]], { settings, dispatch_schedule_blocks: (op) => { if (op.fields.blockType) throw new Error('no'); return []; } });
    assert.ok(unread.failed.includes('dispatch_schedule_blocks.block_type'), JSON.stringify(unread));
    await clean([[S.dispatchScheduleBlocks, ['b1']]], { settings });
    assert.match(G.ops.find((o) => o.table === 'dispatch_schedule_blocks' && o.fields.blockType).sql().text, /"end_date" >= \$\d/, 'one already over is not asked');
});

test("RR9b a quote's line loses only a product the org lacks, its edit stamped; a member a team, a pin or a manager it lacks, the rest of the profile as stored; one stored as text is left, uncounted; a failure named, the rest go on — RUN", async () => {
    const S = schema, ids = [[S.quotes, ['q1', 'q2']], [S.users, ['m1', 'm2', 'm3']]];
    const tables = (fails) => ({
        quotes: () => { if (fails) throw new Error('no'); return [{ id: 'q1', lineItems: [{ productId: 'p_a', qty: 1 }, { productId: 'p_gone', productName: 'W' }, { description: 'Own' }] }, { id: 'q2', lineItems: [{ productId: 'p_a' }] }]; },
        products: [{ id: 'p_a' }], saved_reports: [{ id: 'rep_a' }],
        settings: [{ id: 'org_a', extra: { teams: [{ id: 'east', name: 'East' }] } }],
        users: (op) => (op.fields.profile ? [{ id: 'm1', kind: 'object', profile: { teamId: 'gone', pinnedReports: ['rep_a', 'rep_gone'], managerId: 'm2' } }, { id: 'm2', kind: 'object', profile: { teamId: 'east', managerId: 'm2' } }, { id: 'm3', kind: 'string', profile: { teamId: 'gone' } }] : [{ id: 'm1' }, { id: 'm2' }]),
    });
    const got = await clean(ids, tables());
    const [lines] = G.ops.filter((o) => o.kind === 'update' && o.table === 'quotes' && o.given.lineItems);
    assert.deepEqual(lines.given.lineItems, [{ productId: 'p_a', qty: 1 }, { productId: null, productName: 'W' }, { description: 'Own' }]);
    assert.ok(lines.given.updatedAt instanceof Date, 'its edit stamped, so a save read before it is refused');
    assert.match(lines.sql().text, /where \("quotes"\."org_id" = \$\d+ and "quotes"\."id" = \$\d+\)/);
    assert.deepEqual(lines.sql().params.slice(-2), ['org_a', 'q1']);
    const members = G.ops.filter((o) => o.kind === 'update' && o.table === 'users');
    assert.deepEqual(members.map((o) => Object.keys(o.given)), [['profile', 'teamJoinedAt'], ['profile', 'teamJoinedAt']], 'never the team\'s name');
    const [m1, m2] = members.map((o) => o.sql());
    assert.match(m1.text, /set "profile" = coalesce\("users"\."profile", '\{\}'::jsonb\) \|\| \$1::jsonb, .*where \("users"\."org_id" = \$\d+ and "users"\."id" = \$\d+ and jsonb_typeof\("users"\."profile"\) = 'object'\)/);
    assert.deepEqual([JSON.parse(m1.params[0]), members[0].given.teamJoinedAt], [{ teamId: null, pinnedReports: ['rep_a'] }, null], 'a team cleared clears the day they joined it');
    assert.deepEqual([JSON.parse(m2.params[0]), members[1].given.teamJoinedAt === null], [{ managerId: null }, false], 'their own manager');
    assert.deepEqual([got.cleared, got.failed], [4, []], 'REGRESSION if more: a profile the write never reaches was counted');
    const failed = await clean(ids, tables(true));
    assert.ok(failed.failed.includes('quotes.lineItems') && wrote('users').length === 2, JSON.stringify(failed));
});

test('RR10 plans, plan visits and time off come back, each after what it names; what names no record is said — RUN', async () => {
    const file = { dispatch: { scheduleBlocks: [{ id: 'b1', techId: 't1', blockType: 'gone', startDate: '2099-01-01', endDate: '2099-01-02' }], planVisits: [{ id: 'v1', customerId: 'dc1', planId: 'pl1', dueDate: '2026-01-01', action: 'skipped' }],
        servicePlans: [{ id: 'pl1', name: 'P', coveredJobTypes: '["jt1"]' }], technicians: [{ id: 't1', firstName: 'T' }], customers: [{ id: 'dc1', name: 'C', servicePlanId: 'pl1' }] } };
    const r = await restore(file, (op) => (op.table === 'dispatch_schedule_blocks' && op.fields?.blockType && op.kind === 'select' ? [{ blockType: 'gone' }]
        : op.kind === 'select' && idOnly(op) && /NOT EXISTS/.test(op.sql().text) ? [{ id: 'x' }] : null));
    const order = G.ops.filter((o) => o.kind === 'insert' && /^dispatch_/.test(o.table)).map((o) => o.table);
    assert.deepEqual(order, ['dispatch_technicians', 'dispatch_service_plans', 'dispatch_customers', 'dispatch_plan_visits', 'dispatch_schedule_blocks']);
    assert.deepEqual(G.ops.find((o) => o.kind === 'insert' && o.table === 'dispatch_service_plans').given[0].coveredJobTypes, ['jt1'], 'a list given as text is stored as a list');
    assert.equal(r.imported, 5);
    for (const words of [/^1 plan visit names a customer that is not in this organization/, /^1 plan visit names a service plan that is not/, /^1 time-off entry names a technician that is not/, /^1 time-off entry has a reason your list no longer has — each shows as "Unlisted type"/, /^1 plan visit is skipped or deferred again, as in the backup — check Service due\.$/]) assert.ok(r.notes.some((n) => words.test(n)), `${words}: ${JSON.stringify(r.notes)}`);
    assert.match(audit(), /1 plan visit with a customer not in this org · 1 plan visit with a plan not in this org · 1 time-off entry with a technician not in this org · 1 time-off entry of a type not in this org/);
});

test('RR11 an erasure takes a customer\'s plan visits and a technician\'s time off with them; a technician\'s name is no billing contact\'s; one still here takes nothing', () => {
    const file = () => ({ quotes: [{ id: 'q1', billingContact: 'Tess Tech' }], dispatch: { technicians: [{ id: 't1', firstName: 'Tess', lastName: 'Tech', email: 'gone@x.com' }], scheduleBlocks: [{ id: 'b1', techId: 't1' }, { id: 'b2', techId: 't2' }], customers: [{ id: 'dc1', name: 'C', contactEmail: 'gone@x.com' }], planVisits: [{ id: 'v1', customerId: 'dc1' }, { id: 'v2', customerId: 'dc2' }] } });
    const out = R.erasedPlan(file(), new Set(['gone@x.com']));
    const d = out.entities.dispatch;
    assert.deepEqual([d.technicians, d.customers, d.scheduleBlocks.map((b) => b.id), d.planVisits.map((v) => v.id)], [[], [], ['b2'], ['v2']], 'REGRESSION: what is theirs alone came back without them');
    assert.equal(out.entities.quotes[0].billingContact, 'Tess Tech');
    assert.deepEqual(out.left.technicians, ['t1']);
    const held = R.erasedPlan(file(), new Set(['gone@x.com']), { held: { technicians: new Set(['t1']), customers: new Set(['dc1']) } }).entities.dispatch;
    assert.deepEqual([held.scheduleBlocks.length, held.planVisits.length], [2, 2]);
});

test('RR12 a member comes back in the role the file gives, said; a role the app has none of is a Sales Rep\'s; never their own manager — RUN', async () => {
    const users = [{ id: 'u1', name: 'Pat Smith', email: 'p@itest.invalid', role: 'Admin', profile: { managerId: 'u1', manager: 'pat smith' } }, { id: 'u2', name: 'Lee Ray', email: 'l@itest.invalid', role: 'Owner', profile: { managerId: 'u2', manager: 'Someone Else' } }, { id: 'u3', name: 'Kim Oh', email: 'k@itest.invalid', profile: { managerId: 'u1', manager: 'Pat Smith' } }];
    const r = await restore({ users });
    const rows = G.ops.find((o) => o.kind === 'insert' && o.table === 'users').given;
    assert.deepEqual(rows.map((u) => [u.role, u.profile.managerId, u.profile.manager]), [['Admin', null, null], ['User', null, 'Someone Else'], [undefined, 'u1', 'Pat Smith']]);
    assert.ok(r.notes.includes(R.ownManagersWords(2)) && r.notes.some((n) => n.includes('"Pat Smith" (Admin), "Lee Ray", "Kim Oh".')), JSON.stringify(r.notes));
    assert.match(audit(), /3 members restored inactive: Pat Smith \(Admin\), Lee Ray, Kim Oh · 2 named as their own manager, cleared/);
    assert.match(R.ownManagersWords(1), /^1 restored member was named as their own manager/);
    const kept = await restore({ users: users.slice(0, 1) }, (op) => (op.kind === 'insert' && op.table === 'users' ? [] : null));   // another org holds the id
    assert.ok(!kept.notes.some((n) => /own manager/.test(n)), JSON.stringify(kept.notes));
    const long = R.membersLanding([], [{ id: 'u9', name: 'N', email: 'n@itest.invalid', profile: { teamId: 't' } }], { erased: new Set(), teamNames: new Map([['t', 'T'.repeat(300)]]) });
    assert.equal(long.rows[0].team.length, 255);
});

test('RR13 a member back under a number: their restored records carry the new name, theirs alone, on a second run too; one whose number nobody\'s name forced is said apart — RUN', async () => {
    const roster = [{ id: 'u_here', name: 'pat smith', email: 'h@itest.invalid' }, { id: 'u1', name: 'Pat Smith (2)', email: 'p@itest.invalid' }];
    const file = { users: [{ id: 'u1', name: 'Pat Smith', email: 'p@itest.invalid' }], contacts: [{ id: 'c1', firstName: 'A', ownerId: 'u1', assignedRep: 'Pat Smith' }], tasks: [{ id: 't1', title: 'T', ownerId: 'u1', assignedTo: 'Pat Smith' }] };
    const r = await restore(file, (op) => (op.table === 'users' && op.kind === 'select' && op.fields && 'name' in op.fields ? roster : op.kind === 'update' && ('assignedRep' in op.given || 'assignedTo' in op.given) ? [{ id: 'x' }] : null));
    const renames = G.ops.filter((o) => o.kind === 'update' && ['contacts', 'tasks'].includes(o.table) && ('assignedRep' in o.given || 'assignedTo' in o.given));
    assert.deepEqual(renames.map((o) => [o.table, o.given]), [['contacts', { assignedRep: 'Pat Smith (2)' }], ['tasks', { assignedTo: 'Pat Smith (2)' }]]);
    const q = renames[0].sql();
    assert.match(q.text, /"org_id" = \$2 and "contacts"\."id" in \(\$3\) and "contacts"\."owner_id" = \$4 and lower\(btrim\("contacts"\."assigned_rep"\)\) = lower\(\$5\)/);
    assert.deepEqual(q.params, ['Pat Smith (2)', 'org_a', 'c1', 'u1', 'Pat Smith']);
    assert.ok(r.notes.includes('2 restored records of renamed members carry the new name.'), JSON.stringify(r.notes));
    assert.match(audit(), /2 records moved to a renamed member's new name/);
    const failed = await restore(file, (op) => { if (op.kind === 'update' && 'assignedRep' in op.given) throw new Error('no'); return op.table === 'users' && op.kind === 'select' && op.fields && 'name' in op.fields ? roster : null; });
    assert.ok(failed.errors.some((e) => /^owners: not checked on contacts for a renamed member's old name/.test(e)), JSON.stringify(failed.errors));
    // Which are: numbered here, the filed name another's — never one renamed by a person since, or whose name is free.
    const here = (now, others = ['Pat Smith']) => N.numberedHere([{ id: 'u1', name: now }, ...others.map((name, i) => ({ id: `o${i}`, name }))], file.users).length;
    assert.deepEqual([here('Pat Smith (2)'), here('Patricia Jones'), here('Pat Smith (2)', ['Lee']), here('Pat Smith'), here('Pat Smith (2)', [])], [1, 0, 0, 0, 0]);
    const renamed = [{ id: 'u1', from: 'Pat', to: 'Pat (2)' }, { id: 'u2', from: 'Lee', to: 'Lee (2)' }, { id: 'u3', from: '', to: 'x@y.z' }, { id: 'u4', from: '', to: 'u4' }];
    assert.deepEqual(N.restoreNotes(renamed, [{ id: 'o', name: 'Pat' }, { id: 'u2', name: 'Lee (2)' }]), ['1 member was restored under another name — a member of this workspace already has theirs: "Pat" as "Pat (2)".', '1 member was restored under another name: "Lee" as "Lee (2)".',
        '1 member was restored with no name in the file — named by their address: "x@y.z".', '1 member was restored with no name in the file — named by their id: "u4".']);
});

test('RR14 while the org\'s settings are not restored, no stage, pipeline or licence level is judged by the app\'s own lists, and it is said — RUN', async () => {
    const file = { opportunities: [{ id: 'd1', opportunityName: 'D', stage: 'Their Own Stage' }], settings: [{ id: 'x', extra: {} }], dispatch: { technicians: [{ id: 't1', firstName: 'T', licenseLevel: 'Theirs' }] } };
    const level = (op) => (op.table === 'dispatch_technicians' && op.fields && 'licenseLevel' in op.fields ? [{ licenseLevel: 'Theirs' }] : null);
    const waits = await restore(file, (op) => { if (op.table === 'settings' && op.kind === 'insert') throw new Error('fetch failed'); return level(op); });
    assert.ok(waits.errors.includes(R.LISTS_WAIT_WORDS), JSON.stringify(waits.errors));
    assert.ok(!waits.notes.some((n) => /stage|licence/i.test(n)), JSON.stringify(waits.notes));
    const calm = await restore(file, level);
    assert.ok(calm.notes.some((n) => /stage/.test(n)) && calm.notes.some((n) => /licence/i.test(n)) && !calm.errors.includes(R.LISTS_WAIT_WORDS), JSON.stringify(calm));
});

test('RR14b the settings land before what names their lists, so a restore that stops early has checked what it restored — RUN', async () => {
    const r = await timed((t, began) => restore({ activities: people(60), opportunities: [{ id: 'd1', opportunityName: 'D', stage: 'Their Own Stage' }], settings: [{ id: 'x', extra: {} }] },
        (op) => { if (op.kind === 'insert' && op.table === 'activities') t.now = began + T.RESTORE_LAND_MS; return null; }));
    assert.ok(r.unfinished && r.notes.includes(R.stagesOffWords(1)) && !r.errors.includes(R.LISTS_WAIT_WORDS), JSON.stringify(r));
});

test('RR15 a dispatch customer whose account cannot be read is not sent, and is left for the next run; the rest of Dispatch goes on — RUN', async () => {
    const r = await restore({ dispatch: { customers: [{ id: 'dc1', name: 'C' }], jobs: [{ id: 'j1', customerId: 'dc1' }] } }, (op) => { if (op.table === 'dispatch_customers' && op.kind === 'select' && op.fields && 'customerNumber' in op.fields) throw new Error('no'); return null; });
    assert.deepEqual([sent('dispatch_customers'), sent('dispatch_jobs'), r.unfinished], [[], [['j1']], true]);
    assert.ok(r.errors.includes(R.unsentWords(1, null)) && !r.notes.some((n) => /names a customer that is not/.test(n)), JSON.stringify(r));
});

test('RR16 inside a time of its own a statement ends by it and by its step, read as it goes out; outside, by the bound every statement has', () => timed(async (t) => {
    const clock = { until: t.now + 20_000, stepMs: 8_000 };
    assert.equal(statementMs(), T.DB_STATEMENT_MS);
    await withinTime(clock, async () => {
        assert.equal(statementMs(), 8_000);
        t.now += 15_000;
        await new Promise((done) => setImmediate(done));
        assert.equal(statementMs(), 5_000, 'what is left');
        clock.until += 60_000;
        assert.equal(statementMs(), 8_000, 'moved while it runs');
        clock.until = t.now - 5;
        assert.equal(statementMs(), 1, 'past it: at once, never without end');
    });
    assert.equal(statementMs(), T.DB_STATEMENT_MS);
}));

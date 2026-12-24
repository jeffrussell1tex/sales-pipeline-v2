// tests/import-names.test.mjs (state §0.447; the batch plan's step 106; guide §18b192, §18b105; Jeff, 15 Dec, Q22 "A" — an
// import is held to the rule of creates and renames; Q23 "A" — a name only another rep's account has refuses the row in words)
// An import makes no second account of a name: its row is refused by its row in the file, the rest import; a contact
// import's new company alike. Here the importers' side: the plan at Preview (importLinks.js), the rows the server's check
// names left out with the rows under them (importParents.js withoutTaken), and ModalLayer's contacts and accounts handlers
// run as written over the real bulk client and a server that answers as accounts.mjs does. The server's half:
// tests/account-names.test.mjs; the whole road, a file to a stored row: tests/importers-e2e.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planAccountImport } from '../src/utils/importLinks.js';
import * as parents from '../src/utils/importParents.js';
import * as receipts from '../src/utils/importReceipt.js';
import * as rowsMod from '../src/utils/importRows.js';
import { makeBulkClient, precheckImport, precheckDealImport, CHECK_UNPROVEN } from '../src/utils/bulkClient.js';

const HIDDEN = "An account of this name exists that you can't open — ask an Admin.";
const refusedOf = (p) => p.refused.map((r) => [r.rowNumber, r.field, r.why]);
const plan = (rows, accounts = []) => planAccountImport(rows.map(([name, parentAccount = '']) => ({ name, parentAccount })), rows.map((_, i) => i + 2), accounts);

test('IN1 the plan: two new rows of one name are both refused whatever their parents; two alike but for punctuation, under two parents, are made; a row under a refused one is refused', () => {
    const ACCTS = [{ id: 'shell', name: 'Shell', accountTier: 'account' }, { id: 'acme', name: 'Acme', accountTier: 'account' }];
    const p = plan([['Port Allen', 'Shell'], ['PORT ALLEN ', 'Acme'], ['Dock', 'Port Allen'], ['Pier', 'Dock'], ['Other', 'Shell']], ACCTS);
    assert.deepEqual(p.records.map((r) => r.name), ['Other'], 'REGRESSION (§0.447): an import made two accounts of one name');
    assert.deepEqual(refusedOf(p), [
        [2, 'Account Name', 'Rows 2 and 3 each make “Port Allen” — one account of a name. Keep one of them, or give each its own name.'],
        [3, 'Account Name', 'Rows 2 and 3 each make “PORT ALLEN” — one account of a name. Keep one of them, or give each its own name.'],
        [4, 'Parent Account', 'Its parent “Port Allen” (rows 2 and 3) is refused too.'],
        [5, 'Parent Account', 'Its parent “Dock” (row 4) is refused too.'],
    ]);
    const spelt = plan([['Acme Inc', 'Shell'], ['Acme, Inc.', 'Acme']], ACCTS);
    assert.deepEqual([spelt.records.map((r) => r.name), spelt.refused], [['Acme Inc', 'Acme, Inc.'], []], 'two names, two accounts');
    const under = plan([['Acme Inc', 'Shell'], ['Acme, Inc.', 'Shell']], ACCTS);
    assert.deepEqual(refusedOf(under).map((r) => r[2]), ['Rows 2 and 3 each make “Acme Inc” under the same Parent Account — keep one of them.', 'Rows 2 and 3 each make “Acme, Inc.” under the same Parent Account — keep one of them.'], 'as before');
    const three = plan([['Port Allen', 'Shell'], ['Port Allen', 'Shell'], ['Port Allen', 'Acme']], ACCTS);
    assert.deepEqual(refusedOf(three).map((r) => r[2]), ['Rows 2 and 3 each make “Port Allen” under the same Parent Account — keep one of them.', 'Rows 2 and 3 each make “Port Allen” under the same Parent Account — keep one of them.',
        'Rows 2, 3 and 4 each make “Port Allen” — one account of a name. Keep one of them, or give each its own name.']);
});

test('IN2 withoutTaken: a taken row, its child and its grandchild left out, each named by its row in the file; the others kept, an emptied level dropped', () => {
    const levels = [
        [{ id: 'a', name: 'Zed', parentAccountId: null }, { id: 'b', name: 'Yak', parentAccountId: null }],
        [{ id: 'a1', name: 'Zed North', parentAccountId: 'a' }, { id: 'b1', name: 'Yak North', parentAccountId: 'b' }, { id: 'c1', name: 'Shell North', parentAccountId: 'shell' }],
        [{ id: 'a2', name: 'Zed Dock', parentAccountId: 'a1' }],
    ];
    const rowOfId = new Map([['a', 2], ['b', 3], ['a1', 7], ['b1', 5], ['c1', 6], ['a2', 4]]);
    const out = parents.withoutTaken(levels, [{ id: 'a', error: HIDDEN }], rowOfId);
    assert.deepEqual(out.levels, [[levels[0][1]], [levels[1][1], levels[1][2]]]);
    assert.deepEqual(out.refusedRows, [
        { rowNumber: 2, field: 'Account Name', value: 'Zed', why: HIDDEN },
        { rowNumber: 7, field: 'Parent Account', value: 'Zed', why: 'Its parent “Zed” (row 2) is refused too.' },
        { rowNumber: 4, field: 'Parent Account', value: 'Zed North', why: 'Its parent “Zed North” (row 7) is refused too.' },
    ]);
    assert.deepEqual(parents.withoutTaken(levels, [], rowOfId), { levels, refusedRows: [] }, 'nothing taken: every row stands');
});

// ── ModalLayer's handlers, run as written ────────────────────────────────────────────────────────────────────────────
const ml = readFileSync(new URL('../src/components/layout/ModalLayer.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const handler = (start, end) => {
    const i = ml.indexOf(start);
    assert.ok(i > -1 && ml.indexOf(end, i) > i, `the handler: ${start}`);
    return ml.slice(i, ml.indexOf(end, i)).replace(/\}\}\s*$/, '}').slice(start.indexOf('async'));
};
const SRC = {
    contacts: handler('onImportContacts={async (', '\n                    onImportAccounts={'),
    accounts: handler('onImportAccounts={async (', '\n                    onImportOpportunities={'),
    opportunities: handler('onImportOpportunities={async (', '\n                    onImportUsers={'),
};
// A server as accounts.mjs and contacts.mjs answer an import: `taken` — the names its check finds; `race` — the names taken
// once the check has passed; `check` — another answer to a check, by endpoint; `bad` — the names a write refuses by themselves;
// `down` — the new rows' request answered a refusal of the whole.
function world(type, { taken = [], race = [], check = {}, bad = [], down = false, org = { now: 'org_a' } } = {}) {
    const sent = [];
    const json = (status, body) => new Response(JSON.stringify(body), { status });
    const bulk = makeBulkClient(async (url, { method, body }) => {
        const rows = JSON.parse(body), to = url.split('/').pop();
        sent.push([method, to, rows]);
        const named = (names) => rows.filter((r) => names.includes(r.name)).map((r) => ({ id: r.id, error: HIDDEN }));
        if (to.includes('?check=true')) return json(200, { checked: rows.length });
        if (to.includes('?check=owners')) return check[to.split('?')[0]]?.(rows, org) ?? json(200, to.startsWith('accounts') ? { checked: rows.length, taken: named(taken) } : { checked: rows.length });
        if (method === 'PUT') return json(200, { updated: rows.length, notFound: [], forbidden: [] });
        if (down) return json(429, { error: 'Too many requests.' });
        const failed = to === 'accounts' ? named(race).map((f) => ({ ...f, code: 'nameTaken', field: 'name' })) : [];
        failed.push(...rows.filter((r) => bad.includes(r.name || r.opportunityName)).map((r) => ({ id: r.id, error: 'This row could not be saved.' })));
        return json(201, { insertedIds: rows.map((r) => r.id).filter((id) => !failed.some((f) => f.id === id)), failed });
    });
    const set = {};
    const setter = (k) => (f) => { set[k] = f(set[k] || []); };
    const progress = [];
    const scope = { ...receipts, ...parents, ...rowsMod, bulk, precheckImport, precheckDealImport, todayLocal: () => '2026-12-24', heldAsStamped: (landed) => landed, currentUserId: 'usr_me', currentUser: 'Ada Admin',
        requestOrg: () => org.now, stillOrg: (o) => o === org.now, stopped: () => 'stopped', onProgress: (done, total) => progress.push([done, total]),
        setAccounts: setter('accounts'), setContacts: setter('contacts'), setOpportunities: setter('opportunities'), applyOverwrites: () => {}, loadAccounts: () => {}, loadContacts: () => {}, loadOpportunities: () => {},
        settle: (r, noun) => { if (!receipts.isClean(r)) throw new receipts.ImportError(r, noun); return r; } };
    const run = new Function(...Object.keys(scope), `return ${SRC[type]};`)(...Object.values(scope));
    // → what the window reads: the receipt, answered or thrown.
    const go = async (...args) => { try { return await run(...args); } catch (e) { if (!e.receipt) throw e; return e.receipt; } };
    return { sent, set, progress, go, roads: () => sent.map(([m, to, rows]) => [m, to, rows.map((r) => r.name || r.firstName || r.opportunityName || r.id)]) };
}
const counts = ({ created, updated, failed, attempted, refused, companies }) => ({ created, updated, failed, attempted, refused, companies });
const account = (ref, name, row, parent = null) => ({ _ref: ref, _row: row, _parent: parent, _tier: parent ? 'business_unit' : 'account', name, parentAccount: '' });
const contact = (firstName, row, company, more = {}) => ({ firstName, lastName: 'X', _row: row, company: company || '', _company: company ? { key: company.toLowerCase(), name: company } : null, ...more });

test('IN3 the accounts import: a row whose name is taken, and the row under it, are never sent; the others and the Overwrites are; the receipt lists both by their rows', async () => {
    const w = world('accounts', { taken: ['Hidden Co'] });
    const r = await w.go([account(0, 'Hidden Co', 2), account(1, 'Under it', 3, { ref: 0 }), account(2, 'New One', 4)], [{ name: 'Beta', city: 'Reno', _existingId: 'a1' }]);
    assert.deepEqual(w.roads(), [['POST', 'accounts?check=owners', ['Hidden Co', 'New One', 'Under it']], ['POST', 'accounts', ['New One']], ['PUT', 'accounts', ['a1']]],
        'REGRESSION (§0.447): an account of a name another has was sent, or the rest were not');
    assert.deepEqual(counts(r), { created: 1, updated: 1, failed: 0, attempted: 2, refused: 2, companies: 0 });
    assert.deepEqual(r.refusedRows, [{ rowNumber: 2, field: 'Account Name', value: 'Hidden Co', why: HIDDEN }, { rowNumber: 3, field: 'Parent Account', value: 'Hidden Co', why: 'Its parent “Hidden Co” (row 2) is refused too.' }]);
    assert.equal(r.error, null);
    assert.deepEqual(w.progress.at(-1), [2, 2], 'the bar counts what is sent');
    const none = world('accounts', { taken: ['Hidden Co'] });
    const only = await none.go([account(0, 'Hidden Co', 2)], [{ name: 'Beta', city: 'Reno', _existingId: 'a1' }]);
    assert.deepEqual([none.roads().slice(1), counts(only)], [[['PUT', 'accounts', ['a1']]], { created: 0, updated: 1, failed: 0, attempted: 1, refused: 1, companies: 0 }], 'no new row left: the Overwrites still go');
});

test('IN4 the contacts import: its new companies are checked before any is made; a taken one drops its contacts and its Overwrite, by row; the others and their companies land; a refused owner still makes no company', async () => {
    const w = world('contacts', { taken: ['Hidden Co'] });
    const r = await w.go([contact('Ann', 2, 'Hidden Co'), contact('Bo', 3, 'Zeta'), contact('Cy', 4)],
        [contact('Dee', 5, 'Hidden Co', { _existingId: 'c1' }), contact('Eve', 6, 'Zeta', { _existingId: 'c2' })]);
    assert.deepEqual(w.roads(), [['POST', 'contacts?check=owners', ['Ann', 'Bo', 'Cy']], ['POST', 'accounts?check=owners', ['Hidden Co', 'Zeta']], ['POST', 'accounts', ['Zeta']], ['POST', 'contacts', ['Bo', 'Cy']], ['PUT', 'contacts', ['Eve']]],
        'REGRESSION (§0.447): a second company of a hidden name was made, or its contacts sent');
    const zeta = w.sent[2][2][0].id;
    assert.deepEqual([w.sent[3][2][0].accountId, w.sent[4][2][0].accountId], [zeta, zeta], 'the ones left on the company made');
    assert.deepEqual(r.refusedRows, [{ rowNumber: 2, field: 'Company', value: 'Hidden Co', why: HIDDEN }, { rowNumber: 5, field: 'Company', value: 'Hidden Co', why: HIDDEN }]);
    assert.deepEqual(counts(r), { created: 2, updated: 1, failed: 0, attempted: 3, refused: 2, companies: 1 });
    assert.deepEqual(w.progress.at(-1), [3, 3], 'the bar counts what is sent');
    assert.ok(w.sent.every(([, , rows]) => rows.every((x) => !('_row' in x) && !('_company' in x))), "never a row's place in the file");
    const owner = world('contacts', { check: { contacts: (rows) => new Response(JSON.stringify({ error: 'No such member.', ids: [rows[0].id] }), { status: 400 }) } });
    const no = await owner.go([contact('Ann', 2, 'Zeta')], []);
    assert.deepEqual([owner.roads().length, no.error, no.refusedRows], [1, 'Nothing was imported. No such member. Row 2 of the file.', []], 'the owners first, the whole file');
});

test('IN5 a check that names nothing imports as before; one that proves nothing, refuses, or is cut by an org switch sends nothing', async () => {
    const old = (rows) => new Response(JSON.stringify({ checked: rows.length }), { status: 200 });   // a server before this batch
    const a = world('accounts', { check: { accounts: old } });
    assert.deepEqual([counts(await a.go([account(0, 'New', 2)], [])).created, a.roads().length], [1, 2]);
    const c = world('contacts', { check: { accounts: old } });
    assert.deepEqual(counts(await c.go([contact('Ann', 2, 'Zeta')], [])), { created: 1, updated: 0, failed: 0, attempted: 1, refused: 0, companies: 1 });
    const page = () => new Response('<html>', { status: 502 });
    const refuses = () => new Response(JSON.stringify({ error: 'No.' }), { status: 400 });
    const cut = (rows, org) => { org.now = 'org_b'; return old(rows); };
    for (const [type, rows] of [['accounts', () => [account(0, 'New', 2)]], ['contacts', () => [contact('Ann', 2, 'Zeta')]]]) {
        for (const [check, error] of [[page, CHECK_UNPROVEN], [refuses, 'Nothing was imported. No.']]) {
            const w = world(type, { check: { accounts: check } });
            const r = await w.go(rows(), []);
            assert.deepEqual([r.error, r.failed, r.attempted, w.sent.filter(([, to]) => !to.includes('check')).length], [error, 1, 1, 0], `${type}: ${error}`);
        }
        const w = world(type, { check: { accounts: cut } });
        assert.deepEqual([await w.go(rows(), []), w.sent.filter(([, to]) => !to.includes('check')).length], ['stopped', 0], `${type}: an org switch`);
    }
});

test('IN6 a name taken once the check has passed: its row counted as not saved and listed by its row, its sub-account made with no parent, said', async () => {
    const w = world('accounts', { race: ['Zed'] });
    const r = await w.go([account(0, 'Zed', 2), account(1, 'Zed North', 3, { ref: 0 }), account(2, 'Yak', 4)], []);
    assert.deepEqual(counts(r), { created: 2, updated: 0, failed: 1, attempted: 3, refused: 0, companies: 0 });
    assert.deepEqual(r.refusedRows, [{ rowNumber: 2, field: 'Account Name', value: 'Zed', why: HIDDEN }], 'REGRESSION (§0.447): a row the server refused was not named');
    assert.deepEqual(w.sent.at(-1)[2].map((x) => [x.name, x.parentAccountId]), [['Zed North', null]]);
    assert.match(r.error, /1 of the failures are parent accounts \(Zed\), so 1 sub-account under them imported without a parent link\./);
});

test('IN8 a new row refused by itself does not hold back the Overwrites of an accounts or a deals import; a failed request does, and they are counted as not saved', async () => {
    const files = {
        accounts: [[account(0, 'Bad', 2), account(1, 'Good', 3)], [{ name: 'Beta', city: 'Reno', _existingId: 'x1' }]],
        opportunities: [[{ opportunityName: 'Bad', _row: 2 }, { opportunityName: 'Good', _row: 3 }], [{ nextSteps: 'Call', _existingId: 'x1', _row: 4 }]],
    };
    for (const [type, [rows, overwrites]] of Object.entries(files)) {
        const w = world(type, { bad: ['Bad'] });
        const r = await w.go(rows, overwrites);
        assert.deepEqual(w.roads().filter(([, to]) => !to.includes('check')), [['POST', type, ['Bad', 'Good']], ['PUT', type, ['x1']]], `REGRESSION (§0.447): ${type}: one refused row held back the Overwrites`);
        assert.deepEqual(counts(r), { created: 1, updated: 1, failed: 1, attempted: 3, refused: 0, companies: 0 }, type);
        assert.equal(r.why, 'This row could not be saved.');
        const d = world(type, { down: true });
        const no = await d.go(rows, overwrites);
        assert.ok(d.roads().every(([m, to]) => m === 'POST' || to.includes('check')), `${type}: nothing sent after a failed request`);
        assert.deepEqual(counts(no), { created: 0, updated: 0, failed: 3, attempted: 3, refused: 0, companies: 0 }, `REGRESSION (§0.447): ${type}: the Overwrites never sent were said nowhere`);
        assert.match(no.error, /Too many requests/);
    }
});

test('IN7 a company taken after the check stops the contacts: the rows the check refused are still listed, and only the rest counted as not saved', async () => {
    const w = world('contacts', { taken: ['Hidden Co'], race: ['Zeta'] });
    const r = await w.go([contact('Ann', 2, 'Hidden Co'), contact('Al', 3, 'Hidden Co'), contact('Bo', 4, 'Zeta'), contact('Cy', 5)], []);
    assert.deepEqual(w.roads().at(-1), ['POST', 'accounts', ['Zeta']], 'no contact sent');
    assert.deepEqual(counts(r), { created: 0, updated: 0, failed: 2, attempted: 2, refused: 2, companies: 0 });
    assert.deepEqual(r.refusedRows.map((x) => x.rowNumber), [2, 3], 'REGRESSION (§0.447): the refused rows lost from the Results');
    assert.equal(r.error, "1 of 1 new companies did not save (An account of this name exists that you can't open — ask an Admin), so no contact was sent.");
});

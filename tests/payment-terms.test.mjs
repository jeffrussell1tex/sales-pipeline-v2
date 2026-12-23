// tests/payment-terms.test.mjs — THE GUARD for the payment terms a quote and an invoice are given (state §0.442, guide §18b255):
// one list (src/utils/paymentTerms.js), the org's default read where nothing else names terms, and an invoice's due date that
// follows its issue date and terms until one is typed by hand. The rules RUN, and invoices.mjs RUN over the fakes of
// tests/gates/engine.mjs; a new quote's default is quote-server.test.mjs's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, ask } from './gates/engine.mjs';
import { PAYMENT_TERMS, QUOTE_TERMS_FALLBACK, INVOICE_TERMS_FALLBACK, termsOf, defaultTermsOf, defaultTermsRefused } from '../src/utils/paymentTerms.js';
import { DEFAULT_PAYMENT_TERMS, dueDateFromTerms, dueDateFollowing } from '../src/utils/invoices.js';
const G = globalThis.__gates;
G.sql = true;

// ── the list ─────────────────────────────────────────────────────────────────
test('PT1 the list holds both fallbacks and no term twice; every one gives an invoice a due date', () => {
    assert.ok(PAYMENT_TERMS.includes(QUOTE_TERMS_FALLBACK) && PAYMENT_TERMS.includes(INVOICE_TERMS_FALLBACK));
    assert.deepEqual([QUOTE_TERMS_FALLBACK, INVOICE_TERMS_FALLBACK, DEFAULT_PAYMENT_TERMS], ['Net 30 · Annual', 'Net 30', 'Net 30']);
    assert.equal(new Set(PAYMENT_TERMS.map((t) => t.toLowerCase())).size, PAYMENT_TERMS.length);
    for (const t of PAYMENT_TERMS) assert.ok(dueDateFromTerms('2026-12-23', t), `${t}: no due date`);
});

test('PT2 a stored value is read as the listed term it names — the page saved "Net-30" — and as none when it names none', () => {
    assert.deepEqual(['Net-30', 'net 30', ' NET  45 ', 'net-30 · annual', 'due on receipt', 'Net 90', 'x', '', null, 30, {}].map(termsOf),
        ['Net 30', 'Net 30', 'Net 45', 'Net 30 · Annual', 'Due on Receipt', null, null, null, null, null, null]);
    assert.deepEqual([{ paymentTerms: 'Net-60' }, { paymentTerms: 'Net 7' }, {}, null, 'Net 30'].map(defaultTermsOf), ['Net 60', null, null, null, null]);
});

test('PT3 default terms named anew that are off the list are refused in words; none, a listed one and the one held are taken', () => {
    const said = 'Default payment terms: "Net 7" is not on the list — choose one of Due on Receipt, Net 15, Net 30, Net 45, Net 60, Net 15 · Annual, Net 30 · Annual, Net 30 · Monthly, Net 60 · Annual, or none.';
    assert.equal(defaultTermsRefused({ paymentTerms: 'Net 7' }, null), said);
    assert.equal(defaultTermsRefused({ paymentTerms: 'Net 7' }, { paymentTerms: 'Net 8' }), said);
    assert.match(defaultTermsRefused({ paymentTerms: { a: 1 } }, {}), /^Default payment terms: that is not on the list/);
    for (const [sent, held] of [[{ paymentTerms: 'Net-60' }, null], [{ paymentTerms: '' }, null], [{ paymentTerms: null }, null], [{}, null], [null, null], [{ paymentTerms: 'Net 7' }, { paymentTerms: 'Net 7' }], [{ paymentTerms: { a: 1 } }, { paymentTerms: { a: 1 } }]]) {
        assert.equal(defaultTermsRefused(sent, held), null, JSON.stringify([sent, held]));
    }
});

// ── the due date ─────────────────────────────────────────────────────────────
test('PT4 terms as a due date: a Net N first, as a whole number; "Internet 5 lines" and "Net 1000" are none', () => {
    const due = (t) => dueDateFromTerms('2026-12-23', t);
    assert.deepEqual(['Net-60', 'net15', 'Net 30 from receipt of goods', 'Due on Receipt', 'Net 1000', 'Internet 5 lines', 'Annual', '', null].map(due),
        ['2027-02-21', '2027-01-07', '2027-01-22', '2026-12-23', null, null, null, null, null]);
});

test('PT5 the due date follows the terms and the issue date it came from; one typed by hand stays', () => {
    const inv = { issueDate: '2026-12-01', dueDate: '2026-12-31', paymentTerms: 'Net 30' };
    assert.equal(dueDateFollowing(inv, { issueDate: '2026-12-01', paymentTerms: 'Net 60' }), '2027-01-30');
    assert.equal(dueDateFollowing(inv, { issueDate: '2026-12-11', paymentTerms: 'Net 30' }), '2027-01-10');
    assert.equal(dueDateFollowing(inv, { issueDate: '2026-12-01', paymentTerms: 'On completion' }), null, 'terms that give no day');
    assert.equal(dueDateFollowing({ ...inv, dueDate: '2027-03-01' }, { issueDate: '2026-12-01', paymentTerms: 'Net 60' }), '2027-03-01', 'REGRESSION: a day typed by hand written over');
    assert.equal(dueDateFollowing({ issueDate: null, dueDate: null, paymentTerms: 'Net 30' }, { issueDate: '2026-12-01', paymentTerms: 'Net 30' }), '2026-12-31', 'an undated draft issued');
    assert.equal(dueDateFollowing(null, null), null);
});

// ── invoices.mjs, RUN ────────────────────────────────────────────────────────
const o = { orgId: 'org_a' };
const ME = { id: 'usr_me', ...o, clerkUserId: 'user_me', name: 'Ada Admin', role: 'Admin', active: true };
const JOB = { id: 'job_1', ...o, jobNumber: 'J-1', quoteId: null, status: 'completed' };
const DRAFT = { id: 'inv_1', ...o, jobId: 'job_1', invoiceNumber: 'INV-2026-0001', status: 'draft', issueDate: '2026-12-01', dueDate: '2026-12-31', paymentTerms: 'Net 30', total: '10.00', taxRate: '0', lineItems: [], stamp: 'S1' };
const settings = (quoteDefaults) => [{ ...o, extra: { dispatchEnabled: true, fieldServiceEnabled: true, quoteDefaults } }];
const run = async (req, { defaults, job = JOB, quote = null, invoice = null } = {}) => {
    const handler = await load('invoices');
    const stored = { users: [ME], settings: settings(defaults), dispatch_jobs: [job], quotes: quote ? [quote] : [], invoices: invoice ? [invoice] : [], dispatch_job_line_items: [{ id: 'li', ...o, jobId: 'job_1', description: 'Pump', quantity: '1', unitPrice: '100.00', totalPrice: '100.00', itemType: 'part', taxable: true }] };
    const rows = (op) => (op.kind === 'insert' ? [].concat(op.given || []) : op.kind === 'update' && op.table === 'invoices' ? [{ ...invoice, ...op.given }] : stored[op.table] || []);
    let res;
    await ask(async (e, c) => (res = await handler(e, c)), 'invoices', { qs: {}, ...req, rows }, 'Admin');
    const wrote = G.ops.filter((x) => ['insert', 'update'].includes(x.kind) && x.table === 'invoices').map((x) => x.given);
    return { status: res.statusCode, body: JSON.parse(res.body), given: wrote[0] ?? null, settingsReads: G.ops.filter((x) => x.kind === 'select' && x.table === 'settings').length };
};
const create = (body, over) => run({ method: 'POST', body: { jobId: 'job_1', issueDate: '2026-12-01', ...body } }, over);
const save = (body, invoice = DRAFT) => run({ method: 'PUT', qs: { id: 'inv_1' }, body }, { invoice });

test('PT6 a new invoice\'s terms: the request\'s, else its quote\'s, else the org\'s default, else "Net 30"; the due date from them; no read of its own — RUN', async () => {
    const quote = { id: 'q1', ...o, paymentTerms: 'Net 15', taxRate: '8.25', taxExempt: false }, job = { ...JOB, quoteId: 'q1' }, defaults = { paymentTerms: 'Net-60', taxRate: 8.25 };
    const got = async (body, over) => { const r = await create(body, over); assert.equal(r.status, 201, JSON.stringify(r.body)); return [r.given.paymentTerms, r.given.dueDate]; };
    assert.deepEqual(await got({ paymentTerms: 'Net 45' }, { defaults, quote, job }), ['Net 45', '2027-01-15']);
    assert.deepEqual(await got({}, { defaults, quote, job }), ['Net 15', '2026-12-16']);
    assert.deepEqual(await got({}, { defaults, quote: { ...quote, paymentTerms: null }, job }), ['Net 60', '2027-01-30']);
    assert.deepEqual(await got({}, { defaults }), ['Net 60', '2027-01-30'], 'REGRESSION: the Admin\'s default read by nothing');
    assert.deepEqual(await got({}, {}), ['Net 30', '2026-12-31']);
    const plain = await run({ method: 'GET' }, { defaults });
    assert.equal((await create({}, { defaults })).settingsReads, plain.settingsReads, 'the settings the gate read, no second');
});

test('PT7 a job with no quote is taxed 0, whatever default rate the org saved; one with a quote, its quote\'s rate (Jeff, Q91 B) — RUN', async () => {
    const defaults = { paymentTerms: 'Net 60', taxRate: 8.25 };
    const bare = await create({}, { defaults });
    assert.deepEqual([bare.given.taxRate, bare.given.taxAmount, bare.given.total, bare.given.paymentTerms], ['0.00', '0.00', '100.00', 'Net 60'], 'REGRESSION: an invoice taxed by a rate no one put on it');
    const quoted = await create({}, { defaults: { taxRate: 5 }, job: { ...JOB, quoteId: 'q1' }, quote: { id: 'q1', ...o, paymentTerms: null, taxRate: '8.25', taxExempt: false } });
    assert.deepEqual([quoted.given.taxRate, quoted.given.total], ['8.25', '108.25']);
});

test('PT8 a draft\'s due date follows its new terms or issue date; one typed by hand, or named in the save, stays; a save naming neither writes none — RUN', async () => {
    const due = async (body, over) => { const r = await save(body, { ...DRAFT, ...over }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.given.dueDate; };
    assert.equal(await due({ paymentTerms: 'Net 60' }), '2027-01-30', 'REGRESSION: Net 60 due in thirty days');
    assert.equal(await due({ issueDate: '2026-12-11' }), '2027-01-10');
    assert.equal(await due({ issueDate: '2026-12-11', paymentTerms: 'Net 15' }), '2026-12-26');
    assert.equal(await due({ paymentTerms: 'On completion' }), null);
    assert.equal(await due({ paymentTerms: null }), null, 'terms cleared');
    assert.equal(await due({ paymentTerms: 'Net 60', dueDate: '2027-02-02' }), '2027-02-02');
    for (const body of [{ paymentTerms: 'Net 60' }, { issueDate: '2026-12-11' }]) assert.equal(await due(body, { dueDate: '2027-03-01' }), undefined, 'REGRESSION: a day typed by hand written over');
    assert.equal(await due({ notes: 'x' }, { dueDate: null }), undefined, 'a note gives no date');
});

test('PT9 a draft issued with no issue date is dated today, and due by its terms — one this very save clears too — RUN', async () => {
    for (const [body, over] of [[{ status: 'issued' }, { issueDate: null, dueDate: null }], [{ status: 'issued', issueDate: null }, {}], [{ status: 'issued', issueDate: '' }, {}]]) {
        const r = await save(body, { ...DRAFT, ...over });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.match(String(r.given.issueDate), /^\d{4}-\d\d-\d\d$/, `REGRESSION: issued with no day on it: ${JSON.stringify(body)}`);
        assert.equal(r.given.dueDate, dueDateFromTerms(r.given.issueDate, 'Net 30'), JSON.stringify(body));
    }
    const dated = await save({ status: 'issued' });
    assert.deepEqual([dated.given.issueDate, dated.given.dueDate], [undefined, undefined], 'a dated one keeps its days');
});

test('PT10 a PUT whose body is no object is a 400, nothing written — it was a crash — RUN', async () => {
    for (const raw of ['null', '[]', '7', '"x"']) {
        const r = await run({ method: 'PUT', qs: { id: 'inv_1' }, body: raw }, { invoice: DRAFT });
        assert.deepEqual([r.status, r.body, r.given], [400, { error: 'Invalid JSON' }, null], raw);
    }
});

test('the suites: this file is graded by the harness', () => {
    const suites = readFileSync(new URL('../scripts/mutate-import.mjs', import.meta.url), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/payment-terms.test.mjs'), 'SUITES runs this file');
});

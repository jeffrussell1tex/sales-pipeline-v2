// tests/quote-server.test.mjs — THE GUARD for what the Quotes server decides (state §0.441, guide §18b254): a line's price asked of
// the price book, a new version copied here from the highest as stored, a send-back told from a withdrawal, an email known sent
// from one that may have gone, a history that says it was cut, and one job for one quote. The handlers RUN over the fakes of
// tests/gates/engine.mjs (plain node --test); the rules themselves: quote-prices.test.mjs; the races: tests/integration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { load, ask } from './gates/engine.mjs';
const schema = await import('../db/schema.ts');
const { misfitOf } = await import('../src/utils/columnFit.js');
const { LINE_MONEY_MAX } = await import('../src/utils/quotePrices.js');
const { CLEARED_MARK } = await import('../src/utils/approvalStats.js');
const { DISCOUNTS_MARK } = await import('../src/utils/quoteHistory.js');
const { quoteEditOutcome } = await import('../src/utils/quoteRules.js');
const G = globalThis.__gates;
G.sql = true;   // each statement as drizzle writes it

const o = { orgId: 'org_a' };
const ME = { id: 'usr_me', ...o, clerkUserId: 'user_me', name: 'Ada Admin', email: 'ada@a.example', role: 'Admin', active: true };
const DEAL = { id: 'opp1', ...o, opportunityName: 'Chiller', account: 'Acme', stage: 'Proposal', arr: '1000', ownerId: null, salesRep: null };
const PLATFORM = { id: 'p1', ...o, name: 'Platform', listPrice: '100.00', unit: 'month', productType: 'recurring', customPrice: false, active: false };
const SETUP = { id: 'p2', ...o, name: 'Setup', listPrice: '250.00', unit: null, productType: null, customPrice: false, active: true };
const line = (over = {}) => ({ id: 'l1', productId: 'p1', productName: 'Platform', quantity: 1, listPrice: 100, unit: 'month', productType: 'recurring', discountPct: 0, ...over });
const QUOTE = { id: 'q1', ...o, opportunityId: 'opp1', quoteNumber: 'Q-2026-001', version: 1, name: 'Chiller v1', status: 'Draft', lineItems: [line()], dealDiscount: '0.00', taxRate: null, taxExempt: false,
    approvalTier: null, approvalReason: null, approvalNote: null, approvedBy: null, approvedAt: null, billingContact: 'Ann Lee <ann@acme.example>', paymentTerms: 'Net 30', validUntil: '2027-01-31', notes: 'As agreed', sentAt: null, stamp: 'S1' };
const violation = (constraint) => Object.assign(new Error(`duplicate key value violates unique constraint "${constraint}"`), { code: '23505', constraint });
const VERSION_UQ = 'quotes_org_number_version_uq';
const claimAborts = () => { throw Object.assign(new Error('division by zero'), { code: '22012' }); };

// One request over the fakes: `on` answers a statement of its own ((op) → rows, or undefined for the rest).
const press = async (f, r, { quotes = [QUOTE], on = () => undefined, more = {} } = {}) => {
    const handler = await load(f), stored = { users: [ME], opportunities: [DEAL], products: [PLATFORM, SETUP], quotes, ...more };
    const rows = (op) => {
        const own = on(op);
        if (own !== undefined) return own;
        if (op.kind === 'insert') return [].concat(op.given || []);
        if (op.kind === 'update') return (stored[op.table] || []).slice(0, 1).map((x) => ({ ...x, ...op.given }));
        // An id asked for alone is answered as its table holds it (ownIdTaken).
        const held = stored[op.table] || [];
        return Object.keys(op.fields || {}).join() === 'id' ? held.filter((x) => op.sql().params.includes(x.id)) : held;
    };
    let res;
    const { role = 'Admin', ...req } = r;
    await ask(async (e, c) => (res = await handler(e, c)), f, { qs: {}, ...req, rows }, role);
    return { status: res.statusCode, body: JSON.parse(res.body), ops: [...G.ops] };
};
const ops = (r, kind, table) => r.ops.filter((x) => x.kind === kind && x.table === table);
const nothingWritten = (r) => assert.deepEqual(r.ops.filter((x) => ['insert', 'update', 'delete', 'batch'].includes(x.kind)).map((x) => `${x.kind} ${x.table}`), [], 'REGRESSION: written');
const post = (body, more, role) => press('quotes', { method: 'POST', role, body: { id: 'q9', opportunityId: 'opp1', name: 'New', taxRate: null, taxExempt: false, ...body } }, more);
const put = (body, more, role) => press('quotes', { method: 'PUT', role, body: { id: 'q1', ...body } }, more);
// Two lines whose deal discount of 60% is more money than a job's column holds, each line alone within it.
const BIG = [line({ quantity: 900000 }), line({ id: 'l2', productId: 'p2', productName: 'Setup', listPrice: 250, unit: 'flat', productType: '', quantity: 390000 })];
const LOW = 'Line 1: "Platform" is $100.00 a month in the price book now. For a lower price, use the discount.';
const TWICE = 'Line 2: "Platform" is on this quote already — change that line instead.';

// ── the price book ───────────────────────────────────────────────────────────
test('PRICE: a create and a save refuse a price that is not the book\'s, naming the line, nothing written; the product read is the org\'s, an inactive one too — RUN', async () => {
    for (const r of [await post({ lineItems: [line({ listPrice: 50 })] }), await put({ lineItems: [line({ listPrice: 50 })] })]) {
        assert.deepEqual([r.status, r.body], [400, { error: LOW, field: 'lineItems', code: 'priceBook' }]);
        nothingWritten(r);
        const asked = ops(r, 'select', 'products').map((x) => x.sql()).at(-1);
        assert.match(asked.text, /"products"\."org_id" = \$1 and "products"\."id" in \(\$2\)/);
        assert.deepEqual(asked.params, ['org_a', 'p1']);
    }
    const made = await post({ lineItems: [line()] });
    assert.deepEqual([made.status, made.body.quote.lineItems, made.body.quote.totalValue], [201, [line()], '100.00']);
    assert.equal((await put({ lineItems: [line({ listPrice: '100.00', discountPct: 10 })] })).status, 200);
});

test('PRICE: a line the stored quote holds stands at its old price; a save that names no lines asks no product — RUN', async () => {
    const old = [{ ...QUOTE, lineItems: [line({ listPrice: 50 })] }];
    const kept = await put({ lineItems: [line({ listPrice: 50, quantity: 4 })] }, { quotes: old });
    assert.deepEqual([kept.status, ops(kept, 'select', 'products').length], [200, 0], 'REGRESSION: an old quote refused, or the book read for nothing');
    const noted = await put({ notes: 'Two weeks' }, { quotes: [{ ...old[0], lineItems: [line(), line({ id: 'l2', listPrice: 2e8 })] }] });
    assert.deepEqual([noted.status, ops(noted, 'select', 'products').length], [200, 0], 'a move or a note asks its lines nothing');
});

test('PRICE: a line the quote holds whose product is no row of the org stands as it is, a new quantity too, and takes no new price: 400 naming it, nothing written — RUN', async () => {
    const stray = line({ id: 'l2', productId: 'gone', productName: 'Old thing', listPrice: 400 });
    const old = { quotes: [{ ...QUOTE, lineItems: [line(), stray] }] };
    const low = await put({ lineItems: [line(), { ...stray, listPrice: 1 }] }, old);
    assert.deepEqual([low.status, low.body], [400, { error: 'Line 2: pick a product from the price book.', field: 'lineItems' }], 'REGRESSION: a price no tier saw');
    nothingWritten(low);
    const setup = line({ id: 'l3', productId: 'p2', productName: 'Setup', listPrice: 250, unit: 'flat', productType: '' });
    for (const lines of [[line(), { ...stray, quantity: 3, discountPct: 5 }], [line(), stray, setup]]) assert.equal((await put({ lineItems: lines }, old)).status, 200, 'held, it stands, beside a new line too');
});

test('PRICE: a products read that fails refuses the save whole — a 500, never a price let by — RUN', async () => {
    let reads = 0;
    const r = await put({ lineItems: [line({ productId: 'p2', listPrice: 1, unit: 'flat', productType: '' })] }, { on: (op) => { if (op.table === 'products' && reads++) throw new Error('down'); } });
    assert.deepEqual([r.status, reads], [500, 2]);
    nothingWritten(r);
});

test('ORDER: a line\'s discount, its quantity, a repeated product, a price, a line\'s money, the tax rate, the deal discount, then its money — each a 400 naming its field; nothing written — RUN', async () => {
    const huge = { quantity: 200000, listPrice: 100 };
    const wrong = { lineItems: [line({ listPrice: 50 }), line({ id: 'l2' })], taxRate: 'x', dealDiscount: 300 };
    const big = BIG;
    const first = (more) => ({ ...wrong, lineItems: [line({ listPrice: 50, ...more }), line({ id: 'l2' })] });
    const steps = [
        [first({ discountPct: 150 }), 'Line 1: discount must be a number from 0 to 100.', 'lineItems', undefined],
        [first({ quantity: 0 }), 'Line 1: quantity must be a number above 0, to two places, up to 999,999.99.', 'lineItems', undefined],
        [wrong, TWICE, 'lineItems', undefined],
        [{ ...wrong, lineItems: [line({ listPrice: 50 })] }, LOW, 'lineItems', 'priceBook'],
        [{ ...wrong, lineItems: [line({ ...huge, quantity: 999999.99 }), line({ id: 'l2', productId: 'p2', productName: 'Setup', listPrice: 250, unit: 'flat', productType: '', quantity: 500000 })] }, 'Line 2: its total can be at most $99,999,999.99.', 'lineItems', undefined],
        [{ ...wrong, lineItems: big }, 'taxRate must be a number from 0 to 100, or null for no tax', 'taxRate', undefined],
        [{ ...wrong, lineItems: big, taxRate: null }, 'dealDiscount must be a number from 0 to 100', 'dealDiscount', undefined],
        [{ lineItems: big, taxRate: null, dealDiscount: 60 }, 'The deal discount can take at most $99,999,999.99 off.', 'dealDiscount', undefined],
    ];
    for (const send of [post, put]) for (const [body, error, field, code] of steps) {
        const r = await send(body);
        assert.deepEqual([r.status, r.body.error, r.body.field, r.body.code], [400, error, field, code], send === post ? 'create' : 'save');
        nothingWritten(r);
    }
    const discounted = await put({ dealDiscount: 60 }, { quotes: [{ ...QUOTE, lineItems: big }] });
    assert.deepEqual([discounted.status, discounted.body.field], [400, 'dealDiscount'], 'REGRESSION: a deal discount alone is not asked over the stored lines');
});

test('LANDED: a create refused over its lines whose id this org holds is an earlier press that landed: 409 idInUse, not "not saved" — RUN', async () => {
    for (const body of [{ lineItems: [line({ listPrice: 50 })] }, { lineItems: [line(), line({ id: 'l2' })] }, { lineItems: [line({ quantity: 999999.99, productId: 'p2', listPrice: 250, unit: 'flat', productType: '' })] }, { lineItems: BIG, dealDiscount: 60 }]) {
        const r = await post({ ...body, id: 'q1' });
        assert.deepEqual([r.status, r.body], [409, { error: 'That quote id is already in use.', code: 'idInUse' }]);
        nothingWritten(r);
        assert.equal((await post({ ...body, id: 'q1' }, { quotes: [] })).status, 400);
    }
});

test('MONEY: a line the quote holds past the bound stands: sent again with its quote, and in a new version of it; more of it is refused — RUN', async () => {
    const held = line({ listPrice: 1000, quantity: 200000 }), old = { quotes: [{ ...QUOTE, lineItems: [held] }] };
    assert.equal((await put({ lineItems: [held], notes: 'As before' }, old)).status, 200, 'REGRESSION: an old quote\'s every save refused');
    assert.equal((await post({ versionOf: 'q1' }, old)).status, 201, 'REGRESSION: no new version of it');
    const more = await put({ lineItems: [{ ...held, quantity: 300000 }] }, old);
    assert.deepEqual([more.status, more.body.field], [400, 'lineItems']);
    nothingWritten(more);
});

test('MONEY: the bound is what the job\'s columns hold', () => {
    for (const col of ['unitPrice', 'totalPrice']) {
        const misfit = (v) => misfitOf(schema.dispatchJobLineItems, { [col]: v });
        assert.equal(misfit(String(LINE_MONEY_MAX)), null, col);
        assert.ok(misfit(String(LINE_MONEY_MAX + 0.01)), `REGRESSION: ${col} holds more, or less, than a quote may say`);
    }
});

// ── a new version ────────────────────────────────────────────────────────────
const V2 = { ...QUOTE, id: 'q2', version: 2, name: 'Chiller v2', status: 'Accepted', lineItems: [line({ listPrice: 40, quantity: 3 }), line({ id: 'l2', listPrice: 40 })], dealDiscount: '12.50', taxRate: '8.25', taxExempt: true, notes: 'v2 notes', createdBy: 'Rae Rep' };
const OTHER = { ...QUOTE, id: 'q7', quoteNumber: 'Q-2026-002', version: 9, name: 'Pump v9', lineItems: [] };
const named = (rows) => (op) => (op.kind === 'select' && op.table === 'quotes' ? rows() : undefined);

test('VERSION: the copy is the server\'s, of the highest version of that number as stored — whatever the body says of it; its lines held, two of one product too — RUN', async () => {
    const r = await post({ versionOf: 'q1', id: 'q3', name: 'Mine', version: 40, quoteNumber: 'Q-1', lineItems: [line({ listPrice: 1 })], dealDiscount: 99, taxRate: 1, taxExempt: false, notes: 'mine', paymentTerms: 'Never', status: 'Approved' }, { quotes: [QUOTE, V2, OTHER] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const [given] = ops(r, 'insert', 'quotes').map((x) => x.given);
    for (const k of ['lineItems', 'notes', 'paymentTerms', 'validUntil', 'billingContact', 'quoteNumber', 'taxExempt']) assert.deepEqual(given[k], V2[k], `REGRESSION: ${k} is the tab's`);
    assert.deepEqual([given.version, given.name, Number(given.dealDiscount), Number(given.taxRate), given.status, given.createdBy, given.id, given.orgId], [3, 'Chiller v3', 12.5, 8.25, 'Draft', 'Ada Admin', 'q3', 'org_a']);
    assert.ok(!('versionOf' in given));
    const read = ops(r, 'select', 'quotes')[0].sql();
    assert.ok(read.text.includes('"quotes"."org_id" = $1 and "quotes"."opportunity_id" = $2'), 'REGRESSION: another org\'s quote, or another deal\'s, copied');
    assert.deepEqual(read.params, ['org_a', 'opp1']);
});

test('VERSION: a body that names its own version is held to each version alone: a price of any stands; one product on two lines that no ONE version holds twice is refused — RUN', async () => {
    const v1 = { ...QUOTE, lineItems: [line({ listPrice: 40 })] }, v2 = { ...V2, lineItems: [line({ listPrice: 50 })] };
    for (const quotes of [[v1, v2], [v2, v1]]) {
        const own = (lineItems) => post({ quoteNumber: 'Q-2026-001', version: 3, lineItems }, { quotes });
        const twice = await own([line({ listPrice: 40 }), line({ id: 'l2', listPrice: 50 })]);
        assert.deepEqual([twice.status, twice.body.error], [400, TWICE], 'REGRESSION: the versions\' lines counted as one list');
        nothingWritten(twice);
        assert.equal((await own([line({ listPrice: 40 })])).status, 201, 'REGRESSION: an older version\'s price refused');
    }
});

test('VERSION: an untaxed source stays untaxed, a name keeps its vN at the column, and one stored in an old shape is copied as it stands — RUN', async () => {
    const odd = { ...QUOTE, name: 'n'.repeat(500), lineItems: [line({ discountPct: [50] })], dealDiscount: '-5.00' };
    const r = await post({ versionOf: 'q1' }, { quotes: [odd], more: { settings: [{ ...o, extra: { quoteDefaults: { taxRate: 9 } } }] } });
    const [given] = ops(r, 'insert', 'quotes').map((x) => x.given);
    assert.deepEqual([r.status, given.taxRate, given.dealDiscount, given.lineItems[0].discountPct], [201, null, '-5.00', [50]], 'REGRESSION: a version refused, repriced or taxed');
    assert.deepEqual([given.name.length, given.name.slice(-3)], [500, ' v2'], 'REGRESSION: a long name lost its version');
});

test('VERSION: a quote that is not this deal\'s, or an id that names none, is a 404 — nothing written — RUN', async () => {
    for (const versionOf of ['q404', '', 7, ['q1']]) {
        const r = await post({ versionOf });
        assert.deepEqual([r.status, r.body.error], [404, 'Quote not found'], JSON.stringify(versionOf));
        nothingWritten(r);
    }
});

test('VERSION: a version another press made meanwhile: decided again from the read, so it copies what that press made; bounded — RUN', async () => {
    const V3 = { ...V2, id: 'qx', version: 3, name: 'Chiller v3', notes: 'v3 notes' };
    let tries = 0;
    const race = (until) => ({ on: (op) => (op.kind === 'insert' && op.table === 'quotes' && tries++ < until ? (() => { throw violation(VERSION_UQ); })() : named(() => (tries ? [QUOTE, V2, V3] : [QUOTE, V2]))(op)) });
    const r = await post({ versionOf: 'q1', id: 'q4' }, race(1));
    const [first, second] = ops(r, 'insert', 'quotes').map((x) => x.given);
    assert.deepEqual([r.status, first.version, second.version, second.name, second.notes, tries], [201, 3, 4, 'Chiller v4', 'v3 notes', 2]);
    tries = 0;
    const never = await post({ versionOf: 'q1', id: 'q4' }, race(Infinity));
    assert.deepEqual([never.status, never.body.code, tries], [409, 'versionTaken', 6]);
});

test('VERSION: a create naming its own version, taken already, is told so — one try, a 409, never a 500; a first quote\'s number taken is tried again — RUN', async () => {
    let tries = 0;
    const r = await post({ quoteNumber: 'Q-2026-001', version: 3, lineItems: [line()] }, { on: (op) => { if (op.kind === 'insert' && op.table === 'quotes') { tries++; throw violation(VERSION_UQ); } } });
    assert.deepEqual([r.status, r.body.code, r.body.error, tries], [409, 'versionTaken', 'Version 3 of this quote already exists — reload to see it. Nothing was saved.', 1]);
    tries = 0;
    const wrapped = await post({ quoteNumber: 'Q-2026-001', version: 3 }, { on: (op) => { if (op.kind === 'insert' && op.table === 'quotes') throw Object.assign(new Error('Failed query'), { cause: violation(VERSION_UQ) }); } });
    assert.deepEqual([wrapped.status, wrapped.body.code], [409, 'versionTaken'], 'as drizzle hands it on');
    const first = await post({}, { on: (op) => { if (op.kind === 'insert' && op.table === 'quotes' && !tries++) throw violation(VERSION_UQ); } });
    assert.deepEqual([first.status, tries], [201, 2]);
});

// ── a send-back, a withdrawal, an accept ─────────────────────────────────────
const BACK = { sendBack: true, sendBackNote: 'Less discount', ifStamp: 'S0' };
const sentBack = [{ ...QUOTE, approvalNote: 'Less discount' }];
const last = (action, userId = 'user_me') => ({ audit_log: [{ ...o, userId, action, entityType: 'quote', entityId: 'q1' }] });

test('SENT BACK: pressed again it landed only where the caller\'s send-back is the last thing done; the rep withdrew it since, or another did it: not theirs — RUN', async () => {
    for (const body of [BACK, { ...BACK, ifStamp: 'S1' }]) {
        const landed = await put(body, { quotes: sentBack, more: last('quote.sentback') });
        assert.deepEqual([landed.status, landed.body.code], [409, 'already']);
        for (const by of [last('quote.withdrawn'), last('quote.sentback', 'user_other'), {}]) {
            const r = await put(body, { quotes: sentBack, more: by });
            assert.equal(r.status, 409);
            assert.notEqual(r.body.code, 'already', 'REGRESSION: a send-back whose note was never read again said as landed');
            nothingWritten(r);
        }
    }
});

test('MISSED: a save whose claim misses is never "already" on the status alone — only on the caller\'s own last act — RUN', async () => {
    let reads = 0;
    const raced = (more) => ({ on: (op) => (op.table === 'quotes' && op.kind === 'select' ? [reads++ ? { ...QUOTE, status: 'Pending Approval', stamp: 'S2' } : QUOTE] : undefined), more });
    for (const [by, code] of [[last('quote.submitted', 'user_other'), 'stale'], [last('quote.submitted'), 'already']]) {
        reads = 0;
        const r = await press('quotes', { method: 'PUT', body: { id: 'q1', status: 'Pending Approval' }, execute: claimAborts }, raced(by));
        assert.deepEqual([r.status, r.body.code], [409, code]);
    }
});

test('ACCEPT: the audit row is written before the deal is scored again — a scoring that fails leaves the accept on the record — RUN', async () => {
    const sent = [{ ...QUOTE, status: 'Sent to Customer' }];
    let written = false;
    const r = await put({ status: 'Accepted' }, { quotes: sent, on: (op) => {
        if (op.kind === 'update' && op.table === 'quotes') written = true;
        if (written && op.kind === 'select' && op.table === 'opportunities') throw new Error('down');
    } });
    assert.deepEqual(ops(r, 'insert', 'audit_log').map((x) => x.given.action), ['quote.accepted'], `REGRESSION: an accept with no record (${r.status})`);
});

test('APPROVED: back to a Draft — by an edit, or by the move alone — the approval\'s name and day go — RUN', async () => {
    const approved = [{ ...QUOTE, status: 'Approved', approvedBy: 'Mo Manager', approvedAt: '2026-11-20T10:00:00.000Z' }];
    for (const [body, mark] of [[{ status: 'Draft' }, false], [{ dealDiscount: 5 }, true]]) {
        const r = await put(body, { quotes: approved });
        const [given] = ops(r, 'update', 'quotes').map((x) => x.given);
        assert.deepEqual([r.status, given?.status, given?.approvedBy, given?.approvedAt], [200, 'Draft', null, null], JSON.stringify([body, r.body]));
        assert.equal(ops(r, 'insert', 'audit_log')[0].given.detail.includes(CLEARED_MARK), mark);
    }
    const sent = await put({ status: 'Sent to Customer' }, { quotes: approved });
    assert.ok(!('approvedBy' in ops(sent, 'update', 'quotes')[0].given) || ops(sent, 'update', 'quotes')[0].given.approvedBy === 'Mo Manager', 'a send keeps them');
});

// ── what the customer's copy shows (state §0.442; Jeff, 23 Dec) ──────────────
const quoteSaid = (r) => ops(r, 'insert', 'audit_log').map((x) => [x.given.action, x.given.detail]);

test('SHOW: "Show discounts" is true only for true, on a create and a save; left out, a new quote has none, a save keeps the stored one, a new version its source\'s — RUN', async () => {
    const givenOf = (r, kind) => ops(r, kind, 'quotes').map((x) => x.given.showDiscounts)[0];
    for (const [sent, kept] of [[true, true], [false, false], ['true', false], [1, false], [null, null]]) {
        assert.equal(givenOf(await post({ showDiscounts: sent }), 'insert'), kept, `create ${JSON.stringify(sent)}`);
        assert.equal(givenOf(await put({ showDiscounts: sent }), 'update'), kept, `save ${JSON.stringify(sent)}`);
    }
    assert.ok(givenOf(await post({}), 'insert') == null);
    const on = { quotes: [{ ...QUOTE, showDiscounts: true }] };
    assert.notEqual(givenOf(await put({ notes: 'x' }, on), 'update'), false, 'REGRESSION: a save that does not name it turns it off');
    assert.equal(givenOf(await post({ versionOf: 'q1', showDiscounts: false }, on), 'insert'), true, 'REGRESSION: a new version hides what its source showed');
});

test('SHOW: turning it clears no approval and moves no status, a quote waiting for approval too; the record says which way — RUN', async () => {
    for (const status of ['Draft', 'Pending Approval', 'Approved']) {
        const r = await put({ showDiscounts: true }, { quotes: [{ ...QUOTE, status, approvedBy: 'Mo' }] });
        const [given] = ops(r, 'update', 'quotes').map((x) => x.given);
        assert.deepEqual([r.status, given.showDiscounts, given.status], [200, true, status], JSON.stringify(r.body));
        assert.deepEqual(quoteSaid(r).map(([a, d]) => [a, d.endsWith(DISCOUNTS_MARK.on), d.includes(CLEARED_MARK)]), [['quote.updated', true, false]]);
    }
    const off = await put({ showDiscounts: false }, { quotes: [{ ...QUOTE, showDiscounts: true }] });
    assert.ok(quoteSaid(off)[0][1].endsWith(DISCOUNTS_MARK.off));
    const same = await put({ showDiscounts: false, notes: 'x' });
    assert.ok(!/Discounts (shown|hidden)/.test(quoteSaid(same)[0][1]), 'none before, none now: nothing changed');
});

test('SHOW: the copy the customer holds is not redrawn: refused on a sent, accepted or lost quote, nothing written; the value it holds, sent again, is taken — RUN', async () => {
    for (const status of ['Sent to Customer', 'Accepted', 'Rejected / Lost']) {
        const locked = { quotes: [{ ...QUOTE, status, showDiscounts: true }] };
        const r = await put({ showDiscounts: false }, locked);
        assert.deepEqual([r.status, r.body.error], [409, quoteEditOutcome({ status, termsChanged: true }).refusal], status);
        nothingWritten(r);
        assert.equal((await put({ showDiscounts: true }, locked)).status, 200, `${status}: held`);
    }
});

test('SHOW: a press sent again after it landed is "already", and one that says otherwise is not — RUN', async () => {
    const at = { quotes: [{ ...QUOTE, showDiscounts: true, stamp: 'S2' }], more: last('quote.updated') };
    const [again, other] = [await put({ showDiscounts: true, ifStamp: 'S1' }, at), await put({ showDiscounts: false, ifStamp: 'S1' }, at)];
    assert.deepEqual([again.status, again.body.code, other.status, other.body.code], [409, 'already', 409, 'stale']);
});

// ── no price yet, or no products (state §0.442; Jeff: "Stop both") ───────────
const NONE = 'This quote has no products yet — add one before it goes out.';
const RENTAL = line({ id: 'l2', productId: 'p4', productName: 'Rental', listPrice: null, unit: 'flat', productType: 'one-time' });
const NO_PRICE = 'Line 2: "Rental" has no price yet — enter one before the quote goes out.';

test('NO PRICE: Submit, Approve, Send and Accept each refuse a quote with no products, or a line with no price yet, nothing written — RUN', async () => {
    for (const [from, to] of [['Draft', 'Pending Approval'], ['Pending Approval', 'Approved'], ['Approved', 'Sent to Customer'], ['Draft', 'Sent to Customer'], ['Approved', 'Accepted']]) {
        for (const [lineItems, error] of [[[], NONE], [null, NONE], [[line(), RENTAL], NO_PRICE], [[line(), { ...RENTAL, listPrice: '' }], NO_PRICE]]) {
            const deep = from === 'Draft' && to === 'Pending Approval' ? { dealDiscount: '50.00' } : {};
            const r = await put({ status: to }, { quotes: [{ ...QUOTE, ...deep, status: from, lineItems }] });
            assert.deepEqual([r.status, r.body.error, r.body.field, r.body.code], [400, error, 'lineItems', 'noPrice'], `${from} → ${to} ${JSON.stringify(lineItems)?.slice(0, 20)}`);
            nothingWritten(r);
        }
        const free = await put({ status: to }, { quotes: [{ ...QUOTE, status: from, dealDiscount: to === 'Pending Approval' ? '50.00' : '0.00', lineItems: [line(), { ...RENTAL, listPrice: 0 }] }] });
        assert.equal(free.status, 200, `a typed 0 is a price: ${from} → ${to} ${JSON.stringify(free.body)}`);
    }
});

test('NO PRICE: a save, a withdrawal, a send-back, a loss, and the customer\'s yes to a quote already sent ask nothing of it — RUN', async () => {
    const bare = (status) => ({ quotes: [{ ...QUOTE, status, lineItems: [line(), RENTAL] }] });
    for (const [status, body] of [['Draft', { notes: 'x' }], ['Draft', { lineItems: [] }], ['Pending Approval', { status: 'Draft' }], ['Pending Approval', { sendBack: true, sendBackNote: 'Price it' }], ['Sent to Customer', { status: 'Rejected / Lost' }], ['Sent to Customer', { status: 'Accepted' }]]) {
        const r = await put(body, bare(status));
        assert.equal(r.status, 200, `${status} ${JSON.stringify(body)}: ${JSON.stringify(r.body)}`);
    }
    const priced = await put({ status: 'Sent to Customer', lineItems: [line()] }, bare('Draft'));
    assert.equal(priced.status, 200, 'the lines as this very press leaves them');
});

test('NO PRICE: an approver who may not decide it is told that, never a line\'s price — RUN', async () => {
    const tiers = [{ id: 'rep', label: 'Rep', maxDiscount: 0 }, { id: 'vp', label: 'VP band', maxDiscount: 1, approverUserId: 'usr_vp' }];
    const waiting = { quotes: [{ ...QUOTE, status: 'Pending Approval', dealDiscount: '50.00', lineItems: [line(), RENTAL] }], more: { users: [{ ...ME, role: 'Manager' }, { id: 'usr_vp', ...o, name: 'Vi Pea', role: 'Manager', active: true }], settings: [{ ...o, extra: { approvalRouting: 'person', approvalTiers: tiers } }] } };
    const r = await put({ status: 'Approved' }, waiting, 'Manager');
    assert.equal(r.status, 403, JSON.stringify(r.body));
    assert.ok(!r.body.error.includes('no price'));
});

// ── the approval discount, by the money given away (Jeff: "By money given away") ──
test('MONEY OFF: $100,000 at 90% off beside nine $1 lines at full price needs the approver its money asks for; the record says the percent to two places — RUN', async () => {
    const lines = [line({ listPrice: 100000, discountPct: 90 }), ...Array.from({ length: 9 }, (_, i) => line({ id: `x${i}`, productId: `px${i}`, listPrice: 1 }))];
    const r = await put({ status: 'Pending Approval' }, { quotes: [{ ...QUOTE, lineItems: lines }] });
    assert.equal(r.status, 200, 'REGRESSION: a plain average of 9% — nothing to submit');
    const [given] = ops(r, 'update', 'quotes').map((x) => x.given);
    assert.deepEqual([given.approvalTier, given.approvalReason], ['CFO approval', 'Discount 89.99% > 30% VP approval tier']);
    const sent = await put({ status: 'Sent to Customer' }, { quotes: [{ ...QUOTE, lineItems: lines }] });
    assert.equal(sent.status, 409, 'REGRESSION: sent past the approver');
});

// ── a new quote's payment terms, and its billing contact ─────────────────────
test('TERMS: a new quote takes the org\'s default payment terms where it names none, the app\'s where the org has none; one that names them — none too — keeps them; one read, by org — RUN', async () => {
    const termsOf = async (body, quoteDefaults, send = post) => {
        const r = await send(body, { more: { settings: [{ ...o, extra: { quoteDefaults } }] } });
        return [ops(r, 'insert', 'quotes')[0]?.given.paymentTerms, r];
    };
    const [org, r] = await termsOf({}, { paymentTerms: 'Net 60', taxRate: 8.25 });
    assert.equal(org, 'Net 60');
    assert.equal((await termsOf({}, undefined))[0], 'Net 30 · Annual');
    assert.equal((await termsOf({}, { paymentTerms: 'Net 45 banana' }))[0], 'Net 30 · Annual', 'one off the list is no default');
    for (const paymentTerms of ['Net 15', '', null]) assert.equal((await termsOf({ paymentTerms }, { paymentTerms: 'Net 60' }))[0], paymentTerms, 'REGRESSION: the terms it names overridden');
    assert.equal((await termsOf({ versionOf: 'q1' }, { paymentTerms: 'Net 60' }))[0], 'Net 30', 'a version its source\'s');
    const both = await post({ taxRate: undefined, paymentTerms: undefined, id: 'q8' }, { more: { settings: [{ ...o, extra: { quoteDefaults: { paymentTerms: 'Net 60', taxRate: 8.25 } } }] } });
    const [given] = ops(both, 'insert', 'quotes').map((x) => x.given);
    assert.deepEqual([given.paymentTerms, given.taxRate], ['Net 60', '8.25']);
    const reads = ops(both, 'select', 'settings').map((x) => x.sql());
    assert.ok(reads.length >= 1 && reads.every((q) => /"settings"\."org_id" = \$1/.test(q.text) && q.params[0] === 'org_a'));
    assert.equal(ops(r, 'select', 'settings').length, reads.length, 'one read for both');
    assert.ok(!('paymentTerms' in ops(await put({ notes: 'x' }), 'update', 'quotes')[0].given) || ops(await put({ notes: 'x' }), 'update', 'quotes')[0].given.paymentTerms === 'Net 30', 'a save reads no default');
});

test('BILLING: a billing contact named anew that is no one address is refused at the save, in words, nothing written; the one held, a name alone and none are taken — RUN', async () => {
    const two = 'ann@acme.example, bo@acme.example';
    const said = 'The billing contact must hold one email address that reaches someone, like Pat Lee <pat@acme.com>, or a name alone.';
    for (const billingContact of [two, 'Ann <ann@acme>', 'Ann ann@acme.example']) for (const r of [await post({ billingContact }), await put({ billingContact })]) {
        assert.deepEqual([r.status, r.body], [400, { error: said, field: 'billingContact' }]);
        nothingWritten(r);
    }
    for (const billingContact of ['Pat Lee <pat@acme.example>', 'pat@acme.example', 'Pat Lee', '', null]) {
        assert.equal((await post({ billingContact })).status, 201, String(billingContact));
        assert.equal((await put({ billingContact })).status, 200, String(billingContact));
    }
    const old = { quotes: [{ ...QUOTE, billingContact: two }] };
    assert.equal((await put({ billingContact: ` ${two} `, notes: 'x' }, old)).status, 200, 'REGRESSION: the one it holds, asked again');
    assert.equal((await post({ versionOf: 'q1' }, old)).status, 201, 'REGRESSION: no new version of it');
    assert.equal((await post({ quoteNumber: 'Q-2026-001', version: 2, billingContact: two }, old)).status, 201, 'nor of one that names its own');
});

// ── the history ──────────────────────────────────────────────────────────────
test('HISTORY: the newest 200 steps, oldest first, and `more` when there was one more — RUN', async () => {
    const steps = (n) => Array.from({ length: n }, (_, i) => ({ id: `al${i}`, ...o, action: 'quote.updated', detail: `step ${i}`, timestamp: new Date(2026, 10, 20, 0, 0, -i).toISOString(), userId: 'user_me', userName: 'Ada Admin' }));
    const read = (n) => press('quotes', { method: 'GET', qs: { activity: 'true', quoteId: 'q1' } }, { more: { audit_log: steps(n) } });
    const at = await read(200), over = await read(201);
    assert.deepEqual([at.status, at.body.events.length, 'more' in at.body], [200, 200, false]);
    assert.deepEqual([over.body.events.length, over.body.more], [200, true]);
    assert.deepEqual(over.body.events, at.body.events, 'REGRESSION: the oldest step stood in for the newest');
    const asked = ops(over, 'select', 'audit_log')[0].sql();
    assert.equal(asked.params.at(-1), 201);
});

// ── the email ────────────────────────────────────────────────────────────────
const READY = { ...QUOTE, status: 'Approved' };
const KEY = { RESEND_API_KEY: 'test-only' };
const mail = (fetch, { env = KEY, ...more } = {}) => press('quote-email', { method: 'POST', body: { quoteId: 'q1' }, env, fetch, ...more.req }, { quotes: [READY], ...more });
const moves = (r) => ops(r, 'update', 'quotes').map((x) => x.given.status);

test('EMAIL: refused by the mail service, or never handed to it — nothing went: the quote goes back as it was, a 424 that says why — RUN', async () => {
    const answers = [
        [async () => new Response('bad', { status: 422 }), {}, 'The email was not sent. The mail service refused it; check the customer’s email address.'],
        [async () => new Response('key', { status: 401 }), {}, 'The email was not sent. The mail service refused it.'],
        [async () => ({ ok: false, status: 401, text: async () => { throw new Error('cut off'); } }), {}, 'The email was not sent. The mail service refused it.'],
        [async () => new Response('slow down', { status: 429 }), {}, 'The email was not sent. The mail service is taking no more messages for the moment; try again in a minute.'],
        [async () => { throw new Error('never called'); }, { env: {} }, 'The email was not sent. The app could not hand it to the mail service.'],
    ];
    for (const [fetch, more, error] of answers) {
        const r = await mail(fetch, more);
        assert.deepEqual([r.status, r.body.error, moves(r)], [424, error, ['Sent to Customer', 'Approved']]);
        assert.deepEqual(ops(r, 'insert', 'audit_log'), [], 'REGRESSION: a send on the record that never went');
        assert.match(ops(r, 'update', 'quotes')[1].sql().text, /"org_id" = \$\d+ and "quotes"\."status" = \$\d+ and "quotes"\."sent_at" = \$\d+/);
    }
    const stuck = await mail(answers[0][0], { on: (op) => (op.kind === 'update' && op.given.status === 'Approved' ? [] : undefined) });
    assert.match(stuck.body.error, / The quote may still show as sent\.$/);
});

test('EMAIL: not confirmed — it may be in the customer\'s inbox: the quote stays sent, one row on the record says so, a 504 — RUN', async () => {
    for (const fetch of [async () => { throw new Error('socket hang up'); }, async () => { throw new DOMException('timed out', 'TimeoutError'); }, async () => new Response('oops', { status: 502 })]) {
        const r = await mail(fetch);
        assert.deepEqual([r.status, r.body.error], [504, 'The email may have been sent — the mail service did not confirm it. The quote is marked sent; check with the customer before sending it again.']);
        assert.deepEqual(moves(r), ['Sent to Customer'], 'REGRESSION: put back to a Draft the rep may change, its email read by the customer');
        const said = ops(r, 'insert', 'audit_log').map((x) => x.given);
        assert.deepEqual(said.map((x) => x.action), ['quote.sent']);
        assert.match(said[0].detail, /the mail service did not confirm the email, so it may have gone$/);
        assert.ok(!r.body.error.includes('socket') && !said[0].detail.includes('socket'), 'never the network\'s own text');
    }
});

test('EMAIL: the send ends in its time, and an answer that cannot be read is a send — RUN', async () => {
    let signal;
    const r = await mail(async (url, init) => { if (String(url).includes('resend')) signal = init.signal; return new Response('<html>', { status: 200 }); });
    assert.deepEqual([r.status, moves(r)], [200, ['Sent to Customer']], 'REGRESSION: a mail that went, put back over its answer');
    assert.ok(signal instanceof AbortSignal && readFileSync(new URL('../netlify/functions/quote-email.mjs', import.meta.url), 'utf8').includes('signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),'), 'REGRESSION: a mail service that never answers holds the press until the platform ends it');
});

test('EMAIL: a quote marked sent while the press was under way: code \'already\', and no email claimed — RUN', async () => {
    let reads = 0;
    const r = await mail(async () => { throw new Error('never'); }, { req: { execute: claimAborts }, on: (op) => (op.table === 'quotes' && op.kind === 'select' ? [reads++ ? { ...READY, status: 'Sent to Customer' } : READY] : undefined) });
    assert.deepEqual([r.status, r.body.code, r.body.error], [409, 'already', 'This quote was marked sent while this press was under way, so this press sent no email. Its activity shows what went.']);
    assert.deepEqual(r.ops.filter((x) => x.kind === 'fetch'), []);
});

// ── the customer's copies (state §0.442) ─────────────────────────────────────
const SHOWN = { ...READY, taxRate: '8.25', validUntil: '2026-12-31', lineItems: [line({ quantity: '2.50', listPrice: '1000.00', discountPct: 15 }), line({ id: 'l2', productName: 'Crane <b>', productType: 'pt_rent', unit: null, listPrice: 250, taxable: false })] };
const TYPES = { settings: [{ ...o, name: 'Acme Air', extra: { productTypes: [{ id: 'pt_rent', name: 'Rental & lift', lineKind: 'part' }] } }] };
const mailed = async (quote) => {
    let html = null;
    const r = await mail(async (url, init) => { if (String(url).includes('resend')) html = JSON.parse(init.body).html; return new Response('{"id":"m"}', { status: 200 }); }, { quotes: [quote], more: TYPES });
    return { r, html, heads: [...(html || '').matchAll(/<th [^>]*>([^<]*)<\/th>/g)].map((m) => m[1]), cells: [...(html || '').matchAll(/<td [^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<div[^>]*>/g, ' | ').replace(/<[^>]*>/g, '')) };
};

test('EMAIL: the clean copy — the price after the discount, no list price, no percent; with discounts shown, both, line by line; the org\'s own type; "Not taxed"; every word escaped — RUN', async () => {
    const clean = await mailed({ ...SHOWN, showDiscounts: null });
    assert.equal(clean.r.status, 200, JSON.stringify(clean.r.body));
    assert.deepEqual(clean.heads, ['Product', 'Type', 'Qty', 'Unit Price', 'Total']);
    assert.deepEqual(clean.cells, ['Platform | per month', 'Recurring', '2.5', '$850.00', '$2,125.00', 'Crane &lt;b&gt; | Not taxed', 'Rental &amp; lift', '1', '$250.00', '$250.00']);
    assert.ok(!/15%|1,000\.00|List Price|Disc/.test(clean.html), 'REGRESSION: the discount told to a customer the rep did not show it to');
    assert.ok(clean.html.includes('December 31, 2026') && clean.html.includes('Total: $2,550.31'));
    const shown = await mailed({ ...SHOWN, showDiscounts: true });
    assert.deepEqual(shown.heads, ['Product', 'Type', 'Qty', 'List Price', 'Disc %', 'Unit Price', 'Total']);
    assert.deepEqual(shown.cells.slice(0, 7), ['Platform | per month', 'Recurring', '2.5', '$1,000.00', '15%', '$850.00', '$2,125.00']);
    assert.deepEqual(shown.cells.slice(7), ['Crane &lt;b&gt; | Not taxed', 'Rental &amp; lift', '1', '$250.00', '—', '$250.00', '$250.00']);
    assert.deepEqual(ops(shown.r, 'select', 'settings').map((x) => x.sql().params[0]), ['org_a', 'org_a'], 'the approval tiers, then who the org is with its types\' names: one read of that, by org');
});

test('EMAIL: a quote with no products, or a line with no price yet, is not emailed — a 422 in words, nothing claimed or sent; one the customer holds is sent again — RUN', async () => {
    for (const [lineItems, error] of [[[], NONE], [[line(), RENTAL], NO_PRICE]]) {
        const { r, html } = await mailed({ ...READY, lineItems });
        assert.deepEqual([r.status, r.body.error, html], [422, error, null]);
        nothingWritten(r);
        assert.equal((await mailed({ ...READY, status: 'Sent to Customer', lineItems })).r.status, 200, 'a resend asks nothing');
    }
});

test('EMAIL: the table of lines scrolls inside the card, so a phone loses no column; the notes keep their lines, and blank ones draw no box — RUN', async () => {
    const { html } = await mailed({ ...READY, showDiscounts: true, notes: ' 50% deposit\n50% on <completion> ' });
    const box = html.split('<div style="overflow-x:auto;')[1].split('</table></div>')[0];
    assert.equal(box.split('<th ').length - 1, 7, 'REGRESSION: the whole table is not in the box that scrolls');
    assert.ok(/white-space:pre-line;"><strong>Notes:<\/strong> 50% deposit\n50% on &lt;completion&gt;<\/div>/.test(html), html.slice(html.indexOf('Notes'), html.indexOf('Notes') + 90));
    assert.ok(!(await mailed({ ...READY, notes: '   ' })).html.includes('Notes:'));
});

test('EMAIL and PDF: a settings read that fails sends and draws nothing — a 500, never a copy that names no one — RUN', async () => {
    const down = { quotes: [READY], on: (op) => { if (op.table === 'settings') throw new Error('down'); } };
    const sent = await mail(async () => { throw new Error('never'); }, down);
    assert.equal(sent.status, 500);
    nothingWritten(sent);
    assert.equal((await press('quote-pdf', { method: 'POST', body: { quoteId: 'q1' } }, down)).status, 500);
});

test('PDF: the stored quote, its settings row read once in the caller\'s org, the org\'s own type by its name — RUN', async () => {
    const handler = await load('quote-pdf');
    let res;
    const rows = (op) => ({ users: [ME], opportunities: [DEAL], quotes: [SHOWN], ...TYPES })[op.table] || [];
    await ask(async (e, c) => (res = await handler(e, c)), 'quote-pdf', { qs: {}, method: 'POST', body: { quoteId: 'q1' }, rows }, 'Admin');
    assert.equal(res.statusCode, 200);
    const asked = G.ops.filter((x) => x.table === 'settings').map((x) => x.sql());
    assert.deepEqual(asked.map((q) => q.params[0]), ['org_a']);
    const raw = Buffer.from(res.body, 'base64').toString('latin1');
    const words = [...raw.matchAll(/\/Length (\d+)[^>]*>>\s*stream\r?\n/g)].flatMap((m) => {
        let s;
        try { s = inflateSync(Buffer.from(raw.slice(m.index + m[0].length, m.index + m[0].length + Number(m[1])), 'latin1')).toString('latin1'); } catch { return []; }
        return [...s.matchAll(/\[([^\]]*)\]\s*TJ/g)].map((t) => [...t[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => Buffer.from(h[1], 'hex').toString('latin1')).join(''));
    });
    assert.ok(words.includes('Rental & lift'), `REGRESSION: a type the org added printed as another: ${words.join('|')}`);
});

// ── the job ──────────────────────────────────────────────────────────────────
const ACCEPTED = { ...QUOTE, status: 'Accepted', lineItems: [line({ quantity: 1.005, listPrice: 1000 })], acceptedAt: '2026-12-01' };
const SHOP = { settings: [{ ...o, extra: { dispatchEnabled: true, fieldServiceEnabled: true } }], dispatch_customers: [{ id: 'dc1', ...o, name: 'Acme', accountId: null, customerNumber: 'C-1' }], accounts: [], invoices: [], dispatch_jobs: [] };
const toJob = (extra = {}, more = {}) => press('quote-to-job', { method: 'POST', body: { quoteId: 'q1' }, ...extra }, { quotes: [ACCEPTED], ...more, more: { ...SHOP, ...more.more } });

test('JOB: the batch opens with the quote locked, then asks that it is accepted and no job of the org names it — RUN', async () => {
    const r = await toJob();
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.job.quoteId, 'q1', 'REGRESSION: answered by another statement of the batch');
    const batch = r.ops.find((x) => x.kind === 'batch').list;
    // Then, since §0.444, what its customer stands on — held, or the org's customers as read — and the job.
    const opens = batch.findIndex((x) => x.kind !== 'execute');
    assert.ok(opens >= 4 && `${batch[opens].kind} ${batch[opens].table}`.match(/^insert dispatch_(customers|jobs)$/), JSON.stringify(batch.map((x) => `${x.kind} ${x.table}`)));
    const [lock, one] = batch.slice(0, 2).map((x) => x.sql());
    assert.match(lock.text, /from "quotes" where "quotes"\."id" = \$1 and "quotes"\."org_id" = \$2 for update$/);
    assert.match(one.text, /^select 1 \/ \(case when exists \(select 1 from "quotes" where "quotes"\."id" = \$1 and "quotes"\."org_id" = \$2 and "quotes"\."status" = 'Accepted'\)\s+and not exists \(select 1 from "dispatch_jobs" where "dispatch_jobs"\."org_id" = \$3 and "dispatch_jobs"\."quote_id" = \$4\) then 1 else 0 end\)$/);
    assert.deepEqual([lock.params, one.params], [['q1', 'org_a'], ['q1', 'org_a', 'org_a', 'q1']]);
    const [row] = [].concat(ops(r, 'insert', 'dispatch_job_line_items')[0].given);
    assert.deepEqual([row.quantity, row.unitPrice, row.totalPrice], ['1', '1005.00', '1005.00'], 'the total the customer accepted');
});

test('JOB: the second of two presses is told of the first\'s job — 409 already with it; a quote no longer accepted is said; asked again once, never for ever — RUN', async () => {
    let aborted = 0;
    const aborts = () => { aborted++; claimAborts(); };
    const JOB = { id: 'j1', ...o, jobNumber: 'J-0001', quoteId: 'q1', status: 'unscheduled' };
    const second = await toJob({ execute: aborts }, { on: (op) => (op.kind === 'select' && op.table === 'dispatch_jobs' ? (aborted ? [JOB] : []) : undefined) });
    assert.deepEqual([second.status, second.body.code, second.body.job?.id, second.body.error], [409, 'already', 'j1', 'J-0001 already exists for this quote.']);
    aborted = 0;
    const gone = await toJob({ execute: aborts }, { on: (op) => (op.kind === 'select' && op.table === 'quotes' ? [{ ...ACCEPTED, status: aborted ? 'Draft' : 'Accepted' }] : undefined) });
    assert.deepEqual([gone.status, gone.body.error], [422, 'Only an accepted quote becomes a job — this one is Draft.']);
    aborted = 0;
    // Refused twice: said, nothing written — a 500 until §0.444. Two presses' batches, no more.
    const twice = await toJob({ execute: aborts });
    assert.deepEqual([twice.status, twice.body.code, twice.ops.filter((x) => x.kind === 'batch').length], [409, 'stale', 2]);
});

// ── one copy of the words ────────────────────────────────────────────────────
test('CLEARED: the mark an edit leaves on an approval is one module\'s', () => {
    const src = readFileSync(new URL('../netlify/functions/quotes.mjs', import.meta.url), 'utf8');
    assert.ok(!src.includes('an edit cleared the approval'), 'REGRESSION: a second copy the numbers may not read');
    assert.equal(CLEARED_MARK, ' · an edit cleared the approval');
});

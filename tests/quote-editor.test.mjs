// tests/quote-editor.test.mjs — the Quotes tab, mounted, typed into and pressed (state §0.441; the batch plan's step 94; guide
// §18b254). The lines being typed were dropped without a word by a look at the preview or the Price Book, by another version or
// deal, and by leaving the tab; a refusal was said twice, or nowhere; a new version was made from this screen's own copy; a
// product's price was the rep's to type; a job's Create landed on another quote's card.
// The real hook (useQuotes) over a made-up server; `visible` is what is not under a display: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { DEFAULT_QUOTE_APPROVAL_TIERS } from '../src/utils/quoteRules.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const noop = () => {};
let built = null;
const app = () => (built ??= bundleOf(`export { default as QuotesTab } from './src/Tabs/QuotesTab.jsx';
    export { useQuotes } from './src/hooks/useQuotes.js';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));
const line = (more = {}) => ({ productId: 'p1', productName: 'Seat', productType: 'recurring', unit: 'user', listPrice: 100, quantity: 2, discountPct: 0, customPrice: false, taxable: true, ...more });
const quote = (id, more = {}) => ({ id, quoteNumber: 'Q-1', version: 1, name: `${id} v1`, opportunityId: 'dA', status: 'Draft', stamp: `${id}-s1`, lineItems: [line()], dealDiscount: 0, paymentTerms: 'Net 30 · Annual', validUntil: '2027-01-31', notes: '', taxRate: null, taxExempt: false, totalValue: '200', updatedAt: '2026-12-01T12:00:00Z', ...more });
const PRODUCTS = [{ id: 'p1', name: 'Seat', category: 'platform', productType: 'recurring', listPrice: '100', unit: 'user', active: true }, { id: 'p2', name: 'Setup', category: 'services', productType: 'one-time', listPrice: '50', unit: 'flat', active: true }, { id: 'p3', name: 'Custom work', category: 'services', productType: 'one-time', listPrice: null, customPrice: true, unit: 'flat', active: true }];
const DEALS = [{ id: 'dA', account: 'Acme', opportunityName: 'Acme deal', stage: 'Proposal', arr: '1000' }, { id: 'dB', account: 'Bolt', opportunityName: 'Bolt deal', stage: 'Proposal', arr: '2000' }, { id: 'dC', account: 'Cove', opportunityName: 'Cove deal', stage: 'Proposal', arr: '3000' }];
const STALE = 'This quote changed since it was opened — it is Approved now. Nothing was saved.';
const json = (status, body) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => { if (body === undefined) throw new Error('unreadable'); return body; }, text: async () => JSON.stringify(body) });
const later = () => { let done; const p = new Promise((r) => { done = r; }); return Object.assign(p, { done }); };

// The tab over `server` (its quotes and products as stored). `on(method, path, body)` answers a request, or leaves it.
const open = async ({ quotes = [quote('q1')], products = PRODUCTS, role = 'Admin', settings = {}, deals = DEALS, on = () => undefined, subTab = 'deals' } = {}) => {
    page();
    window.__getClerkToken = async () => 'token';
    globalThis.Node ??= class Node {};
    localStorage.setItem('tab:quotes:subTab', subTab);
    const B = app(), st = { asked: [], confirms: [], moves: [], notes: [], reloads: 0, server: { quotes, products }, typed: { current: false } };
    B.setRequestOrg('org_a');
    globalThis.fetch = async (url, init = {}) => {
        const path = String(url).split('/functions/')[1], method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : undefined;
        st.asked.push({ method, path, body });
        const own = await on(method, path, body, st);
        if (own instanceof Error) throw own;
        return own || (method !== 'GET' ? json(200, {}) : path === 'quotes' ? json(200, { quotes: st.server.quotes }) : path.startsWith('products') ? json(200, { products: st.server.products })
            : path.startsWith('quote-to-job') ? json(200, { job: null }) : json(200, { events: [] }));
    };
    const App = () => {
        const q = B.useQuotes({ reportLoad: noop, adoptDeal: noop, reloadDeals: () => { st.reloads += 1; } });
        const [on, setOn] = B.useState(true);
        Object.assign(st, { q, show: setOn });
        const ctx = { ...q, settings: { users: [{ id: 'usr_me', name: 'Ada', role }], ...settings }, opportunities: deals, currentUserId: 'usr_me', userRole: role, isMobile: false, escapeBlocked: () => false,
            showConfirm: (words, go, danger, labels) => { st.confirms.push({ words, go, labels }); }, settingsTypedRef: st.typed, setGuardNote: (f) => { st.notes.push(typeof f === 'function' ? f(null) : f); }, setActiveTab: (...a) => { st.moves.push(a); } };
        return createElement(B.AppProvider, { value: ctx }, createElement('main', {}, on ? createElement(B.QuotesTab) : null));
    };
    const s = mount(() => createElement(App));
    const kids = (n) => n.children.filter((c) => typeof c === 'string' || c.props.style?.display !== 'none');
    const flat = (n) => [n, ...kids(n).filter((c) => typeof c !== 'string').flatMap(flat)];
    const words = (n) => (typeof n === 'string' ? n : kids(n).map(words).join(' '));
    const main = () => s.one((n) => n.type === 'main');
    Object.assign(st, {
        s,
        visible: (test) => flat(main()).filter(test),
        text: () => words(main()).replace(/\s+/g, ' ').trim(),
        button: (label) => { const found = st.visible((n) => n.type === 'button' && s.textOf(n) === label); assert.equal(found.length, 1, `${found.length} of button ${label}`); return found[0]; },
        press: (label) => s.press(st.button(label)),
        has: (label) => st.visible((n) => n.type === 'button' && s.textOf(n) === label).length > 0,
        // A deal's row, by its account: the innermost pressable box that says it.
        row: (name) => st.visible((n) => n.type === 'div' && n.props.onClick && s.textOf(n).includes(name)).at(-1),
        tab: (label) => s.press(st.visible((n) => n.type === 'button' && s.textOf(n).startsWith(label))[0]),
        qty: () => st.visible((n) => n.type === 'input' && n.props.min === '1')[0],
        price: () => st.visible((n) => n.type === 'input' && String(n.props['aria-label'] || '').startsWith('Unit price')),
        banner: () => st.visible((n) => n.props.role === 'alert').map((n) => s.textOf(n)),
        sent: () => st.asked.filter((a) => a.method !== 'GET'),
        last: () => st.confirms.at(-1),
    });
    st.q.loadQuotes(); st.q.loadProducts();
    await s.turns(8);
    return st;
};
const EDIT = 'Edit in builder';
// The line editor open on a deal's quote, its first line's quantity typed.
const editing = async (more = {}, deal = 'Acme', qty = '7') => {
    const st = await open(more);
    st.s.press(st.row(deal)); await st.s.turns();
    st.s.press(st.visible((n) => n.type === 'button' && st.s.textOf(n).startsWith(EDIT)).at(-1));
    if (qty !== null) st.s.type(st.qty(), qty);
    return st;
};

test('QE1 a look at the preview, the Price Book or the deals keeps the lines typed and asks nothing; the preview says they are not in it', async () => {
    const st = await editing();
    assert.equal(String(st.qty().props.value), '7');
    st.press('Customer preview');
    assert.ok(!st.qty(), 'the builder is out of sight');
    assert.match(st.text(), /What you changed in the builder is not saved yet, so it is not in this preview or its PDF\./);
    st.press('Build');
    assert.equal(String(st.qty().props.value), '7', 'REGRESSION: the preview dropped the lines');
    st.tab('Price Book'); await st.s.turns();
    assert.ok(!st.qty());
    st.tab('Configurator'); await st.s.turns();
    assert.equal(String(st.qty().props.value), '7', 'REGRESSION: the Price Book dropped the lines');
    st.tab('Deals'); await st.s.turns();
    st.s.press(st.row('Acme')); await st.s.turns();
    assert.equal(String(st.qty().props.value), '7', "REGRESSION: the deal's own row dropped the lines");
    assert.deepEqual(st.confirms, [], 'nothing asked');
});

test('QE2 what takes the editor off its quote asks first — another version, a new one, another deal, a deal window\'s link, a new quote, a submit, a send, + New Quote, a waiting quote opened from Approvals, a customer accept, the ✕, Cancel — and Keep editing leaves all as it was; Discard goes on', async () => {
    const two = [quote('q1', { status: 'Superseded' }), quote('q2', { version: 2 }), quote('qb', { opportunityId: 'dB' })];
    const big = [quote('q1', { status: 'Superseded' }), quote('q2', { version: 2, lineItems: [line({ discountPct: 50 })] })];
    const done = json(200, { quote: quote('q2', { version: 2, stamp: 'n' }) });
    const waits = [quote('q1'), quote('qb', { opportunityId: 'dB', status: 'Pending Approval', lineItems: [line({ discountPct: 50 })] })];
    const WAYS = [
        ['a version', two, (st) => st.s.press(st.visible((n) => n.type === 'button' && /^v ?1 ?· Superseded/.test(st.s.textOf(n)))[0]), (st) => !st.qty()],
        ['+ New version', two, (st) => st.press('+ New version'), (st) => st.sent().some((a) => a.method === 'POST')],
        ['another deal', two, (st) => { st.tab('Deals'); st.s.press(st.row('Bolt')); }, (st) => st.text().includes('Bolt deal') && !st.qty()],
        ['a link from the deal window', two, (st) => { st.q.setQuotesDeepLinkOppId('dB'); st.s.settle(); }, (st) => st.text().includes('Bolt deal') && !st.qty()],
        ['a new quote', two, (st) => { st.tab('Deals'); st.s.press(st.row('Cove')); st.s.press(st.visible((n) => n.type === 'div' && n.props.onClick && st.s.textOf(n).includes('Start from scratch')).at(-1)); st.press('Create quote →'); }, (st) => st.sent().some((a) => a.method === 'POST' && a.body.opportunityId === 'dC')],
        ['Submit', big, (st) => st.s.press(st.visible((n) => n.type === 'button' && /^Submit/.test(st.s.textOf(n)))[0]), (st) => st.sent().some((a) => a.body.status === 'Pending Approval')],
        ['Send', two, (st) => st.s.press(st.visible((n) => n.type === 'button' && /^Send to customer/i.test(st.s.textOf(n)))[0]), (st) => st.sent().some((a) => a.body.status === 'Sent to Customer')],
        ["the preview's Send", two, (st) => { st.press('Customer preview'); st.s.press(st.visible((n) => n.type === 'button' && /^Send/.test(st.s.textOf(n)))[0]); }, (st) => st.sent().some((a) => a.body.status === 'Sent to Customer')],
        ['+ New Quote', two, (st) => st.press('+ New Quote'), (st) => st.text().includes('Select a deal to quote')],
        ["Approvals' Open", waits, (st) => { st.tab('Approvals'); st.press('Open'); }, (st) => st.text().includes('Bolt deal') && !st.qty()],
        ["the customer's accept", [quote('q1', { status: 'Approved', approvedAt: '2026-12-01T12:00:00Z' })], (st) => st.press('Customer accepted this quote →'), (st) => st.sent().some((a) => a.body.status === 'Accepted')],
        ["the editor's ✕", two, (st) => st.press('✕ Close'), (st) => !st.qty()],
        ['Cancel', two, (st) => st.press('Cancel'), (st) => !st.qty()],
    ];
    for (const [name, quotes, way, went] of WAYS) {
        const st = await editing({ quotes, on: (m) => (m !== 'GET' ? done : undefined) });
        way(st); await st.s.turns();
        assert.equal(st.confirms.length, 1, `REGRESSION: ${name}: asked ${st.confirms.length} times`);
        assert.deepEqual(st.sent(), [], `${name}: nothing sent before the answer`);
        st.tab('Configurator'); if (st.has('Build')) st.press('Build');
        assert.equal(String(st.qty()?.props.value), '7', `${name}: Keep editing keeps the lines`);
        st.last().go(); await st.s.turns(10);
        assert.ok(went(st), `${name}: Discard goes on: ${st.text().slice(0, 300)}`);
    }
});

test('QE3 a clean editor never asks — a quote with no terms stored too; the version being edited shown again asks nothing', async () => {
    const st = await editing({ quotes: [quote('q1', { status: 'Superseded' }), quote('q2', { version: 2, paymentTerms: null, validUntil: null, notes: null, taxRate: '7.50', taxExempt: null })] }, 'Acme', null);
    assert.equal(st.typed.current, false);
    st.s.press(st.visible((n) => n.type === 'button' && /^v ?1 ?· Superseded/.test(st.s.textOf(n)))[0]);
    assert.ok(!st.qty(), 'the editor shut');
    assert.deepEqual(st.confirms, []);
    const own = await editing({ quotes: [quote('q1', { status: 'Superseded' }), quote('q2', { version: 2 })] });
    own.s.press(own.visible((n) => n.type === 'button' && /^v ?2 ?· Draft/.test(own.s.textOf(n)))[0]);
    own.s.press(own.visible((n) => n.type === 'button' && own.s.textOf(n).includes(EDIT)).at(-1));
    assert.equal(String(own.qty().props.value), '7');
    assert.deepEqual(own.confirms, [], 'its own version, and Edit pressed again');
});

test('QE4 leaving the tab is asked over typed lines, a tax rate no save would take, and the Price Book form; a save of unknown end is asked about as that; saved, nothing is', async () => {
    let answer = json(502, undefined);
    const st = await editing({ on: (m) => (m === 'PUT' ? answer : undefined) });
    assert.equal(st.typed.current, true, 'REGRESSION: typed lines dropped by leaving, unasked');
    st.press('Save quote'); await st.s.turns(8);
    assert.equal(st.typed.current, 'unknown', 'a 502 may have saved');
    assert.deepEqual(st.notes, ['unknown']);
    answer = json(400, { error: 'Line 1: not that.' });
    st.press('Save quote'); await st.s.turns(8);
    assert.equal(st.notes.at(-1), true);
    answer = json(200, { quote: quote('q1', { stamp: 'q1-s2', lineItems: [line({ quantity: 7 })] }) });
    st.press('Save quote'); await st.s.turns(8);
    assert.ok(!st.qty(), 'saved: the editor shuts, unasked');
    assert.deepEqual([st.typed.current, st.confirms], [false, []]);
    const rate = await editing({}, 'Acme', null);
    rate.s.type(rate.visible((n) => n.props.id === 'quote-tax-rate')[0], 'abc');
    assert.equal(rate.typed.current, true, 'a rate typed that no save would take');
    const book = await open({ subTab: 'catalog', on: (m) => (m === 'POST' ? answer : undefined) });
    book.s.press(book.visible((n) => n.type === 'button' && /^\+ Add product/.test(book.s.textOf(n)))[0]);
    assert.equal(book.typed.current, false, 'a form just opened holds nothing');
    const fields = book.visible((n) => n.type === 'label').map((n) => book.s.textOf(n));
    book.s.type(book.s.field(fields.find((l) => /^(Product )?Name/i.test(l))), 'New thing');
    assert.equal(book.typed.current, true, 'REGRESSION: a product typed dropped by leaving, unasked');
    book.tab('Deals'); await book.s.turns();
    book.tab('Price Book'); await book.s.turns();
    assert.ok(book.visible((n) => n.type === 'input' && n.props.value === 'New thing').length === 1, 'and kept across the sub-tabs');
    answer = later();
    book.s.type(book.s.field('Price ($)'), '10');
    book.press('Save Product'); await book.s.turns(8);
    assert.equal(book.typed.current, 'saving', 'on its way: neither saved nor not');
    answer.done(json(502, undefined)); await book.s.turns(8);
    assert.equal(book.typed.current, 'unknown');
});

test('QE5 a refused save is said once: in the editor while it is on screen, else in the banner — the preview, the Price Book, the tab left and come back to; its ✕ and the next press clear it', async () => {
    const refusal = () => json(409, { error: STALE, code: 'stale', quote: quote('q1', { status: 'Approved', stamp: 'q1-s2' }) });
    const here = await editing({ on: (m) => (m === 'PUT' ? refusal() : undefined) });
    here.press('Save quote'); await here.s.turns(8);
    assert.deepEqual(here.banner(), [], 'REGRESSION: said twice');
    assert.equal(here.text().split(STALE).length - 1, 1);
    for (const away of ['Customer preview', 'Price Book', 'tab']) {
        const out = later();
        const st = await editing({ on: (m) => (m === 'PUT' ? out : undefined) });
        st.press('Save quote');
        if (away === 'tab') { st.show(false); st.s.settle(); } else if (away === 'Price Book') st.tab(away); else st.press(away);
        out.done(refusal()); await st.s.turns(8);
        if (away === 'tab') { st.show(true); st.s.settle(); }
        assert.equal(st.banner().length, 1, `REGRESSION: ${away}: said nowhere`);
        assert.ok(st.banner()[0].includes(STALE), st.banner()[0]);
        st.s.press(st.s.labelled('Dismiss'));
        assert.deepEqual(st.banner(), [], 'its ✕');
    }
    let answer = json(409, { error: STALE, code: 'stale', quote: quote('q1', { stamp: 'q1-s2' }) });
    const moved = await open({ on: (m) => (m === 'PUT' ? answer : undefined) });
    moved.s.press(moved.row('Acme')); await moved.s.turns();
    const send = () => { moved.s.press(moved.visible((n) => n.type === 'button' && /^Send to customer/i.test(moved.s.textOf(n)))[0]); };
    send(); await moved.s.turns(8);
    assert.equal(moved.banner().length, 1, 'a refused move: once');
    answer = later(); send(); await moved.s.turns();
    assert.deepEqual(moved.banner(), [], 'gone at the next press');
});

test('QE6 nothing takes the editor away while its save is out', async () => {
    const out = later();
    const st = await editing({ quotes: [quote('q1', { status: 'Superseded' }), quote('q2', { version: 2 })], on: (m) => (m === 'PUT' ? out : undefined) });
    st.press('Save quote');
    st.s.press(st.visible((n) => n.type === 'button' && /^v ?1 ?· Superseded/.test(st.s.textOf(n)))[0]);
    st.press('+ New Quote');
    assert.ok(st.qty(), 'REGRESSION: the editor gone under its own save');
    assert.deepEqual(st.confirms, []);
    assert.equal(st.typed.current, 'saving', 'leaving the tab says a save is on its way');
    out.done(json(200, { quote: quote('q2', { version: 2, stamp: 'n' }) })); await st.s.turns(8);
    assert.ok(!st.qty());
});

test('QE7 a line\'s price is the price book\'s: words, not a box, on a product the book prices; a box where it sets none; a held line keeps its own and says the book\'s; the book\'s price now is what is sent', async () => {
    const held = quote('q1', { lineItems: [line({ listPrice: 80 })] });
    const st = await editing({ quotes: [held], on: (m, p, b) => (m === 'PUT' ? json(200, { quote: { ...held, ...b, stamp: 'n' } }) : undefined) });
    assert.equal(st.price().length, 0, 'REGRESSION: a rep types a book-priced product\'s price');
    assert.match(st.text(), /Price book: \$100/, "the held line says the book's price");
    // The book's own list beside the lines: a product's row, its "+ Add".
    const add = (name) => st.s.press(st.s.all((n) => n.type === 'button' && st.s.textOf(n) === '+ Add', [st.visible((n) => n.type === 'div' && n.props.onMouseEnter && st.s.textOf(n).startsWith(name)).at(-1)])[0]);
    add('Setup'); add('Custom work');
    assert.equal(st.price().length, 1, 'the custom one alone');
    st.s.type(st.price()[0], '400');
    // The price book read again under the open editor: the new line moves with it, the held one never.
    st.server.products = PRODUCTS.map((p) => (p.id === 'p2' ? { ...p, listPrice: '60' } : p));
    st.q.loadProducts(); await st.s.turns(8);
    st.press('Save quote'); await st.s.turns(8);
    assert.deepEqual(st.sent()[0].body.lineItems.map((l) => [l.productId, Number(l.listPrice)]), [['p1', 80], ['p2', 60], ['p3', 400]]);
});

test('QE8 the builder refuses, before anything is sent, money a job cannot hold; a line the quote already holds twice is not asked', async () => {
    const twice = quote('q1', { lineItems: [line(), line({ quantity: 3 })] });
    const held = await editing({ quotes: [twice], on: (m, p, b) => (m === 'PUT' ? json(200, { quote: { ...twice, ...b, stamp: 'n' } }) : undefined) });
    held.press('Save quote'); await held.s.turns(8);
    assert.equal(held.sent().length, 1, 'a pair the quote holds stands');
    const dear = PRODUCTS.map((p) => (p.id === 'p1' ? { ...p, listPrice: '90000' } : p));
    const st = await editing({ products: dear, quotes: [quote('q1', { lineItems: [line({ listPrice: 90000 })] })] }, 'Acme', '999999');
    st.press('Save quote'); await st.s.turns();
    assert.deepEqual(st.sent(), [], 'REGRESSION: sent');
    assert.match(st.text(), /Line 1: its [a-z ]+ can be at most \$/);
    // In the server's order: the lines, then the tax rate, then what the deal discount takes.
    st.s.type(st.visible((n) => n.props.id === 'quote-tax-rate')[0], 'abc');
    st.press('Save quote'); await st.s.turns();
    assert.match(st.text(), /Line 1: its [a-z ]+ can be at most \$/, 'REGRESSION: the rate said before the line');
    const wide = [['p2', 1e7], ['p1', 9e7], ['p3', 9e7]].map(([id, listPrice]) => line({ productId: id, listPrice, quantity: 1 }));
    const deep = await editing({ quotes: [quote('q1', { lineItems: wide, dealDiscount: 50 })] }, 'Acme', '5');
    deep.s.type(deep.visible((n) => n.props.id === 'quote-tax-rate')[0], 'abc');
    deep.press('Save quote'); await deep.s.turns();
    assert.ok(!/The deal discount can take/.test(deep.text()), 'a rate that cannot be read is said first');
    deep.s.type(deep.visible((n) => n.props.id === 'quote-tax-rate')[0], '');
    deep.press('Save quote'); await deep.s.turns();
    assert.match(deep.text(), /The deal discount can take at most \$/);
    assert.deepEqual(deep.sent(), []);
});

test('QE9 a price refused because the book changed reads the price book again', async () => {
    const st = await editing({ on: (m) => (m === 'PUT' ? json(400, { error: 'Line 1: the price book sets this price.', field: 'lineItems', code: 'priceBook' }) : undefined) });
    const before = st.asked.filter((a) => a.path.startsWith('products')).length;
    st.press('Save quote'); await st.s.turns(8);
    assert.equal(st.asked.filter((a) => a.path.startsWith('products')).length, before + 1);
    assert.equal(String(st.qty().props.value), '7', 'the lines as typed');
});

test('QE10 a new version is the server\'s copy: the press names the deal and the version, no content; the list is read again, refused or made; an answer that cannot be read, its row not found, is not listed', async () => {
    const two = [quote('q1', { status: 'Superseded' }), quote('q2', { version: 2 })];
    const v3 = quote('q3', { version: 3, status: 'Draft' });
    const go = async (answer, stored = null) => {
        const st = await open({ quotes: two, on: (m) => { if (m !== 'POST') return undefined; if (stored) st.server.quotes = [...two, stored(st)]; return answer; } });
        st.s.press(st.row('Acme')); await st.s.turns();
        const reads = () => st.asked.filter((a) => a.method === 'GET' && a.path === 'quotes').length, before = reads();
        st.press('+ New version'); await st.s.turns(12);
        assert.ok(reads() > before, 'the list read again');
        return st;
    };
    const made = await go(json(201, { quote: v3 }), () => v3);
    assert.deepEqual(Object.keys(made.sent()[0].body).sort(), ['id', 'opportunityId', 'versionOf']);
    assert.equal(made.sent()[0].body.versionOf, 'q2', 'the highest version');
    assert.ok(made.visible((n) => n.type === 'button' && /^v ?3 ?· Draft/.test(made.s.textOf(n))).length, 'v3 is there');
    const refused = await go(json(409, { error: 'Another version was made.' }));
    assert.deepEqual(refused.banner(), ['Another version was made.']);
    const lost = await go(json(201, undefined));
    assert.match(lost.banner()[0], /^The new version may have been saved — reload the page to see whether it was: Its answer could not be read\.$/);
    assert.equal(lost.q.quotes.length, 2, 'REGRESSION: a version with no number or lines listed');
    const found = await go(json(201, undefined), (st) => ({ ...v3, id: st.sent()[0].body.id }));
    assert.deepEqual([found.banner(), found.q.quotes.length], [[], 3], 'read again by its id');
});

test('QE11 an edit whose answer cannot be read is read again by its id; the row not found, what was sent is laid over the quote and never the send-back\'s own words; an accept so answered reads the deals again', async () => {
    const st = await open({ quotes: [quote('q1', { status: 'Sent to Customer' })], on: (m) => (m === 'PUT' ? json(200, undefined) : undefined) });
    st.server.quotes = [quote('q1', { status: 'Accepted', stamp: 'q1-s9', notes: 'as stored' })];
    const accepted = await st.q.handleSaveQuote({ id: 'q1', status: 'Accepted', ifStamp: 'q1-s1' }, st.q.quotes[0]);
    await st.s.turns();
    assert.deepEqual([accepted.notes, accepted.stamp, st.reloads], ['as stored', 'q1-s9', 1]);
    st.server.quotes = [];
    const back = await st.q.handleSaveQuote({ id: 'q1', status: 'Draft', ifStamp: 'q1-s9', sendBack: true, sendBackNote: 'no' }, accepted);
    assert.deepEqual([back.status, back.stamp, 'sendBack' in back, 'sendBackNote' in back, 'ifStamp' in back], ['Draft', null, false, false, false]);
    // A product the same way: its changed fields alone took the row's place.
    st.server.products = [{ ...PRODUCTS[0], name: 'Seat 2', listPrice: '110' }];
    await st.q.handleSaveProduct({ id: 'p1', name: 'Seat 2' }, PRODUCTS[0]); await st.s.turns();
    assert.equal(st.q.products.find((p) => p.id === 'p1').listPrice, '110', 'as stored');
    st.server.products = [];
    await st.q.handleSaveProduct({ id: 'p1', name: 'Seat 3' }, st.q.products.find((p) => p.id === 'p1')); await st.s.turns();
    assert.deepEqual([st.q.products.find((p) => p.id === 'p1').name, st.q.products.find((p) => p.id === 'p1').unit], ['Seat 3', 'user'], 'REGRESSION: the row left with its changed fields alone');
});

test('QE12 Create dispatch job answers on its own quote: another picked meanwhile shows neither its job nor its refusal, and offers its own Create', async () => {
    const two = [quote('qa', { status: 'Accepted' }), quote('qb', { opportunityId: 'dB', status: 'Accepted' })];
    for (const answer of [json(201, { job: { id: 'j1', jobNumber: 'J-1', status: 'en_route' } }), json(400, { error: 'No customer.' })]) {
        const out = later();
        const st = await open({ quotes: two, settings: { dispatchEnabled: true }, on: (m) => (m === 'POST' ? out : undefined) });
        st.s.press(st.row('Acme')); await st.s.turns(6);
        st.press('Create dispatch job →');
        st.tab('Deals'); st.s.press(st.row('Bolt')); await st.s.turns(6);
        assert.ok(!st.button('Create dispatch job →').props.disabled, 'its own Create');
        out.done(answer); await st.s.turns(8);
        assert.ok(!/J-1|No customer/.test(st.text()), 'REGRESSION: one quote\'s job on another\'s card');
        assert.ok(st.has('Create dispatch job →'));
    }
});

test('QE12b two quotes\' Creates at once: the first one\'s answer leaves the second one\'s press held', async () => {
    const out = [later(), later()]; let n = 0;
    const st = await open({ quotes: [quote('qa', { status: 'Accepted' }), quote('qb', { opportunityId: 'dB', status: 'Accepted' })], settings: { dispatchEnabled: true }, on: (m) => (m === 'POST' ? out[n++] : undefined) });
    const create = () => st.visible((n) => n.type === 'button' && /^(Create dispatch job|Creating)/.test(st.s.textOf(n)))[0];
    st.s.press(st.row('Acme')); await st.s.turns(6); st.s.press(create());
    st.tab('Deals'); st.s.press(st.row('Bolt')); await st.s.turns(6); st.s.press(create()); await st.s.turns();
    assert.deepEqual([n, create().props.disabled], [2, true]);
    out[0].done(json(400, { error: 'No customer.' })); await st.s.turns(8);
    assert.equal(create().props.disabled, true, 'REGRESSION: offered again while its own request is out');
});

test('QE13 the job card reads its status in words and opens the job, for whoever has the Dispatch tab — with typed lines the tab\'s own guard asks', async () => {
    const job = { id: 'j1', jobNumber: 'J-1', status: 'en_route', scheduledDate: null };
    for (const [role, settings, sees] of [['Admin', {}, true], ['Manager', {}, true], ['Dispatcher', {}, true], ['ReadOnly', {}, true], ['User', { repsCanUseDispatch: true }, true], ['User', {}, false]]) {
        const st = await open({ role, quotes: [quote('q1', { status: 'Accepted' })], settings: { dispatchEnabled: true, ...settings }, on: (m, p) => (p.startsWith('quote-to-job') ? json(200, { job }) : undefined) });
        st.s.press(st.row('Acme')); await st.s.turns(8);
        assert.match(st.text(), /J-1 · En route/, role);
        assert.equal(st.has('Open job →'), sees, `REGRESSION: ${role} ${JSON.stringify(settings)}`);
        if (sees) { st.press('Open job →'); assert.deepEqual(st.moves, [['dispatch', { job: 'j1' }]]); }
    }
});

test('QE14 an old Draft that holds an approval is not "Approved": the panel and the preview ask for one', async () => {
    const st = await open({ quotes: [quote('q1', { approvedAt: '2026-11-01T00:00:00Z', approvedBy: 'Bob', lineItems: [line({ discountPct: 50 })] })] });
    st.s.press(st.row('Acme')); await st.s.turns();
    assert.ok(st.visible((n) => n.type === 'button' && /^Submit/.test(st.s.textOf(n))).length, 'offered its Submit');
    assert.match(st.text(), /Needs approval before it is sent\./, 'REGRESSION: a Draft said as approved');
    st.press('Customer preview');
    assert.ok(/Needs approval before it is sent\./.test(st.text()) && !/Good to send/.test(st.text()), 'REGRESSION: "Good to send" over an approval of other lines');
    assert.ok(!st.visible((n) => n.type === 'button' && /^Send to/i.test(st.s.textOf(n)) && !n.props.disabled).length, 'nor sent from the preview');
});

test('QE15 the deals card\'s "% off list" is the quote\'s whole discount; the two discount rows are the lines\' own, and say so', async () => {
    const st = await open({ quotes: [quote('q1', { dealDiscount: 50, lineItems: [line({ discountPct: 10 })], totalValue: '90' })] });
    assert.match(st.text(), /\b55 % off list/, 'REGRESSION: the deal discount left out');
    st.s.press(st.row('Acme')); await st.s.turns();
    assert.match(st.text(), /Line discount \(10%\)/);
    assert.ok(!/TCV/.test(st.text()), 'a figure no term is stored for');
    st.press('Customer preview');   // the customer's copy ends at the Total: neither row is there (QE22, §0.442)
});

test('QE18 a history the server cut to its newest says so; a whole one counts its lines', async () => {
    const events = [{ action: 'quote.created', by: 'Ada', at: '2026-12-01T10:00:00Z', detail: '' }, { action: 'quote.sent', by: 'Ada', at: '2026-12-02T10:00:00Z', detail: '' }];
    for (const [more, words] of [[true, /the latest 2 shown/], [false, /2 events/]]) {
        const st = await open({ on: (m, p) => (p.includes('activity=true&quoteId=') ? json(200, { events, more }) : undefined) });
        st.s.press(st.row('Acme')); await st.s.turns(8);
        assert.match(st.text(), words);
        assert.equal(/the latest/.test(st.text()), more);
        st.press('Customer preview');
        assert.match(st.text(), words, 'REGRESSION: the preview counts a cut history as a whole one');
    }
});

test('QE18b a send-back note being typed outlives a look at another sub-tab', async () => {
    const st = await open({ quotes: [quote('qb', { opportunityId: 'dB', status: 'Pending Approval', lineItems: [line({ discountPct: 50 })] })] });
    st.tab('Approvals'); await st.s.turns(6);
    st.press('Send back…');
    const note = () => st.visible((n) => n.type === 'textarea')[0];
    st.s.type(note(), 'Less discount, please');
    st.tab('Price Book'); await st.s.turns(); assert.ok(!note());
    st.tab('Approvals'); await st.s.turns();
    assert.equal(note()?.props.value, 'Less discount, please', 'REGRESSION: the note gone');
});

test('QE19 no editor opens under a press whose answer would take it away: a submit, a send, a new version, a create for another deal; the answer in, it opens again', async () => {
    const big = [quote('q1', { lineItems: [line({ discountPct: 50 })] })], two = [quote('q1'), quote('qb', { opportunityId: 'dB' })];
    const PRESSES = [
        ['Submit', big, (st) => st.s.press(st.visible((n) => n.type === 'button' && /^Submit/.test(st.s.textOf(n)))[0])],
        ['Send', two, (st) => st.s.press(st.visible((n) => n.type === 'button' && /^Send to customer/i.test(st.s.textOf(n)))[0])],
        ['+ New version', two, (st) => st.press('+ New version')],
        ['a create for another deal', two, (st) => { st.tab('Deals'); st.s.press(st.row('Cove')); st.s.press(st.visible((n) => n.type === 'div' && n.props.onClick && st.s.textOf(n).includes('Start from scratch')).at(-1)); st.press('Create quote →'); st.tab('Deals'); st.s.press(st.row('Acme')); }],
    ];
    const edit = (st) => st.visible((n) => n.type === 'button' && st.s.textOf(n).startsWith(EDIT)).at(-1);
    for (const [name, quotes, press] of PRESSES) {
        const out = later();
        const st = await open({ quotes, on: (m) => (m !== 'GET' ? out : undefined) });
        st.s.press(st.row('Acme')); await st.s.turns();
        press(st); await st.s.turns();
        assert.equal(st.sent().length, 1, `${name}: on its way`);
        assert.equal(edit(st).props.disabled, true, `REGRESSION: ${name}: the editor may be opened under it`);
        edit(st).props.onClick(); st.s.settle();
        assert.ok(!st.qty(), `${name}: and a press that got through opens none`);
        out.done(json(400, { error: 'Not that.' })); await st.s.turns(10);
        assert.equal(edit(st).props.disabled, false, `${name}: refused, it may be edited again`);
        st.s.press(edit(st));
        assert.ok(st.qty(), name);
    }
});

test('QE20 a product save refused with the Price Book out of sight is said in the banner, naming the product; in sight, in its form alone', async () => {
    const NAME = /^(Product )?Name/i;
    const typed = async (on) => {
        const st = await open({ subTab: 'catalog', on: (m) => (m === 'PUT' ? on() : undefined) });
        st.s.press(st.visible((n) => n.type === 'button' && st.s.textOf(n) === 'Edit')[0]);
        st.s.type(st.s.field(st.visible((n) => n.type === 'label').map((n) => st.s.textOf(n)).find((l) => NAME.test(l))), 'Seat plus');
        st.press('Save Product'); await st.s.turns();
        return st;
    };
    const refused = () => json(400, { error: 'NOPE WORDS' });
    const here = await typed(refused); await here.s.turns(8);
    assert.deepEqual(here.banner(), [], 'its form says it');
    assert.equal(here.text().split('NOPE WORDS').length - 1, 1);
    for (const [answer, said] of [[refused(), /^"Seat plus" was not saved in the Price Book — NOPE WORDS/], [new Error('down'), /^Price Book, "Seat plus": The product may have been saved/]]) {
        for (const away of ['Deals', 'tab']) {
            const out = later();
            const st = await typed(() => out);
            if (away === 'tab') { st.show(false); st.s.settle(); } else st.tab(away);
            out.done(answer instanceof Error ? Object.defineProperty({}, 'ok', { get() { throw answer; } }) : answer); await st.s.turns(10);
            if (away === 'tab') { st.show(true); st.s.settle(); await st.s.turns(); }
            assert.equal(st.banner().length, 1, `REGRESSION: ${away}: said nowhere`);
            assert.match(st.banner()[0], said);
        }
    }
});

test('QE21 one product at a time: while its save is out no other opens and nothing is typed in it; what is typed is asked about before Cancel, another product or a new one takes its place', async () => {
    const out = later();
    const st = await open({ subTab: 'catalog', on: (m) => (m === 'PUT' ? out : undefined) });
    const edits = () => st.visible((n) => n.type === 'button' && st.s.textOf(n) === 'Edit');
    const add = () => st.visible((n) => n.type === 'button' && /^\+ Add product/.test(st.s.textOf(n)))[0];
    const name = () => st.s.field(st.visible((n) => n.type === 'label').map((n) => st.s.textOf(n)).find((l) => /^(Product )?Name/i.test(l)));
    st.s.press(edits()[0]);
    const first = name().props.value;
    st.s.press(edits()[1]);
    assert.notEqual(name().props.value, first, 'nothing typed: the other opens, unasked');
    assert.deepEqual(st.confirms, []);
    st.s.type(name(), 'Typed');
    for (const way of [() => st.s.press(edits()[0]), () => st.s.press(add()), () => st.press('Cancel')]) {
        const asked = st.confirms.length;
        way();
        assert.equal(st.confirms.length, asked + 1, 'REGRESSION: a typed product dropped unasked');
        assert.equal(name().props.value, 'Typed', 'Keep editing keeps it');
    }
    st.press('Save Product'); await st.s.turns();
    const asked = st.confirms.length;
    assert.deepEqual([...edits(), add(), st.button('Cancel')].map((b) => b.props.disabled), Array(edits().length + 2).fill(true), 'REGRESSION: another product may be opened under a save');
    for (const b of [edits()[0], add(), st.button('Cancel')]) b.props.onClick();
    st.s.settle();
    assert.deepEqual([st.confirms.length, name().props.value], [asked, 'Typed']);
    assert.ok(st.visible((n) => n.props.inert === '' && st.s.textOf(n).includes('Product Name')).length, 'what would be typed now the landing would drop');
    out.done(json(200, { product: { ...PRODUCTS[1], name: 'Typed' } })); await st.s.turns(8);
    assert.equal(st.visible((n) => n.type === 'button' && st.s.textOf(n) === 'Save Product').length, 0, 'saved: the form shuts, unasked');
    assert.equal(st.confirms.length, asked);
    st.s.press(add()); st.s.type(name(), 'X'); st.s.press(edits()[0]); st.last().go(); st.s.settle();
    assert.notEqual(name().props.value, 'X', 'Discard goes on to the one pressed');
});

test('QE16 the default tiers are the server\'s own, for an org that saved none; no second list of them is written', () => {
    const src = read('src/Tabs/QuotesTab.jsx');
    const cut = src.slice(src.indexOf('function buildApprovalTiers('), src.indexOf('const DEFAULT_TIERS ='));
    const build = new Function('T', 'DEFAULT_QUOTE_APPROVAL_TIERS', `${cut}\nreturn buildApprovalTiers;`)({ ok: 'a', warn: 'b', danger: 'c' }, DEFAULT_QUOTE_APPROVAL_TIERS);
    const plain = (list) => list.map((t) => Object.fromEntries(Object.entries(t).filter(([k]) => k in DEFAULT_QUOTE_APPROVAL_TIERS[0] || k === 'approver').map(([k, v]) => [k, v])));
    for (const none of [null, undefined, [], {}]) assert.deepEqual(plain(build(none)).map((t) => [t.maxDiscount, t.approver, t.label]), DEFAULT_QUOTE_APPROVAL_TIERS.map((t) => [t.maxDiscount, t.approver, t.label]));
    const files = (d) => readdirSync(new URL(`../${d}`, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}${e.name}/`) : /\.(js|jsx)$/.test(e.name) ? [`${d}${e.name}`] : []));
    assert.deepEqual(files('src/').filter((f) => /approver: 'VP Sales'/.test(read(f))), ['src/utils/quoteRules.js']);
});

test('QE17 every button of the tab does something, but the card\'s own label', () => {
    const src = read('src/Tabs/QuotesTab.jsx');
    const at = [...src.matchAll(/<button\b/g)].map((m) => m.index);
    assert.ok(at.length > 40, `${at.length}`);
    // An opening tag ends at the first `>` outside braces.
    const tag = (i) => { let depth = 0, j = i; for (; j < src.length; j++) { const c = src[j]; if (c === '{') depth++; else if (c === '}') depth--; else if (c === '>' && !depth) break; } return [src.slice(i, j), src.slice(j + 1, j + 40)]; };
    assert.deepEqual(at.map(tag).filter(([t]) => !/onClick=/.test(t)).map(([, after]) => after.trim().split('<')[0].trim()), ['Start quote →']);
});

// ── state §0.442 (the batch plan's step 98) ─────────────────────────────────────────────────────────────────────────────
const showPreview = async (st, deal = 'Acme') => { st.s.press(st.row(deal)); await st.s.turns(); st.press('Customer preview'); await st.s.turns(); };
const cells = (st, type) => st.visible((n) => n.type === type).map((n) => st.s.textOf(n));
const seeSwitch = (st) => st.visible((n) => n.type === 'input' && n.props.type === 'checkbox')[0];
const flip = async (st, on) => { seeSwitch(st).props.onChange({ target: { checked: on } }); await st.s.turns(8); };
const TEAM = { users: [{ id: 'usr_me', name: 'Ada', role: 'Admin' }, { id: 'usr_bo', name: 'Bo New', role: 'User' }] };

test('QE22 the customer preview is the clean copy unless the rep shows discounts: the PDF\'s columns, the price after discount, the version, the last day in words, the deal\'s owner by their name now; it ends at the Total', async () => {
    const lines = [line({ listPrice: 100, discountPct: 10, unit: 'month', quantity: 2, taxable: false }), line({ productId: 'p3', productName: 'Work', productType: 'one-time', listPrice: '', unit: 'flat', quantity: 1 })];
    const at = (more) => open({ settings: { ...TEAM, companyDisplayName: 'North Works' }, deals: [{ ...DEALS[0], ownerId: 'usr_bo', salesRep: 'Bo Old' }], quotes: [quote('q1', { version: 3, lineItems: lines, taxRate: '10', ...more })] });
    const st = await at({}); await showPreview(st);
    assert.deepEqual(cells(st, 'th'), ['Product', 'Type', 'Qty', 'Unit Price', 'Total']);
    assert.deepEqual(cells(st, 'td'), ['Seatper month · Not taxed', 'Recurring', '2', '$90.00', '$180.00', 'Work', 'One-time', '1', '$0.00', '$0.00']);
    assert.match(st.text(), /North Works QUOTE Q-1/, 'whose quote it is');
    assert.match(st.text(), /Version 3 Valid until: January 31, 2027 Rep: Bo New Bill to/, "REGRESSION: the last day as stored, or the deal's old Sales Rep");
    assert.ok(!/List total|Line discount|signature|\$100/i.test(st.text()), 'REGRESSION: a discount, or a place to sign, on a copy that has neither');
    const shown = await at({ showDiscounts: true }); await showPreview(shown);
    assert.deepEqual(cells(shown, 'th'), ['Product', 'Type', 'Qty', 'List Price', 'Disc %', 'Unit Price', 'Total']);
    assert.deepEqual(cells(shown, 'td').slice(2, 7), ['2', '$100.00', '10%', '$90.00', '$180.00']);
    assert.equal(cells(shown, 'td')[11], '—', 'a line with none');
    assert.ok(!/List total|Line discount/.test(shown.text()), 'the boxes stay off either way');
    // The comparator marks an untaxed line as those copies do: only under a rate.
    for (const [taxRate, marked] of [['10', true], ['0', false], [null, false]]) {
        const c = await at({ taxRate }); c.s.press(c.row('Acme')); await c.s.turns();
        assert.equal(/NOT TAXED/.test(c.text()), marked, `${taxRate}`);
    }
    // A stored quote is worked out from itself: the book's price is no part of it, on the preview, a card or a column.
    const bare = await open({ quotes: [quote('q1', { lineItems: [line({ listPrice: null })], totalValue: '0' })] });
    assert.ok(!bare.text().includes('$200'), 'the card');
    bare.s.press(bare.row('Acme')); await bare.s.turns();
    assert.ok(!bare.text().includes('$200'), 'the column');
    bare.press('Customer preview');
    assert.deepEqual(cells(bare, 'td').slice(3), ['$0.00', '$0.00'], "REGRESSION: the price book's price on a line the quote holds none for");
});

test('QE23 "Show discounts to the customer": off on a new quote, its press names the choice and the stamp alone, and the preview draws the answer; a waiting quote may change it; what the customer holds, typed lines and a viewer may not, and it says why', async () => {
    const q = quote('q1', { lineItems: [line({ discountPct: 10 })] });
    const st = await open({ quotes: [q], on: (m, p, b) => (m === 'PUT' ? json(200, { quote: { ...q, showDiscounts: b.showDiscounts, stamp: 's2' } }) : undefined) });
    await showPreview(st);
    assert.deepEqual([seeSwitch(st).props.checked, seeSwitch(st).props.disabled], [false, false]);
    await flip(st, true);
    assert.deepEqual(st.sent().map((a) => [a.method, a.body]), [['PUT', { id: 'q1', showDiscounts: true, ifStamp: 'q1-s1' }]], 'no line, no status');
    assert.ok(cells(st, 'th').includes('Disc %') && seeSwitch(st).props.checked === true);
    await flip(st, false);
    assert.deepEqual(st.sent()[1].body, { id: 'q1', showDiscounts: false, ifStamp: 's2' });
    // A refusal is said, and the switch stands as stored.
    const no = await open({ quotes: [q], on: (m) => (m === 'PUT' ? json(409, { error: STALE, code: 'stale', quote: q }) : undefined) });
    await showPreview(no); await flip(no, true);
    assert.equal(seeSwitch(no).props.checked, false);
    assert.equal(no.text().split(STALE).length - 1, 1);
    // An editor open with nothing typed holds the stamp this replaces: shut first, unasked.
    const idle = await editing({ quotes: [q], on: (m) => (m === 'PUT' ? json(200, { quote: { ...q, showDiscounts: true, stamp: 's2' } }) : undefined) }, 'Acme', null);
    idle.press('Customer preview'); await flip(idle, true); idle.press('Build');
    assert.deepEqual([idle.qty(), idle.confirms.length], [undefined, 0], 'REGRESSION: the editor left open on a stamp of before');
    const typed = await editing({ quotes: [q] });
    typed.press('Customer preview');
    assert.equal(seeSwitch(typed).props.disabled, true);
    assert.match(typed.text(), /Save or cancel your changes in the builder first\./);
    for (const [status, off] of [['Pending Approval', false], ['Approved', false], ['Sent to Customer', true], ['Accepted', true], ['Superseded', true]]) {
        const s = await open({ quotes: [quote('q1', { status })] }); await showPreview(s);
        assert.equal(seeSwitch(s).props.disabled, off, status);
        assert.equal(/use “\+ New version” to change what it shows/.test(s.text()), off, `${status}: says why`);
    }
    const viewer = await open({ role: 'ReadOnly' }); await showPreview(viewer);
    assert.equal(seeSwitch(viewer).props.disabled, true);
});

test('QE24 a line with no price, or no products: Submit, Send, Approve and an accept no customer holds yet are off, and say why; a typed 0 goes; a quote already sent is accepted as it stands', async () => {
    const NONE = /This quote has no products yet — add one before it goes out\./, BLANK = /Line 2: "Work" has no price yet — enter one before the quote goes out\./;
    const custom = (p) => [line(), line({ productId: 'p3', productName: 'Work', customPrice: true, listPrice: p })];
    const off = (st, label) => st.visible((n) => n.type === 'button' && st.s.textOf(n).startsWith(label)).map((n) => !!n.props.disabled);
    for (const [name, more, label, words] of [
        ['no products', { lineItems: [] }, 'Send to customer', NONE], ['no price', { lineItems: custom('') }, 'Send to customer', BLANK], ['none stored', { lineItems: custom(null) }, 'Send to customer', BLANK],
        ['Submit', { lineItems: custom(null).map((l) => ({ ...l, discountPct: 50 })) }, 'Submit for Approval', BLANK],
        ['Approve', { status: 'Pending Approval', lineItems: custom(null).map((l) => ({ ...l, discountPct: 50 })) }, 'Approve', BLANK],
        ['an accept from Approved', { status: 'Approved', approvedAt: 'x', lineItems: [] }, 'Customer accepted', NONE],
    ]) {
        const st = await open({ quotes: [quote('q1', more)] }); st.s.press(st.row('Acme')); await st.s.turns();
        const mine = off(st, label);
        assert.ok(mine.length && mine.every(Boolean), `REGRESSION: ${name}: offered`);
        assert.match(st.text(), words, name);
        st.press('Customer preview');
        assert.match(st.text(), words, `${name}: the preview`);
        assert.ok(!/Good to send/.test(st.text()), name);
        assert.ok(off(st, 'Send').every(Boolean), `${name}: the preview's Send`);
    }
    const waits = await open({ quotes: [quote('qb', { opportunityId: 'dB', status: 'Pending Approval', lineItems: custom(null).map((l) => ({ ...l, discountPct: 50 })) })] });
    waits.tab('Approvals'); await waits.s.turns();
    assert.deepEqual([off(waits, 'Approve').at(-1), BLANK.test(waits.text())], [true, true], 'the Approvals tab');
    const zero = await open({ quotes: [quote('q1', { lineItems: custom(0) })] }); zero.s.press(zero.row('Acme')); await zero.s.turns();
    assert.deepEqual([off(zero, 'Send to customer'), BLANK.test(zero.text())], [[false], false], 'a typed 0 is a price');
    const sent = await open({ quotes: [quote('q1', { status: 'Sent to Customer', lineItems: [] })] }); sent.s.press(sent.row('Acme')); await sent.s.turns();
    assert.deepEqual(off(sent, 'Customer accepted'), [false]);
    sent.press('Customer preview');
    assert.ok(!NONE.test(sent.text()));
});

test('QE24b a product the book holds at 0 opens with no price, on a line and from a template: nothing goes out at a 0 nobody typed; a line of a product no longer offered, stored with none, has a box to type it in', async () => {
    const free = { id: 'p9', name: 'Free visit', category: 'services', productType: 'one-time', listPrice: '0.00', customPrice: null, unit: 'flat', active: true };
    let stored = quote('q1', { lineItems: [] });
    const st = await editing({ quotes: [stored], products: [...PRODUCTS, free], role: 'User', on: (m, p, b) => (m === 'PUT' ? json(200, { quote: (stored = { ...stored, ...b, stamp: 's2' }) }) : undefined) }, 'Acme', null);
    st.s.press(st.s.all((n) => n.type === 'button' && st.s.textOf(n) === '+ Add', [st.visible((n) => n.type === 'div' && n.props.onMouseEnter && st.s.textOf(n).startsWith('Free visit')).at(-1)])[0]);
    assert.equal(st.price()[0].props.value, '', 'REGRESSION: a price of 0 the rep never typed');
    const gone = await editing({ quotes: [quote('q1', { lineItems: [line({ productId: 'gone', productName: 'Retired', listPrice: null, customPrice: undefined })] })], role: 'User' }, 'Acme', null);
    assert.equal(gone.price().length, 1, 'REGRESSION: "enter one" and no box');
    gone.s.type(gone.price()[0], '4');
    assert.deepEqual(gone.price().map((n) => n.props.value), [4], 'the box stands at its first digit');
    const kept = await editing({ quotes: [quote('q1', { lineItems: [line({ productId: 'gone', productName: 'Retired' })] })], role: 'User' }, 'Acme', null);
    assert.equal(kept.price().length, 0, 'one with a price is the server\'s to judge');
});

test('QE23b no PDF is asked for while the switch\'s save is out: it would print the choice before it', async () => {
    const out = later(), q = quote('q1', { showDiscounts: true, lineItems: [line({ discountPct: 10 })] });
    const st = await open({ quotes: [q], on: (m) => (m === 'PUT' ? out : undefined) });
    await showPreview(st);
    const pdf = () => st.visible((n) => n.type === 'button' && st.s.textOf(n).startsWith('Download PDF'))[0].props.disabled;
    assert.equal(!!pdf(), false);
    await flip(st, false);
    assert.equal(!!pdf(), true, 'REGRESSION: a PDF with the discounts just turned off');
    out.done(json(200, { quote: { ...q, showDiscounts: false, stamp: 's2' } })); await st.s.turns(8);
    assert.equal(!!pdf(), false);
});

test('QE29b a quote submitted under the old average: its reason is worked out again, the figure it decides beside it, up or down', async () => {
    const waiting = (lineItems, approvalReason) => open({ quotes: [quote('qb', { opportunityId: 'dB', status: 'Pending Approval', approvalReason, lineItems })] }).then(async (st) => { st.tab('Approvals'); await st.s.turns(); return st.text(); });
    const up = await waiting([line({ listPrice: 100000, quantity: 1, discountPct: 90 }), line({ productId: 'p2', listPrice: 1, quantity: 1 })], 'Avg discount 45% > 10% Rep tier');
    assert.ok(/Reason: Discount 90% — exceeds/.test(up) && !/Avg/.test(up), up);
    const down = await waiting([line({ listPrice: 100000, quantity: 1 }), line({ productId: 'p2', listPrice: 1, quantity: 1, discountPct: 90 })], 'Avg discount 45% > 10% Rep tier');
    assert.ok(/Reason: Discount 0% — within the rep tier now/.test(down), down);
    assert.match(await waiting([line({ discountPct: 50 })], 'Discount 50% > 30% VP tier'), /Reason: Discount 50% > 30% VP tier/, 'one of now stands as stamped');
});

test('QE25 the Price Book form sends what was typed over the product it opened on — a price changed elsewhere meanwhile is not put back', async () => {
    const st = await open({ subTab: 'catalog', on: (m, p, b) => (m === 'PUT' ? json(200, { product: { ...PRODUCTS[0], listPrice: '150', ...b } }) : undefined) });
    st.s.press(st.visible((n) => n.type === 'button' && st.s.textOf(n) === 'Edit').at(-1));
    const [name, asId] = [st.s.field('Product Name').props.value, (n) => PRODUCTS.find((p) => p.name === n).id];
    st.server.products = PRODUCTS.map((p) => ({ ...p, listPrice: '150', description: 'theirs' }));
    st.q.loadProducts(); await st.s.turns(8);
    st.s.type(st.s.field('Product Name'), 'Renamed');
    st.press('Save Product'); await st.s.turns(8);
    assert.deepEqual(st.sent().map((a) => a.body), [{ id: asId(name), name: 'Renamed' }], "REGRESSION: the form's old price sent over the new one");
});

test('QE26 a product not active stays in the Price Book: asked for at every load, after the active ones in any order, tagged, greyed but for its Edit, counted apart — and not in the line editor; the empty words name the filter', async () => {
    const products = [{ ...PRODUCTS[0], name: 'Zed', category: 'platform' }, { ...PRODUCTS[1], name: 'Alpha', category: 'platform', active: false }, { ...PRODUCTS[1], id: 'p9', name: 'Mid', category: 'platform' }];
    const st = await open({ products, subTab: 'catalog' });
    assert.deepEqual(st.asked.filter((a) => a.path.startsWith('products')).map((a) => a.path), ['products?includeInactive=true'], 'REGRESSION: one set inactive gone at the next load');
    const rows = () => st.visible((n) => n.type === 'div' && n.props.style?.gridTemplateColumns?.startsWith('90px') && st.s.all((b) => b.type === 'button', [n]).length);
    const names = () => rows().map((r) => ['Zed', 'Alpha', 'Mid'].find((x) => st.s.textOf(r).includes(x)));
    assert.deepEqual(names(), ['Mid', 'Zed', 'Alpha'], 'by name, the one not active last');
    assert.deepEqual(rows().map((r) => /Inactive/.test(st.s.textOf(r))), [false, false, true]);
    const [last] = rows().slice(-1);
    assert.deepEqual([last.props.style.opacity, last.children.map((c) => c.props.style?.opacity).filter((o) => o !== undefined).length], [undefined, 6], 'every cell but its Edit');
    assert.match(st.text(), /platform 2 product s · 1 inactive/);
    const sort = st.visible((n) => n.type === 'select').find((n) => /Attach/i.test(st.s.textOf(n)));
    for (const o of ['attach', 'discount', 'winrate', 'price']) { sort.props.onChange({ target: { value: o } }); st.s.settle(); assert.equal(names().at(-1), 'Alpha', o); }
    assert.ok(!/margin/i.test(st.text()), 'no margin: no product holds a cost');
    const search = st.visible((n) => n.type === 'input' && /search/i.test(n.props.placeholder || ''))[0];
    st.s.type(search, 'nothing like it');
    assert.match(st.text(), /No products match "\s*nothing like it\s*" ?\./);
    const cat = st.visible((n) => n.type === 'select').find((n) => /All categories/.test(st.s.textOf(n)));
    cat.props.onChange({ target: { value: 'Hardware' } }); st.s.settle();
    assert.match(st.text(), /No products match "\s*nothing like it\s*" in Hardware ?\./);
    st.s.type(search, '');
    assert.match(st.text(), /No products in Hardware\./, 'REGRESSION: "No products yet" over a price book that holds three');
    const none = await open({ products: [], subTab: 'catalog' });
    assert.match(none.text(), /No products yet\. Click "\+ Add product"/);
    const ed = await editing({ products, quotes: [quote('q1', { lineItems: [line({ productId: 'p1' })] })] }, 'Acme', null);
    assert.deepEqual([ed.text().includes('Mid'), ed.text().includes('Alpha')], [true, false], 'the line editor');
    const allOff = await editing({ products: products.map((p) => ({ ...p, active: false })) }, 'Acme', null);
    assert.match(allOff.text(), /No products in the price book yet\./);
});

test('QE27 payment terms: none is shown as none and never sent, an old one off the list is shown and cannot be picked, a new quote names none, and a column says when there are none', async () => {
    const terms = (st) => st.visible((n) => n.type === 'select').find((n) => /Net 45/.test(st.s.textOf(n)));
    const opts = (st) => terms(st).children.filter((o) => o.type === 'option').map((o) => [st.s.textOf(o), !!o.props.disabled]);
    const none = await editing({ quotes: [quote('q1', { paymentTerms: null })], on: (m, p, b) => (m === 'PUT' ? json(200, { quote: { ...quote('q1'), ...b, stamp: 'n' } }) : undefined) });
    assert.deepEqual([terms(none).props.value, opts(none)[0], opts(none).length], ['', ['None', false], 10], 'REGRESSION: "Net 30 · Annual" over a quote that holds none');
    none.press('Save quote'); await none.s.turns(8);
    assert.ok(!('paymentTerms' in none.sent()[0].body));
    const old = await editing({ quotes: [quote('q1', { paymentTerms: 'Net 90' })] }, 'Acme', null);
    assert.deepEqual([terms(old).props.value, opts(old).at(-1), opts(old).filter((o) => o[1]).length], ['Net 90', ['Net 90 (not in your payment terms)', true], 1]);
    const col = await open({ quotes: [quote('q1', { paymentTerms: null })] }); col.s.press(col.row('Acme')); await col.s.turns();
    assert.match(col.text(), /No payment terms/);
    const made = await open({ on: (m, p, b) => (m === 'POST' ? json(200, { quote: { ...quote('qn'), ...b } }) : undefined) });
    made.s.press(made.row('Cove')); await made.s.turns();
    made.s.press(made.visible((n) => n.type === 'div' && n.props.onClick && made.s.textOf(n).includes('Start from scratch')).at(-1)); made.press('Create quote →'); await made.s.turns(8);
    assert.ok(made.sent().length === 1 && !('paymentTerms' in made.sent()[0].body), "the org's default is the server's to give");
});

test('QE28 a PDF for a quote no longer on screen is dropped; another quote\'s may be asked for meanwhile, and "Making PDF…" is on its own quote alone', async () => {
    const outs = [], saved = [];
    const make = document.createElement, urls = [URL.createObjectURL, URL.revokeObjectURL];
    const two = [quote('q1', { status: 'Superseded' }), quote('q2', { version: 2 })];
    const st = await open({ quotes: two, on: (m, p) => { if (p !== 'quote-pdf') return undefined; const out = later(); outs.push(out); return out; } });
    const pdf = () => ({ ...json(200, {}), blob: async () => ({ size: 9, type: 'application/pdf' }) });
    document.createElement = (tag) => (tag === 'a' ? { click() { saved.push(this.download); } } : make.call(document, tag));
    URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = noop;
    try {
        await showPreview(st);
        const version = async (v) => { st.s.press(st.visible((n) => n.type === 'button' && new RegExp(`^v ?${v} ?·`).test(st.s.textOf(n)))[0]); await st.s.turns(); };
        st.press('Download PDF'); await st.s.turns();
        assert.ok(st.has('Making PDF…'));
        await version(1);
        assert.ok(st.has('Download PDF'), "REGRESSION: another quote's PDF holds this one's button");
        st.press('Download PDF'); await st.s.turns();
        outs[0].done(pdf()); await st.s.turns(8);
        assert.deepEqual(saved, [], 'REGRESSION: a PDF saved under another quote');
        assert.ok(st.has('Making PDF…'), "an older answer lets go nothing of the newer press's");
        outs[1].done(pdf()); await st.s.turns(8);
        assert.deepEqual([saved, st.has('Download PDF')], [['Q-1-v1.pdf'], true], 'the one asked for on it');
        for (const away of [() => st.tab('Price Book'), () => st.show(false)]) {
            st.press('Download PDF'); await st.s.turns();
            away(); await st.s.turns();
            outs.at(-1).done(pdf()); await st.s.turns(8);
            assert.equal(saved.length, 1, 'REGRESSION: saved from a screen left');
            if (st.visible((n) => n.type === 'button').length) { st.tab('Configurator'); await st.s.turns(); }
        }
    } finally { document.createElement = make; [URL.createObjectURL, URL.revokeObjectURL] = urls; }
});

test('QE29 no margin anywhere on the tab, and one figure for a quote\'s discount: by the money given away, in the same words on every screen', async () => {
    // 10% on the line and 10% on the deal: 19% of the list price given away. The plain average said 10.
    const q = quote('q1', { dealDiscount: 10, lineItems: [line({ discountPct: 10 })] });
    const st = await open({ quotes: [q, quote('qb', { opportunityId: 'dB', status: 'Pending Approval', dealDiscount: 10, lineItems: [line({ discountPct: 10 })] })] });
    assert.match(st.text(), /19 % off list/);
    // The Price Book's own average is a product's, over the quotes that hold it: it keeps its name.
    for (const [go, words] of [[() => st.s.press(st.row('Acme')), /margin|avg|average/i], [() => st.press('Customer preview'), /margin|avg|average/i], [() => st.tab('Price Book'), /margin/i], [() => st.tab('Approvals'), /margin|avg disc|average discount/i]]) {
        go(); await st.s.turns();
        assert.ok(!words.test(st.text()), st.text().slice(0, 800));
    }
    assert.match(st.text(), /19 % discount/);
    assert.match(st.text(), /Reason: Discount 19% — exceeds/);
    const ed = await editing({ quotes: [q] }, 'Acme', null);
    assert.match(ed.text(), /19 % discount\./, 'the panel');
    assert.match(ed.text(), /— 19 % discount/, 'the editor');
});

test('QE30 "Create one" opens the templates, the org\'s default first and tagged, with each quantity and what the price book no longer holds; one for managers is not a rep\'s', async () => {
    const quoteTemplates = [{ id: 't1', name: 'Plain', productIds: ['p1'] }, { id: 't2', name: 'House', productIds: ['p2', 'gone', 'p1'], lineTerms: { p2: { quantity: 3, discountPct: 5 } }, isDefault: true }, { id: 't3', name: 'Bosses', productIds: ['p1'], visibleTo: 'Managers only' }];
    const at = async (role) => {
        const st = await open({ role, quotes: [], settings: { quoteTemplates }, on: (m, p, b) => (m === 'POST' ? json(200, { quote: { ...quote('qn'), ...b } }) : undefined) });
        st.q.setQuotesDeepLinkOppId('dA'); await st.s.turns();
        const create = st.visible((n) => n.type === 'button' && /^Create one/.test(st.s.textOf(n)));
        assert.equal(create.length, 1);
        st.s.press(create[0]); await st.s.turns();
        assert.deepEqual(st.sent(), [], 'REGRESSION: a blank quote made, the templates never offered');
        return st;
    };
    const st = await at('User');
    const said = st.text();
    assert.ok(said.indexOf('House') > 0 && said.indexOf('House') < said.indexOf('Plain'), 'the default first');
    assert.match(said, /House Default/);
    assert.ok(!/Plain Default/.test(said) && !said.includes('Bosses'));
    assert.match(said, /Setup × 3/);
    assert.ok(!/Seat × /.test(said));
    assert.match(said, /1 product is no longer in the price book/);
    st.s.press(st.visible((n) => n.type === 'div' && n.props.onClick && st.s.textOf(n).startsWith('House')).at(-1)); st.press('Create quote →'); await st.s.turns(8);
    assert.deepEqual(st.sent()[0].body.lineItems.map((l) => [l.productId, l.quantity, l.discountPct]), [['p2', 3, 5], ['p1', 1, 0]]);
    assert.ok((await at('Admin')).text().includes('Bosses'));
});

test('QE31 an emptied price is none, never 0; a line held with no price takes the book\'s, which nobody typed: closing asks nothing, a Save sends it', async () => {
    const answer = (m, p, b) => (m === 'PUT' ? json(200, { quote: { ...quote('q1'), ...b, stamp: 'n' } }) : undefined);
    const own = await editing({ quotes: [quote('q1', { lineItems: [line({ productId: 'p3', productName: 'Work', customPrice: true, listPrice: 40 })] })], on: answer }, 'Acme', null);
    own.s.type(own.price()[0], '');
    assert.equal(own.price()[0].props.value, '', 'REGRESSION: a 0 put in the box emptied');
    own.press('Save quote'); await own.s.turns(8);
    assert.equal(own.sent()[0].body.lineItems[0].listPrice, '');
    const held = quote('q1', { lineItems: [line({ listPrice: null })] });
    const st = await editing({ quotes: [held], on: answer }, 'Acme', null);
    assert.equal(st.typed.current, false, 'REGRESSION: a change nobody typed asked about');
    st.press('Save quote'); await st.s.turns(8);
    assert.equal(Number(st.sent()[0]?.body.lineItems[0].listPrice), 100);
    assert.deepEqual(st.confirms, []);
});

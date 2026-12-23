// tests/quote-templates.test.mjs
//
// The Start-quote picker shows only templates that can start a quote (state
// §0.142; Jeff: "It looks to me like all the templates are fake place holders
// … remove the fake ones and just add a place holder … and have that go away
// if actual templates are available"). Before: four hard-coded cards with
// invented win rates, and the parent ignored the pick — every card made the
// same blank quote. The pure helper is RUN here; the tab is a source scan
// (§18b23).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    usableQuoteTemplates, templateLineItems, NO_TEMPLATES_NOTE, templateLineView, templateLinesStored, templatesRefused, templateOffered, VISIBLE_TO,
    defaultTemplateId, ownTemplates, templatesToStore, hasNewTemplate, copyOf,
} from '../src/utils/quoteTemplates.js';
import { load } from './gates/engine.mjs';   // the settings endpoint with its database faked: nothing reaches a database or the network

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

const products = [
    { id: 'p1', name: 'SchedulePro Enterprise Edition', category: 'platform', productType: 'recurring', listPrice: 12000, unit: 'year' },
    { id: 'p2', name: 'Shiftboard Enterprise', category: 'modules', type: 'one_time', price: 300, unit: 'flat', taxable: false },
    { id: 'p3', name: 'Onboarding', category: 'services', customPrice: true, taxable: true },
];

test('usableQuoteTemplates: only a saved template with product ids that resolve in the catalog can start a quote; the library’s illustrative defaults never qualify', () => {
    assert.deepEqual(usableQuoteTemplates(undefined, products), []);
    assert.deepEqual(usableQuoteTemplates([], products), []);
    // the Settings panel's defaults: a name, a description, invented usage — no products
    const defaults = [
        { id: 'tpl1', name: 'SMB Starter — Annual', desc: 'Core + Pipeline…', usedTimes: 47, lastUsed: '3 days ago', avgWinRate: 0.48, createdByName: 'Bea Chen' },
        { id: 'tpl2', name: 'Growth Package', desc: '…', usedTimes: 28, avgWinRate: 0.44 },
    ];
    assert.deepEqual(usableQuoteTemplates(defaults, products, 'Admin'), [], 'metadata-only templates are not offered');
    const real = usableQuoteTemplates([
        { id: 'tplA', name: 'Enterprise bundle', desc: 'Platform + module', productIds: ['p1', 'p2', 'p2', 'gone', 7] },
        { id: 'tplB', name: 'Nothing resolves', productIds: ['gone'] },
        { id: 'tplC', name: '', productIds: ['p1'] },
        { id: 'tplD', name: 'Services only', productIds: ['p3'] },
        null, 'x',
    ], products, 'User');
    assert.deepEqual(real, [
        { id: 'tplA', name: 'Enterprise bundle', desc: 'Platform + module', isDefault: false, productIds: ['p1', 'p2'], lineTerms: { p1: { quantity: 1, discountPct: 0 }, p2: { quantity: 1, discountPct: 0 } }, missing: 1,
            products: [{ id: 'p1', name: 'SchedulePro Enterprise Edition', quantity: 1, discountPct: 0 }, { id: 'p2', name: 'Shiftboard Enterprise', quantity: 1, discountPct: 0 }] },
        { id: 'tplD', name: 'Services only', desc: '', isDefault: false, productIds: ['p3'], lineTerms: { p3: { quantity: 1, discountPct: 0 } }, missing: 0, products: [{ id: 'p3', name: 'Onboarding', quantity: 1, discountPct: 0 }] },
    ], 'unknown ids dropped, duplicates collapsed, a template with nothing left or no name not offered');
    assert.deepEqual(usableQuoteTemplates(real, [], 'User'), [], 'no catalog, no template');
});

test('templateLineItems: the configurator’s own line-item shape, one per resolved product, quantity 1 and no discount where it holds none, a custom price left blank, the product’s Taxable copied (none: taxable — state §0.241)', () => {
    const items = templateLineItems({ productIds: ['p1', 'p3', 'gone', 'p2'] }, products);   // no _key since §0.441: the editor's own
    assert.deepEqual(items, [
        { productId: 'p1', productName: 'SchedulePro Enterprise Edition', productType: 'recurring', unit: 'year', listPrice: 12000, quantity: 1, discountPct: 0, customPrice: false, taxable: true },
        { productId: 'p3', productName: 'Onboarding', productType: '', unit: 'flat', listPrice: '', quantity: 1, discountPct: 0, customPrice: true, taxable: true },
        { productId: 'p2', productName: 'Shiftboard Enterprise', productType: 'one-time', unit: 'flat', listPrice: 300, quantity: 1, discountPct: 0, customPrice: false, taxable: false },
    ]);
    assert.deepEqual(templateLineItems(null, products), []);
    // One the book holds at 0 is the rep's to price: a 0 nobody typed went to the customer (state §0.442).
    assert.deepEqual(['0.00', null, '12.50'].map((listPrice) => templateLineItems({ productIds: ['z'] }, [{ id: 'z', name: 'Z', listPrice }])[0].listPrice), ['', '', 12.5]);
    assert.deepEqual(templateLineItems({ productIds: ['p1'] }, undefined), []);
    assert.match(NO_TEMPLATES_NOTE, /Settings → Quoting → Quote templates/);
    // The template's own figures since §0.442; the price, the name and Taxable stay the book's; an inactive product starts no line.
    const t = { productIds: ['p1', 'p2'], lineTerms: { p1: { quantity: '2.5', discountPct: 10, listPrice: 1, productName: 'x' }, p9: { quantity: 9 } } };
    assert.deepEqual(templateLineItems(t, [products[0], { ...products[1], active: false }]), [
        { productId: 'p1', productName: 'SchedulePro Enterprise Edition', productType: 'recurring', unit: 'year', listPrice: 12000, quantity: 2.5, discountPct: 10, customPrice: false, taxable: true },
    ]);
});

// ── What a template holds (state §0.442) ─────────────────────────────────────

test('QT1 a template\'s lines: one a product, in its order, 1 and 0 where it stores none, text figures as numbers — and stored back as they read', () => {
    const t = { productIds: ['a', 'b', 'a', 7, ''], lineTerms: { a: { quantity: '3', discountPct: '12.5' }, b: { quantity: '' }, c: { quantity: 4 } } };
    const lines = [{ productId: 'a', quantity: 3, discountPct: 12.5 }, { productId: 'b', quantity: 1, discountPct: 0 }];
    assert.deepEqual(templateLineView(t), lines);
    assert.deepEqual(templateLineView({ productIds: ['toString'] }), [{ productId: 'toString', quantity: 1, discountPct: 0 }], 'a name of the object\'s own is no stored figure');
    assert.deepEqual(templateLinesStored(lines), { productIds: ['a', 'b'], lineTerms: { a: { quantity: 3, discountPct: 12.5 }, b: { quantity: 1, discountPct: 0 } } });
    for (const none of [null, undefined, {}, { productIds: 'a' }]) assert.deepEqual(templateLineView(none), []);
});

test('QT2 a quantity or a discount no quote takes is refused by the quote\'s own rules, naming the template and the line; one the stored template of that id holds is never asked again', () => {
    const t = (id, quantity, discountPct) => ({ id, name: 'Growth', productIds: ['a', 'b'], lineTerms: { b: { quantity, discountPct } } });
    const QTY = 'Quote template "Growth": Line 2: quantity must be a number above 0, to two places, up to 999,999.99.';
    for (const bad of [0, -1, 'x', 1.234, 1000000]) assert.equal(templatesRefused([t('1', bad, 0)], []), QTY, String(bad));
    for (const bad of [-1, 101, 'x']) assert.equal(templatesRefused([t('1', 1, bad)], []), 'Quote template "Growth": Line 2: discount must be a number from 0 to 100.', String(bad));
    assert.equal(templatesRefused([t('1', 2.5, 100), null, 'x', {}], null), null);
    assert.equal(templatesRefused([t('1', 0, 0)], [t('1', 0, 0)]), null, 'held');
    assert.equal(templatesRefused([t('2', 0, 0)], [t('1', 0, 0)]), QTY, 'REGRESSION: another template\'s stored figure let a new one by');
});

test('QT3 "Visible to" is true: each choice names the roles it is offered to; a stored "My team only", which no template can hold, is an Admin\'s and a Manager\'s', () => {
    const roles = ['Admin', 'Manager', 'User', 'Dispatcher', 'Technician', 'ReadOnly', undefined];
    const to = (visibleTo) => roles.filter((r) => templateOffered({ visibleTo }, r)).join();
    assert.deepEqual([...VISIBLE_TO], ['Everyone in Sales', 'Managers only', 'Admins only']);
    assert.deepEqual([to('Everyone in Sales'), to(undefined), to(''), to('Managers only'), to('Admins only'), to('My team only')],
        ['Admin,Manager,User', 'Admin,Manager,User', 'Admin,Manager,User', 'Admin,Manager', 'Admin', 'Admin,Manager']);
    const list = [{ id: 'a', name: 'A', productIds: ['p1'], visibleTo: 'Admins only' }, { id: 'b', name: 'B', productIds: ['p1'] }];
    assert.deepEqual(usableQuoteTemplates(list, products, 'User').map((t) => t.id), ['b'], 'REGRESSION: a rep is offered an Admin\'s template');
    assert.deepEqual(usableQuoteTemplates(list, products, 'Admin').map((t) => t.id), ['a', 'b']);
    assert.deepEqual(usableQuoteTemplates(list, products), [], 'nobody\'s role, nothing');
});

test('QT4 the default is offered first; one template holds it, the first where an older copy left two', () => {
    const list = ['a', 'b', 'c'].map((id, i) => ({ id, name: id, productIds: ['p1'], isDefault: i > 0 }));
    assert.equal(defaultTemplateId(list), 'b');
    assert.equal(defaultTemplateId([{ id: 'a' }, null]), null);
    assert.deepEqual(usableQuoteTemplates(list, products, 'User').map((t) => [t.id, t.isDefault]), [['b', true], ['a', false], ['c', false]]);
    assert.deepEqual(templatesToStore(list, list).map((t) => t.isDefault), [false, true, false]);
});

test('QT5 the four templates the page invented are nobody\'s — until one is renamed or given a product; a copy is a new template with no maker, never the default', () => {
    const four = [['tpl1', 'SMB Starter — Annual'], ['tpl2', 'Growth Package'], ['tpl3', 'Enterprise — Multi-year'], ['tpl4', 'Quick trial → paid']].map(([id, name]) => ({ id, name, usedTimes: 47 }));
    assert.deepEqual(ownTemplates(four), []);
    const own = [{ ...four[0], name: 'Ours' }, { ...four[1], productIds: ['p1'] }, { id: 'x', name: 'Growth Package' }];
    assert.deepEqual(ownTemplates([...four, ...own, null]), own);
    assert.deepEqual(ownTemplates(null), []);
    const made = copyOf({ id: 'a', name: 'A', desc: 'd', isDefault: true, createdById: 'usr_1', productIds: ['p1'], lineTerms: { p1: { quantity: 2, discountPct: 0 } } }, { id: 'b', name: 'Copy of A' });
    assert.deepEqual([made.id, made.name, made.desc, made.createdById, made.isDefault === true, templateLineView(made)], ['b', 'Copy of A', 'd', undefined, false, [{ productId: 'p1', quantity: 2, discountPct: 0 }]]);
});

const G = globalThis.__gates;
const settingsPut = await load('settings');
const put = async (body, extra = {}) => {
    G.ops = []; G.auth = { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null };
    G.rows = { settings: [{ orgId: 'org_a', extra }], users: [{ id: 'usr_me', name: 'Me' }], products: [{ id: 'p1' }] };
    const res = await settingsPut({ httpMethod: 'PUT', headers: {}, queryStringParameters: {}, path: '/.netlify/functions/settings', body: JSON.stringify(body) }, {});
    return { status: res.statusCode, body: JSON.parse(res.body), wrote: G.ops.some((o) => ['insert', 'update', 'batch', 'execute'].includes(o.kind)) };
};

test('QT6 the server says who made a template: a new one is the caller\'s by id whatever the body says, a stored one keeps its own; what no template holds goes; the save answers them as stored', async () => {
    assert.equal(hasNewTemplate([{ id: 'a' }], [{ id: 'a' }]), false);
    const stored = { quoteTemplates: [{ id: 'a', name: 'A', createdById: 'usr_old' }, { id: 'b', name: 'B' }] };
    const sent = [{ id: 'a', name: 'A2', createdById: 'usr_forged' }, { id: 'b', name: 'B', createdById: 'usr_forged' },
        { id: 'c', name: 'C', createdById: 'usr_forged', createdByName: 'Bea Chen', usedTimes: 47, lastUsed: '3 days ago', avgWinRate: 0.5, status: 'draft', isDefault: true, productIds: ['p1'], lineTerms: { p1: { quantity: '2', price: 1 }, gone: { quantity: 3 } } }];
    const r = await put({ quoteTemplates: sent }, stored);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.quoteTemplates, [{ id: 'a', name: 'A2', createdById: 'usr_old' }, { id: 'b', name: 'B' },
        { id: 'c', name: 'C', isDefault: true, productIds: ['p1'], lineTerms: { p1: { quantity: 2, discountPct: 0 } }, createdById: 'usr_me' }], 'REGRESSION: a body named a template\'s maker');
    const plain = await put({ quoteDefaults: { taxRate: 5 } }, stored);
    assert.deepEqual([plain.status, 'quoteTemplates' in plain.body], [200, false], 'a save that names no template answers none');
});

test('QT7 the server refuses a template figure and default terms no quote takes, in words, nothing written; the ones it holds are never asked again', async () => {
    const t = [{ id: 'a', name: 'Growth', productIds: ['p1'], lineTerms: { p1: { quantity: 0, discountPct: 0 } } }];
    const bad = await put({ quoteTemplates: t }, {});
    assert.deepEqual([bad.status, bad.body.field, bad.wrote], [400, 'quoteTemplates', false]);
    assert.match(bad.body.error, /^Quote template "Growth": Line 1: quantity must be/);
    assert.equal((await put({ quoteTemplates: t }, { quoteTemplates: t })).status, 200, 'held');
    const terms = await put({ quoteDefaults: { paymentTerms: 'Net 7' } }, {});
    assert.deepEqual([terms.status, terms.body.field, terms.wrote], [400, 'quoteDefaults', false]);
    assert.match(terms.body.error, /"Net 7" is not on the list/);
    assert.equal((await put({ quoteDefaults: { paymentTerms: 'Net 7', taxRate: 5 } }, { quoteDefaults: { paymentTerms: 'Net 7' } })).status, 200, 'held');
});

test('QuotesTab: money is set in the app’s face — no dollar amount in monospace; quote numbers and SKUs may stay monospace (Jeff, 15 Sep: "make the dollar amounts be the same font as the text in the rest of the app")', () => {
    const lines = read('src/Tabs/QuotesTab.jsx').split(/\r?\n/);
    // A line renders money when it prints a formatted amount or a totals row's
    // value. Its style is on that line or the one above it (the Catalog's list
    // price is a two-line element) — the harness proved a one-line read blind.
    const money = lines.map((l, i) => [i + 1, (lines[i - 1] || '') + '\n' + l]).filter(([, ctx]) => /\{fmtFull\(|\{fmtMoney\(|\{fmt\(|\{r\.v\}|\{r\.value\}|\{li\.(?:list|price|total)\}|toLocaleString\(\)\}/.test(ctx.split('\n')[1]));
    assert.ok(money.length >= 22, `expected the money sites, found ${money.length}`);
    for (const [n, ctx] of money) assert.ok(!/monospace/.test(ctx), `QuotesTab.jsx:${n} sets money in monospace: ${ctx.trim().slice(0, 160)}`);
    // Twenty-two lines print money, the preview's cells and its shared totals rows among them since §0.442 (stat-card literals and the print template
    // among them, which carry no style of their own); the six the batch moved
    // off monospace name the face explicitly.
    assert.ok(money.filter(([, ctx]) => ctx.includes('fontFamily: T.sans')).length >= 18, 'the six moved money sites name the app face explicitly');
    assert.ok(lines.some(l => l.includes('{quote.quoteNumber}') && l.includes('monospace')), 'an identifier (the quote number) keeps the monospace face');
});

// The §0.148 PriceBookDetail money-face test is gone with the file (§0.149): the
// Settings panel edited a demo list nothing read; the price book is Quotes → Price Book.

test('QuotesTab: the builder’s notes reach the customer on every surface — the preview, the print fallback (escaped), and the PDF function already had them; Edit in builder is a sand bar (Jeff, 16 Sep)', () => {
    const s = read('src/Tabs/QuotesTab.jsx');
    assert.ok(s.includes("{quote.notes?.trim() && (") && s.includes(">{quote.notes.trim()}</div>"), 'the customer preview prints the notes');
    assert.ok(s.includes("import { esc } from '../utils/customerNotifications';"), 'the print fallback escapes what it interpolates');
    assert.ok(s.includes("${activeQuote.notes?.trim() ? `<h3") && s.includes("${esc(activeQuote.notes.trim())}</p>` : ''}"), 'the print fallback carries the notes, escaped');
    assert.ok(s.includes("${activeQuote.paymentTerms ? `<p>Payment terms: ${esc(activeQuote.paymentTerms)}</p>` : ''}"), 'and the payment terms');
    const pdf = read('netlify/functions/_quotePdf.mjs');   // the PDF's layout since §0.235
    assert.ok(pdf.includes("const notesText = (quote.notes && quote.notes.trim()) ? quote.notes"), 'the PDF function renders the quote’s notes');
    assert.ok(s.includes("<button onClick={onEdit} style={{ marginTop: 10, width: '100%', background: T.gold, border: `1px solid ${T.goldInk}`"), 'Edit in builder is the sand bar, not a hairline');
});

test('QuotesTab: the picker lists the org’s usable templates or ONE placeholder, never the four invented cards; the pick seeds the quote', () => {
    const s = code(read('src/Tabs/QuotesTab.jsx'));
    assert.ok(s.includes("import { usableQuoteTemplates, templateLineItems, NO_TEMPLATES_NOTE } from '../utils/quoteTemplates';"));
    for (const fake of ["'SMB Starter'", "'Growth Package'", "'Trial → Paid'", 'winRate: 0.', 'avg win rate']) assert.ok(!s.includes(fake), `the invented card ${fake} is gone`);
    assert.ok(s.includes('const TemplatePickerModal = ({ opp, templates, onPick, onClose }) => {'), 'the picker is handed the usable templates — it invents none');
    assert.ok(s.includes('{templates.length === 0 && (') && s.includes('{NO_TEMPLATES_NOTE}'), 'no usable template: the one placeholder, in words');
    assert.ok(s.includes("templates={usableQuoteTemplates(settings?.quoteTemplates, products, userRole)}"), 'the org’s saved library, filtered to what can start a quote');
    assert.ok(s.includes("onPick={(pick) => { setTplOpp(null); askNewQuote(tplOpp.id, pick === 'blank' ? null : pick); }}"), 'the pick is honoured');   // askNewQuote since §0.441: asked first over typed lines
    assert.ok(s.includes('const askNewQuote = (oppId, template = null) => leavingEditor(() => handleNewQuoteForOpp(oppId, template));'));
    assert.ok(s.includes('const handleNewQuoteForOpp = async (oppId, template = null) => {') && s.includes('lineItems: template ? templateLineItems(template, products) : [],'), 'a picked template seeds the line items; scratch is blank');
});

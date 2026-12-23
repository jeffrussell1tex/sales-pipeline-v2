// tests/quote-template-panel.test.mjs — Settings → Quote templates & branding, and Company profile's preview of a quote, mounted
// and pressed (state §0.442, guide §18b255).
//
// The page drew four templates it had invented, with win rates and an author, and stored them as the org's own with any save;
// no template could hold a product, so none could start a quote. Here: what is drawn is the org's, a template's products are
// picked and typed in its window, and a Save sends only what changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { REV_KEYS } from '../src/utils/settingsRevs.js';
import { bundleOf, mount, page, CLERK } from './helpers/mounted.mjs';

const tokens = (v) => Object.fromEntries([...REV_KEYS].map((k) => [k, v]));
let built = null;
const app = () => (built ??= bundleOf(`export { QuoteTemplatesDetail } from './src/Tabs/settings/quoting/QuoteTemplatesDetail.jsx';
    export { CompanyProfileDetail } from './src/Tabs/settings/company/CompanyProfileDetail.jsx';
    export { ApprovalTiersDetail } from './src/Tabs/settings/quoting/ApprovalTiersDetail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));

const PRODUCTS = [{ id: 'p1', name: 'Core', category: 'Platform', sku: 'CR-1', listPrice: '1200', unit: 'month', active: true }, { id: 'p2', name: 'Support', listPrice: '80', active: true },
    { id: 'p3', name: 'Onsite visit', customPrice: true, listPrice: '0', active: true }, { id: 'p4', name: 'Old module', listPrice: '5', active: false }];
const READ = { read: true };
const LOADS = { products: READ, users: READ };
const TPL = { id: 'tplA', name: 'Growth', desc: 'For growth deals', visibleTo: 'Everyone in Sales', productIds: ['p1', 'p2'], lineTerms: { p1: { quantity: 3, discountPct: 10 }, p2: { quantity: 1, discountPct: 0 } } };

const open = (panel, { stored = {}, products = PRODUCTS, loads = LOADS } = {}) => {
    const on = page(), B = app(), noop = () => {};
    globalThis.Node ??= class Node {};
    globalThis.window.__getClerkToken = async () => 't';
    B.setRequestOrg('org_a');
    const st = { puts: [], dirty: false, typed: { current: false }, saveRef: { current: null }, confirms: [], thrown: [], on };
    globalThis.fetch = (url, { method = 'GET', body } = {}) => {
        const answer = (status, b) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b), clone() { return this; } });
        if (method !== 'PUT') return Promise.resolve(answer(200, {}));
        const sent = JSON.parse(body);
        st.puts.push(sent);
        return Promise.resolve(answer(...(st.says?.(sent) || [200, { success: true, revs: tokens('r1') }])));
    };
    const App = () => {
        const [settings, setSettings] = B.useState(() => ({ users: [], teams: [], revs: tokens('r0'), ...stored }));
        st.settings = settings;
        const ctx = { settings, setSettings, products, loads, userRole: 'Admin', activeOrgId: 'org_a', registerLayer: noop, unregisterLayer: noop, localLayerBlocked: () => false, escapeBlocked: () => false,
            settingsTypedRef: st.typed, showConfirm: (words, run) => st.confirms.push({ words, run }) };
        return createElement(B.AppProvider, { value: ctx }, createElement(B[panel], { settings, setSettings, onBack: noop, setSettingsDirty: (v) => { st.dirty = v; }, settingsSaveRef: st.saveRef }));
    };
    const s = st.s = mount(() => createElement(App), { nodeOf: () => ({ offsetWidth: 200, offsetHeight: 200, contains: () => true, focus() {}, getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) }) });
    st.save = async () => { const out = s.button('Save changes').props.onClick(); if (out?.then) await out.then(null, (e) => st.thrown.push(e.message)); await s.turns(8); };
    return st;
};
const panel = (o) => open('QuoteTemplatesDetail', o);
const sends = (put) => { const { ifRevs: _tokens, ...body } = put; return body; };
const press = (s, words, i = 0) => { const b = s.all((n) => n.type === 'button' && s.textOf(n) === words)[i]; assert.ok(b, `a button ${words}`); s.press(b); };
// A card by its name, and its menu's item; the window by its label.
const card = (s, name) => s.one((n) => typeof n.props.onMouseLeave === 'function' && typeof n.props.onClick === 'function' && s.all((x) => s.textOf(x) === name, [n]).length > 0, name);
const menu = (s, name, item) => {
    card(s, name).props.onMouseEnter(); s.settle();
    s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯', [card(s, name)])[0]);
    s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n) === item, [card(s, name)]).at(-1));
};
const win = (s) => s.all((n) => n.props.role === 'dialog' && n.props['aria-label'] === 'Edit quote template')[0];
const field = (s, id) => s.one((n) => n.props.id === id, id);
const optionsOf = (s, sel) => s.all((n) => n.type === 'option', [sel]).map((o) => [s.textOf(o), !!o.props.disabled]);

test('QP1 an org that saved no template sees none — not the four invented ones, their authors, their win rates or their uses; a stored copy of them neither', () => {
    for (const quoteTemplates of [undefined, [], [{ id: 'tpl1', name: 'SMB Starter — Annual', createdByName: 'Bea Chen', usedTimes: 47, lastUsed: '3 days ago', avgWinRate: 0.48 }]]) {
        const text = panel({ stored: { quoteTemplates } }).s.text();
        assert.ok(text.includes('No quote templates yet. A template starts a quote with its products, quantities and discounts.'), 'said');
        for (const gone of ['SMB Starter', 'Growth Package', 'Bea Chen', 'win rate', 'uses', 'Import']) assert.ok(!text.includes(gone), `REGRESSION: ${gone}`);
    }
});

test('QP2 a card says what its template holds, who is offered it and who made it — by the member\'s name now, and nothing where no member is known', () => {
    const quoteTemplates = [{ ...TPL, createdById: 'usr_1', createdByName: 'Bea Chen' }, { id: 'tplB', name: 'Bare', createdById: 'usr_gone' }, { id: 'tplC', name: 'Mixed', isDefault: true, visibleTo: 'Admins only', productIds: ['p3', 'p4', 'p9'] },
        { id: 'tplD', name: 'Marked too', isDefault: true }];   // an older copy could hold the mark
    const users = [{ id: 'usr_1', name: 'Karen Now', role: 'User' }];
    const { s } = panel({ stored: { quoteTemplates, users } }), text = s.text();
    assert.ok(text.includes('2 products Core × 3 · Support'), text);
    assert.ok(text.includes('Created by Karen Now') && !text.includes('Bea Chen') && text.split('Created by').length === 2, 'REGRESSION: a maker the page does not know was named');
    assert.ok(text.includes('No products yet — not offered when a quote is started'));
    assert.ok(text.includes('3 products Onsite visit · Old module · A product no longer in the price book 2 no longer in the price book') && text.includes('Admins only'), text);
    // The badge is the flag's, on one card.
    const badge = () => s.all((n) => s.textOf(n) === 'Default').length > 0;
    assert.ok(badge(), 'the default is marked');
    assert.ok(!s.textOf(card(s, 'Growth')).includes('Default') && s.textOf(card(s, 'Mixed')).includes('Default') && !s.textOf(card(s, 'Marked too')).includes('Default'), 'one card alone');
    // A team not read names no one; a price book not read says so, never "no longer in the price book".
    const unread = panel({ stored: { quoteTemplates, users }, products: [], loads: {} }).s.text();
    assert.ok(!unread.includes('Created by') && unread.includes('Loading') && !unread.includes('no longer in the price book'), `REGRESSION: a list that was not read was read as none: ${unread}`);
});

test('QP3 the thumbnail is the template\'s own first three lines and total; one with none is marked an example, and names no customer', () => {
    const quoteTemplates = [{ ...TPL, productIds: ['p1', 'p2'] }];
    let text = panel({ stored: { quoteTemplates } }).s.text();
    assert.ok(text.includes('Core 3 $3,240.00') && text.includes('Total $3,320.00') && !text.includes('Example'), `3 × 1,200 less 10%: ${text}`);
    text = panel({ stored: { quoteTemplates: [{ id: 'x', name: 'Bare' }] } }).s.text();
    assert.ok(text.includes('Example') && text.includes('Your customer') && text.includes('Your payment terms') && !/Mountain View|Helena|Net-30/.test(text), text);
    text = panel({ stored: { quoteTemplates: [{ id: 'y', name: 'Open', productIds: ['p3', 'p1'] }] } }).s.text();
    assert.ok(text.includes('Total —'), 'REGRESSION: a total over a line priced on the quote');
    const many = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: `Item ${id}`, listPrice: '10', active: true }));
    text = panel({ stored: { quoteTemplates: [{ id: 'z', name: 'Many', productIds: many.map((p) => p.id) }] }, products: many }).s.text();
    assert.ok(text.includes('+ 2 more') && text.includes('Total $50.00'), text);
});

test('QP4 a template\'s window: products searched in the price book, quantities and discounts typed, one removed; Done edits the draft, and the page\'s Save sends the templates alone', async () => {
    const st = panel({ stored: { quoteTemplates: [TPL], quoteDefaults: { taxRate: 8 } } }), { s } = st;
    menu(s, 'Growth', '✎ Edit template');
    assert.ok(win(s), 'REGRESSION: a template has no editor');
    assert.deepEqual([field(s, 'qt-name').props.value, field(s, 'qt-desc').props.value, s.labelled('Quantity of Core').props.value, s.labelled('Discount % on Core').props.value], ['Growth', 'For growth deals', '3', '10']);
    assert.equal(st.typed.current, false, 'an open window is no question');
    s.type(s.labelled('Quantity of Core'), '5');
    assert.equal(st.typed.current, true, 'REGRESSION: the leave guard is not told of a typed window');
    s.press(s.labelled('Remove Support'));
    // The search: the products not on it, the inactive one never.
    s.labelled('Add a product').props.onFocus(); s.settle();
    const rows = () => s.all((n) => n.props.role === 'option').map((n) => s.textOf(n));
    assert.deepEqual(rows().sort(), ['Onsite visit Priced on the quote', 'Support $80.00']);
    s.type(s.labelled('Add a product'), 'visit');
    assert.deepEqual(rows(), ['Onsite visit Priced on the quote']);
    s.press(s.all((n) => n.props.role === 'option')[0]);
    s.type(s.labelled('Discount % on Onsite visit'), '5');
    s.type(field(s, 'qt-desc'), 'New words');
    s.type(s.one((n) => n.type === 'select' && n.props['aria-label'] === 'Visible to'), 'Managers only');
    press(s, 'Done');
    assert.deepEqual([!!win(s), st.typed.current, st.dirty, st.puts.length], [false, false, true, 0], 'in the draft, sent by no press of its own');
    const kept = { ...TPL, desc: 'New words', visibleTo: 'Managers only', productIds: ['p1', 'p3'], lineTerms: { p1: { quantity: 5, discountPct: 10 }, p3: { quantity: 1, discountPct: 5 } } };
    // The answer's list is the page's: who made each is the server's.
    st.says = (b) => [200, { success: true, revs: tokens('r1'), quoteTemplates: b.quoteTemplates.map((t) => ({ ...t, createdById: 'usr_srv' })) }];
    await st.save();
    assert.deepEqual(st.puts.map(sends), [{ quoteTemplates: [kept] }], 'REGRESSION: a Save sent what nobody changed');
    assert.deepEqual([st.dirty, st.settings.quoteTemplates], [false, [{ ...kept, createdById: 'usr_srv' }]]);
    st.says = null;
    s.type(field(s, 'qd-terms'), 'Net 45');
    await st.save();
    assert.deepEqual(sends(st.puts[1]), { quoteDefaults: { taxRate: 8, paymentTerms: 'Net 45' } }, 'REGRESSION: the page kept its own copy over the templates as stored');
});

test('QP5 the window refuses a blank name and a figure no quote takes, in words; closing over typed work asks; an untouched Done changes nothing', async () => {
    const st = panel({ stored: { quoteTemplates: [TPL] } }), { s } = st;
    menu(s, 'Growth', '✎ Edit template');
    press(s, 'Done');
    assert.deepEqual([!!win(s), st.dirty], [false, false], 'nothing touched, nothing unsaved');
    menu(s, 'Growth', '✎ Edit template');
    s.type(field(s, 'qt-name'), '  '); press(s, 'Done');
    assert.equal(s.textOf(s.one((n) => n.props.role === 'alert')), 'Give the template a name.');
    s.type(field(s, 'qt-name'), 'Growth'); s.type(s.labelled('Discount % on Core'), '150'); press(s, 'Done');
    assert.match(s.textOf(s.one((n) => n.props.role === 'alert')), /^Quote template "Growth": Line 1: discount must be a number from 0 to 100/);
    s.press(s.labelled('Close'));
    assert.deepEqual([!!win(s), st.confirms.length], [true, 1], 'REGRESSION: typed work was dropped unasked');
    st.confirms[0].run(); s.settle();
    assert.deepEqual([!!win(s), st.dirty, st.typed.current], [false, false, false]);
});

test('QP6 a product the book holds no more is drawn, by its name where it is inactive, and kept until removed; a price book not read shows no lines and offers none', () => {
    const quoteTemplates = [{ id: 'tplC', name: 'Mixed', visibleTo: 'My team only', productIds: ['p4', 'p9'] }];
    const { s } = panel({ stored: { quoteTemplates } });
    menu(s, 'Mixed', '✎ Edit template');
    const text = s.textOf(win(s));
    assert.ok(text.includes('Old module') && text.includes('Inactive in the price book — left off new quotes') && text.includes('A product no longer in the price book') && !text.includes('p9'), text);
    // "My team only" is offered no more; the stored one stays, seen and not picked anew.
    assert.deepEqual(optionsOf(s, s.one((n) => n.type === 'select' && n.props['aria-label'] === 'Visible to')), [['My team only (Admins and Managers see it)', true], ['Everyone in Sales', false], ['Managers only', false], ['Admins only', false]]);
    const un = panel({ stored: { quoteTemplates }, products: [], loads: { ...LOADS, products: { error: 'It broke.' } } }).s;
    menu(un, 'Mixed', '✎ Edit template');
    assert.ok(/could not be loaded|Loading/.test(un.textOf(win(un))) && !un.textOf(win(un)).includes('no longer in the price book') && !un.all((n) => n.props['aria-label'] === 'Add a product').length, un.textOf(win(un)));
});

test('QP7 a card\'s menu: a copy is a new template with its lines and no maker, the default is one card\'s and can be cleared, and the last template can be deleted', async () => {
    const st = panel({ stored: { quoteTemplates: [{ ...TPL, isDefault: true, createdById: 'usr_1' }, { id: 'tplB', name: 'Other', productIds: ['p2'] }] } }), { s } = st;
    menu(s, 'Growth', '⊕ Duplicate');
    menu(s, 'Other', '◈ Set as default');
    await st.save();
    const [a, b, c] = st.puts[0].quoteTemplates;
    assert.deepEqual([a.isDefault, b.isDefault, c.name, c.isDefault === true, c.createdById, c.lineTerms], [false, true, 'Copy of Growth', false, undefined, TPL.lineTerms]);
    assert.ok(/^tpl_[0-9a-f-]{36}$/.test(c.id), 'an id of its own');
    menu(s, 'Other', 'Clear default');
    for (const name of ['Copy of Growth', 'Other', 'Growth']) menu(s, name, 'Delete');
    assert.ok(s.text().includes('No quote templates yet.'), 'REGRESSION: the last template cannot be deleted');
    await st.save();
    assert.deepEqual(sends(st.puts[1]), { quoteTemplates: [] });
});

test('QP8 a new template: blank or a copy, nothing else; made in the draft, and its window opens for its products', async () => {
    const st = panel({ stored: { quoteTemplates: [{ ...TPL, isDefault: true }] } }), { s } = st;
    press(s, '+ New template');
    const text = s.text(), kept = () => s.text().split('Kept for reference — not used on quotes yet.').length;
    const blocks = kept();
    for (const view of ['Page setup', 'Use-case picker']) { press(s, view); assert.equal(kept(), blocks, `${view} says no quote uses it`); }
    press(s, 'Required blocks');
    for (const gone of ['From library', 'Import existing', 'Lock', 'Step 1 of 2']) assert.ok(!text.includes(gone), `REGRESSION: ${gone}, which does nothing`);
    assert.ok(text.includes('Kept for reference — not used on quotes yet.'));
    s.type(s.one((n) => n.type === 'input' && n.props.value === 'Untitled template'), 'Fresh');
    assert.equal(st.typed.current, true, 'the leave guard asks');
    s.press(s.all((n) => n.type === 'span' && n.props.onClick && n.props.style?.width === 28).at(-1));   // "Set as default?", after the blocks' own
    press(s, 'Create draft');
    assert.equal(field(s, 'qt-name').props.value, 'Fresh', 'its window is open');
    assert.ok(s.textOf(win(s)).includes('No products yet. A template with none cannot start a quote'));
    s.type(s.labelled('Add a product'), 'cr-1'); s.press(s.all((n) => n.props.role === 'option')[0]);
    press(s, 'Done');
    await st.save();
    const made = st.puts[0].quoteTemplates[1];
    assert.deepEqual([made.name, made.productIds, made.visibleTo, made.desc], ['Fresh', ['p1'], 'Everyone in Sales', '']);
    assert.deepEqual(st.puts[0].quoteTemplates.map((t) => t.isDefault === true), [false, true], 'REGRESSION: "Set as default?" left the old one the default');
    // A copy keeps its source's audience until another is picked.
    const two = panel({ stored: { quoteTemplates: [{ ...TPL, visibleTo: 'Admins only' }] } });
    press(two.s, '+ New template'); two.s.press(two.s.all((n) => typeof n.props.onClick === 'function' && two.s.textOf(n).startsWith('Duplicate')).at(-1));
    two.s.press(two.s.all((n) => typeof n.props.onClick === 'function' && !n.props.onMouseLeave && two.s.textOf(n).includes('Growth') && two.s.textOf(n).includes('2 products')).at(-1));
    press(two.s, 'Create draft'); press(two.s, 'Done');
    await two.save();
    const copy = two.puts[0].quoteTemplates[1];
    assert.deepEqual([copy.name, copy.visibleTo, copy.lineTerms], ['Growth — copy', 'Admins only', TPL.lineTerms], 'REGRESSION: a copy of an Admin\'s template offered to everyone');
    for (const k of ['createdBy', 'createdByName', 'usedTimes', 'avgWinRate', 'status', 'lastUsed']) assert.ok(!(k in made), `REGRESSION: a new template invents its ${k}`);
});

test('QP8b a card and its Edit button each open the template\'s window, once closed too', () => {
    const { s } = panel({ stored: { quoteTemplates: [TPL] } });
    card(s, 'Growth').props.onMouseEnter(); s.settle();
    const edit = s.all((n) => n.type === 'button' && s.textOf(n) === '✎ Edit', [card(s, 'Growth')])[0];
    // The window covers the card, so only this one event reaches it: a press that left a mark ate the card's next click.
    for (const on of ['onMouseDown', 'onClick']) if (edit.props[on]) { edit.props[on]({ stopPropagation() {}, preventDefault() {} }); s.settle(); }
    assert.ok(win(s), 'Edit opens it');
    s.press(s.all((n) => n.type === 'button' && s.textOf(n) === 'Cancel', [win(s)])[0]);
    assert.ok(!win(s));
    s.press(card(s, 'Growth'));
    assert.ok(win(s), 'REGRESSION: the card\'s next click did nothing');
});

test('QP14 the words an Admin reads: the tiers go by the discount, never an average; Edit brand names no terms of ours', () => {
    const tiers = open('ApprovalTiersDetail').s.text();
    assert.ok(/discount/i.test(tiers) && !/average|avg/i.test(tiers), tiers);
    const { s } = panel(); press(s, 'Edit brand');
    assert.ok(s.text().includes('Your payment terms') && !/net-30/i.test(s.text()), s.text());
});

test('QP9 the starting blocks are drawn whole: no box of them is cut to a height or scrolls (Jeff, Q92 A)', () => {
    const { s } = panel({ stored: { quoteTemplates: [] } });
    press(s, '+ New template');
    // The innermost box that holds the first block and the last.
    const rows = s.all((n) => n.type === 'span' && s.textOf(n) === 'Required').length;
    const list = s.all((n) => n.type === 'div' && s.all((x) => s.textOf(x) === 'Required', [n]).length >= rows && s.textOf(n).includes('Optional')).at(-1);
    assert.ok(rows === 5 && list && s.textOf(list).split(' ').length > 30, 'the list is drawn');
    for (const n of [list, ...list.children]) assert.ok(!('maxHeight' in (n.props?.style || {})) && !('height' in (n.props?.style || {})) && !/auto|scroll/.test(n.props?.style?.overflowY || ''), 'REGRESSION: the blocks are cut to a height');
});

test('QP10 a Save sends only the settings changed: the tax rate alone, no invented template, term or boilerplate; a default nobody chose reads "Not set", and "Not set" takes it away', async () => {
    const st = panel({ stored: { quoteTemplates: null, quoteDefaults: { validity: '45 days', other: 'kept' } } }), { s } = st;
    assert.deepEqual(['qd-terms', 'qd-currency', 'qd-signOff', 'qd-issueDate', 'qd-autoRenew', 'qd-validity'].map((id) => field(s, id).props.value), ['', '', '', '', '', '45 days'], 'REGRESSION: a default nobody chose is drawn as chosen');
    assert.ok(s.text().includes('None written yet.'), 'no sample boilerplate');
    s.type(s.one((n) => n.props.placeholder === 'None'), '8.25');
    await st.save();
    assert.deepEqual(st.puts.map(sends), [{ quoteDefaults: { validity: '45 days', other: 'kept', taxRate: 8.25 } }], 'REGRESSION: a tax rate\'s save stored what nobody typed');
    s.type(field(s, 'qd-terms'), 'Net 45'); s.type(field(s, 'qd-validity'), '');
    await st.save();
    assert.deepEqual(sends(st.puts[1]), { quoteDefaults: { other: 'kept', taxRate: 8.25, paymentTerms: 'Net 45' } });
    // Put back by hand: nothing changed, nothing sent.
    s.type(field(s, 'qd-terms'), 'Net 60'); s.type(field(s, 'qd-terms'), 'Net 45');
    await st.save();
    assert.deepEqual([st.puts.length, st.dirty], [2, false]);
});

test('QP11 the default terms are the one list the quotes read: a stored "Net-30" is its "Net 30", one off the list is drawn and not offered', () => {
    const { s } = panel({ stored: { quoteDefaults: { paymentTerms: 'Net-30', currency: 'CHF' } } });
    assert.equal(field(s, 'qd-terms').props.value, 'Net 30');
    assert.deepEqual(optionsOf(s, field(s, 'qd-currency'))[1], ['CHF (not a currency offered here)', true]);
    const off = panel({ stored: { quoteDefaults: { paymentTerms: 'Net 7' } } }).s;
    assert.deepEqual([field(off, 'qd-terms').props.value, optionsOf(off, field(off, 'qd-terms')).filter(([, d]) => d)], ['Net 7', [['Net 7 (not in your payment terms)', true]]]);
    assert.ok(off.text().split('Kept for reference — not used on quotes yet.').length === 3, 'the five unread defaults, and the boilerplate');
});

test('QP12 a stored figure no quote takes stops no other save; one typed anew is refused by the page, nothing sent; Cancel puts the saved templates back', async () => {
    const odd = { id: 'o', name: 'Odd', productIds: ['p1'], lineTerms: { p1: { quantity: 0, discountPct: 0 } } };
    const st = panel({ stored: { quoteTemplates: [odd] } }), { s } = st;
    menu(s, 'Odd', '⊕ Duplicate');
    await st.save();
    assert.deepEqual([st.puts.length, st.dirty], [0, true]);
    assert.match(st.thrown[0], /^Quote template "Copy of Odd": Line 1: quantity/);
    assert.ok(s.text().includes(st.thrown[0]), 'said on the page');
    press(s, 'Cancel');
    assert.deepEqual([st.dirty, s.text().includes('Copy of Odd')], [false, false]);
    s.type(field(s, 'qd-terms'), 'Net 45');
    await st.save();
    assert.equal(st.puts.length, 1, 'held: never asked again');
});

test('QP13 Company profile previews the org as its quotes name it: the display name, else the company name, else Clerk\'s; no invented company, site or page count; a header is drawn as typed', () => {
    const was = CLERK.useOrganization;
    CLERK.useOrganization = () => ({ organization: { name: 'Clerk Name Inc' } });
    try {
        const at = (stored) => { const { s } = open('CompanyProfileDetail', { stored }); return s.text(); };
        let text = at({ companyDisplayName: '  ', companyName: 'Column Co', companySupportEmail: 'help@x.test', companyPhone: '555 0100', companyCity: 'Austin', companyState: 'TX', quoteHeader: '<b>Hi</b> {{account.name}}' });
        assert.ok(text.includes('Column Co · ') && text.includes('555 0100 · help@x.test') && text.includes('Austin, TX') && !text.includes('Clerk Name Inc'), text);
        assert.ok(text.includes('<b>Hi</b> {{account.name}}') && !text.includes('Acme Corp') && text.includes('Brand color and quote header: saved, not printed yet'), 'REGRESSION: the header is filled with sample words, or said to print');
        text = at({});
        assert.ok(text.includes('Clerk Name Inc · '), text);
        for (const gone of ['Your Company', 'yourcompany.com', 'Page 1 of 3']) assert.ok(!text.includes(gone), `REGRESSION: ${gone}`);
    } finally { CLERK.useOrganization = was; }
});

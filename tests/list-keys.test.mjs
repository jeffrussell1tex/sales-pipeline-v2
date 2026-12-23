// tests/list-keys.test.mjs
//
// State §0.399, guide §18b213 — the keys of the lists a member types into (the batch plan's step 52, its second half; Jeff,
// 21 Dec: "keep fixing while I am away").
//
// No such list took an arrow key or Enter: Enter in the deal window's Account, Site Name or Contacts saved the deal under the
// open list, and Escape over a rail's open list shut the whole rail. One hook (src/hooks/useListKeys.js, its rule
// src/utils/listKeys.js) gives a field the keys: the arrows choose a row, Enter picks the one chosen and is held while the
// list is open with none chosen, Escape shuts the list alone. Here the real fields are mounted and the keys pressed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { layersAbove } from '../src/utils/escapeOrder.js';
import { listKey, activeRow } from '../src/utils/listKeys.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const own = (file, from, to) => { const s = read(file), a = s.indexOf(from), b = s.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return s.slice(a, b + to.length); };
let built;
const app = () => (built ??= bundleOf(`export { default as AccountRail } from './src/components/rails/AccountRail.jsx';
    export { default as ContactRail } from './src/components/rails/ContactRail.jsx';
    export { default as TaskRail } from './src/components/rails/TaskRail.jsx';
    export { default as ActivityRail } from './src/components/rails/ActivityRail.jsx';
    export { default as AppHeader } from './src/components/layout/AppHeader.jsx';
    export { default as QuickLogFab } from './src/components/layout/QuickLogFab.jsx';
    export { default as DealWindow } from './src/components/modals/OpportunityModal.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    import React, { useState } from 'react';
    import { useListKeys } from './src/hooks/useListKeys.js';
    import { useLocalLayer } from './src/hooks/useLocalLayer.js';
    import { matchSearch, searchKey } from './src/utils/searchMatch.js';
    import { isMergeArchived } from './src/utils/pickLink.js';
    import { customerForText, typedCustomerRefusal, refusalLeads } from './src/utils/dispatchCustomer.js';
    import { parentNote } from './src/utils/accountParent.js';
    import { T } from './src/tokens.js';
    ${own('src/Tabs/DispatchTab.jsx', 'const typedCustomerLine = ', '\n};\n')}
    export { CustomerTypeahead };`));

const ANN = { id: 'usr_ann', name: 'Ann Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_ann' };
const ACCOUNTS = ['Acme', 'Acme Corp', 'Beta Works'].map((name, i) => ({ id: `a${i + 1}`, orgId: 'org_a', name, accountTier: 'account', parentAccountId: null, ownerId: 'usr_ann' }));
const SITE = { id: 's1', orgId: 'org_a', name: 'Acme Plant', accountTier: 'site', parentAccountId: 'a1', ownerId: 'usr_ann' };
const CONTACTS = [['c1', 'Cara', 'Lee'], ['c2', 'Cara', 'Ross'], ['c3', 'Dan', 'Ng']].map(([id, firstName, lastName]) => ({ id, orgId: 'org_a', firstName, lastName, company: 'Acme', accountId: 'a1', email: `${id}@itest.invalid` }));
const DEAL = Object.freeze({ id: 'd1', orgId: 'org_a', opportunityName: 'Rollout', account: 'Acme', accountId: 'a1', site: '', stage: 'Proposal', probability: 50, arr: '1', ownerId: 'usr_ann', salesRep: 'Ann Rep', forecastedCloseDate: '2026-12-31', pipelineId: 'default', contacts: '', contactIds: [], stageHistory: [], comments: [] });
const TASK = { id: 't1', orgId: 'org_a', title: 'Call back', type: 'Call', dueDate: '2026-12-20', priority: 'Medium', status: 'Open', ownerId: 'usr_ann', assignedTo: 'Ann Rep', contacts: [] };
const LOG = { id: 'v1', orgId: 'org_a', type: 'Call', date: '2026-12-01', subject: 's', notes: 'n', contactIds: [], ownerId: 'usr_ann', author: 'Ann Rep' };
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile', 'documents'].map((n) => [n, { read: true, error: false }]));
const SETTINGS = { users: [ANN], taskTypes: ['Call', 'Email'], funnelStages: [{ name: 'Proposal', weight: 50 }], painPoints: [], products: [], buyerPersonas: ['Champion', 'Economic'], customerTypes: ['Prospect', 'Partner'], territories: [{ id: 'z1', name: 'West' }, { id: 'z2', name: 'East' }], verticalMarkets: ['Chemicals', 'Mining'] };
const none = () => {};

// A screen, its state live, the app's layers stood for, and the page's elements read off what it drew.
let shown = [];   // the screens on the page: the one mounted last, unless a test says two
const over = (name, props = {}, more = {}) => {
    const pg = page();
    const { AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    const st = { pg, shut: 0, picked: [], saves: [], layers: [], edit: true, ql: true, form: { type: 'Call', contactSearch: '', contactId: '', opportunityId: '', notes: '' }, found: [], above: {}, asked: 0, scroll: 0, opened: [], ...more };
    shown = [st];
    const set = (k) => (v) => { st[k] = typeof v === 'function' ? v(st[k]) : v; };
    st.screen = mount(() => createElement(AppProvider, { value: {
        accounts: [...ACCOUNTS, SITE, ...(st.more || [])], contacts: st.people ? Array.from({ length: st.people }, (_, i) => ({ id: `z${i}`, orgId: 'org_a', firstName: 'Zoe', lastName: `N${i}`, company: 'Acme', accountId: 'a1' })) : CONTACTS, opportunities: [DEAL], visibleAllPipelines: [DEAL], activities: [], tasks: [TASK], settings: SETTINGS, currentUser: 'Ann Rep', loads: READ, userRole: 'Admin', canSeeAll: true, myProfile: ANN, myIdHere: 'usr_ann', activeOrgId: 'org_a', isMobile: false,
        setAccounts: none, setContacts: none, setOpportunities: none, loadAccounts: none, addAudit: none, showConfirm: () => { st.asked++; }, calendarEvents: [], fetchCalendarEvents: none, setCalConnectResult: none, setProfileTabAsk: none, setActiveTab: (t) => st.opened.push(t), clerkUser: null, myProfileHere: null, activeOrgId: 'org_a', anyLayerOpen: () => false, openMeetingPrep: none, escapeBlocked: (n) => layersAbove(n, { ...st.above, tabPopover: st.above.tabPopover || st.layers.length > 0 }), railStack: [], setRailStack: none, getSubAccounts: (id) => (id === 'a1' ? [SITE] : []),
        registerLayer: (id) => st.layers.push(id), unregisterLayer: (id) => { st.layers = st.layers.filter((x) => x !== id); }, localLayerBlocked: (id) => st.layers.at(-1) !== id,
        accountRailId: name === 'AccountRail' ? 'a1' : null, setAccountRailId: () => { st.shut++; }, accountRailMode: 'edit', setAccountRailMode: none, contactRailId: name === 'ContactRail' ? 'c1' : null, setContactRailId: () => { st.shut++; }, contactRailMode: 'edit', setContactRailMode: none,
        taskRailId: name === 'TaskRail' ? 't1' : null, setTaskRailId: () => { st.shut++; }, taskRailMode: 'edit', setTaskRailMode: none, editingTask: null, setEditingTask: none, showActivityModal: name === 'ActivityRail', setShowActivityModal: () => { st.shut++; }, editingActivity: name === 'ActivityRail' ? LOG : null, setEditingActivity: none,
        activityInitialContext: null, setActivityInitialContext: none, setViewingActivity: none, newContactSeed: null, setNewContactSeed: none, setMadeContact: none,
        handleSaveAccount: async (d) => { st.saves.push(d); }, handleSaveContact: async (d) => { st.saves.push(d); }, handleSaveTask: async (d) => { st.saves.push(d); }, handleSaveActivity: async (d) => { st.saves.push(d); },
        activeTab: 'home', allPipelines: [], setActivities: none, setUndoToast: none, adoptDealScores: none, loadActivities: none, quickLogOpen: st.ql, setQuickLogOpen: set('ql'), quickLogForm: st.form, setQuickLogForm: set('form'), quickLogContactResults: st.found, setQuickLogContactResults: set('found'), followUpPrompt: null, setFollowUpPrompt: none, setPressNotices: none,
    } }, createElement(app()[name], typeof props === 'function' ? props(st) : props)), { nodeOf: () => ({ get isConnected() { return shown.includes(st); }, offsetWidth: 1000, offsetHeight: 700, style: {}, focus: none, contains: () => false, addEventListener: none, removeEventListener: none, compareDocumentPosition: () => 4, querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) }) });
    const s = st.screen;
    const node = (n) => ({ props: n.props, dataset: { key: n.props['data-key'] }, lastElementChild: { contains: () => false, offsetHeight: 20 }, get scrollTop() { return st.scroll; }, set scrollTop(v) { st.scroll = v; },
        // Each row 30 high in a box of 100, its foot 20.
        getBoundingClientRect: () => { const i = s.all((x) => x.props.role === 'option').indexOf(n); return i < 0 ? { top: 0, bottom: 100 } : { top: i * 30 - st.scroll, bottom: i * 30 + 30 - st.scroll }; },
        querySelectorAll: () => s.all((x) => x.props.role === 'option', n.children).map(node), dispatchEvent: () => n.props.onMouseDown?.({ preventDefault: none, stopPropagation: none }), click: () => n.props.onClick?.({ preventDefault: none, stopPropagation: none, currentTarget: { style: {} } }) });
    globalThis.document.getElementById = (id) => { const n = s.all((x) => x.props.id === id)[0]; return n ? node(n) : null; };
    globalThis.MouseEvent = class {};
    globalThis.getComputedStyle = () => ({ position: 'sticky' });
    // A key on a field, found anew each time. Answers whether it was taken: an Enter not taken submits the form around it.
    st.key = (find, key, e = {}) => {
        const ev = { key, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, nativeEvent: {}, ...e };
        if (key === 'Escape') { s.settle(); pg.fire('keydown', ev); s.settle(); return ev.defaultPrevented; }
        (find().props.onKeyDownCapture || find().props.onKeyDown)(ev); s.settle(); return ev.defaultPrevented;
    };
    st.rows = (find) => { const id = find().props['aria-controls']; return id ? s.all((x) => x.props.role === 'option', s.all((x) => x.props.id === id)[0].children) : []; };
    st.on = (find) => st.rows(find).filter((r) => r.props['aria-selected']).map((r) => s.textOf(r));
    return st;
};
const field = (st, label) => () => st.screen.field(label);
const holding = (st, words) => () => st.screen.all((n) => n.type === 'input' && String(n.props.placeholder || '').startsWith(words))[0];
const dealWindow = (more) => over('DealWindow', (st) => ({ opportunity: DEAL, settings: SETTINGS, accounts: [...ACCOUNTS, SITE, ...(st.more || [])], contacts: CONTACTS, pipelines: [{ id: 'default', name: 'Sales' }], activePipelineId: 'default', activities: [], tasks: [], currentUser: 'Ann Rep',
    onClose: () => { st.shut++; }, onSave: (f) => { st.saves.push(f); }, onNewContact: (x) => st.picked.push(x), onMadeContactTaken: none }), more);

test('LK1 the rule: the arrows clamp, Up from the first row leaves the text, Enter picks only the row chosen and is held over an open list', () => {
    const K = (key, more = {}) => ({ key, ...more }), rows = ['a', 'b'], at = (active) => ({ open: true, rows, active });
    assert.deepEqual([listKey(K('ArrowDown'), at(null)), listKey(K('ArrowDown'), at('a')), listKey(K('ArrowDown'), at('b'))].map((x) => x.to), ['a', 'b', 'b']);
    assert.deepEqual([listKey(K('ArrowUp'), at('b')), listKey(K('ArrowUp'), at('a'))].map((x) => x.to), ['a', null]);
    assert.equal(listKey(K('ArrowUp'), at(null)), null, 'the caret keeps its key');
    assert.deepEqual(listKey(K('Enter'), at('b')), { act: 'pick', row: 'b' });
    assert.deepEqual(listKey(K('Enter'), at(null)), { act: 'hold' }, 'REGRESSION: it submitted the form under the list');
    assert.equal(listKey(K('Enter'), { open: false, rows: [] }), null, 'no list: Enter is the form\'s');
    assert.equal(listKey(K('Enter'), { ...at(null), hostEnter: true }), null, 'a host with an Enter of its own keeps it');
    assert.deepEqual(listKey(K('Enter', { repeat: true }), { open: false, rows: [] }), { act: 'hold' }, 'the Enter that picked, still held down, saves nothing');
    assert.deepEqual(listKey(K('ArrowDown'), { open: false, rows: [] }), { act: 'open' });
    assert.equal(listKey(K('ArrowDown'), { open: true, rows: [] }), null);
    for (const taken of [{ defaultPrevented: true }, { isComposing: true }, { keyCode: 229 }]) assert.equal(listKey(K('Enter', taken), at('a')), null, JSON.stringify(taken));
    for (const mod of ['shiftKey', 'altKey', 'ctrlKey', 'metaKey']) { assert.equal(listKey(K('ArrowDown', { [mod]: true }), at('a')), null); assert.deepEqual(listKey(K('Enter', { [mod]: true }), at('a')), { act: 'hold' }); }
    for (const mod of ['shiftKey', 'altKey', 'ctrlKey', 'metaKey']) assert.equal(listKey(K('ArrowUp', { [mod]: true }), at('b')), null, 'the text being selected');
    assert.equal(listKey(K('Tab'), at('a')), null);
    // The row chosen stands under the text it was chosen in, while the list is open.
    assert.deepEqual([activeRow({ query: 'x', row: 'a' }, { open: true, query: 'x' }), activeRow({ query: 'x', row: 'a' }, { open: true, query: 'xy' }), activeRow({ query: 'x', row: 'a' }, { open: false, query: 'x' }), activeRow(null, { open: true, query: '' })], ['a', null, null, null]);
});

test('LK2 the deal window: Enter over an open list saves nothing, the arrows and Enter pick, Escape shuts the list alone', () => {
    const st = dealWindow(), acct = field(st, 'Account *');
    const clear = st.screen.all((n) => n.type === 'button' && n.props['aria-label'] === 'Clear account')[0]; if (clear) st.screen.press(clear);
    st.screen.type(acct(), 'Acm');
    assert.equal(st.key(acct, 'Enter'), true, 'REGRESSION: Enter saved the deal under the open list');
    st.key(acct, 'ArrowDown'); st.key(acct, 'ArrowDown');
    assert.deepEqual(st.on(acct), ['Acme Corp']);
    assert.equal(acct().props['aria-activedescendant'], st.rows(acct)[1].props.id);
    st.key(acct, 'Enter');
    assert.ok(st.screen.text().includes('Acme Corp') || acct().props.value === 'Acme Corp');
    assert.equal(st.rows(acct).length, 0, 'picked: the list is shut');
    // Site Name.
    const w = dealWindow(), site = field(w, 'Site Name');
    w.screen.type(site(), 'pl');
    assert.equal(w.rows(site).length, 1);
    assert.equal(w.key(site, 'Escape'), true);
    assert.deepEqual([w.rows(site).length, w.shut, site().props.value], [0, 0, 'pl'], 'the list alone, the text kept');
    w.key(site, 'ArrowDown');
    assert.equal(w.rows(site).length, 1, 'Down opens it again');
    w.key(site, 'ArrowDown'); w.key(site, 'Enter');
    assert.equal(w.key(site, 'Enter', { repeat: true }), true, 'REGRESSION: the Enter that picked, still held down, saved the deal');
    assert.deepEqual([site().props.value, w.rows(site).length, w.key(site, 'Enter')], ['Acme Plant', 0, false]);
    // Contacts: its rows, then "+ New Contact".
    const people = field(w, 'Contacts');
    w.screen.type(people(), 'cara');
    for (let i = 0; i < 9; i++) w.key(people, 'ArrowDown');
    assert.ok(w.on(people)[0].includes('New Contact'));
    w.key(people, 'ArrowUp'); w.key(people, 'Enter');
    assert.ok(w.screen.text().includes('Cara Ross') && w.saves.length === 0);
    w.screen.type(people(), 'Zoe Zed'); w.key(people, 'ArrowDown'); w.key(people, 'Enter');
    assert.deepEqual([w.picked[0].firstName, w.picked[0].lastName], ['Zoe', 'Zed']);
});

test('LK3 every typed field of the four rails: arrows choose, typing clears the choice, Enter picks and shuts, Escape shuts the list and never the rail', () => {
    const FIELDS = [
        ['AccountRail', 'Select rep', 'Ann'], ['AccountRail', 'Select terr', 'e'], ['ContactRail', 'Type to search…', 'm'], ['ContactRail', 'Type to search acc', 'Acm'],
        ['TaskRail', 'Search opp', 'Roll'], ['TaskRail', 'Search contacts', 'cara'], ['TaskRail', 'Search acc', 'Acm'],
        ['ActivityRail', 'Type to search', 'cara'], ['ActivityRail', 'Type company', 'Acm'], ['ActivityRail', 'Type opp', 'Roll'],
    ];
    const seen = [];
    for (const [name, words, typed] of FIELDS) {
        const st = over(name), at = holding(st, words), why = `${name}: ${words}`;
        assert.ok(at(), `${why} — ${st.screen.all((n) => n.type === 'input').map((n) => n.props.placeholder).join(' | ')}`);
        assert.equal(at().props.role, 'combobox', why);
        st.screen.type(at(), typed);
        assert.ok(st.rows(at).length > 0, `${why}: its list`);
        assert.equal(st.key(at, 'ArrowDown'), true, why);
        assert.equal(st.on(at).length, 1, why);
        st.screen.type(at(), typed + ' '); assert.deepEqual(st.on(at), [], `${why}: typing leaves no row chosen`);
        assert.equal(st.key(at, 'Escape'), true, why);
        assert.deepEqual([st.rows(at).length, st.shut], [0, 0], `${why}: REGRESSION: Escape over the open list shut the rail`);
        st.key(at, 'ArrowDown'); st.key(at, 'ArrowDown');
        const chosen = st.on(at)[0];
        assert.ok(chosen, why);
        st.key(at, 'Enter');
        assert.ok(!at() || st.rows(at).length === 0, `${why}: shut on the pick`);
        const who = typed === 'cara' ? 'Cara Lee' : chosen;
        assert.ok(chosen.startsWith(who) && (st.screen.text().includes(who) || st.screen.all((n) => n.type === 'input' && String(n.props.value || '').length > 3 && chosen.startsWith(n.props.value)).length), `${why}: ${chosen} picked`);
        seen.push(why);
    }
    assert.equal(seen.length, 10);
});

test('LK4 Quick log\'s contact and Dispatch\'s customer: the same keys, and each list\'s Escape its own', () => {
    const st = over('QuickLogFab'), at = holding(st, 'Type contact');
    st.screen.type(at(), 'cara');
    assert.equal(st.key(at, 'Escape'), true);
    assert.deepEqual([st.rows(at).length, st.ql], [0, true], 'the list, not the panel');
    st.screen.type(at(), 'cara'); st.key(at, 'ArrowDown'); st.key(at, 'ArrowDown'); st.key(at, 'Enter');
    assert.deepEqual([st.form.contactId, st.form.contactSearch], ['c2', 'Cara Ross']);
    const at0 = { q: '' };
    const d = over('CustomerTypeahead', (s) => ({ customers: [{ id: 'k1', name: 'Acme Yard' }, { id: 'k2', name: 'Acme Zone' }], accounts: ACCOUNTS, query: at0.q, onQueryChange: (v) => { at0.q = v; }, onPick: (c) => s.picked.push(c.id), onPickAccount: (a) => s.picked.push(a.id), onCreateIntent: () => s.picked.push('new') }));
    const cust = holding(d, 'Search customers');
    d.screen.type(cust(), 'acme');
    for (let i = 0; i < 3; i++) d.key(cust, 'ArrowDown');
    d.key(cust, 'Enter');
    assert.deepEqual(d.picked, ['a1'], 'a customer row, then an account\'s: one run of rows');
    d.key(cust, 'ArrowDown');
    assert.ok(d.rows(cust).length > 0);
    assert.equal(d.key(cust, 'Escape'), true);
    assert.equal(d.rows(cust).length, 0);
});

test('LK5 the account picker\'s Create is the mouse\'s alone: arrows held down and an Enter never make an account', () => {
    const st = over('ActivityRail'), at = holding(st, 'Type company');
    st.screen.type(at(), 'Acme New');
    assert.ok(st.screen.text().includes('Create'), st.screen.text().slice(-300));
    for (let i = 0; i < 5; i++) st.key(at, 'ArrowDown');
    assert.deepEqual(st.on(at).filter((x) => /Create/.test(x)), []);
    assert.equal(st.key(at, 'Enter'), true);
    // The task rail's Title is a plain field, announced as no list.
    const t = over('TaskRail').screen.field('Title *');
    assert.deepEqual([t.props.role, t.props.autoComplete, t.props['aria-expanded']], [undefined, undefined, undefined]);
});

test('LK7 a list is drawn in its host: what is drawn over the host takes the Escape first, and a list off the screen takes none', () => {
    // A task popup opened by itself over Quick log, a time picker over a rail, a window over the deal's.
    for (const [name, words, typed, above] of [['QuickLogFab', 'Type contact', 'cara', 'duePopup'], ['TaskRail', 'Search acc', 'Acm', 'tabPopover'], ['ActivityRail', 'Type company', 'Acm', 'documentRail'], ['ContactRail', 'Type to search acc', 'Acm', 'confirm'], ['AccountRail', 'Select rep', 'Ann', 'meetingPrep']]) {
        const st = over(name), at = holding(st, words);
        st.screen.type(at(), typed);
        const rows = st.rows(at).length; assert.ok(rows > 0, name);
        st.above = { [above]: true }; st.screen.settle();
        assert.equal(st.key(at, 'Escape'), false, `REGRESSION: ${name}: the list under the ${above} took its Escape`);
        assert.equal(st.rows(at).length, rows, name);
        st.above = {}; st.screen.settle();
        assert.equal(st.key(at, 'Escape'), true); assert.deepEqual([st.rows(at).length, st.shut], [0, 0], name);
    }
    // The deal window: an account picked opens its sites with the text still in Account; a detail tab draws no form.
    const w = dealWindow(), acct = field(w, 'Account *'), site = field(w, 'Site Name');
    const picks = () => { const x = w.screen.all((n) => n.type === 'button' && n.props['aria-label'] === 'Clear account')[0]; if (x) w.screen.press(x); w.screen.type(acct(), 'Acm'); w.key(acct, 'ArrowDown'); w.key(acct, 'Enter'); };
    picks();
    assert.equal(w.rows(site).length, 1, 'its sites offered');
    w.above = { reminderPopup: true }; w.screen.settle();
    assert.equal(w.key(site, 'Escape'), false, 'the reminder over the window'); w.above = {}; w.screen.settle();
    const { window: win, document: doc } = globalThis;
    const over2 = dealWindow(); shown = [w]; Object.assign(globalThis, { window: win, document: doc });   // opened later: drawn over it
    assert.equal(w.key(site, 'Escape'), false, 'another window over it'); over2.screen.unmount();
    const tab = () => w.screen.all((n) => n.type === 'button' && /^History/.test(w.screen.textOf(n)))[0];
    w.screen.press(tab());
    assert.equal(w.key(null, 'Escape'), true);
    assert.equal(w.shut + w.asked, 1, 'REGRESSION: the list no one could see took the Escape meant for the window');
    w.screen.press(tab());
    assert.equal(w.rows(site).length, 0, 'it does not open again by itself');
});

test('LK8 a list that stays open after a pick starts again with no row chosen', () => {
    const st = over('TaskRail'), at = () => holding(st, 'Search contacts')() || holding(st, 'Add')();
    at().props.onFocus?.({}); st.screen.settle();
    st.key(at, 'ArrowDown'); st.key(at, 'ArrowDown');
    const first = st.on(at)[0]; assert.ok(first);
    st.key(at, 'Enter');
    assert.equal(at().props['aria-activedescendant'], undefined, 'REGRESSION: the field names a row that is gone');
    assert.deepEqual(st.on(at), []);
});

test('LK9 through the hook: the deal window\'s two lists open, shut and start again as the rule says; a key that is not the list\'s is left alone', () => {
    const p = dealWindow(), who = field(p, 'Contacts');
    p.screen.type(who(), 'cara');
    assert.equal(p.key(who, 'Escape'), true);
    assert.deepEqual([p.rows(who).length, p.shut + p.asked], [0, 0], 'REGRESSION: Escape over the contacts closed the window');
    p.key(who, 'ArrowDown'); assert.equal(p.rows(who).length, 3, 'Down opens it again');
    p.key(who, 'ArrowDown'); p.screen.type(who(), 'car'); assert.deepEqual(p.on(who), []);
    p.screen.type(who(), ''); p.key(who, 'ArrowDown');
    assert.equal(p.rows(who).length, 0, 'an empty field opens no list: it held "+ New Contact" alone, with no name');
    const r = dealWindow(), site = field(r, 'Site Name');
    r.screen.type(site(), 'pl'); r.key(site, 'ArrowDown'); r.screen.type(site(), 'p'); assert.deepEqual(r.on(site), []);
    r.key(site, 'ArrowDown');
    for (const e of [{ nativeEvent: { isComposing: true } }, { keyCode: 229 }, { defaultPrevented: true }]) { r.key(site, 'Enter', e); assert.deepEqual([site().props.value, r.on(site).length], ['p', 1], JSON.stringify(e)); }
    for (const mod of ['shiftKey', 'ctrlKey', 'altKey', 'metaKey']) { assert.equal(r.key(site, 'ArrowUp', { [mod]: true }), false); assert.equal(r.on(site).length, 1, mod); r.key(site, 'Enter', { [mod]: true }); assert.equal(site().props.value, 'p', mod); }
    r.key(site, 'Escape'); r.key(site, 'ArrowDown');
    assert.deepEqual([r.rows(site).length, r.on(site)], [1, []], 'opened again: the row backed out of is not chosen');
    r.screen.type(site(), 'zzqq');
    assert.equal(r.key(site, 'Enter'), false, 'no list drawn: Enter is the form\'s');
});

test('LK10 no list drawn, no key taken: text nothing matches, an emptied field, and a name only said to be one the list lacks', () => {
    for (const [name, words] of [['AccountRail', 'Select rep'], ['AccountRail', 'Select terr'], ['ContactRail', 'Type to search…'], ['TaskRail', 'Search opp'], ['ActivityRail', 'Type to search'], ['ActivityRail', 'Type opp']]) {
        const z = over(name), at = holding(z, words);
        z.screen.type(at(), 'zzqq');
        assert.equal(z.key(at, 'Enter'), false, `${name}: ${words}: REGRESSION: a list no one can see took the key`);
    }
    const e = over('TaskRail'), acc = holding(e, 'Search acc');
    e.screen.type(acc(), ''); assert.equal(e.key(acc, 'Enter'), false);
    const far = dealWindow({ more: [{ id: 's9', orgId: 'org_a', name: 'Far Plant', accountTier: 'site', parentAccountId: 'gone' }] }), co = field(far, 'Account *');
    const x = far.screen.all((n) => n.type === 'button' && n.props['aria-label'] === 'Clear account')[0]; if (x) far.screen.press(x);
    far.screen.type(co(), 'Far Plant');
    assert.equal(far.key(co, 'Enter'), true, 'the box that only says why the name is not offered is a list too');
    const ql = over('QuickLogFab');
    assert.equal(ql.key(holding(ql, 'Type contact'), 'ArrowDown'), false, 'no list to open: the key is the field\'s');
});

test('LK11 the row chosen is seen: marked, coloured, and scrolled into the box above its foot', () => {
    const st = over('QuickLogFab'), at = holding(st, 'Type contact');
    st.screen.type(at(), 'cara'); st.key(at, 'ArrowDown');
    assert.deepEqual(st.rows(at).map((r) => r.props['data-active']), ['true', undefined]);
    st.screen.type(at(), 'car'); assert.deepEqual(st.on(at), [], 'chosen under other text');
    assert.ok(/\[role="option"\]\[data-active="true"\] \{\s*background: #f5efe3 !important;/.test(read('src/index.css')));
    const five = over('TaskRail', {}, { people: 5 }), who = holding(five, 'Search contacts');
    five.screen.type(who(), 'zo');
    for (let i = 0; i < 4; i++) five.key(who, 'ArrowDown');
    assert.equal(five.scroll, 40, 'the fourth row, its foot at 120, above a foot of 20 in a box of 100');
    for (let i = 0; i < 3; i++) five.key(who, 'ArrowUp');
    assert.equal(five.scroll, 0);
    // Dispatch: "+ Create" is a row of the list, and typing clears the choice there too.
    const at0 = { q: '' }, made = [];
    const d = over('CustomerTypeahead', () => ({ customers: [{ id: 'k1', name: 'Acme Yard' }], accounts: [], query: at0.q, onQueryChange: (v) => { at0.q = v; }, onPick: none, onPickAccount: none, onCreateIntent: () => made.push(at0.q) }));
    const cust = holding(d, 'Search customers');
    d.screen.type(cust(), 'acme'); d.key(cust, 'ArrowDown'); d.screen.type(cust(), 'acm'); assert.deepEqual(d.on(cust), []);
    d.screen.type(cust(), 'Zed Co'); d.key(cust, 'ArrowDown'); d.key(cust, 'Enter');
    assert.deepEqual(made, ['Zed Co']);
});

test('LK12 the header\'s search: Down and Enter open a result, under the text as it stands', () => {
    const st = over('AppHeader', (x) => ({ showSearchResults: true, setShowSearchResults: none, globalSearch: x.q, setGlobalSearch: (v) => { x.q = v; }, notifications: [], setViewingAccount: none, setShowNotifications: none, setShowProfilePanel: none, profileForm: {}, setProfileForm: none, myProfile: null, setMyProfile: none }), { q: 'acm' });
    const at = () => st.screen.all((n) => n.type === 'input' && n.props.role === 'combobox')[0];
    assert.equal(st.key(at, 'ArrowDown'), true); assert.equal(st.on(at).length, 1);
    st.q = 'acme'; st.screen.settle(); assert.deepEqual(st.on(at), []);
    st.key(at, 'ArrowDown'); st.key(at, 'Enter');
    assert.deepEqual([st.opened, st.q], [['accounts'], ''], 'REGRESSION: the search takes no keys');
    assert.equal(st.key(at, 'Enter'), false, 'nothing typed, no list');
});

// Every use of the hook gives its field the key handler and what a screen reader is told, its box `list`, and at least one row.
test('LK6 each use of the hook draws its list, its rows and its field — the header\'s three groups and their merged rows too', () => {
    const files = readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => 'src/' + String(f).replaceAll('\\', '/')).filter((f) => /\.jsx$/.test(f));
    const uses = [];
    for (const f of files) {
        const s = read(f);
        for (const [, name] of s.matchAll(/const (\w+) = useListKeys\(/g)) {
            uses.push(`${f.split('/').at(-1)} ${name}`);
            assert.ok(s.includes(`{...${name}.list}`) && s.includes(`${name}.row(`), `${f}: ${name}'s list and rows`);
            assert.ok(s.includes(`={${name}.onKey} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={!!${name}.listId} aria-controls={${name}.listId} aria-activedescendant={${name}.activeId}`) || s.includes(`keys={${name}}`), `${f}: ${name}'s field`);
        }
    }
    assert.deepEqual(uses.sort(), ['AccountPicker.jsx keys', 'AccountRail.jsx keys', 'ActivityRail.jsx keys', 'ActivityRail.jsx keys', 'AppHeader.jsx searchKeys', 'ContactRail.jsx keys', 'DispatchTab.jsx keys', 'OpportunityModal.jsx contactKeys', 'OpportunityModal.jsx siteKeys', 'QuickLogFab.jsx contactKeys', 'QuoteTemplateWindow.jsx keys', 'TaskRail.jsx contactKeys', 'TaskRail.jsx keys']);
    const h = read('src/components/layout/AppHeader.jsx');
    for (const row of ["row={searchKeys.row('a:'+a.id)}", "row={searchKeys.row('ma')}", "row={searchKeys.row('c:'+c.id)}", "row={searchKeys.row('mc')}", "row={searchKeys.row('o:'+o.id)}"]) assert.equal(h.split(row).length, 2, row);
    assert.ok(h.includes('<div {...row} style={{') && h.includes('onClick={onOpen} row={row}/>'));
    assert.ok(h.includes('useListKeys({ open: showSearchResults && !!searchKey(globalSearch), query: globalSearch });') && h.includes('onKeyDownCapture={searchKeys.onKey} role="combobox"'), 'the search: drawn, under its text, before the field\'s own Escape');
});

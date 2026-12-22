// tests/view-accounts.test.mjs — Settings → a segment's or an industry's View accounts (state §0.414; the batch plan's step
// 66; guide §18b228). It read "Not available yet" since the app opened nothing on it. The count beside the item and the list
// it opens are one rule (src/utils/accountGroups.js), and the group goes with the move, so the leave guard's Stay here sets
// nothing (tests/viewing-slice.test.mjs VS10).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { segmentGroup, industryGroup, inGroup, groupWords } from '../src/utils/accountGroups.js';

let built = null;
const app = () => (built ??= bundleOf(`export { AccountSegmentsDetail } from './src/Tabs/settings/salesProcess/AccountSegmentsDetail.jsx';
    export { IndustriesDetail } from './src/Tabs/settings/salesProcess/IndustriesDetail.jsx';
    export { default as AccountsTab } from './src/Tabs/AccountsTab.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile'].map((n) => [n, { read: true, error: false }]));
const noop = () => {};
const ADA = { id: 'usr_me', name: 'Ada', role: 'Admin', userType: 'Admin', active: true, orgId: 'org_a' };
const acct = (id, more = {}) => ({ id, name: `${id} Co`, orgId: 'org_a', ownerId: 'usr_x', ...more });
const LONG = 'S'.repeat(130);
const ROWS = [acct('A1', { accountSegment: 'SMB', industry: 'Retail' }), acct('A2', { accountSegment: ' smb ', verticalMarket: 'shops', industry: 'Energy' }), acct('A3', { accountSegment: 'SMB', ownerId: 'usr_me', verticalMarket: '', industry: 'RETAIL' }),
    acct('A4', { accountSegment: LONG.slice(0, 100), industry: 'Utilities' }), acct('A5', { accountSegment: 'Gone', industry: 'Elsewhere' }), acct('A6'),
    acct('A7', { accountSegment: 'SMB', industry: 'Retail', mergeArchived: true, mergedIntoId: 'A1' }), acct('A8', { accountSegment: 'SMB', industry: 'Retail', parentAccountId: 'A1' })];
const SETTINGS = { accountSegmentTiers: [{ tier: 'SMB' }, { tier: LONG }, { tier: 'Empty' }], industries: [{ k: 'Retail', subs: ['Shops'] }, { k: 'Energy', subs: ['Utilities', 'Shops'] }, { k: 'Farming', subs: [] }] };
const open = (name, more = {}, store = {}) => {
    page();
    globalThis.Node ??= class Node {};
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}', headers: { get: () => null }, clone() { return this; } });
    for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
    const B = app(), st = { moves: [], group: 'unset' };
    B.setRequestOrg('org_a');
    const setActiveTab = (...a) => st.moves.push(a);
    const App = () => {
        const [settings, setSettings] = B.useState({ users: [ADA], revs: {}, ...SETTINGS });
        const ctx = { settings, setSettings, activeOrgId: 'org_a', userRole: 'Admin', canSeeAll: true, myIdHere: 'usr_me', currentUser: 'Ada', currentUserId: 'usr_me', loads: READ, accounts: ROWS, visibleAccounts: ROWS.filter((a) => !a.parentAccountId), getSubAccounts: () => [],
            opportunities: [], contacts: [], tasks: [], activities: [], leads: [], selectedAccounts: [], setSelectedAccounts: noop, showConfirm: noop, isMobile: false, escapeBlocked: () => false, settingsTypedRef: { current: false },
            setAccountsDeepFilter: (g) => { st.group = g; }, setActiveTab, ...more };
        return createElement(B.AppProvider, { value: ctx }, createElement(B[name], name === 'AccountsTab' ? {} : { settings, setSettings, onBack: noop, setActiveTab, setSettingsDirty: noop, settingsSaveRef: { current: null } }));
    };
    st.s = mount(() => createElement(App), { nodeOf: () => ({ contains: () => true, focus() {}, style: {}, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) }) });
    st.shown = () => ROWS.filter((a) => st.s.text().includes(a.name)).map((a) => a.id);
    st.press = (words) => st.s.press(st.s.all((n) => n.type === 'button' && st.s.textOf(n) === words)[0]);
    return st;
};
// The item of the i-th entry's menu.
const itemOf = (name, i) => { const st = open(name); st.s.press(st.s.all((n) => n.type === 'button' && st.s.textOf(n) === '⋯')[i]); return { st, item: st.s.one((n) => n.type === 'button' && st.s.textOf(n).startsWith('View accounts'), 'View accounts') }; };
const listed = (group, more, store) => open('AccountsTab', { accountsDeepFilter: group, ...more }, { 'accounts:view': 'list', ...store });

test('VA1 the count beside View accounts is the list it opens: case, spaces, a name cut by its column, a sub-type listed twice, no merged-away account and no sub-account', () => {
    for (const [name, entries] of [['AccountSegmentsDetail', [['A1', 'A2', 'A3'], ['A4'], []]], ['IndustriesDetail', [['A1', 'A2', 'A3'], ['A4'], []]]]) entries.forEach((ids, i) => {
        const { st, item } = itemOf(name, i), text = st.s.textOf(item);
        if (!ids.length) {
            assert.ok(/No accounts in this (tier|industry)/.test(text), `REGRESSION: ${name}: ${text}`);
            if (!item.props.disabled) st.s.press(item);
            assert.deepEqual(st.moves, [], 'nothing to open');
            return;
        }
        assert.ok(text.includes(ids.length === 1 ? '1 account' : `${ids.length} accounts`) && !/\b1 accounts/.test(text), `${name}: ${text}`);
        st.s.press(item);
        assert.equal(st.moves.length, 1);
        assert.equal(st.moves[0][0], 'accounts');
        assert.equal(st.group, 'unset', 'REGRESSION: the filter set beside the move, not with it');
        assert.equal(st.s.all((n) => n.type === 'button' && st.s.textOf(n).startsWith('View accounts')).length, 0, 'the menu shut: it would stand over the leave guard');
        const tab = listed(st.moves[0][1].accounts);
        assert.deepEqual(tab.shown(), ids, `REGRESSION: ${name}: the list is not the accounts counted`);
        assert.ok(tab.s.text().includes(`${ids.length} account${ids.length === 1 ? '' : 's'} `), tab.s.text().slice(0, 200));
    });
});

test('VA2 the tab opens on the group under All, says so, and takes it once; Clear shows the rest; Mine and the view kept are untouched', () => {
    // App hands both to the tab: without the line the group reached no screen, for months (state §0.210).
    const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), at = src.indexOf('    const appContextValue = {');
    assert.ok(at >= 0 && src.slice(at, src.indexOf('\n    };', at)).includes('\n        accountsDeepFilter, setAccountsDeepFilter,'), 'REGRESSION: the group never reaches the Accounts tab');
    const group = segmentGroup(SETTINGS.accountSegmentTiers, 'SMB'), store = { 'tab:accounts:scope:org_a': 'mine', 'accounts:view': 'business' };
    // A2 was last touched 30 days ago with no pipeline: in no lane of the Business Book.
    const touched = [{ id: 'x1', accountId: 'A2', orgId: 'org_a', type: 'Call', date: new Date(Date.now() - 30 * 864e5).toLocaleDateString('en-CA') }];
    assert.ok(!open('AccountsTab', { activities: touched }, { ...store, 'tab:accounts:scope:org_a': 'all' }).shown().includes('A2'), 'the Business Book leaves it out');
    const st = listed(group, { activities: touched }, store);
    assert.deepEqual(st.shown(), ['A1', 'A2', 'A3'], 'REGRESSION: Mine, or the Business Book, hid accounts of the group');
    assert.equal(st.s.textOf(st.s.one((n) => n.props.role === 'status', 'the banner')), 'Showing accounts in the “SMB” segment');
    assert.equal(st.group, null, 'taken: the next visit opens on the whole list');
    assert.deepEqual(Object.keys(store).map((k) => localStorage.getItem(k)), ['mine', 'business'], 'REGRESSION: the member\'s own choices written over');
    st.press('Clear ✕');
    assert.deepEqual(st.shown(), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6']);
    assert.ok(!st.s.text().includes('Showing accounts in'));
    const next = open('AccountsTab', { accountsDeepFilter: null }, { ...store, 'accounts:view': 'list' });
    assert.deepEqual([next.shown(), next.group, next.s.text().includes('Showing accounts in')], [['A3'], 'unset', false], 'the member\'s Mine again');
});

test('VA3 a group with none left says no account matches, not that the org has none; its words name an industry\'s sub-types only where it has some', () => {
    const none = listed({ kind: 'segment', name: 'SMB', texts: ['smb'] }, { accounts: [ROWS[4]], visibleAccounts: [ROWS[4]] });
    const bare = open('AccountsTab', { accounts: [], visibleAccounts: [] }, { 'accounts:view': 'list' });
    assert.ok(none.s.text().includes('0 accounts'));
    assert.ok(none.s.text().includes('No accounts match the current filter.') && bare.s.text().includes('No accounts yet'), 'REGRESSION: a filter that matches none read as an org with no accounts');
    assert.deepEqual(['Retail', 'Farming'].map((n) => groupWords(industryGroup(SETTINGS.industries, n))), ['Showing accounts in the “Retail” industry and its sub-types', 'Showing accounts in the “Farming” industry']);
});

test('VA4 the group is the texts counted at the press: a blank name takes no account, two entries of one text are counted once', () => {
    const blank = segmentGroup([{ tier: '  ' }, { tier: '' }, null], '');
    assert.equal(ROWS.some((a) => inGroup(a, blank)), false, 'REGRESSION: every account with no segment');
    assert.deepEqual(industryGroup([{ k: 'Retail', subs: ['', null] }, { k: ' ' }], 'Retail').texts, ['retail'], 'REGRESSION: every account with no industry');
    const long = 'I'.repeat(300);
    assert.ok(inGroup({ industry: long.slice(0, 255) }, industryGroup([{ k: 'Retail', subs: [long] }], 'Retail')), 'REGRESSION: an industry cut by its column counts none');
    const twins = [{ tier: 'smb' }, { tier: 'SMB' }];
    assert.deepEqual(twins.map((t) => segmentGroup(twins, t.tier).texts), [[], ['smb']], 'the last of one text, as the page counts it');
    assert.deepEqual(industryGroup(SETTINGS.industries, 'Energy').texts, ['energy', 'utilities'], 'a sub-type in two is the first\'s');
});

test('VA5 the Accounts tab\'s own Segment box offers the org\'s segments and matches as the count does', () => {
    const st = open('AccountsTab', {}, { 'accounts:view': 'list', 'tab:accounts:scope:org_a': 'all' });
    st.s.press(st.s.all((n) => n.type === 'button' && /Filter/.test(st.s.textOf(n)))[0]);
    const box = st.s.one((n) => n.type === 'select' && st.s.textOf(n).includes('All segments'), 'the Segment box');
    assert.deepEqual(st.s.all((n) => n.type === 'option', [box]).map((n) => n.props.value), ['__all__', 'SMB', LONG, 'Empty'], 'REGRESSION: the customer types, not the segments');
    for (const [pick, ids] of [['SMB', ['A1', 'A2', 'A3']], [LONG, ['A4']]]) {
        st.s.type(st.s.one((n) => n.type === 'select' && st.s.textOf(n).includes('All segments'), 'the Segment box'), pick);
        st.s.press(st.s.all((n) => n.type === 'button' && /^Apply/.test(st.s.textOf(n)))[0]);
        assert.deepEqual(st.shown(), ids);
        st.s.press(st.s.all((n) => n.type === 'button' && /Filter/.test(st.s.textOf(n)))[0]);
    }
});

test('the suites: this file is graded by the harness', () => {
    const suites = readFileSync(new URL('../scripts/mutate-import.mjs', import.meta.url), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/view-accounts.test.mjs'), 'SUITES runs this file');
});

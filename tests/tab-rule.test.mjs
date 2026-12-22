// tests/tab-rule.test.mjs
//
// State §0.402, guide §18b216 — which tab is drawn (src/utils/tabRule.js; the batch plan's step 56; Jeff, 21 Dec: "keep fixing
// while I am away"). A tab the new org does not give the member was the header over an empty page; the navs drew a Sales Rep's
// tabs before the role was read; a Dispatcher saw Home first, and lost a link. App's own lines are cut from the file and run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import * as RealReact from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import * as rule from '../src/utils/tabRule.js';
import * as roles from '../src/utils/roles.js';
import { areRead, ORG_LOADS } from '../src/utils/listLoads.js';
const APP = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const HEAD = readFileSync(new URL('../src/components/layout/AppHeader.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (s, a, b, incl = false) => { const i = s.indexOf(a), j = s.indexOf(b, i + 1); assert.ok(i >= 0 && j > i, a); return s.slice(i, j + (incl ? b.length : 0)); };
const DERIVE = cut(APP, '    const orgRead = areRead(loads, ORG_LOADS);', "tabClosedWords(tab, userRole, settings) : '');", true);
const LAND = cut(APP, '        if (!orgRead) return;\n', '    }, [orgRead, askedTab, activeTab, userRole, settings]);');
const LINK = cut(APP, '        const link = appLinkRef.current;\n', '    }, [clerkUser, organization?.id, roleKnown, orgListLoaded, orgRead]);');
const CASES = []; for (const role of roles.APP_ROLES) for (let b = 0; b < 16; b++) CASES.push({ role, settings: { leadsEnabled: !!(b & 1), quotesEnabled: !!(b & 2), dispatchEnabled: !!(b & 4), repsCanUseDispatch: !!(b & 8) } });
const ALL = ['home', 'pipeline', 'accounts', 'tasks', 'contacts', 'leads', 'quotes', 'dispatch', 'documents', 'reports', 'salesManager', 'settings'];
const READ = { settings: { read: true }, profile: { read: true } };
const TABS = cut(HEAD, 'const tabs = !areRead', '\n    ];', true).replace('const tabs =', 'return');
const headerTabs = (role, settings, loads = READ) => new Function('areRead', 'ORG_LOADS', 'loads', 'isTechnician', 'isAdmin', 'isManager', 'settings', 'userRole', 'canUseDispatch', TABS)(areRead, ORG_LOADS, loads, role === 'Technician', role === 'Admin', role === 'Manager', settings, role, roles.canUseDispatch).map((t) => t.id);

test('TR1 the header lists the tabs the rule opens, for every role and switch, and none before both were read', () => {
    for (const { role, settings } of CASES) {
        assert.deepEqual([...headerTabs(role, settings)].sort(), ALL.filter((t) => rule.tabOpenTo(t, role, settings)).sort());
        for (const t of ALL) for (const landed of [true, false]) { const h = rule.tabHere(t, { role, settings, landed }); assert.ok(rule.tabOpenTo(h, role, settings)); assert.equal(rule.tabHere(h, { role, settings }), h); }
        for (const l of [{}, { settings: { read: true } }, { profile: { read: true } }]) assert.deepEqual(headerTabs(role, settings, l), []);
    }
});
const { hooks } = bundleOf('import * as R from "react"; export const hooks = R;');
const shell = (first, link = null) => {
    const seen = []; const set = {}; const toast = []; const asked = []; const went = [];
    const names = ['useState', 'useRef', 'useEffect', 'areRead', 'ORG_LOADS', 'tabHere', 'tabClosedWords', 'landsOnDispatch', 'S', 'seen', 'set', 'appLinkRef', 'setUndoToast', 'askedFn', 'setActive'];
    const Comp = new Function(...names, `return function Shell() {
        const [st, setSt] = useState(S); set.st = setSt;
        const [askedTab, setActiveTab] = useState(st.start || 'home'); set.tab = setActiveTab;
        const { loads, userRole, settings, roleKnown } = st;
${DERIVE}
        seen.push(orgRead ? activeTab : 'gate'); set.now = activeTab;
        const appLinkSwitchRef = useRef(null), appLinkWaitRef = useRef(null), userMemberships = { data: [{ organization: { id: 'org_a' } }] };
        const clerkUser = {}, organization = { id: st.org || 'org_a' }, orgListLoaded = true, doneWithAppLink = () => { appLinkRef.current = null; };
        const requestOrg = () => 'org_a', stillOrg = () => true, linkedRecord = async () => { askedFn(); return { id: 'q', opportunityId: 'o' }; }, setQuotesDeepLinkOppId = () => {}, setProfileTabAsk = () => {}, keepAppLink = () => {}, APP_LINK_WORDS = {};
        useEffect(() => {\n${LINK}\n        }, [organization.id, roleKnown, orgRead]);
        useEffect(() => {\n${LAND}\n        }, [orgRead, askedTab, activeTab, userRole, settings]);
        return null; }`)(hooks.useState, hooks.useRef, hooks.useEffect, areRead, ORG_LOADS, rule.tabHere, rule.tabClosedWords, rule.landsOnDispatch, first, seen, set, { current: link }, (t) => toast.push(t), () => asked.push(1), (o) => went.push(o.organization));
    const s = mount(() => RealReact.createElement(Comp));
    return { s, seen, toast, asked, went, now: () => set.now, go: (f) => { f(set); s.settle(); } };
};
const NONE = { loads: {}, userRole: 'User', settings: {}, roleKnown: false };
const as = (userRole, settings = { dispatchEnabled: true }, more = {}) => ({ loads: READ, userRole, settings, roleKnown: true, ...more });
const uniq = (a) => a.filter((x, i) => x !== a[i - 1]);
test('TR2 an org switch never draws a tab the new org does not give: Settings and Sales Manager go Home, Dispatch stays where it is given', () => {
    for (const [role, tab] of [['Admin', 'settings'], ['Manager', 'salesManager']]) {
        const h = shell(as(role, {}, { start: tab })); h.go((x) => x.st(NONE)); assert.equal(h.now(), tab, 'undecided while nothing is read'); h.go((x) => x.st(as('User', {})));
        assert.deepEqual(uniq(h.seen), [tab, 'gate', 'home']);
        h.go((x) => x.st(as(role, {}))); assert.equal(h.seen.at(-1), 'home');
    }
    const d = shell(as('Admin', undefined, { start: 'dispatch' })); d.go((x) => x.st(NONE)); d.go((x) => x.st(as('Manager'))); assert.deepEqual(uniq(d.seen), ['dispatch', 'gate', 'dispatch']);
});
test('TR3 a Dispatcher and a Technician land on Dispatch with no Home before it; Home is the Dispatcher\'s to choose after', () => {
    const d = shell(NONE); d.go((x) => x.st(as('Dispatcher'))); assert.deepEqual(uniq(d.seen), ['gate', 'dispatch']);
    d.go((x) => x.tab('home')); assert.equal(d.seen.at(-1), 'home');
    const t = shell(NONE); t.go((x) => x.st(as('Technician', {}))); t.go((x) => x.tab('pipeline')); assert.deepEqual(uniq(t.seen), ['gate', 'dispatch']);
    const off = shell(NONE); off.go((x) => x.st(as('Dispatcher', {}))); assert.deepEqual(uniq(off.seen), ['gate', 'home']);
});
test('TR4 a link\'s own tab stands over the landing, whichever answer comes first; a quote\'s waits for the switches and is refused in words', async () => {
    const both = shell(NONE, { kind: 'tasks' }); both.go((x) => x.st(as('Dispatcher'))); assert.deepEqual(uniq(both.seen), ['gate', 'dispatch', 'tasks']);
    both.go((x) => x.tab('home')); assert.equal(both.seen.at(-1), 'home');
    const roleFirst = shell(NONE, { kind: 'pipeline' }); roleFirst.go((x) => x.st({ ...as('Dispatcher', {}), loads: { profile: { read: true } } })); roleFirst.go((x) => x.st(as('Dispatcher')));
    assert.deepEqual(uniq(roleFirst.seen), ['gate', 'pipeline']);
    const q = shell(NONE, { kind: 'quote', id: 'q' }); q.go((x) => x.st({ ...as('User', {}), loads: { profile: { read: true } } })); assert.equal(q.asked.length, 0);
    q.go((x) => x.st(as('User', { quotesEnabled: false }))); await q.s.turns();
    assert.deepEqual([uniq(q.seen), q.asked.length, q.toast.length], [['gate', 'home'], 0, 1]); assert.match(q.toast[0].error, /Quotes tab is turned off/);
    const on = shell(NONE, { kind: 'quote', id: 'q' }); on.go((x) => x.st(as('User', {}))); await on.s.turns(); assert.equal(on.seen.at(-1), 'quotes');
});
test('TR8 a quote\'s link still waiting when the member switches organization is let go: they are never brought back, nor shown it later', async () => {
    for (const link of [{ kind: 'quote', id: 'q', org: 'org_a' }, { kind: 'quote', id: 'q' }]) {
        const h = shell(NONE, link);
        h.go((x) => x.st({ ...as('User', {}), loads: { profile: { read: true } } }));
        h.go((x) => x.st({ ...as('User', {}), org: 'org_b' })); await h.s.turns();
        assert.deepEqual([h.went, h.asked, h.toast], [[], [], []], 'REGRESSION: thrown back into the organization that could not load');
        h.go((x) => x.st(as('User', {}))); await h.s.turns();
        assert.deepEqual([h.asked, h.seen.at(-1)], [[], 'home']);
    }
});
test('TR5 the phone\'s bar: nothing before both were read, the rule\'s tabs after, a Technician\'s jobs alone — and their page says when Dispatch is off', () => {
    const nav = cut(APP, '            <nav className="nav-tabs">', '</nav>', true);
    const draw = (jsx, scope) => { const js = transformSync(`(${jsx})`, { loader: 'jsx' }).code; const all = { React: RealReact, ...scope }; return renderToStaticMarkup(new Function(...Object.keys(all), `return ${js.trim().replace(/;$/, '')}`)(...Object.values(all))); };
    const buttons = (role, settings, orgRead = true) => { const m = draw(nav, { orgRead, userRole: role, settings, activeTab: 'home', navigateTo() {}, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher, canUseDispatch: roles.canUseDispatch, isAdmin: role === 'Admin', isManager: role === 'Manager', isReadOnly: role === 'ReadOnly', T: {}, slicedTo: () => [], visibleTasks: [], viewingRep: null, activeOrgId: 'o', opportunities: [], feedLastRead: '', currentUser: '' });
        return [...m.matchAll(/<button([^>]*)>([^<]*)/g)].filter((b) => !b[1].includes('display:none')).map((b) => b[2].trim()); };
    for (const { role, settings } of CASES) { assert.deepEqual(buttons(role, settings, false), []);
        assert.equal(buttons(role, settings).length, ALL.filter((t) => rule.tabOpenTo(t, role, settings)).length, role); }
    assert.deepEqual(buttons('Technician', {}), ['MY JOBS']);
    // Where each goes: its own tab.
    const goes = (role, settings) => {
        const to = [], js = transformSync(`(${nav})`, { loader: 'jsx' }).code;
        const scope = { React: RealReact, orgRead: true, userRole: role, settings, activeTab: 'home', navigateTo: (t) => to.push(t), isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher, canUseDispatch: roles.canUseDispatch, isAdmin: role === 'Admin', isManager: role === 'Manager', isReadOnly: role === 'ReadOnly', T: {}, slicedTo: () => [], visibleTasks: [], viewingRep: null, activeOrgId: 'o', opportunities: [], feedLastRead: '', currentUser: '' };
        const walk = (n) => { if (Array.isArray(n)) n.forEach(walk); else if (n?.props) { if (n.type === 'button' && n.props.style?.display !== 'none') n.props.onClick({ preventDefault() {}, stopPropagation() {} }); walk(n.props.children); } };
        walk(new Function(...Object.keys(scope), `return ${js.trim().replace(/;$/, '')}`)(...Object.values(scope)));
        return to;
    };
    for (const { role, settings } of CASES) assert.deepEqual(goes(role, settings).sort(), ALL.filter((t) => rule.tabOpenTo(t, role, settings)).sort(), `${role}: a button to another's tab`);
    const off = cut(APP, '{isTechnician(userRole) && !canUseDispatch(userRole, settings) && (', '            )}', true).replace(/^\{|\}$/g, '');
    const page402 = (role, settings) => draw('<>{' + off + '}</>', { userRole: role, settings, isTechnician: roles.isTechnician, canUseDispatch: roles.canUseDispatch, T: {}, TECH_DISPATCH_OFF: rule.TECH_DISPATCH_OFF });
    assert.match(page402('Technician', {}), /Your jobs are not shown because Dispatch is turned off/);
    assert.deepEqual([page402('Technician', { dispatchEnabled: true }), page402('Admin', {})], ['', '']);
});
test('TR6 the words: which switch, whose; none for a tab that opens', () => {
    assert.equal(rule.tabClosedWords('quotes', 'Admin', {}), '');
    assert.equal(rule.tabClosedWords('leads', 'User', { leadsEnabled: false }), 'The Leads tab is turned off for this workspace. An Admin turns it on in Settings → Features & AI.');
    assert.match(rule.tabClosedWords('quotes', 'User', { quotesEnabled: false }), /^The Quotes tab is turned off/);
    assert.match(rule.tabClosedWords('home', 'Technician', {}), /My Jobs only/);
    assert.match(rule.tabClosedWords('settings', 'User', {}), /not open to you/);
});
test('TR7 the deal window\'s way to Quotes: off here, the window is not asked to close; on, it closes first', () => {
    page();
    const src = cut(readFileSync(new URL('../src/components/modals/OpportunityModal.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), '    const handleNavigate = () => {\n        // Quotes off here', '\n    };\n', true);
    const press = (settings) => { const did = []; new Function('settings', 'setActiveTab', 'setQuotesDeepLinkOppId', 'opportunity', 'onClose', src + '\nhandleNavigate();')(settings, (t) => did.push(t), (id) => did.push('link ' + id), { id: 'd1' }, (go) => { did.push('closed'); go(); }); return did; };
    assert.deepEqual([press({ quotesEnabled: false }), press({})], [['quotes'], ['closed', 'link d1', 'quotes']], 'REGRESSION: the window and its typing gone, then "no"');
});

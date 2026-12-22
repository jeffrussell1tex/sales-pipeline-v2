// tests/member-page.test.mjs
//
// State §0.407, guide §18b102 — the member's page in Settings → Users (the batch plan's step 60). Unsaved edits left with the
// crumb without a word; the page showed the member as they were at sign-in; its Activity and Audit log cards, and the Teams
// page's quota columns, read keys nothing writes. Here Settings itself is mounted, with App's two slots for the leave guard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { quarterFigures, attainWords, usd } from '../src/utils/quarterFigures.js';

page();
globalThis.Node ??= class Node {};
globalThis.window.__getClerkToken = async () => 't';
const B = bundleOf(`export { AdminView } from './src/Tabs/AdminView.jsx';
export { AppProvider } from './src/AppContext.jsx';
export { setRequestOrg } from './src/utils/storage.js';
export { T } from './src/Tabs/settings/shared/tokens.js';
export { useState } from 'react';`);

const ORG = 'org_a';
const row = (id, name, over = {}) => ({ id, name, email: `${id}@x.invalid`, clerkUserId: `user_${id}`, role: 'User', userType: 'User', active: true, teamJoinedAt: '2026-01-01', ...over });
const plan = (q) => ({ quotaPlans: Object.fromEntries([-1, 0, 1].map((n) => new Date().getFullYear() + n).map((y) => [y, { annual: q * 4, quarters: [q, q, q, q] }])) });
const TESS = row('usr_t', 'Tess Rep', { title: 'Rep', phone: '', mobile: '555-9', team: 'East', teamId: 't1', manager: 'Bob Boss', managerId: '', ...plan(1000) });
const BOB = row('usr_b', 'Bob Boss', { role: 'Manager', userType: 'Manager', team: 'East', teamId: 't1' });
const ANN = row('usr_a', 'Ann Admin', { role: 'Admin', userType: 'Admin' });
const TEAMS = [{ id: 't1', name: 'East', managerId: 'usr_b', repIds: ['usr_t', 'usr_b'] }, { id: 't2', name: 'West', repIds: [] }];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const DEALS = [
    { id: 'd1', orgId: ORG, ownerId: 'usr_t', stage: 'Proposal', arr: '700' },
    { id: 'd2', orgId: ORG, ownerId: 'usr_t', stage: 'Closed Won', arr: '250', wonDate: today() },
    { id: 'd3', orgId: 'org_b', ownerId: 'usr_t', stage: 'Proposal', arr: '9000' },
    { id: 'd4', orgId: ORG, ownerId: 'usr_b', stage: 'Proposal', arr: '100' },
];
const json = (status, b) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b), clone() { return this; } });
const later = () => { let done; const p = new Promise((r) => { done = r; }); return Object.assign(p, { done }); };
const READ = { read: true };

// Settings open on `panel`. `on(method, path, body)` answers a request, or undefined for the plain answer.
const open = async (panel, { users = [TESS, BOB, ANN], stored = users, teams = TEAMS, deals = DEALS, accounts: held = [], territories = [], revs = {}, settings: more = {}, loads = { users: READ, opportunities: READ, accounts: READ, settings: READ, profile: READ }, on = () => undefined } = {}) => {
    const did = { asked: [], confirms: [], stored: [...stored], dirtyRef: { current: false }, saveRef: { current: null }, rect: { top: 300, bottom: 330, left: 10, width: 200 } };
    globalThis.fetch = async (url, init = {}) => {
        const path = String(url).split('/functions/')[1], method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : undefined;
        did.asked.push({ method, path, body });
        const own = await on(method, path, body, did);
        if (own) return own;
        if (method === 'GET' && path === 'users') return json(200, { users: did.stored });
        if (method === 'GET' && path.startsWith('audit-log')) return json(200, { entries: [] });
        if (method === 'PUT' && path === 'users') {
            const next = { ...did.stored.find((u) => u.id === body.id), ...body };
            did.stored = did.stored.map((u) => (u.id === body.id ? next : u));
            return json(200, { user: next });
        }
        return json(200, {});
    };
    B.setRequestOrg(ORG);
    const setDirty = (v) => { did.dirtyRef.current = v; }, noop = () => {};
    const App = () => {
        const [settings, setSettings] = B.useState({ users, teams, territories, fiscalYearStart: '1', revs, ...more }), [ld, setLd] = B.useState(loads), [opportunities, setDeals] = B.useState(deals), [accounts, setAccounts] = B.useState(held);
        Object.assign(did, { settings, setSettings, setLd, setDeals, setAccounts });
        const ctx = { settings, setSettings, opportunities, activeOrgId: ORG, loads: ld, showConfirm: (words, go) => did.confirms.push({ words, go }), setMyProfile: noop, setCsvImportType: noop, setShowCsvImportModal: noop, escapeBlocked: () => false, accounts, contacts: [], leads: [] };
        return createElement(B.AppProvider, { value: ctx }, createElement(B.AdminView, { activeOrgId: ORG, settings, setSettings, currentUser: 'Ann Admin', setActiveTab: noop, settingsDirtyRef: did.dirtyRef, setSettingsDirty: setDirty, settingsSaveRef: did.saveRef, openPanelId: panel }));
    };
    const s = mount(() => createElement(App), { nodeOf: () => ({ getBoundingClientRect: () => did.rect, contains: () => false, focus() {}, scrollIntoView() {} }) });
    await s.turns(12);
    return { s, did, puts: (path = 'users') => did.asked.filter((a) => a.method === 'PUT' && a.path === path).map((a) => a.body) };
};
// The settings as stored, another tab's changes and all: a GET answers them, a PUT whose token has moved is refused, one that lands
// takes the next token. `more` answers first.
const kept = (teams, more = () => undefined, rev = 'TL') => {
    const at = { teams, rev, n: 0 };
    return Object.assign((m, p, b, d) => {
        const own = more(m, p, b, d);
        if (own || p !== 'settings') return own;
        if (m === 'GET') return json(200, { settings: { teams: at.teams, revs: { teams: at.rev } } });
        if (b.ifRevs.teams !== at.rev) return json(409, { error: 'Changed.', code: 'stale', stale: ['teams'] });
        Object.assign(at, { teams: b.teams, rev: `T${++at.n}` });
        return json(200, { success: true, revs: { teams: at.rev } });
    }, { at });
};
const listsIn = (body) => body.teams.map((t) => t.repIds);
const sent = (did) => did.asked.filter((a) => a.path === 'settings' || a.method === 'PUT').map((a) => `${a.method} ${a.path}`);
const member = async (opts, name = 'Tess Rep') => {
    const out = await open('users', opts), { s } = out;
    s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n) === name)[0] ?? s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n).includes(name)).at(-1));
    if (!opts?.early) await s.turns(12);
    return out;
};
const crumb = (s) => s.all((n) => n.type === 'button' && s.textOf(n) === 'Users')[0];
const onPage = (s) => s.text().includes('Name and contact information.');
const value = (s, l) => s.field(l).props.value;
const search = (s) => s.one((n) => /Search Admins/.test(n.props.placeholder || ''), 'the Manager box');

test('UP1 unsaved edits: the crumb asks; Stay keeps them, Discard drops them, Save sends them and goes on — and nothing typed asks nothing', async () => {
    const { s, did, puts } = await member();
    s.press(crumb(s));
    assert.ok(!onPage(s), 'nothing typed: straight to the list');
    s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n).includes('Tess Rep')).at(-1)); await s.turns(12);
    s.type(s.field('Job title'), 'Lead');
    assert.equal(did.dirtyRef.current, true, 'App\'s own guard — another tab — reads the same flag');
    s.press(crumb(s));
    assert.ok(onPage(s) && s.text().includes('Unsaved changes'), 'REGRESSION: the crumb dropped the edit without a word');
    s.press(s.all((n) => n.type === 'button' && /^(Stay|Keep)/.test(s.textOf(n)))[0]);
    assert.equal(value(s, 'Job title'), 'Lead');
    s.press(crumb(s)); s.press(s.button('Save changes and continue')); await s.turns(12);
    assert.deepEqual(puts(), [{ id: 'usr_t', title: 'Lead' }]);
    assert.ok(!onPage(s) && !s.text().includes('Unsaved changes'));
    assert.deepEqual([did.dirtyRef.current, did.saveRef.current], [false, null], 'the slots taken back');
    s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n).includes('Tess Rep')).at(-1)); await s.turns(12);
    s.type(s.field('Job title'), 'Dropped'); s.press(crumb(s));
    s.press(s.all((n) => n.type === 'button' && /^Discard/.test(s.textOf(n)))[0]); await s.turns(12);
    assert.ok(!onPage(s) && puts().length === 1);
});

test('UP2 a save the server refuses keeps the guard and the page; the reason stands on the page', async () => {
    const { s } = await member({ on: (m) => (m === 'PUT' ? json(400, { error: 'No.', field: 'title' }) : undefined) });
    s.type(s.field('Job title'), 'Lead'); s.press(crumb(s)); s.press(s.button('Save changes and continue')); await s.turns(12);
    assert.ok(onPage(s) && s.text().includes('The save did not go through') && s.text().includes('No.'), 'REGRESSION: a refused save moved on, the edit lost');
    assert.equal(value(s, 'Job title'), 'Lead');
});

test('UP3 a save out: leaving asks, its Save waits for the one out, then sends what was typed since — one request at a time', async () => {
    const gate = later(); let first = true;
    const { s, puts } = await member({ on: (m) => { if (m === 'PUT' && first) { first = false; return gate; } } });
    s.type(s.field('Job title'), 'Lead'); s.press(s.button('Save changes')); await s.turns(6);
    s.type(s.field('Phone'), '7');
    s.press(crumb(s)); s.press(s.button('Save changes and continue')); await s.turns(12);
    assert.equal(puts().length, 1, 'REGRESSION: a second save sent beside the one out');
    assert.ok(onPage(s), 'and the page held');
    gate.done(json(200, { user: { ...TESS, title: 'Lead' } })); await s.turns(16);
    assert.deepEqual(puts(), [{ id: 'usr_t', title: 'Lead' }, { id: 'usr_t', phone: '7' }], 'REGRESSION: what was typed during a save is lost with the page');
    assert.ok(!onPage(s));
});

test('UP4 the member is read again as the page opens: the roster takes it once, what was typed first stays, and only that is sent', async () => {
    const gate = later();
    const { s, did, puts } = await member({ early: true, stored: [{ ...TESS, title: 'Closer', phone: '42' }, BOB, ANN], on: (m, p, b, d) => (m === 'GET' && p === 'users' ? gate.then(() => json(200, { users: d.stored })) : undefined) });
    assert.equal(value(s, 'Job title'), 'Rep', 'the sign-in\'s roster until it lands');
    s.type(s.field('Phone'), '7');
    gate.done(); await s.turns(12);
    assert.deepEqual([value(s, 'Job title'), value(s, 'Phone')], ['Closer', '7'], 'REGRESSION: the page shows the member as they were at sign-in, or drops what was typed');
    assert.equal(did.settings.users.find((u) => u.id === 'usr_t').title, 'Closer');
    s.press(s.button('Save changes')); await s.turns(12);
    assert.deepEqual(puts(), [{ id: 'usr_t', phone: '7' }]);
    assert.equal(did.asked.filter((q) => q.path.startsWith('audit-log?')).length, 2, 'the audit card asks again once a save landed');
});

test('UP5 a read that failed is said and the page stays; one answered after an org switch, or while a save is out, changes nothing', async () => {
    const failed = await member({ on: (m, p) => (m === 'GET' && p === 'users' ? json(502, null) : undefined) });
    assert.ok(onPage(failed.s) && failed.s.text().includes('The latest details could not be read'), 'REGRESSION: a failed read says nothing');
    const gone = await member({ stored: [BOB, ANN] });
    assert.ok(onPage(gone.s) && gone.s.text().includes('Tess Rep is no longer on the member list.'));
    const gate = later();
    const away = await member({ early: true, stored: [{ ...TESS, title: 'Theirs' }], on: (m, p, b, d) => (m === 'GET' && p === 'users' ? gate.then(() => json(200, { users: d.stored })) : undefined) });
    B.setRequestOrg('org_b'); gate.done(); await away.s.turns(12);
    assert.equal(away.did.settings.users.length, 3, 'REGRESSION: one org\'s roster on another\'s screen');
    const slow = later(), put = later();
    const busy = await member({ early: true, on: (m, p) => (m === 'PUT' ? put : m === 'GET' && p === 'users' ? slow : undefined) });
    busy.s.type(busy.s.field('Job title'), 'Lead'); busy.s.press(busy.s.button('Save changes')); await busy.s.turns(4);
    slow.done(json(200, { users: [{ ...TESS, phone: '99' }, BOB, ANN] })); await busy.s.turns(8);
    assert.equal(value(busy.s, 'Phone'), '', 'REGRESSION: an answer from before the save drawn over it');
    put.done(json(200, { user: { ...TESS, title: 'Lead' } })); await busy.s.turns(2);
});

test('UP6 a manager or a team the server refuses goes back to the one stored, the rest typed stays, and the list picked from is read again', async () => {
    for (const [field, pick, back] of [
        ['managerId', (s) => { s.press(s.one((n) => /^Remove /.test(n.props.title || ''), 'the chip')); s.type(search(s), 'Bob'); s.press(s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n) === 'Bob Boss').at(-1)); }, (s) => s.text().includes('Ann Admin')],
        ['teamId', (s) => s.type(s.field('Team'), 't2'), (s) => value(s, 'Team') === 't1'],
    ]) {
        const tess = { ...TESS, manager: 'Ann Admin', managerId: 'usr_a' };
        const { s, did, puts } = await member({ users: [tess, BOB, ANN], on: (m, p) => (m === 'PUT' && p === 'users' && puts().length === 1 ? json(400, { error: 'Not in this organization.', field }) : undefined) });
        s.type(s.field('Phone'), '7'); pick(s);
        const before = did.asked.length;
        s.press(s.button('Save changes')); await s.turns(12);
        assert.ok(s.text().includes('Not in this organization.') && back(s), `REGRESSION: the refused ${field} stays picked`);
        assert.ok(did.asked.slice(before).some((a) => a.method === 'GET' && a.path === (field === 'teamId' ? 'settings' : 'users')), `REGRESSION: the list the refused ${field} came from is offered as it was`);
        s.press(s.button('Save changes')); await s.turns(12);
        assert.deepEqual(puts()[1], { id: 'usr_t', phone: '7' }, 'and what else was typed can be saved');
    }
});

test('UP7 an unlinked manager\'s × searches for the name, so Enter links them; the list follows the field when the page moves', async () => {
    const { s, did, puts } = await member();
    assert.ok(s.text().includes('Bob Boss (not linked'));
    s.press(s.one((n) => /^Remove /.test(n.props.title || ''), 'the chip'));
    assert.equal(search(s).props.value, 'Bob Boss', 'REGRESSION: the name typed all over again');
    const listTop = () => s.one((n) => n.props.style?.position === 'fixed' && n.props.style.zIndex === 12000, 'the list').props.style;
    assert.equal(listTop().top, 336);
    did.rect = { top: 100, bottom: 130, left: 10, width: 200 }; s.settle();
    assert.equal(listTop().top, 136, 'REGRESSION: a banner gone from above leaves the list where the field was');
    search(s).props.onKeyDown({ key: 'Enter', preventDefault() {} }); s.settle();
    s.press(s.button('Save changes')); await s.turns(12);
    assert.deepEqual(puts(), [{ id: 'usr_t', manager: 'Bob Boss', managerId: 'usr_b' }]);
});

test('UP8 Phone is the phone alone, the mobile beside it; the audit card is this member\'s own entries, a failed read never "none"', async () => {
    const entries = [{ id: 'e1', action: 'user.role.changed', detail: 'Role User → Manager', userName: 'Ann Admin', timestamp: '2026-12-01T12:00:00Z' }];
    const { s, did } = await member({ on: (m, p) => (p.startsWith('audit-log?') ? json(200, { entries }) : undefined) });
    assert.equal(value(s, 'Phone'), '', 'REGRESSION: the mobile drawn as the phone, an edit of it stored as the phone');
    assert.ok(s.text().includes('Mobile: 555-9'));
    assert.ok(did.asked.some((a) => a.path === 'audit-log?entityId=usr_t'));
    assert.ok(s.text().includes('user role changed — Role User → Manager'));
    const bad = await member({ on: (m, p) => (p.startsWith('audit-log?') ? json(500, { error: 'x' }) : undefined) });
    assert.ok(bad.s.text().includes('The audit log could not be read') && !bad.s.text().includes('No changes recorded yet.'));
    assert.ok((await member()).s.text().includes('No changes recorded yet.'));
});

test('UP9 what they sell, on the member\'s page and the Teams page: their own deals by id in the org, wins over quota beside Pace; not read is said, never $0; a manager on the list is one member', async () => {
    const f = quarterFigures([TESS], DEALS, { orgId: ORG, settings: { fiscalYearStart: '1' } });
    assert.deepEqual([f.open, f.openArr, f.quota, f.attainPct], [1, 700, 1000, 25]);
    const { s } = await member();
    assert.ok(s.text().includes(`Pipeline $700`) && s.text().includes(attainWords(f)) && attainWords(f).includes('of pace'), 'REGRESSION: a dash for everyone');
    const none = await member({ deals: [] }, 'Ann Admin');
    assert.ok(none.s.text().includes('Not a Sales Rep, and owns no deals.'));
    const loading = await member({ loads: { users: READ, settings: READ, profile: READ, opportunities: { error: 'The server returned 502.' } } });
    assert.ok(!loading.s.text().includes('Pipeline $') && loading.s.text().includes('could not be loaded'));

    const waits = (await open('teams', { loads: { users: READ, settings: READ, profile: READ } })).s.text();
    assert.ok(waits.includes('Loading') && !waits.includes('$'), 'REGRESSION: figures over deals not read');
    const teams = (await open('teams')).s.text();
    assert.ok(teams.includes('$800') && teams.includes(usd(1000)) && teams.includes('25%') && teams.includes('of pace'), teams);
    assert.match(teams, /East\s+B?B?\s*Bob Boss\s+2\s+\$800/, 'REGRESSION: a manager who is on the list counted twice');
    // A team's percent is its sums': 250 of 1,000 and 0 of 3,000.
    const two = quarterFigures([TESS, { ...TESS, id: 'usr_z', ...plan(3000) }], DEALS, { orgId: ORG, settings: { fiscalYearStart: '1' } });
    assert.equal(two.attainPct, 6);

    // The company's fiscal year and its monthly quotas, as Sales Manager reads them.
    const at = new Date(2026, 10, 10), months = [600, 0, 0, 600, 0, 0, 600, 0, 0, 600, 0, 0];
    const fy = { ...TESS, quotaPlans: { 2027: { annual: 2400, quarters: [600, 600, 600, 600], months } } };
    const read = (settings) => { const r = quarterFigures([fy], [{ id: 'w', orgId: ORG, ownerId: 'usr_t', stage: 'Closed Won', arr: '300', wonDate: '2026-10-20' }], { orgId: ORG, settings, now: at }); return [r.label, r.quota, r.attainPct, r.pacePct]; };
    assert.deepEqual(read({ fiscalYearStart: '10', quotaPeriods: 'months' }), ['Q1 FY2027', 600, 50, 50]);
    assert.deepEqual(read({ fiscalYearStart: '10' }).slice(1), [600, 50, 112]);
    assert.equal(read({ fiscalYearStart: '1' })[1], 0);
    // A team's figures are of its members by team id, one on no list and one deactivated too.
    const off = row('usr_o', 'Olive Off', { active: false, team: 'East', teamId: 't1' });
    const four = (await open('teams', { users: [TESS, BOB, ANN, off], deals: [...DEALS, { id: 'd5', orgId: ORG, ownerId: 'usr_o', stage: 'Proposal', arr: '40' }] })).s.text();
    assert.ok(four.includes('$840'), four);
});

test('UP9b the Teams page draws attainment in its pace\'s colour: ahead of pace never red, the early days quiet, far behind red', async (t) => {
    const colour = async (day, won) => {
        t.mock.timers.enable({ apis: ['Date'], now: new Date(`${day}T12:00:00`) });
        try {
            const { s } = await open('teams', { users: [{ ...TESS, ...plan(1000) }, BOB, ANN], deals: [{ id: 'w', orgId: ORG, ownerId: 'usr_t', stage: 'Closed Won', arr: String(won), wonDate: day }] });
            return s.all((n) => n.type === 'span' && s.textOf(n) === `${won / 10}%`)[0].props.style.color;
        } finally { t.mock.timers.reset(); }
    };
    const red = await colour('2026-11-10', 100);
    assert.equal(red, B.T.danger);
    assert.equal(await colour('2026-11-10', 500), B.T.ok, 'REGRESSION: a team ahead of pace drawn red for half the quarter');
    assert.equal(await colour('2026-10-05', 0), B.T.inkMid, 'the early days count against no one');
});

test('UP10 deactivated with an edit unsaved: the guard asks before the list, and Stay shows the member as they are now', async () => {
    const { s, did } = await member();
    s.type(s.field('Job title'), 'Lead'); s.press(s.button('Deactivate'));
    await settled(did.confirms[0].go()); await s.turns(12);
    assert.ok(onPage(s) && s.text().includes('Unsaved changes'), 'REGRESSION: the list, and the edit gone');
    s.press(s.all((n) => n.type === 'button' && /^(Stay|Keep)/.test(s.textOf(n)))[0]);
    assert.ok(s.button('Reactivate'));
});

test('UP11 a read asked for before a Deactivate or a Reactivate, landed after it, never puts the member back; a failed one after it neither', async () => {
    for (const [press, was, next] of [['Deactivate', true, 'Reactivate'], ['Reactivate', false, 'Deactivate']]) {
        const gate = later(), tess = { ...TESS, active: was }; let first = true;
        const { s, did } = await member({ early: true, users: [tess, BOB, ANN], on: (m, p) => {
            if (m === 'PUT') return json(200, { user: { ...tess, active: !was } });
            if (m === 'GET' && p === 'users') { if (!first) return json(502, null); first = false; return gate; }
        } });
        s.type(s.field('Job title'), 'Lead'); s.press(s.button(press));
        await settled(did.confirms[0].go()); await s.turns(12);
        gate.done(json(200, { users: [tess, BOB, ANN] })); await s.turns(12);
        assert.equal(did.settings.users.find((u) => u.id === 'usr_t').active, !was, 'REGRESSION: the roster put back');
        assert.ok(s.button(next) && value(s, 'Job title') === 'Lead', 'and the page');
    }
});

test('UP12 a manager picked while a refused one is out stays picked', async () => {
    const CAL = row('usr_c', 'Cal Chief', { role: 'Manager', userType: 'Manager' }), gate = later();
    const { s, puts } = await member({ users: [{ ...TESS, manager: 'Ann Admin', managerId: 'usr_a' }, BOB, ANN, CAL], on: (m) => (m === 'PUT' && puts().length === 1 ? gate : undefined) });
    const pick = (name) => { s.press(s.one((n) => /^Remove /.test(n.props.title || ''), 'the chip')); s.type(search(s), name); s.press(s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n) === name).at(-1)); };
    pick('Bob Boss'); s.press(s.button('Save changes')); await s.turns(4);
    pick('Cal Chief');
    gate.done(json(404, { error: 'Gone.', field: 'managerId' })); await s.turns(12);
    s.press(s.button('Save changes')); await s.turns(12);
    assert.deepEqual(puts()[1], { id: 'usr_t', manager: 'Cal Chief', managerId: 'usr_c' }, 'REGRESSION: the refusal of one pick undid the next');
});

test('UP13 two team moves, the second made while the first is out: the second is built on the list the first left, with its token', async () => {
    const gate = later();
    const { s, did, puts } = await member({ on: (m, p) => {
        if (m === 'PUT' && p === 'users' && puts().length === 1) return gate;
        if (m === 'PUT' && p === 'settings') return json(200, { success: true, revs: { teams: `T${puts('settings').length}` } });
    } });
    s.type(s.field('Team'), 't2'); s.press(s.button('Save changes')); await s.turns(4);
    s.type(s.field('Team'), '');
    s.press(crumb(s)); s.press(s.button('Save changes and continue')); await s.turns(4);
    gate.done(json(200, { user: { ...TESS, team: 'West', teamId: 't2' } })); await s.turns(30);
    assert.deepEqual(puts('settings').map((b) => [b.teams.map((t) => t.repIds), b.ifRevs]), [[[['usr_b'], ['usr_t']], { teams: null }], [[['usr_b'], []], { teams: 'T1' }]],
        'REGRESSION: the second move sent on the list as the page opened, refused as another\'s change');
    assert.ok(!onPage(s));
});

test('UP15 a team save whose answer is lost still owes the lists: the row read again names it, Save stays, and one more press moves them', async () => {
    for (const [lost, landed] of [['502', true], ['thrown', true], ['502', false], ['400', false]]) {
        const { s, did, puts } = await member({ on: (m, p, b, d) => {
            if (m === 'PUT' && p === 'settings') return json(200, { success: true, revs: {} });
            if (m !== 'PUT' || p !== 'users' || puts().length > 1) return;
            if (landed) d.stored = d.stored.map((u) => (u.id === b.id ? { ...u, ...b } : u));
            if (lost === 'thrown') throw new TypeError('Failed to fetch');
            return json(Number(lost), lost === '400' ? { error: 'No.' } : null);
        } });
        s.type(s.field('Team'), 't2'); s.press(s.button('Save changes')); await s.turns(12); await s.turns(12);   // the answer, then the row read again
        assert.equal(did.dirtyRef.current, true, 'REGRESSION: the lists left naming the old team, and nothing here to mend it');
        if (lost !== '400') assert.ok(s.text().includes('may have been saved') && s.text().includes('Save changes tries again.'));
        s.press(s.button('Save changes')); await s.turns(16);
        assert.equal(puts().length, landed ? 1 : 2, 'a row that landed is not sent again');
        assert.deepEqual(puts('settings').map((b) => b.teams.map((t) => t.repIds)), [[['usr_b'], ['usr_t']]]);
        assert.equal(did.dirtyRef.current, false);
    }
    // The old team picked back: the row not read again since may hold the new one, so the pick is sent and the lists follow it;
    // read again and never changed, there is nothing to send, and no list moves.
    for (const [landed, readFails] of [[true, true], [false, false]]) {
        let down = false;
        const { s, did, puts } = await member({ on: (m, p, b, d) => {
            if (m === 'PUT' && p === 'settings') return json(200, { success: true, revs: {} });
            if (m === 'GET' && p === 'settings') return json(200, { settings: { teams: TEAMS } });   // read before "already there" is believed (§0.408)
            if (m === 'GET' && p === 'users' && down) return json(502, null);
            if (m !== 'PUT' || p !== 'users' || puts().length > 1) return;
            if (landed) d.stored = d.stored.map((u) => (u.id === b.id ? { ...u, ...b } : u));
            down = readFails;
            return json(502, null);
        } });
        s.type(s.field('Team'), 't2'); s.press(s.button('Save changes')); await s.turns(12); await s.turns(12);
        s.type(s.field('Team'), 't1'); down = false; s.press(s.button('Save changes')); await s.turns(12); await s.turns(12);
        assert.deepEqual([puts().map((b) => b.teamId), did.stored.find((u) => u.id === 'usr_t').teamId], [landed ? ['t2', 't1'] : ['t2'], 't1'], 'REGRESSION: "Changes saved" over a row on the other team');
        assert.deepEqual([puts('settings').length, did.dirtyRef.current], [0, false], 'REGRESSION: the lists moved to a team they never joined');
    }
});

test('UP16 a Deactivate or a Delete answered once another page is open neither asks over it nor closes it', async () => {
    for (const [press, method, more, answer] of [['Deactivate', 'PUT', {}, { user: { ...TESS, active: false } }], ['Delete user', 'DELETE', {}, { success: true, lists: {} }],
        ['Reactivate', 'PUT', { active: false }, { user: TESS }], ['Revoke invite', 'POST', { active: false, status: 'Invited', clerkUserId: null }, { success: true, revoked: true, removedRowId: 'usr_t', lists: {} }]]) {
        const gate = later();
        const { s, did } = await member({ users: [{ ...TESS, ...more }, BOB, ANN], on: (m, p) => (m === method && !p.startsWith('users-sync') ? gate : undefined) });
        s.press(s.button(press)); const answered = did.confirms[0]?.go(); await s.turns(2);
        s.press(crumb(s));
        s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n).includes('Bob Boss')).at(-1)); await s.turns(12);
        s.type(s.field('Job title'), 'VP typed');
        gate.done(json(200, answer));
        await settled(answered); await s.turns(12);
        assert.ok(!s.text().includes('Unsaved changes'), `REGRESSION: ${press} asks over a page it is not about`);
        assert.deepEqual([onPage(s) && value(s, 'Job title'), did.dirtyRef.current], ['VP typed', true], `REGRESSION: ${press} closes it, the edit gone`);
    }
});

test('UP17 the guard\'s words after a save: a part that landed is never "did not go through"; with nothing left to save nothing is "still here", and it continues', async () => {
    const leave = async (on, type) => {
        const out = await member({ on }), { s } = out;
        type(s); s.press(crumb(s)); s.press(s.button('Save changes and continue')); await s.turns(12); await s.turns(12);
        return out;
    };
    const both = (s) => { s.type(s.field('Job title'), 'Lead'); s.type(s.field('Role'), 'Manager'); };
    for (const status of [502, 400]) {
        const { s } = await leave((m, p) => (p === 'user-role' ? json(status, status === 400 ? { error: 'No.' } : null) : undefined), both);
        assert.ok(onPage(s) && s.text().includes('Part of the save went through') && s.text().includes('What is not saved is still here.') && !s.text().includes('did not go through'), `REGRESSION: ${status} on the role denies the part that landed`);
    }
    // Saved by its own press while the dialog stood open: nothing is unsaved, and nothing says so.
    const gate = later(), open = await member({ on: (m, p) => (m === 'PUT' && p === 'users' ? gate : undefined) });
    open.s.type(open.s.field('Job title'), 'Lead'); open.s.press(open.s.button('Save changes')); await open.s.turns(2);
    open.s.press(crumb(open.s)); gate.done(json(200, { user: { ...TESS, title: 'Lead' } })); await open.s.turns(12); await open.s.turns(12);
    assert.ok(open.s.text().includes('Your changes were saved') && !/have not been saved|Discard changes/.test(open.s.text()), open.s.text().slice(0, 400));
    open.s.press(open.s.button('Continue')); await open.s.turns(12);
    assert.ok(!onPage(open.s));
    const role = await leave((m, p) => (p === 'user-role' ? json(502, null) : undefined), (s) => s.type(s.field('Role'), 'Manager'));
    assert.ok(role.s.text().includes('The save may have gone through') && role.s.text().includes('Your changes are still here.'));
    const back = await leave((m, p) => (m === 'PUT' && p === 'users' ? json(400, { error: 'Gone.', field: 'teamId' }) : undefined), (s) => s.type(s.field('Team'), 't2'));
    const words = back.s.text();
    assert.ok(words.includes('The save did not go through') && !words.includes('still here') && !words.includes('have not been saved'), 'REGRESSION: a pick put back said to be still unsaved');
    back.s.press(back.s.button('Continue')); await back.s.turns(12);
    assert.ok(!onPage(back.s));
});

test('UP18 the Users, Teams and Territories tables: the header and every row share one set of columns, none sized by its words — a long name moved its row, or had no room', async () => {
    for (const [panel, tracks] of [['users', 8], ['teams', 9], ['territories', 10]]) {
        const { s } = await open(panel, { territories: [T_WEST, T_EAST] });
        const cols = s.all((n) => typeof n.type === 'string' && String(n.props.style?.gridTemplateColumns || '').replace(/, /g, ',').split(' ').length === tracks).map((n) => n.props.style.gridTemplateColumns);
        assert.ok(cols.length >= 3, panel);
        assert.equal(new Set(cols).size, 1, panel);
        assert.ok(!/(^|[ ])[0-9.]+fr/.test(cols[0].replace(/, /g, ',')), `REGRESSION: ${panel}: ${cols[0]}`);
        if (panel === 'territories') assert.match(cols[0], /^24px minmax\([1-9]\d+px/, 'the name keeps a floor');
    }
});

// ── The Teams page and the lists behind it (state §0.408, the batch plan's step 61) ──
const EAST = TEAMS[0], WEST = { ...TEAMS[1], territory: 'PAC', vertical: 'Health' };
const LONE = row('usr_l', 'Lone Rep', { team: null, teamId: null });
const IVY = row('usr_i', 'Ivy New', { active: false, status: 'Invited', clerkUserId: null, team: null, teamId: null });
const OFF = row('usr_o', 'Olive Off', { active: false });
const card = (s) => s.text().split('Unassigned users')[1];
const popover = (s) => s.one((n) => n.props.style?.position === 'fixed' && s.text().includes('Assign to team') && s.textOf(n).startsWith('Assign to team'), 'the Assign window');
const assign = async (s, name, team) => {
    const line = s.all((n) => n.type === 'div' && s.textOf(n).startsWith(`${name[0]}`) && s.textOf(n).includes(name) && s.all((b) => b.type === 'button' && s.textOf(b) === 'Assign to team', [n]).length === 1).at(-1);
    s.press(s.all((b) => b.type === 'button', [line]).at(-1));
    s.press(s.all((b) => b.type === 'button' && s.textOf(b).startsWith(team), [popover(s)])[0]); await s.turns(16);
};
const openTeam = (s, name) => s.press(s.all((n) => n.type === 'div' && n.props.onClick && n.props.style?.gridTemplateColumns && s.textOf(n).includes(name))[0]);
const tick = (s, name) => s.all((n) => n.type === 'div' && n.props.onClick && n.props.style?.userSelect === 'none' && s.textOf(n).includes(name))[0];
const ticked = (s, name) => s.textOf(tick(s, name)).includes('✓');
const saveTeam = async (s) => { s.press(s.button('Save changes')); await s.turns(16); };

test('UP19 a member an old list holds by their Clerk id comes off it when moved, on their page and by Assign; on the team picked they are listed once, by app id', async () => {
    const teams = [{ ...EAST, repIds: ['user_usr_t', 'user_gone'] }, { ...WEST, repIds: ['usr_b', 'user_usr_t'] }], moved = [['user_gone'], ['usr_b', 'usr_t']];
    const page = await member({ teams, on: kept(teams, undefined, null) });
    page.s.type(page.s.field('Team'), 't2'); page.s.press(page.s.button('Save changes')); await page.s.turns(16);
    assert.deepEqual(page.puts('settings').map(listsIn), [moved], 'REGRESSION: still on the old team\'s list, counted on both');
    const at = await open('teams', { teams, users: [{ ...TESS, team: null, teamId: null }, BOB, ANN], on: kept(teams, undefined, null) });
    await assign(at.s, 'Tess Rep', 'West');
    assert.deepEqual(at.puts('settings').map(listsIn), [moved]);
    assert.deepEqual(at.puts(), [{ id: 'usr_t', team: 'West', teamId: 't2', territory: 'PAC', vertical: 'Health' }]);
    assert.match(at.s.text(), /East\s+B?B?\s*Bob Boss\s+1\s/, 'East is its manager alone');
});

test('UP20 a member\'s page moves them on the list as it stands: one its copy says is done is read again; unread, the move is owed; a team gone since is said, nothing owed', async () => {
    // Her row says East, this page's East lists her, and another tab has put her on West since.
    const users = [{ ...TESS, team: 'West', teamId: 't2' }, BOB, ANN], stored = [{ ...EAST, repIds: ['usr_b'] }, { ...WEST, repIds: ['usr_t'] }];
    const back = async (server) => { const out = await member({ users, on: server }); out.s.type(out.s.field('Team'), 't1'); out.s.press(out.s.button('Save changes')); await out.s.turns(16); return out; };
    const server = kept(stored), a = await back(server);
    assert.deepEqual(sent(a.did), ['PUT users', 'GET settings', 'PUT settings'], 'REGRESSION: "already listed" on a stale tab, and nothing sent');
    assert.deepEqual([listsIn(a.puts('settings')[0]), a.puts('settings')[0].ifRevs, a.did.dirtyRef.current], [[['usr_b', 'usr_t'], []], { teams: 'TL' }, false]);
    const held = await back(kept(TEAMS));
    assert.deepEqual([sent(held.did), held.did.dirtyRef.current], [['PUT users', 'GET settings'], false], 'the stored list holds her: nothing written');
    let down = true;
    const blind = await back(kept(stored, (m, p) => (m === 'GET' && p === 'settings' && down ? json(502, null) : undefined)));
    assert.ok(blind.s.text().includes('Saved, but the team list could not be read. Save changes tries the list again.') && blind.did.dirtyRef.current);
    down = false; blind.s.press(blind.s.button('Save changes')); await blind.s.turns(16);
    assert.deepEqual([listsIn(blind.puts('settings')[0]), blind.puts().length, blind.did.dirtyRef.current], [[['usr_b', 'usr_t'], []], 1, false]);
    // East deleted between her row's save and the list's: she is off West, on none — said, and nothing waits.
    const gone = await back(kept([{ ...WEST, repIds: ['usr_t'] }]));
    assert.ok(gone.s.text().includes('Saved, but that team is no longer on the team list. Pick another.'), 'REGRESSION: a team gone since read as "already on it", and nothing said');
    assert.deepEqual([listsIn(gone.puts('settings')[0]), gone.did.dirtyRef.current], [[[]], false]);
    const refused = await member({ on: kept([{ ...EAST, repIds: ['usr_b'] }]) });
    refused.s.type(refused.s.field('Team'), 't2'); refused.s.press(refused.s.button('Save changes')); await refused.s.turns(16);
    assert.ok(refused.s.text().includes('Pick another.') && !refused.did.dirtyRef.current, 'refused as stale, the same');
    // Only the list still owed, and its team gone by the next press: nothing waits, so nothing "did not go through".
    let lost = true;
    const owed = await member({ on: kept([{ ...EAST, repIds: ['usr_b'] }], (m, p) => (lost && m === 'PUT' && p === 'settings' ? json(502, null) : undefined)) });
    owed.s.type(owed.s.field('Team'), 't2'); owed.s.press(owed.s.button('Save changes')); await owed.s.turns(16);
    lost = false; owed.s.press(crumb(owed.s)); owed.s.press(owed.s.button('Save changes and continue')); await owed.s.turns(16);
    assert.ok(owed.s.text().includes('Pick another.') && !owed.did.dirtyRef.current && !owed.s.text().includes('did not go through'), 'REGRESSION: "Saved, but…" on the page and "did not go through" over it');
});

test('UP20b a read of the list answered after an org switch sets and sends nothing; a save waiting on one that only read the list sends that list\'s token', async () => {
    const gate = later(), users = [{ ...TESS, team: 'West', teamId: 't2' }, BOB, ANN];
    const away = await member({ users, on: kept(TEAMS, (m, p) => (m === 'GET' && p === 'settings' ? gate : undefined)) });
    away.s.type(away.s.field('Team'), 't1'); away.s.press(away.s.button('Save changes')); await away.s.turns(8);
    B.setRequestOrg('org_b'); gate.done(json(200, { settings: { teams: [] } })); await away.s.turns(12);
    assert.deepEqual([away.did.settings.teams, away.puts('settings')], [TEAMS, []]);
    const wait = later(), server = kept(TEAMS, (m, p) => (m === 'GET' && p === 'settings' && wait.once ? undefined : m === 'GET' && p === 'settings' ? (wait.once = true, wait) : undefined));
    const two = await member({ users, on: server });
    two.s.type(two.s.field('Team'), 't1'); two.s.press(two.s.button('Save changes')); await two.s.turns(8);
    two.s.type(two.s.field('Team'), 't2');
    two.s.press(crumb(two.s)); two.s.press(two.s.button('Save changes and continue')); await two.s.turns(4);
    wait.done(json(200, { settings: { teams: TEAMS, revs: { teams: 'TL' } } })); await two.s.turns(40);
    assert.deepEqual(two.puts('settings').map((b) => [listsIn(b), b.ifRevs]), [[[['usr_b'], ['usr_t']], { teams: 'TL' }]], 'REGRESSION: the token the page opened with, refused as another\'s change');
    assert.ok(!onPage(two.s));
});

test('UP21 an invited member can be put on a team: under Unassigned and in the team window, marked; never counted among the members with access; a deactivated one offered nowhere', async () => {
    const users = [TESS, BOB, ANN, IVY, OFF], teams = [EAST, WEST];
    const { s, puts } = await open('teams', { users, teams, on: kept(teams, undefined, null) });
    assert.ok(/Ivy New .*· Invited/.test(card(s)) && !card(s).includes('Olive Off'), 'REGRESSION: the Invite page sends the Admin here, and she is not here');
    await assign(s, 'Ivy New', 'West');
    assert.deepEqual([puts('settings').map(listsIn), puts()], [[[EAST.repIds, ['usr_i']]], [{ id: 'usr_i', team: 'West', teamId: 't2', territory: 'PAC', vertical: 'Health' }]]);
    assert.match(s.text(), /West .*0 \+ ?1 invited/, 'no access yet, so not a member counted');
    assert.ok(card(s).includes('None — every member is in a team. ✓'));
    openTeam(s, 'West');
    assert.ok(ticked(s, 'Ivy New') && s.textOf(tick(s, 'Ivy New')).includes('Invited') && s.text().includes('Members (1 selected)') && !tick(s, 'Olive Off'));
    s.press(tick(s, 'Ivy New')); await saveTeam(s);
    assert.deepEqual([listsIn(puts('settings')[1]), puts()[1]], [[EAST.repIds, []], { id: 'usr_i', team: '', teamId: '', territory: '', vertical: '' }]);
    // Her row names West and its list lacks her: the tick sends the list alone.
    const named = await open('teams', { users: [TESS, BOB, ANN, { ...IVY, team: 'West', teamId: 't2' }], teams, on: kept(teams, undefined, null) });
    assert.ok(card(named.s).includes('Their team “West” does not list them as a member.'), 'REGRESSION: "add them on the Teams page", and she is nowhere on it');
    openTeam(named.s, 'West'); named.s.press(tick(named.s, 'Ivy New')); await saveTeam(named.s);
    assert.deepEqual([listsIn(named.puts('settings')[0]), named.puts()], [[EAST.repIds, ['usr_i']], []]);
});

test('UP22 the team window offers whoever the list holds, a Manager too, each with their role; a Manager on no list is not offered', async () => {
    const tia = row('usr_x', 'Tia Tech', { role: 'Technician', userType: 'Technician' }), cal = row('usr_c', 'Cal Chief', { role: 'Manager', userType: 'Manager' });
    const teams = [EAST, { ...WEST, repIds: ['usr_c'] }], users = [TESS, BOB, ANN, tia, { ...cal, team: 'West', teamId: 't2' }];
    const { s, puts } = await open('teams', { users, teams, on: kept(teams, undefined, null) });
    openTeam(s, 'East');
    assert.ok(ticked(s, 'Tess Rep') && ticked(s, 'Bob Boss') && s.text().includes('Members (2 selected)') && !s.text().includes('Sales Reps'), 'REGRESSION: a Manager on the list neither drawn nor counted');
    assert.ok(s.textOf(tick(s, 'Tia Tech')).includes('Technician') && !/Sales Rep|User/.test(s.textOf(tick(s, 'Tess Rep'))));
    assert.ok(!tick(s, 'Cal Chief') && !tick(s, 'Ann Admin'));
    s.press(tick(s, 'Bob Boss'));
    assert.ok(tick(s, 'Bob Boss') && !ticked(s, 'Bob Boss'), 'one unticked by mistake can be ticked again');
    await saveTeam(s);
    assert.deepEqual([listsIn(puts('settings')[0])[0], puts()], [['usr_t'], []], 'he still manages it: his row stands');
    await s.turns(12);
    assert.ok(!card(s).includes('Bob Boss') && !card(s).includes('Checking'), 'and as its manager he is on it');
    openTeam(s, 'West'); s.press(tick(s, 'Cal Chief')); await saveTeam(s);
    assert.deepEqual(puts(), [{ id: 'usr_c', team: '', teamId: '', territory: '', vertical: '' }]);
});

test('UP23 a member whose team is gone from the list is under Unassigned, said why, by id; a Delete whose member row is refused puts them there at once', async () => {
    const lost = { ...TESS, team: 'North', teamId: 't_gone' }, teams = [EAST, { ...WEST, name: 'North' }];
    const { s, puts } = await open('teams', { users: [lost, BOB, ANN], teams: [{ ...EAST, repIds: ['usr_b'] }, teams[1]], on: kept([{ ...EAST, repIds: ['usr_b'] }, teams[1]], undefined, null) });
    assert.ok(card(s).includes('Tess Rep') && card(s).includes('Their team “North” is no longer on the team list.') && s.text().includes('1 unassigned') && !card(s).includes('✓'), 'REGRESSION: on no team, and nowhere on the page');
    assert.ok(!card(s).includes('Bob Boss'));
    await assign(s, 'Tess Rep', 'North');
    assert.deepEqual([listsIn(puts('settings')[0]), puts()[0].teamId, card(s).includes('Tess Rep')], [[['usr_b'], ['usr_t']], 't2', false]);
    const del = await open('teams', { on: kept(TEAMS, (m, p, b) => (m === 'PUT' && p === 'users' && b.id === 'usr_t' ? json(400, { error: 'No.' }) : undefined), null) });
    del.s.press(del.s.all((n) => n.type === 'button' && del.s.textOf(n) === '⋯')[0]); del.s.press(del.s.button('Delete team'));
    await settled(del.did.confirms[0].go()); await del.s.turns(12); await del.s.turns(12);
    assert.ok(card(del.s).includes('Their team “East” is no longer on the team list.') && card(del.s).includes('Bob Boss'));
});

test('UP24 a member ticked onto a team in its window comes off their old one in the same save, so the old team\'s next save never takes them back', async () => {
    for (const mine of ['usr_t', 'user_usr_t']) {
        const teams = [{ ...EAST, repIds: [mine, 'usr_b'] }, WEST];
        const { s, puts } = await open('teams', { teams, on: kept(teams, undefined, null) });
        openTeam(s, 'West'); s.press(tick(s, 'Tess Rep')); await saveTeam(s);
        assert.deepEqual([puts('settings').map(listsIn), puts().map((b) => [b.id, b.teamId])], [[[['usr_b'], ['usr_t']]], [['usr_t', 't2']]], 'REGRESSION: on both teams, counted on each');
        openTeam(s, 'East'); s.press(s.all((n) => n.type === 'button' && n.props.style?.background === '#3a5a7a')[0]); await saveTeam(s);
        assert.deepEqual([puts('settings').length, puts().length], [2, 1], 'REGRESSION: a colour change on the old team moved her back');
    }
    // An old Clerk entry unticked and ticked again is a join like any other: her row moves, so East's list lets her go.
    const both = [{ ...EAST, repIds: ['usr_t', 'usr_b'] }, { ...WEST, repIds: ['user_usr_t'] }], again = await open('teams', { teams: both, on: kept(both, undefined, null) });
    openTeam(again.s, 'West'); again.s.press(tick(again.s, 'Tess Rep')); again.s.press(tick(again.s, 'Tess Rep')); await saveTeam(again.s);
    assert.deepEqual([listsIn(again.puts('settings')[0]), again.puts().map((b) => b.teamId)], [[['usr_b'], ['usr_t']], ['t2']], 'REGRESSION: her row on West, and East still lists her');
    // Ticked, her row refused, unticked and saved: on no list, her row on East — said under Unassigned, and Assign puts both right.
    let no = true;
    const left = await open('teams', { on: kept(TEAMS, (m, p) => (no && m === 'PUT' && p === 'users' ? json(400, { error: 'No.' }) : undefined), null) });
    openTeam(left.s, 'West'); left.s.press(tick(left.s, 'Tess Rep')); await saveTeam(left.s);
    no = false; left.s.press(tick(left.s, 'Tess Rep')); await saveTeam(left.s);
    assert.ok(card(left.s).includes('Their team “East” does not list them as a member.') && !card(left.s).includes('Bob Boss'), 'REGRESSION: on no list, and nowhere on the page');
    await assign(left.s, 'Tess Rep', 'East');
    assert.deepEqual([listsIn(left.puts('settings').at(-1)), left.puts().at(-1).teamId, card(left.s).includes('Tess Rep')], [[['usr_b', 'usr_t'], []], 't1', false]);
});

test('UP25 the list another tab renamed, taken after a refusal, renames its members on every screen', async () => {
    const latest = [{ ...EAST, name: 'East Coast' }, WEST], users = [TESS, BOB, ANN, row('usr_o', 'Olive Off', { active: false, team: 'East', teamId: 't1' })];
    const { s, did } = await open('teams', { users, on: kept(latest) });
    openTeam(s, 'East'); s.press(tick(s, 'Tess Rep')); await saveTeam(s);
    assert.ok(s.text().includes('The team list changed since this page loaded'));
    assert.deepEqual(did.settings.users.map((u) => u.team), ['East Coast', 'East Coast', undefined, 'East Coast'], 'REGRESSION: the new list beside the old name');
});

test('UP26 the overview\'s Teams card and the page count the same teams', async () => {
    const teams = [EAST, WEST, { id: 't3', name: 'West', repIds: [] }];
    assert.ok((await open('teams', { teams })).s.text().includes('3 teams'));
    assert.ok((await open(undefined, { teams })).s.text().includes('3 teams'), 'REGRESSION: the names members hold counted, not the teams');
});

test('UP28 a team window left open by one member\'s refusal, changed and saved again, undoes what the first save wrote on the others', async () => {
    const no = (id) => { const at = { on: true }; return Object.assign((m, p, b) => (at.on && m === 'PUT' && p === 'users' && b.id === id ? json(400, { error: 'No.' }) : undefined), { at }); };
    const off = { id: 'usr_t', team: '', teamId: '', territory: '', vertical: '' };
    for (const made of [false, true]) {
        const lone = no('usr_l'), teams = made ? [EAST] : TEAMS, { s, puts } = await open('teams', { teams, users: [TESS, BOB, ANN, LONE], on: kept(teams, lone, null) });
        if (made) { s.press(s.button('New team')); s.type(s.one((n) => n.props.placeholder === 'e.g. SMB West', 'the name'), 'North'); } else openTeam(s, 'West');
        const go = async () => { s.press(s.all((n) => n.type === 'button' && /^(Save changes|Create team)$/.test(s.textOf(n)))[0]); await s.turns(16); };
        s.press(tick(s, 'Tess Rep')); s.press(tick(s, 'Lone Rep')); await go();
        s.press(tick(s, 'Tess Rep')); s.press(tick(s, 'Lone Rep')); await go();
        assert.deepEqual(puts().at(-1), off, `REGRESSION: on no list, her row still on the team (${made ? 'new' : 'edit'})`);
    }
    // A refusal on each save, then a third: what the first wrote is still undone.
    const inTurn = (...ids) => (m, p, b) => (m === 'PUT' && p === 'users' && b.id === ids[0] ? (ids.shift(), json(400, { error: 'No.' })) : undefined);
    const third = await open('teams', { users: [TESS, BOB, ANN, LONE], on: kept(TEAMS, inTurn('usr_l', 'usr_t'), null) });
    openTeam(third.s, 'West'); third.s.press(tick(third.s, 'Tess Rep')); third.s.press(tick(third.s, 'Lone Rep')); await saveTeam(third.s);
    third.s.press(tick(third.s, 'Tess Rep')); await saveTeam(third.s); await saveTeam(third.s);
    assert.deepEqual([third.did.stored[0].teamId, third.did.stored[3].teamId], ['', 't2'], 'REGRESSION: closed as saved, her row on a team she was taken off');
    // An answer that proves nothing may have landed: undone, and done again, whatever this copy says.
    for (const [team, who, clicks, end] of [['West', 'Lone Rep', 1, ''], ['West', 'Lone Rep', 2, 't2'], ['East', 'Tess Rep', 1, 't1']]) {
        let lost = clicks;
        const unsure = await open('teams', { users: [TESS, BOB, ANN, LONE], on: kept(TEAMS, (m, p, b, d) => { if (!lost || m !== 'PUT' || p !== 'users') return undefined; lost--; d.stored = d.stored.map((u) => (u.id === b.id ? { ...u, ...b } : u)); return json(502, {}); }, null) });
        openTeam(unsure.s, team);
        for (let i = 0; i <= clicks; i++) { unsure.s.press(tick(unsure.s, who)); await saveTeam(unsure.s); }
        assert.equal(unsure.did.stored.find((u) => u.name === who).teamId, end, `REGRESSION: saved ${clicks + 1} times, the list and her row disagree`);
    }
    // Its territory changed, one row refused, the territory put back: the row that had landed goes back too.
    const bob = no('usr_b'), teams = [{ ...EAST, territory: 'NAM' }, WEST], place = await open('teams', { teams, territories: [{ id: 'e', name: 'EU' }, { id: 'n', name: 'NAM' }], on: kept(teams, bob, null) });
    openTeam(place.s, 'East');
    const pick = (name) => place.s.type(place.s.all((n) => n.type === 'select' && place.s.textOf(n).includes('NAM'))[0], name);
    pick('EU'); await saveTeam(place.s); pick('NAM'); bob.at.on = false; await saveTeam(place.s);
    assert.deepEqual(place.did.stored.find((u) => u.id === 'usr_t').territory, 'NAM', 'REGRESSION: the list says NAM, her profile EU');
});
test('UP29 a team renamed and named back in one window reads by its name on every member; a plain rename reaches an inactive one too', async () => {
    const users = [TESS, BOB, ANN, row('usr_o', 'Olive Off', { active: false, team: 'East', teamId: 't1' })], names = (did) => did.settings.users.map((u) => u.team);
    const { s, did } = await open('teams', { users: [...users, LONE], on: kept(TEAMS, (m, p, b) => (m === 'PUT' && p === 'users' && b.id === 'usr_l' ? json(400, { error: 'No.' }) : undefined), null) });
    const field = () => s.one((n) => n.props.placeholder === 'e.g. SMB West', 'the name');
    openTeam(s, 'East'); s.type(field(), 'East Coast'); s.press(tick(s, 'Lone Rep')); await saveTeam(s);
    assert.deepEqual(names(did).slice(0, 4), ['East Coast', 'East Coast', undefined, 'East Coast']);
    s.type(field(), 'East'); s.press(tick(s, 'Lone Rep')); await saveTeam(s);
    assert.deepEqual(names(did).slice(0, 4), ['East', 'East', undefined, 'East'], 'REGRESSION: the list says East, every member East Coast');
});
test('UP30 "their team does not list them" is said only of a member list and a team list read together: one moved, or a team made, in another tab is not listed', async () => {
    const reads = (did) => did.asked.filter((a) => a.method === 'GET').map((a) => a.path).filter((p) => p === 'users' || p === 'settings');
    const moved = [{ ...EAST, repIds: ['usr_b'] }, { ...WEST, repIds: ['usr_t'] }], onWest = { ...TESS, team: 'West', teamId: 't2' };
    // A stale refusal takes the latest list alone.
    const stale = await open('teams', { stored: [onWest, BOB, ANN], on: kept(moved) });
    assert.deepEqual(reads(stale.did), [], 'none to check: nothing read');
    openTeam(stale.s, 'East'); stale.s.press(tick(stale.s, 'Bob Boss')); await saveTeam(stale.s); await stale.s.turns(24);
    assert.ok(!card(stale.s).includes('Tess Rep') && card(stale.s).includes('✓'), 'REGRESSION: said off her old team, and Assign undoes the move');
    assert.equal(stale.did.settings.users[0].teamId, 't2');
    // This tab's list older than its roster, and a team made elsewhere.
    for (const latest of [moved, [{ ...EAST, repIds: ['usr_b'] }, WEST, { id: 't3', name: 'North', repIds: ['usr_t'] }]]) {
        const her = latest.length === 3 ? { ...TESS, team: 'North', teamId: 't3' } : onWest;
        const { s, did } = await open('teams', { users: [her, BOB, ANN], on: kept(latest) }); await s.turns(12);
        assert.ok(!card(s).includes('Tess Rep') && card(s).includes('✓') && did.settings.teams === latest, `REGRESSION: ${her.team}`);
    }
    // Listed nowhere: said, once read. A read that failed says neither that nor "None".
    const true1 = { users: [onWest, BOB, ANN, LONE] };
    const said = await open('teams', { ...true1, on: kept(TEAMS) }); await said.s.turns(12);
    assert.ok(card(said.s).includes('Their team “West” does not list them as a member.') && card(said.s).includes('Lone Rep'));
    assert.deepEqual(reads(said.did), ['users', 'settings'], 'read once');
    for (const bad of ['users', 'settings']) {
        const { s, did } = await open('teams', { users: [onWest, BOB, ANN], on: kept(TEAMS, (m, p) => (m === 'GET' && p === bad ? json(502, {}) : undefined)) }); await s.turns(12);
        assert.ok(card(s).includes('could not be checked') && !card(s).includes('✓') && !card(s).includes('Their team'), `REGRESSION: ${bad} not read`);
        assert.equal(reads(did).filter((p) => p === bad).length, 1, 'and not asked again and again');
    }
    // One checked, then moved in another tab: a list taken since is read against a roster of now.
    const at = kept(TEAMS), again = await open('teams', { users: [onWest, BOB, ANN], on: at }); await again.s.turns(12);
    assert.ok(card(again.s).includes('Their team “West”'));
    again.did.stored = [TESS, BOB, ANN]; at.at.teams = [EAST, WEST]; at.at.rev = 'T9';
    openTeam(again.s, 'East'); again.s.press(tick(again.s, 'Bob Boss')); await saveTeam(again.s); await again.s.turns(24);
    assert.ok(!card(again.s).includes('Tess Rep') && card(again.s).includes('✓'), 'REGRESSION: checked once, believed for good');
    // An answer of before this page's own save is dropped, and the lists read again.
    for (const answer of [json(200, { users: [onWest, BOB, ANN, LONE] }), json(502, {})]) {
    const slow = later(); let held = true;
    const late = await open('teams', { ...true1, on: kept(TEAMS, (m, p) => (held && m === 'GET' && p === 'users' ? (held = false, slow) : undefined)) });
    assert.ok(card(late.s).includes('Checking') && !card(late.s).includes('✓') && !card(late.s).includes('Their team'));
    late.did.setSettings((prev) => ({ ...prev, users: prev.users.map((u) => (u.id === 'usr_l' ? { ...u, name: 'Lone New' } : u)) })); late.s.settle();
    late.did.stored = late.did.stored.map((u) => (u.id === 'usr_l' ? { ...u, name: 'Lone New' } : u));
    await late.s.turns(24); await late.s.turns(24);
    slow.done(answer); await late.s.turns(24);
    assert.ok(card(late.s).includes('Lone New') && card(late.s).includes('Their team “West”'), 'REGRESSION: an older answer over a newer one');
    }
});
test('UP31 a member picked as a team\'s manager comes off their old team\'s list; an Admin whose team is gone is under Unassigned, one on no team is not', async () => {
    const cal = row('usr_c', 'Cal Chief', { role: 'Manager', userType: 'Manager', team: 'East', teamId: 't1' }), teams = [{ ...EAST, repIds: ['usr_t', 'usr_b', 'usr_c'] }, WEST];
    const users = [TESS, BOB, { ...ANN, team: 'Gone', teamId: 't_gone' }, row('usr_z', 'Zed Admin', { role: 'Admin', userType: 'Admin' }), cal, { ...IVY, role: 'Manager', userType: 'Manager' }];
    const { s, puts } = await open('teams', { users, teams, on: kept(teams, undefined, null) }); await s.turns(12);
    assert.ok(card(s).includes('Ann Admin') && card(s).includes('Their team “Gone” is no longer on the team list.') && !card(s).includes('Zed Admin'), 'REGRESSION: sent here to assign them, and every member is in a team');
    openTeam(s, 'West');
    const heads = s.all((n) => n.type === 'select' && s.textOf(n).includes('Bob Boss'))[0];
    assert.ok(s.textOf(heads).includes('Cal Chief') && !s.textOf(heads).includes('Ivy New'), 'one with no access yet manages no team');
    s.type(heads, 'usr_c'); await saveTeam(s);
    assert.deepEqual([listsIn(puts('settings')[0]), puts().map((b) => [b.id, b.teamId])], [[['usr_t', 'usr_b'], []], [['usr_c', 't2']]], 'REGRESSION: on both teams');
    openTeam(s, 'East'); s.press(s.all((n) => n.type === 'button' && n.props.style?.background === '#3a5a7a')[0]); await saveTeam(s);
    assert.equal(puts().length, 1, 'REGRESSION: a colour change on the old team took him back');
});
test('UP27 an invitation whose team is gone from the list by the time it is saved: the person is named, never "Sent!"', async () => {
    const invite = async (latest, more) => {
        const out = await open('users', { teams: [EAST, WEST], on: kept(latest, (m, p, b, d) => more?.(m, p) ?? (m === 'POST' && p.startsWith('users') ? json(201, { invited: [{ ...IVY, name: 'Pat', email: 'pat@x.invalid', team: 'West', teamId: 't2' }], errors: [] }) : undefined)) }), { s } = out;
        s.press(s.button('Invite users'));
        s.type(s.one((n) => n.props.placeholder === 'user@company.com', 'the address'), 'pat@x.invalid');
        s.type(s.all((n) => n.type === 'select' && s.textOf(n).includes('West'))[0], 'West');
        s.press(s.one((n) => n.type === 'button' && /^Send 1 invite/.test(s.textOf(n)), 'Send')); await s.turns(20);
        return s.text();
    };
    const gone = await invite([EAST]);
    assert.ok(gone.includes("1 sent. Pat's team is no longer on the team list, so they are on none — assign them on the Teams page.") && !gone.includes('Sent!'), 'REGRESSION: "Sent!", and Pat on no team');
    const there = await invite([EAST, WEST]);
    assert.ok(there.includes('Sent!') && !there.includes('no longer on the team list'));
    const failed = await invite([EAST], (m, p) => (m === 'PUT' && p === 'settings' ? json(403, { error: 'No.' }) : undefined));
    assert.ok(failed.includes('The team list was not updated — ') && !failed.includes('no longer on the team list'), 'an addition that failed says only that');
});

// ── The Territories page (state §0.408, the batch plan's step 61) ──
const T_WEST = { id: 'tw', name: 'West', parent: 'NAM', rule: 'CA', ownerId: 'usr_b', repIds: [] }, T_EAST = { id: 'te', name: 'East', parent: '', rule: '', ownerId: '', repIds: [] };
const terr = async (window, territory, opts = {}) => {   // the page, and a territory's window opened from its menu
    const out = await open('territories', { territories: [T_WEST, T_EAST], ...opts }), { s } = out;
    if (window) {
        const i = out.did.settings.territories.findIndex((t) => t.name === territory);
        s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯')[i]);
        s.press(s.button(window));
    }
    return out;
};
const tickRep = (s, name) => s.press(s.all((n) => n.type === 'div' && n.props.onClick && n.props.style?.userSelect === 'none' && s.textOf(n).includes(name))[0]);
const rowOf = (s, name) => s.all((n) => n.type === 'div' && n.props.style?.cursor === 'pointer' && n.props.style.gridTemplateColumns).map((n) => ({ n, cells: n.children.map((c) => s.textOf(c)) })).find((r) => r.cells[1] === name).cells;
const save = async (s) => { s.press(s.button('Save')); await s.turns(12); };
const sentReps = (puts, id = 'tw') => puts('settings').at(-1).territories.find((t) => t.id === id).repIds;

test('TP1 a member the list holds by the Clerk id of before is ticked and counted once; an untouched Save writes them nothing; off and on again they are held by app id alone', async () => {
    const held = { territories: [{ ...T_WEST, repIds: ['user_usr_t'] }, T_EAST] };
    const { s, puts } = await terr('Assign reps', 'West', held);
    assert.ok(s.text().includes('(1 assigned)') && s.text().includes('✓ Tess Rep'), 'REGRESSION: a member on the list drawn off it');
    assert.equal(rowOf(s, 'West')[7], '1');
    await save(s);
    assert.deepEqual([sentReps(puts), puts()], [['user_usr_t'], []]);
    const again = await terr('Assign reps', 'West', held);
    tickRep(again.s, 'Tess Rep');
    assert.ok(again.s.text().includes('(0 assigned)'), 'REGRESSION: a press added a second id beside the first');
    tickRep(again.s, 'Tess Rep'); await save(again.s);
    assert.deepEqual(sentReps(again.puts), ['usr_t']);
    const odd = await terr('Assign reps', 'West', { territories: [{ ...T_WEST, repIds: ['user_usr_t', 'usr_t', 'usr_gone1', 'usr_gone2'] }] });
    assert.ok(odd.s.text().includes('(1 assigned)')); assert.equal(rowOf(odd.s, 'West')[7], '1');
});

test('TP2 one taken off is cleared, unless their profile names another territory on the list: a name renamed in another tab is cleared too', async () => {
    for (const [profile, sent, other = T_EAST] of [['West', true], ['East', false], ['Old West', true], [null, false], ['West', true, { ...T_EAST, name: 'West' }]]) {
        const { s, puts } = await terr('Assign reps', 'West', { territories: [{ ...T_WEST, repIds: ['user_usr_t'] }, other], users: [{ ...TESS, territory: profile }, BOB, ANN] });
        tickRep(s, 'Tess Rep'); await save(s);
        assert.deepEqual([sentReps(puts), puts()], [[], sent ? [{ id: 'usr_t', territory: '' }] : []], String(profile));
    }
});

test('TP3 a member on two lists keeps the territory their profile names; one it names nowhere, and one added here, take this one\'s', async () => {
    const both = [{ ...T_WEST, repIds: ['usr_t'] }, { ...T_EAST, repIds: ['usr_t'] }];
    for (const [profile, sent] of [['East', []], ['', [{ id: 'usr_t', territory: 'West' }]], ['Gone', [{ id: 'usr_t', territory: 'West' }]]]) {
        const { s, puts } = await terr('Assign reps', 'West', { territories: both, users: [{ ...TESS, territory: profile }, BOB, ANN] });
        await save(s);
        assert.deepEqual(puts(), sent, 'REGRESSION: an untouched Save moved a member of two lists — ' + profile);
    }
    // Two added, one refused: the other's new territory is on the page, and the next Save sends the refused one alone.
    let refuse = true;
    const { s, did, puts } = await terr('Assign reps', 'West', { users: [{ ...TESS, territory: 'East' }, BOB, ANN], on: (m, p, b) => (m === 'PUT' && p === 'users' && b.id === 'usr_b' && refuse ? json(400, { error: 'No.' }) : undefined) });
    tickRep(s, 'Tess Rep'); tickRep(s, 'Bob Boss'); await save(s);
    assert.ok(s.text().includes('Territory saved, but 1 user record(s) did not update: Bob Boss: No.'));
    assert.equal(did.settings.users.find((u) => u.id === 'usr_t').territory, 'West', 'REGRESSION: a row that landed drawn as it was');
    refuse = false; await save(s);
    assert.deepEqual(puts().map((b) => b.id), ['usr_t', 'usr_b', 'usr_b']);
    assert.ok(!s.text().includes('Assign reps'), 'closed');
});

test('TP8 a window left open by one member\'s refusal, changed and saved again, carries the members whose rows had landed', async () => {
    const bobNo = (m, p, b) => (m === 'PUT' && p === 'users' && b.id === 'usr_b' ? json(400, { error: 'No.' }) : undefined);
    const users = [{ ...TESS, territory: 'West' }, { ...BOB, territory: 'West' }, ANN];
    const again = await terr('Edit territory', 'West', { users, on: bobNo });
    again.s.type(again.s.field('Territory name *'), 'Mid'); await save(again.s);
    again.s.type(again.s.field('Territory name *'), 'Coast'); await save(again.s);
    assert.deepEqual(again.did.settings.users.map((u) => u.territory), ['Coast', 'West', undefined], 'REGRESSION: a member left on the name between');
    // Ticked, saved, ticked off again: off the list and off their profile.
    const off = await terr('Assign reps', 'West', { users: [{ ...TESS, territory: '' }, BOB, ANN], on: bobNo });
    tickRep(off.s, 'Tess Rep'); tickRep(off.s, 'Bob Boss'); await save(off.s);
    tickRep(off.s, 'Tess Rep'); await save(off.s);
    assert.deepEqual([sentReps(off.puts), off.did.settings.users[0].territory], [['usr_b'], ''], 'REGRESSION: off the list, still in it by their profile');
    // Two refusals in one window, one on each save: the third carries whoever holds a name between.
    const inTurn = (...ids) => (m, p, b) => (m === 'PUT' && p === 'users' && b.id === ids[0] ? (ids.shift(), json(400, { error: 'No.' })) : undefined);
    const twice = await terr('Edit territory', 'West', { users, on: inTurn('usr_b', 'usr_t') });
    for (const name of ['Mid', 'Coast']) { twice.s.type(twice.s.field('Territory name *'), name); await save(twice.s); }
    await save(twice.s);
    assert.deepEqual(twice.did.settings.users.map((u) => u.territory), ['Coast', 'Coast', undefined], 'REGRESSION: closed as saved, one member on a territory that is gone');
    const reps = await terr('Assign reps', 'West', { users: [{ ...TESS, territory: '' }, BOB, ANN], on: inTurn('usr_b', 'usr_t') });
    tickRep(reps.s, 'Tess Rep'); tickRep(reps.s, 'Bob Boss'); await save(reps.s);
    tickRep(reps.s, 'Tess Rep'); await save(reps.s); await save(reps.s);
    assert.deepEqual([sentReps(reps.puts), reps.did.settings.users.map((u) => u.territory)], [['usr_b'], ['', 'West', undefined]]);
    // An answer that proves nothing may have written the row: it is carried too.
    const lost = () => { let once = true; return (m, p) => (once && m === 'PUT' && p === 'users' ? (once = false, json(502, {})) : undefined); };
    for (const territory of [null, 'Old West']) {
        const maybe = await terr('Assign reps', 'West', { users: [{ ...TESS, territory }, BOB, ANN], on: lost() });
        tickRep(maybe.s, 'Tess Rep'); await save(maybe.s); tickRep(maybe.s, 'Tess Rep'); await save(maybe.s);
        assert.deepEqual(maybe.puts(), [{ id: 'usr_t', territory: 'West' }, { id: 'usr_t', territory: '' }], 'REGRESSION: off the list, and her profile may say West');
    }
    const back = await terr('Edit territory', 'West', { users: [users[0], ANN], on: lost() });
    for (const name of ['Mid', 'West']) { back.s.type(back.s.field('Territory name *'), name); await save(back.s); }
    assert.deepEqual(back.puts().map((b) => b.territory), ['Mid', 'West'], 'REGRESSION: named back, a member may hold a name no territory has');
    // Sent again and landed, it is known: the next save sends nothing for it.
    const known = await terr('Assign reps', 'West', { users: [{ ...TESS, territory: '' }, BOB, ANN], on: (() => { let n = 0; return (m, p) => (m === 'PUT' && p === 'users' && ++n !== 2 ? json(n === 1 ? 502 : 400, { error: 'No.' }) : undefined); })() });
    tickRep(known.s, 'Tess Rep'); await save(known.s); tickRep(known.s, 'Bob Boss'); await save(known.s); await save(known.s);
    assert.deepEqual(known.puts().map((b) => b.id), ['usr_t', 'usr_t', 'usr_b', 'usr_b']);
    // A name between that another territory has: its own members stay on it.
    const ann = await terr('Edit territory', 'West', { users: [users[0], users[1], { ...ANN, territory: 'East' }], on: inTurn('usr_b') });
    for (const name of ['East', 'Coast']) { ann.s.type(ann.s.field('Territory name *'), name); await save(ann.s); }
    assert.deepEqual(ann.did.settings.users.map((u) => u.territory), ['Coast', 'Coast', 'East'], 'REGRESSION: the other East\'s member moved');
});
test('TP9 a territory another tab renamed: a rename and a Delete here reach the members it lists, whatever name their copy holds — never one whose profile names another on the list', async () => {
    const territories = [{ ...T_WEST, name: 'Mid', repIds: ['usr_t', 'user_usr_b'] }, T_EAST], users = [{ ...TESS, territory: 'West' }, { ...BOB, territory: 'East' }, ANN];
    const named = await terr('Edit territory', 'Mid', { territories, users });
    named.s.type(named.s.field('Territory name *'), 'Coast'); await save(named.s);
    assert.deepEqual(named.puts(), [{ id: 'usr_t', territory: 'Coast' }], 'REGRESSION: her profile keeps a name no territory has');
    // On another's list too, and named by neither: which one was renamed is not known here, so nothing is sent.
    const two = await terr('Edit territory', 'Mid', { territories: [territories[0], { ...T_EAST, repIds: ['usr_t'] }], users });
    two.s.type(two.s.field('Territory name *'), 'Coast'); await save(two.s);
    assert.deepEqual(two.puts(), [], 'REGRESSION: her profile may name the other');
    const gone = await terr('', '', { territories, users });
    gone.s.press(gone.s.all((n) => n.type === 'button' && gone.s.textOf(n) === '⋯')[0]); gone.s.press(gone.s.all((n) => n.type === 'button' && /^Delete/.test(gone.s.textOf(n)))[0]);
    await settled(gone.did.confirms[0].go()); await gone.s.turns(12);
    assert.deepEqual(gone.puts(), [{ id: 'usr_t', territory: '' }]);
});

test('TP4 a territory whose name is longer than a member\'s column is found by the cut copies: renamed, deleted, counted; one with no name reaches no member', async () => {
    const LONG = 'L'.repeat(254) + ' ' + 'M'.repeat(45), cut = 'L'.repeat(254), long = { ...T_WEST, name: LONG, repIds: ['usr_t'] };
    const users = [{ ...TESS, territory: cut }, BOB, ANN];
    const still = await terr('Assign reps', LONG, { territories: [long], users, accounts: [{ id: 'a1', orgId: ORG, assignedTerritory: cut }] });
    assert.equal(rowOf(still.s, LONG)[4], '1');
    await save(still.s); assert.deepEqual(still.puts(), []);
    const renamed = await terr('Edit territory', LONG, { territories: [long], users });
    renamed.s.type(renamed.s.field('Territory name *'), 'Short'); await save(renamed.s);
    assert.deepEqual(renamed.puts(), [{ id: 'usr_t', territory: 'Short' }]);
    const deleted = await terr('Delete territory', LONG, { territories: [long], users });
    await settled(deleted.did.confirms[0].go()); await deleted.s.turns(12);
    assert.deepEqual(deleted.puts(), [{ id: 'usr_t', territory: '' }]);
    const blank = await terr('Edit territory', '', { territories: [{ ...T_WEST, name: '' }] });
    blank.s.type(blank.s.field('Territory name *'), 'Named'); await save(blank.s);
    const gone = await terr('Delete territory', '', { territories: [{ ...T_WEST, name: '' }] });
    await settled(gone.did.confirms[0].go()); await gone.s.turns(12);
    assert.deepEqual([blank.puts('settings').length, blank.puts(), gone.puts('settings').length, gone.puts()], [1, [], 1, []], 'REGRESSION: every member with no territory swept in');
});

test('TP5 Accounts and Pipeline are counted, never stored: live accounts of the org by their territory, open deals by the one they name, else their owner\'s; a list not read is a dash, and said', async () => {
    const NAMELESS = row('usr_n', '');
    const deal = (id, over) => ({ id, orgId: ORG, stage: 'Proposal', arr: '100', ownerId: null, ...over });
    const opts = {
        users: [TESS, BOB, ANN, NAMELESS, row('old_1', 'Old Row', { territory: 'West' })],   // no app id: an unowned deal is not theirs
        territories: [{ ...T_WEST, repIds: ['usr_t', 'usr_n'], accounts: 9, pipeline: '$1' }, { ...T_EAST, repIds: ['usr_t'] }],
        accounts: [{ id: 'a1', orgId: ORG, assignedTerritory: 'West' }, { id: 'a2', orgId: ORG, assignedTerritory: ' West ', parentAccountId: 'a1' }, { id: 'a3', orgId: ORG, assignedTerritory: 'West', mergeArchived: true, mergedIntoId: 'a1' },
            { id: 'a4', orgId: 'org_b', assignedTerritory: 'West' }, { id: 'a5', orgId: ORG, assignedTerritory: '' }],
        deals: [deal('d1', { territory: 'West', arr: '1000' }), deal('d2', { ownerId: 'usr_t', arr: '20' }), deal('d3', { ownerId: 'usr_n', arr: '3' }), deal('d4', { ownerId: 'usr_t', territory: 'East', arr: '500' }),
            deal('d5', { territory: 'West', stage: 'Closed Won' }), deal('d6', { territory: 'West', orgId: 'org_b' }), deal('d7', {})],
    };
    const { s, did } = await terr('', '', opts);
    assert.deepEqual(['West', 'East'].map((n) => rowOf(s, n).slice(4, 6)), [['2', '$1,023'], ['0', '$520']], 'REGRESSION: a stored 0 and a dash for every territory');
    did.setSettings((prev) => ({ ...prev, territories: prev.territories.map((t) => (t.id === 'tw' ? { ...t, name: 'Coast' } : t)) })); s.settle();
    assert.deepEqual(rowOf(s, 'Coast').slice(4, 6), ['0', '$23']);
    for (const [unread, cells] of [['accounts', ['—', '$1,023']], ['opportunities', ['2', '—']]]) {
        const loads = { users: READ, settings: READ, profile: READ, accounts: READ, opportunities: READ, [unread]: { error: 'The server returned 502.' } };
        const p = await terr('', '', { ...opts, loads });
        assert.deepEqual(rowOf(p.s, 'West').slice(4, 6), cells, 'REGRESSION: a list not read drawn as none');
        assert.ok(p.s.text().includes('could not be loaded') && p.s.text().includes('502'));
    }
    // Counted again as the lists arrive.
    const late = await terr('', '', { ...opts, accounts: [], deals: [], loads: { users: READ, settings: READ, profile: READ, accounts: {}, opportunities: {} } });
    assert.deepEqual(rowOf(late.s, 'West').slice(4, 6), ['—', '—']);
    late.did.setLd((prev) => ({ ...prev, accounts: READ, opportunities: READ })); late.s.settle();
    late.did.setDeals(opts.deals); late.s.settle();
    assert.equal(rowOf(late.s, 'West')[5], '$1,023', 'REGRESSION: $0 for every territory, for good');
    late.did.setAccounts(opts.accounts); late.s.settle();
    assert.equal(rowOf(late.s, 'West')[4], '2');
    const made = await terr();
    made.s.press(made.s.button('New territory')); made.s.type(made.s.field('Territory name *'), 'North'); await save(made.s);
    const north = made.puts('settings')[0].territories.at(-1);
    assert.deepEqual([north.name, 'accounts' in north, 'pipeline' in north], ['North', false, false]);
});

test('TP6 Import CSV says everything on the page, until its ✕, and sends only a file it can use', async () => {
    window.alert = () => { throw new Error('window.alert'); };
    const bytes = (text) => ({ arrayBuffer: async () => new TextEncoder().encode(text).buffer });
    const start = async (opts = {}) => {
        const out = await terr('', '', { revs: { territories: 'T0' }, ...opts }), { s } = out;
        const input = {}; let pick = null;
        document.createElement = () => Object.assign(input, { click() {} });
        const choose = async (file) => { s.press(s.button('Import CSV')); pick = input.onchange({ target: { files: [file] } }); await s.turns(12); };
        const said = () => s.all((n) => ['alert', 'status'].includes(n.props.role)).map((n) => [n.props.role, s.textOf(n).replace(/ ?✕$/, '')]);
        return { ...out, choose, said, done: () => settled(pick), sent: () => out.puts('settings') };
    };
    const FINE = bytes('Name,Parent\nWest,EMEA\nNorth,\n');
    const { NOT_UTF8 } = await import('../src/utils/csvCells.js');
    const { listChanged } = await import('../src/utils/settingsRevs.js');

    const bad = await start();
    await bad.choose({ arrayBuffer: async () => new Uint8Array([78, 97, 109, 101, 10, 233, 233]).buffer });
    assert.deepEqual(bad.said(), [['alert', NOT_UTF8]]);
    await bad.choose(bytes('Region\nx\n'));
    assert.deepEqual(bad.said(), [['alert', 'CSV must include a "Name" column.']]);
    const long = 'x'.repeat(256);
    await bad.choose(bytes('Name\n' + long + '1\n' + long + '2\n'));
    assert.deepEqual(bad.said(), [['alert', 'Nothing was imported. Row 2: A territory name can be at most 255 characters. Row 3: A territory name can be at most 255 characters.']]);
    await bad.choose(bytes('Name,Parent\n,x\n'));
    assert.ok(bad.said()[0][1].includes('Skipped, no name: row 2.'));
    await bad.choose({ arrayBuffer: async () => { throw new Error('gone'); } });
    assert.deepEqual(bad.said(), [['alert', 'Could not import the CSV. Please check the format.']]);
    assert.equal(bad.sent().length, 0, 'REGRESSION: a file with nothing to import sent, the list\'s token moved');

    // A good one: held while it is out, said until closed, an earlier refusal gone.
    const gate = later(); let first = true;
    const ok = await start({ on: (m, p) => { if (m !== 'PUT' || p !== 'settings') return; if (first) { first = false; return json(400, { error: 'No.' }); } return gate; } });
    ok.s.press(ok.s.all((n) => n.type === 'button' && ok.s.textOf(n) === '⋯')[1]); ok.s.press(ok.s.button('Delete territory'));
    await settled(ok.did.confirms[0].go()); await ok.s.turns(4);
    assert.match(ok.said()[0][1], /^Territory not deleted/);
    await ok.choose(FINE);
    assert.equal(ok.s.button('Importing…').props.disabled, true, 'REGRESSION: a second import while one is out');
    assert.deepEqual(ok.said(), []);
    gate.done(json(200, { success: true, revs: { territories: 'T1' } })); await ok.done(); await ok.s.turns(12);
    assert.deepEqual([ok.sent()[1].ifRevs, ok.sent()[1].territories.map((t) => [t.name, t.parent, t.rule, 'accounts' in t])], [{ territories: 'T0' }, [['West', 'EMEA', 'CA', false], ['East', '', '', false], ['North', '', '', false]]]);
    assert.deepEqual(ok.said(), [['status', 'Imported: 1 new territory, 1 territory updated.']]);
    assert.equal(ok.did.settings.revs.territories, 'T1');
    assert.ok(!ok.s.button('Import CSV').props.disabled);
    ok.s.press(ok.s.labelled('Close')); assert.deepEqual(ok.said(), []);

    const stale = (m, p) => (m === 'PUT' && p === 'settings' ? json(409, { error: 'Changed since.', code: 'stale', stale: ['territories'] }) : undefined);
    const took = await start({ on: (m, p) => stale(m, p) ?? (p === 'settings' ? json(200, { settings: { territories: [{ ...T_EAST, name: 'Latest' }], revs: { territories: 'T9' } } }) : undefined) });
    await took.choose(FINE);
    assert.deepEqual(took.said(), [['alert', listChanged('territory')]]);
    assert.ok(rowOf(took.s, 'Latest'), 'and the latest drawn');
    const blind = await start({ on: (m, p) => stale(m, p) ?? (p === 'settings' ? json(502, null) : undefined) });
    await blind.choose(FINE);
    assert.match(blind.said()[0][1], /^Import failed to save — /);
    const lost = await start({ on: (m, p) => (m === 'PUT' && p === 'settings' ? json(502, null) : undefined) });
    await lost.choose(FINE);
    assert.match(lost.said()[0][1], /may have been imported/);

    // The org switched while the file was read: nothing sent, nothing said — one that could not be read either.
    for (const fails of [false, true]) {
        const read = later(), away = await start();
        await away.choose({ arrayBuffer: () => read.then(() => { if (fails) throw new Error('gone'); return FINE.arrayBuffer(); }) });
        B.setRequestOrg('org_b'); read.done(); await away.done(); await away.s.turns(12);
        assert.deepEqual([away.sent(), away.said()], [[], []], 'REGRESSION: one org\'s territories sent, or said, in another');
    }
    delete document.createElement; delete window.alert;
});

test('TP7 Account segments counts an account that holds a long tier\'s name cut, a space at the cut', async () => {
    const tier = 'S'.repeat(99) + ' ' + 'T'.repeat(50);
    const { s } = await open('account-segments', { settings: { accountSegmentTiers: [{ tier }, { tier: 'SMB' }] }, accounts: [{ id: 'a1', orgId: ORG, accountSegment: 'S'.repeat(99) }], loads: { users: READ, opportunities: READ, accounts: READ, settings: READ, profile: READ } });
    assert.ok(s.text().includes(tier + ' 1 ') && s.text().includes('1 of 1 accounts assigned a segment'), s.text());
});

test('UP14 a manager taken off before the latest row lands stays off, though the row was linked since', async () => {
    const gate = later();
    const { s } = await member({ early: true, on: (m, p) => (m === 'GET' && p === 'users' ? gate : undefined) });
    s.press(s.one((n) => /^Remove /.test(n.props.title || ''), 'the chip'));
    gate.done(json(200, { users: [{ ...TESS, managerId: 'usr_b' }, BOB, ANN] })); await s.turns(12);
    assert.ok(search(s), 'REGRESSION: the chip back');
});

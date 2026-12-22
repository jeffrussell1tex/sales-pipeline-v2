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
const open = async (panel, { users = [TESS, BOB, ANN], stored = users, deals = DEALS, loads = { users: READ, opportunities: READ, settings: READ, profile: READ }, on = () => undefined } = {}) => {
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
        const [settings, setSettings] = B.useState({ users, teams: TEAMS, territories: [], fiscalYearStart: '1', revs: {} }), [ld, setLd] = B.useState(loads);
        Object.assign(did, { settings, setSettings, setLd });
        const ctx = { settings, setSettings, opportunities: deals, activeOrgId: ORG, loads: ld, showConfirm: (words, go) => did.confirms.push({ words, go }), setMyProfile: noop, setCsvImportType: noop, setShowCsvImportModal: noop, escapeBlocked: () => false, accounts: [], contacts: [], leads: [] };
        return createElement(B.AppProvider, { value: ctx }, createElement(B.AdminView, { activeOrgId: ORG, settings, setSettings, currentUser: 'Ann Admin', setActiveTab: noop, settingsDirtyRef: did.dirtyRef, setSettingsDirty: setDirty, settingsSaveRef: did.saveRef, openPanelId: panel }));
    };
    const s = mount(() => createElement(App), { nodeOf: () => ({ getBoundingClientRect: () => did.rect, contains: () => false, focus() {}, scrollIntoView() {} }) });
    await s.turns(12);
    return { s, did, puts: (path = 'users') => did.asked.filter((a) => a.method === 'PUT' && a.path === path).map((a) => a.body) };
};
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

test('UP18 the Users and Teams tables: the header and every row share one set of columns, none sized by its words — a long name moved its row, or had no room', async () => {
    for (const [panel, tracks] of [['users', 8], ['teams', 9]]) {
        const { s } = await open(panel);
        const cols = s.all((n) => typeof n.type === 'string' && String(n.props.style?.gridTemplateColumns || '').replace(/, /g, ',').split(' ').length === tracks).map((n) => n.props.style.gridTemplateColumns);
        assert.ok(cols.length >= 3, panel);
        assert.equal(new Set(cols).size, 1, panel);
        assert.ok(!/(^|[ ])[0-9.]+fr/.test(cols[0].replace(/, /g, ',')), `REGRESSION: ${panel}: ${cols[0]}`);
    }
});

test('UP14 a manager taken off before the latest row lands stays off, though the row was linked since', async () => {
    const gate = later();
    const { s } = await member({ early: true, on: (m, p) => (m === 'GET' && p === 'users' ? gate : undefined) });
    s.press(s.one((n) => /^Remove /.test(n.props.title || ''), 'the chip'));
    gate.done(json(200, { users: [{ ...TESS, managerId: 'usr_b' }, BOB, ANN] })); await s.turns(12);
    assert.ok(search(s), 'REGRESSION: the chip back');
});

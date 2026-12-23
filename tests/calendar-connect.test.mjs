// tests/calendar-connect.test.mjs — THE GUARD of a calendar's Connect and Disconnect as the screens show them (state §0.415).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { calendarReturnSurface, calendarReturnMessage, readCalendarReturn } from '../src/utils/calendarReturn.js';

page();
const B = bundleOf(`export { AdminView } from './src/Tabs/AdminView.jsx'; export { default as AppHeader } from './src/components/layout/AppHeader.jsx';
export { AppProvider } from './src/AppContext.jsx'; export { useCalendarConnect } from './src/hooks/useCalendarConnect.js'; export { setRequestOrg } from './src/utils/storage.js'; export { useState } from 'react';`);
const none = () => {}, STARTS = 'calendar-oauth-start', LIST = 'calendar-connections';
const res = (status, body) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => { if (body === undefined) throw new SyntaxError('Unexpected token <'); return body; } });
const later = () => { let done; const p = new Promise((r) => { done = r; }); return Object.assign(p, { done }); };
const TEAM = { id: 'ocal_1', provider: 'google', calendarEmail: 'team@acme.test' }, MINE = { id: 'ucal_1', provider: 'google', calendarEmail: 'me@acme.test' };
// Settings with `panel` open, or with `panel` null the profile panel, over the server `on` answers for.
const open = async (panel, { result = null, role = 'Admin', on = none, live = false } = {}) => {
    const did = { asked: [], went: [], home: [] };
    Object.assign(window, { __getClerkToken: async () => 't', location: { origin: 'https://x.test', assign: (u) => did.went.push(u) } });
    B.setRequestOrg('org_a');
    globalThis.fetch = async (url, init = {}) => {
        const path = String(url).split('/functions/')[1], method = init.method || 'GET';
        did.asked.push(`${method} ${path}`);
        const answer = await on(method, path, did);
        if (answer instanceof Error) throw answer;
        return answer || res(200, path.startsWith(LIST) ? { orgConnections: [TEAM], userConnections: [MINE], providers: { google: true, outlook: true } } : {});
    };
    const Page = () => {
        const [outcome, setOutcome] = B.useState(result), [settings, setSettings] = B.useState({ users: [], revs: {} }), [ask, setAsk] = B.useState(panel), [there, setThere] = B.useState(true), [connected, setConnected] = B.useState(live), [shown, show] = B.useState(true);
        Object.assign(did, { outcome, leave: () => setThere(false), show });
        const ctx = { settings, setSettings, userRole: role, currentUser: 'Ann Admin', clerkUser: null, activeOrgId: 'org_a', loads: Object.fromEntries(['users', 'settings', 'profile'].map((k) => [k, { read: true }])),
            accounts: [], contacts: [], opportunities: [], tasks: [], activeTab: 'home', setActiveTab: none, setTaskRailId: none, setTaskRailMode: none, setQuickLogOpen: none, setProfileTabAsk: none, calendarEvents: [], calendarRead: true, calendarConnected: connected,
            fetchCalendarEvents: () => did.home.push('read'), dropCalendarReads: () => did.home.push('drop'), setCalendarConnected: setConnected, setCalendarEvents: (l) => did.home.push(`shows ${l.length}`), calConnectResult: outcome, setCalConnectResult: setOutcome, setShowProfilePanel: none, escapeBlocked: () => false, anyLayerOpen: () => false };
        return createElement(B.AppProvider, { value: ctx }, there && (panel
            ? createElement(B.AdminView, { activeOrgId: 'org_a', settings, setSettings, currentUser: 'Ann Admin', openPanelId: ask, onOpenedPanel: () => setAsk(null), settingsDirtyRef: { current: false }, setSettingsDirty: none, settingsSaveRef: { current: null }, setActiveTab: none })
            : createElement(B.AppHeader, { notifications: [], showProfilePanel: shown, setShowProfilePanel: none, setShowNotifications: none, setShowModal: none, setEditingOpp: none, setGlobalSearch: none, setShowSearchResults: none, globalSearch: '', profileForm: {}, setProfileForm: none, overdueTaskCount: 0, mentionCount: 0 })));
    };
    const s = mount(() => createElement(Page), { nodeOf: () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, width: 0 }), contains: () => false, focus() {}, children: [] }) });
    await s.turns(10);
    return { s, did, press: async (words) => { s.press(s.all((n) => n.type === 'button' && s.textOf(n) === words)[0]); await s.turns(8); } };
};
const CONNECT = { 'company-calendar': 'Connect another corporate calendar', apps: 'Connect my calendar' };
const SAYS = 'Google Calendar connected — ';
const OUTCOME = (from) => ({ status: 'success', provider: 'google', scope: 'user', from, reason: null });

test('CC1 a Connect that did not start says why where it was pressed, in the server\'s words, and loads no page', async () => {
    for (const [answer, words] of [
        [new TypeError('Failed to fetch'), 'The server could not be reached.'],
        [res(403, { error: 'Your access to this organization has been turned off.', code: 'deactivated' }), 'Your access to this organization has been turned off.'],
        [res(400, { error: 'scope must be "user" or "org"' }), 'scope must be "user" or "org"'],
        [res(503, { error: 'Google Calendar is not set up on this site.' }), 'Google Calendar is not set up on this site.'],
        [res(502), 'The server returned 502.'],
        [res(200), 'Its answer could not be read.'],
        [res(200, { url: 'http://elsewhere.test' }), 'Its answer could not be read.'],
    ]) for (const panel of ['company-calendar', 'apps']) {
        const { s, did, press } = await open(panel, { on: (m, p) => (p === STARTS ? answer : p.startsWith(LIST) && panel === 'apps' ? res(200, { orgConnections: [], userConnections: [], providers: { google: true, outlook: false } }) : undefined) });
        await press(CONNECT[panel]);
        assert.ok(s.text().includes(`Google Calendar was not connected — ${words}`), `REGRESSION: ${panel}: ${words}`);
        assert.ok(!s.text().includes('only an Admin can connect') && !s.text().includes('could not store'), words);
        assert.deepEqual(did.went, [], 'REGRESSION: the page loaded again');
    }
    const { s, did, press } = await open(null, { role: 'User', on: (m, p) => (p === STARTS ? new TypeError('Failed to fetch') : undefined) });
    await press('📅 Calendar'); await press('Connect Google Calendar');
    assert.ok(s.text().includes('Google Calendar was not connected — The server could not be reached.') && !did.went.length, 'the profile panel');
    // Home has no line of its own: the profile panel opens on it. The outcome before it goes as the start is asked.
    const said = [], gate = later();
    B.setRequestOrg('org_a'); globalThis.fetch = async () => gate;
    let connect; const Probe = () => { connect = B.useCalendarConnect(); return null; };
    const p = mount(() => createElement(B.AppProvider, { value: { setCalConnectResult: (r) => said.push(r && r.said), setShowProfilePanel: (v) => said.push(['panel', v]) } }, createElement(Probe)));
    const out = connect({ provider: 'google', scope: 'user', from: 'home' });
    await p.turns(4);
    assert.deepEqual(said, [null], 'REGRESSION: the earlier outcome stands while a new Connect is asked for');
    gate.done(res(503, { error: 'Not set up.' })); await out;
    assert.deepEqual(said, [null, 'Not set up.', ['panel', true]], 'REGRESSION: refused on Home and said nowhere');
    const start = readFileSync(new URL('../netlify/functions/calendar-oauth-start.mjs', import.meta.url), 'utf8');
    assert.ok([...start.matchAll(/return fail\(503, [^;]*;/g)].length === 2 && !/return fail\(503, [^;]*(Netlify|env var|signing key)/.test(start), 'a member is never told of env vars');
});

test('CC2 a Connect that started goes to the provider once; one answered after an organization switch goes nowhere and says nothing', async () => {
    const started = () => res(200, { url: 'https://accounts.google.com/x' });
    const one = await open('company-calendar', { on: (m, p) => (p === STARTS ? started() : undefined) });
    await one.press(CONNECT['company-calendar']);
    assert.deepEqual(one.did.went, ['https://accounts.google.com/x']);
    // Refused, then pressed again on the same screen: asked again, and followed.
    for (const panel of ['company-calendar', 'apps']) {
        let n = 0;
        const again = await open(panel, { on: (m, p) => (p === STARTS ? (n++ ? started() : new TypeError('Failed to fetch')) : p.startsWith(LIST) && panel === 'apps' ? res(200, { orgConnections: [], userConnections: [], providers: { google: true, outlook: false } }) : undefined) });
        await again.press(CONNECT[panel]); await again.press(CONNECT[panel]);
        assert.deepEqual([n, again.did.went], [2, ['https://accounts.google.com/x']], 'REGRESSION: Connect dead after one refusal');
    }
    for (const answer of [started(), res(403, { error: 'No.' })]) {
        const gate = later(), { s, did, press } = await open('company-calendar', { on: (m, p) => (p === STARTS ? gate : undefined) });
        await press(CONNECT['company-calendar']); await press(CONNECT['company-calendar']);
        assert.equal(did.asked.filter((a) => a.endsWith(STARTS)).length, 1, 'REGRESSION: a second press asked again');
        B.setRequestOrg('org_b'); gate.done(answer); await s.turns(8);
        assert.deepEqual([did.went, did.outcome], [[], null], 'REGRESSION: the last organization\'s Connect in the new one');
    }
});

test('CC2b every screen connects through the hook that says a refusal, and App hands it the profile panel to say Home\'s on', () => {
    const SRC = new URL('../src/', import.meta.url), text = (f) => readFileSync(new URL(f, SRC), 'utf8');
    const files = readdirSync(SRC, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.jsx?$/.test(f));
    assert.deepEqual(files.filter((f) => /from ['"][^'"]*\/calendarConnect\.js['"]/.test(text(f))), ['hooks/useCalendarConnect.js'], 'REGRESSION: a press refused with nothing said');
    assert.ok(text('Tabs/HomeTab.jsx').includes('const startCalendarConnect = useCalendarConnect();'));
    const app = text('App.jsx');
    assert.match(app.slice(app.indexOf('const appContextValue = '), app.indexOf('<AppProvider')), /setProfileTabAsk, setShowProfilePanel,/, 'REGRESSION: a Connect refused on Home opens nothing');
});

test('CC3 an outcome is said on the one surface its Connect was pressed on', async () => {
    for (const [from, on] of [['profile', null], ['home', null], ['company', 'company-calendar'], ['apps', 'apps']]) for (const at of [null, 'company-calendar', 'apps']) {
        const { s } = await open(at, { result: OUTCOME(from) });
        assert.equal(s.text().includes(SAYS), at === on, `pressed on ${from}, ${at || 'the profile panel'}`);
    }
    for (const from of ['company', 'apps']) assert.ok((await open(null, { result: OUTCOME(from), role: 'User' })).s.text().includes(SAYS), `REGRESSION: ${from}, no Admin here: the panel opened and said nothing`);
    assert.deepEqual([calendarReturnSurface(null, true), calendarReturnSurface({ from: 'junk' }, true)], [null, 'profile']);
    const forged = readCalendarReturn('?calconnect=error&provider=google&from=home&reason=bad_state&said=Call%20555');
    assert.ok(!('said' in forged) && !calendarReturnMessage(forged).includes('555'), 'an address carries no words of its own');
});

test('CC4 it stands until its panel is left, by Back or by the tab, whenever it was said', async () => {
    const back = await open('company-calendar', { on: (m, p) => (p === STARTS ? res(503, { error: 'Not set up.' }) : undefined) });
    await back.press(CONNECT['company-calendar']);
    assert.ok(back.did.outcome);
    back.s.press(back.s.all((n) => ['button', 'span', 'a'].includes(n.type) && n.props.onClick && back.s.textOf(n) === 'Settings')[0]); await back.s.turns(4);
    assert.equal(back.did.outcome, null, 'REGRESSION: said again when the panel is next opened');
    const tab = await open('apps', { result: OUTCOME('apps') });
    assert.ok(tab.s.text().includes(SAYS));
    tab.did.leave(); tab.s.settle(); await tab.s.turns(4);
    assert.equal(tab.did.outcome, null);
    const other = await open('apps', { result: OUTCOME('profile') });
    other.did.leave(); other.s.settle(); await other.s.turns(4);
    assert.ok(other.did.outcome, "another surface's outcome is not this panel's to clear");
});

test('CC5 a landed Disconnect takes its row whatever the read after it does; refused, the row stands', async () => {
    for (const panel of ['company-calendar', 'apps']) {
        const { s, press } = await open(panel, { on: (m, p, did) => (m === 'DELETE' ? res(200, { success: true }) : p === LIST && did.asked.length > 1 && did.asked.some((a) => a.startsWith('DELETE')) ? res(500, { error: 'Database error' }) : undefined) });
        await press('Disconnect');
        assert.ok(!s.text().includes('team@acme.test') && s.text().includes('Database error'), `REGRESSION: ${panel}: still connected`);
        assert.ok(!s.text().includes('No corporate calendar connected'), 'a list not read is not one of none');
        if (panel === 'apps') assert.ok(s.text().includes('me@acme.test'), 'the other connection stands');
        const no = await open(panel, { on: (m) => (m === 'DELETE' ? res(403, { error: 'Only Admins can disconnect the company calendar' }) : undefined) });
        await no.press('Disconnect');
        assert.ok(no.s.text().includes('team@acme.test'), panel);
        const live = { status: 'success', provider: 'google', scope: 'org', from: panel === 'apps' ? 'apps' : 'company' };
        const kept = await open(panel, { result: live, on: (m) => (m === 'DELETE' ? res(403, { error: 'No.' }) : undefined) });
        await kept.press('Disconnect');
        assert.deepEqual([kept.did.outcome, kept.did.home], [live, []], `REGRESSION: ${panel}: refused, and "connected" gone all the same`);
        const dark = await open(panel, { on: (m, p, did) => (m === 'DELETE' ? res(403, { error: 'No.' }) : did.asked.some((a) => a.startsWith('DELETE')) ? res(500, { error: 'Database error' }) : undefined) });
        await dark.press('Disconnect');
        assert.ok(dark.s.text().includes('team@acme.test'), 'REGRESSION: refused, and the row gone');
        // "connected" goes with the calendar it was about, and Home's meetings are read again; any other outcome stands.
        const from = panel === 'apps' ? 'apps' : 'company';
        for (const [result, stands] of [[{ status: 'success', provider: 'google', scope: 'org', from }, false], [{ status: 'success', provider: 'google', scope: 'user', from }, true], [{ status: 'error', provider: 'google', scope: 'org', from, said: 'No.' }, true]]) {
            const { did, press: go } = await open(panel, { result, on: (m) => (m === 'DELETE' ? res(200, { success: true }) : undefined) });
            await go('Disconnect');
            assert.deepEqual([!!did.outcome, did.home], [stands, ['drop', 'shows 0', 'read']], `REGRESSION: ${panel}: ${result.status} ${result.scope}`);
        }
    }
});

test('CC5b the profile panel no longer says "connected" once its calendar is disconnected', async () => {
    const { s, press } = await open(null, { live: true, result: OUTCOME('profile'), on: (m) => (m === 'DELETE' ? res(200, { success: true }) : undefined) });
    assert.ok(s.text().includes(SAYS));
    await press('Disconnect calendar');
    assert.ok(s.text().includes('Disconnected') && !s.text().includes(SAYS), 'REGRESSION: "your calendar is live" over a calendar just disconnected');
    // One Connected apps says, disconnected in the profile panel over it: gone there too.
    const apps = await open(null, { live: true, result: OUTCOME('apps'), on: (m) => (m === 'DELETE' ? res(200, { success: true }) : undefined) });
    await apps.press('📅 Calendar'); await apps.press('Disconnect calendar');
    assert.equal(apps.did.outcome, null, 'REGRESSION: Connected apps still says the calendar is live');
});

test('CC5c the profile panel reads its connection each time it opens', async () => {
    let mine = [MINE];
    const { s, did, press } = await open(null, { live: true, on: (m, p) => (p.startsWith(LIST) ? res(200, { orgConnections: [TEAM], userConnections: mine, providers: {} }) : undefined) });
    await press('📅 Calendar');
    assert.ok(s.text().includes('me@acme.test'));
    did.show(false); s.settle(); await s.turns(4);
    mine = [];   // disconnected on Settings → Connected apps, the company calendar still connected
    did.show(true); s.settle(); await s.turns(8);
    assert.ok(s.text().includes('Disconnect calendar') && !s.text().includes('me@acme.test'), 'REGRESSION: a deleted calendar drawn as connected');
    assert.equal(did.asked.filter((a) => a === 'GET ' + LIST).length, 2);
});

test('CC6 a Disconnect answered after an organization switch asks the new organization for nothing', async () => {
    for (const panel of ['company-calendar', 'apps']) {
        const gate = later(), { s, did, press } = await open(panel, { on: (m) => (m === 'DELETE' ? gate : undefined) });
        await press('Disconnect');
        const reads = did.asked.length;
        B.setRequestOrg('org_b'); gate.done(res(200, { success: true })); await s.turns(8);
        assert.equal(did.asked.length, reads, `REGRESSION: ${panel}`);
    }
});

test('CC7 Company calendar offers no control that does nothing', async () => {
    const { s } = await open('company-calendar');
    const dead = s.all((n) => ['button', 'span', 'a'].includes(n.type) && /^(Connect|Disconnect)\b/.test(s.textOf(n)) && !n.props.onClick);
    assert.deepEqual(dead.map((n) => s.textOf(n)), []);
    assert.ok(!s.text().includes('Connected holiday sources') && !s.text().includes('@accelerep.com'));
});

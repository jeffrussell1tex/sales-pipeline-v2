// tests/sales-manager-saves.test.mjs
//
// State §0.371, guide §18b185 — Sales Manager's saves, forecast calls and coaching notes (the batch plan's step 33).
//
// Every save of the tab spoke through one status line: a refused forecast call was said only on Team and Administration,
// never on the Forecast tab it was made on; a claim's "Changes saved" took the place of a SPIFF save's refusal; the leave
// guard sent again a draft its own card had just saved, and was refused for it. A forecast call kept the figure typed and
// not the calls as stored. A Manager's quota board drew a rep of two territories as two rows alike. And a coaching note
// to a team never showed on a Sales Rep's Home, and stood unread for good before a member whose role writes nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build, transformSync } from 'esbuild';
import { createElement } from 'react';
import { parse } from '@babel/parser';
import { renderToStaticMarkup } from 'react-dom/server';
import { withForecastCall, figureToSave } from '../src/utils/forecastCall.js';
import { notesUnreadWords } from '../src/utils/coachingNotes.js';
import { refusalWords, failureWords, maybeSaid } from '../src/utils/refusalWords.js';
import { settled } from './helpers/settled.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const requireHere = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SMT = 'src/Tabs/SalesManagerTab.jsx';
const sm = read(SMT);
const turn = () => new Promise((r) => setImmediate(r));
const slice = (s, from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i + from.length); assert.ok(i >= 0 && j > i, from); return s.slice(i, j); };

// ── A forecast call ──────────────────────────────────────────────────────────

const OWN_REFUSAL = sm.split('\n').find((l) => l.startsWith('const ownRefusal = '));
const SEND = slice(sm, '    const sendForecastCall = async (', '\n    // Each call is sent as it is pressed');
const PRESS = slice(sm, '    const saveForecastCall = (userId, quarter, patch) => {', '\n    };') + '\n    };';
const FIGURE = sm.split('\n').find((l) => l.startsWith('const figureKey = '));
const UNPROVEN = sm.split('\n').find((l) => l.startsWith('    const callUnproven = '));
const RAE = Object.freeze({ id: 'usr_r', name: 'Rae Rep', team: 'East', forecastCalls: { '2026-Q1': { commit: 50000, bestCase: 80000 } } });
// The tab's sender and its press as written; each request waits until the test answers it.
// `calls` is the tab's module-scope record: one handed to a second rig, over the first one's `st`, is the tab mounted again.
const callRig = ({ users = [RAE, { id: 'usr_x', name: 'Rex' }], me = null, calls = { turn: {}, out: {}, unproven: {} }, over = null } = {}) => {
    const st = over || { org: 'org_a', sent: [], said: [], state: { users }, me };
    const names = ['settings', 'stillOrg', 'requestOrg', 'dbFetch', 'say', 'refusalWords', 'failureWords', 'maybeSaid', 'console', 'setSettings', 'withForecastCall', 'myIdHere', 'setMyProfile', 'calls'];
    const fn = new Function(...names, `${OWN_REFUSAL}\n${FIGURE}\n${SEND}\n${PRESS}\n${UNPROVEN}\nreturn [saveForecastCall, callUnproven];`);
    [st.press, st.unproven] = fn({ users }, (o) => o === st.org, () => st.org,
        (url, o) => new Promise((res, rej) => { assert.equal(url, '/.netlify/functions/users?forecast=true'); assert.equal(o.method, 'PUT'); st.sent.push({ body: JSON.parse(o.body), res: (status, body) => res({ ok: status < 300, status, json: async () => { if (body === undefined) throw new SyntaxError('no JSON'); return body; } }), rej }); }),
        (tab, key, msg) => st.said.push([tab, key, msg]), refusalWords, failureWords, maybeSaid, { error() {} },
        (f) => { st.state = f(st.state); }, withForecastCall, me?.id ?? null, (f) => { st.me = f(st.me); }, calls);
    return st;
};
const done = (p) => settled(p);

test('SV1 a forecast call: the one figure sent, and the member\'s calls taken as the server answers them — another Manager\'s made since among them; no other field, no other member', async () => {
    const st = callRig({ me: RAE });
    const p = st.press('usr_r', '2026-Q1', { bestCase: '90000' });
    await turn();
    assert.deepEqual(st.sent.map((s) => s.body), [{ id: 'usr_r', quarter: '2026-Q1', bestCase: '90000' }], "REGRESSION: the rep's whole calls map sent");
    const stored = { '2026-Q1': { commit: 61000, bestCase: 90000 }, '2026-Q2': { commit: 1000 } };
    st.sent[0].res(200, { user: { id: 'usr_r', name: 'Other Name', forecastCalls: stored } });
    assert.equal(await done(p), true);
    assert.deepEqual(st.state.users, [{ ...RAE, forecastCalls: stored }, { id: 'usr_x', name: 'Rex' }], "REGRESSION: the figure typed alone — the other Manager's call hidden until a reload");
    assert.deepEqual(st.me.forecastCalls, stored, "Home's quota card reads the caller's own profile");
    assert.deepEqual(st.said, [['forecast', 'call:usr_r:2026-Q1:bestCase', null]], 'landed: its own line cleared, no other');
});

test('SV1 landed with an answer that cannot be read, or that is another member\'s: the figure goes onto the calls as state holds them now; a blank clears it', async () => {
    for (const body of [undefined, {}, { user: { id: 'usr_x', forecastCalls: {} } }]) {
        const st = callRig();
        const p = st.press('usr_r', '2026-Q1', { commit: '' });
        st.state = { users: [{ ...RAE, forecastCalls: { ...RAE.forecastCalls, '2026-Q2': { commit: 5 } } }] };   // a reload since
        await turn(); st.sent[0].res(200, body);
        assert.equal(await done(p), true);
        assert.deepEqual(st.state.users[0].forecastCalls, { '2026-Q1': { bestCase: 80000 }, '2026-Q2': { commit: 5 } }, JSON.stringify(body) ?? 'no JSON');
    }
});

test('SV1 each figure goes as it is pressed — a Best case never waits behind a Commit; two answered out of turn both stay on the screen; the next call alone takes the calls as stored again', async () => {
    const st = callRig();
    const a = st.press('usr_r', '2026-Q1', { commit: '1' }), b = st.press('usr_r', '2026-Q1', { bestCase: '2' });
    await turn();
    assert.deepEqual(st.sent.map((s) => s.body), [{ id: 'usr_r', quarter: '2026-Q1', commit: '1' }, { id: 'usr_r', quarter: '2026-Q1', bestCase: '2' }],
        'REGRESSION: a figure typed while another saved was held back, and lost unsaid by a reload or an org switch');
    st.sent[1].res(200, { user: { id: 'usr_r', forecastCalls: { '2026-Q1': { commit: 1, bestCase: 2 } } } });
    assert.equal(await done(b), true);
    st.sent[0].res(200, { user: { id: 'usr_r', forecastCalls: { '2026-Q1': { commit: 1, bestCase: 80000 } } } });   // the older row, answered last
    assert.equal(await done(a), true);
    assert.deepEqual(st.state.users[0].forecastCalls, { '2026-Q1': { commit: 1, bestCase: 2 } }, 'REGRESSION: the older row took the newer figure off the screen');
    const c = st.press('usr_r', '2026-Q1', { commit: '3' });
    await turn();
    const stored = { '2026-Q1': { commit: 3, bestCase: 9 } };
    st.sent[2].res(200, { user: { id: 'usr_r', forecastCalls: stored } });
    assert.equal(await done(c), true);
    assert.deepEqual(st.state.users[0].forecastCalls, stored);
});

test('SV1 one figure typed again while its first save is out goes after it, so the last typed is stored — after a lost answer too; another member\'s waits for none', async () => {
    const st = callRig();
    const a = st.press('usr_r', '2026-Q1', { commit: '1' }), b = st.press('usr_r', '2026-Q1', { commit: '2' }), c = st.press('usr_x', '2026-Q1', { commit: '3' });
    await turn();
    assert.deepEqual(st.sent.map((s) => s.body.id), ['usr_r', 'usr_x'], 'REGRESSION: both sent at once — the first could land last');
    st.sent[0].rej(new TypeError('Failed to fetch'));
    assert.equal(await done(a), false);
    await turn();
    assert.deepEqual(st.sent[2].body, { id: 'usr_r', quarter: '2026-Q1', commit: '2' });
    st.sent[2].res(200, {}); st.sent[1].res(200, {});
    assert.deepEqual([await done(b), await done(c)], [true, true]);
    assert.deepEqual(st.said[0], ['forecast', 'call:usr_r:2026-Q1:commit', "Rae Rep's forecast call may have been saved — reload the page to see whether it was: The server could not be reached."]);
});

test('SV1 the tab left and opened again while calls are out: they are still known — the older row, answered last, hides no newer figure, and a retype still waits', async () => {
    assert.ok(sm.includes('\nconst calls = { turn: {}, out: {}, unproven: {} };\n'), 'module scope: a ref went with the tab');
    const calls = { turn: {}, out: {}, unproven: {} };
    const st = callRig({ calls });
    const a = st.press('usr_r', '2026-Q1', { commit: '2' });
    await turn();
    callRig({ calls, over: st });
    const b = st.press('usr_r', '2026-Q1', { bestCase: '9' }), c = st.press('usr_r', '2026-Q1', { commit: '3' });
    await turn();
    assert.equal(st.sent.length, 2, 'REGRESSION: the retype sent beside the first — the first could land last');
    st.sent[1].res(200, { user: { id: 'usr_r', forecastCalls: { '2026-Q1': { commit: 2, bestCase: 9 } } } });
    assert.equal(await done(b), true);
    st.sent[0].res(200, { user: { id: 'usr_r', forecastCalls: { '2026-Q1': { commit: 2, bestCase: 80000 } } } });
    assert.equal(await done(a), true);
    await turn();
    st.sent[2].res(200, {});
    assert.equal(await done(c), true);
    assert.deepEqual(st.state.users[0].forecastCalls, { '2026-Q1': { commit: 3, bestCase: 9 } });
    assert.deepEqual(calls.out, {});
});

test('SV1 a figure typed back while its save is out, or after a lost answer, is sent — the cell still draws the one before; a click in and out sends nothing', async () => {
    const st = callRig(), at = () => st.unproven('usr_r', '2026-Q1', 'commit');
    assert.equal(at(), false);
    const a = st.press('usr_r', '2026-Q1', { commit: '2' }), b = st.press('usr_r', '2026-Q1', { commit: '3' });
    await turn(); st.sent[0].res(200, {}); await done(a);
    assert.equal(at(), true, 'the later one still out');
    assert.equal(st.unproven('usr_r', '2026-Q1', 'bestCase'), false);
    await turn(); st.sent[1].res(200, {}); await done(b);
    assert.equal(at(), false, 'landed');
    for (const [status, body, left] of [[400, { error: 'No.' }, false], [502, undefined, true]]) {
        const p = st.press('usr_r', '2026-Q1', { commit: '4' });
        await turn(); st.sent.at(-1).res(status, body); await done(p);
        assert.equal(at(), left, String(status));
    }
    // The cell, as written: opened on 1, left as it is, or typed to 1 again.
    const { code } = transformSync(slice(sm, 'function CallCell({', '\n}\n') + '\n}', { loader: 'jsx', jsx: 'transform' });
    const leave = (unproven, type, text = '1') => {
        const did = [];
        const refs = [], React = { createElement: (tag, props) => ({ tag, props }), useRef: (v) => { refs.push({ current: v }); return refs.at(-1); } };
        const cell = new Function('React', 'T', 'fmtV', 'figureToSave', `${code}\nreturn CallCell;`)(React, {}, String, figureToSave)(
            { value: 1, estimated: false, unproven, editing: true, onCancel: () => did.push('left'), onSave: (v) => did.push(v) });
        if (type) cell.props.onChange({});
        cell.props.onBlur({ target: { value: text, validity: {} } });
        return did;
    };
    assert.deepEqual(leave(true, true), ['1'], 'REGRESSION: dropped unsaid, and 2 stored');
    assert.deepEqual([leave(true, false), leave(false, true), leave(false, true, '5')], [['left'], ['left'], ['5']]);
    assert.ok(sm.includes("unproven={callUnproven(rs.rep.id, period.key, 'commit')}") && sm.includes("unproven={callUnproven(rs.rep.id, period.key, 'bestCase')}"));
});

test('SV1 refused, or answered after an org switch: the copy as it was; a call still waiting its turn is not sent to the new org; a member no longer listed sends nothing', async () => {
    const no = callRig({ me: RAE });
    const p = no.press('usr_r', '2026-Q1', { commit: '1' });
    await turn(); no.sent[0].res(400, { error: 'No.' });
    assert.equal(await done(p), false);
    assert.deepEqual([no.state.users[0], no.me], [RAE, RAE]);
    assert.deepEqual(no.said, [['forecast', 'call:usr_r:2026-Q1:commit', 'Not saved — Rae Rep: No.']]);
    const sw = callRig({ me: RAE });
    const first = sw.press('usr_r', '2026-Q1', { commit: '1' }), second = sw.press('usr_r', '2026-Q1', { commit: '2' });
    await turn(); sw.org = 'org_b';
    sw.sent[0].res(200, { user: { id: 'usr_r', forecastCalls: {} } });
    assert.deepEqual([await done(first), await done(second)], [false, false]);
    assert.deepEqual([sw.sent.length, sw.state.users[0], sw.me, sw.said], [1, RAE, RAE, []], "REGRESSION: one org's call sent, said or kept in another");
    // Another member's call is no call of the caller's: their own card keeps its figures.
    const other = callRig({ me: { id: 'usr_m', name: 'Max' } });
    const o = other.press('usr_r', '2026-Q1', { commit: '7000' });
    await turn(); other.sent[0].res(200, { user: { id: 'usr_r', forecastCalls: { '2026-Q1': { commit: 7000 } } } });
    assert.equal(await done(o), true);
    assert.deepEqual(other.me, { id: 'usr_m', name: 'Max' }, "REGRESSION: a rep's call on the caller's own Home card");
    const gone = callRig();
    assert.equal(await done(gone.press('usr_gone', '2026-Q1', { commit: '1' })), false);
    assert.deepEqual(gone.sent, []);
});

// ── Where a refusal is said ──────────────────────────────────────────────────

// The tab as written, but for what its lines and its status open with (a press cannot be made in a drawn page).
const seeded = { name: 'seeded', setup(b) { b.onLoad({ filter: /[\\/]SalesManagerTab\.jsx$/ }, () => {
    let s = sm;
    for (const [a, to] of [['const [said, setSaid] = useState([]);', 'const [said, setSaid] = useState(globalThis.__seed.said);'], ["const [saveState, setSaveState] = useState({ status: 'idle', msg: '' });", 'const [saveState, setSaveState] = useState(globalThis.__seed.saveState);']]) {
        assert.equal(s.split(a).length, 2, a); s = s.replace(a, to);
    }
    return { contents: s, loader: 'jsx' };
}); } };
const CLERK = { UserButton: () => null, OrganizationSwitcher: () => null, useClerk: () => ({}), useUser: () => ({ user: null }), useAuth: () => ({}), useOrganization: () => ({}), useOrganizationList: () => ({}) };
const built = async (entry, plugins = []) => {
    const out = await build({ stdin: { contents: `${entry}\nexport { AppProvider } from './src/AppContext';`, resolveDir: ROOT, loader: 'jsx' }, bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic',
        external: ['react', 'react/jsx-runtime', 'react-dom', '@clerk/clerk-react'], define: { 'import.meta.env': '{}' }, logLevel: 'silent', plugins });
    const m = { exports: {} };
    new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, (id) => (id === '@clerk/clerk-react' ? CLERK : requireHere(id)));
    return m.exports;
};
const [SM, HOME] = await Promise.all([built("export { default as SalesManagerTab } from './src/Tabs/SalesManagerTab.jsx';", [seeded]), built("export { default as HomeTab } from './src/Tabs/HomeTab.jsx';")]);

const ORG = 'org_a';
const REPS = [{ id: 'usr_r', name: 'Rae Rep', userType: 'User', role: 'User', active: true, teamId: 't1', team: 'East', orgId: ORG },
    { id: 'usr_z', name: 'Zed Rep', userType: 'User', role: 'User', active: true, teamId: 't1', team: 'East', territory: 'South', orgId: ORG },
    { id: 'usr_m', name: 'Max Manager', userType: 'Manager', role: 'Manager', active: true, teamId: 't1', team: 'East', orgId: ORG }];
const TERRITORIES = [{ id: 'n', name: 'North', repIds: ['usr_r'] }, { id: 's', name: 'South', repIds: ['usr_r'] }];
const base = (extra = {}, settings = {}) => ({
    settings: { users: REPS, teams: [{ id: 't1', name: 'East' }], territories: TERRITORIES, fiscalYearStart: '1', ...settings }, setSettings() {}, opportunities: [], visibleAllPipelines: [], visibleOpportunities: [], activities: [], tasks: [], visibleTasks: [],
    currentUser: 'Max Manager', userRole: 'Manager', currentUserId: 'usr_m', myIdHere: 'usr_m', activeOrgId: ORG, settingsOrgId: ORG, coachingNotes: [], spiffClaims: [], isMobile: false, loads: {},
    accounts: [], contacts: [], leads: [], calendarEvents: [], stages: [], allPipelines: [{ id: 'default', name: 'New Business' }], activePipeline: { id: 'default', name: 'New Business' },
    activeTab: 'salesManager', setActiveTab() {}, setViewingRep() {}, setMyProfile() {}, ...extra });
const IDLE = { status: 'idle', msg: '' };
const drawn = (mod, name, ctx, { subTab = null, said = [], saveState = IDLE } = {}) => {
    const was = globalThis.localStorage;
    globalThis.__seed = { said, saveState };
    globalThis.localStorage = { getItem: (k) => (subTab && k === 'tab:salesmgr:subTab' ? subTab : null), setItem() {}, removeItem() {} };
    try { return renderToStaticMarkup(createElement(mod.AppProvider, { value: ctx }, createElement(mod[name]))); }
    finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
};
const textOf = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('SV2 a refusal is said once on every sub-tab: beside what was pressed on its own, over the page on the others — three at once, none in another\'s place', () => {
    const said = [{ tab: 'forecast', key: 'call:a', msg: 'CALL REFUSED' }, { tab: 'admin', key: 'claim:b', msg: 'CLAIM REFUSED' }, { tab: 'team', key: 'note:c', msg: 'NOTE REFUSED' }];
    const page = { status: 'error', msg: 'SPIFFS REFUSED' };
    // What each line stands after on its own sub-tab, and before.
    const places = { forecast: ['CALL REFUSED', null, 'Forecast ledger'], admin: ['CLAIM REFUSED', 'SPIFF Claims', 'No pending claims.'], team: ['NOTE REFUSED', 'Rae Rep', null] };
    for (const subTab of ['audit', 'forecast', 'team', 'admin']) {
        const t = textOf(drawn(SM, 'SalesManagerTab', base(), { subTab, said, saveState: page }));
        const tabs = t.indexOf('Administration');
        for (const msg of [...said.map((l) => l.msg), page.msg]) {
            assert.equal(t.split(msg).length - 1, 1, `${subTab}: ${msg} — REGRESSION: a refusal said on some sub-tabs, or in another's place`);
            assert.ok(tabs >= 0 && t.indexOf(msg) > tabs, `${subTab}: ${msg}`);
        }
        const own = places[subTab];
        if (!own) continue;
        const [msg, after, before] = own;
        if (after) assert.ok(t.indexOf(after, tabs) >= 0 && t.indexOf(after, tabs) < t.indexOf(msg), `${subTab}: after ${after}`);
        if (before) assert.ok(t.includes(msg) && t.indexOf(msg) < t.indexOf(before, tabs), `${subTab}: before ${before}`);
        for (const l of said.filter((x) => x.msg !== msg)) assert.ok(t.includes(l.msg) && t.indexOf(l.msg) < t.indexOf(msg), `${subTab}: the other sub-tabs' lines over the page`);
    }
    assert.equal((drawn(SM, 'SalesManagerTab', base(), { subTab: 'audit', said, saveState: page }).match(/role="alert"/g) || []).length, 4);
    assert.ok(!drawn(SM, 'SalesManagerTab', base(), { subTab: 'forecast', saveState: { status: 'saved', msg: '' } }).includes('role="alert"'), 'a save that landed says nothing over another sub-tab');
});

test('SV2 say: a line is replaced or closed by its key alone; a new refusal of one control leaves every other\'s', () => {
    let list = [];
    const say = new Function('setSaid', `${slice(sm, '    const say = (tab, key, msg) =>', '\n')}\nreturn say;`)((f) => { list = f(list); });
    say('admin', 'claim:1', 'one'); say('forecast', 'call:1', 'two'); say('admin', 'claim:1', 'three');
    assert.deepEqual(list.map((l) => [l.tab, l.key, l.msg]), [['forecast', 'call:1', 'two'], ['admin', 'claim:1', 'three']]);
    say('admin', 'claim:1', null);
    assert.deepEqual(list.map((l) => l.key), ['call:1'], "REGRESSION: a claim that landed cleared a call's refusal");
    say(null, 'call:1', null);
    assert.deepEqual(list, []);
    // A claim's line is its own, on Administration, where its card draws it; a note's and a call's keys are pinned where they are said.
    const sayClaim = new Function('say', `${slice(sm, '    const sayClaim = (claim, msg) =>', '\n')}\nreturn sayClaim;`)(say);
    sayClaim({ id: 'c1' }, 'no'); sayClaim({ id: 'c2' }, 'nor this'); sayClaim({ id: 'c2' }, null);
    assert.deepEqual(list, [{ tab: 'admin', key: 'claim:c1', msg: 'no' }], "REGRESSION: one claim's answer cleared another's refusal, or was said where its card draws nothing");
    // The × over the page: the page's own refusal goes from its card too, any other from its line.
    const from = '<RefusalLines lines={elsewhere} say={', closes = [];
    const close = new Function('closeWords', 'saveState', 'say', `return ${slice(sm, from, '} />').slice(from.length)};`)((v) => closes.push(v), { msg: 'NO SPIFF' }, (...a) => closes.push(a));
    close(null, 'page', null); close(null, 'claim:c1', null);
    assert.deepEqual(closes, ['NO SPIFF', [null, 'claim:c1', null]]);
});

test('SV3 the quota board groups a Manager\'s reps under each territory, as an Admin\'s: a rep on two lists is under both, named; the filter\'s buttons stay an Admin\'s, and a filter left by one narrows no Manager\'s board', () => {
    const heads = (h) => [...h.matchAll(/(North|South)<\/span>/g)].map((m) => m[1]);
    const mgr = drawn(SM, 'SalesManagerTab', base({}, { __qbTerrFilter: 'South' }), { subTab: 'admin' });
    assert.deepEqual(heads(mgr), ['North', 'South'], 'REGRESSION: two rows alike, under no territory');
    const t = textOf(mgr).split('North').slice(1).join('North');
    assert.deepEqual([t.split('South')[0].includes('Rae Rep'), textOf(mgr).split('Rae Rep').length - 1 >= 2], [true, true]);
    const admin = base({ userRole: 'Admin', currentUser: 'Ada', currentUserId: 'usr_ada', myIdHere: 'usr_ada' });
    assert.deepEqual(heads(drawn(SM, 'SalesManagerTab', admin, { subTab: 'admin' })), ['North', 'South']);
    const one = drawn(SM, 'SalesManagerTab', { ...admin, settings: { ...admin.settings, __qbTerrFilter: 'South' } }, { subTab: 'admin' });
    assert.deepEqual(heads(one), [], 'one territory picked: its button says which');
});

test('SV4 no component is made inside the tab: each is at module scope, so a render of the page never remounts a sub-tab', () => {
    const page = sm.slice(sm.indexOf('export default function SalesManagerTab() {'));
    assert.ok(!/^\s+(?:const [A-Z][A-Za-z]* = \(|function [A-Z])/m.test(page), 'REGRESSION: SubTabs, TeamTab and AuditTab were new components on every render');
    for (const decl of ['const SubTabs = (', 'function TeamTab({', 'function AuditTab({', 'function RefusalLines({']) assert.ok(sm.includes(`\n${decl}`), decl);
    // What each reads is handed to it: they took these names from the page before.
    const tree = parse(sm, { sourceType: 'module', plugins: ['jsx'] }), takes = {}, gets = {};
    const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(walk);
        const params = n.type === 'FunctionDeclaration' ? [n.id?.name, n.params] : n.type === 'VariableDeclarator' && n.init?.type === 'ArrowFunctionExpression' ? [n.id.name, n.init.params] : null;
        if (params?.[1][0]?.type === 'ObjectPattern') takes[params[0]] = params[1][0].properties.map((p) => p.key?.name ?? '...').sort();
        if (n.type === 'JSXOpeningElement' && n.attributes.every((a) => a.name)) (gets[n.name.name] ||= []).push(n.attributes.map((a) => a.name.name).filter((a) => a !== 'key').sort());
        for (const k of Object.keys(n)) if (k !== 'loc') walk(n[k]);
    };
    walk(tree.program);
    for (const c of ['SubTabs', 'ForecastTab', 'TeamTab', 'AuditTab', 'AdminTab']) assert.deepEqual(gets[c], [takes[c]], `REGRESSION: ${c} reads a name it is not handed`);
    assert.equal(sm.split(' say={say}').length - 1, 6, 'the three tabs that press, and the line each draws');
});

// ── Coaching notes ───────────────────────────────────────────────────────────

test('CN1 a failed load of the notes is one sentence each, whatever its reason ends in', () => {
    assert.equal(notesUnreadWords('The server returned 502.'), "Coaching notes couldn't be loaded — The server returned 502. Reload the page to try again.", 'REGRESSION: "(The server returned 502.)."');
    assert.equal(notesUnreadWords('Internal server error (ref r1)'), "Coaching notes couldn't be loaded — Internal server error (ref r1). Reload the page to try again.");
    const team = textOf(drawn(SM, 'SalesManagerTab', base({ coachingNotesError: 'The server returned 502.' }), { subTab: 'team' }));
    assert.ok(team.includes("couldn't be loaded — The server returned 502. Reload"), team);
});

test('CN2 Home shows a Sales Rep a note to their team, by the team on their own profile — the list of members they are handed names no team; never another team\'s', () => {
    const note = (id, teamId, text) => ({ id, orgId: ORG, authorId: 'usr_m', authorName: 'Max Manager', text, date: '2026-12-01', recipientIds: [], teamId, readBy: {} });
    const ctx = base({ userRole: 'User', currentUser: 'Rae Rep', currentUserId: 'usr_r', myIdHere: 'usr_r', activeTab: 'home', myProfile: { ...REPS[0] }, myProfileHere: { ...REPS[0] }, coachingNotes: [note('n1', 't1', 'TEAM NOTE'), note('n2', 't2', 'OTHER TEAM')] },
        { users: REPS.map(({ id, name, active }) => ({ id, name, active })) });
    const t = textOf(drawn(HOME, 'HomeTab', ctx));
    assert.ok(t.includes('TEAM NOTE') && !t.includes('OTHER TEAM'), "REGRESSION: a rep's Home never showed a team's note");
});

test('CN3 the coaching dialog closes itself alone: a Send answered after an org switch leaves the one open then', () => {
    const line = read('src/components/modals/CoachingNoteDialog.jsx').split('\n').find((l) => l.includes('const closeThis = '));
    const mine = { recipientIds: ['usr_r'] }, theirs = {};
    const closeOver = (open) => { let now = open; new Function('coachingNoteModal', 'setCoachingNoteModal', `${line}\ncloseThis();`)(mine, (f) => { now = f(now); }); return now; };
    assert.deepEqual([closeOver(mine), closeOver(null)], [null, null]);
    assert.equal(closeOver(theirs), theirs, "REGRESSION: the last org's dialog closed this org's");
    assert.ok(read('src/components/modals/CoachingNoteDialog.jsx').includes('onClose={closeThis}'));
});

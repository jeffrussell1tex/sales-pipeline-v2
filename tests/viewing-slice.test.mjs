// The Viewing slice is one rule (state §0.354, B4 of the rep-deals rule; docs/design/rep-deals/DESIGN.md B4; ANSWERS.md
// Q5 A; Jeff, 14 Dec: "Add the banner (Recommended)"). THE GUARD:
//   - Sales Manager's Pipeline and Their pipeline set the slice to the rep's app id, never their name;
//   - it narrows the Pipeline board and the Tasks tab alone — to that rep's own records by owner id in this org, whatever
//     Mine or All says — and each says so in a banner with the rep's current name and a Clear;
//   - Home, Reports and Quick log never read it: App hands them the lists the caller may see, unsliced.
// VS1 the rule (src/utils/viewingSlice.js); VS2 the board and VS3 the Tasks tab, RENDERED; VS4 who reads and sets it.
// Since §0.368 (A1): VS7 the slice set only as its move is taken (the leave guard's Stay here sets none), App's handlers
// run as written; VS8 a new deal and a new task under a slice open on the viewed rep by id, the window deciding.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { pressNoticeOf } from '../src/utils/pressNotice.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { slicedTo, viewingNameOf, viewingWords, UNKNOWN_MEMBER, pendingMoveOf, arrivalOf, sliceSeedOf, sliceSeedNoteOf, SLICE_SCREENS } from '../src/utils/viewingSlice.js';
import { guardFailureOf, leavesWork } from '../src/Tabs/settings/shared/leaveGuard.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const require = createRequire(import.meta.url);
const ORG = 'org_vs_a';

// The team: Karen renamed since her deals were saved (they carry "Karen Smith"), an Admin, and Dana, who shares nothing.
const KAREN = { id: 'usr_vs_karen', name: 'Karen Russell', userType: 'User', role: 'User' };
const ADA = { id: 'usr_vs_ada', name: 'Ada Admin', userType: 'Admin', role: 'Admin' };
const DANA = { id: 'usr_vs_dana', name: 'Dana Rep', userType: 'User', role: 'User' };
const USERS = [KAREN, ADA, DANA];
const deal = (id, ownerId, salesRep, more = {}) => ({ id, orgId: ORG, ownerId, salesRep, opportunityName: id, account: 'Acme', stage: 'Proposal', arr: '1000', pipelineId: 'p1', ...more });
const DEALS = [
    deal('Karens Renamed Deal', KAREN.id, 'Karen Smith'),        // hers by id, under her old name
    deal('Karens Second Deal', KAREN.id, 'Karen Russell'),
    deal('Named For Karen', DANA.id, 'Karen Russell'),           // her name on it, Dana's by id
    deal('Nobodys Deal', null, 'Karen Russell'),                  // her name on it, nobody's
    deal('Adas Own Deal', ADA.id, 'Ada Admin'),
    deal('Other Org Deal', KAREN.id, 'Karen Russell', { orgId: 'org_vs_b' }),
];

test('VS1 the rule: the viewed rep\'s own records by owner id in this org; every row with no slice; the name by id', () => {
    const names = (rows) => rows.map((r) => r.id);
    assert.deepEqual(names(slicedTo(DEALS, KAREN.id, ORG)), ['Karens Renamed Deal', 'Karens Second Deal'],
        'hers by id — under her old name too; never a deal named for her that is another\'s or nobody\'s; never another org\'s');
    assert.deepEqual(names(slicedTo(DEALS, null, ORG)), names(DEALS), 'no slice: every row handed in');
    assert.deepEqual(slicedTo(undefined, null, ORG), []);
    assert.deepEqual(slicedTo(DEALS, 'Karen Russell', ORG), [], 'a name is no id: nothing (the old slice by name)');
    assert.deepEqual(slicedTo(DEALS, 'user_clerk_karen', ORG), [], 'a Clerk id is no app id: nothing');
    assert.deepEqual(slicedTo(DEALS, KAREN.id, null), [], 'an org not known yet: nothing — the rule fails closed');
    assert.equal(viewingNameOf(KAREN.id, USERS), 'Karen Russell', 'her current name, by id');
    assert.equal(viewingNameOf('usr_vs_gone', USERS), UNKNOWN_MEMBER, 'an id no member holds');
    assert.equal(viewingNameOf(KAREN.id, undefined), UNKNOWN_MEMBER);
    assert.equal(viewingNameOf('Karen Russell', USERS), UNKNOWN_MEMBER, 'a name is never looked up as one');
    assert.equal(viewingNameOf(KAREN.id, [{ ...KAREN, name: '  ' }]), '—', 'a member with no name');
    assert.equal(UNKNOWN_MEMBER, 'Unknown member');
    assert.equal(viewingWords('pipeline', 'Karen Russell'), 'Viewing pipeline for Karen Russell');
    assert.equal(viewingWords('tasks', 'Karen Russell'), 'Viewing tasks for Karen Russell');
});

// ── Rendered ──
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }) };
let mods = null;
const built = () => {
    if (mods) return mods;
    const out = buildSync({ stdin: { contents: "export { default as PipelineTab } from './src/Tabs/PipelineTab.jsx'; export { default as TasksTab } from './src/Tabs/TasksTab.jsx'; export { AppProvider } from './src/AppContext.jsx';", resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return (mods = m.exports);
};
const noop = () => {};
// The context App hands the two tabs, signed in as Ada (Admin) — the lists already narrowed by role, never by the slice.
const TEAM_READ = { users: { read: true, out: false, error: null, auth: false } };
const ctxOf = ({ viewingRep = null, deals = DEALS, tasks = [], activities = [], loads = TEAM_READ, calendarEvents = [], calendarConnected = false } = {}) => new Proxy({
    settings: { users: USERS, fiscalYearStart: '' }, opportunities: deals, visibleOpportunities: deals, visibleAllPipelines: deals, tasks, visibleTasks: tasks, activities,
    accounts: [], contacts: [], stages: ['Lead', 'Proposal', 'Closed Won', 'Closed Lost'], allPipelines: [{ id: 'p1', name: 'P' }], activePipeline: { id: 'p1', name: 'P' },
    loads, activeOrgId: ORG, userRole: 'Admin', canSeeAll: true, isMobile: false, currentUser: ADA.name, currentUserId: ADA.id, myIdHere: ADA.id,
    viewingRep, calendarEvents, calendarConnected, calendarError: null, calendarLoading: false, calendarRead: true, taskRailId: null, taskRailMode: null,
    getStageColor: () => '#000000', getKpiColor: () => '#000000', dealScoreOf: () => null, getQuarter: () => 'Q4', getQuarterLabel: () => 'Q4',
}, { get(t, k) { if (k in t) return t[k]; if (typeof k === 'string' && /^(set|handle|show|load|add|export|soft|complete|fetch)/.test(k)) return noop; return undefined; } });
const draw = (tab, ctx, store) => {
    const { AppProvider } = built();
    const was = globalThis.localStorage, hadWindow = 'window' in globalThis;
    globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: noop, removeItem: noop };
    if (!hadWindow) globalThis.window = {};   // the board parks its time filters on window as it draws
    try { return renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(built()[tab]))).replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/\s+/g, ' '); }
    finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; if (!hadWindow) delete globalThis.window; }
};
const MINE = { 'tab:pipeline:scope': 'mine', 'pipelineView': 'table', 'tab:tasks:scope': 'mine', 'tab:tasks:range': 'all', 'tab:tasks:subView': 'list' };

test('VS2 the Pipeline board: a rep\'s slice is that rep\'s own deals by id, whatever Mine says, under a banner with her current name — RENDERED', () => {
    const t = draw('PipelineTab', ctxOf({ viewingRep: KAREN.id }), MINE);
    assert.ok(t.includes('Viewing pipeline for Karen Russell'), 'the banner names her as she is now');
    assert.ok(t.includes('Clear ✕'), 'and clears');
    for (const d of ['Karens Renamed Deal', 'Karens Second Deal']) assert.ok(t.includes(d), `REGRESSION (§0.354): ${d} — hers by id — not on her board (Mine on top of the slice read none)`);
    for (const d of ['Named For Karen', 'Nobodys Deal', 'Adas Own Deal', 'Other Org Deal']) assert.ok(!t.includes(d), `not hers: ${d}`);
    const all = draw('PipelineTab', ctxOf({ viewingRep: KAREN.id }), { ...MINE, 'tab:pipeline:scope': 'all' });
    assert.ok(!all.includes('Adas Own Deal') && all.includes('Karens Renamed Deal'), 'All gives way too');
    // No slice: no banner, and Mine is the caller's own and the open pool, as before.
    const mine = draw('PipelineTab', ctxOf(), MINE);
    assert.ok(!mine.includes('Viewing pipeline for'), 'no slice, no banner');
    assert.ok(mine.includes('Adas Own Deal') && mine.includes('Nobodys Deal') && !mine.includes('Karens Second Deal'), 'Mine unchanged with no slice');
    const gone = draw('PipelineTab', ctxOf({ viewingRep: 'usr_vs_gone' }), MINE);
    assert.ok(gone.includes('Viewing pipeline for Unknown member'), 'a member removed since: said, not a blank');
});

test('VS3 the Tasks tab: a rep\'s slice is that rep\'s own open tasks and logs by id, under Mine and All, in the list and the calendar, under a banner — RENDERED', () => {
    const task = (id, ownerId, assignedTo, more = {}) => ({ id, orgId: ORG, ownerId, assignedTo, title: id, status: 'Open', dueDate: '2026-12-20', ...more });
    const tasks = [task('Karens Renamed Task', KAREN.id, 'Karen Smith'), task('Named For Karen Task', DANA.id, 'Karen Russell'), task('Nobodys Task', null, 'Karen Russell'), task('Adas Own Task', ADA.id, 'Ada Admin')];
    const log = (id, ownerId, author) => ({ id, orgId: ORG, ownerId, author, type: 'Call', subject: id, notes: id, date: '2026-12-10' });
    const activities = [log('Karens Call Log', KAREN.id, 'Karen Smith'), log('Adas Call Log', ADA.id, 'Ada Admin'), log('Nobodys Call Log', null, 'Karen Russell')];
    const notHers = ['Named For Karen Task', 'Nobodys Task', 'Adas Own Task'];
    for (const scope of ['mine', 'all']) {
        const t = draw('TasksTab', ctxOf({ viewingRep: KAREN.id, tasks, activities }), { ...MINE, 'tab:tasks:scope': scope });
        assert.ok(t.includes('Viewing tasks for Karen Russell'), `${scope} — REGRESSION (§0.354, Jeff: "Add the banner"): the Tasks tab narrowed with nothing said`);
        assert.ok(t.includes('Karens Renamed Task'), `${scope} — REGRESSION (§0.354): her open task, hers by id under her old name, hidden`);
        for (const x of notHers) assert.ok(!t.includes(x), `${scope} — not hers: ${x}`);
        // The feed's logs are hers by id too: the closed accordion still counts them.
        assert.ok(t.includes(' 1 activity logged'), `${scope} — REGRESSION (§0.354): another's or nobody's log counted under her slice`);
        assert.ok(t.includes("What's on Karen Russell's plate") && !t.includes("What's on your plate"), `${scope} — REGRESSION (§0.354): the rep's list said to be the viewer's plate`);
    }
    const none = draw('TasksTab', ctxOf({ tasks, activities }), MINE);
    assert.ok(!none.includes('Viewing tasks for'), 'no slice, no banner');
    assert.ok(none.includes('Adas Own Task') && none.includes('Nobodys Task') && !none.includes('Karens Renamed Task'), 'Mine: the caller\'s own and the open pool, by id');
    assert.ok(none.includes(' 3 activities logged'), 'no slice: every log the role reads');
    assert.ok(none.includes("What's on your plate"), 'no slice: the viewer\'s plate');
    // The calendar: her open tasks alone, and the viewer's own meetings neither drawn nor counted — said instead (Jeff,
    // 14 Dec: "Hide mine, say so").
    const now = new Date(); const pad = (n) => String(n).padStart(2, '0');
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const calendarEvents = [{ id: 'ev1', summary: 'Adas Own Standup', start: { dateTime: `${today}T10:00:00` }, end: { dateTime: `${today}T10:30:00` } }];
    const CAL = { ...MINE, 'tab:tasks:subView': 'calendar' };
    const cal = draw('TasksTab', ctxOf({ viewingRep: KAREN.id, tasks, activities, calendarEvents, calendarConnected: true }), CAL);
    assert.ok(cal.includes('Karens Renamed Task') && notHers.every((x) => !cal.includes(x)), 'REGRESSION (§0.354): the calendar\'s tasks not hers');
    assert.ok(!cal.includes('Adas Own Standup') && !/\d meetings?\b/.test(cal), 'REGRESSION (§0.354): the viewer\'s own meetings drawn or counted under the rep\'s banner');
    assert.ok(cal.includes('Your calendar is not shown while viewing Karen Russell') && !cal.includes('Synced'), 'and said');
    const own = draw('TasksTab', ctxOf({ tasks, activities, calendarEvents, calendarConnected: true }), CAL);
    assert.ok(own.includes('Adas Own Standup') && own.includes('1 meeting') && own.includes('Synced') && !own.includes('is not shown while viewing'), 'no slice: the viewer\'s calendar, as before');
    // The tab waits for no team (a rep's Tasks names none): until it is read the banner says "a member" and why.
    const unread = draw('TasksTab', ctxOf({ viewingRep: KAREN.id, tasks, activities, loads: {} }), MINE);
    assert.ok(unread.includes('Viewing tasks for a member') && unread.includes('Loading') && !unread.includes('Unknown member') && unread.includes('Karens Renamed Task'),
        'REGRESSION (§0.354): a team not read named as no member, or the tab held');
});

test('VS4 who sets and reads the slice: Sales Manager by app id; Pipeline and Tasks alone draw it; App narrows no list to it', () => {
    const walk = (d) => readdirSync(new URL(d, ROOT), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}${e.name}/`) : /\.(jsx?|mjs)$/.test(e.name) ? [d + e.name] : []));
    // ViewingBar.jsx — the old bar, its slice by name — was drawn nowhere and imported by nothing; deleted in §0.368 (A4).
    // Rebuilding a bar is filed (DESIGN.md §6 "Filed instead of built"); none may come back by name.
    const files = walk('src/').map((f) => [f, read(f)]);
    assert.ok(!files.some(([f]) => /ViewingBar\.jsx?$/.test(f)), 'REGRESSION (§0.368): the dead Viewing bar is back on disk');
    assert.deepEqual(files.filter(([, s]) => /from ['"][^'"]*ViewingBar(?:\.jsx?)?['"]|import\(['"][^'"]*ViewingBar/.test(s)).map(([f]) => f), [], 'REGRESSION: the old Viewing bar is imported again — it sets the slice by name');
    const sets = files.flatMap(([f, s]) => (s.match(/setViewingRep\([^)]*\)/g) || []).map((m) => `${f} ${m}`)).sort();
    // Repointed in §0.368 (A1): Sales Manager asks for the board with the slice (setActiveTab('pipeline', { viewing })), and
    // App sets it as the move is taken (arrive; VS7 runs it) — never on the leave guard's Stay here.
    assert.deepEqual(sets, [
        'src/App.jsx setViewingRep(arrival.viewing)',
        'src/Tabs/PipelineTab.jsx setViewingRep(null)',
        'src/Tabs/TasksTab.jsx setViewingRep(null)',
    ], 'REGRESSION (§0.354, §0.368): the slice set by anything but a taken move\'s app id, or cleared elsewhere');
    const presses = files.flatMap(([f, s]) => (s.match(/setActiveTab\('pipeline', \{ viewing: [^}]*\}\)/g) || []).map((m) => `${f} ${m}`)).sort();
    assert.deepEqual(presses, ['src/Tabs/SalesManagerTab.jsx setActiveTab(\'pipeline\', { viewing: rs.rep.id })', 'src/Tabs/SalesManagerTab.jsx setActiveTab(\'pipeline\', { viewing: rs.rep.id })'],
        'REGRESSION (§0.354): a press asks for a slice by anything but the rep\'s app id');
    // Every reference to the setter, not only its calls: a setter handed on uncalled (onSelect={setViewingRep}) would set
    // the slice to whatever a picker holds. Each file: the calls above, and one destructure (the hook: made and returned).
    const refs = Object.fromEntries(files.map(([f, s]) => [f, (s.match(/\bsetViewingRep\b/g) || []).length]).filter(([, n]) => n));
    // Moved in §0.368: App 2 → 4 (arrive's call and its dependency); Sales Manager 3 → 0 (it asks for the move instead).
    assert.deepEqual(refs, { 'src/App.jsx': 4, 'src/Tabs/PipelineTab.jsx': 2, 'src/Tabs/TasksTab.jsx': 2, 'src/hooks/useUIState.js': 2 },
        'REGRESSION (§0.354): the slice\'s setter reached by a file, or handed on, beyond its calls');
    const readers = files.filter(([, s]) => /\bviewingRep\b/.test(s)).map(([f]) => f).sort();
    assert.deepEqual(readers, ['src/App.jsx', 'src/Tabs/PipelineTab.jsx', 'src/Tabs/TasksTab.jsx', 'src/hooks/useUIState.js', 'src/utils/viewingSlice.js'],
        'REGRESSION (§0.354, Q5 A): a screen besides the board and the Tasks tab reads the Viewing slice (Home, Reports and Quick log never)');
    const app = read('src/App.jsx');
    assert.ok(app.includes('    const visibleAllPipelines = (opportunities || []).filter(opp => isRepVisible(opp.salesRep));\n'), 'every pipeline the caller may see, unsliced');
    assert.ok(app.includes('    const visibleTasks = (tasks || []).filter(t => isRepVisible(t.assignedTo));\n'), 'the tasks the caller may see, unsliced');
    // Moved in §0.368 (3 → 4): the N / O / T keys' seeds read it at key time (sliceNowRef; VS8).
    assert.equal((app.match(/\bviewingRep\b/g) || []).length, 4, 'App hands the slice on (its state hook, the context), the phone\'s Tasks badge reads it, and the keys\' seeds');
    assert.ok(app.includes('    sliceNowRef.current = { rep: viewingRep, tab: activeTab };\n'), 'the keys read the slice and the tab of this render');
    assert.ok(app.includes('const overdueCount = overdueTaskCount(visibleTasks, { today: todayLocal(), me: currentUserId, org: activeOrgId, slice: viewingRep });'),
        'REGRESSION (§0.354; Jeff, 14 Dec: "Follow the slice"): the phone\'s Tasks badge counts what the Tasks tab shows — under a slice the rep\'s own');
    assert.ok(!/viewingTeam|viewingTerritory|applyViewingFilter|allRepNames|allTeamNames|allTerritoryNames|ViewingBar|SliceDropdown/.test(app), 'the dead Team and Territory slices, the unused lists and the bar\'s import are gone');
    for (const f of ['src/Tabs/PipelineTab.jsx', 'src/Tabs/TasksTab.jsx']) {
        const s = read(f);
        assert.ok(s.includes('slicedTo(') && s.includes('viewingNameOf(viewingRep, settings?.users)') && s.includes('<ViewingBanner what='), `${f}: the rule, the name by id, the banner`);
    }
    assert.ok(!/pipelineTeamFilter/.test(read('src/Tabs/PipelineTab.jsx')), 'Pipeline\'s dead Team filter is gone');
});

test('VS6 a member\'s own new task, kept from the copy sent after an answer that proved nothing, carries the org it was sent to — Mine keeps it (§0.354\'s second review)', async () => {
    const { isMineOrOpen } = await import('../src/utils/recordOwner.js');
    const sent = { id: 'id_new', title: 'New', assignedTo: '' };   // what the rail sends: no org, no owner
    assert.equal(isMineOrOpen(sent, ADA.id, { orgId: ORG }), false, 'the copy as sent: the org check drops it');
    assert.equal(isMineOrOpen({ ...sent, orgId: ORG }, ADA.id, { orgId: ORG }), true, 'in its org: the open pool, so Mine keeps it');
    assert.ok(read('src/hooks/useTasks.js').includes('if (data) setTasks(prev => [...prev, data.task || { ...newTask, orgId: askedOrg }]);'),
        'REGRESSION (§0.354): the kept copy carries no org — the member\'s own new task leaves Mine until a reload');
});

// ── §0.368 (A1 of the rep-deals follow-ups): the slice move as data, and the new-record seeds ─────────────────────────

// App's own handlers, cut as written: `React.useCallback(<fn>, [deps])`, run with useCallback handing the fn back.
const APP = read('src/App.jsx');
const callbackOf = (start, end) => {
    const i = APP.indexOf(start);
    assert.ok(i >= 0, `App: ${start}`);
    const j = APP.indexOf(end, i);
    assert.ok(j > i, `App: ${end}`);
    return APP.slice(APP.indexOf('React.useCallback(', i), j + end.length - 1);
};
const ARRIVE = callbackOf('    const arrive = React.useCallback((move) => {', '}, [setActiveTab, setViewingRep, setActivePipelineId, setAccountsDeepFilter, setDispatchDeepJob]);');
const NAV = callbackOf('    const navigateTo = React.useCallback((tab, opts) => {', '}, [activeTab, arrive]);');
const SAVE = callbackOf('    const navGuardSave = React.useCallback(async () => {', '}, [pendingNavTab, arrive]);');
const DISCARD = callbackOf('    const navGuardDiscard = React.useCallback(() => {', '}, [pendingNavTab, arrive]);');
const CANCEL = callbackOf('    const navGuardCancel = React.useCallback(() => {', '}, []);');

// The leave guard as App holds it: each step builds the handlers over the state of that render, as React would.
const guardOf = (start) => {
    const S = { tab: 'salesManager', dirty: true, org: ORG, rep: null, pending: null, guard: false, closed: {}, notices: [], ...start };
    const handlers = () => {
        const scope = {
            React: { useCallback: (fn) => fn }, arrivalOf, pendingMoveOf, requestOrg: () => S.org, stillOrg: (o) => o === S.org,
            setViewingRep: (v) => { S.rep = v; }, setActiveTab: (t) => { S.tab = t; }, setActivePipelineId: (p) => { S.pipeline = p; }, setAccountsDeepFilter: (g) => { S.group = g; }, setDispatchDeepJob: (j) => { S.job = j; },
            activeTab: S.tab, settingsDirtyRef: { get current() { return S.dirty; } }, settingsTypedRef: { current: false }, leavesWork, guardFailureOf, setGuardNote: () => {}, pendingNavTab: S.pending,
            setPendingNavTab: (v) => { S.pending = v; }, setNavGuardFailed: () => {}, setShowNavGuard: (v) => { S.guard = v; },
            setNavGuardSaving: () => {}, setSettingsDirty: (v) => { S.dirty = v; }, settingsSaveRef: { current: async () => {} },
            tabClosedRef: { current: (t) => S.closed[t] || '' }, setPressNotices: (f) => { S.notices = f(S.notices); }, pressNoticeOf,
        };
        const fnOf = (src, extra = {}) => { const all = { ...scope, ...extra }; return new Function(...Object.keys(all), `return (${src});`)(...Object.values(all)); };
        const arrive = fnOf(ARRIVE);
        return { navigateTo: fnOf(NAV, { arrive }), save: fnOf(SAVE, { arrive }), discard: fnOf(DISCARD, { arrive }), cancel: fnOf(CANCEL) };
    };
    return { S, h: handlers };
};

test('VS10 the accounts a Settings segment names go with the move (§0.414): never on Stay here, nor in an org since left; the next plain move keeps none', async () => {
    const group = { kind: 'segment', name: 'SMB', texts: ['smb'] }, go = { accounts: group };
    const at = (o = {}) => guardOf({ tab: 'settings', group: null, ...o });
    const stay = at();
    assert.equal(stay.h().navigateTo('accounts', go), false);
    stay.h().cancel();
    assert.deepEqual([stay.S.tab, stay.S.group, stay.S.pending], ['settings', null, null], 'REGRESSION: Stay here left the Accounts tab filtered for its next visit');
    const discard = at(), save = at(), left = at(), free = at({ dirty: false }), shut = at({ dirty: false, closed: { accounts: 'Not here.' } });
    discard.h().navigateTo('accounts', go); discard.h().discard();
    save.h().navigateTo('accounts', go); await save.h().save();
    left.h().navigateTo('accounts', go); left.S.org = 'org_vs_b'; left.h().discard();
    free.h().navigateTo('accounts', go); shut.h().navigateTo('accounts', go);
    assert.deepEqual([discard, save, free].map((x) => [x.S.tab, x.S.group]), Array(3).fill(['accounts', group]));
    assert.deepEqual([left, shut].map((x) => [x.S.tab, x.S.group]), Array(2).fill(['settings', null]));
    free.h().navigateTo('tasks'); assert.equal(free.S.group, null, 'REGRESSION: a group whose tab never drew kept for a later visit');
});

test('VS11 the job a quote\'s card opens goes with the move (§0.441), and the Quotes tab asks over typed lines as Settings does: Stay here names none, nor an org since left; the next plain move keeps none — RUN as written', async () => {
    assert.deepEqual(pendingMoveOf('dispatch', { job: 'j1' }, ORG), { tab: 'dispatch', orgId: ORG, job: 'j1' });
    for (const none of ['', 7, null, { id: 'j1' }]) assert.deepEqual(pendingMoveOf('dispatch', { job: none }, ORG), { tab: 'dispatch', orgId: ORG });
    assert.deepEqual(arrivalOf(pendingMoveOf('dispatch', { job: 'j1' }, ORG), ORG), { tab: 'dispatch', setsSlice: false, viewing: null, job: 'j1' });
    const at = (o = {}) => guardOf({ tab: 'quotes', job: null, ...o }), go = { job: 'j1' };
    const stay = at();
    assert.equal(stay.h().navigateTo('dispatch', go), false, 'REGRESSION: typed lines dropped unasked');
    assert.equal(stay.S.guard, true);
    stay.h().cancel();
    assert.deepEqual([stay.S.tab, stay.S.job, stay.S.pending], ['quotes', null, null]);
    const discard = at(), left = at(), free = at({ dirty: false });
    discard.h().navigateTo('dispatch', go); discard.h().discard();
    left.h().navigateTo('dispatch', go); left.S.org = 'org_vs_b'; left.h().discard();
    free.h().navigateTo('dispatch', go);
    assert.deepEqual([discard, left, free].map((x) => [x.S.tab, x.S.job]), [['dispatch', 'j1'], ['quotes', null], ['dispatch', 'j1']]);
    free.h().navigateTo('tasks'); assert.equal(free.S.job, null, 'REGRESSION: a job kept for a later visit');
});

test('VS7 the slice move as data (§0.368, A1): a press asking for the board with the slice sets it only as the move is taken — at once, by Save and continue or Discard and continue; never on Stay here, never in an org since left; a plain move leaves it — RUN as written', async () => {
    // the rule
    assert.deepEqual(pendingMoveOf('pipeline', { viewing: KAREN.id }, ORG), { tab: 'pipeline', orgId: ORG, viewing: KAREN.id });
    assert.deepEqual(pendingMoveOf('tasks', undefined, ORG), { tab: 'tasks', orgId: ORG }, 'a plain move names no slice');
    assert.deepEqual(pendingMoveOf('pipeline', { viewing: 'Karen Smith' }, ORG), { tab: 'pipeline', orgId: ORG, viewing: null }, 'a name is no member: it clears, never a slice by name');
    assert.deepEqual(arrivalOf(pendingMoveOf('pipeline', { viewing: KAREN.id }, ORG), ORG), { tab: 'pipeline', setsSlice: true, viewing: KAREN.id });
    assert.deepEqual(arrivalOf(pendingMoveOf('tasks', {}, ORG), ORG), { tab: 'tasks', setsSlice: false, viewing: null });
    assert.equal(arrivalOf(pendingMoveOf('pipeline', { viewing: KAREN.id }, ORG), 'org_vs_b'), null, 'pressed in another org: nothing');
    assert.equal(arrivalOf(null, ORG), null);

    // Stay here (F-4): the move dropped, and the slice with it
    const stay = guardOf();
    assert.equal(stay.h().navigateTo('pipeline', { viewing: KAREN.id }), false, 'an unsaved Sales Manager draft: the guard asks');
    assert.deepEqual([stay.S.guard, stay.S.tab, stay.S.rep, stay.S.pending], [true, 'salesManager', null, { tab: 'pipeline', orgId: ORG, viewing: KAREN.id }], 'held while it asks — nothing set');
    stay.h().cancel();
    assert.deepEqual([stay.S.tab, stay.S.rep, stay.S.pending], ['salesManager', null, null],
        'REGRESSION (§0.368, F-4): Stay here left the slice set — the board\'s next visit was Karen\'s, the banner unexplained');
    // Discard and continue, Save and continue: the board, sliced
    const discard = guardOf();
    discard.h().navigateTo('pipeline', { viewing: KAREN.id });
    discard.h().discard();
    assert.deepEqual([discard.S.tab, discard.S.rep, discard.S.pending], ['pipeline', KAREN.id, null], 'Discard and continue: the board, Karen\'s');
    const save = guardOf();
    save.h().navigateTo('pipeline', { viewing: KAREN.id });
    await save.h().save();
    assert.deepEqual([save.S.tab, save.S.rep, save.S.pending], ['pipeline', KAREN.id, null], 'Save and continue: the board, Karen\'s');
    // pressed in an org since left: nothing
    const left = guardOf();
    left.h().navigateTo('pipeline', { viewing: KAREN.id });
    left.S.org = 'org_vs_b';
    left.h().discard();
    assert.deepEqual([left.S.tab, left.S.rep], ['salesManager', null], 'REGRESSION: another org\'s press sliced this org\'s board');
    // nothing unsaved: at once; a plain move leaves a slice standing; a name clears it
    const free = guardOf({ dirty: false });
    assert.equal(free.h().navigateTo('pipeline', { viewing: DANA.id }), true);
    assert.deepEqual([free.S.tab, free.S.rep, free.S.guard], ['pipeline', DANA.id, false]);
    free.h().navigateTo('tasks');
    assert.deepEqual([free.S.tab, free.S.rep], ['tasks', DANA.id], 'a plain move: the slice as it stands');
    free.h().navigateTo('pipeline', { viewing: 'Dana Rep' });
    assert.equal(free.S.rep, null, 'REGRESSION (§0.354): a slice set by a name');
});

test('VS8 under a slice a new deal (the board\'s buttons, N, O) and a new task (the Tasks button, T) open on the viewed rep by id; the window decides whether it offers them and says why where not, once the team was read — RUN as written', () => {
    // the rule
    assert.deepEqual(SLICE_SCREENS, { deal: 'pipeline', task: 'tasks' });
    assert.deepEqual(sliceSeedOf(KAREN.id, { kind: 'deal', tab: 'pipeline' }), { ownerId: KAREN.id });
    assert.deepEqual(sliceSeedOf(KAREN.id, { kind: 'task', tab: 'tasks' }), { ownerId: KAREN.id });
    for (const [rep, kind, tab, why] of [[null, 'deal', 'pipeline', 'no slice'], [KAREN.id, 'deal', 'home', 'another screen'], [KAREN.id, 'task', 'pipeline', 'a task off the Tasks tab'],
        ['Karen Smith', 'deal', 'pipeline', 'a name'], [KAREN.id, 'lead', 'pipeline', 'no such kind']]) assert.equal(sliceSeedOf(rep, { kind, tab }), null, why);
    // what the window says of a seed it does not offer (F-2: once the team was read; the load's words while not)
    const offered = [{ value: KAREN.id, label: KAREN.name }];
    const seed = { ownerId: KAREN.id };
    assert.equal(sliceSeedNoteOf('deal', seed, offered, { users: USERS }), null, 'offered: it opens on them, nothing said');
    assert.equal(sliceSeedNoteOf('deal', null, [], { users: USERS }), null, 'no seed');
    assert.equal(sliceSeedNoteOf('deal', seed, [], { users: USERS }), 'You are viewing Karen Russell, who cannot be given deals here — choose the Sales Rep.');
    assert.equal(sliceSeedNoteOf('task', seed, [], { users: USERS }), 'You are viewing Karen Russell, who cannot be given tasks here — this task is yours unless you choose another member.');
    assert.equal(sliceSeedNoteOf('deal', { ownerId: 'usr_vs_gone' }, [], { users: USERS }), 'You are viewing a member who is no longer in this organization — choose the Sales Rep.');
    assert.equal(sliceSeedNoteOf('task', { ownerId: 'usr_vs_gone' }, [], { users: USERS }), 'You are viewing a member who is no longer in this organization — this task is yours unless you choose another member.');
    assert.equal(sliceSeedNoteOf('deal', seed, [], { users: [], unread: 'Loading the team…' }), 'Loading the team…', 'REGRESSION (F-2): a team not read said as "cannot be given deals"');

    // the presses, run as written
    const lineOf = (file, re) => { const m = read(file).match(re); assert.ok(m, `${file}: ${re}`); return m[1]; };
    const runPress = (src, scope) => { const did = {}; const all = { ...scope, setEditingOpp: () => {}, setShowModal: (v) => { did.shown = v; }, setTaskRailId: (v) => { did.rail = v; }, setTaskRailMode: () => {},
        setNewDealSeed: (v) => { did.dealSeed = v; }, setEditingTask: (v) => { did.taskSeed = v; } };
        new Function(...Object.keys(all), `(${src})();`)(...Object.values(all)); return did; };
    const addDeal = lineOf('src/Tabs/PipelineTab.jsx', /\n {4}const handleAddNew = (\(\) => \{ setNewDealSeed\(.*\}); *\n/);
    const addTask = lineOf('src/Tabs/TasksTab.jsx', /\n {4}const handleAddTask = (\(\) => \{ setEditingTask\(.*\}); *\n/);
    assert.deepEqual(runPress(addDeal, { sliceSeedOf, viewingRep: KAREN.id }), { dealSeed: { ownerId: KAREN.id }, shown: true }, 'REGRESSION (§0.368): + New Deal under Karen\'s slice opened on the viewer');
    assert.deepEqual(runPress(addDeal, { sliceSeedOf, viewingRep: null }), { dealSeed: null, shown: true }, 'no slice: no seed — a stale one cleared');
    assert.deepEqual(runPress(addTask, { sliceSeedOf, viewingRep: KAREN.id }), { taskSeed: { ownerId: KAREN.id }, rail: 'new' }, 'REGRESSION (§0.368): + New Task under Karen\'s slice opened on the viewer');
    assert.deepEqual(runPress(addTask, { sliceSeedOf, viewingRep: null }), { taskSeed: null, rail: 'new' });
    // the keys: one screen, one result
    const caseOf = (open) => { const i = APP.indexOf(open); assert.ok(i >= 0, open); return APP.slice(i + open.length, APP.indexOf('                    break;', i)); };
    const key = (open, now, more = {}) => {
        const did = {};
        const all = { e: { preventDefault: () => {}, target: { tagName: 'BODY' } }, sliceSeedOf, sliceNowRef: { current: now },
            setNewDealSeed: (v) => { did.dealSeed = v; }, setEditingTask: (v) => { did.taskSeed = v; }, setEditingOpp: () => {}, setShowModal: (v) => { did.shown = v; },
            setTaskRailId: (v) => { did.rail = v; }, setTaskRailMode: () => {}, requestOrg: () => ORG, stillOrg: () => true,
            navigateToRef: { current: () => true }, setTimeout: (fn) => fn(), ...more };
        new Function(...Object.keys(all), caseOf(open))(...Object.values(all));
        return did;
    };
    assert.deepEqual(key("case 'n': case 'N':", { rep: KAREN.id, tab: 'pipeline' }), { dealSeed: { ownerId: KAREN.id }, shown: true }, 'N on the board, sliced');
    assert.deepEqual(key("case 'n': case 'N':", { rep: KAREN.id, tab: 'home' }), { dealSeed: null, shown: true }, 'N elsewhere: the board\'s slice is not there');
    assert.deepEqual(key("case 't': case 'T':", { rep: KAREN.id, tab: 'tasks' }), { taskSeed: { ownerId: KAREN.id }, rail: 'new' }, 'T on the Tasks tab, sliced');
    assert.deepEqual(key("case 't': case 'T':", { rep: KAREN.id, tab: 'pipeline' }), { taskSeed: null, rail: 'new' }, 'T elsewhere');
    assert.deepEqual(key("case 'o': case 'O':", { rep: KAREN.id, tab: 'home' }), { dealSeed: { ownerId: KAREN.id }, shown: true }, 'O opens the board: its slice seeds the deal');
    assert.deepEqual(key("case 'o': case 'O':", { rep: KAREN.id, tab: 'settings' }, { navigateToRef: { current: () => false } }), {}, 'O held by the leave guard: nothing opened');
    // the windows decide, once the team was read
    const om = read('src/components/modals/OpportunityModal.jsx');
    assert.ok(om.includes("        : seed?.ownerNote || (teamUnread ? null : sliceSeedNoteOf('deal', seed, ownerOpts, { users: settings?.users }))));"), 'the deal window says why it does not open on the viewed rep');
    assert.ok(om.includes('const start = (!opportunity && seed?.ownerId) || ownerIdOf(opportunity);') && om.includes('if (offered(start)) return start;'), 'the deal window opens on the seed when it offers them');
    const tr = read('src/components/rails/TaskRail.jsx');
    assert.ok(tr.includes("setOwnerNote(isNew && !unreadWords(loads, ['users']) ? sliceSeedNoteOf('task', { ownerId: seeded?.ownerId }, opts, { users: settings?.users }) : null);"), 'the task rail says why it does not open on the viewed rep');
});

test('VS10 a press for a tab that is off here (§0.402) moves nothing and asks nothing of an unsaved draft: it is said once, in a notice', () => {
    const off = guardOf({ closed: { quotes: 'Quotes is off.' } });
    assert.deepEqual([off.h().navigateTo('quotes'), off.h().navigateTo('quotes')], [false, false]);
    assert.deepEqual([off.S.tab, off.S.guard, off.S.pending, off.S.notices.map((n) => n.words)], ['salesManager', false, null, ['Quotes is off.']], 'REGRESSION: the header over an empty page');
    const on = guardOf({ dirty: false, closed: { quotes: 'Quotes is off.' } });
    assert.deepEqual([on.h().navigateTo('leads'), on.S.tab, on.S.notices], [true, 'leads', []]);
});
test('VS9 a notice\'s Show (§0.387): the move names its pipeline by id and sets it only as the move is taken — at once, by Discard and continue; never on Stay here, never in an org since left; a move naming none leaves the pipeline — RUN as written', () => {
    assert.deepEqual(pendingMoveOf('pipeline', { pipeline: 'pl_2' }, ORG), { tab: 'pipeline', orgId: ORG, pipeline: 'pl_2' });
    assert.deepEqual([pendingMoveOf('pipeline', { pipeline: '' }, ORG), pendingMoveOf('pipeline', { pipeline: 7 }, ORG)], [{ tab: 'pipeline', orgId: ORG }, { tab: 'pipeline', orgId: ORG }], 'none, or no id: no pipeline');
    assert.deepEqual(arrivalOf(pendingMoveOf('pipeline', { pipeline: 'pl_2' }, ORG), ORG), { tab: 'pipeline', setsSlice: false, viewing: null, pipeline: 'pl_2' }, 'the slice left as it stands');
    assert.equal(arrivalOf(pendingMoveOf('pipeline', { pipeline: 'pl_2' }, ORG), 'org_vs_b'), null);
    const free = guardOf({ dirty: false, rep: DANA.id });
    assert.equal(free.h().navigateTo('pipeline', { pipeline: 'pl_2' }), true);
    assert.deepEqual([free.S.tab, free.S.pipeline, free.S.rep], ['pipeline', 'pl_2', DANA.id], 'at once: the board on it, the slice kept');
    free.h().navigateTo('tasks');
    assert.equal(free.S.pipeline, 'pl_2', 'a plain move sets none');
    const stay = guardOf();
    assert.equal(stay.h().navigateTo('pipeline', { pipeline: 'pl_2' }), false);
    stay.h().cancel();
    assert.deepEqual([stay.S.tab, stay.S.pipeline], ['salesManager', undefined], 'REGRESSION: Stay here set the board\'s pipeline, unsaid');
    const discard = guardOf();
    discard.h().navigateTo('pipeline', { pipeline: 'pl_2' });
    discard.h().discard();
    assert.deepEqual([discard.S.tab, discard.S.pipeline], ['pipeline', 'pl_2']);
    const left = guardOf();
    left.h().navigateTo('pipeline', { pipeline: 'pl_2' });
    left.S.org = 'org_vs_b';
    left.h().discard();
    assert.deepEqual([left.S.tab, left.S.pipeline], ['salesManager', undefined], 'REGRESSION: another org\'s press set this org\'s pipeline');
});

test('VS5: this file is graded by the harness (§0.354)', () => {
    const suites = readFileSync(new URL('scripts/mutate-import.mjs', ROOT), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/viewing-slice.test.mjs'), 'SUITES runs this file');
});

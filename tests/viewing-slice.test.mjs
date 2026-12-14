// The Viewing slice is one rule (state §0.354, B4 of the rep-deals rule; docs/design/rep-deals/DESIGN.md B4; ANSWERS.md
// Q5 A; Jeff, 14 Dec: "Add the banner (Recommended)"). THE GUARD:
//   - Sales Manager's Pipeline and Their pipeline set the slice to the rep's app id, never their name;
//   - it narrows the Pipeline board and the Tasks tab alone — to that rep's own records by owner id in this org, whatever
//     Mine or All says — and each says so in a banner with the rep's current name and a Clear;
//   - Home, Reports and Quick log never read it: App hands them the lists the caller may see, unsliced.
// VS1 the rule (src/utils/viewingSlice.js); VS2 the board and VS3 the Tasks tab, RENDERED; VS4 who reads and sets it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { slicedTo, viewingNameOf, viewingWords, UNKNOWN_MEMBER } from '../src/utils/viewingSlice.js';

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
    settings: { users: USERS, fiscalYearStart: '' }, opportunities: deals, visibleOpportunities: deals, tasks, visibleTasks: tasks, activities,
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
        assert.ok(t.includes(' 1 activities logged'), `${scope} — REGRESSION (§0.354): another's or nobody's log counted under her slice`);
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
    // ViewingBar.jsx — the old bar, its slice by name — is drawn nowhere: nothing imports it (its App import went in
    // §0.354; rebuilding the bar is filed, DESIGN.md §6 "Filed instead of built"). Held to that, it is left out of the scans below.
    const BAR = 'src/components/ui/ViewingBar.jsx';
    const files = walk('src/').filter((f) => f !== BAR).map((f) => [f, read(f)]);
    assert.deepEqual(files.filter(([, s]) => /from ['"][^'"]*ViewingBar(?:\.jsx?)?['"]|import\(['"][^'"]*ViewingBar/.test(s)).map(([f]) => f), [], 'REGRESSION: the old Viewing bar is imported again — it sets the slice by name');
    const sets = files.flatMap(([f, s]) => (s.match(/setViewingRep\([^)]*\)/g) || []).map((m) => `${f} ${m}`)).sort();
    assert.deepEqual(sets, [
        'src/Tabs/PipelineTab.jsx setViewingRep(null)',
        'src/Tabs/SalesManagerTab.jsx setViewingRep(rs.rep.id)',
        'src/Tabs/SalesManagerTab.jsx setViewingRep(rs.rep.id)',
        'src/Tabs/TasksTab.jsx setViewingRep(null)',
    ], 'REGRESSION (§0.354): the slice set by anything but a rep\'s app id, or cleared elsewhere');
    // Every reference to the setter, not only its calls: a setter handed on uncalled (onSelect={setViewingRep}) would set
    // the slice to whatever a picker holds. Each file: the calls above, and one destructure (the hook: made and returned).
    const refs = Object.fromEntries(files.map(([f, s]) => [f, (s.match(/\bsetViewingRep\b/g) || []).length]).filter(([, n]) => n));
    assert.deepEqual(refs, { 'src/App.jsx': 2, 'src/Tabs/PipelineTab.jsx': 2, 'src/Tabs/SalesManagerTab.jsx': 3, 'src/Tabs/TasksTab.jsx': 2, 'src/hooks/useUIState.js': 2 },
        'REGRESSION (§0.354): the slice\'s setter reached by a file, or handed on, beyond its calls');
    const readers = files.filter(([, s]) => /\bviewingRep\b/.test(s)).map(([f]) => f).sort();
    assert.deepEqual(readers, ['src/App.jsx', 'src/Tabs/PipelineTab.jsx', 'src/Tabs/TasksTab.jsx', 'src/hooks/useUIState.js', 'src/utils/viewingSlice.js'],
        'REGRESSION (§0.354, Q5 A): a screen besides the board and the Tasks tab reads the Viewing slice (Home, Reports and Quick log never)');
    const app = read('src/App.jsx');
    assert.ok(app.includes('    const visibleAllPipelines = (opportunities || []).filter(opp => isRepVisible(opp.salesRep));\n'), 'every pipeline the caller may see, unsliced');
    assert.ok(app.includes('    const visibleTasks = (tasks || []).filter(t => isRepVisible(t.assignedTo));\n'), 'the tasks the caller may see, unsliced');
    assert.equal((app.match(/\bviewingRep\b/g) || []).length, 3, 'App hands the slice on (its state hook, the context) and the phone\'s Tasks badge reads it');
    assert.ok(app.includes('const overdueCount = slicedTo(visibleTasks, viewingRep, activeOrgId).filter(t => {'),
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

test('VS5: this file is graded by the harness (§0.354)', () => {
    const suites = readFileSync(new URL('scripts/mutate-import.mjs', ROOT), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/viewing-slice.test.mjs'), 'SUITES runs this file');
});

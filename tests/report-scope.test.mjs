// tests/report-scope.test.mjs
//
// Whose records Reports holds. The Activity report's "Total activities" read 23 for every rep a manager selected,
// because the Rep / Team / Territory slice was applied to opportunities and never to activities (0.67); the Leads tab
// never took it either (0.68). Since state §0.361 (B7; Jeff, 14 Dec: "Their own records by id only") the role gate and
// the slice are both sets of member app ids, on every list the tab reads: deals, activities, leads and tasks. The rules
// are pure here; the tab is drawn whole, as each role, with each slice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { gateIdsOf, sliceIdsOf, bothIds, recordsIn, membersIn, repsInScopeOf, sellersIn, withOwnRole, repChoicesIn, teamChoicesIn, territoryChoicesOf, pickIn, teamScopeWords } from '../src/utils/reportScope.js';
import { accountsInReport, runReport } from '../src/utils/reportQuery.js';
import { isoLocal } from '../src/utils/dateLocal.js';
import { currentFiscalYear } from '../src/utils/reportPeriod.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');

// ── one org's people ─────────────────────────────────────────────────────────
const ORG = 'org_rs_a';
const YEAR = currentFiscalYear(1);
const plan = (n) => ({ quotaPlans: { [YEAR]: { annual: n * 4, quarters: [n, n, n, n], months: null } } });
const ADA = { id: 'usr_rs_ada', name: 'Ada Admin', userType: 'Admin', active: true };
const MAX = { id: 'usr_rs_max', name: 'Max Manager', userType: 'Manager', teamId: 'team_w', team: 'West', active: true };
const KAY = { id: 'usr_rs_kay', name: 'Kay New', userType: 'User', teamId: 'team_w', team: 'Old West', active: true, ...plan(1000) };   // renamed; her team renamed under her
const SAM = { id: 'usr_rs_sam', name: 'Sam Same', userType: 'User', team: 'East', active: true, territory: 'South', ...plan(2000) };   // a team by its stored name alone
const SAM2 = { id: 'usr_rs_sam2', name: 'Sam Same', userType: 'User', teamId: 'team_e', team: 'East', active: true, ...plan(4000) };   // another member of that name
const OLLIE = { id: 'usr_rs_ollie', name: 'Ollie Off', userType: 'User', teamId: 'team_w', team: 'West', active: false };
const DIS = { id: 'usr_rs_dis', name: 'Dee Dispatch', userType: 'Dispatcher', active: true };
const USERS = [ADA, MAX, KAY, SAM, SAM2, OLLIE, DIS];
const TEAMS = [{ id: 'team_w', name: 'West' }, { id: 'team_e', name: 'East' }, { id: 'team_x', name: 'Nobody here' }];
const TERRITORIES = [{ id: 'ter_n', name: 'North', repIds: [KAY.id] }];
const rec = (id, owner, more) => ({ id, orgId: ORG, ownerId: owner ? owner.id : null, ...more });
const ids = (list) => list.map((x) => x.id);
const set = (s) => (s === null ? null : [...s].sort());
const AT = { users: USERS, teams: TEAMS, territories: TERRITORIES };

// ── the rules ────────────────────────────────────────────────────────────────

test('the gate: an Admin and a Dispatcher the whole org, a Manager their team by id and themselves, anyone else themselves — and nobody known here, nobody', () => {
    const gate = (o) => set(gateIdsOf({ users: USERS, teams: TEAMS, ...o }));
    assert.equal(gate({ wholeOrg: true, me: ADA.id }), null);
    assert.equal(gate({ wholeOrg: true, me: null }), null);
    assert.deepEqual(gate({ manager: true, me: MAX.id }), [KAY.id, MAX.id, OLLIE.id].sort(), 'KAY by her team id, though the name stored beside it is the old one');
    assert.deepEqual(gate({ manager: true, me: SAM.id }), [SAM.id, SAM2.id].sort(), 'a team by the stored name, only where no id is');
    assert.deepEqual(gate({ manager: true, me: ADA.id }), [ADA.id], 'a Manager on no team: themselves — never every member with no team');
    assert.deepEqual(gate({ manager: false, me: KAY.id }), [KAY.id]);
    for (const me of [null, undefined, '', 'user_clerkid']) {
        assert.deepEqual(gate({ manager: false, me }), [], `${me}: nobody's records, never the unassigned`);
        assert.deepEqual(gate({ manager: true, me }), []);
    }
});

test('the slice: a rep by app id, a team by its id, a territory by its list, else the profile; none is null, and an empty one is nobody', () => {
    const slice = (s) => set(sliceIdsOf(s, AT));
    assert.equal(slice({}), null);
    assert.equal(slice(null), null);
    assert.deepEqual(slice({ rep: SAM.id }), [SAM.id], 'one of two members of a name');
    assert.deepEqual(slice({ team: 'team_w' }), [KAY.id, MAX.id, OLLIE.id].sort());
    assert.deepEqual(slice({ team: 'team_e' }), [SAM.id, SAM2.id].sort());
    assert.deepEqual(slice({ territory: 'North' }), [KAY.id]);
    assert.deepEqual(slice({ territory: 'South' }), [SAM.id], 'a territory on the profile alone');
    assert.deepEqual(slice({ team: 'team_gone' }), [], 'a team nobody is on selects nothing, not everything');
    assert.deepEqual(slice({ rep: KAY.id, team: 'team_e' }), [KAY.id], 'the rep first');
    assert.deepEqual(slice({ team: 'team_e', territory: 'North' }), [SAM.id, SAM2.id].sort(), 'then the team');
});

test('the slice stands on the gate: in both; neither null reads as everyone, an empty one as no one', () => {
    const a = new Set([KAY.id, SAM.id]);
    assert.equal(bothIds(null, null), null);
    assert.equal(bothIds(null, a), a);
    assert.equal(bothIds(a, null), a);
    assert.deepEqual(set(bothIds(a, new Set([SAM.id, ADA.id]))), [SAM.id]);
    assert.deepEqual(set(bothIds(new Set(), null)), []);
    assert.deepEqual(set(bothIds(new Set(), a)), []);
});

test('recordsIn: by owner id in this org, whatever name the record carries; null hands the list back; an unassigned record is nobody\'s', () => {
    const rows = [rec('mine', KAY, { salesRep: 'Kay Old' }), rec('named', SAM, { salesRep: 'Kay New' }), rec('open', null, { salesRep: 'Kay New' }), { id: 'other', orgId: 'org_rs_b', ownerId: KAY.id }];
    assert.equal(recordsIn(rows, null, { orgId: ORG }), rows);
    assert.deepEqual(ids(recordsIn(rows, new Set([KAY.id]), { orgId: ORG })), ['mine'], 'REGRESSION: a renamed member lost their records, and took those of the name');
    assert.deepEqual(recordsIn(rows, new Set(), { orgId: ORG }), []);
    assert.deepEqual(recordsIn(undefined, null, { orgId: ORG }), []);
});

test('the members in scope: reps on the roster, active (Q12); who sells; the viewer\'s own role on their own directory row', () => {
    const reps = (u, s) => repsInScopeOf(u, s).map((r) => r.id);
    assert.deepEqual(repsInScopeOf(USERS, null), [{ id: KAY.id, name: 'Kay New' }, { id: SAM.id, name: 'Sam Same' }, { id: SAM2.id, name: 'Sam Same' }], 'no Admin, Manager or Dispatcher; a deactivated rep is none');
    assert.deepEqual(reps(USERS, new Set([OLLIE.id, SAM2.id, ADA.id])), [SAM2.id]);
    assert.deepEqual(reps([{ name: 'No id', userType: 'User' }, { id: 'usr_x' }], null), ['usr_x'], 'a row with no role still counts, as it always has');
    assert.deepEqual(reps([{ id: 'usr_y', role: 'Admin' }], null), [], 'a role held in its other field');
    assert.deepEqual(reps(USERS, new Set()), []);
    assert.deepEqual(membersIn(USERS, undefined), [], 'a set not handed in is nobody, never everybody');
    const sells = (deals, s) => sellersIn(USERS, deals, s, { orgId: ORG }).map((u) => u.id).sort();
    const adas = rec('d', ADA, { stage: 'Proposal' });
    assert.ok(sells([adas], null).includes(ADA.id) && !sells([], null).includes(ADA.id), 'an Admin who owns a deal sells');
    assert.ok(!sells([{ ...adas, orgId: 'org_rs_b' }], null).includes(ADA.id), 'a deal of another org makes nobody a seller here');
    assert.deepEqual(sells([adas], new Set([ADA.id, KAY.id])), [ADA.id, KAY.id].sort());
    const directory = [{ id: KAY.id, name: 'Kay New' }, { id: DIS.id, name: 'Dee Dispatch' }];
    assert.deepEqual(withOwnRole(directory, DIS.id, 'Dispatcher'), [directory[0], { ...directory[1], userType: 'Dispatcher' }]);
    assert.deepEqual(withOwnRole([ADA], ADA.id, 'User'), [ADA], 'a row that holds a role is never touched');
    assert.deepEqual(withOwnRole([{ name: 'No id' }], null, 'User'), [{ name: 'No id' }], 'no viewer known: no row is theirs');
});

test('the choices: members by id, told apart where they share a name; teams by id; territories by name; a pick they do not hold is none', () => {
    const deals = [rec('d', OLLIE), rec('e', null)];
    const reps = repChoicesIn(USERS, deals, null, { orgId: ORG });
    assert.deepEqual(reps.map((r) => r.value), [KAY.id, OLLIE.id, SAM.id, SAM2.id], 'the active reps, and a deactivated member who owns a deal');
    assert.equal(new Set(reps.map((r) => r.label)).size, 4, 'no two read alike');
    assert.deepEqual(repChoicesIn(USERS, deals, new Set([KAY.id, MAX.id]), { orgId: ORG }).map((r) => r.value), [KAY.id]);
    assert.deepEqual(teamChoicesIn(USERS, TEAMS, null), [{ value: 'team_e', label: 'East' }, { value: 'team_w', label: 'West' }], 'a team with nobody on it is not offered');
    assert.deepEqual(teamChoicesIn(USERS, TEAMS, new Set([KAY.id])), [{ value: 'team_w', label: 'West' }]);
    assert.deepEqual(territoryChoicesOf(USERS, TERRITORIES).map((t) => t.value), ['North', 'South']);
    assert.equal(pickIn(reps, SAM.id), SAM.id);
    assert.equal(pickIn(reps, 'usr_removed'), null, 'REGRESSION: a pick left from another org narrowed to nobody under a box that drew another');
    assert.equal(pickIn([], null), null);
});

test('accountsInReport (Q9 "Both"): the accounts the members own and every account holding one of their deals; a Sales Rep\'s their own; whose account a deal stands on is the same for everyone', () => {
    const acc = (id, owner, more) => rec(id, owner, { name: id, state: id, ...more });
    const accounts = [acc('kays', KAY), acc('sams', SAM), acc('sold', SAM), acc('kept', SAM), acc('gone', SAM, { mergeArchived: true, mergedIntoId: 'kept' }), acc('nobodys', null), { ...acc('theirs', KAY), orgId: 'org_rs_b' }];
    const deals = [rec('d1', KAY, { accountId: 'sold', stage: 'Closed Won', arr: 10 }), rec('d2', KAY, { accountId: 'gone', stage: 'Closed Won', arr: 5 })];
    const of = (s, o) => ids(accountsInReport(accounts, deals, s, { orgId: ORG, ...o }));
    assert.deepEqual(accountsInReport(accounts, deals, null, { orgId: ORG }), accounts, 'no narrowing');
    assert.deepEqual(of(new Set([KAY.id])), ['kays', 'sold', 'kept'], 'what she owns here, never another org\'s, and where her deals stand — the merged-away account\'s on its survivor');
    assert.deepEqual(of(new Set([KAY.id]), { ownOnly: true }), ['kays'], 'a Sales Rep: their own alone');
    assert.deepEqual(of(new Set()), ['kept', 'sold'].sort((a, b) => ids(accounts).indexOf(a) - ids(accounts).indexOf(b)), 'an empty set owns none; the deals handed in still stand somewhere');
    const report = (list, narrowed, dls) => Object.fromEntries(runReport({ source: 'Accounts', dims: ['state'], metrics: ['revenue'], period: 'all', limit: 50 }, { opportunities: dls, accounts: narrowed, allAccounts: list, leads: [], activities: [], settings: {} }, { fiscalStart: 1 }).rows.map((r) => [r.keys[0], Object.values(r.values)[0]]));
    const hers = new Set([KAY.id]);
    assert.deepEqual(report(accounts, accountsInReport(accounts, deals, hers, { orgId: ORG }), deals), { kays: 0, sold: 10, kept: 5 }, 'the merged-away one is never a row, its deal\'s money on its survivor');
    // A deal with no account id, by its name: read from the whole list, the same account whoever looks.
    const named = [rec('d3', KAY, { account: 'Acme', stage: 'Closed Won', arr: 100 })];
    const led = [acc('S1', KAY), acc('S2', SAM), acc('g1', null, { name: 'Acme', mergeArchived: true, mergedIntoId: 'S1' }), acc('g2', null, { name: 'Acme', mergeArchived: true, mergedIntoId: 'S2' })];
    assert.deepEqual(report(led, accountsInReport(led, named, hers, { orgId: ORG }), named), { S1: 0 }, 'REGRESSION: a name leading to two accounts led to hers once the other was left out');
    const twins = [acc('A', KAY, { name: 'Acme' }), acc('B', null, { name: 'Acme' })];
    assert.deepEqual(report(twins, accountsInReport(twins, named, hers, { orgId: ORG, ownOnly: true }), named), { A: 0 }, 'REGRESSION: the other account of the name left out, its deal moved onto hers');
    assert.deepEqual(report(undefined, twins, named), { A: 0, B: 100 }, 'no whole list handed in (a delivery): the accounts it was given');
});

// ── the tab, drawn ───────────────────────────────────────────────────────────

const require = createRequire(import.meta.url);
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
// The picks and the period are the tab's own state: their starting values are read from globalThis.__rs, the only change made.
const STARTS = [['const [repPick, setReportsRep] = useState(null);', 'rep'], ['const [teamPick, setReportsTeam] = useState(null);', 'team'],
    ['const [territoryPick, setReportsTerritory] = useState(null);', 'territory']];
let tab = null;
const built = () => {
    if (tab) return tab;
    let contents = read('src/Tabs/ReportsTab.jsx');
    const start = (line, to) => { assert.equal(contents.split(line).length, 2, line); contents = contents.replace(line, to); };
    for (const [line, k] of STARTS) start(line, line.replace('useState(null)', `useState(globalThis.__rs.${k} ?? null)`));
    start("const [reportTimePeriod, setReportTimePeriod] = useState('all');", "const [reportTimePeriod, setReportTimePeriod] = useState(globalThis.__rs.period ?? 'all');");
    const out = buildSync({ stdin: { contents: `${contents}\nexport { AppProvider } from '../AppContext.jsx';`, resolveDir: fileURLToPath(new URL('src/Tabs/', ROOT)), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return (tab = m.exports);
};
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const TODAY = isoLocal(new Date());
const won = (id, owner, arr, more) => rec(id, owner, { opportunityName: `Won ${id}`, account: 'Acme', stage: 'Closed Won', arr, wonDate: TODAY, createdDate: TODAY, forecastedCloseDate: TODAY, pipelineId: 'p1', ...more });
const act = (id, owner, more) => rec(id, owner, { type: 'Call', date: TODAY, ...more });
const DEALS = [won('k1', KAY, 7000, { salesRep: 'Kay Old' }), won('s1', SAM, 500, { salesRep: 'Sam Same' }), won('s2', SAM2, 90, { salesRep: 'Sam Same' }),
    won('n1', null, 60000, { salesRep: 'Kay New' })];
const ACTS = [act('a1', KAY, { author: 'Kay Old' }), act('a2', KAY, { author: 'Kay Old' }), act('a3', SAM, { author: 'Sam Same' }), act('a4', SAM2, { author: 'Sam Same' }), act('a5', null, { author: 'Kay New' })];
const LEADS = [rec('l1', KAY, { name: 'Lead Kay', assignedTo: 'Kay Old', createdAt: TODAY }), rec('l2', SAM, { name: 'Lead Sam', assignedTo: 'Sam Same', createdAt: TODAY }), rec('l3', null, { name: 'Lead None', assignedTo: 'Kay New', createdAt: TODAY })];
const TASKS = [rec('t1', KAY, { title: 'Task Kay', status: 'Open', dueDate: '2020-01-02' }), rec('t2', SAM, { title: 'Task Sam', status: 'Open', dueDate: '2020-01-02' })];
const draw = (subTab, me, role, picks = {}, over = {}) => {
    const { default: ReportsTab, AppProvider } = built();
    const ctx = { settings: { users: USERS, teams: TEAMS, territories: TERRITORIES, fiscalYearStart: '1' }, opportunities: DEALS, visibleAllPipelines: DEALS, accounts: [], contacts: [], tasks: TASKS, activities: ACTS, leads: LEADS,
        currentUser: me?.name || '', userRole: role, getQuarter: () => 'Q1', getQuarterLabel: () => 'Q1', getStageColor: () => '#000', exportToCSV: () => {}, visibleAccounts: [], visibleContacts: [], visibleTasks: TASKS,
        isMobile: false, setViewingAccount: () => {}, showConfirm: () => {}, myProfileHere: null, myIdHere: me?.id ?? null, loads: {}, activeOrgId: ORG, settingsOrgId: ORG, ...over };
    const was = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => (k === 'tab:reports:subTab' ? subTab : null), setItem: () => {}, removeItem: () => {} };
    globalThis.__rs = picks;
    try { const html = renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(ReportsTab))); return over.html ? html : textOf(html); }
    finally { delete globalThis.__rs; if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
};
const after = (t, words, n = 400) => { const i = t.indexOf(words); assert.ok(i >= 0, `${words} — not drawn`); return t.slice(i, i + n); };

const board = (t) => { const b = after(t, 'Quota attainment — leaderboard', 2500); const j = b.indexOf('Rep metrics'); return b.slice(b.indexOf('Trend (6mo) Quota') + 17, j < 0 ? undefined : j); };
const times = (t, words) => t.split(words).length - 1;
// What each role's own member list holds: an Admin's and a Manager's whole rows, a Dispatcher's directory (no quota), a Sales Rep's names.
const DIRECTORY = USERS.map(({ id, name, active, userType, team, teamId, territory }) => ({ id, name, active, role: userType, userType, team, teamId: teamId || null, territory }));
const NAMES = USERS.map(({ id, name, active }) => ({ id, name, active }));
const listed = (users) => ({ settings: { users, teams: TEAMS, territories: TERRITORIES, fiscalYearStart: '1' } });

test('Performance, an Admin: a row a member who sells, their wins by id — a renamed rep one row, two of one name two rows, nobody\'s deal on no row — RENDERED', () => {
    const t = draw('performance', ADA, 'Admin', { period: 'FY' });
    assert.equal(board(t).trim().startsWith('KN Kay New Sales Rep 175% $4K SS Sam Same Sales Rep 6% $8K SS Sam Same Sales Rep 1% $16K OO Ollie Off Sales Rep — —'), true, board(t));
    assert.ok(!t.includes('Kay Old'), 'REGRESSION: a renamed rep was two rows, each with half');
    assert.ok(t.includes(' of $28K '), "the members' plans: (1000 + 2000 + 4000) × 4");
    assert.ok(t.includes('KN Kay New 1 100% avg $7K +177% vs team 0d avg 2.00×'), 'her two calls, logged under her old name, and her one win — never the nobody\'s deal that carries her name');
    assert.equal(times(t, '2.00×'), 1);
});

test('Performance, one of two members of a name picked: their wins, their quota and their deals alone — RENDERED', () => {
    const t = draw('performance', ADA, 'Admin', { period: 'FY', rep: SAM.id });
    assert.ok(t.includes('Team attainment 6% $500 of $8K ') && t.includes(' 1 won / 0 lost '), 'REGRESSION: both members of the name');
    assert.equal(times(board(t), 'Sam Same Sales Rep'), 1);
    assert.ok(t.includes('Won deals — Sam Same (member 1 of 2 of this name) ') && t.includes('Won s1 ') && !t.includes('Won s2 '), 'the section names who the box names, and lists their deals by id');
});

test('Performance: each member\'s open and lost deals are their own — win rate, committed line, activity ratio and trend — RENDERED', () => {
    const open = (id, owner, more) => won(id, owner, 4000, { stage: 'Proposal', wonDate: null, forecastCategory: 'commit', ...more });
    const lost = (id, owner) => won(id, owner, 50, { stage: 'Closed Lost', wonDate: null, lostDate: TODAY });
    const deals = [...DEALS, open('o1', KAY), open('o2', SAM), open('o3', SAM), open('o4', SAM), lost('x1', KAY), lost('x2', SAM), lost('x3', SAM), lost('x4', SAM)];
    const t = draw('performance', ADA, 'Admin', { period: 'FY' }, { visibleAllPipelines: deals });
    const row = (who) => after(t.slice(t.indexOf('Rep metrics')), who, 90);
    assert.ok(row('Kay New').startsWith('Kay New 1 50% ') && /avg 2\.00× /.test(row('Kay New')), row('Kay New'));
    assert.ok(row('Sam Same').startsWith('Sam Same 1 25% ') && /0\.33× /.test(row('Sam Same')), row('Sam Same'));
    const html = draw('performance', ADA, 'Admin', { period: 'FY' }, { html: true, visibleAllPipelines: deals });
    const trends = [...html.slice(html.indexOf('Quota attainment — leaderboard'), html.indexOf('Rep metrics')).matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(trends.length, 4, 'a trend a row');
    const gold = [...html.slice(html.indexOf('Quota attainment — leaderboard'), html.indexOf('Rep metrics')).matchAll(/width:([-\d.]+)%;background:#3a5530;height:100%"><\/div><div style="width:([-\d.]+)%/g)].map((m) => Math.round(m[2]));
    assert.deepEqual(gold.slice(1, 3), [95, 0], "the committed line: three commit deals of one Sam Same's, none of the other's");
    const none = drawnTrends([won('k1', KAY, 7000)]);
    assert.equal(none.filter((d) => / 80,0$|L80,0$/.test(d)).length, 1, 'REGRESSION: every row drew the whole org\'s trend — her win is on her row alone: ' + none.join(' | '));
    function drawnTrends(list) {
        const h = draw('performance', ADA, 'Admin', { period: 'FY' }, { html: true, visibleAllPipelines: list });
        return [...h.slice(h.indexOf('Quota attainment — leaderboard'), h.indexOf('Rep metrics')).matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
    }
});

test('the slicer offers members, teams and territories by id, each button picks its own first and clears the others — RENDERED', () => {
    const drawn = (me, role, picks) => draw('activity', me, role, picks, { html: true });
    const options = (html) => [...html.matchAll(/<option value="([^"]+)"( selected="")?>([^<]+)<\/option>/g)].map((m) => [m[1], m[3], !!m[2]]);
    const has = (html, rows) => { const o = JSON.stringify(options(html)); for (const r of rows) assert.ok(o.includes(JSON.stringify(r)), JSON.stringify(r) + ' not in ' + o); };
    assert.ok(drawn(ADA, 'Admin', {}).includes('Grouped by'));
    has(drawn(ADA, 'Admin', { rep: SAM.id }), [[KAY.id, 'Kay New', false], [SAM.id, 'Sam Same (member 1 of 2 of this name)', true], [SAM2.id, 'Sam Same (member 2 of 2 of this name)', false]]);
    has(drawn(ADA, 'Admin', { team: 'team_w' }), [['team_e', 'East', false], ['team_w', 'West', true]]);
    has(drawn(ADA, 'Admin', { territory: 'South' }), [['North', 'North', false], ['South', 'South', true]]);
    const max = draw('activity', MAX, 'Manager', { territory: 'South' });
    assert.ok(max.includes('Grouped by') && after(max, 'Total activities').startsWith('Total activities 2 ') && !drawn(MAX, 'Manager', {}).includes('>Territory<'), 'a Manager is offered no territory, and a pick held narrows nothing');
    const src = read('src/Tabs/ReportsTab.jsx');
    for (const line of [
        "if (opt.value === 'rep')       { setReportsRep(rAllReps[0]?.value||null); setReportsTeam(null); setReportsTerritory(null); }",
        "if (opt.value === 'team')      { setReportsTeam(rAllTeams[0]?.value||null); setReportsRep(null); setReportsTerritory(null); }",
        "if (opt.value === 'territory') { setReportsTerritory(rAllTerritories[0]?.value||null); setReportsRep(null); setReportsTeam(null); }",
        '<button onClick={() => { setReportsRep(null); setReportsTeam(null); setReportsTerritory(null); }}',
        'onChange={e => setReportsRep(e.target.value||null)}', 'onChange={e => setReportsTeam(e.target.value||null)}', 'onChange={e => setReportsTerritory(e.target.value||null)}',
    ]) assert.equal(src.split(line).length, 2, line);
});

test('the slice reaches the activities and the leads as it does the deals — RENDERED', () => {
    const acts = (picks) => after(draw('activity', ADA, 'Admin', picks), 'Total activities', 60);
    assert.ok(acts({}).startsWith('Total activities 5 this period Per rep 2 '), acts({}));   // three active reps
    assert.ok(acts({ rep: KAY.id }).startsWith('Total activities 2 this period Per rep 2 '), 'REGRESSION (0.67): the count stayed the whole org\'s');
    assert.ok(acts({ team: 'team_e' }).startsWith('Total activities 2 this period Per rep 1 '), acts({ team: 'team_e' }));
    assert.ok(acts({ territory: 'South' }).startsWith('Total activities 1 this period Per rep 1 '));
    const quiet = draw('activity', ADA, 'Admin', {}, { activities: ACTS.filter((a) => a.ownerId === KAY.id || !a.ownerId) });
    assert.ok(after(quiet, 'Total activities').startsWith('Total activities 3 this period Per rep 1 '), 'REGRESSION (0.68): divided by who logged, not by the reps — ' + after(quiet, 'Total activities', 60));
    assert.ok(acts({ rep: 'usr_rs_gone' }).startsWith('Total activities 5 '), 'a pick the box does not hold narrows nothing');
    const leads = (picks) => after(draw('leads', ADA, 'Admin', picks), 'Total leads', 30);
    assert.ok(leads({}).startsWith('Total leads 3 '));
    assert.ok(leads({ territory: 'North' }).startsWith('Total leads 1 '), 'REGRESSION (0.68): the Leads tab never took the slice');
    const grid = after(draw('activity', ADA, 'Admin', { team: 'team_e' }), 'Team activity rhythm');
    assert.ok(grid.includes('14d Sam Same 1 Sam Same 1 ') && !grid.includes('Kay New'), 'a row a member, two of one name apart');
});

test('a scope with no rep in it lists the members who logged there — an Admin who owns deals, picked — RENDERED', () => {
    const over = { activities: [...ACTS, act('a9', ADA, { author: 'Ada Admin' })], visibleAllPipelines: [...DEALS, won('ad1', ADA, 100)] };
    const t = draw('activity', ADA, 'Admin', { rep: ADA.id }, over);
    assert.ok(t.includes('Total activities 1 this period Per rep 1 ') && after(t, 'Team activity rhythm').includes('14d Ada Admin 1 '), after(t, 'Total activities'));
});

test('a Manager: their team by id and themselves, the team named as it is called now; a Sales Rep: their own records alone — RENDERED', () => {
    const m = draw('performance', MAX, 'Manager', { period: 'FY' });
    assert.ok(m.includes('Showing your data and your team (West) ') && !m.includes('Old West'));
    const off = listed(USERS.map((u) => (u.id === MAX.id ? { ...u, team: ' Gone West ' } : u)));
    const left = draw('performance', MAX, 'Manager', { period: 'FY' }, { settings: { ...off.settings, teams: [] } });
    assert.ok(left.includes('Showing your data and your team (Gone West) ') && left.includes(' $7K of $4K '), 'REGRESSION: a team off the list read "Showing your data" over its members\' records');
    assert.deepEqual([teamScopeWords([], new Set([MAX.id, KAY.id]), MAX.id, [MAX, { ...KAY }].map(({ team, ...u }) => u)), teamScopeWords([], new Set([MAX.id]), MAX.id, USERS), teamScopeWords([{ value: 'team_w', label: 'West' }], new Set([MAX.id]), MAX.id, USERS)],
        [' and your team', '', ' and your team (West)'], 'no name known; alone on no team; alone on a listed one');
    assert.ok(m.includes(' $7K of $4K ') && !m.includes('Sam Same'), "REGRESSION: a Manager's quota was the whole org's — " + after(m, 'Team attainment', 60));
    assert.ok(after(draw('activity', MAX, 'Manager'), 'Total activities').startsWith('Total activities 2 '));
    assert.ok(after(draw('activity', MAX, 'Manager', { rep: SAM.id }), 'Total activities').startsWith('Total activities 2 '), 'a pick off their team is no pick');
    const own = { ...listed(NAMES), myProfileHere: { id: KAY.id, quotaPlans: KAY.quotaPlans } };
    const r = draw('performance', KAY, 'User', { period: 'FY' }, own);
    assert.ok(r.includes('Showing your data only ') && r.includes('Team attainment 175% $7K of $4K ') && !r.includes('Sam Same'), after(r, 'Showing'));
    assert.ok(!r.includes('Grouped by'), 'no slicer');
    const none = draw('performance', KAY, 'User', { period: 'FY' }, { ...own, visibleAllPipelines: [] });
    assert.ok(none.includes('Team attainment 0% $0 of $4K ') && board(none).includes('Kay New Sales Rep'), "a rep with no deal yet is still a rep, with their own quota: their list names no role, so the viewer's own is put on their row");
    assert.ok(after(draw('activity', KAY, 'User', {}, own), 'Total activities').startsWith('Total activities 2 this period Per rep 2 '), "nobody's log that carries her name is not hers");
    assert.ok(after(draw('activity', KAY, 'User', { rep: SAM.id }, own), 'Total activities').startsWith('Total activities 2 '), 'a held pick opens nothing');
});

test('a viewer with no member record here reads no records and is told why — never the unassigned — RENDERED', () => {
    const over = { ...listed(NAMES), currentUser: 'Kay New' };
    const t = draw('activity', null, 'User', {}, over);
    assert.ok(t.includes('You have no member record in this organization, so Reports shows no records — ask an Admin to add you.') && !t.includes('Showing your data'));
    assert.ok(t.includes('Total activities 0 '), after(t, 'Total activities'));
    assert.ok(draw('leads', null, 'User', {}, over).includes('No leads in this period.'));
    const m = draw('activity', null, 'Manager');
    assert.ok(m.includes('You have no member record in this organization') && !m.includes('Showing your data') && m.includes('Total activities 0 '), 'a Manager with none is told the same');
});

test('a Dispatcher: the whole org and every slice, over a list that carries no quota — told who sees quotas, never that none is set — RENDERED', () => {
    const over = listed(DIRECTORY);
    const t = draw('performance', DIS, 'Dispatcher', { period: 'FY' }, over);
    assert.ok(t.includes(' $68K won · quotas are shown to Admins and Managers ') && !t.includes('no quota set'), after(t, 'Team attainment', 120));
    assert.ok(!t.includes('Showing your data') && board(t).includes('Kay New Sales Rep'));
    const p = draw('pipeline', DIS, 'Dispatcher', { period: 'FY' }, over);
    assert.ok(p.includes('Quotas are shown to Admins and Managers') && !p.includes('No quota set'));
    assert.ok(draw('pipeline', DIS, 'Dispatcher', {}, over).includes('All time and custom dates have no quota'), 'those dates have none for anybody');
    assert.ok(after(draw('activity', DIS, 'Dispatcher', { team: 'team_w' }, over), 'Total activities').startsWith('Total activities 2 '), "the Team slice, by the directory's team id");
    const empty = draw('performance', DIS, 'Dispatcher', { period: 'FY' }, { ...listed([DIRECTORY.find((u) => u.id === DIS.id)]), visibleAllPipelines: [] });
    assert.ok(empty.includes('No reps to show.') && !empty.includes('No quota data'));
    // A Dispatcher who was a rep, with a plan and a deal of their own: one quota is no measure of the whole org's wins.
    const was = { ...over, myProfileHere: { id: DIS.id, ...plan(250) }, visibleAllPipelines: [...DEALS, won('dd', DIS, 10)] };
    const once = draw('performance', DIS, 'Dispatcher', { period: 'FY' }, was);
    assert.ok(once.includes(' won · quotas are shown to Admins and Managers ') && /Dee Dispatch Dispatcher — — /.test(board(once)), 'REGRESSION: their own quota read as the org\'s — ' + after(once, 'Team attainment', 120));
    assert.ok(draw('pipeline', DIS, 'Dispatcher', { period: 'FY' }, was).includes('Quotas are shown to Admins and Managers'));
    const library = (me, role, o) => after(draw('custom', me, role, {}, o), 'Quota pacing', 400);
    assert.ok(library(DIS, 'Dispatcher', was).includes('quotas are shown to Admins and Managers') && !/ of \$1K FY|no quota set|no FY/.test(library(DIS, 'Dispatcher', was)), 'the Reports library too — ' + library(DIS, 'Dispatcher', was));
    assert.ok(/ of \$28K FY\d+ quota/.test(library(ADA, 'Admin', {})), library(ADA, 'Admin', {}));
    const admin = draw('performance', ADA, 'Admin', { period: 'FY' }, listed(USERS.map(({ quotaPlans, ...u }) => u)));
    assert.ok(admin.includes(' $68K won · no quota set '), 'an Admin: none is set');
});

// ── what a render does not reach ─────────────────────────────────────────────

test('ReportsTab: the timed sets start from the sliced ones; each sub-tab is handed the gated and sliced sets, the rep lists by id', () => {
    const src = read('src/Tabs/ReportsTab.jsx');
    // The library's two templates a Dispatcher reads with no quota in hand (state §0.361).
    assert.ok(src.includes("{quotaHidden ? 'Accuracy by rep is measured against quotas, which are shown to Admins and Managers.' : 'No per-rep data yet.") && src.includes("{repQuota>0 ? 'Quota' : quotaHidden ? 'Not shown' : 'No quota'}"));
    assert.equal(src.split("quotaHidden ? 'quotas are shown to Admins and Managers' : `no quota set for ${currentQ.label}`").length, 3);
    for (const line of [
        'const roster = withOwnRole(quotaUsers, myIdHere, userRole);',
        'const cmpReps       = comparedActivities ? memberIdSet(comparedActivities.map(ownerIdOf)).size : 0;',
        "const builderData = () => ({ opportunities: reportsOpps || [], accounts: builderAccounts || [], allAccounts: accounts || [], leads: leads || [], activities: activities || [], settings: settings || {} });",
        'const scopeIds = bothIds(gateIds, sliceIds);',
        'const reportsOpps       = recordsIn(visibleAllPipelines, scopeIds, inThisOrg);',
        'const reportsActivities = recordsIn(activities, scopeIds, inThisOrg);',
        'const reportsLeads      = recordsIn(leads, scopeIds, inThisOrg);',
        'const reportsTasks      = recordsIn(tasks, scopeIds, inThisOrg);',
        'builderAccounts={accountsInReport(accounts, reportsOpps, scopeIds, { ...inThisOrg, ownOnly: !canSeeAll })}',
    ]) assert.equal(src.split(line).length, 2, line);
    assert.match(src, /\? reportsActivities\.filter\(a => inRange\(dayOf\(a\.date \|\| a\.createdAt\), reportRange\)\)/, 'the unsliced start was the bug (0.67)');
    assert.match(src, /\? reportsLeads\.filter\(l => inRange\(dayOf\(l\.createdAt\), reportRange\)\)/);
    assert.match(src, /const lastAct=reportsActivities\.filter\(a=>a\.opportunityId===o\.id\)/, 'Deals at risk');
    assert.match(src, /<SavedReportsTab\s+showConfirm=\{showConfirm\}\s+accounts=\{accounts\}\s+builderAccounts=\{accountsInReport\([^\n]+\)\}\s+reportsOpps=\{reportsOpps\}\s+reportsTimedActivities=\{reportsTimedActivities\}\s+activities=\{reportsActivities\}\s+scopedRepIds=\{gateIds\}/);
    assert.match(src, /<ActivityHistoryTab\s+accounts=\{accounts\}\s+contacts=\{contacts\}\s+activities=\{reportsActivities\}\s+opportunities=\{reportsOpps\}\s+linkDeals=\{visibleAllPipelines\}\s+tasks=\{reportsTasks\}/);
    assert.match(src, /<RecommendationReport\s+currentUser=\{currentUser\}\s+canSeeAll=\{canSeeAll\}\s+scopedRepIds=\{gateIds\}/);
    assert.match(src, /const repsListSC = membersIn\(settings\.users, scopedRepIds\)/);
    assert.match(src, /const allRepsData = membersIn\(settings\.users, scopedRepIds\)/);
    assert.match(src, /const allReps = canSeeAll\s*\n\s*\? \[\.\.\.new Set\(membersIn\(settings\.users, scopedRepIds\)/);
    assert.doesNotMatch(src, /activities=\{activities\}|opportunities=\{opportunities\}|tasks=\{tasks\}/, 'no sub-tab may receive a raw array');
    assert.doesNotMatch(src, /o\.rep === currentUserName/, 'o.rep is not a column');
});

// tests/report-scope.test.mjs
//
// Whose records Reports holds. The Activity report's "Total activities" read 23 for every rep a manager selected,
// because the Rep / Team / Territory slice was applied to opportunities and never to activities (0.67); the Leads tab
// never took it either (0.68). Since state §0.361 (B7; Jeff, 14 Dec: "Their own records by id only") the role gate and
// the slice are both sets of member app ids, on every list the tab reads: deals, activities, leads and tasks. The rules
// are pure here; the tab is drawn whole, as each role, with each slice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { territoryFigures } from '../src/utils/territoryFigures.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { gateIdsOf, roleGateOf, reportDataIn, sliceIdsOf, bothIds, recordsIn, membersIn, repsInScopeOf, sellersIn, withOwnRole, repChoicesIn, teamChoicesIn, territoryChoicesOf, pickIn, teamScopeWords } from '../src/utils/reportScope.js';
import { accountsInReport, runReport, historyReportOf } from '../src/utils/reportQuery.js';
import { isoLocal } from '../src/utils/dateLocal.js';
import { currentFiscalYear } from '../src/utils/reportPeriod.js';
import { quarterOf, quarterStartDate, quarterEndDate } from '../src/utils/quarters.js';
import { quarterAttainment, lastQuarters } from '../src/utils/pipelineReport.js';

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
    ['const [territoryPick, setReportsTerritory] = useState(null);', 'territory'],
    ['const [activeTemplate, setActiveTemplate] = React.useState(null);', 'template'], ['const [selectedRepSC, setSelectedRepSC] = React.useState(null);', 'card']];
let tab = null;
const built = () => {
    if (tab) return tab;
    let contents = read('src/Tabs/ReportsTab.jsx');
    const start = (line, to) => { assert.equal(contents.split(line).length, 2, line); contents = contents.replace(line, to); };
    for (const [line, k] of STARTS) start(line, line.replace('useState(null)', `useState(globalThis.__rs.${k} ?? null)`));
    start("const [reportTimePeriod, setReportTimePeriod] = useState('all');", "const [reportTimePeriod, setReportTimePeriod] = useState(globalThis.__rs.period ?? 'all');");
    // What the builder runs over, handed to the test that asks for it.
    const builder = contents.match(/^ {4}const builderData = \(\) => .*$/m)[0];
    start("const [srchQ, setSrchQ] = React.useState('');", "const [srchQ, setSrchQ] = React.useState(globalThis.__rs.search ?? '');");
    start(builder, `${builder}\n    globalThis.__rs.data?.(builderData());`);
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

test('§0.368 the won deals no member owns, said to an Admin or a Manager reading the whole company — counted in Closed won, toward no one\'s attainment; no figure changes — RULE and RENDERED', async () => {
    const { noOwnerWinsLineOf, showsNoOwnerLine } = await import('../src/utils/reportScope.js');
    const W = (id, ownerId, arr) => ({ id, orgId: ORG, ownerId, arr, stage: 'Closed Won' });
    assert.equal(noOwnerWinsLineOf([W('a', KAY.id, '100'), W('b', null, '1234.4'), W('c', 'usr_rs_gone', 5000)], USERS),
        'Closed won includes 2 won deals ($6,234) with no member owner — they count toward no one\'s attainment.', 'nobody\'s and a removed member\'s');
    assert.equal(noOwnerWinsLineOf([W('b', null, '1000')], USERS), 'Closed won includes 1 won deal ($1,000) with no member owner — it counts toward no one\'s attainment.');
    assert.equal(noOwnerWinsLineOf([W('a', KAY.id, '100'), W('o', OLLIE.id, 50)], USERS), null, 'every deal a member\'s (a deactivated member still a member): nothing said');
    assert.equal(noOwnerWinsLineOf(undefined, USERS), null);
    assert.equal(noOwnerWinsLineOf([W('b', null, 'x')], USERS), 'Closed won includes 1 won deal ($0) with no member owner — it counts toward no one\'s attainment.', 'an amount it cannot read counts 0, as Closed won does');
    assert.deepEqual([showsNoOwnerLine('Admin', null), showsNoOwnerLine('Manager', null), showsNoOwnerLine('Admin', new Set([KAY.id])), showsNoOwnerLine('Dispatcher', null), showsNoOwnerLine('User', null), showsNoOwnerLine(null, null)],
        [true, true, false, false, false, false], 'an Admin or a Manager, the whole company — never a slice, a team, a Dispatcher or a rep');
    const LINE = 'Closed won includes 1 won deal ($60,000) with no member owner — it counts toward no one\'s attainment.';
    const admin = draw('performance', ADA, 'Admin', { period: 'FY' });
    assert.ok(admin.includes(LINE), 'REGRESSION (§0.368): an Admin\'s whole-company Closed won holds a deal nobody owns and says nothing');
    assert.ok(admin.indexOf(LINE) < admin.indexOf('Quota attainment — leaderboard'), 'beside the figures, above the leaderboard');
    assert.ok(!draw('performance', ADA, 'Admin', { period: 'FY', rep: KAY.id }).includes('with no member owner'), 'a rep picked: not said');
    assert.ok(!draw('performance', MAX, 'Manager', { period: 'FY' }).includes('with no member owner'), 'a Manager\'s Reports is their team (roleGateOf): not the whole company, not said');
    assert.ok(!draw('performance', DIS, 'Dispatcher', { period: 'FY' }).includes('with no member owner'), 'a Dispatcher: not said');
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

// ── ARR only, the close day, the members whose quota it is (state §0.362) ────

const YEAR_DAY = (y, md = '06-15') => `${y}-${md}`;

test('Team attainment counts the wins of the members whose quota it divides by; an unassigned win stays in Closed won — RENDERED', () => {
    const t = draw('performance', ADA, 'Admin', { period: 'FY' });
    assert.ok(t.includes('Team attainment 27% $8K of $28K '), 'REGRESSION: the nobody\'s $60,000 read as the team\'s (241%) — ' + after(t, 'Team attainment', 80));
    const p = draw('pipeline', ADA, 'Admin', { period: 'FY' });
    assert.ok(p.includes(' 27% won of quota ') && / Closed won \$6[78](\.\d)?K /.test(p) && / \$20(\.4)?K gap to quota/.test(p), after(p, 'Quarter forecast vs quota', 400));
    const gone = draw('performance', ADA, 'Admin', { period: 'FY' }, { visibleAllPipelines: [...DEALS, won('g1', { id: 'usr_rs_removed' }, 9000)] });
    assert.ok(gone.includes('Team attainment 27% '), 'a removed member\'s win is in nobody\'s attainment');
    assert.ok(draw('performance', ADA, 'Admin', { period: 'all' }).includes(' $68K won · these dates have no quota '), 'no quota to set it against: every win in view');
});

test('an implementation cost is in no figure, as a number or as the text a save answers — RENDERED', () => {
    const open = won('o1', KAY, 4000, { stage: 'Proposal', wonDate: null });
    const last = won('p1', SAM, 1000, { wonDate: YEAR_DAY(YEAR - 1), forecastedCloseDate: YEAR_DAY(YEAR - 1), createdDate: YEAR_DAY(YEAR - 1) });
    const all = [...DEALS, open, last];
    for (const cost of [5000, '25000.00', '0.00']) for (const sub of ['performance', 'pipeline']) for (const period of ['FY', 'all']) {
        const plain = draw(sub, ADA, 'Admin', { period }, { visibleAllPipelines: all });
        const costed = draw(sub, ADA, 'Admin', { period }, { visibleAllPipelines: all.map((d) => ({ ...d, implementationCost: cost })) });
        assert.equal(costed, plain, `${sub}, ${period}, ${JSON.stringify(cost)}`);
    }
});

test('a closed deal is in the period it closed in, an open one in its forecast\'s, else the one it was created in — RENDERED', () => {
    const early = won('e1', KAY, 3000, { wonDate: YEAR_DAY(YEAR), forecastedCloseDate: YEAR_DAY(YEAR + 1), createdDate: YEAR_DAY(YEAR) });
    const late = won('e2', KAY, 900000, { wonDate: YEAR_DAY(YEAR - 1), forecastedCloseDate: YEAR_DAY(YEAR), createdDate: YEAR_DAY(YEAR - 1) });
    const lostLast = won('e3', KAY, 100, { stage: 'Closed Lost', wonDate: null, lostDate: YEAR_DAY(YEAR - 1), forecastedCloseDate: YEAR_DAY(YEAR) });
    const t = draw('performance', ADA, 'Admin', { period: 'FY', rep: KAY.id }, { visibleAllPipelines: [early, late, lostLast] });
    assert.ok(t.includes('Team attainment 75% ') && t.includes('100%') && !t.includes('/ 1 lost'), 'REGRESSION: by their forecasts — ' + after(t, 'Team attainment', 160));
    const openRow = (id, more) => won(id, KAY, 2000, { stage: 'Proposal', wonDate: null, ...more });
    const p = draw('pipeline', ADA, 'Admin', { period: 'FY' }, { visibleAllPipelines: [openRow('a', { forecastedCloseDate: YEAR_DAY(YEAR) }), openRow('b', { forecastedCloseDate: YEAR_DAY(YEAR + 1), stageChangedDate: YEAR_DAY(YEAR) }), openRow('c', { forecastedCloseDate: '', createdDate: YEAR_DAY(YEAR) })] });
    assert.ok(/ Total pipeline \$4(\.0)?K /.test(p), 'by the forecast (never the day its stage moved), else the day created — ' + after(p, 'Total pipeline', 60));
});

test('the comparison counts the year before by the day each deal closed, the sellers\' wins alone; a quarter reads as Sales Manager\'s does — RENDERED', () => {
    const at = (id, owner, arr, y, more) => won(id, owner, arr, { wonDate: YEAR_DAY(y), createdDate: YEAR_DAY(y), forecastedCloseDate: YEAR_DAY(y), ...more });
    const deals = [at('now', KAY, 3000, YEAR), at('then', KAY, 2000, YEAR - 1, { forecastedCloseDate: YEAR_DAY(YEAR), implementationCost: '500.00' }), at('nobody', null, 50000, YEAR - 1)];
    const t = after(draw('performance', ADA, 'Admin', { period: 'FY' }, { visibleAllPipelines: deals }), 'Team attainment', 120);
    assert.ok(t.startsWith('Team attainment 11% +50.0%') || /^Team attainment 11% [^%]*50/.test(t), t);
    const q = quarterOf(TODAY, 1), period = { q: q.q, fiscalYear: q.fiscalYear, from: isoLocal(quarterStartDate(q.fiscalYear, q.q, 1)), to: isoLocal(quarterEndDate(q.fiscalYear, q.q, 1)) };
    const mine = [won('a', KAY, 400, { forecastedCloseDate: YEAR_DAY(YEAR + 1), implementationCost: 900 }), won('b', KAY, 9000, { wonDate: YEAR_DAY(YEAR - 1), forecastedCloseDate: TODAY })];
    const one = quarterAttainment(KAY, mine, period);
    assert.equal(one.attainPct, 40);
    assert.ok(board(draw('performance', ADA, 'Admin', { period: `Q${q.q}`, rep: KAY.id }, { visibleAllPipelines: mine })).includes(`Kay New Sales Rep ${one.attainPct}% `), 'REGRESSION: one rep, two attainments');
});

test('Leads by rep: a row a member, by id and current name; every lead no member owns is the one Unassigned — RENDERED', () => {
    const leads = [...LEADS, rec('l4', SAM2, { name: 'Lead Sam2', assignedTo: 'Sam Same', createdAt: TODAY }), rec('l5', { id: 'usr_rs_removed' }, { name: 'Lead Gone', assignedTo: 'Gone Rep', status: 'Converted', createdAt: TODAY })];
    const t = after(draw('leads', ADA, 'Admin', {}, { leads }), 'Rep lead performance', 400);
    const body = t.slice(t.indexOf('Est. Revenue Unassigned') + 13);
    assert.match(body, /^Unassigned 2 1 — \S+ /, 'the lead that carries her name but no owner, and a removed member\'s — ' + t);
    assert.match(body, / Kay New 1 /);
    assert.equal(times(body, 'Sam Same 1 '), 2, 'two members of one name, two rows');
    assert.ok(!body.includes('Kay Old') && !body.includes('Gone Rep'), body);
});

// ── the saved-report templates (state §0.362, B9) ────────────────────────────

const PAST = lastQuarters(1, { count: 6 })[0];   // five quarters back: always last fiscal year's, or the one before
const inQ = (id, owner, q, arr, more) => won(id, owner, arr, { wonDate: q.from, createdDate: q.from, forecastedCloseDate: q.from, ...more });
const plans = (...pairs) => ({ quotaPlans: Object.fromEntries(pairs.map(([fy, n]) => [fy, { annual: n * 4, quarters: [n, n, n, n], months: null }])) });
const tpl = (template, me, role, picks = {}, over = {}) => draw('custom', me, role, { template, ...picks }, over);
const byRep = (t) => { const i = t.indexOf('Accuracy by rep'); return i < 0 ? '' : t.slice(i).split(' Avg ')[1] || ''; };
const CLOSER = { ...ADA, ...plan(5000) };

test('Forecast vs actual: a row a member who sells in scope, their wins by id, a nobody\'s win on no row and in no total — RENDERED', () => {
    const deals = [...DEALS, won('ad', CLOSER, 2500, { salesRep: 'Ada Admin' })];
    const over = { ...listed([CLOSER, ...USERS.slice(1)]), visibleAllPipelines: deals };
    const t = tpl('t6', ADA, 'Admin', {}, over);
    const rows = byRep(t);
    for (const [who, pct] of [['Kay New', 700], ['Ada Admin', 50]]) assert.match(rows, new RegExp(who + '( —| 0%)* ' + pct + '% '), who + ': ' + rows);
    assert.match(rows, /Sam Same( —| 0%)* 25% .*Sam Same( —| 0%)* 2% /, 'REGRESSION: each of the two had both\'s wins');
    assert.ok(t.includes('Current quarter quota $12K '), 'every seller\'s quarter, an Admin\'s who owns a deal with them');
    assert.ok(t.includes('Booked so far $10K 84% of quota · 4 deals'), 'REGRESSION: the unassigned $60,000 was counted as booked by the team — ' + after(t, 'Booked so far', 60));
    const sam = tpl('t6', ADA, 'Admin', { rep: SAM.id }, over);
    assert.ok(sam.includes('Current quarter quota $2K ') && sam.includes('Booked so far $500 25% of quota · 1 deals'), 'REGRESSION: one rep\'s wins against the whole team\'s quota');
    assert.ok(!byRep(sam).includes('Kay New'));
    const max = tpl('t6', MAX, 'Manager', {}, over);
    assert.ok(max.includes('Current quarter quota $1K ') && max.includes('Booked so far $7K '), 'a Manager: their team');
});

test('Forecast vs actual and the scorecard: a past quarter by that year\'s plan — RENDERED', () => {
    const kay = { ...KAY, ...plans([PAST.fiscalYear, 100], [YEAR, 1000]) };
    const over = { ...listed([ADA, kay]), visibleAllPipelines: [inQ('p', KAY, PAST, 50)] };
    assert.match(byRep(tpl('t6', ADA, 'Admin', {}, over)), /Kay New 50% /, 'REGRESSION: last year\'s quarter measured by this year\'s plan');
    assert.ok(tpl('t3', ADA, 'Admin', { card: KAY.id }, over).includes('50% ' + PAST.label), after(tpl('t3', ADA, 'Admin', { card: KAY.id }, over), 'Attainment history', 120));
});

test('A Dispatcher is told quotas are not shown, their own plan on their own row read nowhere — RENDERED', () => {
    const dis = { ...DIS, ...plan(9000) };
    const over = { ...listed(DIRECTORY), myProfileHere: dis, visibleAllPipelines: [...DEALS, won('dd', DIS, 800)] };
    const t6 = tpl('t6', DIS, 'Dispatcher', {}, over);
    assert.ok(t6.includes('Current quarter quota — quotas are shown to Admins and Managers') && t6.includes('Accuracy by rep is measured against quotas') && t6.includes('Booked so far $8K'), after(t6, 'Current quarter quota', 120));
    const t3 = tpl('t3', DIS, 'Dispatcher', { card: DIS.id }, over);
    assert.ok(t3.includes('— Not shown DD Dee Dispatch 1 won · 0 lost · 0 open'), after(t3, 'Not shown', 80));
});

test('Rep scorecard: picked by member id — namesakes apart, a renamed rep whole, the viewer first when they sell — RENDERED', () => {
    const options = (html) => [...html.matchAll(/<option value="([^"]+)"( selected="")?>([^<]+)<\/option>/g)].filter((m) => m[1].startsWith('usr_')).map((m) => [m[1], m[3], !!m[2]]);
    const html = tpl('t3', ADA, 'Admin', { card: SAM2.id }, { html: true });
    const box = options(html.slice(html.indexOf('>Rep</div>')));
    assert.deepEqual(box, [[KAY.id, 'Kay New', false], [OLLIE.id, 'Ollie Off', false], [SAM.id, 'Sam Same (member 1 of 2 of this name)', false], [SAM2.id, 'Sam Same (member 2 of 2 of this name)', true]]);
    const card = (card, over) => tpl('t3', ADA, 'Admin', { card }, over);
    assert.ok(card(KAY.id).includes('KN Kay New 1 won · 0 lost · 0 open') && card(KAY.id).includes('Call 2 100%'), 'REGRESSION: her deals and calls stored under her old name were missing');
    assert.ok(card(SAM.id).includes('SS Sam Same 1 won · ') && card(SAM.id).includes('Call 1 100%') && card(SAM.id).includes('Won s1 ') && !card(SAM.id).includes('Won s2 '), 'REGRESSION: both members of the name');
    assert.ok(card('usr_rs_gone').includes('KN Kay New 1 won'), 'a pick not in scope: the first of the box');
    assert.ok(tpl('t3', SAM, 'User', {}, listed(NAMES)).includes('SS Sam Same 1 won'), 'a rep: their own');
    assert.ok(tpl('t3', SAM2, 'Manager', {}).includes('SS Sam Same 1 won') && tpl('t3', SAM2, 'Manager', {}).includes('Won s2 '), 'the viewer first when they sell');
    const none = tpl('t3', MAX, 'ReadOnly', {}, listed([{ ...MAX, userType: 'ReadOnly' }]));
    assert.ok(none.includes('No reps to show 0 won · 0 lost · 0 open') && !none.includes(' Rep NR '), 'nobody in scope sells: said, with no box');
});

// Since §0.370 each rep's ratio is over their own open deals — it divided every rep's logs by the picked rep's (0.50× here).
test('Rep scorecard: the team\'s activity ratio is each rep\'s logs over their own open deals, by id; a rep with none open has no ratio — RENDERED', () => {
    const open = (id, owner) => won(id, owner, 10, { stage: 'Proposal', wonDate: null });
    const t = tpl('t3', ADA, 'Admin', { card: KAY.id }, { visibleAllPipelines: [...DEALS, open('o1', KAY), open('o2', KAY), ...[1, 2, 3, 4].map((n) => open('s' + n, SAM))] });
    assert.ok(after(t, 'Activity ratio', 60).startsWith('Activity ratio 1.00× +60% · team 0.63×'), after(t, 'Activity ratio', 60));   // Kay 2/2, Sam 1/4; the two with nothing open count in no average
});

test('Territory coverage: a deal\'s own territory, else every one its owner stands in by id; the members in scope — RENDERED', () => {
    const open = (id, owner, more) => won(id, owner, 1000, { stage: 'Proposal', wonDate: null, ...more });
    const east = { id: 'ter_e', name: 'Eastside', repIds: [SAM2.id, KAY.id] };
    const own = { ...KAY, territory: 'Old patch' };   // on two lists: the profile is not read
    const over = { settings: { users: [ADA, MAX, own, SAM, SAM2], teams: TEAMS, territories: [...TERRITORIES, east], fiscalYearStart: '1' },
        visibleAllPipelines: [open('o1', KAY, { salesRep: 'Kay Old' }), open('o2', SAM, { salesRep: 'Sam Same' }), open('o3', SAM2, { salesRep: 'Sam Same' }), open('o4', KAY, { territory: ' Elsewhere ' }), open('o5', null, { salesRep: 'Kay New' })] };
    const grid = (t) => after(t, 'Coverage heatmap', 900).split(' Pipeline ')[1].split(' Industry mix')[0];
    const t = tpl('t4', ADA, 'Admin', {}, over);
    assert.equal(grid(t).trim(), 'Eastside 2 0 0 0 $2K Elsewhere 1 0 0 0 $1K North 1 0 0 0 $1K South 1 0 0 0 $1K', grid(t));
    // Settings → Territories counts the same dollars (state §0.408): its rows and the grid's of each saved territory.
    const saved = [...over.settings.territories];
    const figures = territoryFigures(saved, over.settings.users, [], over.visibleAllPipelines, { orgId: ORG });
    for (const [i, x] of saved.entries()) assert.equal(grid(t).match(new RegExp(x.name + ' \\d+ \\d+ \\d+ \\d+ \\$(\\d+)K'))?.[1] ?? '0', String(figures[i].openArr / 1000), x.name);
    assert.ok(figures.some((x) => x.openArr === 2000), 'and not by both being none');
    assert.ok(t.includes('Open opportunities 4 across 4 territories'), 'a deal on two rows is one deal; nobody\'s stands in none');
    assert.equal(grid(tpl('t4', ADA, 'Admin', { rep: SAM.id }, over)).trim(), 'South 1 0 0 0 $1K', 'the slice');
    assert.equal(grid(tpl('t4', MAX, 'Manager', {}, over)).trim(), 'Eastside 1 0 0 0 $1K Elsewhere 1 0 0 0 $1K North 1 0 0 0 $1K', 'a Manager: their team\'s');
});

test('Deal review: "Your commits this month" is the viewer\'s own, due this calendar month, whatever slice is picked; the panel is the scope\'s — RENDERED', () => {
    const month = TODAY.slice(0, 7);
    const next = isoLocal(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1));
    const c = (id, owner, arr, day, more) => won(id, owner, arr, { stage: 'Proposal', wonDate: null, forecastCategory: 'commit', forecastedCloseDate: day, ...more });
    const deals = [c('m1', SAM, 1000, month + '-01'), c('m2', SAM, 200, TODAY), c('m3', SAM, 40000, next), c('m4', SAM2, 5000, TODAY, { salesRep: 'Sam Same' }), c('m5', null, 70000, TODAY, { salesRep: 'Sam Same' }),
        c('m6', SAM, 3000, TODAY, { forecastCategory: 'pipeline' }), c('m7', SAM, 9000, null), won('m8', SAM, 8000, { forecastCategory: 'commit' })];
    const tile = (me, role, picks) => after(tpl('t1', me, role, picks, { visibleAllPipelines: deals }), 'Your commits this month', 70);
    for (const [me, role, picks] of [[SAM, 'User', {}], [SAM, 'Manager', {}], [SAM, 'Admin', {}], [SAM, 'Admin', { rep: KAY.id }], [SAM, 'Dispatcher', {}]]) {
        assert.ok(tile(me, role, picks).startsWith('Your commits this month $1K 2 deals · must close'), role + ': ' + tile(me, role, picks));
    }
    assert.ok(tile(ADA, 'Admin', {}).startsWith('Your commits this month $0 0 deals'), 'REGRESSION: an Admin read the whole org\'s as theirs');
    assert.ok(tile(null, 'User', {}).startsWith('Your commits this month $0 0 deals'), 'a viewer not known here has none');
    assert.ok(tpl('t1', ADA, 'Admin', {}, { visibleAllPipelines: deals }).includes('Commits 6 deals · marked commit'), 'the panel: every commit in scope');
});

test('the Actions report: members by id, the request asking for the picked member\'s name now; a Dispatcher, whom the server answers with their own alone, is offered no box', () => {
    const src = read('src/Tabs/ReportsTab.jsx');
    const line = src.match(/const repName = canSeeAll \? ([^\n]+) : currentUser;/);
    const offered = src.match(/const named = (members\.filter\([^\n]+\));/);
    const repName = new Function('canSeeAll', 'members', 'selectedRep', 'currentUser', 'memberIdOf', `const named = ${offered[1]}; return canSeeAll ? ${line[1]} : currentUser;`);
    const of = (all, pick) => repName(all, USERS, pick, 'Me', (u) => u?.id ?? null);
    assert.deepEqual([of(true, KAY.id), of(true, ''), of(true, 'usr_rs_gone'), of(false, KAY.id)], ['Kay New', '', '', 'Me']);
    assert.ok(src.includes("if (repName) params.append('rep', repName);") && src.includes('}, [repName, days]);'));
    const html = (me, role, over) => draw('actions', me, role, {}, { html: true, ...over });
    const admin = html(ADA, 'Admin', { settings: { users: [...USERS, { id: 'usr_rs_noname', name: ' ', userType: 'User', active: true }], teams: TEAMS, territories: TERRITORIES, fiscalYearStart: '1' } });
    assert.ok(!admin.includes('usr_rs_noname'), 'a member with no name is not offered: asking for an empty one asks for every rep');
    assert.ok(admin.includes('<option value="usr_rs_sam">Sam Same (member 1 of 2 of this name)</option>') && admin.includes('<option value="usr_rs_max">'));
    const max = html(MAX, 'Manager'); const box = max.slice(max.indexOf('>All reps</option>'), max.indexOf('>Last 7 days<'));
    assert.ok(box.includes('value="usr_rs_kay"') && !box.includes('value="usr_rs_sam"'), 'a Manager: their team');
    assert.ok(!html(DIS, 'Dispatcher', listed(DIRECTORY)).includes('>All reps</option><option value="usr_'), 'a Dispatcher is offered no box');
    assert.ok(!html(KAY, 'User', listed(NAMES)).includes('value="usr_rs_kay"'));
});

// ── what a render does not reach ─────────────────────────────────────────────

test('the library\'s key figures: the sellers\' wins over their quota, as Performance reads them; no pin, no card that opens nothing; hidden while searching — RENDERED', () => {
    const t = draw('custom', ADA, 'Admin', {}, { opportunities: DEALS, visibleAllPipelines: DEALS });
    const keys = after(t, 'Key figures', 500);
    assert.ok(keys.includes(`Quota pacing 27% $8K of $28K FY${YEAR} quota`), `REGRESSION: every win over every member's quota, beside Performance's 27% — ${keys}`);
    for (const name of ['Pipeline added this week', 'Stuck deals (14d+ no activity)', 'Closing next 30 days']) assert.equal(times(t, name), 1, name);
    assert.ok(!t.includes('Pinned') && !t.includes('LIVE'), 'REGRESSION: drawn as pinned cards nobody could unpin');
    assert.ok(draw('performance', ADA, 'Admin', { period: 'FY' }).includes('Team attainment 27% $8K of $28K '), 'the same figure there');
    const foreign = [...DEALS, { ...won('x1', KAY, 50000), orgId: 'org_rs_b' }];
    assert.ok(draw('custom', ADA, 'Admin', {}, { opportunities: foreign, visibleAllPipelines: foreign }).includes('Quota pacing 27% $8K of $28K '), 'REGRESSION: another org\'s win counted');
    assert.ok(draw('performance', ADA, 'Admin', { period: 'FY' }, { opportunities: foreign, visibleAllPipelines: foreign }).includes('Team attainment 27% $8K of $28K '), 'nor there');
    assert.ok(!draw('custom', ADA, 'Admin', { search: 'Pipeline' }).includes('Key figures'), 'a search is over the library');
    const told = after(draw('custom', DIS, 'Dispatcher', {}, listed(DIRECTORY)), 'Quota pacing', 80);
    assert.ok(told.includes('— quotas are shown to Admins and Managers'), told);
});

test('a saved report reads the same records in the Reports tab as pinned on Home, whoever looks — the two run beside each other', () => {
    const accounts = [rec('aKay', KAY, { name: 'aKay' }), rec('aSam', SAM, { name: 'aSam' }), rec('aNone', null, { name: 'aNone' })];
    const deals = [...DEALS, rec('onSams', KAY, { stage: 'Closed Won', arr: 5, accountId: 'aSam', pipelineId: 'p1' }), rec('samsDeal', SAM, { stage: 'Proposal', arr: 1, accountId: 'aSam', pipelineId: 'p1' })];
    const rows = (d) => Object.fromEntries(['opportunities', 'accounts', 'allAccounts', 'linkDeals', 'contacts', 'leads', 'activities'].map((k) => [k, ids(d[k])]));
    // A history report too (state §0.363): Kay's call on a deal of Sam's, standing on his account, through a contact of it.
    const contacts = [rec('cSam', SAM, { firstName: 'Cy', accountId: 'aSam' })];
    const acts = [...ACTS, rec('hCall', KAY, { type: 'Call', date: '2026-02-02', opportunityId: 'samsDeal' }), rec('hMail', SAM, { type: 'Email', date: '2026-02-03', contactId: 'cSam' }), rec('hElse', KAY, { type: 'Call', date: '2026-02-04', accountId: 'aKay' })];
    const { filters, ...def } = historyReportOf('Account', { id: 'aSam', name: 'aSam' });
    const history = (d) => runReport({ ...def, ...filters }, d, { fiscalStart: 1 }).rows.map((r) => [...r.keys, r.n]);
    const seen = {};
    for (const [me, role] of [[ADA, 'Admin'], [MAX, 'Manager'], [KAY, 'User'], [DIS, 'Dispatcher']]) {
        let tabs = null;
        const settings = { users: role === 'Dispatcher' ? DIRECTORY : USERS, teams: TEAMS, territories: TERRITORIES, fiscalYearStart: '1' };
        draw('custom', me, role, { data: (d) => { tabs = d; } }, { settings, opportunities: deals, visibleAllPipelines: deals, accounts, contacts, activities: acts });
        const home = reportDataIn({ opportunities: deals, accounts, contacts, leads: LEADS, activities: acts, settings }, roleGateOf(role, { me: me.id, users: settings.users, teams: TEAMS }), { orgId: ORG, role });
        assert.deepEqual(rows(home), rows(tabs), role);
        assert.deepEqual(history(home), history(tabs), `${role}: a history report`);
        seen[`${role} history`] = history(home);
        seen[role] = rows(home);
    }
    assert.deepEqual([seen.Admin.opportunities.length, seen.Manager.opportunities, seen.User.opportunities], [6, ['k1', 'onSams'], ['k1', 'onSams']]);
    const CALL = ['2026-02', 'Call', 1], MAIL = ['2026-02', 'Email', 1];
    assert.deepEqual([seen['Admin history'], seen['Dispatcher history'], seen['Manager history'], seen['User history']], [[CALL, MAIL], [CALL, MAIL], [CALL], [CALL]], 'the account\'s logs, by the members the role reads; a call on a colleague\'s deal still stands on that deal\'s account');
    assert.deepEqual([seen.Admin.accounts, seen.Manager.accounts, seen.User.accounts], [['aKay', 'aSam', 'aNone'], ['aKay', 'aSam'], ['aKay']], 'a Sales Rep\'s accounts are the ones they own');
    assert.deepEqual([seen.Manager.leads, seen.Manager.activities, seen.Dispatcher.leads], [['l1'], ['a1', 'a2', 'hCall', 'hElse'], ['l1', 'l2', 'l3']]);
    assert.deepEqual(rows(reportDataIn({ opportunities: [rec('mine', KAY), { ...rec('theirs', KAY), orgId: 'org_rs_b' }] }, new Set([KAY.id]), { orgId: ORG, role: 'User' })).opportunities, ['mine'], 'another org\'s row is never read');
});

test('ReportsTab: the timed sets start from the sliced ones; each sub-tab is handed the gated and sliced sets, the rep lists by id', () => {
    const src = read('src/Tabs/ReportsTab.jsx');
    // The library's two templates a Dispatcher reads with no quota in hand (state §0.361).
    assert.ok(src.includes("{quotaHidden ? 'Accuracy by rep is measured against quotas, which are shown to Admins and Managers.' : 'No per-rep data yet.") && src.includes("{repQuota>0 ? 'Quota' : quotaHidden ? 'Not shown' : 'No quota'}"));
    assert.equal(src.split("quotaHidden ? 'quotas are shown to Admins and Managers' : `no quota set for ${currentQ.label}`").length, 3);
    for (const line of [
        'const roster = withOwnRole(quotaUsers, myIdHere, userRole);',
        'const cmpReps       = comparedActivities ? memberIdSet(comparedActivities.map(ownerIdOf)).size : 0;',
        'const builderData = () => reportData;',
        'const scopeIds = bothIds(gateIds, sliceIds);',
        'const reportsOpps       = recordsIn(visibleAllPipelines, scopeIds, inThisOrg);',
        'const reportsActivities = recordsIn(activities, scopeIds, inThisOrg);',
        'const reportsLeads      = recordsIn(leads, scopeIds, inThisOrg);',
        'const reportsTasks      = recordsIn(tasks, scopeIds, inThisOrg);',
        'reportData={reportDataIn({ opportunities: visibleAllPipelines, accounts, contacts, leads, activities, settings }, scopeIds, { orgId: activeOrgId, role: userRole })}',
    ]) assert.equal(src.split(line).length, 2, line);
    assert.match(src, /\? reportsActivities\.filter\(a => inRange\(dayOf\(a\.date \|\| a\.createdAt\), reportRange\)\)/, 'the unsliced start was the bug (0.67)');
    assert.match(src, /\? reportsLeads\.filter\(l => inRange\(dayOf\(l\.createdAt\), reportRange\)\)/);
    assert.match(src, /const lastAct=reportsActivities\.filter\(a=>a\.opportunityId===o\.id\)/, 'Deals at risk');
    assert.match(src, /<SavedReportsTab\s+showConfirm=\{showConfirm\}\s+accounts=\{accounts\}\s+reportData=\{reportDataIn\([^\n]+\)\}\s+reportsOpps=\{reportsOpps\}\s+reportsTimedActivities=\{reportsTimedActivities\}\s+activities=\{reportsActivities\}\s+sellers=\{scopeSellers\}\s+scopeMembers=\{membersIn\(roster, scopeIds\)\}/);
    assert.match(src, /<ActivityHistoryTab\s+accounts=\{accounts\}\s+contacts=\{contacts\}\s+activities=\{reportsActivities\}\s+opportunities=\{reportsOpps\}\s+linkDeals=\{visibleAllPipelines\}\s+tasks=\{reportsTasks\}/);
    assert.match(src, /<RecommendationReport\s+currentUser=\{currentUser\}\s+canSeeAll=\{isAdmin \|\| isManager\}\s+members=\{membersIn\(roster, gateIds\)\}/);
    assert.doesNotMatch(src, /activities=\{activities\}|opportunities=\{opportunities\}|tasks=\{tasks\}/, 'no sub-tab may receive a raw array');
    assert.doesNotMatch(src, /o\.rep === currentUserName/, 'o.rep is not a column');
});

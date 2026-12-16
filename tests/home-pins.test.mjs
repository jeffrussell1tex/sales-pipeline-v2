// tests/home-pins.test.mjs
//
// A member's pinned reports (state §0.362; Jeff, 14 Dec: Q14): on Home each reads the records its reader's role reads in
// the Reports tab, a read that failed is said, and what a Pin stores is decided in one place. The same rows on both
// screens: tests/report-scope.test.mjs. The endpoint: tests/integration/member-links.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { pinsDecided, MAX_PINS } from '../src/utils/linkIds.js';
import { readRefusal, failureWords } from '../src/utils/refusalWords.js';
import { settled } from './helpers/settled.mjs';

const ROOT = new URL('../', import.meta.url);
const HOME = readFileSync(new URL('src/Tabs/HomeTab.jsx', ROOT), 'utf8').replace(/\r\n/g, '\n');
const require = createRequire(import.meta.url);
const ORG = 'org_hp_a';

// ── what a Pin stores ────────────────────────────────────────────────────────

test('pinsDecided: each pin once, a deleted report\'s let go, one past the most refused in words — an Unpin never', () => {
    const live = (...ids) => new Set(ids);
    const many = Array.from({ length: MAX_PINS }, (_, i) => `r${i}`);
    assert.equal(MAX_PINS, 50);
    assert.deepEqual(pinsDecided(['a', 'gone', 'b', 'b'], ['a', 'gone'], live('a', 'b')), { pins: ['a', 'b'] });
    assert.deepEqual(pinsDecided([...many, 'new'], many, live(...many, 'new')), { error: 'Your Home holds up to 50 pinned reports — unpin one first.' });
    assert.equal(pinsDecided([...many, 'new'], many, live(...many.slice(1), 'new')).pins.length, 50, 'a deleted one gives up its place');
    assert.equal(pinsDecided([...many, 'x'], [...many, 'x', 'y'], live(...many, 'x')).pins.length, 51, 'one over already, unpinning one: taken');
    assert.deepEqual(pinsDecided(many, null, live(...many)), { pins: many });
    assert.deepEqual(pinsDecided(null, many, live()), { pins: null });
    assert.deepEqual(pinsDecided([], many, live()), { pins: [] });
});

// ── Home, drawn ──────────────────────────────────────────────────────────────

const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true, orgId: ORG, userId: 'clerk_hp' }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
// Home's own state of the read starts from globalThis.__hp, the only change made.
let home = null;
const built = () => {
    if (home) return home;
    let contents = HOME;
    for (const [line, to] of [['const [homeReports, setHomeReports] = React.useState([]);', 'const [homeReports, setHomeReports] = React.useState(globalThis.__hp.reports);'],
        ["const [homeReportsUnread, setHomeReportsUnread] = React.useState('');", 'const [homeReportsUnread, setHomeReportsUnread] = React.useState(globalThis.__hp.unread);']]) {
        assert.equal(contents.split(line).length, 2, line);
        contents = contents.replace(line, to);
    }
    const out = buildSync({ stdin: { contents: `${contents}\nexport { AppProvider } from '../AppContext.jsx';`, resolveDir: fileURLToPath(new URL('src/Tabs/', ROOT)), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return (home = m.exports);
};
const USERS = [{ id: 'usr_ada', name: 'Ada', userType: 'Admin', active: true }, { id: 'usr_max', name: 'Max', userType: 'Manager', teamId: 'w', active: true },
    { id: 'usr_kay', name: 'Kay', userType: 'User', teamId: 'w', active: true }, { id: 'usr_sam', name: 'Sam', userType: 'User', teamId: 'e', active: true }, { id: 'usr_dee', name: 'Dee', userType: 'Dispatcher', active: true }];
const row = (id, ownerId, more) => ({ id, orgId: ORG, ownerId, ...more });
const DEALS = [['k', 'usr_kay', 100], ['s', 'usr_sam', 1000], ['n', null, 10000]].map(([id, who, arr]) => row(id, who, { stage: 'Proposal', arr, opportunityName: id, account: id, accountId: 'a_' + id }));
DEALS.push(row('k2', 'usr_kay', { stage: 'Proposal', arr: 5, opportunityName: 'k2', account: 's', accountId: 'a_s' }));   // Kay's, on Sam's account
const ACCOUNTS = [row('a_k', 'usr_kay', { name: 'k' }), row('a_s', 'usr_sam', { name: 's' }), row('a_n', null, { name: 'n' })];
const REPORTS = [{ id: 'r1', name: 'Open by stage', source: 'Opportunities', dims: [{ id: 'stage' }], metrics: [{ id: 'revenue' }], chartType: 'table' },
    { id: 'r2', name: 'Accounts by industry', source: 'Accounts', dims: [{ id: 'industry' }], metrics: [{ id: 'accounts' }], chartType: 'table' }];
const READ = Object.fromEntries(['settings', 'profile', 'opportunities', 'accounts', 'contacts', 'tasks', 'activities', 'leads', 'users'].map((k) => [k, { read: true }]));
const drawn = (me, role, { reports = REPORTS, unread = '', pins = ['r1', 'r2', 'gone'] } = {}) => {
    const { default: HomeTab, AppProvider } = built();
    const ctx = { opportunities: DEALS, visibleAllPipelines: DEALS, accounts: ACCOUNTS, contacts: [], tasks: [], activities: [], leads: [], visibleTasks: [], spiffClaims: [], coachingNotes: [], calendarEvents: [],
        settings: { users: USERS, teams: [{ id: 'w', name: 'West' }, { id: 'e', name: 'East' }], fiscalYearStart: '1' }, stages: [], currentUser: 'x', currentUserId: me, userRole: role,
        myProfile: { id: me, pinnedReports: pins }, myProfileHere: { id: me }, myIdHere: me, settingsOrgId: ORG, activeOrgId: ORG, loads: READ, getStageColor: () => '#000', getKpiColor: () => '#000',
        setPressNotices() {}, setActiveTab() {}, getQuarter: () => 'Q1', getQuarterLabel: () => 'Q1', visibleAccounts: [], visibleContacts: [], showConfirm() {}, setViewingAccount() {} };
    const was = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
    globalThis.__hp = { reports, unread };
    try {
        const t = renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(HomeTab))).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        const i = t.indexOf('Pinned reports');
        return i < 0 ? '' : t.slice(i, i + 400);
    } finally { delete globalThis.__hp; if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
};

test('Home\'s pinned reports read what each role reads in Reports: the whole org, a Manager\'s team by id, a rep\'s own — RENDERED', () => {
    for (const [me, role, revenue, accounts] of [['usr_ada', 'Admin', '$11K', 3], ['usr_dee', 'Dispatcher', '$11K', 3], ['usr_max', 'Manager', '$105', 2], ['usr_kay', 'User', '$105', 1]]) {
        const t = drawn(me, role);
        assert.ok(t.includes(`Proposal ${revenue} `), `REGRESSION: ${role}: ${t}`);
        assert.match(t, new RegExp(`Accounts by industry.*# of accounts None ${accounts} `), `${role}: the accounts — ${t}`);
    }
});

test('a read of the saved reports that failed is said where the pins stand, with Try again — never no pins; a member who pinned nothing is told nothing — RENDERED', () => {
    const t = drawn('usr_kay', 'User', { reports: [], unread: 'Internal server error (ref r1)' });
    assert.ok(t.includes('Your pinned reports could not be loaded — Internal server error (ref r1) Try again'), `REGRESSION: drawn as no pins — ${t}`);
    assert.equal(drawn('usr_kay', 'User', { reports: [], unread: 'x', pins: [] }), '');
    assert.equal(drawn('usr_kay', 'User', { reports: [] }), '', 'pins whose reports are all gone');
    assert.ok(drawn('usr_kay', 'User', { unread: 'x' }).includes('Open by stage'), 'a later read that failed keeps what was read');
});

test('Home\'s read of the saved reports: refused, unreadable or unsent is its words and the list left as it is; a landed one takes the list and clears them — RUN', async () => {
    const from = "        (async () => {\n            try {\n                const r = await dbFetch('/.netlify/functions/saved-reports');", a = HOME.indexOf(from), b = HOME.indexOf('\n        })();', a);
    assert.ok(a > 0 && b > a && HOME.indexOf(from, a + 1) < 0);
    const load = async (answer, cancelled = false) => {
        const did = { lists: [], unread: [] };
        await settled(new Function('dbFetch', 'readRefusal', 'failureWords', 'setHomeReports', 'setHomeReportsUnread', 'cancelled', `return ${HOME.slice(a, b)}\n        })();`)(
            async () => { if (answer instanceof Error) throw answer; return answer; }, readRefusal, failureWords, (v) => did.lists.push(v), (v) => did.unread.push(v), cancelled));
        return did;
    };
    const answerOf = (status, body) => ({ status, ok: status < 300, headers: { get: () => 'application/json' }, json: async () => body, text: async () => JSON.stringify(body) });
    for (const [answer, words] of [[answerOf(500, { error: 'Internal server error', requestId: 'r1' }), 'Internal server error (ref r1)'], [answerOf(200, { nothing: true }), 'Its answer could not be read.'], [new TypeError('Failed to fetch'), 'The server could not be reached.']]) {
        assert.deepEqual(await load(answer), { lists: [], unread: [words] });
    }
    assert.deepEqual(await load(answerOf(200, { reports: REPORTS })), { lists: [REPORTS], unread: [''] });
    assert.deepEqual(await load(answerOf(500, { error: 'x' }), true), { lists: [], unread: [] }, 'left before it answered');
});

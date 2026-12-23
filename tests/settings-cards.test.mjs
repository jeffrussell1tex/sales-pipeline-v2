// tests/settings-cards.test.mjs
//
// Handoff item 15 (state §0.81): the Settings catalogue's 46 hand-typed footers
// ("Edited 2 months ago by Admin", values that never moved), two hand-typed
// attention flags, and a Workspace Health tile whose "N of 8 checks passing" was
// built from four constants under a static "Set up SSO and enforce MFA to reach
// 90%+". cardStateOf / healthChecksOf / healthSummaryOf are pure; the scans pin
// the catalogue, the card footer, the two shared panel headers and the panels
// that typed their own edit history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardStateOf, healthChecksOf, healthSummaryOf, liveCountsOf, cardWordsOf, readingOf, allClearOf } from '../src/utils/settingsCards.js';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const item = (id, extra = {}) => ({ id, scope: 'workspace', category: 'x', name: id, desc: '', status: 'ok', statusDetail: 'typed', ...extra });

// ── card state ───────────────────────────────────────────────────────────────

test('webhooks: status and attention follow the live counts, never the catalogue row', () => {
    const row = item('webhooks', { status: 'none', statusDetail: null });
    assert.deepEqual(cardStateOf(row, {}, { webhooksTotal: 4, webhooksFailing: 1 }), { status: 'partial', statusDetail: '4 endpoints · 1 failing', attention: true });
    assert.deepEqual(cardStateOf(row, {}, { webhooksTotal: 4, webhooksFailing: 0 }), { status: 'ok', statusDetail: '4 endpoints', attention: false });
    assert.deepEqual(cardStateOf(row, {}, { webhooksTotal: 0 }), { status: 'ok', statusDetail: 'No endpoints', attention: false });
    assert.deepEqual(cardStateOf(row, {}, {}), { status: 'none', statusDetail: null, attention: false }, 'fetch not answered: nothing claimed');
    // REGRESSION: a row that still typed partial + attention is overruled by live data.
    assert.equal(cardStateOf(item('webhooks', { status: 'partial', attention: true }), {}, { webhooksTotal: 2, webhooksFailing: 0 }).attention, false);
});

test('sso and connected apps claim nothing: no status, no attention', () => {
    for (const id of ['sso', 'apps']) {
        assert.deepEqual(cardStateOf(item(id, { status: 'warning', attention: true }), { ssoConfig: { provider: 'Okta' } }, {}), { status: 'none', statusDetail: null, attention: false }, id);
    }
});

test('a status of ok with nothing behind it becomes none; a real detail keeps ok', () => {
    assert.equal(cardStateOf(item('session'), {}, {}).status, 'none', 'session detail is nulled by design');
    assert.equal(cardStateOf(item('teams'), { users: [{ name: 'A' }] }, {}).status, 'none', 'zero teams: nothing to be ok about');
    // Moved in §0.408: the teams of the list, as the page counts them — never the names members hold.
    const teams = (settings) => { const c = cardStateOf(item('teams'), settings, {}); return [c.status, c.statusDetail]; };
    assert.deepEqual(teams({ teams: [{ id: 't1', name: 'West' }] }), ['ok', '1 team']);
    assert.deepEqual(teams({ users: [{ name: 'A', team: 'West' }], teams: ['West', 'West', 'East', 'North', 'South'].map((name, i) => ({ id: `t${i}`, name })) }), ['ok', '5 teams'],
        'REGRESSION: a team with no member, or a second of one name, not counted');
    assert.deepEqual(teams({ users: [{ name: 'A', team: 'West', teamId: 'gone' }], teams: [] }), ['none', null], 'REGRESSION: a deleted team counted');
});

test('the MFA card still reads Clerk enrolment through mfaCardOf', () => {
    assert.deepEqual(cardStateOf(item('mfa', { status: 'none', statusDetail: null }), {}, { mfa: { enrolled: 2, total: 4 } }), { status: 'partial', statusDetail: '2/4 enrolled · 50%', attention: true });
    assert.deepEqual(cardStateOf(item('mfa', { status: 'none', statusDetail: null }), {}, {}), { status: 'none', statusDetail: null, attention: false });
});

// ── health checks ────────────────────────────────────────────────────────────

const SETTINGS = { users: [{ name: 'A', team: 'West' }], pipelines: [{ id: 'p' }], quoteBrand: { logo: 'x' } };

test('before any live fetch answers, only the settings-readable checks are counted', () => {
    const checks = healthChecksOf(SETTINGS, {});
    assert.deepEqual(checks.map(c => c.id), ['teams', 'quote-brand'], 'no check of a default pipeline: an org always has one (§0.375)');
    assert.ok(checks.every(c => c.ok));
    assert.ok(!checks.some(c => /SSO|Session|MFA enforced/.test(c.label)), 'no check the app cannot read');
});

test('live checks join the denominator once known, and read what they claim', () => {
    // Moved in §0.340 (real backups): the backup check reads liveCountsOf's backupHealthy (the org's own cadence), never
    // a flat age in hours.
    const live = { mfa: { enrolled: 2, total: 4 }, webhooksTotal: 3, webhooksFailing: 0, backupChecked: true, backupLastHours: 5, backupHealthy: true };
    const checks = healthChecksOf(SETTINGS, live);
    assert.deepEqual(checks.map(c => [c.id, c.ok]), [['mfa', false], ['webhooks', true], ['backup', true], ['teams', true], ['quote-brand', true]]);
    assert.equal(checks.find(c => c.id === 'mfa').label, 'MFA fully enrolled', 'enrolment, not a policy the app cannot read');
    assert.equal(healthChecksOf(SETTINGS, { ...live, mfa: { enrolled: 4, total: 4 } }).find(c => c.id === 'mfa').ok, true);
    assert.equal(healthChecksOf(SETTINGS, { ...live, webhooksFailing: 1 }).find(c => c.id === 'webhooks').ok, false);
});

// Moved in §0.340 (real backups; revision 14): "two days" became the org's own cadence — backupSchedule.js backupsHealthy
// over the newest STORED READY snapshot (never an import row, a failed run or a pre-§0.340 row with no file): 26 h Daily,
// 14 h Every 12 hours, 7 days + 2 h Weekly. The 48/49-hour pins measured the old flat rule; RUN through liveCountsOf
// with answers whose ages are past or inside every possible slot, so the hour the suite runs at never decides.
test('backups: an answered fetch with no snapshot, or a stale one, is a failing check — an unanswered fetch is no check', async () => {
    assert.equal(healthChecksOf(SETTINGS, { backupChecked: true }).find(c => c.id === 'backup').ok, false, 'no snapshot at all');
    assert.equal(healthChecksOf(SETTINGS, { backupChecked: true, backupHealthy: false, backupLastHours: 5 }).find(c => c.id === 'backup').ok, false, 'late by its cadence, however few hours');
    assert.equal(healthChecksOf(SETTINGS, { backupChecked: true, backupHealthy: true, backupLastHours: 49 }).find(c => c.id === 'backup').ok, true, 'on time by its cadence (a Weekly one)');
    assert.equal(healthChecksOf(SETTINGS, { backupLastHours: 5 }).find(c => c.id === 'backup'), undefined, 'hours without an answer flag is not trusted');
    assert.equal(healthChecksOf(SETTINGS, { backupHealthy: true }).find(c => c.id === 'backup'), undefined, 'a verdict without an answer flag is not trusted');
    const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    const counted = async (backup) => liveCountsOf([undefined, undefined, undefined, undefined,
        { status: 'fulfilled', value: { ok: true, status: 200, json: async () => backup } }, undefined, undefined]);
    const stored = (h, more = {}) => ({ createdAt: ago(h), stored: true, status: 'ready', type: 'scheduled', ...more });
    const daily = { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '', saved: true };
    assert.equal((await counted({ snapshots: [stored(0.1)], schedule: daily })).backupHealthy, true, 'Daily: made minutes ago');
    assert.equal((await counted({ snapshots: [stored(27)], schedule: daily })).backupHealthy, false, 'Daily: 27 h old is past any Daily slot');
    assert.equal((await counted({ snapshots: [stored(27)], schedule: { saved: false } })).backupHealthy, false, 'no schedule saved: the default, Daily');
    const weekly = { ...daily, frequency: 'Weekly', weekday: (new Date().getUTCDay() + 2) % 7 };   // its day five days ago (UTC)
    assert.equal((await counted({ snapshots: [stored(27)], schedule: weekly })).backupHealthy, true, 'Weekly: a snapshot after its latest slot');
    assert.equal((await counted({ snapshots: [stored(8 * 24)], schedule: weekly })).backupHealthy, false, 'Weekly: older than any Weekly slot');
    // Only a stored ready snapshot is a backup: a newer import row, failed run or row with no file never counts.
    for (const notOne of [{ type: 'import' }, { status: 'failed' }, { stored: false }, { status: 'running' }]) {
        const c = await counted({ snapshots: [stored(0.1, notOne), stored(27)], schedule: daily });
        assert.deepEqual([c.backupChecked, c.backupHealthy, c.backupLastHours], [true, false, 27], `REGRESSION: ${JSON.stringify(notOne)} read as the newest backup`);
    }
});

test('a snoozed or dismissed attention item leaves the denominator, as before', () => {
    const live = { mfa: { enrolled: 1, total: 4 }, webhooksTotal: 1, webhooksFailing: 1 };
    const hidden = new Set(['mfa']);
    const ids = healthChecksOf(SETTINGS, live, (id) => hidden.has(id)).map(c => c.id);
    assert.ok(!ids.includes('mfa') && ids.includes('webhooks'));
});

test('settings-readable checks fail honestly', () => {
    const checks = healthChecksOf({ users: [{ name: 'A' }, { name: 'B', team: 'X' }], pipelines: [] }, {});
    assert.deepEqual(checks.map(c => [c.id, c.ok]), [['teams', false], ['quote-brand', false]]);
});

test('the summary names what failed and never pitches', () => {
    const s = healthSummaryOf([{ label: 'A', ok: true }, { label: 'B', ok: false }, { label: 'C', ok: false }, { label: 'D', ok: true }]);
    assert.deepEqual([s.ok, s.total, s.pct], [2, 4, 50]);
    assert.equal(s.sentence, 'Not passing: B, C.');
    assert.equal(healthSummaryOf([{ label: 'A', ok: true }]).sentence, 'Every check that can be read is passing.');
    assert.deepEqual(healthSummaryOf([]), { ok: 0, total: 0, pct: 0, failing: [], sentence: 'Nothing can be checked yet.' });
    assert.doesNotMatch(s.sentence, /90%|SSO/);
});

// ── the wiring ───────────────────────────────────────────────────────────────

test('the catalogue carries no invented edit history and no hand-typed attention', () => {
    const cat = read('src/Tabs/settings/catalogue.js');
    assert.doesNotMatch(cat, /updatedAt|updatedBy/, 'footer fields');
    assert.doesNotMatch(cat, /attention:true/, 'a permanent Needs attention');
    for (const id of ['sso', 'apps', 'webhooks', 'session', 'import', 'export']) {
        const row = cat.split('\n').find(l => l.includes(`id:'${id}'`));
        assert.ok(row && row.includes("status:'none'") && row.includes('statusDetail:null'), `${id} claims no status it cannot read`);
    }
    assert.doesNotMatch(cat, /Not configured|4 endpoints · 1 failing|3 of 6 connected|8h timeout|812 rows|Weekly export/, 'the typed details of the no-data cards');
});

test('AdminView reads card state, attention and health from the module; the footer says only what is true', () => {
    const av = read('src/Tabs/AdminView.jsx');
    // Moved pin (§0.247, docs/design/refusal-sweep Part 9): the import names liveCountsOf too — and (Jeff, 12 Nov: "Name
    // the unread (Recommended)") the unread checks' three.
    assert.match(av, /import \{ cardStateOf, healthChecksOf, healthSummaryOf, liveCountsOf, unreadChecksOf, unreadSentenceOf, allClearOf \} from '\.\.\/utils\/settingsCards';/);
    assert.ok(av.includes('const { status, statusDetail, attention } = cardStateOf(item, settings, liveCounts);'));
    assert.ok(av.includes('<span>{item.managedIn ? `Managed in ${item.managedIn}` : \'\'}</span>'), 'the footer');
    assert.doesNotMatch(av, /Never changed|Edited \$\{item\.updatedAt\}/, 'the invented footer');
    assert.ok(av.includes('const allAttentionItems = scopeItems.filter(i => cardStates[i.id].attention)'), 'attention is computed');
    assert.doesNotMatch(av, /SETTINGS_ITEMS\.filter\(i => i\.attention\)/);
    assert.ok(av.includes('const activeHealthChecks = healthChecksOf(cardSettings, liveCounts, isHidden);'));   // the team as read (§0.295)
    assert.ok(av.includes(': health.sentence}</div>'), 'the tile sentence comes from the checks');
    assert.doesNotMatch(av, /Set up SSO and enforce MFA|'MFA enforced'|'Session policy set'|ok: true\s+\}/, 'the constants');
    // Moved pin (§0.247, docs/design/refusal-sweep Part 9): the count block is settingsCards.js liveCountsOf — the backup
    // answer read ok-first by answerOf; RUN in tests/refusal-sweep.test.mjs Part 9.
    const sc = read('src/utils/settingsCards.js');
    assert.ok(av.includes('const counts = await liveCountsOf(results);'), 'AdminView counts through the one reader');
    assert.ok(sc.includes('    if (!res.ok) return null;') && sc.includes('if (snapshots) counts.backupChecked = true;') && sc.includes('counts.backupLastHours = diffH;'), 'backup answers reach the checks');
    // §0.340: and the check is the cadence's verdict.
    assert.ok(sc.includes('if (snapshots) counts.backupHealthy = backupsHealthy(') && sc.includes("checks.push({ id: 'backup', label: 'Backups running', ok: liveCounts.backupHealthy === true });"), 'the check reads backupsHealthy');
});

test('the shared panel headers show "Last edited" only when both values are given, and no panel types its own', () => {
    for (const f of ['src/Tabs/settings/shared/CategoryDetailChrome.jsx', 'src/Tabs/settings/shared/form.jsx']) {
        const src = read(f);
        assert.ok(src.includes('{updatedAt && updatedBy && (<>'), `${f}: conditional`);
    }
    const panels = ['company/CompanyCalendarDetail', 'company/CompanyProfileDetail', 'company/FiscalYearDetail', 'quoting/ApprovalTiersDetail', 'quoting/QuoteTemplatesDetail',
        'salesProcess/AccountSegmentsDetail', 'salesProcess/BuyerPersonasDetail', 'salesProcess/CustomerTypesDetail', 'salesProcess/CustomFieldsDetail', 'salesProcess/FlatListDetail',
        'salesProcess/FunnelStagesDetail', 'salesProcess/IndustriesDetail', 'salesProcess/KPIThresholdsDetail', 'salesProcess/LeadConversionDetail', 'salesProcess/PainPointsDetail', 'salesProcess/PipelinesDetail'];
    for (const p of panels) {
        const src = read(`src/Tabs/settings/${p}.jsx`);
        assert.doesNotMatch(src, /updatedAt="/, `${p}: a typed edit time`);
        assert.doesNotMatch(src, /updatedBy=/, `${p}: a typed editor`);
    }
    assert.doesNotMatch(read('src/Tabs/settings/security/SsoDetail.jsx'), /Last edited by Morgan|Last edited never/, 'a fictional editor');
});

test('Recently changed: a person prints their first name, a system actor (no signed-in user) its whole name — "Report delivery job", not "Report" (Jeff, 16 Sep)', () => {
    const av = read('src/Tabs/AdminView.jsx');
    assert.ok(av.includes('who:  actorOf(e),') && av.includes('system: !e.userId || !e.userName,'), 'the row remembers whether a user with a name stood behind it (state §0.417)');
    assert.ok(av.includes("<strong>{r.system ? (r.who || '') : (r.who || '').split(' ')[0]}</strong> {r.what.toLowerCase()}</div>"), 'a system actor keeps its whole name');
});

test('the Settings feed and live counts key on the active org — an org switch clears the last org’s rows and counts and loads this org’s (§0.125’s rule; Jeff saw one org’s feed above another’s cards, 16 Sep)', () => {
    const av = read('src/Tabs/AdminView.jsx');
    assert.ok(av.includes('export const AdminView = ({ activeOrgId = null, settings,'), 'the view takes the org id');
    assert.equal((av.match(/\}, \[activeOrgId\]\);/g) || []).length, 2, 'both mount-time loads re-run on a switch');
    assert.doesNotMatch(av, /return \(\) => \{ cancelled = true; \};\n\s+\}, \[\]\);/, 'neither load is mount-only any more');
    assert.ok(av.includes('setLiveCounts({});') && av.includes('setRecentFeed([]);'), 'the last org’s state is cleared before the load');
    assert.ok(read('src/Tabs/SettingsTab.jsx').includes('<AdminView key={activeOrgId} activeOrgId={activeOrgId} settings={settings}'), 'the tab hands the id down');
    assert.ok(read('src/App.jsx').includes('        activeOrgId,   // the signed-in org, or null'), 'the id is in the app context');
});

// ── Reading, and not read (state §0.411, guide §18b225) ──────────────────────

const answered = (body, ok = true) => ({ status: 'fulfilled', value: { ok, json: async () => body } });

test('SC1 an answer without its list is a read that failed, never "No active keys", "No rules yet", "0 recent events" or a passing backup check', async () => {
    const bare = await liveCountsOf([{}, {}, {}, {}, { schedule: null }].map((b) => answered(b)));
    assert.deepEqual([bare.apiKeysTotal, bare.autosTotal, bare.auditEvents, bare.backupChecked, bare.backupHealthy], [undefined, undefined, undefined, undefined, undefined]);
    assert.ok(bare.unread.includes('backup'));
    const none = await liveCountsOf([{ keys: [] }, { webhooks: [] }, { automations: [] }, { entries: [] }, { snapshots: [] }].map((b) => answered(b)));
    assert.deepEqual([none.apiKeysTotal, none.autosTotal, none.auditEvents, none.backupChecked], [0, 0, 0, true], 'a list of none is read');
});

test('SC2 a card with no detail says why: its read is out, it failed, or there is nothing to show', async () => {
    const blank = { status: 'none', statusDetail: null };
    const read = await liveCountsOf([]);   // seven that failed
    for (const id of ['api-keys', 'webhooks', 'automations', 'audit-log', 'backup', 'mfa']) {
        assert.equal(cardWordsOf(item(id), blank, {}, 'read'), 'Reading…', id);
        assert.equal(cardWordsOf(item(id), blank, read, 'read'), 'Could not be read', id);
    }
    assert.equal(cardWordsOf(item('backup'), blank, { ...read, backupChecked: true }, 'read'), 'No data', 'read, and none made');
    assert.deepEqual(['reading', 'unread', 'read'].map((team) => cardWordsOf(item('users'), blank, {}, team)), ['Reading…', 'Could not be read', 'No data']);
    assert.equal(cardWordsOf(item('session'), blank, {}, 'reading'), 'No data', 'a card no read feeds');
    assert.equal(cardWordsOf(item('webhooks'), { status: 'ok', statusDetail: '2 endpoints' }, {}, 'read'), '2 endpoints');
    assert.equal(cardWordsOf(item('x'), { status: 'partial', statusDetail: null }, {}, 'read'), null);
    assert.deepEqual([readingOf({}), readingOf(undefined), readingOf(read)], [true, true, false]);
    assert.deepEqual(allClearOf(0, 0, true), { ok: false, words: 'Reading the checks…' });
    assert.deepEqual(allClearOf(0, 0), { ok: true, words: 'All checks passing ✓' });
});

// The overview mounted: `answer(path)` gives each read's answer, or a promise of one.
let built = null;
const overview = async ({ answer, settings = {}, loads = { users: { read: true } }, org = 'org_a' }) => {
    page();
    globalThis.window.__getClerkToken = async () => 't';
    built ??= bundleOf(`export { AdminView } from './src/Tabs/AdminView.jsx'; export { AppProvider } from './src/AppContext.jsx'; export { setRequestOrg } from './src/utils/storage.js';`);
    built.setRequestOrg(org);
    const at = { loads, org, answer };
    globalThis.fetch = async (url) => at.answer(String(url).split('/functions/')[1]);
    const s = mount(() => createElement(built.AppProvider, { value: { loads: at.loads, activeOrgId: at.org } }, createElement(built.AdminView, { activeOrgId: at.org, settings: { users: [], ...settings }, setSettings() {}, currentUser: 'Ann', settingsDirtyRef: { current: false }, setSettingsDirty() {}, settingsSaveRef: { current: null } })));
    await s.turns(8);
    const card = (name) => s.textOf(s.all((n) => n.type === 'div' && n.props.onClick && n.props.style?.padding === 14 && s.textOf(n).startsWith(name))[0]);
    const tile = () => s.textOf(s.all((n) => n.type === 'div' && n.props.style?.gridTemplateColumns === '1fr 1fr 1.1fr')[0]);
    return { s, at, card, tile };
};
const res = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body), clone() { return this; } });
const GOOD = { 'api-keys': { keys: [] }, webhooks: { webhooks: [] }, automations: { automations: [] }, 'audit-log': { entries: [] }, backup: { snapshots: [] }, 'clerk-mfa-status': { enrolled: 1, total: 1, byRole: [], notEnrolled: [], enrolledUsers: [] }, 'job-status': { jobs: [], enabled: true } };

test('SC3 while the checks are out the tile gives no score and nothing passes, and the cards say they are reading; once in, the score', async () => {
    let land; const gate = new Promise((r) => { land = r; });
    const { s, card, tile } = await overview({ answer: async (p) => { await gate; return res(GOOD[p]); } });
    assert.ok(tile().includes('… WORKSPACE HEALTH Reading the checks… The score shows once every check has been read.'), `REGRESSION: a score of the checks at hand: ${tile()}`);
    assert.ok(!/checks passing|passing ✓|Not passing|\d%/.test(tile()), tile());
    assert.ok(card('API keys').includes('Reading…') && card('Users').includes('0 users'), card('API keys'));
    land(); await s.turns(12);
    assert.ok(/\d+% WORKSPACE HEALTH \d of \d checks passing/.test(tile()) && !tile().includes('Reading'), tile());
    assert.ok(card('API keys').includes('No active keys'));
});

test('SC4 the team still out holds the score too, and its failure says so; each card\'s own failed read says so', async () => {
    const { s, at, card, tile } = await overview({ answer: async (p) => (p === 'automations' ? res({}, 500) : res(GOOD[p])), loads: {} });
    assert.ok(tile().includes('Reading the checks…') && card('Users').includes('Reading…'), tile());
    assert.ok(card('Automations').includes('Could not be read') && card('API keys').includes('No active keys'), card('Automations'));
    at.loads = { users: { read: false, error: { words: 'x' } } }; s.settle();
    assert.ok(!tile().includes('Reading') && tile().includes('Team members assigned') && card('Users').includes('Could not be read'), tile());
});

test('SC5 an answer the reader itself fails on ends the reading: the cards say not read, never reading for good', async () => {
    const { card, tile } = await overview({ answer: async (p) => res(p === 'webhooks' ? { webhooks: [null] } : GOOD[p]) });
    assert.ok(card('API keys').includes('Could not be read') && !tile().includes('Reading'), `REGRESSION: reading for good: ${tile()}`);
});

test('SC6 with Dispatch off its settings are in no tab, count, search or row; on, they are', async () => {
    for (const on of [false, true]) {
        const { s } = await overview({ answer: async (p) => res(GOOD[p]), settings: { dispatchEnabled: on } });
        const find = (words) => { s.type(s.one((n) => n.props.placeholder === 'Search settings…'), words); return s.text(); };
        assert.equal(find('vehicles').includes('Dispatch'), on, `REGRESSION: a search ${on ? 'misses' : 'finds'} Dispatch's settings with it ${on ? 'on' : 'off'}`);
        find('');
        const tabs = s.all((n) => n.type === 'div' && n.props.style?.paddingBottom === 10 && n.props.onClick).map((n) => s.textOf(n));
        assert.equal(tabs.some((t) => /^Dispatch ?9$/.test(t)), on, tabs.join('|'));
        assert.ok(tabs.some((t) => /^Data ?\d$/.test(t)), 'the others counted alike');
    }
});

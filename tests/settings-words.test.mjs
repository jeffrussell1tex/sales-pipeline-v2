// tests/settings-words.test.mjs — what the Sales process pages of Settings say is what the app does (state §0.413; the batch
// plan's step 66; guide §18b227).
//
// Pain points listed 21 names of its own, "Most-used" figures that were typed in, and a drag that moved nothing; the KPI
// page drew nine periods nobody measured and named dashboards that read none of it; the benchmarks page showed one list
// while Reports colored by another; Account segments listed five rules nothing runs; the fiscal page counted six areas over
// a list with two that never move. Each page is mounted here and read, and Reports, the Sales Manager and the deal window
// beside them. The pain point rules themselves: tests/pain-points.test.mjs; the server's refusal: settings-numbers SN18.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { plural, pluralise, nounFor } from '../src/utils/plural.js';
import { benchmarksDetail, cardStateOf } from '../src/utils/settingsCards.js';
import { benchmarksInForce, DEFAULT_LEAD_CONV_BENCHMARKS } from '../src/utils/settingsNumbers.js';
import { FOLLOWS_START } from '../src/Tabs/settings/company/fiscalAreas.js';
import { DEFAULT_SETTINGS } from '../src/utils/settingsDefaults.js';
import { T } from '../src/tokens.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const walk = (d) => readdirSync(new URL(d, ROOT), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}${e.name}/`) : /\.(jsx?|mjs)$/.test(e.name) ? [d + e.name] : []));
const SP = 'src/Tabs/settings/salesProcess/';

let built = null;
const PAGES = ['PainPointsDetail', 'KPIThresholdsDetail', 'LeadConversionDetail', 'IndustriesDetail', 'AccountSegmentsDetail', 'CustomerTypesDetail', 'BuyerPersonasDetail', 'CustomFieldsDetail'];
const app = () => (built ??= bundleOf(PAGES.map((n) => `export { ${n} } from './${SP}${n}.jsx';`).join('\n') + `
    export { FiscalYearDetail } from './src/Tabs/settings/company/FiscalYearDetail.jsx';
    export { FeaturesDetail } from './src/Tabs/settings/data/FeaturesDetail.jsx';
    export { default as SalesManagerTab } from './src/Tabs/SalesManagerTab.jsx';
    export { default as ReportsTab } from './src/Tabs/ReportsTab.jsx';
    export { default as DealWindow } from './src/components/modals/OpportunityModal.jsx';
    export { default as LinkPicker } from './src/components/documents/DocumentLinkPicker.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));

const LOADS = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'leads', 'settings', 'profile'].map((n) => [n, { read: true, error: false }]));
const ADA = { id: 'usr_me', name: 'Ada Admin', role: 'Admin', userType: 'Admin', active: true, orgId: 'org_a' };
const RAE = { id: 'usr_r', name: 'Rae Rep', role: 'User', userType: 'User', active: true, orgId: 'org_a' };
const noop = () => {};
// One screen over an org's settings; `st.with` changes what the app hands it.
const open = (name, stored = {}, more = {}, props = {}) => {
    page();
    globalThis.Node ??= class Node {};
    globalThis.window.__getClerkToken = async () => 't';
    localStorage.setItem('tab:salesmgr:subTab', 'admin'); localStorage.setItem('tab:reports:subTab', 'leads');
    const B = app();
    B.setRequestOrg('org_a');
    globalThis.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '{}', clone() { return this; } });
    const st = { dirty: false, more: {} };
    const App = () => {
        const [settings, setSettings] = B.useState({ users: [ADA, RAE], teams: [], territories: [], fiscalYearStart: '1', revs: {}, ...stored });
        const [ctxMore, setMore] = B.useState(more);
        st.settings = settings; st.setSettings = setSettings; st.with = (x) => { setMore((m) => ({ ...m, ...x })); st.s.redraw(); };
        const ctx = { settings, setSettings, settingsOrgId: 'org_a', activeOrgId: 'org_a', userRole: 'Admin', canSeeAll: true, currentUser: 'Ada Admin', currentUserId: 'usr_me', myIdHere: 'usr_me', loads: LOADS,
            opportunities: [], setOpportunities: noop, visibleAllPipelines: [], visibleOpportunities: [], activities: [], tasks: [], visibleTasks: [], accounts: [], contacts: [], leads: [], quotes: [], documents: [], coachingNotes: [], spiffClaims: [], calendarEvents: [], stages: [],
            allPipelines: [{ id: 'default', name: 'New Business' }], activePipeline: { id: 'default', name: 'New Business' }, setActiveTab: noop, setViewingRep: noop, setMyProfile: noop, setSpiffClaims: noop, showConfirm: noop,
            isMobile: false, escapeBlocked: () => false, settingsTypedRef: { current: false }, ...ctxMore };
        return createElement(B.AppProvider, { value: ctx }, createElement(B[name], { settings, setSettings, onBack: noop, setSettingsDirty: (v) => { st.dirty = v; }, settingsSaveRef: { current: null }, ...props }));
    };
    st.s = mount(() => createElement(App), { nodeOf: () => ({ contains: () => true, focus() {}, style: {}, addEventListener() {}, removeEventListener() {}, offsetWidth: 200, offsetHeight: 200, getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) }) });
    return st;
};
const press = (s, words, i = 0) => { const b = s.all((n) => n.type === 'button' && s.textOf(n) === words)[i]; assert.ok(b, `a button ${words}`); s.press(b); };
const box = (s, placeholder) => s.one((n) => n.type === 'input' && n.props.placeholder === placeholder, placeholder);
const alerts = (s) => s.all((n) => n.props.role === 'alert').map((n) => s.textOf(n));
const says = (st, words, why) => assert.ok(st.s.text().includes(words), `REGRESSION: ${why || words}\n${st.s.text().slice(0, 1500)}`);
const never = (st, words) => assert.ok(!st.s.text().includes(words), `REGRESSION: still says "${words}"`);

// ── A count and its noun ─────────────────────────────────────────────────────────────────────────────────────────────

test('SW1 one is one: a count and its noun in one place, and no other file keeps a copy', () => {
    assert.deepEqual(['opportunity', 'activity', 'day', 'address', 'box', 'batch', 'dish', 'quiz', 'contact'].map(pluralise), ['opportunities', 'activities', 'days', 'addresses', 'boxes', 'batches', 'dishes', 'quizes', 'contacts']);
    assert.deepEqual([plural(1, 'tier'), plural(0, 'tier'), plural(2, 'industry'), plural('1', 'deal'), plural(2, 'is', 'are'), nounFor(1, 'deal'), nounFor(3, 'deal'), nounFor(2, 'person', 'people')],
        ['1 tier', '0 tiers', '2 industries', '1 deal', '2 are', 'deal', 'deals', 'people']);
    const files = [...walk('src/'), ...walk('netlify/functions/')];
    assert.ok(files.length >= 400, `files read: ${files.length}`);
    const own = files.filter((f) => f !== 'src/utils/plural.js' && /\b(?:const|let|var|function)\s+plural(?:ise)?\b/.test(read(f)));
    assert.deepEqual(own, [], 'a copy of the rule: import it from src/utils/plural.js');
});

test('SW2 every Sales process page with one entry says one', () => {
    const f = { id: 'f1', name: 'Tier', label: 'Tier', type: 'text' };
    for (const [name, stored, words] of [
        ['PainPointsDetail', { painPoints: [{ cat: 'Cost', items: ['Price'] }] }, '1 pain point'],
        ['KPIThresholdsDetail', { kpiThresholds: [{ k: 'Calls', good: 9, ok: 5, poor: 1, unit: '%' }] }, '1 KPI'],
        ['LeadConversionDetail', { leadConvBenchmarks: [{ source: 'Web', good: 9, avg: 5, poor: 1 }, { source: '_default', good: 9, avg: 5, poor: 1 }] }, '1 source'],
        ['IndustriesDetail', { industries: [{ k: 'Retail', subs: ['Shops'] }] }, '1 industry · 1 sub-type'],
        ['AccountSegmentsDetail', { accountSegmentTiers: [{ tier: 'SMB' }] }, '1 tier'],
        ['CustomerTypesDetail', { customerTypeTiers: [{ tier: 'Gold' }] }, '1 tier'],
        ['BuyerPersonasDetail', { buyerPersonas: [{ id: 'p1', name: 'Buyer', active: true }] }, '1 active persona'],
        ['CustomFieldsDetail', { customFieldsByObject: { account: [f] } }, '1 custom field'],
    ]) {
        const st = open(name, stored);
        says(st, words, `${name} with one entry`);
        const many = new RegExp(`(?<![\\d.])1 (?:pain points|KPIs|sources|industries|sub-types|tiers|active personas|custom fields)\\b.{0,60}`).exec(st.s.text());
        assert.equal(many, null, `REGRESSION: ${name} counts one as many: ${many}`);
    }
});

// ── Pain points ──────────────────────────────────────────────────────────────────────────────────────────────────────

const deal = (id, painPoints, more = {}) => ({ id, orgId: 'org_a', stage: 'Proposal', painPoints, ...more });
const OPTIONS = (s) => s.all((n) => n.type === 'option').map((n) => n.props.value);

test('SW3 an org with no library of its own sees the app\'s seven, on the page and in the deal window alike', () => {
    const seven = DEFAULT_SETTINGS.painPoints;
    assert.equal(seven.length, 7);
    for (const painPoints of [undefined, null, []]) {
        const st = open('PainPointsDetail', { painPoints });
        for (const n of seven) says(st, n);
        says(st, 'Showing 7 of 7 pain points');
        const d = open('DealWindow', { painPoints, funnelStages: [{ name: 'Proposal', weight: 50 }] }, {}, { opportunity: null, accounts: [], contacts: [], pipelines: [{ id: 'default', name: 'Sales' }], activePipelineId: 'default', activities: [], tasks: [], currentUser: 'Ada Admin', onClose: noop, onSave: noop });
        const picker = d.s.one((n) => n.type === 'select' && d.s.textOf(n).startsWith('Add a pain point'), 'the pain point picker');
        assert.deepEqual(OPTIONS({ all: (t) => d.s.all(t, [picker]) }).filter(Boolean), seven, 'REGRESSION: the deal window offers a list of its own');
    }
    const own = open('PainPointsDetail', { painPoints: [{ cat: 'Cost', items: ['Price'] }] });
    says(own, 'Showing 1 of 1 pain point ·');
    never(own, seven[0]);
});

test('SW4 a pain point whose name holds a comma and a space is one on the deal, and one press takes it off', () => {
    const lib = [{ cat: 'Cost', items: ['Slow, costly payroll', 'Price'] }];
    const saves = [];
    const st = open('DealWindow', { painPoints: lib, funnelStages: [{ name: 'Proposal', weight: 50 }] }, {}, { opportunity: { id: 'd1', orgId: 'org_a', opportunityName: 'R', account: 'Acme', accountId: 'a1', stage: 'Proposal', pipelineId: 'default', salesRep: 'Rae Rep', ownerId: 'usr_r', painPoints: 'Slow, costly payroll, Price', arr: 1000, forecastedCloseDate: '2026-12-31' },
        accounts: [{ id: 'a1', name: 'Acme', orgId: 'org_a' }], contacts: [], pipelines: [{ id: 'default', name: 'Sales' }], activePipelineId: 'default', activities: [], tasks: [], currentUser: 'Ada Admin', onClose: noop, onSave: (f) => saves.push(f) });
    const pick = () => st.s.one((n) => n.type === 'select' && OPTIONS({ all: (t) => st.s.all(t, [n]) }).includes('Price'), 'the pain point picker');
    const ticked = () => st.s.all((n) => n.type === 'option' && n.props.disabled, [pick()]).map((n) => n.props.value).filter((v) => ['Price', 'Slow, costly payroll'].includes(v));
    assert.deepEqual(ticked(), ['Slow, costly payroll', 'Price'], 'REGRESSION: a name with a comma read as two');
    const chips = () => st.s.all((n) => n.type === 'span' && n.children.some((c) => c.type === 'button' && st.s.textOf(c) === '×')), words = () => chips().map((n) => st.s.textOf(n));
    assert.deepEqual(words(), ['Slow, costly payroll×', 'Price×']);
    st.s.press(chips()[0].children.find((c) => c.type === 'button'));
    assert.deepEqual([words(), ticked()], [['Price×'], ['Price']], 'REGRESSION: one press left half the name on the deal');
    st.s.submit();
    assert.deepEqual(saves.map((f) => f.painPoints), ['Price']);
});

test('SW5 the most-used card counts this org\'s open deals in every pipeline, says when more are named, and says a list not read', () => {
    const lib = [{ cat: 'Cost', items: ['Price', 'Fees', 'C', 'D', 'E', 'F'] }];
    const deals = [deal('1', 'price, Fees'), deal('2', 'Price, Price', { pipelineId: 'other' }), deal('3', 'C, D, E, F'), deal('4', 'Price', { stage: 'Closed Won' }), deal('5', 'Price', { orgId: 'org_b' })];
    const st = open('PainPointsDetail', { painPoints: lib }, { opportunities: deals });
    says(st, 'Price 2 open deals');
    says(st, 'C 1 open deal ');
    says(st, 'The 5 most named of 6 are shown.');
    const card = st.s.text().slice(st.s.text().indexOf('Most-used'), st.s.text().indexOf('Categories How many'));
    assert.ok(!/\bFees\b/.test(card), `the sixth is counted, not drawn: ${card}`);
    says(open('PainPointsDetail', { painPoints: lib }, { opportunities: [deals[3]] }), 'No open deal names a pain point.');
    const unread = open('PainPointsDetail', { painPoints: lib }, { opportunities: [], loads: { ...LOADS, opportunities: { read: false, error: 'The server returned 500.' } } });
    never(unread, 'No open deal names a pain point.');
    says(unread, 'The server returned 500.', 'a list that was not read shown as no deals');
});

test('SW6 Add says why it is refused and keeps what was typed; one add form at a time; a search that finds nothing says so', () => {
    const st = open('PainPointsDetail', { painPoints: [{ cat: 'Cost', items: ['Price'] }] }), { s } = st;
    press(s, '+ Add');
    for (const [typed, why] of [['price', '"Price" is already in Cost.'], ['Late, wrong pay', '"Late, wrong pay" cannot be a pain point']]) {
        s.type(box(s, 'Pain point description…'), typed);
        assert.deepEqual(alerts(s), [], 'typing on takes the refusal away');
        press(s, 'Add');
        assert.equal(alerts(s).length, 1);
        assert.ok(alerts(s)[0].startsWith(why), `REGRESSION: ${alerts(s)}`);
        assert.deepEqual([box(s, 'Pain point description…').props.value, st.dirty], [typed, false], 'nothing added, the words kept');
    }
    press(s, '+ New category');
    assert.equal(s.all((n) => n.props.placeholder === 'Pain point description…').length, 0, 'one form at a time');
    assert.deepEqual(alerts(s), []);
    s.type(box(s, 'Category name…'), ' cost ');
    press(s, 'Add');
    assert.deepEqual(alerts(s), ['There is already a category called "Cost".'], 'REGRESSION: a second category of one name, or a press with no answer');
    press(s, '+ Add');
    assert.equal(s.all((n) => n.props.placeholder === 'Category name…').length, 0);
    s.type(box(s, 'Pain point description…'), 'Late pay');
    press(s, 'Add');
    assert.equal(st.dirty, true);
    says(st, 'Showing 2 of 2 pain points');
    s.type(box(s, 'Search pain points…'), 'late');
    says(st, 'Showing 1 of 2 pain points');
    s.type(box(s, 'Search pain points…'), 'zz');
    says(st, 'No pain point matches “ zz ”.');
    press(s, '+ New category');
    s.type(box(s, 'Category name…'), 'Team');
    press(s, 'Add');
    says(st, 'Team · 0', 'a category added under a search is drawn');
});

test('SW16 a name the saved library holds, removed and typed back before Save, is taken; what is removed there changes no count', () => {
    const st = open('PainPointsDetail', { painPoints: [{ cat: 'Cost', items: ['Old, held', 'Price'] }] }, { opportunities: [deal('1', 'Old, held')] }), { s } = st;
    press(s, '×');
    says(st, 'Showing 1 of 1 pain point ·');
    says(st, 'Old, held 1 open deal', 'the count read off the draft, not the saved library');
    press(s, '+ Add');
    s.type(box(s, 'Pain point description…'), 'Old, held');
    press(s, 'Add');
    assert.deepEqual(alerts(s), [], 'REGRESSION: a name this library has saved refused on the screen alone');
    says(st, 'Showing 2 of 2 pain points');
});

test('SW15 an import takes back a name the saved library holds though the draft dropped it, and names the rows it cannot take', async () => {
    const st = open('PainPointsDetail', { painPoints: [{ cat: 'Cost', items: ['Old, held', 'Price'] }] }), { s } = st;
    press(s, '×');
    never(st, 'Old, held');
    const bytes = new TextEncoder().encode('Cost,"Old, held"\nCost,"New, one"\n');
    s.one((n) => n.type === 'input' && n.props.type === 'file', 'the file box').props.onChange({ target: { files: [{ arrayBuffer: async () => bytes.buffer }], value: 'x' } });
    await s.turns(6);
    says(st, 'Old, held', 'a name this library has saved refused at its import');
    says(st, '1 pain point added, 0 new categories. Save changes to keep them. Skipped, a comma and a space in the name: row 2.');
    assert.equal(st.dirty, true);
});

// ── KPI thresholds and the benchmarks ────────────────────────────────────────────────────────────────────────────────

test('SW7 the KPI page says it is a list for reference: no measured periods, no dashboards named, a hidden KPI only dimmed', () => {
    const st = open('KPIThresholdsDetail', {}), { s } = st;
    says(st, 'do not read these yet');
    for (const ghost of ['Last 9 periods', 'Preview', 'QUOTA ATTAINMENT', 'dashboard card', 'determine the color', '#4d6b3d', '≤', '≥']) never(st, ghost);   // no sign: lower is better on some rows
    assert.equal(s.all((n) => n.type === 'polyline').length, 0, 'REGRESSION: a sparkline of made-up figures');
    press(s, '⋯');
    says(st, 'Dims it on this page');
    for (const ghost of ['View usage', 'Hide from dashboards', 'appears on 3 dashboards']) never(st, ghost);
    const st2 = open('KPIThresholdsDetail', { kpiThresholds: [{ k: 'Calls', good: 9, ok: 5, poor: 1, unit: '%', hidden: true, sample: [1, 2] }, { k: 'Mails', good: 9, ok: 5, poor: 1, unit: '%' }] });
    says(st2, '2 KPIs', 'the page counts what its card counts, a hidden one too');
    press(st2.s, '⋯');
    says(st2, 'Unhide');
});

test('SW8 the benchmarks page and Reports read one list: none saved, the app\'s; the page says which figure changes a color', () => {
    assert.equal(benchmarksInForce(null), DEFAULT_LEAD_CONV_BENCHMARKS);
    assert.equal(benchmarksInForce({ a: 1 }), DEFAULT_LEAD_CONV_BENCHMARKS);
    assert.deepEqual(benchmarksInForce([]), [], 'an empty saved list is the org\'s own');
    assert.deepEqual([benchmarksDetail(undefined), benchmarksDetail([]), benchmarksDetail([{ source: '_default', good: 1, avg: 1, poor: 1 }, { source: 'Web', good: 1, avg: 1, poor: 1 }, null])], ['App defaults', '0 sources', '1 source']);
    // One lead of `of` converted, colored by the source's own row of the app's list.
    const colour = (source, of, leadConvBenchmarks) => {
        const leads = Array.from({ length: of }, (_, i) => ({ id: `l${i}`, orgId: 'org_a', ownerId: 'usr_r', source, status: i ? 'New' : 'Converted', score: 50, estimatedARR: '1', createdAt: new Date().toISOString() }));
        const { s } = open('ReportsTab', { leadConvBenchmarks }, { leads });
        return s.all((n) => n.type === 'div' && s.textOf(n) === `${Math.round(100 / of)}%` && n.props.style?.textAlign === 'right' && n.props.style?.color).map((n) => n.props.style.color)[0];
    };
    assert.equal(colour('Referral / Partner', 4), T.warn, 'REGRESSION: 25% of a source the page wants 30% from is green in Reports');
    assert.equal(colour(' cold outreach ', 20), T.ok, 'REGRESSION: 5% is what the page asks of Cold Outreach');
    assert.equal(colour('Elsewhere', 5), T.ok, 'a source not listed: 20%');
    assert.equal(colour('Referral / Partner', 4, [{ source: 'Web', good: 1, avg: 1, poor: 1 }]), T.ok, 'a list of its own without that source: 20 and 10');
    const web = [{ source: 'Web', good: 60, avg: 40, poor: 10 }];
    assert.deepEqual([colour('Web', 2, web), colour('Web', 4, web)], [T.warn, T.danger], 'REGRESSION: amber is from Avg; between Poor and Avg is red, as the page says');
    const st = open('LeadConversionDetail', {});
    says(st, 'below Avg.');
    says(st, 'it changes no color');
    says(st, 'App defaults');
    for (const ghost of ['8 sources configured', 'Poor <', 'Leads queue', 'Auto-route', 'badges on lead queues', '3 surfaces', '< Poor']) never(st, ghost);
});

// ── The fiscal year ──────────────────────────────────────────────────────────────────────────────────────────────────

// Each screen that reads the start month, and the entry that names it. `quarters.js` holds the rule.
const FISCAL = {
    'src/App.jsx': 'Pipeline', 'src/components/ListView.jsx': 'Pipeline', 'src/Tabs/PipelineTab.jsx': 'Pipeline', 'src/components/modals/OpportunityModal.jsx': 'Deal window', 'src/Tabs/HomeTab.jsx': 'Home', 'src/Tabs/SalesManagerTab.jsx': 'Sales Manager',
    'src/Tabs/ReportsTab.jsx': 'Reports', 'src/utils/reportPrompt.js': 'Saved reports', 'src/utils/reportQuery.js': 'Saved reports', 'netlify/functions/report-prompt.mjs': 'Saved reports', 'netlify/functions/report-deliveries.mjs': 'Saved reports',
    'netlify/functions/digest.mjs': 'Monday team digest', 'src/utils/quarterFigures.js': 'Users and Teams in Settings', 'netlify/functions/users.mjs': 'Quota plans and forecast calls',
};
test('SW9 the fiscal page names what follows the start month — every reader of it, and nothing that does not', () => {
    const readers = [...walk('src/'), ...walk('netlify/functions/')].filter((f) => !['src/utils/quarters.js', 'src/Tabs/settings/company/FiscalYearDetail.jsx'].includes(f) && /\bfiscalStartOf\(/.test(read(f)));
    assert.deepEqual(readers.sort(), Object.keys(FISCAL).sort(), 'a new reader of the start month: name what it draws in src/Tabs/settings/company/fiscalAreas.js, and here');
    assert.deepEqual([...new Set(Object.values(FISCAL))].sort(), FOLLOWS_START.map((x) => x.name).sort());
    const st = open('FiscalYearDetail', { fiscalYearStart: '1' });
    for (const { name, words } of FOLLOWS_START) says(st, `${name} ${words}`);
    for (const ghost of ['6 areas', 'Leaderboards', 'Automations', '12 reports', 'Historical reports stay stable', 'generated with']) never(st, ghost);
    says(st, 'A saved report is worked out again each time it is opened or sent');
});

test('SW10 a start month moved says what becomes of today, and a day away reads as one day', () => {
    const at = (iso, run) => { const D = globalThis.Date; globalThis.Date = class extends D { constructor(...a) { super(...(a.length ? a : [iso])); } static now() { return new D(iso).getTime(); } }; try { return run(); } finally { globalThis.Date = D; } };
    at('2026-12-31T12:00:00', () => {
        const st = open('FiscalYearDetail', { fiscalYearStart: '1' });
        says(st, 'Jan 1 in 1 day');
        says(st, 'Dec 31 today');
        assert.ok(!/in 1 days|in 0 days|in -/.test(st.s.text()), st.s.text());
        const pick = (v) => st.s.type(st.s.all((n) => n.type === 'select')[0], v);
        pick('3');
        says(st, 'Today becomes Q3');
        pick('9');
        says(st, 'Today becomes Q1');
        never(st, 'Today stays');
    });
    at('2026-08-15T12:00:00', () => {
        const st = open('FiscalYearDetail', { fiscalYearStart: '1' });
        st.s.type(st.s.all((n) => n.type === 'select')[0], '11');
        says(st, 'Today stays in Q3 FY2026.', 'a December start leaves August where it was');
        never(st, 'Today becomes');
    });
});

// ── Industries, segments, customer types, features ───────────────────────────────────────────────────────────────────

test('SW11 industries, segments and customer types offer only what they do', () => {
    const ind = open('IndustriesDetail', { industries: [{ k: 'Retail', subs: ['Shops'] }] });
    press(ind.s, '⋯');
    for (const w of ['Stop suggesting', 'Accounts that have it keep it', 'none is required']) says(ind, w);
    for (const ghost of ['Merge into another', 'Reassign accounts', 'Re-run auto-tagging', 'Removes tag from all accounts', 'required on every Account', 'Name, description, color', 'These are examples']) never(ind, ghost);
    for (const industries of [undefined, []]) says(open('IndustriesDetail', { industries }), 'These are examples until you save a list of your own; until then an account is offered the app’s own list.');
    assert.ok(!read('src/Tabs/settings/quoting/QuoteTemplatesDetail.jsx').includes('brand locked'), 'REGRESSION: a typed status beside a working Edit brand');
    const seg = open('AccountSegmentsDetail', { accountSegmentTiers: [{ tier: 'SMB', range: '$1M' }] }, { accounts: [{ id: 'a', orgId: 'org_a', accountSegment: 'SMB' }] });
    says(seg, '1 of 1 account assigned');
    says(seg, 'nothing in the app reads them');
    press(seg.s, '⋯');
    says(seg, 'Accounts keep the name they hold');
    for (const ghost of ['Auto-classification', 'Annual revenue', 'Where this is used', 'auto-classification', 'drives auto-assignment']) never(seg, ghost);
    const types = open('CustomerTypesDetail', {});
    says(types, 'These are examples until you save a list of your own.');
    never(types, 'drives auto-assignment');
    never(open('CustomerTypesDetail', { customerTypeTiers: [{ tier: 'Gold' }] }), 'These are examples');
    const f = open('FeaturesDetail', {});
    never(f, 'accounts and opportunities to territories');
    says(f, 'No page adds those rules yet. Deals are not changed.');
});

test('SW12 the cards on the Settings page: the library\'s and the benchmarks\' defaults said, one source counted as one', () => {
    const detail = (id, settings) => cardStateOf({ id, status: 'ok', statusDetail: 'STATIC' }, settings).statusDetail;
    for (const painPoints of [undefined, [], ['  ']]) assert.equal(detail('pain-points', { painPoints }), 'App defaults', JSON.stringify(painPoints));
    assert.equal(detail('pain-points', { painPoints: [{ cat: 'Cost', items: ['A', 'B'] }] }), '2 pain points');
    assert.equal(detail('lead-conv-benchmarks', {}), 'App defaults');
});

// ── The SPIFF claims' filter ─────────────────────────────────────────────────────────────────────────────────────────

test('SW13 the claims filter is the Sales Manager\'s own: a take of the latest settings keeps it, another org starts at pending', () => {
    const claim = (id, status) => ({ id, orgId: 'org_a', repId: 'usr_r', repName: 'Rae Rep', spiffName: `S-${status}`, opportunityName: 'D', amount: 5, spiffType: 'flat', status, claimedAt: '2026-12-01T00:00:00Z' });
    const st = open('SalesManagerTab', {}, { spiffClaims: ['pending', 'approved', 'rejected', 'paid'].map((x, i) => claim(`c${i}`, x)) }), { s } = st;
    const shown = () => ['pending', 'approved', 'rejected', 'paid'].filter((x) => s.text().includes(`S-${x}`));
    assert.deepEqual(shown(), ['pending']);
    press(s, 'Approved');
    assert.deepEqual(shown(), ['approved']);
    assert.ok(!('_spiffClaimFilter' in st.settings), 'REGRESSION: a screen filter written on the app\'s settings');
    st.setSettings({ users: [ADA, RAE], teams: [], territories: [], fiscalYearStart: '1', revs: {} }); s.settle();
    assert.deepEqual(shown(), ['approved'], 'REGRESSION: the latest settings taken put the list back to pending');
    press(s, 'All');
    assert.equal(shown().length, 4);
    st.with({ activeOrgId: 'org_b' });
    st.with({ activeOrgId: 'org_a' });
    assert.deepEqual(shown(), ['pending'], 'another org\'s list opens on what waits');
});

test('SW14 the document link picker names its kinds as English does', () => {
    const st = open('LinkPicker', {}, { showDocLinkPicker: true, setShowDocLinkPicker: noop, setDocLinkPickerContext: noop, linkDocument: noop, unlinkDocument: noop, docLinkPickerContext: { mode: 'select', currentLinks: [], onApply: noop },
        opportunities: [deal('d1', '', { opportunityName: 'Renewal' })], visibleAllPipelines: [deal('d1', '', { opportunityName: 'Renewal' })] });
    for (const w of ['Opportunities', 'Activities', 'Accounts']) says(st, w);
    assert.equal(st.s.text().split('Opportunities').length - 1, 2, `REGRESSION: its button and the heading over its rows: ${st.s.text()}`);
    for (const ghost of ['Opportunitys', 'Activitys']) never(st, ghost);
});

test('the suites: this file is graded by the harness', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/settings-words.test.mjs'), 'SUITES runs this file');
});

// tests/report-saves.test.mjs — the report library's saves, drawn and run (state §0.362).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const require = createRequire(import.meta.url);
const ORG = 'org_sv_a', ME = 'clerk_sv_me', OTHER = 'clerk_sv_other';
const ADA = { id: 'usr_sv_ada', name: 'Ada Admin', userType: 'Admin', active: true };

// The tab whole. Its own state starts from globalThis.__sv (the one change made); every button it draws is kept with its
// press, so a press is run and what it sends is read.
const STARTS = [
    ["const [savedReportsList, setSavedReportsList] = useState([]);", 'useState([])', 'list'],
    ["const [activeTemplate, setActiveTemplate] = React.useState(null);", 'React.useState(null)', 'template'],
    ["const [showCreateReport, setShowCreateReport] = React.useState(false);", 'React.useState(false)', 'create'],
    ["const [createMode, setCreateMode] = React.useState('picker');", "React.useState('picker')", 'mode'],
    ["const [saveState, setSaveState] = React.useState('idle');", "React.useState('idle')", 'save'],
    ["const [saveAt, setSaveAt] = React.useState(null);", 'React.useState(null)', 'at'],
    ["const [savedShown, setSavedShown] = React.useState(null);", 'React.useState(null)', 'shown'],
    ["const [saveReportState, setSaveReportState] = React.useState('idle');", "React.useState('idle')", 'history'],
    ["const [saveReportAt, setSaveReportAt] = React.useState(null);", 'React.useState(null)', 'historyAt'],
    ["const [historySubTab, setHistorySubTab] = React.useState('account');", "React.useState('account')", 'sub'],
    ["const [selectedOppId,     setSelectedOppId]     = React.useState('');", "React.useState('')", 'opp'],
    ["const [selectedAccountId, setSelectedAccountId] = React.useState('');", "React.useState('')", 'account'],
    ["const [selectedContactId, setSelectedContactId] = React.useState('');", "React.useState('')", 'contact'],
];
let tab = null;
const pressed = [];   // every button drawn: its words, its press
const React = require('react');
const wordsOf = (c) => (Array.isArray(c) ? c.map(wordsOf).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
const REACT = { ...React, createElement: (type, props, ...kids) => { if (type === 'button') pressed.push({ words: wordsOf(kids).trim(), press: props?.onClick }); return React.createElement(type, props, ...kids); } };
const built = () => {
    if (tab) return tab;
    let contents = read('src/Tabs/ReportsTab.jsx');
    for (const [line, init, k] of STARTS) {
        assert.equal(contents.split(line).length, 2, line);
        contents = contents.replace(line, line.replace(init, init.replace(/useState\((.*)\)$/, (_, d) => `useState(globalThis.__sv.${k} ?? ${d})`)));
    }
    const out = buildSync({ stdin: { contents: `${contents}\nexport { AppProvider } from '../AppContext.jsx';`, resolveDir: fileURLToPath(new URL('src/Tabs/', ROOT)), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    const clerk = { useAuth: () => ({ getToken: async () => '', isSignedIn: true, userId: ME }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? clerk : id === 'react' ? REACT : require(id)), m, m.exports);
    return (tab = m.exports);
};
const draw = (start, { subTab = 'custom', role = 'Admin', over = {} } = {}) => {
    const { default: ReportsTab, AppProvider } = built();
    const ctx = { settings: { users: [ADA], teams: [], territories: [], fiscalYearStart: '1' }, opportunities: [], visibleAllPipelines: [], accounts: [], contacts: [], tasks: [], activities: [], leads: [],
        currentUser: ADA.name, userRole: role, getQuarter: () => 'Q1', getQuarterLabel: () => 'Q1', getStageColor: () => '#000', exportToCSV: () => {}, visibleAccounts: [], visibleContacts: [], visibleTasks: [],
        isMobile: false, setViewingAccount: () => {}, showConfirm: () => {}, myProfileHere: null, myIdHere: ADA.id, loads: {}, activeOrgId: ORG, settingsOrgId: ORG, ...over };
    const was = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => (k === 'tab:reports:subTab' ? subTab : null), setItem: () => {}, removeItem: () => {} };
    globalThis.__sv = start;
    pressed.length = 0;
    try { return renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(ReportsTab))); }
    finally { delete globalThis.__sv; if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
};
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const buttons = (html) => [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map((m) => ({ words: m[2], off: /\sdisabled=""/.test(m[1]) }));
const saveButton = (html) => { const b = buttons(html).filter((x) => /^(\+ Save as my report|Saving…|✓ Saved|Error — retry|✓ Save to library|Save as report)$/.test(x.words)); assert.equal(b.length, 1, JSON.stringify(b)); return b[0]; };

const IDLE = { template: '+ Save as my report', builder: '✓ Save to library' };

// The builder's place and draft as the tab reads them, and what each says of a save pressed at `at` over `shown`.
const PLACED = ['showCreateReport', 'createMode', 'activeTemplate', 'editingReportId', 'builderName', 'builderSource', 'builderDims', 'builderMetrics', 'builderChart', 'builderPeriod', 'builderFrom', 'builderTo', 'builderWhere', 'saveState', 'saveAt', 'savedShown', 'React'];
const placed = (o = {}) => {
    const src = read('src/Tabs/ReportsTab.jsx');
    const from = src.indexOf('    const savePlace = showCreateReport'), to = src.indexOf('    // Save report handler', from);
    assert.ok(from > 0 && to > from);
    const v = { showCreateReport: true, createMode: 'blank', activeTemplate: null, editingReportId: null, builderName: 'Untitled report', builderSource: 'Opportunities',
        builderDims: [{ id: 'owner', label: 'Owner', kind: 'dim' }, { id: 'stage', label: 'Stage', kind: 'dim' }], builderMetrics: [{ id: 'arr', label: 'Revenue', kind: 'metric' }], builderChart: 'stacked',
        builderPeriod: 'all', builderFrom: '', builderTo: '', builderWhere: [], saveState: 'idle', saveAt: null, savedShown: null, React: { useRef: (x) => ({ current: x }) }, ...o };
    return new Function(...PLACED, src.slice(from, to) + '\nreturn { savePlace, saveShown, savingHere, savedHere, refusalHere };')(...PLACED.map((k) => v[k]));
};

test('a save\'s "Saving…" and "✓ Saved" are drawn on the screen whose Save was pressed alone; every other screen\'s Save waits under its own words — RENDERED', () => {
    for (const t of ['t1', 't2', 't3', 't4', 't5', 't6']) {
        const other = t === 't3' ? 't1' : 't3';
        const at = (save, where) => saveButton(draw({ template: t, save, at: where, shown: where }));
        assert.deepEqual(at('idle', null), { words: IDLE.template, off: false });
        assert.deepEqual(at('saving', t), { words: 'Saving…', off: true });
        assert.deepEqual(at('saving', other), { words: IDLE.template, off: true }, `REGRESSION: ${t} says Saving… for ${other}'s save`);
        assert.deepEqual(at('saved', t), { words: '✓ Saved', off: false });
        assert.deepEqual(at('saved', other), { words: IDLE.template, off: false }, `REGRESSION: ${t} says ✓ Saved for ${other}'s save`);
        assert.deepEqual(at('error', t).words, 'Error — retry');
        assert.deepEqual(at('error', other).words, IDLE.template);
    }
    const builder = (save, where) => draw({ create: true, mode: 'blank', save, at: where, shown: where === 'create:blank' ? placed().saveShown : where });
    assert.deepEqual(saveButton(builder('saving', 't3')), { words: IDLE.builder, off: true });
    assert.deepEqual(saveButton(builder('saving', 'create:blank')), { words: 'Saving…', off: true });
    assert.ok(!textOf(builder('saved', 't3')).includes('✓ Saved to library') && textOf(builder('saved', 'create:blank')).includes('✓ Saved to library'));
});

const REPORTS = [
    { id: 'r1', name: 'Mine alone', ownerId: ME, isShared: false }, { id: 'r2', name: 'Mine shared', ownerId: ME, isShared: true },
    { id: 'r3', name: 'Theirs shared', ownerId: OTHER, ownerName: 'Ollie Other', isShared: true }, { id: 'r4', name: 'Theirs private', ownerId: OTHER, ownerName: 'Ollie Other', isShared: false },
    { id: 'r5', name: 'Nobody private', ownerId: null, isShared: false },
].map((r) => ({ source: 'Opportunities', dims: [], metrics: [], config: null, ...r }));
const HEADS = ['Your reports', 'Shared with you', "Other members' reports", 'Start from a template'];
const under = (t) => { const at = HEADS.map((h) => [h, t.indexOf(h)]).filter(([, i]) => i >= 0); return Object.fromEntries(at.map(([h, i], k) => [h, t.slice(i, at[k + 1]?.[1])])); };

test('an Admin\'s library: what a member shared under "Shared with you", the rest of the org\'s under "Other members\' reports", each counted alone; a member sent only shared ones has no such section — RENDERED', () => {
    const s = under(textOf(draw({ list: REPORTS })));
    const named = (h) => REPORTS.map((r) => r.name).filter((n) => s[h].includes(n));
    assert.deepEqual(named('Your reports'), ['Mine alone', 'Mine shared']);
    assert.deepEqual(named('Shared with you'), ['Theirs shared'], 'REGRESSION: a member\'s private report said to be shared');
    assert.deepEqual(named("Other members' reports"), ['Theirs private', 'Nobody private']);
    assert.ok(s['Shared with you'].includes('1 report ') && s["Other members' reports"].includes('2 reports'));
    const rep = under(textOf(draw({ list: REPORTS.slice(0, 3) }, { role: 'User' })));
    assert.ok(rep['Shared with you'] && !rep["Other members' reports"]);
});

// Presses the one button of those words; what it sent.
const sentBy = async (words) => {
    const b = pressed.filter((x) => x.words === words);
    assert.equal(b.length, 1, words + ': ' + b.length);
    const sent = [], was = [globalThis.window, globalThis.fetch];
    globalThis.window = {};
    globalThis.fetch = async (url, o) => { sent.push([o.method, url, JSON.parse(o.body)]); return { ok: true, status: 201, json: async () => ({}) }; };
    try { await b[0].press({ stopPropagation() {} }); for (let i = 0; i < 20 && !sent.length; i++) await new Promise(setImmediate); }
    finally { [globalThis.window, globalThis.fetch] = was; if (was[0] === undefined) delete globalThis.window; }
    assert.equal(sent.length, 1);
    return sent[0][2];
};

test('a Duplicate sends the report\'s period and row filters with it, under its own name and id — RUN', async () => {
    const filters = { period: 'Q2', from: '', to: '', where: [{ id: 'status', op: 'eq', value: 'open' }] };
    draw({ list: [{ ...REPORTS[2], filters }], create: true, mode: 'duplicate' });
    const body = await sentBy('Duplicate →');
    assert.deepEqual([body.name, body.filters, body.id === 'r3'], ['Theirs shared (copy)', filters, false], 'REGRESSION: the copy counts every row the original left out');
});

// The records a history is of, each with one of the same name beside it (state §0.363).
const ACCS = [{ id: 'acc_1', orgId: ORG, ownerId: ADA.id, name: 'Acme' }, { id: 'acc_2', orgId: ORG, ownerId: ADA.id, name: 'Acme' }];
const CONS = [{ id: 'con_1', orgId: ORG, ownerId: ADA.id, firstName: 'Lee', lastName: 'Ng' }, { id: 'con_2', orgId: ORG, ownerId: ADA.id, firstName: 'Lee', lastName: 'Ng' }];
const DEALS = [{ id: 'o1', orgId: ORG, ownerId: ADA.id, opportunityName: 'Roof', account: 'Acme', stage: 'Proposal' }, { id: 'o2', orgId: ORG, ownerId: ADA.id, opportunityName: 'Roof', account: 'Beta', stage: 'Proposal' }];
const HISTORY = { subTab: 'history', over: { opportunities: DEALS, visibleAllPipelines: DEALS, accounts: ACCS, contacts: CONS } };
const PICKED = { account: 'acc_1', contact: 'con_1', opp: 'o1' };

test('"Save as report" saves the one record\'s own logs: the Activity source, by month and type, all time, filtered to its id; with nothing picked there is nothing to save — RUN', async () => {
    // Each shares its name with another: the report's name and description say which, the filter holds the name alone.
    for (const [sub, what, where, apart] of [['account', 'Account', { id: 'account', op: 'eq', value: 'acc_1', name: 'Acme' }, '1 of 2 of this name'], ['contact', 'Contact', { id: 'contact', op: 'eq', value: 'con_1', name: 'Lee Ng' }, '1 of 2 of this name'],
        ['opportunity', 'Opportunity', { id: 'deal', op: 'eq', value: 'o1', name: 'Roof' }, 'Acme · Proposal']]) {
        assert.deepEqual(saveButton(draw({ sub }, HISTORY)), { words: 'Save as report', off: true }, `REGRESSION: a ${sub} history of no record saved`);
        assert.equal(saveButton(draw({ sub, ...PICKED }, HISTORY)).off, false);
        const { id, ...body } = await sentBy('Save as report');
        assert.match(id, /^rpt_/);
        assert.deepEqual(body, { name: `${what} history — ${where.name} (${apart})`, source: 'Activity', dims: [{ id: 'date', label: 'Date', kind: 'dim' }, { id: 'type', label: 'Type', kind: 'dim' }], metrics: [{ id: 'activities', label: '# of activities', kind: 'metric' }],
            chartType: 'table', description: `Calls, emails, meetings, notes and anything else logged with ${where.name} (${apart}), by month and type. ${sub === 'opportunity' ? 'Its tasks are' : 'Its tasks and deals are'} not in it.`, filters: { period: 'all', from: '', to: '', where: [where] } }, `REGRESSION: a ${sub}'s history saved as the whole org's`);
    }
    draw({ sub: 'contact', contact: 'con_mail' }, { ...HISTORY, over: { ...HISTORY.over, contacts: [{ id: 'con_mail', orgId: ORG, ownerId: ADA.id, email: 'lee@acme.test' }] } });
    assert.equal((await sentBy('Save as report')).name, 'Contact history — lee@acme.test', 'a contact with no name, by what the picker calls them');
});

test('its words are that record\'s history alone: never another sub-tab\'s, nor another record\'s of the same name — RENDERED', () => {
    const word = (history, historyAt, sub = 'opportunity', more = {}) => saveButton(draw({ sub, ...PICKED, ...more, history, historyAt }, HISTORY));
    assert.deepEqual(word('saving', 'Opportunity\no1'), { words: 'Saving…', off: true });
    assert.deepEqual(word('saving', 'Account\nacc_1'), { words: 'Save as report', off: true });
    for (const [sub, at] of [['account', 'Account\nacc_1'], ['contact', 'Contact\ncon_1']]) assert.deepEqual(word('saving', at, sub), { words: 'Saving…', off: true }, `REGRESSION: a ${sub} history pressed twice is stored twice`);
    assert.equal(word('saved', 'Opportunity\no1').words, '✓ Saved');
    assert.equal(word('saved', 'Opportunity\no1', 'contact').words, 'Save as report', 'REGRESSION: a contact\'s button says the deal\'s history is saved');
    assert.equal(word('error', 'Opportunity\no1', 'contact').words, 'Save as report');
    for (const [sub, what, k, one, two] of [['account', 'Account', 'account', 'acc_1', 'acc_2'], ['contact', 'Contact', 'contact', 'con_1', 'con_2'], ['opportunity', 'Opportunity', 'opp', 'o1', 'o2']]) {
        assert.equal(word('saved', `${what}\n${one}`, sub).words, '✓ Saved');
        assert.equal(word('saved', `${what}\n${one}`, sub, { [k]: two }).words, 'Save as report', `REGRESSION: the other ${sub} of the name says ✓ Saved`);
    }
});

test('what a screen shows is its whole draft: any part of the builder changed, or another screen, is not what the save was pressed on — RUN', () => {
    const shown = (o) => placed(o).saveShown;
    assert.equal(shown({ builderDims: [], builderWhere: [] }), shown({ builderDims: [], builderWhere: [] }));
    for (const o of [{ createMode: 'picker' }, { showCreateReport: false }, { editingReportId: 'r1' }, { builderName: 'b' }, { builderSource: 'Accounts' }, { builderDims: [{ id: 'x' }] }, { builderMetrics: [{ id: 'x' }] },
        { builderChart: 'line' }, { builderPeriod: 'Q1' }, { builderFrom: '2026-01-01' }, { builderTo: '2026-01-01' }, { builderWhere: [{ id: 'x' }] }]) assert.notEqual(shown(o), shown({}), JSON.stringify(o));
    assert.equal(shown({ showCreateReport: false, activeTemplate: 't1', builderName: 'b' }), 't1');
});

test('the builder says a save\'s words only over what was saved: never over another report, one typed on since the press, or an old copy opened again — RUN', () => {
    const A = { editingReportId: 'r1', builderName: 'A edited' };
    const pressed = placed(A);
    const now = (saveState, o) => { const p = placed({ ...A, ...o, saveState, saveAt: pressed.savePlace, savedShown: pressed.saveShown }); return [p.savingHere, p.savedHere, p.refusalHere]; };
    assert.deepEqual([now('saving', {}), now('saved', {}), now('error', {})], [[true, false, false], [false, true, false], [false, false, true]]);
    const B = { editingReportId: 'r2', builderName: 'B' };
    for (const s of ['saving', 'saved', 'error']) assert.deepEqual(now(s, B), [false, false, false], `REGRESSION: ${s} of A said over B`);
    for (const o of [{ builderName: 'A, typed on' }, { builderName: 'A' }, { builderWhere: [{ id: 'x' }] }]) assert.deepEqual(now('saved', o), [false, false, false], 'REGRESSION: "Saved" over a draft that was not');
    assert.deepEqual([now('saving', { builderName: 'A, typed on' }), now('error', { builderName: 'A, typed on' })], [[true, false, false], [false, false, true]], 'its own save is still said while typed on');
});

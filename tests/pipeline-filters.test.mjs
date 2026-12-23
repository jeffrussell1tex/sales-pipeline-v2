// Pipeline's filters by owner id (state §0.355, B5 of the rep-deals rule; docs/design/rep-deals/DESIGN.md B5; Jeff, 14 Dec:
// "Owners of deals", "Match nothing, say so", "Open as it is, Reset to All", "Hold it in the ledger"). THE GUARD:
//   - the Rep box offers members by id — every active rep and every member who owns a deal here, whatever their role —
//     never a name off a deal; "Me" is whoever looks, by their id here, matching nothing while they are not known;
//   - a saved view's rep held by name (views saved before B5) is the one member of exactly that name, else held: drawn as
//     itself, disabled, matching no deal, its chip greyed and the board saying so;
//   - the Territory filter is the territory's members (its list, else the profile's name) by id; Mine is the rule;
//   - the Rep box opens on the filter as it stands (none is All reps, every role); Reset is All reps;
//   - a deal's rep is drawn by its owner id (Q4) in the list and on the phone card, and written plain in the export.
// PF1 the rule (src/utils/repFilter.js); PF2 the board and PF3 the filter panel, RENDERED; PF4 the wiring; PF5 in SUITES.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ME, ALL, HELD, SHARED, repChoices, repEntryOf, repEntriesOf, savedRepOf, viewFiltersOf, repIdsOf, repDraftOf, heldRepWords, heldRepOfView, territoriesKnownOf, territoryIdsOf, heldTerritoryWords, repFilterNote } from '../src/utils/repFilter.js';
import { inMembers } from '../src/utils/recordOwner.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const require = createRequire(import.meta.url);
const ORG = 'org_pf_a';

// The team: Karen renamed since her deals were saved (they carry "Karen Smith"); Ada an Admin who owns a deal; Mo a
// Manager who owns one, Max one who owns none; Ivy a deactivated rep with none, Gus a deactivated rep who owns one;
// two members who share a name (named before §0.196, which refuses a second).
const KAREN = { id: 'usr_pf_karen', name: 'Karen Russell', userType: 'User', role: 'User', active: true, territory: 'East' };
const ADA = { id: 'usr_pf_ada', name: 'Ada Admin', userType: 'Admin', role: 'Admin', active: true };
const DANA = { id: 'usr_pf_dana', name: 'Dana Rep', userType: 'User', role: 'User', active: true, territory: 'West' };
const MO = { id: 'usr_pf_mo', name: 'Mo Manager', userType: 'Manager', role: 'Manager', active: true };
const MAX = { id: 'usr_pf_max', name: 'Max Manager', userType: 'Manager', role: 'Manager', active: true };
const IVY = { id: 'usr_pf_ivy', name: 'Ivy Inactive', userType: 'User', role: 'User', active: false };
const GUS = { id: 'usr_pf_gus', name: 'Gus Gone', userType: 'User', role: 'User', active: false };
const TWIN1 = { id: 'usr_pf_twin1', name: 'Sam Twin', userType: 'User', role: 'User', active: true, email: ' sam1@pf.test ' };
const TWIN2 = { id: 'usr_pf_twin2', name: 'Sam Twin', userType: 'User', role: 'User', active: true };
const USERS = [KAREN, ADA, DANA, MO, MAX, IVY, GUS, TWIN1, TWIN2];
const TERRITORIES = [{ id: 'terr_1', name: 'Listed North', repIds: [DANA.id] }, { id: 'terr_2', name: ' Empty South ', repIds: [] }];
const deal = (id, ownerId, salesRep, more = {}) => ({ id, orgId: ORG, ownerId, salesRep, opportunityName: id, account: 'Acme', stage: 'Proposal', arr: '1000', pipelineId: 'p1', ...more });
const DEALS = [
    deal('Karens Renamed Deal', KAREN.id, 'Karen Smith'),
    deal('Adas Own Deal', ADA.id, 'Ada Admin'),
    deal('Mos Deal', MO.id, 'Mo Manager'),
    deal('Gus Deal', GUS.id, 'Gus Gone'),
    deal('Nobodys Deal', null, 'Nobody TEST3b'),
    deal('Formers Deal', 'usr_pf_removed', 'Rita Removed'),
    deal('Bare Deal', null, null),
    deal('Other Org Deal', MAX.id, 'Max Manager', { orgId: 'org_pf_b' }),
    deal('Adas Other Org Deal', ADA.id, 'Ada Admin', { orgId: 'org_pf_b' }),   // the viewer's id, another org: never Mine
    deal('Other Org Open Deal', null, null, { orgId: 'org_pf_b' }),            // another org's open pool: never Mine
];

test('PF1 the rule: the choices by id, an entry read, Me by id, a held name matching no one, the words', () => {
    const labels = (cs) => cs.map((c) => c.label);
    const cs = repChoices(USERS, DEALS, { me: ADA.id, orgId: ORG });
    assert.deepEqual(labels(cs), ['Dana Rep', 'Gus Gone', 'Karen Russell', 'Mo Manager', 'Sam Twin (sam1@pf.test)', 'Sam Twin (member 2 of 2 of this name)'],
        'active reps, and every member who owns a deal here whatever their role (Mo, a Manager; Gus, deactivated) — not Max (a Manager with none here; another org\'s deal is not his here), not Ivy (deactivated, none), not the viewer (Me), never a name off a deal (Nobody TEST3b, Rita Removed)');
    assert.ok(cs.every((c) => c.value.startsWith('usr_')), 'each choice is an app id');
    assert.equal(new Set(labels(cs)).size, cs.length, 'REGRESSION (§0.355 review): two members of one name drawn as two choices that read alike — told apart by email, else their place');
    assert.deepEqual(labels(repChoices([TWIN1, { ...TWIN2, email: 'sam2@pf.test' }], [])), ['Sam Twin (sam1@pf.test)', 'Sam Twin (sam2@pf.test)']);
    assert.deepEqual(labels(repChoices([{ ...TWIN1, email: '' }, TWIN2, { ...TWIN2, id: 'usr_pf_twin3' }], [])), ['Sam Twin (member 1 of 3 of this name)', 'Sam Twin (member 2 of 3 of this name)', 'Sam Twin (member 3 of 3 of this name)']);
    assert.deepEqual(Object.keys(cs[0]).sort(), ['label', 'value'], 'a choice holds its id and its words alone');
    assert.deepEqual(labels(repChoices(USERS, DEALS, { me: KAREN.id, orgId: ORG })).includes('Ada Admin'), true, 'an Admin who owns a deal is a choice for another viewer');
    assert.deepEqual(labels(repChoices(USERS, [], { me: null })), ['Dana Rep', 'Karen Russell', 'Sam Twin (sam1@pf.test)', 'Sam Twin (member 2 of 2 of this name)'], 'no deals: the active reps; no viewer known: none left out');
    assert.deepEqual(repChoices(undefined, undefined), []);
    assert.deepEqual(labels(repChoices(USERS, DEALS, { me: ADA.id })), ['Dana Rep', 'Karen Russell', 'Sam Twin (sam1@pf.test)', 'Sam Twin (member 2 of 2 of this name)'], 'no org known: no deal counts — the active reps alone (the rule fails closed)');
    // an entry read
    assert.equal(repEntryOf(ME, USERS), ME);
    assert.equal(repEntryOf(KAREN.id, USERS), KAREN.id);
    assert.equal(repEntryOf('usr_pf_removed', USERS), 'usr_pf_removed', 'an id stands, its member or not');
    assert.equal(repEntryOf('Karen Russell', USERS), KAREN.id, 'an old view\'s name: the one member of exactly that name');
    assert.equal(repEntryOf('  Dana Rep ', USERS), DANA.id, 'trimmed');
    assert.equal(repEntryOf('karen russell', USERS), HELD + 'karen russell', 'exactly: case counts');
    assert.equal(repEntryOf('Karen Smith', USERS), HELD + 'Karen Smith', 'her old name is no member\'s now: held');
    assert.equal(repEntryOf('Sam Twin', USERS), SHARED + 'Sam Twin', 'two members of the name: held');
    assert.equal(repEntryOf(HELD + 'Karen Smith', USERS), HELD + 'Karen Smith', 'a held entry stands');
    for (const blank of [null, undefined, '', '   ', HELD, HELD + '  ', 7, {}]) assert.equal(repEntryOf(blank, USERS), null, `nothing: ${JSON.stringify(blank)}`);
    assert.deepEqual(repEntriesOf([null], USERS), [], 'a saved [null] reads as no filter');
    assert.deepEqual(repEntriesOf('Karen Russell', USERS), [], 'not a list: nothing');
    assert.deepEqual(repEntriesOf(['Ada Admin'], USERS), [ADA.id], 'the viewer\'s own old name resolves to them');
    assert.equal(savedRepOf(HELD + 'Karen Smith'), 'Karen Smith', 'a held entry is saved as its name, read again when applied');
    assert.equal(savedRepOf(SHARED + 'Sam Twin'), 'Sam Twin');
    assert.equal(savedRepOf(ME), ME); assert.equal(savedRepOf(KAREN.id), KAREN.id);
    // the members picked
    assert.deepEqual([...repIdsOf([ME], ADA.id)], [ADA.id], 'Me is the viewer by id');
    assert.deepEqual([...repIdsOf([ME], null)], [], 'Me while the viewer is not known: no one — never a null id');
    assert.deepEqual([...repIdsOf([HELD + 'Karen Smith'], ADA.id)], [], 'a held entry picks no one');
    assert.deepEqual([...repIdsOf([KAREN.id], null)], [KAREN.id]);
    const unowned = deal('x', null, 'Ada Admin');
    assert.equal(inMembers(unowned, repIdsOf([ME], null), { orgId: ORG }), false, 'REGRESSION (null === null): Me with no viewer holds no unassigned deal');
    assert.equal(inMembers(DEALS[0], repIdsOf([KAREN.id], ADA.id), { orgId: ORG }), true, 'Karen\'s deal under her old name, by id');
    assert.equal(inMembers(deal('y', KAREN.id, 'K', { orgId: 'org_pf_b' }), repIdsOf([KAREN.id], ADA.id), { orgId: ORG }), false, 'never another org\'s');
    // the box's value
    assert.equal(repDraftOf([], ADA.id), ALL, 'no filter reads All reps — every role (Jeff: "Open as it is")');
    assert.equal(repDraftOf(undefined, null), ALL);
    assert.equal(repDraftOf([ME], ADA.id), ME); assert.equal(repDraftOf([ME], null), ME);
    assert.equal(repDraftOf([ADA.id], ADA.id), ME, 'the viewer\'s own id reads Me');
    assert.equal(repDraftOf([KAREN.id], ADA.id), KAREN.id);
    assert.equal(repDraftOf([ADA.id], null), ADA.id, 'no viewer known: an id is itself');
    // the held words
    assert.equal(heldRepWords(KAREN.id, cs, USERS), null, 'a choice: not held');
    assert.equal(heldRepWords(ME, cs, USERS), null); assert.equal(heldRepWords(ALL, cs, USERS), null); assert.equal(heldRepWords('', cs, USERS), null);
    assert.equal(heldRepWords(HELD + 'Karen Smith', cs, USERS), 'Karen Smith (not a member)');
    assert.equal(heldRepWords(SHARED + 'Sam Twin', cs, USERS), 'Sam Twin (more than one member has this name)');
    assert.equal(heldRepWords(IVY.id, cs, USERS), 'Ivy Inactive', 'a member off the choices: their current name');
    assert.equal(heldRepWords('usr_pf_removed', cs, USERS), 'A former member', 'an id no member holds, in Q4\'s words');
    assert.equal(heldRepOfView(['Karen Smith'], USERS), 'Karen Smith (not a member)');
    assert.equal(heldRepOfView(['Karen Russell'], USERS), null, 'a view whose name is one member\'s is not held');
    assert.equal(heldRepOfView(undefined, USERS), null);
    // a saved view applied: a held rep matches no deal, the view's other filters stand (Jeff: "Match nothing, say so")
    assert.deepEqual(viewFiltersOf({ preset: 'stalled', quarter: ['Q4'], stage: ['Proposal'], rep: ['Karen Smith'], territory: ['East'] }, USERS),
        { preset: 'stalled', quarter: ['Q4'], stage: ['Proposal'], rep: [HELD + 'Karen Smith'], territory: ['East'] });
    assert.deepEqual(viewFiltersOf({ rep: ['Karen Russell', null] }, USERS), { preset: null, quarter: [], stage: [], rep: [KAREN.id], territory: [] });
    assert.deepEqual(viewFiltersOf(undefined, USERS), { preset: null, quarter: [], stage: [], rep: [], territory: [] });
    // the territories: the saved list's (trimmed) and every one a member stands in — a list first, else the profile
    assert.deepEqual(territoriesKnownOf(USERS, TERRITORIES), ['East', 'Empty South', 'Listed North'], 'Dana stands in her list\'s, not her profile\'s "West"');
    assert.deepEqual(territoriesKnownOf(undefined, undefined), []);
    assert.deepEqual([...territoryIdsOf(['Listed North'], USERS, TERRITORIES)], [DANA.id], 'a territory\'s list');
    assert.deepEqual([...territoryIdsOf(['East'], USERS, TERRITORIES)], [KAREN.id], 'else the profile\'s name');
    assert.deepEqual([...territoryIdsOf(['West'], USERS, TERRITORIES)], [], 'REGRESSION: Dana by her profile\'s name while a list holds her');
    assert.deepEqual([...territoryIdsOf(['Empty South'], USERS, TERRITORIES)], [], 'a territory no member stands in picks no one');
    assert.deepEqual([...territoryIdsOf(['East', 'Listed North'], USERS, TERRITORIES)].sort(), [DANA.id, KAREN.id].sort());
    const known = territoriesKnownOf(USERS, TERRITORIES);
    assert.equal(heldTerritoryWords('East', ['East'], known), null, 'an option: not held');
    assert.equal(heldTerritoryWords(ALL, [], known), null); assert.equal(heldTerritoryWords('', [], known), null);
    assert.equal(heldTerritoryWords('East', [], known), 'East', 'the org has it — a Sales Rep\'s box offers none: drawn as itself');
    assert.deepEqual(viewFiltersOf({ territory: [' East ', '', null, 7] }, USERS).territory, ['East'], 'a view\'s territory applied trimmed — the box\'s option, never a second copy of it');
    assert.deepEqual(viewFiltersOf({ territory: 'East' }, USERS).territory, [], 'not a list: none');
    assert.deepEqual(territoriesKnownOf([], ['  Plain West ', { name: 'Object East' }, '', null]), ['Object East', 'Plain West'], 'a plain-string entry is its own name, as the other screens read it');
    assert.equal(heldTerritoryWords('Plain West', [], territoriesKnownOf([], ['Plain West'])), 'Plain West', 'REGRESSION (§0.355 review): a plain-string territory said to be off the list');
    assert.equal(heldTerritoryWords('Old West', ['East'], known), 'Old West (not in your territories)', 'one the org no longer has: said');
    // the board's note
    assert.match(repFilterNote([HELD + 'Karen Smith'], { me: ADA.id, users: USERS }), /^No member is named "Karen Smith", so this filter's Rep matches no deal/);
    assert.match(repFilterNote([SHARED + 'Sam Twin'], { me: ADA.id, users: USERS }), /^More than one member is named "Sam Twin"/);
    assert.match(repFilterNote([ME], { me: null, users: USERS }), /no member record in this organization, so "Me" shows no deal/);
    assert.match(repFilterNote([], { me: null, users: USERS, mine: true }), /so Mine shows no deal/);
    assert.equal(repFilterNote([], { me: null, users: USERS, mine: true, slice: KAREN.id }), null, 'under a slice Mine gives way: nothing to say');
    // under the Viewing slice the board is the viewed rep's deals alone: a Rep filter naming anyone else matches none, said
    assert.equal(repFilterNote([ME], { me: ADA.id, users: USERS, slice: KAREN.id }), 'You are viewing Karen Russell\'s pipeline, so the Rep filter "Me" shows none of their deals — choose All reps, or Clear to see your own.');
    assert.equal(repFilterNote([DANA.id], { me: ADA.id, users: USERS, slice: KAREN.id, mine: true }), 'You are viewing Karen Russell\'s pipeline, so the Rep filter on Dana Rep shows none of their deals — choose All reps, or Clear and choose All to see Dana Rep\'s.',
        'REGRESSION (§0.355 review): under Mine, Clear alone shows none of Dana\'s');
    assert.equal(repFilterNote([DANA.id], { me: ADA.id, users: USERS, slice: KAREN.id }), 'You are viewing Karen Russell\'s pipeline, so the Rep filter on Dana Rep shows none of their deals — choose All reps, or Clear to see Dana Rep\'s.', 'under All, Clear does');
    assert.equal(repFilterNote([KAREN.id], { me: ADA.id, users: USERS, slice: KAREN.id }), null, 'the viewed rep: nothing to say');
    assert.equal(repFilterNote([ME], { me: KAREN.id, users: USERS, slice: KAREN.id }), null, 'Me, the viewed rep: nothing to say');
    assert.equal(repFilterNote([], { me: ADA.id, users: USERS, slice: KAREN.id }), null);
    // a viewer with no member record here: "All reps" is the Rep box's choice, "All" the Mine / All switch's
    assert.equal(repFilterNote([ME], { me: null, users: USERS }), 'You have no member record in this organization, so "Me" shows no deal — choose All reps to see every deal you can.');
    assert.equal(repFilterNote([ME], { me: null, users: USERS, mine: true }), 'You have no member record in this organization, so "Me" shows no deal — choose All reps, and All, to see every deal you can.');
    assert.equal(repFilterNote([ME], { me: null, users: USERS, mine: true, slice: KAREN.id }), 'You have no member record in this organization, so "Me" shows no deal — choose All reps to see Karen Russell\'s.');
    assert.equal(repFilterNote([], { me: null, users: USERS, mine: true }), 'You have no member record in this organization, so Mine shows no deal — choose All to see every deal you can.');
    assert.equal(repFilterNote(['usr_pf_removed'], { me: ADA.id, users: USERS, mine: true }), 'Mine shows your own deals and unassigned ones — choose All to see a former member\'s.', 'an id no member holds, in the box\'s words');
    assert.match(repFilterNote([ME], { me: ADA.id, users: USERS, slice: 'usr_pf_removed' }), /^You are viewing Unknown member's pipeline/);
    assert.equal(repFilterNote([KAREN.id], { me: ADA.id, users: USERS, mine: true }), 'Mine shows your own deals and unassigned ones — choose All to see Karen Russell\'s.');
    assert.equal(repFilterNote([KAREN.id], { me: ADA.id, users: USERS, mine: false }), null, 'under All: nothing to say');
    assert.equal(repFilterNote([ADA.id], { me: ADA.id, users: USERS, mine: true }), null, 'the viewer under Mine: nothing to say');
    assert.equal(repFilterNote([ME], { me: ADA.id, users: USERS, mine: true }), null);
    assert.equal(repFilterNote([], { me: ADA.id, users: USERS }), null);
});

// ── Rendered ──
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }) };
const bundle = (contents, resolveDir) => {
    const out = buildSync({ stdin: { contents, resolveDir, loader: 'jsx', sourcefile: 'pf-entry.jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return m.exports;
};
let mods = null;
const built = () => (mods ||= {
    ...bundle("export { default as PipelineTab } from './src/Tabs/PipelineTab.jsx'; export { AppProvider } from './src/AppContext.jsx';", fileURLToPath(ROOT)),
    // The filter panel is the tab file's own (module scope); the same source, its panel handed out too.
    FilterPanel: bundle(read('src/Tabs/PipelineTab.jsx') + '\nexport { FilterPanel };', fileURLToPath(new URL('src/Tabs/', ROOT))).FilterPanel,
});
const noop = () => {};
const ctxOf = ({ me = ADA, role = 'Admin', canSeeAll = true, deals = DEALS } = {}) => new Proxy({
    settings: { users: USERS, territories: TERRITORIES, fiscalYearStart: '' }, opportunities: deals, visibleOpportunities: deals, visibleAllPipelines: deals, activities: [],
    accounts: [], contacts: [], stages: ['Lead', 'Proposal', 'Closed Won', 'Closed Lost'], allPipelines: [{ id: 'p1', name: 'P' }], activePipeline: { id: 'p1', name: 'P' },
    loads: {}, activeOrgId: ORG, userRole: role, canSeeAll, isMobile: false, currentUser: me ? me.name : '', currentUserId: me ? me.id : null, myIdHere: me ? me.id : null,
    viewingRep: null, getStageColor: () => '#000000', getKpiColor: () => '#000000', dealScoreOf: () => null, getQuarter: () => 'Q4', getQuarterLabel: () => 'Q4',
}, { get(t, k) { if (k in t) return t[k]; if (typeof k === 'string' && /^(set|handle|show|load|add|export|soft|complete|fetch)/.test(k)) return noop; return undefined; } });
const withStore = (store, fn) => {
    const was = globalThis.localStorage, hadWindow = 'window' in globalThis;
    globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: noop, removeItem: noop };
    if (!hadWindow) globalThis.window = {};
    try { return fn(); } finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; if (!hadWindow) delete globalThis.window; }
};
const drawBoard = (ctx, store) => withStore(store, () => {
    const { AppProvider, PipelineTab } = built();
    return renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(PipelineTab)));
});
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const ALL_LIST = { 'tab:pipeline:scope': 'all', 'pipelineView': 'table' };

test('PF2 the board: each deal\'s rep by its owner id, in the list and on the phone card; a view\'s held rep greyed and said; Mine by the rule — RENDERED', () => {
    const html0 = drawBoard(ctxOf(), ALL_LIST);
    const t = text(html0);
    for (const [d, words] of [['Karens Renamed Deal', 'Karen Russell'], ['Nobodys Deal', 'Nobody TEST3b (not a member)'], ['Formers Deal', 'Rita Removed (former member)'], ['Bare Deal', 'Unassigned']]) {
        assert.ok(t.includes(d), d);
        const esc = words.replace(/[()]/g, (c) => '\\' + c);
        assert.match(html0, new RegExp(`<div title="${esc}"[^>]*>${esc}</div>`), `the list's Rep column draws ${words} (Q4), its whole words on hover`);
        assert.ok(t.includes(`· ${words}`), `the phone card draws ${words} (Q4)`);
    }
    assert.ok(!t.includes('Karen Smith'), 'REGRESSION (§0.355): a renamed rep\'s deal drawn under the name it was saved with');
    // a rep's phone card too (the list's Rep column is Admin and Manager only, as before)
    const rep = text(drawBoard(ctxOf({ me: KAREN, role: 'User', canSeeAll: false }), ALL_LIST));
    assert.ok(rep.includes('· Karen Russell') && rep.includes('· Unassigned'), 'every role\'s phone card by id');
    // saved views: an old name no member holds is greyed and said; one member's name is not
    const views = [{ id: 'v1', name: 'Old Karen', rep: ['Karen Smith'] }, { id: 'v2', name: 'Dana view', rep: ['Dana Rep'] }, { id: 'v3', name: 'Twins', rep: ['Sam Twin'] }];
    const html = drawBoard(ctxOf(), { ...ALL_LIST, [`pipelineSavedViews:${ORG}`]: JSON.stringify(views) });
    assert.match(html, /title="Karen Smith \(not a member\): this view(&#x27;|')s Rep matches no deal"/, 'Jeff: "Match nothing, say so" — the chip says why');
    assert.match(html, /title="Sam Twin \(more than one member has this name\): this view(&#x27;|')s Rep matches no deal"/);
    assert.equal((html.match(/matches no deal"/g) || []).length, 2, 'Dana\'s view is one member\'s: not greyed');
    const colorOf = (label) => ((html.match(new RegExp(`<button[^>]*style="[^"]*?;color:([^;"]+)[^"]*"[^>]*>${label}`)) || [])[1]);
    assert.ok(colorOf('Old Karen') && colorOf('Dana view') && colorOf('Old Karen') !== colorOf('Dana view'), `the held chip is greyed: ${colorOf('Old Karen')} vs ${colorOf('Dana view')}`);
    // Mine: the viewer's own and the open pool, in this org; a viewer not known here sees none, said
    const mine = text(drawBoard(ctxOf(), { ...ALL_LIST, 'tab:pipeline:scope': 'mine' }));
    assert.ok(mine.includes('Adas Own Deal') && mine.includes('Nobodys Deal') && mine.includes('Bare Deal'), 'Mine: hers and the open pool');
    assert.ok(!mine.includes('Karens Renamed Deal') && !mine.includes('Formers Deal') && !mine.includes('Other Org Deal'), 'not another\'s, not a removed member\'s, not another org\'s');
    assert.ok(!mine.includes('Adas Other Org Deal') && !mine.includes('Other Org Open Deal'), 'REGRESSION (§0.355): Mine took another org\'s deal on the viewer\'s id, or its open pool');
    assert.ok(t.includes('Adas Other Org Deal'), 'the All list draws what it is handed (App hands this org\'s alone)');
    const nobody = text(drawBoard(ctxOf({ me: null }), { ...ALL_LIST, 'tab:pipeline:scope': 'mine' }));
    assert.ok(!nobody.includes('Nobodys Deal') && !nobody.includes('Bare Deal'), 'REGRESSION (null === null): a viewer not known here held the open pool as theirs');
    assert.ok(nobody.includes('You have no member record in this organization, so Mine shows no deal'), 'and the board says why');
});

const drawPanel = (props) => withStore({}, () => {
    const { AppProvider, FilterPanel } = built();
    const base = { open: true, onClose: noop, onApply: noop, allPipelines: [{ id: 'p1', name: 'P' }], activePipeline: { id: 'p1', name: 'P' }, setActivePipelineId: noop,
        pipelineQuarterFilter: [], setPipelineQuarterFilter: noop, pipelineStageFilter: [], setPipelineStageFilter: noop,
        pipelineRepFilter: [], setPipelineRepFilter: noop, pipelineTerritoryFilter: [], setPipelineTerritoryFilter: noop,
        repOptions: repChoices(USERS, DEALS, { me: ADA.id, orgId: ORG }), users: USERS, allTerritories: ['East', 'Empty South', 'Listed North'], knownTerritories: ['East', 'Empty South', 'Listed North'], stages: ['Lead', 'Proposal'],
        getQuarter: () => 'Q4', getQuarterLabel: () => 'Q4', myIdHere: ADA.id };
    return renderToStaticMarkup(createElement(AppProvider, { value: ctxOf() }, createElement(FilterPanel, { ...base, ...props })));
});
const selected = (html) => [...html.matchAll(/<option([^>]*)selected=""([^>]*)>([^<]*)<\/option>/g)].map((m) => m[3]);

test('PF3 the filter panel: members by id; it opens on the filter as it stands; a held rep or territory drawn as itself, disabled — RENDERED', () => {
    const none = drawPanel({});
    assert.ok(selected(none).includes('All reps'), 'no rep filter reads All reps (Jeff: "Open as it is")');
    assert.ok(selected(drawPanel({ repOptions: [] })).includes('All reps'), 'REGRESSION (§0.355): a rep\'s panel opened on Me over an unfiltered board — an untouched Apply narrowed it');
    assert.match(none, /<option value="usr_pf_karen">Karen Russell<\/option>/, 'a choice by id, its current name');
    assert.ok(!none.includes('Nobody TEST3b') && !none.includes('Karen Smith'), 'never a name off a deal');
    assert.ok(!/<option value="usr_pf_ada"/.test(none), 'the viewer is Me, not a choice');
    assert.ok(selected(drawPanel({ pipelineRepFilter: [ME] })).includes('Me'));
    assert.ok(selected(drawPanel({ pipelineRepFilter: [ADA.id] })).includes('Me'), 'the viewer\'s own id reads Me');
    assert.ok(selected(drawPanel({ pipelineRepFilter: [KAREN.id] })).includes('Karen Russell'));
    const held = drawPanel({ pipelineRepFilter: [HELD + 'Karen Smith'] });
    assert.match(held, /<option value="name:Karen Smith" disabled="" selected="">Karen Smith \(not a member\)<\/option>/, 'held: drawn as itself, disabled — seen, never picked anew (§0.320)');
    assert.match(drawPanel({ pipelineRepFilter: [IVY.id] }), /<option value="usr_pf_ivy" disabled="" selected="">Ivy Inactive<\/option>/, 'a member off the choices: by their current name, disabled');
    assert.ok(!/disabled=""[^>]*>[^<]*\(not a member\)/.test(none), 'nothing held: no held option');
    const terr = drawPanel({ pipelineTerritoryFilter: ['Old West'], allTerritories: [] });
    assert.match(terr, /<option value="Old West" disabled="" selected="">Old West \(not in your territories\)<\/option>/, 'a held territory: drawn — its box too, with no territories listed');
    assert.ok(!/Territory/.test(text(drawPanel({ allTerritories: [] }))), 'no territories, none held: no box');
    assert.match(drawPanel({ pipelineTerritoryFilter: ['East'], allTerritories: [] }), /<option value="East" disabled="" selected="">East<\/option>/,
        'a Sales Rep\'s box (no options) on a view\'s territory the org has: drawn as itself — never "not in your territories"');
    assert.match(drawPanel({ pipelineQuarterFilter: ['q3'] }), /<option value="q3" disabled="" selected="">q3 \(not a time window\)<\/option>/, 'REGRESSION (§0.443): a view\'s window the tab has no more read "This quarter" over a board it empties');
    assert.deepEqual(selected(drawPanel({ pipelineQuarterFilter: ['annual'] })).slice(0, 1), ['This year']);
    assert.match(drawPanel({ pipelineTerritoryFilter: ['Empty South'] }), /<option value="Empty South" selected="">Empty South<\/option>/, 'a territory on the saved list no member stands in is a choice');
});

test('PF4 the wiring: Mine, the filters and the export by the rule; Apply and Reset by id; a kept copy carries its org', () => {
    const p = read('src/Tabs/PipelineTab.jsx');
    const l = read('src/components/ListView.jsx');
    const u = read('src/hooks/useOpportunities.js');
    assert.ok(p.includes('? list.filter(r => isMineOrOpen(r, myIdHere, { orgId: activeOrgId }))') && p.includes('const visibleOpportunities = React.useMemo(() => scopedTo(allVisibleOpportunities),'), 'Mine is the rule (since §0.387 one scope over the board\'s list and the chips\')');
    assert.ok(p.includes('.filter(opp => pipelineRepFilter.length === 0 || inMembers(opp, repIds, { orgId: activeOrgId }))'), 'the Rep filter by id');
    assert.ok(p.includes('.filter(opp => pipelineTerritoryFilter.length === 0 || inMembers(opp, territoryIds, { orgId: activeOrgId }));'), 'the Territory filter by id');
    assert.ok(p.includes('const repIds = repIdsOf(pipelineRepFilter, myIdHere);'));
    assert.ok(p.includes('const territoryIds = territoryIdsOf(pipelineTerritoryFilter, settings?.users, settings?.territories);'), 'a territory\'s members: its list, else the profile\'s name');
    assert.ok(p.includes('const knownTerritories = territoriesKnownOf(settings?.users, settings?.territories);') && p.includes('const allTerritories2 = canSeeAll ? knownTerritories : [];'), 'the territories: the saved list\'s and every one a member stands in');
    assert.ok(p.includes('const heldTerr = heldTerritoryWords(draftTerritory, allTerritories, knownTerritories);') && p.includes('knownTerritories={knownTerritories}'), 'a held territory said truly');
    assert.ok(p.includes("const repOptions = canSeeAll ? repChoices(settings?.users, visibleAllPipelines, { me: myIdHere, orgId: activeOrgId }) : [];"), 'REGRESSION (§0.355 review): the choices from the pipeline picked — owners of every pipeline\'s deals the role sees');
    assert.ok(p.includes("        if (draftRep === ALL) setPipelineRepFilter([]);\n        else setPipelineRepFilter([draftRep]);\n"), 'Apply: Me stays Me, a pick its id, a held entry kept');
    assert.ok(p.includes("        setDraftRep(ALL);\n        setDraftTerritory('__all__');\n"), 'Reset: All reps (Jeff: "Reset to All")');
    assert.equal((p.match(/repDraftOf\(pipelineRepFilter, myIdHere\)/g) || []).length, 2, 'the box opens on the filter as it stands, both times');
    assert.ok(p.includes('rep: pipelineRepFilter.map(savedRepOf),'), 'a view saves a held entry as its name');
    assert.ok(p.includes('        const f = viewFiltersOf(view, settings?.users);\n        setSmartPreset(f.preset);\n        setPipelineQuarterFilter(f.quarter);\n        setPipelineStageFilter(f.stage);\n        setPipelineRepFilter(f.rep);\n        setPipelineTerritoryFilter(f.territory);\n    };'),
        'a view applied whole: its rep read by id, its other filters as saved');
    assert.ok(p.includes("const repNote = repFilterNote(pipelineRepFilter, { me: myIdHere, users: settings?.users, mine: scope === 'mine', slice: viewingRep });"), 'the note: the filter as it stands, the viewer, the roster, Mine and the slice');
    assert.ok(p.includes('                        repOptions={repOptions}\n                        users={settings?.users}\n'), 'the panel names a held rep from the roster');
    const ml = read('src/components/layout/ModalLayer.jsx');
    assert.ok(ml.includes("...heldAsStamped(res.landed, 'salesRep', currentUserId, currentUser).map(r => ({ ...r, orgId: askedOrg }))]);"), 'an import\'s landed deals carry the org they were sent to (Mine reads it)');
    assert.ok(p.includes("ownerExportName(ownerShownOf(o, roster, 'opportunity')),"), 'the export: the current name plain, else the stored text (Q4)');
    assert.ok(p.includes("{` · ${ownerWords(ownerShownOf(opp, roster, 'opportunity'))}`}</div>"), 'the phone card by id');
    assert.ok(p.includes('const notes = [repNote, stageFilterNote(') && p.includes('{notes.map(note => <div key={note} role="status"'), 'the board says why it can show none');
    assert.ok(l.includes("repWords={canSeeAll ? ownerWords(ownerShownOf(opp, roster, 'opportunity')) : undefined}"), 'the list\'s Rep column by id');
    assert.ok(l.includes('<div title={repWords} style='), 'its whole words on hover — the column cuts them');
    for (const [file, s] of [['PipelineTab', p], ['ListView', l]]) {
        assert.ok(!/\.salesRep\b/.test(s), `REGRESSION (§0.355): ${file} reads a deal's stored rep name`);
        assert.ok(!/\.assignedTo\b/.test(s), `${file}: a deal has no assignedTo`);
        assert.ok(!/currentUser(Id)?\b/.test(s), `${file}: the viewer is myIdHere, never a name or an id not checked against this org`);
    }
    assert.ok(!p.includes('NON_REP_ROLES'), 'the rep roles are read in repFilter.js alone');
    assert.ok(u.includes('const keptNew = { ...newOpp, orgId: askedOrg };') && u.includes('data.opportunity || keptNew'), 'a create\'s kept copy carries its org (Mine reads it)');
    assert.ok(u.includes('setOpportunities(prev => [...prev, { ...newOpp, orgId: askedOrg }]);'), 'the Closed Lost create\'s copy too');
    assert.equal(u.split('body: JSON.stringify(fromLeadId ? { ...newOpp, fromLeadId } : newOpp)').length - 1, 2, 'the body sent is the deal as typed, and the lead it was made from (§0.373) — the org is the server\'s');
});

test('PF5: this file is graded by the harness (§0.355)', () => {
    const suites = readFileSync(new URL('scripts/mutate-import.mjs', ROOT), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/pipeline-filters.test.mjs'), 'SUITES runs this file');
});

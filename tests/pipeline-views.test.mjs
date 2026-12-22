// tests/pipeline-views.test.mjs
//
// State §0.374, guide §18b188 — what the Pipeline tab shows of the deals its filters leave (the batch plan's step 38; Jeff,
// 15 Dec, Q12: the header "describes what is shown"; Q13: the Closed Lost column only when the Stage filter asks for it;
// Q16: the list scrolls in its own box; 19 Dec: "Only ticked rows you can see").
//
// The header totalled closed deals as "total pipeline" and did not follow a smart view; the chips counted the whole board
// whatever the filters were; "My commit" was everyone's; a Stage filter on Closed Lost drew an empty board; a saved view on a
// stage since dropped showed nothing and did not say why; Delete (N) deleted ticked deals in a quarter not on screen. The
// rules by value, then the tab itself, mounted and pressed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import * as V from '../src/utils/pipelineViews.js';
import { tickedIds, allTicked, toggleAllShown } from '../src/utils/tickedRows.js';
import { inBook } from '../src/utils/accountBook.js';
import { scopeKeyOf, readTabScope } from '../src/hooks/useTabScope.js';
import { isoLocal } from '../src/utils/dateLocal.js';
import { currentQuarter } from '../src/utils/quarters.js';

const ORG = 'org_pv';
const inDays = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return isoLocal(d); };
const STAGES = ['Lead in', 'Verbal', 'Closed Won', 'Closed Lost'];
const FUNNEL = [{ name: 'Lead in', weight: 10 }, { name: 'Verbal', weight: 50 }, { name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }];

test('PV1 a smart view: closing is −14 to 7 days, stalled over 14, recent up to 7, commit the member\'s own', () => {
    const deal = (more) => ({ stage: 'Verbal', orgId: ORG, ...more });
    const holds = (key, deals, ctx) => deals.map((d) => V.inPreset(key, deal(d), ctx));
    assert.deepEqual(holds('closing', [-15, -14, 0, 7, 8].map((n) => ({ forecastedCloseDate: inDays(n) }))), [false, true, true, true, false]);
    assert.deepEqual(holds('closing', [{}, { forecastedCloseDate: inDays(1), stage: 'Closed Won' }, { forecastedCloseDate: 'soon' }]), [false, false, false]);
    assert.deepEqual(holds('stalled', [{ stageChangedDate: inDays(-15) }, { stageChangedDate: inDays(-14) }, {}, { stageChangedDate: inDays(-40), stage: 'Closed Lost' }]), [true, false, false, false]);
    assert.deepEqual(holds('recent', [{ stageChangedDate: inDays(-7) }, { stageChangedDate: inDays(-8) }, {}, { stageChangedDate: 'x' }, { stageChangedDate: inDays(0), stage: 'Closed Won' }]), [true, false, false, false, true]);
    const ctx = { laneOf: (d) => (d.said ? 'commit' : 'best'), memberId: 'usr_1', orgId: ORG };
    assert.deepEqual(holds('commit', [{ said: 1, ownerId: 'usr_1' }, { said: 1, ownerId: 'usr_2' }, { said: 1 }, { ownerId: 'usr_1' }, { said: 1, ownerId: 'usr_1', orgId: 'org_other' }], ctx), [true, false, false, false, false], 'REGRESSION: "My commit" held everyone\'s');
    assert.deepEqual(holds('commit', [{ said: 1 }, { said: 1, ownerId: null }], { ...ctx, memberId: null }), [false, false], 'a viewer with no member record: none, the unassigned too');
    assert.equal(V.inPreset('gone', deal({})), true);
});

test('PV2 the header: open, won and lost each by itself; nothing shown is zero of what was asked; weighted is the open deals\' alone', () => {
    const d = (stage, arr) => ({ stage, arr });
    assert.deepEqual(V.shownParts([d('Lead in', 10), d('Closed Lost', 3), d('Closed Won', '5'), d('Verbal', 'x'), d('Closed Won', 1)]),
        [{ key: 'open', count: 2, total: 10 }, { key: 'won', count: 2, total: 6 }, { key: 'lost', count: 1, total: 3 }]);
    const none = (f) => V.shownParts([], f).map((p) => `${p.count} ${V.partWords(p)} ${V.partTotalWords(p)}`);
    assert.deepEqual([[], ['Closed Won'], ['Closed Lost'], ['Verbal'], ['Closed Won', 'Verbal']].map(none), [['0 open deals total pipeline'], ['0 won deals won'], ['0 lost deals lost'], ['0 open deals total pipeline'], ['0 open deals total pipeline']]);
    assert.equal(V.partWords({ key: 'won', count: 1 }), 'won deal');
    assert.deepEqual([d('Verbal', 100), d('Closed Won', 100), d('Closed Lost', 100), { ...d('Verbal', 100), probability: 20 }, { ...d('Closed Won', 100), probability: 100 }].map((x) => V.weightedOf(x, FUNNEL)), [50, 0, 0, 20, 0]);
});

test('PV3 what each view draws, and the rows Delete may act on', () => {
    const [a, b, w, l] = [['a', 'Lead in', 0], ['b', 'Verbal', 400], ['w', 'Closed Won', 0], ['l', 'Closed Lost', 0]].map(([id, stage, n]) => ({ id, stage, forecastedCloseDate: inDays(n) }));
    const all = [a, b, w, l], ids = (rows) => rows.map((r) => r.id).join('');
    assert.deepEqual(['table', 'funnel', 'kanban', 'forecast'].map((v) => [ids(V.drawnIn(v, all)), ids(V.drawnIn(v, all, { lostColumn: true }))]), [['abwl', 'abwl'], ['abw', 'abwl'], ['abw', 'abwl'], ['ab', 'ab']]);
    assert.deepEqual([V.columnsOf(STAGES, false), V.columnsOf(STAGES, true), V.dropStagesOf(STAGES)], [STAGES.slice(0, 3), STAGES, STAGES.slice(0, 3)]);
    assert.deepEqual([[], ['Closed Won'], ['Verbal', 'Closed Lost']].map(V.lostColumnIn), [false, false, true]);
    const rows = (view, more) => ids(V.rowsOnScreen(view, all, { lostColumn: false, quarter: null, openStages: {}, fiscalStart: 1, ...more }));
    const other = V.quarterShown([b], null, 1).group.key;
    assert.deepEqual([rows('table'), rows('table', { quarter: other }), rows('funnel'), rows('funnel', { openStages: { Verbal: true, 'Lead in': false, 'Closed Lost': true } }), rows('funnel', { openStages: { 'Closed Lost': true }, lostColumn: true }), rows('kanban'), rows('forecast')],
        ['awl', 'b', '', 'b', 'l', 'abw', '']);
});

test('PV4 the List\'s quarter: the one picked while it has deals, else this one, else the first', () => {
    const now = { forecastedCloseDate: inDays(0) }, later = { forecastedCloseDate: inDays(400) }, past = { forecastedCloseDate: inDays(-400) };
    const shown = (deals, picked) => V.quarterShown(deals, picked, 1);
    const thisKey = shown([now]).currentKey, laterKey = shown([later]).group.key;
    assert.equal(shown([past, now, later], laterKey).group.key, laterKey);
    assert.equal(shown([past, now, later], null).group.key, thisKey);
    assert.equal(shown([past, now], laterKey).group.key, thisKey, 'REGRESSION: a quarter a filter emptied fell to the first, not this one');
    assert.equal(shown([past, later], thisKey).group.opps[0], past);
    assert.equal(shown([], laterKey).group, null);
});

test('PV5 a stage the filter holds and the org no longer has: said where it can match nothing', () => {
    const deals = [{ stage: 'Old but used' }];
    assert.deepEqual(V.heldStagesOf(['Verbal', 'Dropped', 'Old but used', '__allOpen__'], STAGES, deals), ['Dropped']);
    const words = (f) => [V.stageFilterNote(f, STAGES, deals), V.heldStageOfView(f, STAGES, deals)];
    assert.deepEqual(words(['Dropped']), ['No stage is named "Dropped", so this filter\'s Stage matches no deal — pick the stage again.', 'Dropped (not in your stages): this view\'s Stage matches no deal']);
    for (const f of [[], undefined, ['Verbal'], ['Dropped', 'Verbal'], ['__allOpen__'], ['Old but used'], 'Dropped']) assert.deepEqual(words(f), [null, null], String(f));
});

test('PV6 ticks: the rows on screen, the header\'s box over them alone; the Business Book\'s are the ones in a lane', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }));
    assert.deepEqual(tickedIds([b, a], ['a', 'c', 'gone'], [a, b, c]), { rows: [a], hidden: 1 });
    assert.deepEqual([allTicked([], []), allTicked([a, b], ['a']), allTicked([a, b], ['b', 'c', 'a'])], [false, false, true]);
    assert.deepEqual([toggleAllShown([a, b], ['a', 'c']), toggleAllShown([a, b], ['c', 'a', 'b']), toggleAllShown([], ['c'])], [['c', 'a', 'b'], ['c'], ['c']], 'REGRESSION: as many ticks as rows read as all of them');
    const lanes = { a: { activeOpps: [1], pipeline: 5, daysSince: 1, warmth: 'hot' }, b: { activeOpps: [], pipeline: 0, daysSince: 30, warmth: 'cool' }, c: { activeOpps: [], daysSince: 90, warmth: 'cold' } };
    assert.deepEqual(inBook([c, b, a], (x) => lanes[x.id]).map((x) => x.id), ['c', 'a'], 'once each, in the list\'s order; one in no lane out');
    assert.deepEqual(inBook(undefined, () => undefined), []);
});

test('PV7 Mine or All is kept per org; the choice made before it was is where an org begins', () => {
    const was = globalThis.localStorage, store = {};
    globalThis.localStorage = { getItem: (k) => store[k] ?? null };
    try {
        assert.equal(readTabScope('leads', 'org_a'), 'mine');
        store['tab:leads:scope'] = 'all';
        assert.equal(readTabScope('leads', 'org_a'), 'all');
        store[scopeKeyOf('leads', 'org_a')] = 'mine';
        assert.deepEqual([readTabScope('leads', 'org_a'), readTabScope('leads', 'org_b'), readTabScope('tasks', 'org_b')], ['mine', 'all', 'mine'], 'REGRESSION: one org\'s choice was every org\'s');
        store[scopeKeyOf('tasks', 'org_b')] = 'ALL';
        assert.equal(readTabScope('tasks', 'org_b'), 'mine');
        assert.notEqual(scopeKeyOf('tasks', null), 'tab:tasks:scope');
        globalThis.localStorage = { getItem() { throw new Error('refused'); } };
        assert.equal(readTabScope('tasks', 'org_b'), 'mine');
    } finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
    for (const f of ['Accounts', 'Contacts', 'Leads', 'Pipeline', 'Tasks']) {
        const s = readFileSync(new URL(`../src/Tabs/${f}Tab.jsx`, import.meta.url), 'utf8');
        assert.equal(s.split(`useTabScope('${f.toLowerCase()}', activeOrgId${f === 'Accounts' ? ", group ? 'all' : null" : ''})`).length - 1, 1, f);
        assert.ok(!s.includes(`tab:${f.toLowerCase()}:scope`), `${f}: no key of its own`);
    }
});

test('PV7b picking Mine or All is kept under the org on screen, and nowhere else', () => {
    const st = open('PipelineTab');
    localStorage.removeItem('tab:pipeline:scope');
    const kept = (org) => [localStorage.getItem(scopeKeyOf('pipeline', org)), localStorage.getItem('tab:pipeline:scope')];
    st.press(/^Mine$/);
    assert.deepEqual([kept(ORG), st.has('Kay deal'), st.has('Near deal')], [['mine', null], false, true]);
    st.press(/^All$/);
    assert.deepEqual([kept(ORG), kept('org_other'), st.has('Kay deal')], [['all', null], [null, null], true], 'REGRESSION: the choice was lost, or every org\'s');
});

// ── The tab, mounted ─────────────────────────────────────────────────────────────────────────────────────────────────
let built;
const app = () => (built ??= bundleOf(`export { default as PipelineTab } from './src/Tabs/PipelineTab.jsx';
    export { default as AccountsTab } from './src/Tabs/AccountsTab.jsx'; export { default as ContactsTab } from './src/Tabs/ContactsTab.jsx';
    export { AppProvider } from './src/AppContext.jsx';`));
const ADA = { id: 'usr_a', name: 'Ada Admin', userType: 'Admin', active: true, orgId: ORG }, KAREN = { id: 'usr_k', name: 'Karen Rep', userType: 'User', active: true, orgId: ORG };
const deal = (id, stage, arr, n, ownerId, more) => ({ id, opportunityName: `${id} deal`, account: `${id} Co`, stage, arr, forecastedCloseDate: inDays(n), stageChangedDate: inDays(-30), ownerId, salesRep: '', orgId: ORG, ...more });
// Verbal and Bid, the last two open stages, commit; Lead in does not. Ada's and Karen's in this quarter, one a long way on; a won one and a lost one.
const BOARD = ['Lead in', 'Bid', 'Verbal', 'Closed Won', 'Closed Lost'], BOARD_FUNNEL = [FUNNEL[0], { name: 'Bid', weight: 30 }, ...FUNNEL.slice(1)];
const DEALS = [deal('Near', 'Verbal', 1000, 0, 'usr_a'), deal('Kay', 'Verbal', 4000, 0, 'usr_k'), deal('Far', 'Lead in', 2000, 400, 'usr_a', { stageChangedDate: inDays(-1) }), deal('Won', 'Closed Won', 8000, 0, 'usr_a'), deal('Lost', 'Closed Lost', 500, 0, 'usr_a')];

const open = (Tab, ctx = {}, store = {}) => {
    page();
    Object.entries({ 'tab:pipeline:scope': 'all', 'tab:accounts:scope': 'all', 'tab:contacts:scope': 'all', pipelineView: 'table', ...store }).forEach(([k, v]) => localStorage.setItem(k, v));
    const st = { deals: DEALS, deleted: [], csv: null };
    const value = () => new Proxy({
        settings: { users: [ADA, KAREN], funnelStages: BOARD_FUNNEL }, opportunities: st.deals, visibleOpportunities: st.deals, visibleAllPipelines: st.deals, activities: [], tasks: [], accounts: [], contacts: [], leads: [],
        stages: BOARD, allPipelines: [{ id: 'p1', name: 'P' }], activePipeline: { id: 'p1', name: 'P' }, loads: {}, activeOrgId: ORG, userRole: 'Admin', canSeeAll: true, isMobile: false, currentUser: 'Ada Admin', myIdHere: 'usr_a', viewingRep: null,
        getStageColor: () => '#000', getKpiColor: () => '#000', dealScoreOf: () => null, getQuarter: () => 'Q1', getQuarterLabel: () => 'Q1', getSubAccounts: () => [],
        handleDeleteDeals: (ids, o) => { st.deleted.push(ids); o.onConfirm(); }, handleDeleteAccounts: (ids, o) => { st.deleted.push(ids); o.onConfirm(); }, handleDeleteContacts: (ids, o) => { st.deleted.push(ids); o.onConfirm(); },
        exportingCSV: null, exportToCSV: (...sent) => { st.csv = sent; },
        ...ctx,
    }, { get(t, k) { if (k in t) return t[k]; return typeof k === 'string' && /^(set|handle|show|load|add|export|soft|complete|fetch)/.test(k) ? () => {} : undefined; } });
    st.ctx = ctx;
    st.screen = mount(() => createElement(app().AppProvider, { value: value() }, createElement(app()[Tab])));
    st.has = (w) => st.screen.text().includes(w);
    st.press = (re) => { const found = st.screen.all((n) => n.type === 'button' && re.test(st.screen.textOf(n))); assert.equal(found.length, 1, `${found.length} buttons ${re}`); st.screen.press(found[0]); };
    st.buttons = () => st.screen.all((n) => n.type === 'button').map((n) => st.screen.textOf(n));
    return st;
};
// One saved view with this Stage filter, applied.
const viewOf = (stage) => ({ [`pipelineSavedViews:${ORG}`]: JSON.stringify([{ id: 'v', name: 'The view', stage }]) });
const filtered = (stage, ctx, store) => { const st = open('PipelineTab', ctx, { ...viewOf(stage), ...store }); st.press(/^The view/); return st; };
const phone = (st) => st.screen.textOf(st.screen.one((n) => /spt-pipeline-mobile/.test(n.props.className || ''), 'the phone\'s cards'));
const desktop = (st) => st.screen.textOf(st.screen.one((n) => /spt-pipeline-desktop/.test(n.props.className || ''), 'the views'));

test('PV8 the header describes what is shown — open alone, a smart view\'s, won alone, lost alone', () => {
    const st = open('PipelineTab');
    assert.ok(st.has('3 open deals · $7K total pipeline · $3K weighted · $5K commit'), st.screen.text().slice(0, 300));
    assert.ok(!st.has('won deal'));
    st.press(/^My commit/);
    assert.ok(st.has('1 open deal · $1K total pipeline · $1K weighted · $1K commit') && st.has('Showing 1 of'), 'REGRESSION: the header did not follow the smart view, or counted Karen\'s commit as mine');
    const won = filtered(['Closed Won']);
    assert.ok(won.has('1 won deal ·') && !won.has('total pipeline') && !won.has('weighted') && !won.has('open deal'), 'REGRESSION: closed deals totalled as pipeline');
    assert.ok(desktop(won).includes('Won $8K 1 deal') && desktop(st).includes('Pipeline $1K 1 deal'), desktop(won).slice(0, 400));
    const lost = filtered(['Closed Lost']);
    assert.ok(lost.has('1 lost deal ·') && lost.has('Showing 1 of 1'));
    // What this view draws: the lost deal Recently touched takes is in the List, and in no column of the board.
    const touched = DEALS.map((d) => ({ ...d, stageChangedDate: inDays(0) })), ctx = { visibleOpportunities: touched };
    for (const [view, won, gone, shown] of [['table', true, true, 5], ['kanban', true, false, 4], ['funnel', true, false, 4], ['forecast', false, false, 3]]) {
        const v = open('PipelineTab', ctx, { pipelineView: view });
        v.press(/^Recently touched/);
        assert.deepEqual([v.has('1 won deal'), v.has('1 lost deal'), v.has(`Showing ${shown} of 5`)], [won, gone, true], `REGRESSION: ${view}: the header counts deals it does not draw`);
    }
    // The Funnel's own line: a won deal has a row there, and is not in flight.
    const fn = open('PipelineTab', ctx, { pipelineView: 'funnel' });
    fn.press(/^Recently touched/);
    assert.ok(desktop(fn).includes('3 open deal s · $7K in flight'), `REGRESSION: a closed deal in flight: ${desktop(fn).slice(0, 200)}`);
    // A phone draws cards whatever view was kept: the smart view's, the lost one too, and the header counts them.
    const ph = open('PipelineTab', { ...ctx, isMobile: true }, { pipelineView: 'kanban' });
    ph.press(/^Recently touched/);
    assert.deepEqual([ph.has('1 lost deal'), ph.has('Showing 5 of 5'), phone(ph).includes('Lost deal')], [true, true, true], 'REGRESSION: a phone\'s lost card not counted');
    const none = open('PipelineTab', { isMobile: true, myIdHere: null });
    none.press(/^My commit/);
    assert.ok(phone(none).includes('No deals match the current filter.'));
    const mine = open('PipelineTab', { isMobile: true });
    assert.ok(phone(mine).includes('Kay deal'));
    mine.press(/^My commit/);
    assert.deepEqual([phone(mine).includes('Near deal'), phone(mine).includes('Kay deal')], [true, false], 'REGRESSION: a phone\'s cards left the smart view out');
    assert.ok(filtered(['Lead in'], { visibleOpportunities: [], visibleAllPipelines: [] }).has('0 open deals ·'));
    const noWon = filtered(['Closed Won'], { visibleOpportunities: DEALS.slice(0, 3) });
    assert.ok(noWon.has('0 won deals ·') && !noWon.has('0 open deals'), 'none of what was asked for, by its own name');
});

test('PV9 a chip counts what pressing it shows; "Commit" is the viewed rep\'s under a slice; no member record is said', () => {
    const st = open('PipelineTab');
    const count = (label) => st.buttons().find((b) => b.startsWith(label)).replace(/\D/g, '');
    assert.deepEqual([count('Closing this week'), count('Stalled')], ['2', '2']);
    const lead = filtered(['Lead in']);
    assert.ok(!/[1-9]/.test(lead.buttons().filter((b) => /^(Closing this week|Stalled)/.test(b)).join()), `REGRESSION: the chips counted deals the filter leaves out: ${lead.buttons()}`);
    const slice = open('PipelineTab', { viewingRep: 'usr_k' });
    assert.ok(slice.buttons().some((b) => b.startsWith('Commit')) && !slice.buttons().some((b) => b.startsWith('My commit')));
    slice.press(/^Commit/);
    assert.ok(desktop(slice).includes('Kay deal'));
    const none = open('PipelineTab', { myIdHere: null });
    assert.ok(!none.has(V.NO_MEMBER_COMMIT));
    none.press(/^My commit/);
    assert.ok(none.has(V.NO_MEMBER_COMMIT) && none.has('0 open deals'));
});

test('PV10 the Closed Lost column: the Stage filter asks for it, on the board and the Funnel; none else', () => {
    for (const pipelineView of ['kanban', 'funnel']) {
        const lost = filtered(['Closed Lost'], {}, { pipelineView });
        assert.ok(desktop(lost).includes('Closed Lost') && lost.has('Showing 1 of 1'), `REGRESSION: ${pipelineView} drew an empty board for the lost deals asked for`);
        const all = open('PipelineTab', {}, { pipelineView });
        assert.ok(!desktop(all).includes('Closed Lost') && desktop(all).includes('Closed Won'), pipelineView);
    }
    assert.ok(desktop(filtered(['Closed Lost'], {}, { pipelineView: 'kanban' })).includes('Lost deal'));
});

test('PV11 a Stage filter on a stage since dropped: the box draws it greyed, the board and the view\'s chip say why', () => {
    const st = filtered(['Dropped']);
    assert.ok(st.has('No stage is named "Dropped"') && st.has('0 open deals'));
    const chip = st.screen.all((n) => /Dropped \(not in your stages\): this view's Stage matches no deal/.test(n.props.title || ''));
    assert.ok(chip.length >= 1, 'the chip says why');
    st.press(/^Filter/);
    const opt = st.screen.one((n) => n.type === 'option' && n.props.value === 'Dropped', 'the held option');
    assert.deepEqual([st.screen.textOf(opt), opt.props.disabled], ['Dropped (not in your stages)', true]);
    assert.ok(!filtered(['Verbal']).has('No stage is named'));
    const plain = open('PipelineTab');
    plain.screen.press(plain.screen.all((n) => n.type === 'button' && /^Filter/.test(plain.screen.textOf(n)))[0]);
    const all = plain.screen.all((n) => n.type === 'option' && n.props.value === '__allOpen__');
    assert.deepEqual([all.length, plain.has('not in your stages')], [1, false], 'all open stages is no stage gone');
});

test('PV12 Delete (N) deletes the ticked deals on screen alone: one in another quarter, or a closed stage, keeps its tick and is said', () => {
    const st = open('PipelineTab');
    st.press(/^Select$/);
    const tickIn = (s, name) => s.screen.press(s.screen.all((n) => n.type === 'div' && n.props.onClick && n.props.style?.gridTemplateColumns && s.screen.textOf(n).includes(`${name} deal`))[0]);
    const tick = (name) => tickIn(st, name);
    tick('Near');
    assert.ok(st.buttons().includes('Delete (1)') && !st.has('not shown here'));
    st.press(/ 1 deals?$/);   // the far quarter, in the rail
    assert.ok(desktop(st).includes('Far deal') && !desktop(st).includes('Near deal'), 'the other quarter is open');
    assert.ok(!st.buttons().some((b) => b.startsWith('Delete')) && st.has('1 more ticked, not shown here — left as it is'), 'REGRESSION: Delete (N) over a deal in a quarter not on screen');
    tick('Far');
    st.press(/^Delete \(1\)$/);
    assert.deepEqual(st.deleted, [['Far']]);
    assert.ok(st.buttons().includes('Cancel') && st.has('1 more ticked'), 'the hidden tick stays, and Select with it');
    const last = open('PipelineTab');
    last.press(/^Select$/); tickIn(last, 'Kay'); last.press(/^Delete \(1\)$/);
    assert.ok(last.buttons().includes('Select') && !last.buttons().includes('Cancel'), 'none hidden: Select ends with the delete');
    const f = open('PipelineTab', {}, { pipelineView: 'kanban' });
    f.press(/^Select$/);
    assert.ok(!f.buttons().some((b) => b.startsWith('Delete')));
    // The Funnel: a ticked deal in a stage folded again.
    const fn = open('PipelineTab', {}, { pipelineView: 'funnel' });
    const said = (s) => [s.buttons().filter((b) => b.startsWith('Delete')), s.has('1 more ticked, not shown here')];
    const fold = () => fn.screen.press(fn.screen.all((n) => n.props.onClick && n.type !== 'button' && /Stage 3 Verbal/.test(fn.screen.textOf(n))).at(-1));
    fn.press(/^Select$/); fold();
    tickIn(fn, 'Near');
    assert.deepEqual(said(fn), [['Delete (1)'], false]);
    fold();
    assert.deepEqual(said(fn), [[], true], 'REGRESSION: Delete (N) over a deal in a folded stage');
    fn.press(/^Expand all$/);
    assert.deepEqual([said(fn), desktop(fn).includes('Far deal')], [[['Delete (1)'], false], true], 'Expand all opens every stage');
    // A fiscal year from July: the quarter the List has open is the quarter Delete reads. Then another pipeline picked.
    const ctx = { settings: { users: [ADA, KAREN], funnelStages: BOARD_FUNNEL, fiscalYearStart: 7 } };
    const jl = open('PipelineTab', ctx);
    jl.press(/^Select$/); jl.press(/ 1 deals?$/); tickIn(jl, 'Far');
    assert.deepEqual(said(jl), [['Delete (1)'], false], 'REGRESSION: the List and Delete read two fiscal years');
    ctx.visibleOpportunities = [DEALS[0]]; jl.press(/ 1 deals?$/);   // drawn again, on a pipeline without it
    assert.deepEqual([said(jl), desktop(jl).includes('Near deal')], [[[], true], true], 'a tick in another pipeline is said');
});

test('PV16 Accounts and Contacts draw what a record has (§0.377): the DNC badge from doNotContact, the size from totalEmployees, no VIP and no role; the sub-accounts drawer lists every one, with no dead "Show all"', () => {
    const acct = (id, more = {}) => ({ id, name: `${id} Co`, orgId: ORG, ownerId: 'usr_a', ...more });
    const subs = Array.from({ length: 10 }, (_, i) => acct(`Sub${i}`, { parentAccountId: 'Ace' }));
    const A = [acct('Ace', { doNotContact: true, totalEmployees: '1200', isVip: true }), acct('Bee', { isDnc: true, employeeCount: 50 })];
    const st = open('AccountsTab', { accounts: [...A, ...subs], visibleAccounts: A, getSubAccounts: (id) => (id === 'Ace' ? subs : []) }, { 'accounts:view': 'list' });
    const count = (w) => st.screen.text().split(w).length - 1;
    assert.equal(count('DNC'), 1, `REGRESSION: the flag on the rail drew no badge, or a name no account has drew one — ${st.screen.text().slice(0, 400)}`);
    assert.ok(st.has(`${(1200).toLocaleString()} employees`) && !st.has('50 employees') && !st.has('VIP'), st.screen.text().slice(0, 400));
    st.press(/^10 subs$/);
    for (const sub of subs) assert.ok(st.has(sub.name), sub.name);
    assert.ok(!st.has('Show all') && !st.has('more…'), 'REGRESSION: a "Show all" that does nothing, under a list that draws every one');
    const con = (id, more = {}) => ({ id, firstName: id, lastName: 'Person', company: '', orgId: ORG, ownerId: 'usr_a', ...more });
    const C = [con('Cy', { doNotContact: true, role: 'Boss', isVip: true }), con('Di', { isDnc: true })];
    const cs = open('ContactsTab', { contacts: C, visibleContacts: C });
    assert.equal(cs.screen.text().split('DNC').length - 1, 1, cs.screen.text().slice(0, 400));
    assert.ok(!cs.has('Boss') && !cs.has('VIP'), 'a contact has no role and no VIP flag');
});

test('PV13 Accounts and Contacts: a ticked row the search hides is not deleted, and is said', () => {
    const acct = (id) => ({ id, name: `${id} Co`, orgId: ORG, ownerId: 'usr_a' }), con = (id) => ({ id, firstName: id, lastName: 'Person', company: '', orgId: ORG, ownerId: 'usr_a' });
    const A = [acct('Ace'), acct('Bee')], C = [con('Cy'), con('Di')];
    for (const [Tab, ctx, one, two] of [['AccountsTab', { accounts: A, visibleAccounts: A }, 'Ace', 'Bee'], ['ContactsTab', { contacts: C, visibleContacts: C }, 'Cy', 'Di']]) {
        const st = open(Tab, ctx, { 'accounts:view': 'list' });
        st.press(/^Select$/);
        const head = st.screen.all((n) => n.type === 'div' && n.props.onClick && !st.screen.textOf(n) && n.props.style?.alignItems === 'center')[0];
        st.screen.press(head);
        assert.ok(st.buttons().includes('Delete (2)'), `${Tab}: ${st.buttons()}`);
        st.screen.type(st.screen.all((n) => n.type === 'input' && /search/i.test(n.props.placeholder || ''))[0], two);
        assert.ok(st.buttons().includes('Delete (1)') && st.has('1 more ticked, not shown here'), `REGRESSION: ${Tab} deleted what the search hid`);
        st.press(/^Delete \(1\)$/);
        assert.deepEqual(st.deleted, [[two]], Tab);
        assert.ok(st.buttons().includes('Cancel'));
        st.screen.type(st.screen.all((n) => n.type === 'input' && /search/i.test(n.props.placeholder || ''))[0], one);
        assert.ok(st.buttons().includes('Delete (1)'), `REGRESSION: ${Tab}: the hidden one's tick was dropped`);
        assert.ok(!st.has('more ticked'), `REGRESSION: ${Tab}: the deleted one stayed ticked, and an Undo would bring it back so`);
    }
    // None hidden: the delete takes them all and ends Select.
    for (const [Tab, ctx, ids] of [['AccountsTab', { accounts: A, visibleAccounts: A }, ['Ace', 'Bee']], ['ContactsTab', { contacts: C, visibleContacts: C }, ['Cy', 'Di']]]) {
        const st = open(Tab, ctx, { 'accounts:view': 'list' }), head = () => st.screen.all((n) => n.type === 'div' && n.props.onClick && !st.screen.textOf(n) && n.props.style?.alignItems === 'center')[0];
        st.press(/^Select$/);
        st.screen.press(head());
        st.press(/^Delete \(2\)$/);
        assert.deepEqual([st.deleted.map((d) => [...d].sort()), st.buttons().includes('Select'), st.buttons().includes('Cancel')], [[ids], true, false], Tab);
    }
    // Ticked in the List, in no lane of the Business Book: not on screen there.
    const cool = [{ ...acct('Ace'), id: 'Ace' }], act = [{ id: 'x', accountId: 'Ace', date: inDays(-30), orgId: ORG, type: 'Call' }];
    const bk = open('AccountsTab', { accounts: cool, visibleAccounts: cool, activities: act }, { 'accounts:view': 'list' });
    bk.press(/^Select$/);
    bk.screen.press(bk.screen.all((n) => n.type === 'div' && n.props.onClick && !bk.screen.textOf(n) && n.props.style?.alignItems === 'center')[0]);
    assert.ok(bk.buttons().includes('Delete (1)'));
    bk.press(/Business Book/i);
    assert.ok(!bk.buttons().some((b) => b.startsWith('Delete')) && bk.has('1 more ticked, not shown here'), `REGRESSION: Delete over an account no lane shows: ${bk.buttons()}`);
});

test('PV14 the list scrolls in its own box, under its header; the Forecast totals its lanes\' deals; the export weights as the header does', () => {
    const lv = readFileSync(new URL('../src/components/ListView.jsx', import.meta.url), 'utf8');
    assert.match(lv, /const LIST_MAX_HEIGHT = 'max\(420px, 72vh\)';/);
    assert.match(lv, /<div key=\{activeGroup\?\.key\} style=\{\{[^;]{0,200}overflow: 'auto',/, 'a quarter picked opens at its top');
    const st = open('PipelineTab');
    const box = st.screen.one((n) => n.props.style?.maxHeight === 'max(420px, 72vh)', 'the list\'s box');
    assert.equal(box.props.style.overflow, 'hidden');
    const scrolls = st.screen.all((n) => /auto/.test(`${n.props.style?.overflow}${n.props.style?.overflowY}`), box.children);
    assert.ok(scrolls.some((n) => st.screen.all((c) => c.props.style?.position === 'sticky', n.children).length), 'the header sticks inside a box that scrolls');
    assert.ok(scrolls.some((n) => / 1 deals?$/.test(st.screen.textOf(n.children.at(-1)))), 'the Quarters rail scrolls by itself');
    // The file holds what is shown, a closed deal's weight nothing.
    const all = DEALS.map((d) => ({ ...d, probability: 50 })), file = filtered(['Closed Won'], { visibleOpportunities: all });
    file.press(/Export/);
    assert.deepEqual(file.csv[2].map((r) => [r[0], r[5]]), [['Won deal', '0']]);
    st.press(/^My commit/); st.press(/Export/);
    assert.deepEqual(st.csv[2].map((r) => [r[0], r[5]]), [['Near deal', '500']], 'REGRESSION: the file held deals the smart view left out');
    const fc = open('PipelineTab', {}, { pipelineView: 'forecast' });
    fc.press(/^Recently touched/);
    assert.ok(desktop(fc).includes('Far deal') && fc.has('Showing 1 of'));
});

// ── "All open stages": the board's Closed Won column holds this fiscal quarter's wins (state §0.385) ─────────────────────
// Jeff, 20 Dec: two deals dragged to Closed Won were saved, and the column showed neither, nor counted them — "All open" took
// every closed deal off the list the board draws. "This quarter's wins".
const dayBefore = (day) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() - 1); return isoLocal(d); };

test('PV17 a win\'s quarter is one rule — its close day, the won date before the day it moved, inside the quarter handed in; "All open" holds open deals always, wins on the board alone', () => {
    const q = currentQuarter(1);
    const won = (more) => ({ stage: 'Closed Won', ...more });
    assert.deepEqual([
        won({ wonDate: inDays(0) }), won({ wonDate: q.from }), won({ wonDate: q.to }), won({ wonDate: dayBefore(q.from) }),
        won({ stageChangedDate: inDays(0) }), won({ wonDate: dayBefore(q.from), stageChangedDate: inDays(0) }), won({}),
        { stage: 'Closed Lost', stageChangedDate: inDays(0) }, { stage: 'Verbal', wonDate: inDays(0) },
    ].map((d) => V.wonThisQuarter(d, q)), [true, true, true, false, true, false, false, false, false]);
    assert.equal(V.wonThisQuarter(won({ wonDate: inDays(0) }), null), false, 'no quarter handed in, no win: never every win ever');
    const [opened, now, then, lost] = [{ stage: 'Verbal' }, won({ wonDate: inDays(0) }), won({ wonDate: dayBefore(q.from) }), { stage: 'Closed Lost', stageChangedDate: inDays(0) }];
    assert.deepEqual([true, false].map((board) => [opened, now, then, lost].map((d) => V.inAllOpen(d, { board, quarter: q }))), [[true, true, false, false], [true, false, false, false]]);
    assert.deepEqual([V.inAllOpen(opened), V.inAllOpen(now)], [true, false], 'handed nothing: the open deals alone');
    assert.deepEqual([V.inAllOpen(opened, { quarter: q }), V.inAllOpen(now, { quarter: q })], [true, false], 'a quarter without the board: the open deals alone — only the board asks for the wins');
});

test('PV18 the board under "All open": its Closed Won column holds this quarter\'s wins and totals them; the open figures as they were; the List, the Funnel, the Forecast and a phone the open deals alone; the org\'s fiscal start decides the quarter', () => {
    const q = currentQuarter(1);
    const deals = [...DEALS.slice(0, 3), deal('Now', 'Closed Won', 3000, 0, 'usr_a', { wonDate: inDays(0) }), deal('Then', 'Closed Won', 9000, 0, 'usr_a', { wonDate: dayBefore(q.from) }), deal('Lost', 'Closed Lost', 500, 0, 'usr_a', { stageChangedDate: inDays(0) })];
    const ctx = { visibleOpportunities: deals };
    const kb = open('PipelineTab', ctx, { pipelineView: 'kanban' });
    assert.deepEqual([desktop(kb).includes('Now deal'), desktop(kb).includes('Then deal'), desktop(kb).includes('Lost deal'), desktop(kb).includes('Closed Won 1 $3K')], [true, false, false, true],
        `REGRESSION: the Closed Won column held nothing under "All open": ${desktop(kb).slice(0, 600)}`);
    assert.ok(kb.has('3 open deals · $7K total pipeline · $3K weighted · $5K commit') && kb.has('1 won deal · $3K won') && kb.has('Showing 4 of 4'), kb.screen.text().slice(0, 400));
    const saved = filtered(['__allOpen__'], ctx, { pipelineView: 'kanban' });
    assert.deepEqual([desktop(saved).includes('Now deal'), desktop(saved).includes('Then deal')], [true, false], 'an old saved view\'s "All open stages" is the same rule');
    for (const pipelineView of ['table', 'funnel', 'forecast']) {
        const v = open('PipelineTab', ctx, { pipelineView });
        assert.deepEqual([v.has('won deal'), desktop(v).includes('Now deal'), v.has('3 open deals · $7K total pipeline'), v.has('Showing 3 of 3')], [false, false, true, true], `REGRESSION: ${pipelineView} took the board's wins`);
        assert.ok(!desktop(filtered(['__allOpen__'], ctx, { pipelineView })).includes('Now deal'), pipelineView);
    }
    const ph = open('PipelineTab', { ...ctx, isMobile: true }, { pipelineView: 'kanban' });
    assert.deepEqual([phone(ph).includes('Now deal'), ph.has('Showing 3 of 3')], [false, true], 'a phone draws cards, the open deals alone');
    // The org's fiscal start, not the calendar's: two wins a day apart, either side of the quarter's first day.
    const fq = currentQuarter(2);
    const fiscal = open('PipelineTab', { settings: { users: [ADA, KAREN], funnelStages: BOARD_FUNNEL, fiscalYearStart: '2' }, visibleOpportunities: [deal('First', 'Closed Won', 1000, 0, 'usr_a', { wonDate: fq.from }), deal('Eve', 'Closed Won', 1000, 0, 'usr_a', { wonDate: dayBefore(fq.from) })] }, { pipelineView: 'kanban' });
    assert.deepEqual([desktop(fiscal).includes('First deal'), desktop(fiscal).includes('Eve deal')], [true, false], 'REGRESSION: the quarter by the calendar, not the org\'s fiscal start');
});

test('PV19 the board\'s wins under "All open": its open deals said though there are none, and a won card neither stale nor overdue — an open one both', () => {
    const DANGER = '#9c3a2e';   // T.danger
    const marks = (st) => st.screen.all((n) => n.props?.style?.color === DANGER).map((n) => st.screen.textOf(n)).filter((w) => /^\d+d$|ago$/.test(w));
    const late = (stage, more) => deal('Late', stage, 3000, -40, 'usr_a', { stageChangedDate: inDays(-30), ...more });
    const won = open('PipelineTab', { visibleOpportunities: [late('Closed Won', { wonDate: inDays(0) })] }, { pipelineView: 'kanban' });
    assert.ok(won.has('0 open deals · $0K total pipeline · 1 won deal · $3K won'), `REGRESSION: the wins stood in for the open deals: ${won.screen.text().slice(0, 300)}`);
    assert.ok(filtered(['__allOpen__'], { visibleOpportunities: [late('Closed Won', { wonDate: inDays(0) })] }, { pipelineView: 'kanban' }).has('0 open deals · $0K total pipeline · 1 won deal'), 'an old saved view\'s "All open stages" says its open deals too');
    assert.deepEqual(marks(won), [], 'REGRESSION: a won card drawn red as stale and overdue — the Stalled rule counts no closed deal');
    const opened = open('PipelineTab', { visibleOpportunities: [late('Verbal')] }, { pipelineView: 'kanban' });
    assert.deepEqual(marks(opened).length, 2, `an open deal 40 days past its close and 30 in its stage is both: ${marks(opened)}`);
    assert.ok(opened.has('1 open deal · $3K total pipeline') && !opened.has('won deal'));
    assert.ok(!filtered(['Closed Won'], { visibleOpportunities: [late('Closed Won', { wonDate: inDays(0) })] }, { pipelineView: 'kanban' }).has('open deal'), 'a Stage filter asking for Closed Won alone says its wins alone, as before');
});

test('PV20 the pipeline chips (§0.387): with two pipelines a row of them, each counting the open deals the board would draw there — the slice, the filters and the smart view as they stand — a press on another showing it, on the one shown nothing; with one, no row', () => {
    const TWO = [{ id: 'p1', name: 'Main' }, { id: 'p2', name: 'Renewals' }];
    const ALL = [...DEALS, deal('Ren', 'Verbal', 300, 0, 'usr_k', { pipelineId: 'p2' }), deal('RenWon', 'Closed Won', 300, 0, 'usr_k', { pipelineId: 'p2' }), deal('Stray', 'Lead in', 50, 400, 'usr_a', { pipelineId: 'gone' })];
    const ctx = (more) => { const picked = []; return { picked, ctx: { allPipelines: TWO, activePipeline: TWO[0], visibleOpportunities: [...DEALS, ALL[7]], visibleAllPipelines: ALL, setActivePipelineId: (id) => picked.push(id), ...more } }; };
    const chips = (st) => st.buttons().filter((b) => /^(Main|Renewals)/.test(b)).map((b) => [b.replace(/\d+$/, ''), +(b.match(/\d+$/)?.[0] || 0)]);
    const a = ctx(), st = open('PipelineTab', a.ctx);
    assert.ok(st.has('Pipelines'), 'the row, named');
    assert.deepEqual(chips(st), [['Main', 4], ['Renewals', 1]], 'open deals each — a won one none, a stray in the default; the header\'s count for the one shown');
    assert.ok(st.has('4 open deals ·'), st.screen.text().slice(0, 200));
    const marked = st.screen.all((n) => n.type === 'button' && /^(Main|Renewals)/.test(st.screen.textOf(n))).map((n) => [st.screen.textOf(n).replace(/\d+$/, ''), n.props.style.fontWeight]);
    assert.deepEqual(marked, [['Main', 600], ['Renewals', 400]], 'the one shown marked, by its id');
    const second = open('PipelineTab', ctx({ activePipeline: TWO[1], visibleOpportunities: ALL.filter((d) => d.pipelineId === 'p2') }).ctx);
    assert.deepEqual(second.screen.all((n) => n.type === 'button' && /^(Main|Renewals)/.test(second.screen.textOf(n))).map((n) => n.props.style.fontWeight), [400, 600], 'REGRESSION: the first pipeline marked, whichever is shown');
    const name = st.screen.one((n) => n.type === 'span' && n.props.title === 'Renewals', 'the chip\'s name');
    assert.deepEqual([name.props.style.maxWidth, name.props.style.overflow, name.props.style.textOverflow], [260, 'hidden', 'ellipsis'], 'REGRESSION: a long name ran a phone sideways (the review of §0.387)');
    const phoneName = open('PipelineTab', { ...ctx().ctx, isMobile: true }).screen.one((n) => n.type === 'span' && n.props.title === 'Renewals', 'the phone chip\'s name');
    assert.equal(phoneName.props.style.maxWidth, 160);
    st.press(/^Renewals/);
    assert.deepEqual(a.picked, ['p2'], 'a press shows it');
    st.press(/^Main/);
    assert.deepEqual(a.picked, ['p2'], 'the one shown: nothing');
    // the slice, the filters and the smart view count as they stand
    assert.deepEqual(chips(open('PipelineTab', ctx({ viewingRep: 'usr_k' }).ctx)), [['Main', 1], ['Renewals', 1]], 'REGRESSION: a slice\'s chips counted every rep\'s deals');
    const lead = filtered(['Lead in'], ctx().ctx);
    assert.deepEqual(chips(lead), [['Main', 2], ['Renewals', 0]], 'REGRESSION: the chips counted deals the filter leaves out');
    const stalled = open('PipelineTab', ctx().ctx);
    stalled.press(/^Stalled/);
    assert.deepEqual(chips(stalled), [['Main', 3], ['Renewals', 1]], 'the smart view');
    // one pipeline: no row
    const one = open('PipelineTab');
    assert.ok(!one.has('Pipelines') && !one.buttons().some((b) => /^P\d/.test(b)), 'REGRESSION: a row to switch to nothing');
});

test('PV15: this file is graded by the harness (§0.374)', () => {
    const suites = readFileSync(new URL('../scripts/mutate-import.mjs', import.meta.url), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    for (const f of ['pipeline-views', 'touch-drag']) assert.ok(suites.includes(`tests/${f}.test.mjs`), `SUITES runs ${f}`);
});

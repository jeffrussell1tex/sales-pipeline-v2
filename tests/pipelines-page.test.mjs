// tests/pipelines-page.test.mjs
//
// State §0.375, guide §18b189 — Settings → Pipelines, mounted and pressed (the batch plan's step 39; Jeff, 15 Dec, Q17: "A").
//
// The page offered each pipeline a stage list of its own and rules sending a team's deals to a pipeline, and nothing read
// either; a pipeline could not be renamed; a delete blocked by open deals said "move them" and no screen could; the 10 px
// between two cards refused a drop; and every other screen showed a change before it was saved. The rules by value, then
// the page itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { pipelinesRefused, openDealsIn, moveDeals, movedWords, PIPELINE_NEEDS_NAME, pipelineNameTaken } from '../src/utils/pipelines.js';
import { makeBulkClient } from '../src/utils/bulkClient.js';
import { isOpenDeal } from '../src/utils/contactDeals.js';

const ORG = 'org_pp';
const LIST = [{ id: 'a', name: 'New business', isDefault: true, stages: ['An old list'] }, { id: 'b', name: 'Renewals' }, { id: 'c', name: 'Partners' }];
const deal = (id, pipelineId, stage = 'Lead in', arr = 100) => ({ id, orgId: ORG, opportunityName: id, pipelineId, stage, arr });
const answer = (status, body) => ({ ok: status < 400, status, json: async () => { if (body === undefined) throw new SyntaxError('a page'); return body; } });
const many = (n) => Array.from({ length: n }, (_, i) => ({ id: `d${i}` }));

// ── the rules ────────────────────────────────────────────────────────────────
test('PP1 a pipeline\'s open deals: the ones it counts — a deal naming none here is the default\'s; a closed one is never moved', () => {
    const deals = [deal('1', 'b'), deal('2', 'b', 'Closed Won'), deal('3', 'b', 'Closed Lost'), deal('4', 'gone'), deal('5', null), deal('6', 'a')];
    const ids = (id) => openDealsIn(deals, LIST, id, isOpenDeal).map((d) => d.id);
    assert.deepEqual([ids('a'), ids('b'), ids('c'), openDealsIn(null, LIST, 'a', isOpenDeal)], [['4', '5', '6'], ['1'], [], []]);
});

test('PP2 a move: 400 deals a request, of each the pipeline it goes to and the one it was counted in, nothing else; it stops at a part refused, and at an org switch', async () => {
    const run = async (n, answers, stillOrg) => {
        const sent = [];
        const bulk = makeBulkClient(async (url, o) => { const rows = JSON.parse(o.body); sent.push([url, o.method, rows]); const a = answers.shift(); return a ? a(rows) : answer(200, { updated: rows.length }); });
        return { ...(await settled(moveDeals(bulk, many(n), { from: 'a', to: 'b' }, stillOrg))), sent };
    };
    const all = await run(850, []);
    assert.deepEqual([all.sent.map(([, , r]) => r.length), all.movedIds.length, all.left, all.error, all.unsure], [[400, 400, 50], 850, 0, null, 0]);
    assert.deepEqual(all.sent[0].slice(0, 2).concat(all.sent[0][2][0]), ['/.netlify/functions/opportunities', 'PUT', { id: 'd0', pipelineId: 'b', fromPipeline: 'a' }], 'REGRESSION: more of the deal sent than its pipelines');
    // Two the server did not write, then a part that is whole: every part is asked, the two counted.
    const some = await run(401, [(rows) => answer(200, { updated: rows.length - 2, notFound: ['d0'], forbidden: ['d1'] })]);
    assert.deepEqual([some.movedIds.length, some.movedIds.includes('d0'), some.left, some.error], [399, false, 2, null]);
    const refused = await run(850, [null, () => answer(404, { error: 'That pipeline is not in your organization.' })]);
    assert.deepEqual([refused.sent.length, refused.movedIds.length, refused.error, refused.unsure, refused.left], [2, 400, 'That pipeline is not in your organization.', 0, 0], 'stopped: the last part never sent');
    const page = await run(401, [() => answer(502)]);
    assert.deepEqual([page.sent.length, page.movedIds.length, page.unsure, page.error], [1, 0, 400, 'The server returned 502.']);
    // A 200 whose body could not be read, or whose count does not add up: it may have moved them — never "changed or deleted".
    for (const body of [null, {}, undefined]) {
        const unread = await run(500, [() => answer(200, body)]);
        assert.deepEqual([unread.sent.length, unread.movedIds.length, unread.left, unread.unsure], [1, 0, 0, 400], 'REGRESSION: an answer that proved nothing said as a failure');
        assert.equal(movedWords(unread, 500, 'Renewals'), "400 deals may have moved — the deals are being read again, so see what is left: The server's answer could not be read.");
    }
    let asked = 0;
    const gone = await run(850, [], () => { asked++; return asked < 3; });
    assert.deepEqual([gone.sent.length, gone.movedIds.length], [1, 400], 'REGRESSION (state §0.175): the last org\'s deals sent under the new org\'s name');
});

test('PP3 what a move says: all; some not written; refused; an answer that proved nothing — never "moved" for more than were', () => {
    const says = (over, asked) => movedWords({ movedIds: many(over.n || 0).map((d) => d.id), left: 0, error: null, unsure: 0, ...over }, asked, 'Renewals');
    assert.equal(says({ n: 1 }, 1), '1 deal moved to "Renewals".');
    assert.equal(says({ n: 2 }, 2), '2 deals moved to "Renewals".');
    assert.match(says({ n: 3, left: 2 }, 5), /^3 deals moved to "Renewals"\. 2 deals not moved — changed or deleted since/);
    assert.match(says({ left: 1 }, 1), /^1 deal not moved — /);
    assert.equal(says({ error: 'No.' }, 4), '4 deals not moved: No.');
    assert.equal(says({ n: 400, error: 'No.' }, 450), '400 deals moved to "Renewals". 50 deals not moved: No.');
    assert.equal(says({ n: 400, error: 'The server returned 502.', unsure: 50 }, 450), '400 deals moved to "Renewals". 50 deals may have moved — the deals are being read again, so see what is left: The server returned 502.');
});

// ── the page, mounted ────────────────────────────────────────────────────────
let built;
const app = () => (built ??= bundleOf(`export { PipelinesDetail } from './src/Tabs/settings/salesProcess/PipelinesDetail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));

// `reply(url, body)` answers a write (a promise holds it); the app's deals and settings are `st.deals`, `st.settings`.
const open = ({ pipelines = LIST, deals = [], reply = () => answer(200, { success: true, revs: { pipelines: 'R1' } }) } = {}) => {
    page();
    const { PipelinesDetail, AppProvider, setRequestOrg } = app();
    setRequestOrg(ORG);
    const st = { deals, reads: 0, sent: [], setRequestOrg,
        settings: { pipelines, funnelStages: [{ name: 'Lead in', weight: 10 }, { name: 'Verbal', weight: 60 }, { name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }], revs: { pipelines: 'R0' } } };
    globalThis.fetch = async (url, { method = 'GET', body } = {}) => { st.sent.push([method, url.split('/').pop(), JSON.parse(body)]); return reply(url, JSON.parse(body)); };
    const take = (key) => (v) => { st[key] = typeof v === 'function' ? v(st[key]) : v; };
    st.screen = mount(() => createElement(AppProvider, { value: { opportunities: st.deals, setOpportunities: take('deals'), loadOpportunities: () => { st.reads++; } } },
        createElement(PipelinesDetail, { settings: st.settings, setSettings: take('settings'), onBack() {} })));
    const s = st.screen;
    st.rows = () => s.all((n) => n.type === 'div' && !!n.props.onDrop);
    st.row = (name) => st.rows().find((r) => s.textOf(r).includes(name));
    st.card = (name) => s.all((n) => n.props.draggable !== undefined, [st.row(name)])[0];
    st.names = () => st.rows().map((r) => LIST.find((p) => s.textOf(r).includes(p.name))?.name || s.textOf(r));
    st.menu = (name, item) => { s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯', [st.row(name)])[0]); s.press(s.all((n) => n.type === 'button' && s.textOf(n) === item, [st.row(name)])[0]); };
    st.hasItem = (name, item) => { const dots = () => s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯', [st.row(name)])[0]); dots(); const has = s.all((n) => n.type === 'button' && s.textOf(n) === item).length > 0; dots(); return has; };
    st.button = (words) => s.all((n) => n.type === 'button' && s.textOf(n) === words).at(-1);
    st.key = async (n, key) => { const e = { key, defaultPrevented: false, preventDefault() { e.defaultPrevented = true; } }; n.props.onKeyDown(e); await settled(s.turns(8)); return e; };
    st.turns = () => settled(s.turns(8));
    return st;
};
const held = () => { let go; const p = new Promise((r) => { go = r; }); return { p, go }; };

test('PP4 the stages are the organization\'s, read only: no pipeline\'s own list, no Add, no rules for a team; a stage the org lacks is still counted', () => {
    const st = open({ deals: [deal('1', 'b', 'Verbal'), deal('2', 'b', 'Dropped'), deal('3', 'b', 'Closed Won'), deal('4', 'a')] });
    const s = st.screen;
    for (const gone of ['An old list', 'Add stage', 'Assignment', 'Rename stage']) assert.ok(!s.text().includes(gone), `REGRESSION: ${gone}`);
    s.press(st.card('Renewals'));
    assert.match(s.text(), /Renewals — open deals by stage Every pipeline uses the organization's stages\. Add, rename or reorder them in Funnel stages\./);
    const said = s.text().slice(s.text().indexOf('Default prob.'));
    assert.match(said, /Lead in\s*10%\s*Open\s*0\s*Verbal\s*60%\s*Open\s*1\s*Closed Won\s*100%\s*Won\s*—\s*Closed Lost\s*0%\s*Lost\s*—\s*Dropped\s*not in your stages\s*—\s*Open\s*1/);
});

test('PP5 a rename: begun from the menu, saved by Enter; the name on every screen changes once it is saved, "Saving…" until then; Escape and Cancel send nothing', async () => {
    const wait = held();
    const st = open({ reply: () => wait.p });
    const s = st.screen;
    st.menu('Renewals', 'Rename');
    const field = () => s.labelled('New name of Renewals');
    assert.deepEqual([field().props.value, st.card('Partners').props.draggable, s.all((n) => n.props.draggable === false).length], ['Renewals', true, 1], 'a card being renamed is not dragged by its field');
    const esc = await st.key(field(), 'Escape');
    assert.deepEqual([esc.defaultPrevented, s.all((n) => n.props['aria-label'] === 'New name of Renewals').length], [true, 0]);
    st.menu('Renewals', 'Rename'); s.press(st.button('Cancel'));
    st.menu('Renewals', 'Rename'); await st.key(field(), 'Enter');   // the name it has
    assert.deepEqual([st.sent, s.all((n) => n.type === 'input').length], [[], 0]);

    st.menu('Renewals', 'Rename');
    s.type(field(), '  Renewals and upsell ');
    await st.key(field(), 'Enter');
    assert.equal(st.sent.length, 1);
    assert.deepEqual(st.sent[0][2].pipelines, [LIST[0], { ...LIST[1], name: 'Renewals and upsell', isDefault: false }, { ...LIST[2], isDefault: false }], 'that one alone renamed; what else is stored stays');
    assert.deepEqual([st.settings.pipelines, s.text().includes('Saving…')], [LIST, true], 'REGRESSION (guide §18b63 rule 3): shown before it was saved');
    wait.go(answer(200, { success: true, revs: { pipelines: 'R1' } }));
    await st.turns();
    st.menu('Partners', 'Rename'); s.type(s.labelled('New name of Partners'), 'PARTNERS'); await st.key(s.labelled('New name of Partners'), 'Enter');
    assert.equal(st.sent.at(-1)[2].pipelines[2].name, 'PARTNERS', 'its own name in other letters is no other\'s');
    assert.deepEqual([st.settings.pipelines[1].name, st.settings.revs.pipelines, s.text().includes('Saving…'), s.all((n) => n.type === 'input').length], ['Renewals and upsell', 'R1', false, 0]);
});

test('PP5 a rename refused — empty, another\'s name, or by the server — keeps the field and what was typed, and says why; nothing is sent for the first two', async () => {
    const st = open({ reply: () => answer(400, { error: 'Two pipelines cannot share a name.' }) });
    const s = st.screen;
    st.menu('Renewals', 'Rename');
    const field = () => s.labelled('New name of Renewals');
    for (const [typed, words] of [['   ', PIPELINE_NEEDS_NAME], [' partners ', pipelineNameTaken('partners')]]) {
        s.type(field(), typed);
        s.press(st.button('Save')); await st.turns();
        assert.deepEqual([st.sent.length, field().props.value, s.text().includes(words)], [0, typed, true], words);
    }
    s.type(field(), 'Upsell');
    assert.ok(!s.text().includes(pipelineNameTaken('partners')), 'typing clears the last refusal');
    s.press(st.button('Save')); await st.turns();
    assert.deepEqual([st.sent.length, field().props.value, st.settings.pipelines], [1, 'Upsell', LIST]);
    assert.ok(s.text().includes('Pipeline rename not saved — Two pipelines cannot share a name.'));
    // An answer that proved nothing: shown, closed, said as maybe.
    const maybe = open({ reply: () => answer(502) });
    maybe.menu('Renewals', 'Rename');
    maybe.screen.type(maybe.screen.labelled('New name of Renewals'), 'Upsell');
    maybe.screen.press(maybe.button('Save')); await maybe.turns();
    assert.deepEqual([maybe.settings.pipelines[1].name, maybe.screen.all((n) => n.type === 'input').length, maybe.screen.text().includes('may have been saved')], ['Upsell', 0, true]);
});

test('PP5 a rename that lands closes itself alone: one begun since keeps its field; Enter twice sends once and says nothing; the field is held while its save is out, and has the card\'s row', async () => {
    const wait = held();
    const st = open({ reply: () => wait.p, deals: [deal('1', 'b')] });
    const s = st.screen, field = (name) => s.labelled(`New name of ${name}`);
    assert.ok(s.textOf(st.row('Renewals')).includes('1 open'));
    st.menu('Renewals', 'Rename');
    assert.ok(!s.textOf(st.rows()[1]).includes('1 open') && s.textOf(st.row('New business')).includes('DEFAULT'), 'REGRESSION: the count beside the field left it room for a few letters');
    s.type(field('Renewals'), 'Upsell');
    await st.key(field('Renewals'), 'Enter'); await st.key(field('Renewals'), 'Enter');
    assert.deepEqual([st.sent.length, s.text().includes('not saved'), field('Renewals').props.readOnly], [1, false, true], 'REGRESSION: a saved rename said as not saved');
    st.menu('Partners', 'Rename');
    s.type(field('Partners'), 'Channel partn');
    wait.go(answer(200, { success: true, revs: { pipelines: 'R1' } })); await st.turns();
    assert.deepEqual([st.settings.pipelines[1].name, field('Partners').props.value, field('Partners').props.readOnly], ['Upsell', 'Channel partn', false], 'REGRESSION: the first one landing dropped what was typed in the second');
    s.press(st.button('Cancel'));
    st.menu('New business', 'Rename');
    assert.ok(!s.textOf(st.rows()[0]).includes('DEFAULT'));
    // Refused, its own field opens again.
    const no = open({ reply: () => answer(400, { error: 'No.' }) });
    no.menu('Renewals', 'Rename'); no.screen.type(no.screen.labelled('New name of Renewals'), 'Upsell');
    await no.key(no.screen.labelled('New name of Renewals'), 'Enter');
    assert.equal(no.screen.labelled('New name of Renewals').props.readOnly, false, 'REGRESSION: refused, and the field stayed held');
});

test('PP5 an old list with two entries of one id: the one drawn is renamed, so the server takes it', async () => {
    const twins = [LIST[0], { id: 'p', name: 'Partner!' }, { id: 'p', name: 'Partner' }];
    const st = open({ pipelines: twins });
    st.menu('Partner!', 'Rename');
    st.screen.type(st.screen.labelled('New name of Partner!'), 'Channel');
    await st.key(st.screen.labelled('New name of Partner!'), 'Enter');
    assert.deepEqual(st.sent[0][2].pipelines.map((p) => p.name), ['New business', 'Channel', 'Partner']);
    assert.equal(pipelinesRefused(st.sent[0][2].pipelines, twins), null, 'REGRESSION: both given the name, refused for a pipeline nobody can see');
});

test('PP6 a delete the open deals stand in the way of offers the move: the pipeline picked, only its open deals sent, the counts follow, then the delete goes through', async () => {
    const wait = held(); let move = true;
    const st = open({ deals: [deal('1', 'b'), deal('2', 'b', 'Verbal'), deal('3', 'b', 'Closed Won'), deal('4', 'a')], reply: (url, body) => (url.includes('opportunities') && move ? wait.p : answer(200, { success: true, revs: { pipelines: 'R1' } })) });
    const s = st.screen;
    assert.deepEqual(['New business', 'Renewals', 'Partners'].map((n) => st.hasItem(n, 'Move its open deals…')), [true, true, false], 'a pipeline with none has none to move');
    st.menu('New business', 'Delete pipeline');
    assert.ok(s.text().includes('This is the default pipeline.') && !st.button('Move its open deals…'), 'a move would not free the default');
    s.press(st.button('Got it'));
    st.menu('New business', 'Move its open deals…');
    assert.equal(s.one((n) => n.type === 'select').props.value, 'b', 'never itself first');
    s.press(st.button('Cancel'));
    st.menu('Renewals', 'Delete pipeline');
    assert.ok(s.text().includes('This pipeline has 2 open deals. Move them to another pipeline'));
    s.press(st.button('Move its open deals…'));
    assert.ok(s.text().includes('Move 2 open deals out of "Renewals"') && !s.text().includes('Cannot delete'));
    const pick = s.one((n) => n.type === 'select');
    assert.deepEqual([pick.props.value, s.all((n) => n.type === 'option').map((n) => n.props.value)], ['a', ['a', 'c']], 'never itself');
    s.type(pick, 'c');
    s.press(st.button('Move deals')); await st.turns();
    assert.deepEqual(st.sent, [['PUT', 'opportunities', [{ id: '1', pipelineId: 'c', fromPipeline: 'b' }, { id: '2', pipelineId: 'c', fromPipeline: 'b' }]]], 'REGRESSION: a closed deal moved, or more than its pipeline sent');
    assert.deepEqual([st.button('Moving…').props.disabled, st.button('Cancel').props.disabled, st.deals.map((d) => d.pipelineId)], [true, true, ['b', 'b', 'b', 'a']], 'nothing closes it, and nothing is shown moved, while it is out');
    s.press(s.all((n) => n.type === 'div' && n.props.style?.position === 'fixed')[0]);
    assert.ok(st.button('Moving…'), 'REGRESSION: a press beside the window closed it over a move still out');
    wait.go(answer(200, { updated: 2 })); await st.turns();
    assert.deepEqual([st.deals.map((d) => d.pipelineId), st.reads, s.all((n) => n.type === 'select').length], [['c', 'c', 'b', 'a'], 0, 0]);
    assert.ok(s.text().includes('2 deals moved to "Partners".'));
    s.press(s.labelled('Close'));
    assert.ok(!s.text().includes('deals moved to'));
    move = false;
    s.press(st.card('Renewals'));
    st.menu('Renewals', 'Delete pipeline');
    assert.ok(s.text().includes('Its 1 closed deal will count in "New business".'));
    s.press(st.button('Delete pipeline')); await st.turns();
    assert.deepEqual([st.sent.at(-1)[2].pipelines.map((p) => p.id), st.settings.pipelines.map((p) => p.id), s.text().includes('New business — open deals by stage')], [['a', 'c'], ['a', 'c'], true]);
});

test('PP6 a move refused, partly refused or unproven keeps its window, says what moved and what did not, and reads the deals again; after an org switch nothing', async () => {
    const run = async (reply, go = async () => {}, deals = [deal('1', 'b'), deal('2', 'b')]) => {
        const st = open({ deals, reply });
        st.menu('Renewals', 'Move its open deals…');
        st.screen.press(st.button('Move deals')); await go(st); await st.turns();
        return st;
    };
    const part = await run(() => answer(200, { updated: 1, forbidden: ['2'] }));
    assert.deepEqual([part.deals.map((d) => d.pipelineId), part.reads], [['a', 'b'], 1]);
    assert.match(part.screen.text(), /Move 1 open deal out of "Renewals".*1 deal moved to "New business"\. 1 deal not moved/);
    for (const [reply, words] of [[() => answer(404, { error: 'That pipeline is not in your organization.' }), '2 deals not moved: That pipeline is not in your organization.'], [() => answer(502), '2 deals may have moved']]) {
        const st = await run(reply);
        assert.deepEqual([st.deals.map((d) => d.pipelineId), st.reads, st.screen.text().includes(words), st.button('Move deals').props.disabled], [['b', 'b'], 1, true, false], words);
        const was = st.deals; st.deals = []; st.screen.settle();
        assert.equal(st.button('Move deals').props.disabled, true, 'read again, none left: nothing to press');
        st.deals = was; st.screen.settle();
        st.screen.press(st.button('Close'));
        assert.equal(st.screen.all((n) => n.type === 'select').length, 0);
    }
    const wait = held();
    const gone = await run(() => wait.p, async (st) => { await st.turns(); st.setRequestOrg('org_other'); wait.go(answer(200, { updated: 2 })); });
    assert.deepEqual([gone.deals.map((d) => d.pipelineId), gone.reads, gone.screen.text().includes('moved to')], [['b', 'b'], 0, false], 'REGRESSION (state §0.175)');
    // More than one request's worth: the rest is never sent under the next org's name.
    const big = held();
    const left = await run(() => big.p, async (st) => { await st.turns(); st.setRequestOrg('org_other'); big.go(answer(200, { updated: 400 })); }, many(401).map((d) => deal(d.id, 'b')));
    assert.equal(left.sent.length, 1, 'REGRESSION (state §0.175): the last org\'s deals sent after a switch');
});

test('PP6 an org\'s only pipeline has nowhere to move its deals', () => {
    const st = open({ pipelines: [LIST[0]], deals: [deal('1', 'a')] });
    assert.equal(st.hasItem('New business', 'Move its open deals…'), false);
    assert.ok(st.screen.text().includes('1 pipeline') && !st.screen.text().includes('1 pipelines'));
});

test('PP7 a card dropped in the space under another lands there; a drag of anything else lights and moves nothing', async () => {
    const st = open();
    const row = (name) => st.row(name).props, over = () => { const e = { took: false, preventDefault() { e.took = true; } }; return e; };
    const stray = over(); row('Partners').onDragOver(stray); row('Partners').onDrop(stray); await st.turns();
    assert.deepEqual([stray.took, st.sent], [false, []], 'REGRESSION: a file or a stage lit the list and moved a pipeline');
    assert.ok(row('Partners').style.paddingBottom > 0, 'the row holds the space under its card');
    // A drag given up (Escape) is over: what is dragged next is not it.
    st.card('Renewals').props.onDragStart({ dataTransfer: { setData() {} } }); st.screen.settle();
    st.card('Renewals').props.onDragEnd(); st.screen.settle();
    const later = over(); row('Partners').onDragOver(later); row('Partners').onDrop(later); await st.turns();
    assert.deepEqual([later.took, st.sent], [false, []], 'REGRESSION: a file dropped after a drag was given up moved a pipeline');
    st.card('New business').props.onDragStart({ dataTransfer: { setData() {} } }); st.screen.settle();
    const e = over(); row('Partners').onDragOver(e); st.screen.settle();
    assert.ok(e.took, 'REGRESSION: the gap under a card refused the drop');
    row('Partners').onDrop(over()); await st.turns();
    assert.deepEqual(st.sent[0][2].pipelines.map((p) => p.id), ['b', 'c', 'a']);
    assert.deepEqual(st.settings.pipelines.map((p) => p.id), ['b', 'c', 'a']);
    const after = over(); row('Partners').onDragOver(after);
    assert.equal(after.took, false, 'the drag is over');
});

test('PP8 Create: a name another has, however typed, is refused unsent; a new one stores no stage list', async () => {
    const st = open();
    const s = st.screen;
    s.press(st.button('+ New pipeline'));
    const name = () => s.one((n) => n.type === 'input' && n.props.placeholder === 'e.g. Partner deals');
    s.type(name(), '  RENEWALS');
    s.press(st.button('Create')); await st.turns();
    assert.deepEqual([st.sent.length, s.text().includes(pipelineNameTaken('RENEWALS'))], [0, true]);
    s.type(name(), 'Public sector');
    s.press(st.button('Create')); await st.turns();
    const made = st.settings.pipelines[3];
    assert.deepEqual([Object.keys(made), made.name, s.text().includes('Public sector — open deals by stage')], [['id', 'name', 'color', 'isDefault'], 'Public sector', true]);
});

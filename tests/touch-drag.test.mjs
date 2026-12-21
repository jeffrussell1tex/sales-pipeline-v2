// tests/touch-drag.test.mjs
//
// State §0.374, guide §18b142 rule 2 — the board's drags that failed: a finger's, and a mouse's whose card was drawn anew
// (the batch plan's step 38; Jeff, 15 Dec, Q14: "Long press" — hold about half a second, a quick swipe still scrolls).
//
// A finger dragged from its first touch: a swipe on a card could not scroll the board, and the card landed in the column the
// finger began in. A mouse drag's end was React's onDragEnd, which a card put back mid-drag never heard: the drag stayed on,
// and the next release moved that deal. A drag carried no data, so Firefox began none. Here the rule is run on a clock of the
// test's, then the board itself, mounted on a made-up page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { attachTouchDrag, edgeStep, HOLD_MS, SLOP_PX, EDGE_PX } from '../src/utils/touchDrag.js';
import { carryDrag } from '../src/utils/dragData.js';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { isoLocal } from '../src/utils/dateLocal.js';

// A node that listens, and tells who is listening.
const nodeOf = (more = {}) => {
    const on = [];
    return { isConnected: true, scrollLeft: 0, ...more,
        addEventListener: (t, f, o) => { on.push({ t, f, o }); }, removeEventListener: (t, f) => { const i = on.findIndex((x) => x.t === t && x.f === f); if (i >= 0) on.splice(i, 1); },
        listening: () => on.map((x) => x.t).sort(), optionsOf: (t) => on.find((x) => x.t === t)?.o,
        fire(t, e = {}) { const ev = { cancelable: true, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, target: this, ...e }; for (const x of on.filter((l) => l.t === t)) { x.f(ev); if (x.o?.once) on.splice(on.indexOf(x), 1); } return ev; } };
};
const clockOf = () => {
    const c = { waits: new Map(), loops: new Map(), n: 0 };
    return Object.assign(c, { set: (f, ms) => { c.waits.set(++c.n, { f, ms }); return c.n; }, clear: (t) => c.waits.delete(t), every: (f, ms) => { c.loops.set(++c.n, { f, ms }); return c.n; }, stop: (t) => c.loops.delete(t),
        hold: () => { const [[k, w]] = c.waits; c.waits.delete(k); w.f(); }, tick: () => [...c.loops.values()].forEach((l) => l.f()) });
};
const at = (x, y = 100) => ({ touches: [{ clientX: x, clientY: y }] });
const rig = () => {
    const board = nodeOf({ getBoundingClientRect: () => ({ left: 0, right: 600 }) }), card = nodeOf(), clock = clockOf(), said = [];
    const off = attachTouchDrag(board, { cardAt: (n) => (n === card ? 'the card' : null), start: (c) => said.push(['start', c]), over: (p) => said.push(['over', p.x, p.y]), drop: (p) => said.push(['drop', p.x, p.y]), cancel: () => said.push(['cancel']) }, clock);
    return { board, card, clock, said, off, down: (x = 300) => board.fire('touchstart', { target: card, ...at(x) }), move: (x, y) => board.fire('touchmove', { target: card, ...at(x, y) }) };
};

test('TD1 a hold, then a drag: the card lands where the finger is let go, and no click follows', () => {
    const r = rig();
    r.down();
    assert.deepEqual([r.said, [...r.clock.waits.values()].map((w) => w.ms)], [[], [HOLD_MS]]);
    assert.ok(HOLD_MS >= 400 && HOLD_MS <= 600, 'about half a second');
    r.clock.hold();
    assert.deepEqual(r.said, [['start', 'the card'], ['over', 300, 100]]);
    const moved = r.move(420, 130);
    assert.ok(moved.prevented, 'the board does not scroll under the drag');
    const end = r.card.fire('touchend');
    assert.ok(end.prevented, 'REGRESSION: the release opened the deal as well');
    assert.deepEqual(r.said.slice(2), [['over', 420, 130], ['drop', 420, 130]]);
    assert.deepEqual([r.card.listening(), r.clock.loops.size], [[], 0]);
    r.down(); r.clock.hold(); r.move(350); r.card.fire('touchend');
    assert.deepEqual(r.said.at(-1), ['drop', 350, 100], 'a second drag works as the first did');
});

test('TD2 a finger that moves first scrolls: nothing is dragged, nothing held back; a still one may tremble', () => {
    const r = rig();
    r.down();
    assert.ok(!r.move(300 + SLOP_PX).prevented);
    assert.equal(r.clock.waits.size, 1, 'a tremble is still a hold');
    assert.ok(!r.move(300 + SLOP_PX + 1).prevented, 'REGRESSION: a swipe on a card could not scroll the board');
    assert.deepEqual([r.clock.waits.size, r.card.listening(), r.said], [0, [], []]);
    r.move(100);
    assert.deepEqual(r.said, []);
    r.down();
    assert.ok(!r.card.fire('touchend').prevented, 'a tap is a tap');
    assert.deepEqual([r.clock.waits.size, r.said], [0, []]);
    r.board.fire('touchstart', { target: nodeOf(), ...at(5) });
    assert.equal(r.clock.waits.size, 0, 'off a card: none');
});

test('TD3 what ends a drag without moving the deal: a second finger, the system, a card drawn anew, the board going', () => {
    const ends = { 'a second finger': (r) => r.board.fire('touchstart', { target: r.card, touches: [{}, {}] }), 'the system': (r) => r.card.fire('touchcancel'), 'a card drawn anew': (r) => { r.card.isConnected = false; r.card.fire('touchend'); }, 'the board going': (r) => r.off() };
    for (const [why, end] of Object.entries(ends)) {
        const r = rig();
        r.down(); r.clock.hold(); r.move(350); end(r);
        assert.deepEqual([r.said.at(-1), r.said.some(([w]) => w === 'drop'), r.card.listening(), r.clock.loops.size], [['cancel'], false, [], 0], why);
    }
    const r = rig();
    assert.deepEqual([r.board.listening(), r.board.optionsOf('touchmove'), r.board.optionsOf('touchstart')], [['contextmenu', 'dragstart', 'touchmove', 'touchstart'], { passive: false }, { passive: true }], 'a passive touchmove could not hold the board still');
    r.down(); r.off();
    assert.deepEqual([r.board.listening(), r.said], [[], []], 'a press that never became a drag ends unsaid');
    const two = rig();
    two.board.fire('touchstart', { target: two.card, touches: [{ clientX: 1, clientY: 1 }, {}] });
    assert.equal(two.clock.waits.size, 0);
});

test('TD4 held near the side, the board scrolls and the column under the finger is read again; a hold\'s own menu and drag are stopped', () => {
    assert.deepEqual([0, EDGE_PX - 1, EDGE_PX, 300, 600 - EDGE_PX, 601 - EDGE_PX].map((x) => Math.sign(edgeStep(x, { left: 0, right: 600 }))), [-1, -1, 0, 0, 0, 1]);
    const r = rig();
    assert.ok(!r.board.fire('contextmenu').prevented, 'no press: the menu is the browser\'s');
    r.down();
    for (const t of ['contextmenu', 'dragstart']) { const e = r.board.fire(t); assert.ok(e.prevented && e.stopped, t); }
    r.clock.hold();
    r.clock.tick();
    assert.equal(r.board.scrollLeft, 0);
    r.move(590); const n = r.said.length;
    r.clock.tick(); r.clock.tick();
    assert.ok(r.board.scrollLeft > 0 && r.said.length === n + 2 && r.said.at(-1)[0] === 'over');
    // A card by the board's side, held and let go where it was: it scrolled another column under the finger, and moved there.
    const still = rig();
    still.down(590); still.clock.hold(); still.move(590 - SLOP_PX);
    for (let i = 0; i < 20; i++) still.clock.tick();
    assert.ok(still.card.fire('touchend').prevented);
    assert.deepEqual([still.board.scrollLeft, still.said.at(-1), still.said.some(([w]) => w === 'drop')], [0, ['cancel'], false], 'REGRESSION: a still hold near the side moved the deal');
});

test('TD5 a drag carries data of the app\'s own type, never text', () => {
    const set = [], t = { setData: (type, v) => set.push([type, v]) };
    carryDrag({ dataTransfer: t }, 'deal', 7);
    assert.deepEqual([set, t.effectAllowed], [[['application/x-accelerep-deal', '7']], 'move'], 'REGRESSION: Firefox begins no drag that carries nothing');
    carryDrag({ dataTransfer: { setData() { throw new Error('no such type'); } } }, 'deal', 7);
    carryDrag({}, 'deal', 7);
    const p = readFileSync(new URL('../src/Tabs/settings/salesProcess/PipelinesDetail.jsx', import.meta.url), 'utf8');
    assert.equal((p.match(/onDragStart=\{/g) || []).length, 1);
    assert.equal((p.match(/onDragStart=\{e => \{ carryDrag\(e, 'pipeline', /g) || []).length, 1, 'the list in Settings → Pipelines');
});

// ── The board, mounted ───────────────────────────────────────────────────────────────────────────────────────────────
let built;
const app = () => (built ??= bundleOf("export { default as KanbanView } from './src/components/KanbanView.jsx'; export { AppProvider } from './src/AppContext.jsx'; export { setRequestOrg } from './src/utils/storage.js';"));
const STAGES = ['Lead in', 'Bid', 'Closed Won', 'Closed Lost'];
const COLUMN = 200;   // each column's width on the made-up page, the board's top at 50
const board = ({ canEdit = true, lostColumn = false, deals } = {}) => {
    const p = page();
    const st = { deals: deals ?? [{ id: 'd1', opportunityName: 'One', stage: 'Lead in', arr: 5 }, { id: 'd2', opportunityName: 'Two', stage: 'Bid', arr: 5 }, { id: 'd3', opportunityName: 'Three', stage: 'Closed Lost', arr: 5 }], dragging: null, over: null, sent: [], layer: null, node: null, canEdit };
    const { KanbanView, AppProvider, setRequestOrg } = app();
    setRequestOrg('org_td');
    globalThis.fetch = async (url, { body } = {}) => { st.sent.push(JSON.parse(body)); if (st.refuse) return st.refuse; return { ok: true, status: 200, json: async () => ({ opportunity: { ...st.deals.find((d) => d.id === JSON.parse(body).id), ...JSON.parse(body) } }) }; };
    document.elementFromPoint = () => st.layer;
    globalThis.getComputedStyle = (n) => ({ position: n.fixed ? 'fixed' : 'static' });
    const el = nodeOf({ contains: (n) => n === el || !!n?.card, getBoundingClientRect: () => ({ top: 50, left: 0, right: 900, bottom: 800 }), get children() { return Array.from({ length: lostColumn ? 4 : 3 }, (_, i) => ({ getBoundingClientRect: () => ({ left: i * COLUMN, right: i * COLUMN + 190 }) })); } });
    const take = (key) => (v) => { st[key] = typeof v === 'function' ? v(st[key]) : v; };
    st.screen = mount(() => createElement(AppProvider, { value: { stages: STAGES, settings: { funnelStages: STAGES.map((name) => ({ name, weight: 10 })) }, opportunities: st.deals, setOpportunities: take('deals'), currentUser: 'Ada', activities: [], promptSpiffClaim() {}, setPressNotices() {}, retryLoads: (names) => { (st.again ??= []).push(names); }, dealScoreOf: () => null } },
        createElement(KanbanView, { pipelineFilteredOpps: st.deals, lostColumn, kanbanDragging: st.dragging, kanbanDragOver: st.over, setKanbanDragging: take('dragging'), setKanbanDragOver: take('over'), handleEdit() {}, canEdit: st.canEdit })), { nodeOf: () => el });
    st.el = el; st.page = p;
    st.card = (id) => st.screen.one((n) => n.props['data-deal'] === id, id);
    // The node a finger or a mouse meets: inside the card drawn for that deal.
    st.nodeIn = (id) => { const drawn = st.card(id); return nodeOf({ card: true, closest: (q) => (q === '[data-deal]' ? { dataset: { deal: drawn.props['data-deal'], stage: drawn.props['data-stage'] } } : null) }); };
    st.stageOf = (id) => st.deals.find((d) => d.id === id).stage;
    return st;
};
const inColumn = (i, y = 300) => ({ clientX: i * COLUMN + 90, clientY: y });
// A finger holds the deal's card, drags to a point and lets go.
const fingerDrag = async (t, st, id, to) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    try {
        const node = st.nodeIn(id);
        st.el.fire('touchstart', { target: node, touches: [inColumn(0)] });
        t.mock.timers.tick(HOLD_MS);
        st.screen.settle();
        st.el.fire('touchmove', { target: node, touches: [to] });
        st.screen.settle();
        const lit = st.over;
        node.fire('touchend');
        return lit;
    } finally { t.mock.timers.reset(); }
};

test('TD6 the board: a finger\'s drag lands in the column it is let go over — one PUT; above the board, over a popup or on Closed Lost, none', async (t) => {
    const st = board();
    assert.equal(await settled(fingerDrag(t, st, 'd1', inColumn(1))), 'Bid', 'the column under the finger is lit');
    await settled(st.screen.turns());
    assert.deepEqual([st.sent.map((b) => [b.id, b.stage]), st.stageOf('d1'), st.dragging, st.over], [[['d1', 'Bid']], 'Bid', null, null], 'REGRESSION: a finger\'s card landed in the column it began in');
    for (const [why, to, more = {}] of [['its own column, further along it', { clientX: 150, clientY: 300 }], ['above the board', inColumn(1, 10)], ['over a popup', inColumn(1), { layer: { fixed: true } }], ['Closed Lost', inColumn(3), { lostColumn: true }]]) {
        const no = board(more);
        no.layer = more.layer ?? null;
        await settled(fingerDrag(t, no, 'd1', to));
        await settled(no.screen.turns());
        assert.deepEqual([no.sent, no.stageOf('d1'), no.dragging, no.over], [[], 'Lead in', null, null], why);
    }
    const reader = board({ canEdit: false });
    assert.deepEqual([reader.el.listening(), reader.card('d1').props.draggable], [[], false], 'a member who may not change deals drags none');
    reader.canEdit = true;
    reader.screen.settle(); reader.screen.settle();
    assert.ok(reader.el.listening().includes('touchstart'), 'their role read after the board was drawn');
    assert.equal(reader.card('d1').props['data-stage'], 'Lead in');
    st.screen.unmount();
    assert.deepEqual(st.el.listening(), [], 'the board going takes its listeners with it');
});

test('TD6 a drop on a stage the org has since dropped or renamed puts the card back and reads the stages and the deals again (§0.375); any other refusal reads nothing', async (t) => {
    for (const [body, again] of [[{ error: 'Your organization has no stage "Bid".', field: 'stage' }, [['settings', 'opportunities']]], [{ error: 'Not yours.' }, undefined], [{ error: 'No.', field: 'pipelineId' }, undefined]]) {
        const st = board();
        st.refuse = { ok: false, status: 400, json: async () => body };
        await settled(fingerDrag(t, st, 'd1', inColumn(1)));
        await settled(st.screen.turns(8));
        assert.deepEqual([st.sent.length, st.stageOf('d1'), st.again], [1, 'Lead in', again], `REGRESSION: ${body.error} — the old columns stood until the page was reloaded`);
    }
});

test('TD9 a card dropped on Closed Won is won today, one moved out of it won no more — as the server dates the move (state §0.385)', async (t) => {
    const old = '2020-01-01';
    const st = board({ deals: [{ id: 'd1', opportunityName: 'One', stage: 'Lead in', arr: 5, wonDate: old }, { id: 'd2', opportunityName: 'Two', stage: 'Closed Won', arr: 5, wonDate: old }, { id: 'd4', opportunityName: 'Four', stage: 'Lead in', arr: 5, wonDate: old }] });
    const wonOf = (id) => st.deals.find((d) => d.id === id).wonDate;
    await settled(fingerDrag(t, st, 'd1', inColumn(2)));
    await settled(st.screen.turns());
    assert.deepEqual([st.stageOf('d1'), wonOf('d1')], ['Closed Won', isoLocal(new Date())], 'REGRESSION: a won date the deal held was read as this win\'s — the card left the board\'s Closed Won column');
    await settled(fingerDrag(t, st, 'd2', inColumn(1)));
    await settled(st.screen.turns());
    assert.deepEqual([st.stageOf('d2'), wonOf('d2')], ['Bid', null], 'a deal moved out of Closed Won is won no more');
    await settled(fingerDrag(t, st, 'd4', inColumn(1)));
    await settled(st.screen.turns());
    assert.deepEqual([st.stageOf('d4'), wonOf('d4')], ['Bid', old], 'an open move keeps what it held');
    assert.ok(st.sent.every((b) => !('wonDate' in b)), 'the server dates the win: the PUT names no won date');
});

test('TD7 a mouse drag ends on the card\'s own node: one drawn anew mid-drag leaves no drag behind to move that deal later', () => {
    const st = board();
    const node = nodeOf(), carried = [];
    st.card('d1').props.onDragStart({ currentTarget: node, dataTransfer: { setData: (...a) => carried.push(a) } });
    assert.deepEqual([st.dragging, carried, node.listening()], [{ oppId: 'd1', fromStage: 'Lead in' }, [['application/x-accelerep-deal', 'd1']], ['dragend']]);
    st.screen.settle();
    assert.equal(st.page.listening('drop'), 1);
    st.deals = st.deals.map((d) => (d.id === 'd1' ? { ...d, stage: 'Bid' } : d));   // another's move, read mid-drag: the card is drawn in another column
    st.screen.settle();
    node.isConnected = false;
    node.fire('dragend');
    assert.deepEqual([st.dragging, st.over, node.listening()], [null, null, []], 'REGRESSION: the drag stayed on');
    st.screen.settle();
    st.page.fire('drop', { ...inColumn(2), dataTransfer: { types: [] }, preventDefault() {} });
    assert.deepEqual([st.page.listening('drop'), st.sent], [0, []], 'and a later release moved the deal');
    const no = board({ canEdit: false });
    no.card('d1').props.onDragStart({ currentTarget: node, dataTransfer: { setData: (...a) => carried.push(a) } });
    assert.deepEqual([no.dragging, carried.length], [null, 1]);
});

test('TD8 the mouse: a drop on the Closed Lost column moves nothing; a lost deal dragged out of it moves; a file is not a drag of the board\'s', async () => {
    const start = (st, id) => { st.card(id).props.onDragStart({ currentTarget: nodeOf(), dataTransfer: { setData() {} } }); st.screen.settle(); };
    const drop = (st, i, types = []) => { st.page.fire('drop', { ...inColumn(i), dataTransfer: { types }, preventDefault() {} }); };
    const st = board({ lostColumn: true });
    start(st, 'd1'); drop(st, 3);
    assert.deepEqual(st.sent, [], 'a deal is lost with its reason, in its window');
    drop(st, 1, ['Files']);
    assert.deepEqual(st.sent, []);
    drop(st, 1);
    await settled(st.screen.turns());
    assert.deepEqual(st.sent.map((b) => [b.id, b.stage]), [['d1', 'Bid']]);
    start(st, 'd3'); drop(st, 1);
    await settled(st.screen.turns());
    assert.deepEqual(st.sent.slice(1).map((b) => [b.id, b.stage]), [['d3', 'Bid']]);
});

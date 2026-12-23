// tests/anchored-menus.test.mjs
//
// The menus a button opens (guide §16, the menu rule). Fourteen components placed their own, each its own way: some
// never opened upward, some moved over their own button, one guessed its height, and most were left behind by a scroll. They
// are one now: src/components/ui/AnchoredMenu.jsx. Here it is mounted, placed and closed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { parse } from '@babel/parser';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { popoverPlacement } from '../src/utils/popoverPlacement.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let built;
const app = () => (built ??= bundleOf(`export { default as AnchoredMenu } from './src/components/ui/AnchoredMenu.jsx';
    export { default as HouseDialog } from './src/components/ui/HouseDialog.jsx';
    export { default as DocumentsTab } from './src/Tabs/DocumentsTab.jsx';
    export { useRowMenu } from './src/Tabs/settings/integrations/shared.jsx';
    export { PolicySelect } from './src/Tabs/settings/security/shared.jsx';
    export { AppProvider } from './src/AppContext.jsx';`));
// A node, as a listener asks for one: what it holds is the test's to say.
class Node { constructor(inside = []) { this.inside = inside; } contains(n) { if (n !== null && !(n instanceof Node)) throw new TypeError("not a node"); return n === this || this.inside.includes(n); } }
const button = (rect, inside) => Object.assign(new Node(inside), { getBoundingClientRect: () => rect });
const at = (top, right = 600) => ({ top, bottom: top + 20, left: right - 20, right });
const px = (s) => Object.fromEntries(['top', 'bottom', 'left', 'maxHeight'].filter((k) => k in s).map((k) => [k, s[k]]));
const open = ({ rect = at(100), height = 200, width = 180, props = {}, screen = {} } = {}) => {
    globalThis.Node = Node;
    const st = { page: page(screen), row: new Node(), icon: new Node(), closed: 0 };
    st.rect = { ...rect }; st.anchor = button(st.rect, [st.icon]);
    const draw = () => createElement(app().AppProvider, { value: { escapeBlocked: () => false, showConfirm() {} } },
        createElement(app().AnchoredMenu, { anchor: st.anchor, onClose: () => { st.closed++; }, style: { width, padding: 4 }, ...props }, createElement('button', {}, 'Edit')));
    st.screen = mount(draw, { nodeOf: () => Object.assign(new Node([st.row]), { offsetWidth: width, offsetHeight: height }) });
    st.box = () => st.screen.one((n) => n.props.style?.position === 'fixed', 'the menu').props;
    return st;
};

test('AM1 placed by its own height: below its button, above it when it does not fit there, never past the edge of the screen', () => {
    assert.deepEqual(px(open().box().style), { top: 126, left: 580, maxHeight: 766 }, 'below, its left edge on the button’s; the rest of the screen is its room');
    assert.deepEqual(px(open({ rect: at(800) }).box().style), { bottom: 106, left: 580, maxHeight: 786 }, 'REGRESSION: a row at the foot of the screen opened its menu off it');
    assert.deepEqual(px(open({ rect: at(700), height: 170 }).box().style), { bottom: 206, left: 580, maxHeight: 686 }, 'REGRESSION: a 170 px menu taken for 128 ran off the foot');
    assert.deepEqual(px(open({ rect: at(650), height: 170 }).box().style), { top: 676, left: 580, maxHeight: 216 }, 'a short one stays below: no allowance');
    const tall = open({ rect: at(300), height: 2000 }).box().style;
    assert.deepEqual([tall.top, tall.maxHeight, tall.overflowY], [8, 884, 'auto'], 'taller than the screen: it scrolls inside');
    assert.equal(open({ props: { maxHeight: 260 } }).box().style.maxHeight, 260, 'a long list kept short');
    assert.deepEqual([open().box().style.zIndex, open().box().style.maxWidth], [12000, 'calc(100vw - 16px)'], 'a 440 px card on a 375 px phone');
});

test('AM2 a row’s ⋯ lines its menu up on its right edge, kept on the screen', () => {
    assert.equal(open({ props: { align: 'right' } }).box().style.left, 420);
    assert.equal(open({ rect: at(100, 60), props: { align: 'right' } }).box().style.left, 8);
    const vp = { width: 1200, height: 800 };
    assert.deepEqual(popoverPlacement({ top: 100, bottom: 126, left: 580, right: 600 }, { width: 180, height: 100, align: 'right', viewport: vp }), { left: 420, top: 132 });
});

test('AM3 a press elsewhere, a scroll or a resize shuts it; one inside it, or on its own button, does not', () => {
    const st = open();
    st.page.fire('mousedown', { type: 'mousedown', target: st.row });
    st.page.fire('scroll', { type: 'scroll', target: st.row });
    st.page.fire('mousedown', { type: 'mousedown', target: st.icon });
    st.page.fire('scroll', { type: 'scroll', target: st.anchor });
    assert.equal(st.closed, 0, 'its own button’s press is the button’s: it shuts the menu — taken here too, the click opened it again; a field’s own scroll moves nothing');
    st.page.fire('mousedown', { type: 'mousedown', target: new Node() }); assert.equal(st.closed, 1);
    st.page.fire('scroll', { type: 'scroll', target: new Node() }); assert.equal(st.closed, 2, 'REGRESSION: left behind by a scroll');
    st.page.fire('resize', { type: 'resize', target: globalThis.window }); assert.equal(st.closed, 3, 'the window is no node (§0.212)');
    // Typed in: it moves with its button (a phone's keyboard moves the page as it opens).
    globalThis.document.activeElement = st.row; st.rect.top = 300; st.rect.bottom = 320;
    st.page.fire('scroll', { type: 'scroll', target: new Node() }); st.screen.redraw();
    assert.deepEqual([st.closed, st.box().style.top], [3, 326], 'REGRESSION: a picker with a search field shut as a phone\'s keyboard opened');
    st.screen.unmount();
    assert.deepEqual(['mousedown', 'scroll', 'resize'].map(st.page.listening), [0, 0, 0], 'its listeners go with it');
});

test('AM4 a click in it is its own, never the row’s it was opened from', () => {
    let stopped = 0;
    open().box().onClick({ stopPropagation: () => { stopped++; } });
    assert.equal(stopped, 1);
});

test('AM8 its Escape shuts it and is marked, and it stands in the popovers\' place; under a layer above, it holds', () => {
    globalThis.Node = Node; const pg = page(); let closed = 0, held = false; const places = [], anchor = button(at(100));
    const value = { registerLayer: (id, place) => places.push(place), unregisterLayer() {}, localLayerBlocked: () => held, showConfirm() {} };
    const s = mount(() => createElement(app().AppProvider, { value }, createElement(app().AnchoredMenu, { anchor, onClose: () => { closed++; } })),
        { nodeOf: () => Object.assign(new Node(), { offsetWidth: 180, offsetHeight: 200 }) });
    const escape = () => { let taken = false; pg.fire('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() { taken = true; } }); return taken; };
    assert.deepEqual(places, ['tabPopover']);
    held = true; assert.deepEqual([escape(), closed], [false, 0]);
    held = false; assert.deepEqual([escape(), closed], [true, 1], 'REGRESSION: a menu Escape did not shut');
    s.unmount();
});

test('AM5 the Audit log’s filters: the button opens its list and shuts it', () => {
    globalThis.Node = Node; page();
    const s = mount(() => createElement(app().AppProvider, { value: { escapeBlocked: () => false, showConfirm() {} } }, createElement(app().PolicySelect, { label: '', value: 'All', width: 260 }, () => createElement('p', {}, 'warn only'))),
        { nodeOf: () => Object.assign(button(at(850)), { offsetWidth: 260, offsetHeight: 300 }) });
    assert.ok(!s.text().includes('warn only'));
    s.press(s.button('All'));
    assert.ok(s.text().includes('warn only'));
    const box = s.one((n) => n.props.style?.position === 'fixed').props.style;
    assert.ok(box.bottom === 56 && !('top' in box), 'REGRESSION: a filter low on the screen dropped its list off it');
    s.press(s.button('All'));
    assert.ok(!s.text().includes('warn only'));
});

test('AM9 a document’s ⋯: a press elsewhere shuts its menu, and so does the ⋯ again', () => {
    globalThis.Node = Node; const pg = page();
    const doc = { id: 'x1', name: 'Proposal', ext: 'pdf', category: 'Note', sizeKb: 10, ownerId: 'user_me', ownerName: 'Me', links: [], modifiedAt: '2026-12-01T12:00:00Z' };
    const value = { documents: [doc], accounts: [], contacts: [], opportunities: [], tasks: [], activities: [], userRole: 'Admin', escapeBlocked: () => false, settings: { users: [] } };
    const s = mount(() => createElement(app().AppProvider, { value }, createElement(app().DocumentsTab)), { nodeOf: () => Object.assign(new Node(), { offsetWidth: 150, offsetHeight: 120 }) });
    const anchor = button(at(100)), up = () => s.text().includes('Open details');
    const dots = () => { s.one((n) => n.props.title === 'More').props.onClick({ stopPropagation() {}, currentTarget: anchor }); s.settle(); };
    dots(); assert.ok(up());
    pg.fire('mousedown', { type: 'mousedown', target: new Node() }); s.settle();
    assert.ok(!up(), 'REGRESSION: a menu left open over the list');
    dots(); assert.ok(up()); dots(); assert.ok(!up());
});

test('AM10 a row’s ⋯ in Settings: its own row’s menu, moved by another row’s, shut by its own again', () => {
    let m; const One = () => { m = app().useRowMenu(); return null; };
    const s = mount(() => createElement(One)), press = (id) => { m.toggleMenu({ currentTarget: `the ${id} button` }, id); s.settle(); return [m.activeMenu, m.menuAt]; };
    assert.deepEqual([press('a'), press('b'), press('b'), press('b')], [['a', 'the a button'], ['b', 'the b button'], [null, 'the b button'], ['b', 'the b button']]);
});

test('AM6 the house dialog: over everything, clipped round a box that scrolls; a sheet on a phone; the backdrop shuts it, a press in it does not', () => {
    let shut = 0, stopped = 0;
    const box = (isMobile) => mount(() => createElement(app().HouseDialog, { onClose: () => { shut++; }, isMobile, maxWidth: 420 }, 'Sure?'));
    for (const phone of [false, true]) {
        const s = box(phone), [over, dialog, inner] = s.all((n) => n.type === 'div').map((n) => n.props);
        assert.deepEqual([over.style.zIndex, over.style.alignItems], [100100, phone ? 'flex-end' : 'center']);
        assert.deepEqual([dialog.style.overflow, dialog.style.maxHeight, dialog.style.maxWidth, inner.style.overflowY, inner.style.flex, inner.style.minHeight], ['hidden', '90vh', phone ? '100%' : 420, 'auto', '1 1 auto', 0], 'it shrinks to the box, or its buttons are cut off');
        over.onClick(); dialog.onClick({ stopPropagation: () => { stopped++; } });
    }
    assert.deepEqual([shut, stopped], [2, 2]);
    assert.ok(read('src/components/layout/ModalLayer.jsx').includes('<HouseDialog onClose={() => setConfirmModal(null)} isMobile={isMobile} maxWidth={420}>'), 'the confirm: its backdrop is Cancel');
});

test('AM7 the two Filters panels, hung from the page’s corner, scroll inside a short window', () => {
    for (const f of ['AccountsTab', 'PipelineTab']) assert.match(read(`src/Tabs/${f}.jsx`), /position: 'fixed', top: 60, right: 16,[^]{0,260}?maxHeight: 'calc\(100vh - 68px\)', overflowY: 'auto'/, f);
});

// A menu placed by hand starts by measuring its button: who measures is named here, with why.
const MEASURES = {
    'src/components/ui/AnchoredMenu.jsx': [1, 'the one menu'],
    'src/components/ui/TimeDropdown.jsx': [1, 'the time picker: portaled, opens up or down, shut by a scroll'],
    'src/Tabs/settings/people/UsersDetail.jsx': [2, 'the Manager box and a member’s ⋯: portaled, open up or down, shut by a scroll'],
    'src/Tabs/settings/salesProcess/IndustriesDetail.jsx': [1, 'an industry’s ⋯, as a member’s'],
    'src/components/KanbanView.jsx': [2, 'where a card is dropped'],
    'src/utils/touchDrag.js': [1, 'the board’s edge under a finger'],
    'src/hooks/useDraggable.js': [1, 'a window moved'],
    'src/hooks/useListKeys.js': [2, 'the row chosen kept in sight'],
    'src/Tabs/ContactsTab.jsx': [1, 'where the Company view’s panel sticks'],
    'src/Tabs/DispatchTab.jsx': [1, 'how tall the board may be'],
};
const walk = (dir) => readdirSync(new URL('../' + dir, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.(jsx?|mjs)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
test('THE GUARD: a menu hung from a button is AnchoredMenu — whatever else measures an element is named', () => {
    const files = walk('src');
    assert.ok(files.length > 241);
    const found = Object.fromEntries(files.map((f) => [f, read(f).split('.getBoundingClientRect(').length - 1]).filter(([, n]) => n));
    assert.deepEqual(found, Object.fromEntries(Object.entries(MEASURES).map(([f, [n]]) => [f, n]).sort(([a], [b]) => files.indexOf(a) - files.indexOf(b))),
        'a new popup placed by hand: hand AnchoredMenu its button instead');
});

// A menu shuts by clearing the state that keeps it drawn. One whose onClose clears nothing stays up over the page, whatever is
// pressed; the scan names every one, those drawn through a component of their own too (a row's menu handed its onClose).
test('THE GUARD: every menu\'s onClose clears the state it is drawn by', () => {
    const files = walk('src').map((f) => ({ f, src: read(f) })).filter((x) => x.src.includes('<AnchoredMenu')).map((x) => ({ ...x, ast: parse(x.src, { sourceType: 'module', plugins: ['jsx'] }) }));
    const visit = (n, up, seen) => { if (!n || typeof n.type !== 'string') return; seen(n, up); for (const k of Object.keys(n)) for (const c of [n[k]].flat()) if (c && typeof c.type === 'string') visit(c, [...up, n], seen); };
    const handing = new Set(['* AnchoredMenu']), found = new Map(), bad = [];
    const nameOf = (up) => { const v = up.findLast((n) => (n.type === 'VariableDeclarator' || n.type === 'FunctionDeclaration') && /^[A-Z]/.test(n.id?.name || '')); return v?.id.name; };
    // Until no more components are found to hand their own onClose to a menu.
    for (let more = true; more;) {
        more = false;
        for (const { f, src, ast } of files) visit(ast.program, [], (n, up) => {
            const tag = n.type === 'JSXOpeningElement' && n.name.name;
            if (!tag || !(handing.has('* ' + tag) || handing.has(`${f} ${tag}`)) || found.has(`${f}:${n.start}`)) return;
            more = true;
            const v = n.attributes.find((a) => a.name?.name === 'onClose')?.value?.expression, text = v ? src.slice(v.start, v.end) : 'none';
            found.set(`${f}:${n.start}`, text);
            if (text === 'onClose') { handing.add(`${f} ${nameOf(up)}`); return; }
            const said = (name) => new RegExp(`const ${name} = (?:useCallback\\()?([^;]+?)(?:, \\[\\]\\))?;`).exec(src)?.[1] || '';   // a name read as what it is made of
            const state = /^\(\)\s*=>\s*set([A-Z]\w*)\((?:null|false)\)$/.exec(/^\w+$/.test(text) ? said(text) : text)?.[1];
            // What must be so for it to be drawn: the conditions of every && and ?: around it.
            const drawnBy = up.flatMap((p, i) => (p.type === 'LogicalExpression' && up[i + 1] === p.right ? [src.slice(p.left.start, p.left.end)] : p.type === 'ConditionalExpression' && up[i + 1] !== p.test ? [src.slice(p.test.start, p.test.end)] : []));
            if (!state || !drawnBy.some((c) => new RegExp(`\\b${state[0].toLowerCase()}${state.slice(1)}\\b`).test(/^\w+$/.test(c) ? `${c} ${said(c)}` : c))) bad.push(`${f} <${tag} onClose=${text}> drawn by ${JSON.stringify(drawnBy)}`);
        });
    }
    assert.deepEqual(bad, [], 'a menu that nothing shuts');
    assert.equal(found.size, 29, [...found.keys()].join(' '));
});

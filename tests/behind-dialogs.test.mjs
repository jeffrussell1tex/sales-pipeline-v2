// tests/behind-dialogs.test.mjs — what a key, a press and a question do while something is open or unsaved.
//
// UK1-UK2 App's shortcuts, run as written: none acts behind a dialog, "?" included; a key held with Ctrl, Cmd or Alt is the browser's.
// UK3-UK4 the leave guards ask from the edit itself, never the last drawing's copy of it.
// UK5 THE GUARD: a delete's question says an Undo where one is offered, and that there is none where there is none.
// UK6 a member's delete says what keeps them out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { ESCAPE_ORDER, layersAbove, topLayer } from '../src/utils/escapeOrder.js';
import { pendingMoveOf, arrivalOf } from '../src/utils/viewingSlice.js';
import { leavesWork } from '../src/Tabs/settings/shared/leaveGuard.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (s, from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i + from.length); assert.ok(i >= 0 && j > i, from); return s.slice(i + from.length, j); };
const APP = read('src/App.jsx');

// App's key handler, over fakes that say what it did.
const pressed = (key, open = {}, more = {}) => {
    const did = [];
    const say = (name) => () => { did.push(name); };
    const scope = {
        document: { activeElement: null, querySelector: () => null }, layersAbove, topLayer, layersNow: () => open, anyLayerOpen: () => topLayer(open) !== null,
        openLayersRef: { current: open }, navigateToRef: { current: (t) => { did.push(t); return true; } }, sliceNowRef: { current: {} }, sliceSeedOf: () => null,
        setShowShortcuts: say('shortcuts'), setNewDealSeed() {}, setEditingOpp() {}, setShowModal: say('deal'), setAccountRailId: say('account'), setAccountRailMode() {},
        setContactRailId: say('contact'), setContactRailMode() {}, setEditingTask() {}, setTaskRailId: say('task'), setTaskRailMode() {}, setShowSearchResults: say('search'),
        requestOrg: () => 'org_a', stillOrg: () => false, setTimeout: () => 0,
    };
    const run = new Function(...Object.keys(scope), `return (e) => {${cut(APP, '        const handler = (e) => {', "\n        window.addEventListener('keydown', handler);").replace(/\};\s*$/, '')}};`)(...Object.values(scope));
    const e = { key, target: { tagName: 'BODY' }, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...more };
    run(e);
    return { did, taken: e.defaultPrevented };
};
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', 'n', 'a', 'c', 't', 'o', '/', 'f'];

test('UK1 no shortcut acts behind an open guard, dialog, rail or popover; "?" opens the list only where it would be drawn on top', () => {
    for (const k of KEYS) assert.ok(pressed(k).did.length, `${k}: with nothing open it acts`);
    for (const [name] of ESCAPE_ORDER) {
        for (const k of KEYS) assert.deepEqual(pressed(k, { [name]: true }).did, [], `${k} behind ${name}`);
        assert.deepEqual(pressed('?', { [name]: true }).did, layersAbove('shortcuts', { [name]: true }) ? [] : ['shortcuts'], `? with ${name} open`);
    }
    assert.deepEqual(pressed('?', { leaveGuard: true }).did, [], 'REGRESSION: the list opened under "Unsaved changes", unseen until it closed');
    assert.deepEqual(pressed('?', { draggable: true }).did, ['shortcuts'], 'over the deal window it still opens, drawn on top');
});

test('UK2 a key held with Ctrl, Cmd or Alt is the browser\'s: Ctrl+C copies', () => {
    for (const held of ['ctrlKey', 'metaKey', 'altKey']) for (const k of KEYS)
        assert.deepEqual(pressed(k, {}, { [held]: true }), { did: [], taken: false }, `REGRESSION: ${held} ${k} ran the app's shortcut`);
});

test('UK3 a press before App has drawn the edit again is asked: the guard reads the edit, not the last drawing', () => {
    const S = { tab: 'settings', guard: false };
    const dirtyRef = { current: false };
    const say = new Function('settingsDirtyRef', 'drawDirty', `return (${cut(APP, 'const setSettingsDirty = React.useCallback(', ', []);')});`)(dirtyRef, () => {});
    const typedRef = { current: false };
    const scope = { settingsDirtyRef: dirtyRef, settingsTypedRef: typedRef, leavesWork, setGuardNote() {}, activeTab: 'settings', tabClosedRef: { current: () => '' }, setPressNotices() {}, pressNoticeOf() {}, pendingMoveOf, requestOrg: () => 'org_a',
        setPendingNavTab() {}, setNavGuardFailed() {}, setShowNavGuard: (v) => { S.guard = v; }, arrive: (m) => { S.tab = arrivalOf(m, 'org_a').tab; } };
    const go = new Function(...Object.keys(scope), `return (${cut(APP, 'const navigateTo = React.useCallback(', ', [activeTab, arrive]);')});`)(...Object.values(scope));   // one drawing's
    say(true);   // the panel's edit; App not drawn again
    assert.equal(go('home'), false);
    assert.deepEqual(S, { tab: 'settings', guard: true }, 'REGRESSION: the edit dropped, unasked');
    say(false);
    typedRef.current = true;   // text typed and not added (state §0.411)
    assert.equal(go('home'), false, 'REGRESSION: typed text dropped, unasked');
    typedRef.current = false;
    assert.equal(go('home'), true);
});

test('UK4 Settings\' own guard likewise: Back, another card and the Price book ask on an edit the page has not drawn yet', () => {
    const av = read('src/Tabs/AdminView.jsx');
    // Each through the one askLeave, as written (state §0.411).
    for (const [name, end, close] of [['openQuotesPriceBook', '\n    };', '}'], ['openItem', ';\n', ''], ['onBack', ';\n', '']]) for (const over of ['dirty', 'typed']) {
        const did = [];
        const scope = { settingsDirtyRef: { current: over === 'dirty' }, settingsTypedRef: { current: over === 'typed' }, leavesWork, setGuardFailed() {}, setGuardNote() {}, settingsDirty: false, setLeaveGuard: () => did.push('asked'), setActiveItem: () => did.push('left'), setActiveTab: () => did.push('left'),
            setSettingsDirty() {}, setPanelNote() {}, localStorage: { setItem() {} } };
        new Function(...Object.keys(scope), `const askLeave = ${cut(av, 'const askLeave = ', '\n    };')}};\nreturn (${cut(av, `const ${name} = `, end)}${close});`)(...Object.values(scope))({ id: 'x' });
        assert.deepEqual(did, ['asked'], `REGRESSION: ${name} left the panel, its ${over} work dropped unasked`);
    }
});

const HELD = [
    ['src/Tabs/SalesManagerTab.jsx', 'Remove SPIFF '],     // a draft's row, off the page only until Save
    ['src/Tabs/QuotesTab.jsx', 'Delete this product?'],   // nothing calls it: OPEN_ITEMS 4.8, the unused product delete — goes with it
];
test('UK4b the edit reaches that guard: read with ?., a missing ref asks nothing', () => {
    assert.ok(read('src/Tabs/SettingsTab.jsx').includes(' settingsDirtyRef={settingsDirtyRef}'), 'Settings hands it on');
    assert.ok(APP.includes('        settingsDirtyRef, setSettingsDirty, settingsSaveRef,'), 'the context holds it');
    // …and the typed text's, which AdminView and useTyped read from the context themselves (state §0.411).
    assert.ok(APP.includes('        settingsTypedRef, guardNote, setGuardNote,') && read('src/Tabs/AdminView.jsx').includes("const { loads, settingsTypedRef, guardNote = null, setGuardNote = () => {} } = useApp();"));
});

test('UK5 THE GUARD: every delete\'s question says "to undo" where its Undo is offered, and "cannot be undone" where none is', () => {
    const files = readdirSync(new URL('../src', import.meta.url), { recursive: true }).map((f) => `src/${f.replaceAll('\\', '/')}`).filter((f) => /\.jsx?$/.test(f));
    const wrong = [], asked = [];
    for (const f of files) {
        const src = read(f);
        if (!src.includes('showConfirm(')) continue;
        const walk = (n) => {
            if (!n || typeof n !== 'object') return;
            if (Array.isArray(n)) { n.forEach(walk); return; }
            const name = n.type === 'CallExpression' && (n.callee.name ?? n.callee.property?.name);
            if (name === 'showConfirm' && n.arguments.length > 1) {
                const words = src.slice(n.arguments[0].start + 1, n.arguments[0].end - 1);
                if (/^(Delete|Permanently delete|Remove) /.test(words) && !HELD.some(([file, head]) => f === file && words.startsWith(head))) {
                    asked.push(f);
                    const undo = src.slice(n.arguments[1].start, n.arguments[1].end).includes('softDelete(');
                    if (words.includes('to undo.') !== undo || words.includes('cannot be undone') === undo) wrong.push(`${f}:${n.loc.start.line} ${words}`);
                }
            }
            for (const k of Object.keys(n)) if (k !== 'loc') walk(n[k]);
        };
        walk(parse(src, { sourceType: 'module', plugins: ['jsx'] }).program);
    }
    assert.equal(asked.length, 17, `the deletes that ask (${asked.length})`);
    assert.deepEqual(wrong, []);
});

test('UK6 a member\'s delete, on the page and in the row\'s menu: an active one is told to deactivate instead, a deactivated one to leave them so', () => {
    const asked = [...read('src/Tabs/settings/people/UsersDetail.jsx').matchAll(/showConfirm\((`Permanently delete [^`]*`), async/g)].map((m) => m[1]);
    assert.equal(asked.length, 2);
    for (const words of asked) {
        const say = (status) => new Function('user', 'u', 'status', `return ${words};`)({ name: 'Bo' }, { name: 'Bo', status }, status);
        assert.match(say('Active'), /^Permanently delete Bo\? .*come back as a new Sales Rep\. To take away their access, deactivate them instead\.$/);
        assert.match(say('Deactivated'), /come back as a new Sales Rep\. To keep them out, leave them deactivated\.$/, 'REGRESSION: told to deactivate one who is');
    }
});

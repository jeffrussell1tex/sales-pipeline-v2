// tests/app-shell.test.mjs
//
// State §0.400, guide §18b214 — the app around the screens: what loads, whose session it is, and an org switch (the batch
// plan's step 56; Jeff, 21 Dec: "keep fixing while I am away").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page, CLERK } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { ask, load, TURNED_OFF } from './gates/engine.mjs';
import { readList, loadsReducer, loadsBanner, turnedOffIn, askableOf, LOAD_WAIT_MS, NO_LOADS } from '../src/utils/listLoads.js';
import { setRequestOrg } from '../src/utils/storage.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const turns = async (k = 6) => { for (let i = 0; i < k; i++) await new Promise((r) => setImmediate(r)); };
let built;
const app = () => (built ??= bundleOf(`export { AuditDetail } from './src/Tabs/settings/audit/AuditDetail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { memberSeen, default as PerMember } from './src/components/PerMember.jsx';
    export { default as ListsGate } from './src/components/ui/ListsGate.jsx';
    import React, { useState } from 'react';
    export const Typed = () => { const [v, setV] = useState(''); return <input aria-label="Box" value={v} onChange={e => setV(e.target.value)} />; };`));
const quietly = async (run) => { const was = console.error; console.error = () => {}; try { return await run(); } finally { console.error = was; } };
// One list's loads over the app's own reducer: each request held until it is answered.
const loading = () => {
    const h = { state: NO_LOADS, rows: null, asks: [], gen: { current: 0 }, begun: 0 };
    h.report = (org, ev) => { h.state = loadsReducer(h.state, ev === undefined ? org : { org, ...ev }); };
    h.load = () => readList('contacts', { read: () => new Promise((ok) => h.asks.push(ok)), take: (r) => { h.rows = r; }, gen: h.gen, report: h.report });
    h.of = () => h.state.lists.contacts;
    return h;
};
const answer = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body), headers: new Map() });

test('AS1 a load out half a minute says so, offers Try again, and is no failure: its answer still lands', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    setRequestOrg('org_a');
    const h = loading(), first = h.load();
    await turns();
    t.mock.timers.tick(LOAD_WAIT_MS - 1);
    assert.deepEqual([h.of().slow, askableOf(h.state.lists, ['contacts'])], [undefined, []]);
    const gate = (asked = []) => { page(); return mount(() => createElement(app().ListsGate, { loads: h.state.lists, lists: ['contacts'], onRetry: (n) => asked.push(n) })); };
    assert.ok(!gate().text().includes('Try again'));
    t.mock.timers.tick(1);
    assert.deepEqual(h.of(), { read: false, out: true, error: null, auth: false, slow: true });
    assert.equal(loadsBanner(h.state.lists), null, 'REGRESSION: a slow phone is told its lists failed');
    const asked = [], screen = gate(asked);
    assert.ok(screen.text().startsWith('Loading contacts… The server has not answered yet.'), screen.text());
    screen.press(screen.button('Try again'));
    assert.deepEqual(asked, [['contacts']]);
    h.asks[0](answer(200, { contacts: [{ id: 'c1' }] })); await settled(first);
    assert.deepEqual([h.rows, h.of()], [[{ id: 'c1' }], { read: true, out: false, error: null, auth: false }]);
    // Asked again: the new load starts its own wait, and the first answer says nothing.
    const again = loading(), one = again.load(); await turns(); t.mock.timers.tick(LOAD_WAIT_MS);
    const two = again.load(); await turns();
    assert.equal(again.of().slow, undefined, 'the load asked again is not slow yet');
    again.asks[0](answer(200, { contacts: [{ id: 'old' }] })); await settled(one);
    assert.equal(again.rows, null);
    again.asks[1](answer(200, { contacts: [] })); await settled(two);
    t.mock.timers.tick(LOAD_WAIT_MS);
    assert.deepEqual([again.rows, again.of().slow], [[], undefined], 'a load that ended says nothing later');
    // Another org since: nothing said of it.
    const away = loading(); away.load(); await turns(); setRequestOrg('org_b'); t.mock.timers.tick(LOAD_WAIT_MS);
    assert.equal(away.of().slow, undefined);
    setRequestOrg('org_a');
    // The profile waits by the same rule.
    const src = read('src/App.jsx');
    assert.ok(src.includes('        const ended = sayIfSlow(meStill, say);\n        return readMyProfile(') && src.includes('            .finally(ended);\n'));
});

test('AS2 a member turned off while working is told so by the next list read — never "sign in again" — and every load\'s endpoint says why', async () => {
    await quietly(async () => {
        setRequestOrg('org_a');
        const h = loading();
        const go = async (status, body) => { const p = h.load(); await turns(); h.asks.at(-1)(answer(status, body)); await settled(p); };
        await go(403, { error: 'Your access to this organization has been turned off.', code: 'deactivated' });
        assert.deepEqual([h.of().auth, h.of().off, turnedOffIn(h.state.lists)], [false, true, true]);
        await go(403, { error: 'Not a member.' });
        assert.deepEqual([h.of().auth, h.of().off, turnedOffIn(h.state.lists)], [true, undefined, false], 'a sign-in no longer valid is still one, and the last load\'s mark is gone');
        await go(403, { error: 'x', code: 'deactivated' });
        h.load(); await turns();
        assert.equal(turnedOffIn(h.state.lists), false, 'asked again: not known until it answers');
        await go(500, { error: 'x', code: 'deactivated' });
        assert.equal(h.of().off, undefined);
    });
    const src = read('src/App.jsx');
    assert.ok(src.includes('    const offHere = turnedOffIn(loads);\n    React.useEffect(() => { if (offHere && activeOrgId) setAccessRevokedOrg(activeOrgId); }, [offHere, activeOrgId]);'));
    // The endpoints the app loads from, read off its own loaders.
    const files = ['src/App.jsx', ...['useOpportunities', 'useAccounts', 'useContacts', 'useTasks', 'useActivities', 'useQuotes', 'useDocuments', 'useSettings'].map((n) => `src/hooks/${n}.js`), 'src/utils/documentsStorage.js'];
    const asked = new Set();
    for (const f of files) for (const [, n] of read(f).matchAll(/read: \(\) => dbFetch\((?:includeInactive\s*\? )?['`]\/\.netlify\/functions\/([a-z-]+)/g)) asked.add(n);
    for (const n of ['settings', 'users', 'documents']) asked.add(n);
    assert.equal(asked.size, 12, [...asked].sort().join(', '));
    const silent = [];
    for (const f of asked) { const x = await ask(await load(f), f, { method: 'GET' }, TURNED_OFF); if (x.status !== 403 || x.code !== 'deactivated' || x.asked) silent.push(`${f}: ${x.status} ${x.code}`); }
    assert.deepEqual(silent, [], 'REGRESSION: a member turned off is told to sign in again');
});

test('AS3 Rotate secret: the window that will show the new secret covers the page from the press, and closes when the server refuses', async () => {
    const DEST = { id: 'd1', name: 'Datadog', url: 'https://x.example/a', format: 'JSON', enabled: true, lastStatus: null };
    const over = (put) => {
        page(); app().setRequestOrg('org_a');
        const st = { run: null };
        globalThis.window.__getClerkToken = async () => 't';
        globalThis.fetch = async (u, o) => (o?.method === 'PUT' ? new Promise((ok) => { st.put = () => ok(put); }) : answer(200, /audit-stream/.test(u) ? { destinations: [DEST] } : { entries: [], logs: [], events: [] }));
        st.screen = mount(() => createElement(app().AppProvider, { value: { showConfirm: (_w, run) => { st.run = run; }, registerLayer() {}, unregisterLayer() {}, localLayerBlocked: () => false, settings: { users: [] } } }, createElement(app().AuditDetail, { onBack() {} })));
        return st;
    };
    const covers = (s) => s.all((n) => n.type === 'div' && n.props.style?.position === 'fixed' && n.props.style?.inset === 0);
    const real = globalThis.fetch;
    try {
        const st = over(answer(200, { destination: DEST, newSecret: 'whsec_new' }));
        await st.screen.turns(8);
        const rotate = st.screen.all((n) => n.type === 'button' && /Rotate/.test(st.screen.textOf(n)))[0];
        assert.ok(rotate, st.screen.text().slice(0, 600));
        st.screen.press(rotate);
        assert.equal(covers(st.screen).length, 0, 'nothing until it is confirmed');
        const done = st.run(); await st.screen.turns();
        assert.equal(covers(st.screen).length, 1, 'REGRESSION: the page stood free while the rotate was out — a tab pressed lost the new secret');
        assert.ok(st.screen.textOf(covers(st.screen)[0]).includes('Rotating the secret…') && !st.screen.text().includes('I have stored it'));
        st.put(); await settled(done); await st.screen.turns();
        assert.ok(st.screen.all((n) => n.type === 'input' && n.props.value === 'whsec_new').length === 1 && !st.screen.text().includes('Rotating the secret…'));
        st.screen.press(st.screen.button('I have stored it'));
        assert.equal(covers(st.screen).length, 0);
        const no = over(answer(404, { error: 'That destination is gone.' }));
        await no.screen.turns(8);
        no.screen.press(no.screen.all((n) => n.type === 'button' && /Rotate/.test(no.screen.textOf(n)))[0]);
        const end = no.run(); await no.screen.turns(); no.put(); await settled(end); await no.screen.turns();
        assert.equal(covers(no.screen).length, 0);
        assert.ok(no.screen.text().includes('That destination is gone.'));
    } finally { globalThis.fetch = real; }
});

test('AS4 one App per member: another member in the same page starts from nothing; a sign-out and the same member\'s return keep it', () => {
    const { memberSeen, PerMember, Typed } = app();
    const walk = (...ids) => ids.reduce(memberSeen, { id: null, turn: 0 }).turn;
    assert.deepEqual([walk(null, 'A'), walk('A', null, 'A'), walk('A', 'B'), walk('A', null, 'B'), walk('A', 'B', 'A')], [0, 0, 1, 1, 2]);
    const over = (...then) => {
        page(); let id = 'A';
        const own = CLERK.useAuth;
        CLERK.useAuth = () => ({ ...own(), userId: id });   // the signed-in member, as Clerk says it
        try {
            const s = mount(() => createElement(PerMember, {}, createElement(Typed)));
            s.type(s.labelled('Box'), 'typed');
            for (const next of then) { id = next; s.settle(); }
            return s.labelled('Box').props.value;
        } finally { CLERK.useAuth = own; }
    };
    assert.deepEqual([over(null, 'A'), over('B'), over(null, 'B')], ['typed', '', ''], "REGRESSION: the last member's screen under the next one's name");
});

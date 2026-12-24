// §0.175 (Jeff: "push dev and start the next batch") — an action begun in one
// org changes nothing after a switch. §0.173 checked every LOAD against the org
// that asked (§18b66.2) and §0.174 put back what was open on a switch (§18b67);
// an ACTION's answer still landed after both. A save's answer appended to the
// list on screen and re-opened forms; a delete offered Undo for the last org's
// rows once its DELETE landed; Log from calendar opened with the last org's
// events. And a request an action sent after the switch carried the NEW org's
// token: a lead's convert, or an Undo's restore, wrote the last org's rows into
// the org on screen.
//
// The rule, scanned over all of src (a parse, not a regex): after an async
// boundary — an `await`, the start of a .then/.catch/.finally or timer callback,
// a loop that awaits — the org is checked (`stillOrg`) before the action sets
// shared state or sends a write. Shared state: the 116 values App puts back on a
// switch (useOrgBoundState) and the shared lists. A late GET needs no check —
// its answer is dropped by the load's own (§0.173).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from '@babel/parser';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

const SHARED_LISTS = ['setOpportunities', 'setAccounts', 'setContacts', 'setTasks', 'setActivities', 'setCoachingNotes',
    'setDocuments', 'setQuotes', 'setProducts', 'setLeads', 'setSpiffClaims',
    'setSettings'];   // the org's settings and roster
const orgBoundSetters = () => {
    const out = new Set();
    for (const f of ['src/hooks/useModalState.js', 'src/hooks/useUIState.js', 'src/hooks/useCalendarState.js']) {
        for (const m of read(f).matchAll(/const \[(\w+),\s+(set\w+)\]\s+= useOrgBoundState\(resets, /g)) out.add(m[2]);
    }
    return out;
};

// Files whose own useState IS the shared state; anywhere else a setter declared
// by the file's own useState is that component's local state, not the shared one.
const OWNERS = /^src\/(App\.jsx|hooks\/[^/]+\.js)$/;

const srcFiles = () => {
    const out = [];
    const walk = (dir) => {
        for (const e of readdirSync(new URL(dir, ROOT), { withFileTypes: true })) {
            const p = dir + e.name;
            if (e.isDirectory()) walk(p + '/');
            else if (/\.(jsx?|mjs)$/.test(e.name)) out.push(p);
        }
    };
    walk('src/');
    return out;
};

const isFn = (n) => n && /^(ArrowFunctionExpression|FunctionExpression|FunctionDeclaration|ObjectMethod|ClassMethod)$/.test(n.type);
const isLoop = (n) => n && /^(ForStatement|ForOfStatement|ForInStatement|WhileStatement|DoWhileStatement)$/.test(n.type);
const ASYNC_CB = /^(then|catch|finally)$/;
// The org check in use: stillOrg (§0.173). The profile load's own (§0.163) and useSettings' (§0.162) are it too since §0.296.
const CHECK = /stillOrg\(/;
const WRITE_METHOD = /^(POST|PUT|PATCH|DELETE)$/;

// A callback a component calls after an await: what the parent does with it — set
// a list, open a record — happens late too. Closing and progress callbacks do not.
const CALLBACK = /^on(?!(Close|Cancel|Back|Progress|Error)$)[A-Z]\w*$/;

// A write request: dbWrite, or dbFetch — or a fetch handed in (fetchFn) — with a
// non-GET method in its options literal.
// Helpers that send a write of their own: the client audit row, the SMS (src/App.jsx,
// src/hooks/useOpportunities.js, useTasks.js), and the settings senders
// (src/Tabs/settings/shared/saveSettings.js — state §0.225, JB2-11). Called after a switch,
// each would carry the new org's token. The calendar-event POSTs (fireActivityCalendarEvent,
// fireCalendarEvent) are gone since §0.246 (docs/design/refusal-sweep 7c) — their names
// retired here, named in the state section.
const WRITING_HELPERS = /^(addAudit|putSettings|writeSettings|addToSettingsList|uploadNewDocument|uploadNewVersion)$/;

const writeRequest = (call, helpers = new Set()) => {
    const c = call.callee;
    if (c.type !== 'Identifier') return null;
    if (c.name === 'dbWrite') return 'dbWrite';
    if (WRITING_HELPERS.test(c.name)) return c.name;
    if (helpers.has(c.name)) return c.name;
    if (c.name !== 'dbFetch' && c.name !== 'fetchFn') return null;
    const opts = call.arguments[1];
    if (!opts || opts.type !== 'ObjectExpression') return null;
    const m = opts.properties.find((p) => p.key && (p.key.name === 'method' || p.key.value === 'method'));
    if (!m) return null;
    if (m.value.type === 'StringLiteral') return WRITE_METHOD.test(m.value.value) ? `dbFetch ${m.value.value}` : null;
    return 'dbFetch (computed method)';
};

// Can an await run before a point? Both in one function, the await ending first,
// and not on another branch of an if, a ?: or a switch (a try's catch and finally
// run after its block's awaits, so they count).
const runsBefore = (aw, pt) => {
    if (aw.end > pt.start) return false;
    let i = 0;
    while (i < aw.path.length && i < pt.path.length && aw.path[i] === pt.path[i]) i++;
    const lca = aw.path[i - 1];
    const a = aw.path[i], p = pt.path[i];
    if (!lca || !a || !p) return true;
    // An await on an if's branch that always leaves (its block ends in return or
    // throw) never runs before what follows the if: `if (!res.ok) { await …; return; }`.
    const leaves = (n) => n && (/^(ReturnStatement|ThrowStatement)$/.test(n.type)
        || (n.type === 'BlockStatement' && n.body.length > 0 && /^(ReturnStatement|ThrowStatement)$/.test(n.body[n.body.length - 1].type)));
    for (let k = i; k < aw.path.length - 1; k++) {
        const n = aw.path[k], child = aw.path[k + 1];
        if (n.type === 'IfStatement' && (child === n.consequent || child === n.alternate) && leaves(child)) return false;
    }
    if (lca.type === 'IfStatement' || lca.type === 'ConditionalExpression') return !((a === lca.consequent && p === lca.alternate) || (a === lca.alternate && p === lca.consequent));
    if (lca.type === 'SwitchStatement') return a === lca.discriminant;   // another case is another branch
    return true;
};

// The right side of an && or || in an if's or a ?:'s test was asked wherever the point is reached: of an && by the consequent, of an || by
// what is past it; or its left asks only whether a check was handed (`stillOrg && !stillOrg()`).
const asked = (c, k, pt) => {
    const n = c.path[k];
    if (n.left.type === 'Identifier' && n.left.name === 'stillOrg') return true;
    const at = c.path.findLastIndex((x, j) => j < k && x.type !== 'LogicalExpression');
    const top = c.path[at];
    if (!top || !/^(IfStatement|ConditionalExpression)$/.test(top.type) || c.path[at + 1] !== top.test) return false;
    return (n.operator === '&&') === pt.path.includes(top.consequent);
};
// Does an org check stand on the way from `from` (a late boundary) to the point? One on a branch the point is not on — an if's or a ?:'s, a catch,
// a callback, a loop that may run no pass — counts only when the boundary is inside that branch too.
const checkedOnWay = (checks, from, pt) => checks.some((c) => {
    if (c.start < from.end || c.end > pt.start) return false;
    let i = 0;
    while (i < c.path.length && i < pt.path.length && c.path[i] === pt.path[i]) i++;
    for (let k = i - 1; k < c.path.length - 1; k++) {
        const n = c.path[k], child = c.path[k + 1];
        const maybe = (n.type === 'IfStatement' && child !== n.test) || (n.type === 'ConditionalExpression' && child !== n.test)
            || (n.type === 'LogicalExpression' && child === n.right && !asked(c, k, pt)) || (n.type === 'TryStatement' && child === n.handler)
            || (n.type === 'SwitchStatement' && child !== n.discriminant) || (isLoop(n) && child === n.body) || (isFn(n) && k >= i);
        if (maybe && !(from.path && from.path.includes(child))) return false;
    }
    return true;
});

const sharedSetters = () => {
    const shared = orgBoundSetters();
    for (const s of SHARED_LISTS) shared.add(s);
    return shared;
};

// Every late set or write in src that no org check precedes.
export const scan = () => {
    const shared = sharedSetters();
    return srcFiles().flatMap((file) => scanText(file, read(file), shared));
};

// A file's own writing helpers (state §0.283): a function it declares by name whose own body sends a write —
// `const send = (id) => dbWrite(…)` — is a write where it is called, through helpers of helpers too. §0.282 put each
// delete hook's DELETE behind one sender; the scan saw no write in the loop, and its org check survived the harness.
// Since §0.284 a function wrapped in useCallback is read as itself, and `seed` names writers the file takes from
// elsewhere (takenWriters) — a helper of the file's that calls one sends a write too.
const isUseCallback = (c) => (c.type === 'Identifier' && c.name === 'useCallback')
    || (c.type === 'MemberExpression' && c.object.type === 'Identifier' && c.object.name === 'React' && c.property.name === 'useCallback');
const fnOf = (init) => (isFn(init) ? init
    : (init && init.type === 'CallExpression' && isUseCallback(init.callee) && isFn(init.arguments[0])) ? init.arguments[0] : null);
const localHelpers = (ast, seed, acts) => {
    const decls = [];   // [name, body]
    const walk = (n) => {
        if (!n || typeof n.type !== 'string') return;
        if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && fnOf(n.init)) decls.push([n.id.name, fnOf(n.init).body]);
        if (n.type === 'FunctionDeclaration' && n.id) decls.push([n.id.name, n.body]);
        for (const k of Object.keys(n)) {
            if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
            const v = n[k];
            if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v);
        }
    };
    walk(ast.program);
    const helpers = new Set(seed);
    const has = (n, body) => {
        if (!n || typeof n.type !== 'string') return false;
        if ((n.type === 'CallExpression' || n.type === 'OptionalCallExpression') && acts(n, helpers, body)) return true;
        for (const k of Object.keys(n)) {
            if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
            const v = n[k];
            if (Array.isArray(v) ? v.some((c) => has(c, body)) : (v && typeof v.type === 'string' && has(v, body))) return true;
        }
        return false;
    };
    for (let grew = true; grew;) {
        grew = false;
        for (const [name, body] of decls) if (!helpers.has(name) && has(body, body)) { helpers.add(name); grew = true; }
    }
    return helpers;
};
export const localWriters = (ast, seed = new Set()) => localHelpers(ast, seed, writeRequest);
// And its helpers that set shared state with no org check of their own before it (§0.448): `const close = () => setShowPicker(false)`,
// called late, was a point the scan did not see.
const localSetters = (ast, src, isShared) => localHelpers(ast, new Set(), (call, helpers, body) => call.callee.type === 'Identifier'
    && (isShared(call.callee.name) || helpers.has(call.callee.name)) && !CHECK.test(src.slice(body.start, call.start)));

// Writers handed across files (state §0.284; §0.283's review (a) and (c)): a screen takes `handleSaveContact` from
// useApp(), and App takes it from useContacts() — the function sends a write in another file, so a scan of the
// screen's own writers saw nothing late. The contact rail awaited its duplicate check and then called it with no
// org check; the handler takes the org at its own start, so after a switch it wrote in the org switched to.
const parseFile = (file) => parse(read(file), { sourceType: 'module', plugins: ['jsx'] });
const walkAll = (n, f) => {
    if (!n || typeof n.type !== 'string') return;
    f(n);
    for (const k of Object.keys(n)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach((c) => walkAll(c, f)); else if (v && typeof v.type === 'string') walkAll(v, f);
    }
};
// Each hook of src/hooks, by its name: the writers its file declares. Every hook there is an `export function`
// (a test below holds that each one the folder exports is read here).
let hookCache = null;
export const hookWriters = () => {
    if (hookCache) return hookCache;
    hookCache = new Map();
    for (const e of readdirSync(new URL('src/hooks/', ROOT), { withFileTypes: true })) {
        if (!/\.jsx?$/.test(e.name)) continue;
        const ast = parseFile('src/hooks/' + e.name);
        const writers = localWriters(ast);
        walkAll(ast.program, (n) => {
            if (n.type === 'FunctionDeclaration' && n.id && /^use[A-Z]/.test(n.id.name)) hookCache.set(n.id.name, writers);
        });
    }
    return hookCache;
};
// The names a file takes, by destructuring, from a hook's call or useApp(): local name → the writer's own name.
const taken = (ast, from) => {
    const out = new Map();
    walkAll(ast.program, (n) => {
        if (n.type !== 'VariableDeclarator' || !n.init || n.init.type !== 'CallExpression' || n.init.callee.type !== 'Identifier') return;
        const set = from(n.init.callee.name);
        if (!set) return;
        if (n.id.type === 'ObjectPattern') {
            for (const p of n.id.properties) {
                if (p.type !== 'ObjectProperty') continue;
                const key = p.key.name || p.key.value;
                const local = p.value.type === 'Identifier' ? p.value.name : (p.value.type === 'AssignmentPattern' && p.value.left.type === 'Identifier') ? p.value.left.name : null;
                if (local && set.has(key)) out.set(local, key);
            }
        } else if (n.id.type === 'Identifier') out.set('@' + n.id.name, n.init.callee.name);   // kept whole: a spread of it
    });
    return out;
};
// The writers App hands its screens (appContextValue): App's own and the hooks', by the key a screen reads.
export const contextWritersIn = (ast, hooks) => {
    const fromHooks = taken(ast, (name) => hooks.get(name));
    const own = localWriters(ast, new Set([...fromHooks.keys()].filter((k) => !k.startsWith('@'))));
    const out = new Set();
    walkAll(ast.program, (n) => {
        if (n.type !== 'VariableDeclarator' || n.id.name !== 'appContextValue' || !n.init || n.init.type !== 'ObjectExpression') return;
        for (const p of n.init.properties) {
            if (p.type === 'SpreadElement' && p.argument.type === 'Identifier') {
                const hook = fromHooks.get('@' + p.argument.name);   // ...documentsHook — the hook's writers, by their names
                if (hook) for (const w of hooks.get(hook)) out.add(w);
            } else if (p.type === 'ObjectProperty' && p.value.type === 'Identifier' && own.has(p.value.name)) out.add(p.key.name || p.key.value);
        }
    });
    return out;
};
let ctxCache = null;
export const contextWriters = () => (ctxCache ||= contextWritersIn(parseFile('src/App.jsx'), hookWriters()));
// The writers one file takes from elsewhere: from useApp() (a screen) or a hook's call (App, a hook of hooks).
export const takenWriters = (ast) => {
    const hooks = hookWriters();
    const ctx = contextWriters();
    const out = new Set();
    for (const [local, key] of taken(ast, (name) => (name === 'useApp' ? ctx : hooks.get(name)))) if (!local.startsWith('@')) out.add(local);
    return out;
};

// One file's late sets and writes that no org check precedes.
export const scanText = (file, src, shared = sharedSetters()) => {
    const out = [];
    {
        const owner = OWNERS.test(file);
        const local = new Set(owner ? [] : [...src.matchAll(/const \[\w+,\s*(set\w+)\]\s*=\s*(?:React\.)?useState\(/g)].map((m) => m[1]));
        const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
        const helpers = localWriters(ast, takenWriters(ast));
        const isShared = (name) => shared.has(name) && !local.has(name);
        const setters = localSetters(ast, src, isShared);
        const points = [];   // { node, what, fn, path }
        const checks = [];   // each stillOrg(...) call: { start, end, path }
        const visit = (node, path, fns, parent) => {
            if (!node || typeof node.type !== 'string') return;
            let pushedFn = false;
            if (isFn(node)) {
                let lateCb = false;
                if (parent && (parent.type === 'CallExpression' || parent.type === 'OptionalCallExpression') && parent.arguments.includes(node)) {
                    const c = parent.callee;
                    if ((c.type === 'MemberExpression' || c.type === 'OptionalMemberExpression') && c.property && ASYNC_CB.test(c.property.name)) lateCb = true;
                    if (c.type === 'Identifier' && /^(setTimeout|setInterval)$/.test(c.name)) lateCb = true;
                }
                fns.push({ node, lateCb, awaits: [], depth: path.length });
                pushedFn = true;
            }
            const here = [...path, node];
            // The settings senders answer only in the org that asked — after a switch none of them
            // settles (src/Tabs/settings/shared/saveSettings.js: putSettings, and since §0.225 writeSettings,
            // addToSettingsList and takeLatestSettings, since §0.408 listToSend) — so awaiting one opens no window. Since §0.226 a
            // panel's panelStale too (src/Tabs/settings/shared/usePanelRevs.js): it settles only through
            // AdminView's takeLatestSettings, or at once, awaiting nothing, where no AdminView holds the panel. Since §0.448 a
            // document's create and new version too: documentsStorage's uploads never settle once the org has changed (run below).
            const settles = !(node.argument && (node.argument.type === 'CallExpression' || node.argument.type === 'OptionalCallExpression')
                && /^(putSettings|writeSettings|addToSettingsList|takeLatestSettings|listToSend|panelStale|createDocument|addDocumentVersion)$/.test(node.argument.callee.name));
            if (node.type === 'AwaitExpression' && fns.length && settles) fns[fns.length - 1].awaits.push({ end: node.end, path: here });
            // x?.() is an OptionalCallExpression (state §0.207): the merge hook's four late sets and audit rows were
            // invisible to a scan of CallExpression alone.
            if ((node.type === 'CallExpression' || node.type === 'OptionalCallExpression') && fns.length) {
                const name = node.callee.type === 'Identifier' ? node.callee.name : null;
                if (name === 'stillOrg') checks.push({ start: node.start, end: node.end, path: here });
                const what = (name && (isShared(name) || setters.has(name))) ? name
                    : (name && CALLBACK.test(name)) ? name : writeRequest(node, helpers);
                if (what) points.push({ node, what, fn: fns[fns.length - 1], fns: [...fns], path: here });
            }
            for (const key of Object.keys(node)) {
                if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra') continue;
                const v = node[key];
                if (Array.isArray(v)) v.forEach((c) => visit(c, here, fns, node));
                else if (v && typeof v.type === 'string') visit(v, here, fns, node);
            }
            if (pushedFn) fns.pop();
        };
        visit(ast.program, [], [], null);
        for (const pt of points) {
            const fn = pt.fn;
            const at = { start: pt.node.start, path: pt.path };
            // 1. each await in the point's own function that can run before it
            let from = fn.awaits.filter((aw) => runsBefore(aw, at));
            // 2. a loop around the point, inside its function, that awaits: every pass after the first is late
            if (!from.length) {
                const awaiting = pt.path.slice(fn.depth).filter((n) => isLoop(n) && fn.awaits.some((aw) => aw.path.includes(n)));
                if (awaiting.length) from = [{ end: awaiting[awaiting.length - 1].body.start, path: pt.path }];
            }
            // 3. inside an async callback (at any depth): its start
            if (!from.length) {
                for (let i = pt.fns.length - 1; i >= 0; i--) if (pt.fns[i].lateCb) { from = [{ end: pt.fns[i].node.start, path: pt.path }]; break; }
            }
            if (from.every((f) => checkedOnWay(checks, f, at))) continue;
            const line = src.split('\n')[pt.node.loc.start.line - 1].trim();
            out.push({ file, at: pt.node.loc.start.line, what: pt.what, line });
        }
    }
    return out;
};

// Late points that are not an action's answer — each read here, with why, as
// { file, line: a substring of the point's line, why }. A click's short handoff to the tab it opens checks the org.
const ALLOWED = [
    { file: 'src/Tabs/settings/salesProcess/FunnelStagesDetail.jsx', line: 'await afterLatest();', why: 'reads the list through its setter and hands the same copy back; save() throws tookLatest only in the org that asked' },
];

test('after an await or in an async callback, the org is checked before shared state is set or a write is sent', () => {
    const misses = scan().filter((v) => !ALLOWED.some((a) => a.file === v.file && v.line.includes(a.line)));
    assert.deepEqual(misses.map((v) => `${v.file}:${v.at} ${v.what} — ${v.line.slice(0, 110)}`), [],
        'an answer that lands after a switch sets the new org\'s screen, or sends a write with its token — check `stillOrg(askedOrg)` first');
});

test('T1 — the scan sees an optional call — x?.() after an await, and p?.then(() => …) — as it sees a plain one (state §0.207: the merge hook\'s four were invisible to it)', () => {
    const late = (src) => scanText('src/hooks/useMade.js', src).map((v) => v.what);
    assert.deepEqual(late('export const f = async () => { await x(); setAccounts?.([]); };'), ['setAccounts']);
    assert.deepEqual(late('export const f = () => { p?.then(() => setAccounts([])); };'), ['setAccounts']);
    assert.deepEqual(late('export const f = () => { p?.then(() => { addAudit?.(\'merge\', \'account\'); }); };'), ['addAudit']);
    assert.deepEqual(late('export const f = async () => { const askedOrg = requestOrg(); await x(); if (!stillOrg(askedOrg)) return; setAccounts?.([]); };'), [], 'checked first: none');
});

test('T2 — the scan sees a write sent through the file\'s own helper — in an awaiting loop, after an await, through a helper of a helper (state §0.283: §0.282\'s one sender per delete hook hid the DELETE loop\'s org check)', () => {
    const late = (src) => scanText('src/hooks/useMade.js', src).map((v) => v.what);
    const send = 'const send = (id) => dbWrite(`/x?id=${id}`, { method: \'DELETE\' });';
    assert.deepEqual(late(`export const f = async (rows) => { ${send} for (const r of rows) { await send(r); } };`), ['send'], 'a write in an awaiting loop');
    assert.deepEqual(late(`export const f = async () => { ${send} await x(); await send(1); };`), ['send'], 'a write after an await');
    assert.deepEqual(late(`export const f = async () => { ${send} const again = (id) => send(id); await x(); again(1); };`), ['again'], 'a helper of a helper');
    // Declared before the helper it calls (the review): found only by localWriters' second pass — a single pass misses it.
    assert.deepEqual(late(`export const f = async () => { const again = (id) => send(id); ${send} await x(); again(1); };`), ['again'], 'a helper declared before the one it calls');
    assert.deepEqual(late(`export const f = async (rows) => { const askedOrg = requestOrg(); ${send} for (const r of rows) { if (!stillOrg(askedOrg)) return; await send(r); } };`), [], 'checked first: none');
    assert.deepEqual(late('export const f = async () => { const fmt = (x) => String(x); await x(); fmt(1); };'), [], 'a helper that sends nothing: none');
    // The two delete hooks as written: each one sender, each loop checked before its DELETE.
    for (const file of ['src/hooks/useContacts.js', 'src/hooks/useAccounts.js']) {
        assert.ok(localWriters(parse(read(file), { sourceType: 'module', plugins: ['jsx'] })).has('send'), `${file}: its sender is a write`);
    }
});

test('T3 — the scan sees a write handed across files — a writer a screen takes from useApp(), or App from a hook, called late (state §0.284: the contact rail\'s Save, the documents link and unlink loops)', () => {
    const late = (src) => scanText('src/components/Made.jsx', src).map((v) => v.what);
    const ctx = contextWriters();
    for (const w of ['handleSaveContact', 'handleDeleteContacts', 'handleSaveQuote', 'addAudit', 'linkDocument', 'unlinkDocument', 'removeDocument']) assert.ok(ctx.has(w), `${w}: a writer the app hands its screens`);
    for (const w of ['showConfirm', 'loadContacts', 'setContactRailId', 'getSubAccounts', 'downloadDoc']) assert.ok(!ctx.has(w), `${w}: sends no write`);
    const take = 'const { handleSaveContact, showConfirm } = useApp();';
    assert.deepEqual(late(`export default function R() { ${take} const s = async () => { await x(); await handleSaveContact({}, {}); }; }`), ['handleSaveContact'], 'a context writer after an await');
    assert.deepEqual(late('export default function R() { const { handleSaveContact: save } = useApp(); const s = async () => { await x(); save({}); }; }'), ['save'], 'taken under another name');
    assert.deepEqual(late('export default function R() { const { unlinkDocument } = useApp(); const s = async (ls) => { for (const l of ls) { await unlinkDocument(1, l); } }; }'), ['unlinkDocument'], 'in an awaiting loop');
    assert.deepEqual(late(`export default function R() { ${take} const go = (d) => handleSaveContact(d, {}); const s = async () => { await x(); go({}); }; }`), ['go'], 'through the screen\'s own helper');
    assert.deepEqual(late(`export default function R() { ${take} const s = async () => { await x(); showConfirm('Sure?'); }; }`), [], 'a context name that sends nothing: none');
    assert.deepEqual(late(`export default function R() { ${take} const s = async () => { const askedOrg = requestOrg(); await x(); if (!stillOrg(askedOrg)) return; await handleSaveContact({}, {}); }; }`), [], 'checked first: none');
    assert.deepEqual(late('export default function A() { const { handleSaveContact } = useContacts({}); const s = async () => { await x(); handleSaveContact({}); }; }'), ['handleSaveContact'], 'a writer taken from a hook\'s call');
    assert.deepEqual(late('export default function A() { const send = useCallback(async (id) => dbWrite(`/x?id=${id}`, { method: \'DELETE\' }), []); const s = async () => { await x(); send(1); }; }'), ['send'], 'the file\'s own writer wrapped in useCallback');
    // The review's survivors: each a wrong version of the read that today's tree alone would not show.
    assert.deepEqual(late('export default function A() { const send = React.useCallback(async () => dbWrite(\'/x\', { method: \'PUT\' }), []); const s = async () => { await x(); send(); }; }'), ['send'], 'wrapped in React.useCallback');
    assert.deepEqual(late('export default function R() { const { handleSaveContact = null } = useApp(); const s = async () => { await x(); handleSaveContact({}, {}); }; }'), ['handleSaveContact'], 'taken with a default');
    const app = parse([
        'export default function App() {',
        '  const { handleSaveContact } = useContacts({});',
        '  const documentsHook = useDocuments({});',
        '  const save = async () => { await dbWrite(\'/x\', { method: \'PUT\' }); };',
        '  const look = () => 1;',
        '  const appContextValue = { saveIt: save, saveContact: handleSaveContact, lookIt: look, ...documentsHook };',
        '}',
    ].join('\n'), { sourceType: 'module', plugins: ['jsx'] });
    const made = contextWritersIn(app, hookWriters());
    for (const k of ['saveIt', 'saveContact', 'linkDocument', 'unlinkDocument']) assert.ok(made.has(k), `${k}: a writer, by the key a screen reads`);
    for (const k of ['save', 'handleSaveContact', 'lookIt', 'look']) assert.ok(!made.has(k), `${k}: not a key a screen reads as a writer`);
});

test('T4 — the check stands on the way to the point (§0.448): one in a catch, on a branch the point is not on, or after a later await alone counts for nothing; a helper that sets shared state, and a document\'s upload, are points', () => {
    const late = (body) => scanText('src/hooks/useMade.js', `export const f = async (a) => { ${body} };`).map((v) => v.what);
    const NO = 'if (!stillOrg(askedOrg)) return;';
    for (const [name, body, want] of [
        ['a check in a catch', `await x(); try { await y(); } catch (e) { ${NO} say(e); } setAccounts([]);`, ['setAccounts']],
        ['a check on a branch', `await x(); if (a) { ${NO} say(); } setAccounts([]);`, ['setAccounts']],
        ['a check asked only if a', 'await x(); if (a && !stillOrg(askedOrg)) return; setAccounts([]);', ['setAccounts']],
        ['an await before the branch with the check', `await x(); if (a) { await y(); ${NO} } setAccounts([]);`, ['setAccounts']],
        ['a check in a callback', 'await x(); a.forEach(() => { if (!stillOrg(askedOrg)) say(); }); setAccounts([]);', ['setAccounts']],
        ['a helper that sets', 'const close = () => setAccounts([]); await x(); close();', ['close']],
        ['an upload', 'await x(); await uploadNewDocument(a, {});', ['uploadNewDocument']],
        ['no a, or switched: leaves', 'await x(); if (!a || !stillOrg(askedOrg)) return; setAccounts([]);', []],
        ['a, and not switched: sets', 'await x(); if (a && stillOrg(askedOrg)) setAccounts([]);', []],
        ['the check in its await\'s branch', `if (a) { await x(); ${NO} } setAccounts([]);`, []],
        ['a helper that checks', 'const close = () => { if (stillOrg(askedOrg)) setAccounts([]); }; await x(); close();', []],
    ]) assert.deepEqual(late(body), want, name);
});

test('every hook src/hooks exports is read for its writers — a hook the read skipped would hand its writers to screens unseen', () => {
    const exported = [];
    for (const e of readdirSync(new URL('src/hooks/', ROOT), { withFileTypes: true })) {
        if (!/\.jsx?$/.test(e.name)) continue;
        for (const m of read('src/hooks/' + e.name).matchAll(/export\s+(?:default\s+)?(?:function|const|let)\s+(use[A-Z]\w*)/g)) exported.push(m[1]);
    }
    assert.ok(exported.length >= 27, 'the hooks folder read');   // Moved in §0.287 (a floor with room to spare passes a deletion — the scoped run's survivor): 10 → 20, measured; 27 since §0.448
    const read_ = hookWriters();
    assert.deepEqual(exported.filter((h) => !read_.has(h)), [], 'a hook declared another way than `export function` — read it in hookWriters');
});

// The link picker's Done, run as written (state §0.284, the review): cut by a switch at any of its requests it sends
// nothing more and closes nothing — close() sets the new org's picker state (showDocLinkPicker, its context).
test('the link picker\'s Done, cut by an org switch, sends no further request and never closes the new org\'s picker (run as written)', async () => {
    const src = read('src/components/documents/DocumentLinkPicker.jsx');
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    let init = null;
    walkAll(ast.program, (n) => { if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.id.name === 'done') init = n.init; });
    assert.ok(init, 'done() found');
    const text = src.slice(init.start, init.end);
    const run = async ({ removed = 2, add = true, switchAt = Infinity, refuse = Infinity } = {}) => {
        const sent = [];
        let onScreen = 'org_A', closed = 0;
        const answer = () => { sent.length >= switchAt && (onScreen = 'org_B'); return { ok: sent.length !== refuse }; };
        const scope = {
            busyRef: { current: false }, setBusy: () => {}, close: () => { closed++; },
            selected: add ? { 'account:a1': { type: 'account', recordId: 'a1' } } : {},
            ctx: { documentId: 'doc_1', currentLinks: Array.from({ length: removed }, (_, i) => ({ id: 'dl_' + i, type: 'contact', recordId: 'c' + i })) },
            linkDocument: async (id, links) => { sent.push('link'); return answer(); },
            unlinkDocument: async (id, linkId) => { sent.push(linkId); return answer(); },
            requestOrg: () => onScreen, stillOrg: (o) => !!o && o === onScreen,
        };
        await new Function(...Object.keys(scope), `return (${text});`)(...Object.values(scope))();
        return { sent, closed };
    };
    assert.deepEqual(await run(), { sent: ['link', 'dl_0', 'dl_1'], closed: 1 }, 'no switch: every request, then closed');
    assert.deepEqual(await run({ refuse: 2 }), { sent: ['link', 'dl_0'], closed: 0 }, 'a refusal stops it, open');
    assert.deepEqual(await run({ switchAt: 2 }), { sent: ['link', 'dl_0'], closed: 0 }, 'REGRESSION: a switch while the first unlink was out — the next went with the new org\'s token');
    assert.deepEqual(await run({ switchAt: 3 }), { sent: ['link', 'dl_0', 'dl_1'], closed: 0 }, 'REGRESSION (the review): a switch during the last unlink — close() shut the new org\'s picker');
    assert.deepEqual(await run({ removed: 0, switchAt: 1 }), { sent: ['link'], closed: 0 }, 'a switch during the link alone: nothing closed');
});

// The four points the cross-file read found (state §0.284): as written, each checked; each check taken out, the scan
// reports its call. A check line is found by its own words, once in its file.
test('the contact rail\'s Save and the documents link and unlink loops send nothing after a switch: as written, clean; each check taken out, the scan reports the call (state §0.284)', () => {
    const CASES = [
        ['src/components/rails/ContactRail.jsx', 'if (!stillOrg(askedOrg)) return;   // switched while the check was out', 'handleSaveContact'],
        ['src/components/documents/DocumentLinkPicker.jsx', 'if (!stillOrg(askedOrg)) break;   // the next unlink would carry', 'unlinkDocument'],
        ['src/components/documents/RecordDocuments.jsx', 'if (!stillOrg(askedOrg)) return;   // the next unlink would carry', 'unlinkDocument'],
        ['src/components/documents/RecordDocuments.jsx', 'if (!stillOrg(askedOrg)) return;   // the next link would carry', 'linkDocument'],
    ];
    for (const [file, check, call] of CASES) {
        const src = read(file);
        assert.deepEqual(scanText(file, src).filter((v) => !ALLOWED.some((a) => a.file === v.file && v.line.includes(a.line))), [], `${file}: as written, every late point checked`);
        const lines = src.split('\n');
        const at = lines.map((l, i) => (l.includes(check) ? i : -1)).filter((i) => i >= 0);
        assert.equal(at.length, 1, `${file}: the check "${check}" once`);
        const cut = lines.filter((_, i) => i !== at[0]).join('\n');
        const misses = scanText(file, cut).filter((v) => !ALLOWED.some((a) => a.file === v.file && v.line.includes(a.line)));
        assert.deepEqual(misses.map((v) => v.what), [call], `REGRESSION: ${file} — with "${check}" taken out the scan misses the late ${call}`);
    }
});

test('every allowed late point is still in the code — a stale entry hides nothing', () => {
    const all = scan();
    for (const a of ALLOWED) assert.ok(all.some((v) => v.file === a.file && v.line.includes(a.line)), `stale allowance: ${a.file} ${a.line}`);
});

test('the scanner sees what it is for: a late set, a late write, a write in an awaiting loop, a catch after an await — and not a branch beside one', async () => {
    const fixture = [
        'async function a() { const r = await x(); setAccounts([]); }',                                 // late set
        'async function b() { await x(); await dbWrite("/u", { method: "PUT" }); }',                     // late write
        'async function c(rows) { for (const r of rows) { await dbWrite("/u", {}); } }',                 // write in an awaiting loop
        'async function d() { try { await x(); } catch (e) { setUndoToast(e); } }',                      // a catch after an await
        'async function e(f) { if (f) { await x(); } else { setUndoToast(1); } }',                       // a branch beside: not late
        'async function g() { const r = await x(); if (!stillOrg(o)) return; setAccounts([]); }',       // checked
        'function h() { y().then(() => setLeads([])); }',                                                  // late in a .then
        'async function i() { await putSettings({}); setSettings(s => s); }',                            // putSettings never settles after a switch
        'async function j() { await x(); await writeSettings({}, {}); }',                               // a late settings write (state §0.225)
        'async function k() { await writeSettings({}, {}); setSettings(s => s); }',                     // writeSettings never settles after a switch
        'async function l() { await takeLatestSettings(f); setSettings(s => s); }',                     // nor does takeLatestSettings
        'async function m() { await x(); await putSettings({}); }',                                     // a late putSettings (JB2-11)
        'async function n() { await x(); await addToSettingsList("teams", f, {}); }',                   // a late addition to a list
        'async function o() { await panelStale(e); setSettings(s => s); }',                             // nor does a panel's panelStale (state §0.226)
        'async function p() { await listToSend("teams", f, {}); setSettings(s => s); }',                // nor does listToSend (state §0.408)
    ].join('\n');
    const misses = scanText('src/fixture.js', fixture).map((v) => `${v.at} ${v.what}`);
    assert.deepEqual(misses, ['1 setAccounts', '2 dbWrite', '3 dbWrite', '4 setUndoToast', '7 setLeads', '9 writeSettings', '12 putSettings', '13 addToSettingsList']);
});

// Connected apps' request (state §0.229 — batch 4b-3, step B-3c): the panel reads the app's copy now, so a request's
// answer lands in it (setSettings) — checked against the org that asked first. The file as written is clean; with that
// check taken out, the scan reports the set: the rule holds this file by its check.
test('Connected apps\' request lands in the app\'s copy only in the org that asked: as written, clean; its check taken out, the scan reports the set (state §0.229)', () => {
    const file = 'src/Tabs/settings/integrations/ConnectedAppsDetail.jsx';
    const src = read(file);
    assert.deepEqual(scanText(file, src), [], 'as written: every late set checked');
    const CHECK_LINE = /^[ \t]*if \(!stillOrg\(askedOrg\)\) return;[ \t]*\/\/ answered after a switch[^\r\n]*\r?\n/m;
    assert.equal((src.match(new RegExp(CHECK_LINE.source, 'gm')) || []).length, 1, 'the request\'s check, after its answer is read');
    const unchecked = scanText(file, src.replace(CHECK_LINE, ''));
    assert.deepEqual(unchecked.map((v) => v.what), ['setSettings'], 'REGRESSION: the scan misses a late set into the copy');
    assert.ok(unchecked[0].line.startsWith('setSettings(prev => ({ ...prev, integrationRequests:'), unchecked[0].line);
});

// ── putSettings — run ────────────────────────────────────────────────────────

test('putSettings answers only in the org that asked: after a switch it never settles; without one it answers, and throws on a refusal', async () => {
    const { putSettings } = await import('../src/Tabs/settings/shared/saveSettings.js');
    const { setRequestOrg } = await import('../src/utils/storage.js');
    const PENDING = Symbol('pending');
    const outcome = (pr) => Promise.race([pr.then((v) => ({ v }), (e) => ({ e: e.message })), (async () => { for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r)); return PENDING; })()]);   // pending after 50 turns of the loop (§0.251)
    const tick = () => new Promise((r) => setImmediate(r));   // one turn of the loop, not a timer (§0.251)
    const savedWindow = globalThis.window, savedFetch = globalThis.fetch;
    globalThis.window = { __getClerkToken: async () => 'token' };
    try {
        let release;
        globalThis.fetch = () => new Promise((r) => { release = r; });
        // The request out now, once: answered twice, or before it was sent, the last one's answer would leave this one pending for nothing.
        const out = () => { const r = release; release = null; assert.ok(r, 'the request is out'); return r; };
        const answer = (status, body) => out()(new Response(JSON.stringify(body), { status }));

        setRequestOrg('org_A');                                   // no switch: the answer
        let pr = putSettings({ teams: [] }); await tick(); answer(200, { settings: { ok: 1 } });
        assert.deepEqual(await outcome(pr), { v: { settings: { ok: 1 } } });

        // Moved in §0.264 (the unknown-save rule, Part 5): a 5xx proves nothing — it throws the may-have sentence in
        // full; the server's own refusal (a 4xx in its words) still throws its words.
        pr = putSettings({ teams: [] }); await tick(); answer(500, { error: 'refused' });
        assert.deepEqual(await outcome(pr), { e: 'The settings may have been saved — reload the page to see whether they were: refused' }, 'an answer that proves nothing in the same org throws, for the panel to show');
        pr = putSettings({ teams: [] }); await tick(); answer(400, { error: 'refused' });
        assert.deepEqual(await outcome(pr), { e: 'refused' }, 'a refusal in the same org throws, for the panel to show');

        pr = putSettings({ teams: [] }); await tick();            // a switch while it is out
        setRequestOrg('org_B'); answer(200, { settings: { ok: 1 } });
        assert.equal(await outcome(pr), PENDING, 'the last org\'s answer is not handed to the new org\'s screen');

        setRequestOrg('org_A');
        pr = putSettings({ teams: [] }); await tick();
        setRequestOrg('org_B'); answer(500, { error: 'refused' });
        assert.equal(await outcome(pr), PENDING, 'nor is its refusal — the panel would roll back to the last org\'s settings');

        // A switch while the answer's body is read: the answer came in the asking org.
        let releaseBody = null;
        const bodyRead = () => { const r = releaseBody; releaseBody = null; assert.ok(r, 'the body is being read'); r(); };
        const slowBody = (ok, status, body) => out()({ ok, status, json: () => new Promise((r) => { releaseBody = () => r(body); }) });
        setRequestOrg('org_A');
        pr = putSettings({ teams: [] }); await tick(); slowBody(true, 200, { settings: { ok: 1 } }); await tick();
        setRequestOrg('org_B'); bodyRead();
        assert.equal(await outcome(pr), PENDING, 'a switch during the body read: the answer still goes nowhere');

        setRequestOrg('org_A');
        pr = putSettings({ teams: [] }); await tick(); slowBody(false, 500, { error: 'refused' }); await tick();
        setRequestOrg('org_B'); bodyRead();
        assert.equal(await outcome(pr), PENDING, 'nor a refusal whose body is read across the switch');
    } finally {
        globalThis.window = savedWindow; globalThis.fetch = savedFetch;
        const { setRequestOrg } = await import('../src/utils/storage.js');
        setRequestOrg(null);
    }
});

// ── An import, an upload — run ───────────────────────────────────────────────

test('the bulk client stops before its next chunk once the org that started the import is not on screen — no chunk with the new org\'s token', async () => {
    const { makeBulkClient, BULK_CHUNK, ORG_SWITCHED } = await import('../src/utils/bulkClient.js');
    const rows = Array.from({ length: BULK_CHUNK * 2 + 5 }, (_, i) => ({ id: 'r' + i }));
    let sent = 0, onScreen = 'org_A';
    const fetchFn = async (url, opts) => {
        sent++;
        onScreen = 'org_B';                                       // the switch lands while the first chunk is out
        const chunk = JSON.parse(opts.body);
        return { ok: true, json: async () => (opts.method === 'POST' ? { insertedIds: chunk.map((r) => r.id) } : { updated: chunk.length }) };
    };
    const bulk = makeBulkClient(fetchFn);
    const still = () => onScreen === 'org_A';

    const posted = await bulk.postNew('/x', rows, { stillOrg: still });
    assert.equal(sent, 1, 'one chunk went out, before the switch');
    assert.equal(posted.landed.length, BULK_CHUNK, 'what landed is reported');
    assert.equal(posted.error, ORG_SWITCHED);

    sent = 0; onScreen = 'org_A';
    const put = await bulk.putBulk('/x', rows, { stillOrg: still });
    assert.equal(sent, 1);
    assert.equal(put.error, ORG_SWITCHED);

    sent = 0; onScreen = 'org_A';
    const unasked = await bulk.postNew('/x', rows);               // a caller that hands no check: every chunk, as before
    assert.equal(sent, 3);
    assert.equal(unasked.error, null);
});

test('an upload cut by an org switch after its presign stops there and never settles — the bytes and the record are never sent', async () => {
    const { uploadNewDocument, uploadNewVersion } = await import('../src/utils/documentsStorage.js');
    const { setRequestOrg } = await import('../src/utils/storage.js');
    const PENDING = Symbol('pending');
    const outcome = (pr) => Promise.race([pr.then((v) => ({ v }), (e) => ({ e: e.message })), (async () => { for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r)); return PENDING; })()]);   // pending after 50 turns of the loop (§0.251)
    const file = { name: 'contract.pdf', size: 2048, type: 'application/pdf' };
    // Node has no XMLHttpRequest: an upload that went on to the bytes would throw.
    assert.equal(typeof globalThis.XMLHttpRequest, 'undefined');
    try {
        for (const [label, run] of [
            ['a new document', (f) => uploadNewDocument(f, { file, name: 'Contract' })],
            ['a new version', (f) => uploadNewVersion(f, { file, documentId: 'doc_1' })],
        ]) {
            const asked = [];
            const dbFetch = async (url) => {
                asked.push(url);
                setRequestOrg('org_B');                           // the switch lands while the presign is out
                return { ok: true, json: async () => ({ storageKey: 'k', uploadUrl: 'https://r2.example/put', version: 2 }) };
            };
            setRequestOrg('org_A');
            assert.equal(await outcome(run(dbFetch)), PENDING, `${label}: stops after the presign`);
            assert.equal(asked.length, 1, `${label}: no record request after the switch`);
        }
    } finally {
        setRequestOrg(null);
    }
});

// ── Scanned ──────────────────────────────────────────────────────────────────

test('the modals and rails remount on an org switch — eleven of them stay mounted while hidden and kept the last org\'s drafts', () => {
    const app = read('src/App.jsx');
    assert.ok(app.includes("<ModalLayer key={activeOrgId || 'no-org'} />"));
    assert.equal(app.split('<ModalLayer').length - 1, 1, 'one ModalLayer');
});

test('the Home calendar\'s loading flag is cleared only by the fetch of the org on screen', () => {
    const app = read('src/App.jsx');
    const fn = app.slice(app.indexOf('const fetchCalendarEvents = async () => {'), app.indexOf('// Log from Calendar handlers'));
    assert.ok(fn.includes('if (stillOrg(askedOrg)) setCalendarLoading(false);'), 'the last org\'s fetch leaves the new org\'s flag alone');
    assert.ok(!/finally \{\s*setCalendarLoading\(false\);/.test(fn));
});

test('no array callback is handed a comparison instead of a function — `prev.filter(c.id !== x)` threw on every refused restore', () => {
    const bad = [];
    for (const file of srcFiles()) {
        const src = read(file);
        const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
        const visit = (node) => {
            if (!node || typeof node.type !== 'string') return;
            if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.property
                && /^(filter|map|find|findIndex|some|every|forEach)$/.test(node.callee.property.name)) {
                const arg = node.arguments[0];
                if (arg && /^(BinaryExpression|LogicalExpression|UnaryExpression)$/.test(arg.type)) bad.push(`${file}:${node.loc.start.line}`);
            }
            for (const key of Object.keys(node)) {
                if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra') continue;
                const v = node[key];
                if (Array.isArray(v)) v.forEach(visit);
                else if (v && typeof v.type === 'string') visit(v);
            }
        };
        visit(ast.program);
    }
    assert.deepEqual(bad, []);
});

// tests/unused-bindings.test.mjs — nothing is declared that nothing reads (state §0.448; guide §18b260).
//
// Every import, const, let, function, class, key taken out of an object, item taken out of a list, state setter and prop
// in src/, netlify/functions/, db/ and scripts/ is read somewhere, by scope, not by name: a second `users` in another
// function does not count. And App hands on nothing no screen takes: its context, its hooks' answers, a component's props.
//
// Left out on purpose: a plain parameter and a catch's error (an argument's place is the caller's), and a key beside a
// rest — `const { id, ...rest } = row` takes `id` out. What is written and never read is unread. A function read only by
// itself is unread. JSX reads React: the tests compile it so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';

const ROOT = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8');
const walkDir = (d) => readdirSync(new URL(d, ROOT), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkDir(`${d}${e.name}/`) : /\.(m?js|jsx|ts)$/.test(e.name) ? [d + e.name] : []));
const treeOf = (src, ts = false) => parse(src, { sourceType: 'module', attachComment: false, plugins: [ts ? 'typescript' : 'jsx'] }).program;
const isNode = (v) => v && typeof v.type === 'string';
const kids = (n, f) => { for (const k in n) { if (k === 'loc' || k === 'extra') continue; const v = n[k]; if (Array.isArray(v)) { for (const c of v) if (isNode(c)) f(c, k); } else if (isNode(v)) f(v, k); } };
const each = (n, f) => { f(n); kids(n, (c) => each(c, f)); };
const isFn = (n) => /Function|^(Object|Class|ClassPrivate)Method$/.test(n.type);

// The bindings of a source nothing reads: "name@line".
function unreadIn(program) {
    const all = [], scopes = new Map();
    const scope = (up, fn) => ({ up, fn, names: new Map() });
    const add = (sc, id, node, more) => { if (!sc.names.has(id.name)) { const b = { name: id.name, line: id.loc.start.line, node, reads: [], ...more }; sc.names.set(id.name, b); all.push(b); } };
    const pattern = (p, sc, node, more) => {
        if (!p) return;
        if (p.type === 'Identifier') add(sc, p, node, more);
        else if (p.type === 'ObjectPattern') { const rest = p.properties.some((x) => x.type === 'RestElement'); for (const x of p.properties) x.type === 'RestElement' ? pattern(x.argument, sc, node, { ...more, aside: false }) : pattern(x.value, sc, node, { ...more, aside: rest }); }
        else if (p.type === 'ArrayPattern') p.elements.forEach((e) => pattern(e, sc, node, { ...more, aside: false }));
        else pattern(p.left || p.argument || p.parameter, sc, node, more);
    };
    const declare = (n, sc, up) => {
        let inner = sc;
        const out = up?.type.startsWith('Export');
        if (n.type === 'Program') inner = scope(null, true);
        else if (isFn(n)) {
            if (n.type === 'FunctionDeclaration' && n.id) add(sc, n.id, n, { own: true, aside: out });
            inner = scope(sc, true);
            if (n.type === 'FunctionExpression' && n.id) add(inner, n.id, n, { aside: true });
            for (const p of n.params) pattern(p, inner, n, { aside: true });
        } else if (n.type.startsWith('Class') && n.id) { add(sc, n.id, n, { own: true, aside: out || n.type === 'ClassExpression' }); inner = scope(sc, false); }
        else if (/^(For\w*|Block|Switch)Statement$/.test(n.type) && !(up && isFn(up))) inner = scope(sc, false);
        else if (n.type === 'CatchClause') { inner = scope(sc, false); pattern(n.param, inner, n, { aside: true }); }
        else if (n.type === 'ImportDeclaration') for (const s of n.specifiers) add(sc, s.local, s, {});
        else if (n.type === 'VariableDeclaration') { let to = sc; if (n.kind === 'var') while (!to.fn) to = to.up; for (const d of n.declarations) pattern(d.id, to, d, { own: d.init && isFn(d.init), aside: out }); }
        if (inner !== sc) scopes.set(n, inner);
        kids(n, (c) => declare(c, inner, n));
    };
    declare(program, null, null);
    const reads = (name, sc, at) => { for (let s = sc; s; s = s.up) if (s.names.has(name)) { s.names.get(name).reads.push(at); return; } };
    // A pattern reads only its defaults and computed keys; assigning to a name reads nothing.
    const taken = (p, sc) => {
        if (!p) return;
        if (p.typeAnnotation) use(p.typeAnnotation, sc, p);
        if (p.type === 'Identifier') return;
        if (p.type === 'AssignmentPattern') { taken(p.left, sc); use(p.right, sc, p); }
        else if (p.type === 'ObjectPattern') for (const x of p.properties) { if (x.computed) use(x.key, sc, x); taken(x.value || x.argument, sc); }
        else if (p.type === 'ArrayPattern') p.elements.forEach((e) => taken(e, sc));
        else if (p.type === 'RestElement') taken(p.argument, sc);
        else use(p, sc, null);
    };
    const use = (n, sc, up, key) => {
        const inner = scopes.get(n) || sc;
        if (n.type === 'Identifier') return reads(n.name, sc, n.start);
        if (n.type === 'JSXIdentifier') { if ((up.type === 'JSXOpeningElement' && /^[A-Z]/.test(n.name)) || (up.type === 'JSXMemberExpression' && key === 'object')) reads(n.name, sc, n.start); return; }
        if (n.type === 'JSXElement' || n.type === 'JSXFragment') reads('React', sc, n.start);
        if (n.type === 'ImportDeclaration' || n.type === 'MetaProperty' || /^(Break|Continue)Statement$/.test(n.type)) return;
        if (n.type === 'ExportNamedDeclaration' && n.source) return;
        if (n.type === 'VariableDeclarator') { taken(n.id, sc); if (n.init) use(n.init, sc, n); return; }
        if (n.type === 'AssignmentExpression') { taken(n.left, sc); if (n.left.type === 'Identifier' && (/^(\?\?|\|\||&&)=$/.test(n.operator) || (up.type !== 'ExpressionStatement' && n.operator !== '='))) reads(n.left.name, sc, n.start); use(n.right, sc, n); return; }
        if (n.type === 'UpdateExpression' && n.argument.type === 'Identifier') { if (up.type !== 'ExpressionStatement' && key !== 'update') reads(n.argument.name, sc, n.start); return; }
        if (isFn(n)) { if (n.computed) use(n.key, sc, n); for (const p of n.params) taken(p, inner); for (const t of [n.returnType, n.typeParameters]) if (t) use(t, inner, n); if (n.body) use(n.body, inner, n); return; }
        kids(n, (c, k) => {
            if ((k === 'property' || k === 'key') && !n.computed && c.type === 'Identifier') return;   // a member's or a key's name
            if (k === 'exported' || k === 'label' || (k === 'id' && c.type === 'Identifier') || (k === 'param' && (taken(c, inner), true))) return;
            if (k === 'left' && /^For(In|Of)/.test(n.type) && c.type !== 'VariableDeclaration') return taken(c, inner);
            use(c, inner, n, k);
        });
    };
    use(program, null, null);
    return all.filter((b) => !b.aside && !b.reads.some((at) => !(b.own && at >= b.node.start && at < b.node.end))).map((b) => `${b.name}@${b.line}`);
}
const unread = (src, ts) => unreadIn(treeOf(src, ts)).map((s) => s.replace(/@.*/, ''));

const FILES = ['src/', 'netlify/functions/', 'db/', 'scripts/'].flatMap(walkDir).filter((f) => f !== 'scripts/mutate-import.mjs' && !f.startsWith('scripts/patch-'));
const TREES = new Map(FILES.map((f) => [f, treeOf(read(f), f.endsWith('.ts'))]));
const SRC = [...TREES].filter(([f]) => f.startsWith('src/'));

// Kept, each with its reason. A name here that is read now fails: take it out.
const KEPT = {
    'src/App.jsx handleLogFromCalendar': 'Log from calendar is wired by the batch plan\'s step 118 (Q114 A)',
};
// The same step's half in App's context: its state and its read, taken by no screen yet.
const KEPT_HANDED = /^(set)?(logFromCal|LogFromCal|loggedCalendarIds|LoggedCalendarIds)|^fetchLogFromCalEvents$/;

test('UB1 RUN on made-up sources: what is unread, by scope', () => {
    assert.deepEqual(unread("import a, { b as c, d } from 'x'; import * as n from 'y'; d();"), ['a', 'c', 'n']);
    assert.deepEqual(unread('const { a, b: c, d = 1 } = f(); const [s, setS] = g(); s; let w = 0; w = 2; w += 1; w++; use(d);'), ['a', 'c', 'setS', 'w']);
    assert.deepEqual(unread('const { id, ...rest } = row; use(rest); const { x, ...none } = row;'), ['none'], 'a key beside a rest is left out on purpose; the rest itself is not');
    assert.deepEqual(unread('function again() { again(); } const twice = () => twice(); class K {} export function out() {} export const o = 1;'), ['again', 'twice', 'K']);
    assert.deepEqual(unread('const users = 1; function f() { const users = 2; return users; } f();'), ['users'], 'another function\'s own name is no read of this one');
    assert.deepEqual(unread('const P = ({ a, b }) => <i a={a}/>; const Q = 1, R = {}; <R.Row Q="x"/>; <P/>;'), ['b', 'Q'], 'a prop\'s name reads nothing');
    assert.deepEqual(unread("import React from 'react'; export const E = () => <b/>;"), []);
    assert.deepEqual(unread('let i = 0; const x = i++; const o = { x }; o.k; for (const q of [1]) q; try {} catch (e) {} export const g = (ev, k = x) => 1;'), [], 'a plain parameter and a catch\'s error are not asked');
    assert.deepEqual(unread('let t; const stop = setTimeout(() => clearTimeout(stop)); [t] = [1]; ({ t } = o);'), ['t'], 'a value its own later run reads is read');
    assert.deepEqual(unread('let done; export const f = () => { done ??= g(); };'), [], 'a run-once value: `??=` reads it to decide');
    assert.deepEqual(unread("import type { A, B, C, D, E } from 'x'; export const a: A = 1; export function f(b: B): C { return b; } export const g = ({ d }: D) => d;", true), ['E'], 'a type read only where it is written on a name is read');
});

test('UB2 THE GUARD: every import, const, let, function, key, item, setter and prop is read', () => {
    let names = 0;
    const found = [];
    for (const [f, tree] of TREES) for (const u of unreadIn(tree)) { names += 1; const [name, line] = u.split('@'); if (!KEPT[`${f} ${name}`]) found.push(`${f}:${line} ${name}`); }
    assert.deepEqual(found, [], 'declared and read by nothing: take it out, or name it in KEPT with its reason');
    assert.equal(names, Object.keys(KEPT).length, 'a name in KEPT is read now, or gone: take it out');
    assert.ok(FILES.length >= 560, `the walk sees the code (${FILES.length})`);
});

// ── What App hands on ────────────────────────────────────────────────────────
// Every name a src/ file takes: out of an object, or as a member of one.
const TAKEN = new Map();
for (const [f, tree] of SRC) { const take = (k) => { if (k) TAKEN.set(k, (TAKEN.get(k) || new Set()).add(f)); };
    each(tree, (n) => { if (n.type === 'ObjectPattern') for (const p of n.properties) take(p.key?.name); else if (/MemberExpression$/.test(n.type) && !n.computed) take(n.property.name); }); }
const takenOutside = (f, k) => [...(TAKEN.get(k) || [])].some((g) => g !== f);
const keysOf = (object) => object.properties.map((p) => p.key?.name).filter(Boolean);

test('UB3 App\'s context holds nothing no screen takes, and a hook answers nothing its callers leave', () => {
    let context = null; each(TREES.get('src/App.jsx'), (n) => { if (n.type === 'VariableDeclarator' && n.id.name === 'appContextValue') context = n.init; });
    const keys = keysOf(context);
    assert.ok(keys.length >= 298, `the context is read (${keys.length})`);
    assert.deepEqual(keys.filter((k) => !takenOutside('src/App.jsx', k) && !KEPT_HANDED.test(k)), [], 'handed to every screen and taken by none: take it out of appContextValue');
    const left = [];
    let hooks = 0;
    for (const [f, tree] of SRC.filter(([f]) => f.startsWith('src/hooks/'))) for (const st of tree.body) {
        const fn = st.declaration; if (fn?.type !== 'FunctionDeclaration' || !fn.id.name.startsWith('use')) continue;
        const answer = fn.body.body.findLast((s) => s.type === 'ReturnStatement')?.argument; if (answer?.type !== 'ObjectExpression') continue;
        hooks += 1;
        for (const k of keysOf(answer)) if (!takenOutside(f, k)) left.push(`${fn.id.name} ${k}`);
    }
    assert.deepEqual(left, [], 'a hook\'s answer nobody takes');
    assert.ok(hooks >= 19, `the hooks are read (${hooks})`);
});

test('UB4 no component is handed a prop it does not take', () => {
    const takes = new Map();   // a component's name -> the keys of every component of that name; null where one takes them all
    const heard = (name, p) => { if (!/^[A-Z]/.test(name || '')) return; const was = takes.get(name); if (was === null) return; const one = p?.type === 'AssignmentPattern' ? p.left : p;
        if (!one) takes.set(name, was || new Set()); else if (one.type !== 'ObjectPattern' || one.properties.some((x) => x.type === 'RestElement')) takes.set(name, null); else takes.set(name, new Set([...(was || []), ...keysOf(one)])); };
    for (const [, tree] of SRC) each(tree, (n) => { if (n.type === 'FunctionDeclaration') heard(n.id?.name, n.params[0]); else if (n.type === 'VariableDeclarator') { if (n.init && isFn(n.init)) heard(n.id.name, n.init.params[0]); else if (n.id.type === 'Identifier' && /^[A-Z]/.test(n.id.name)) takes.set(n.id.name, null); } });
    let handed = 0; const lost = [];
    for (const [f, tree] of SRC) each(tree, (n) => { if (n.type !== 'JSXOpeningElement') return; const own = takes.get(n.name.name); if (!own) return;
        for (const a of n.attributes) if (a.type === 'JSXAttribute') { handed += 1; if (!own.has(a.name.name) && !['key', 'ref'].includes(a.name.name)) lost.push(`${f}:${a.loc.start.line} <${n.name.name} ${a.name.name}>`); } });
    assert.deepEqual(lost, [], 'handed and never taken');
    assert.ok(handed >= 5126, `the props are read (${handed})`);
});

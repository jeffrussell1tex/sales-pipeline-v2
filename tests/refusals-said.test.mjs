// tests/refusals-said.test.mjs — THE GUARD: a refusal reaches the member, in the server's words or in fallback words
// (state §0.243, guide §18b125 rule 5, §18b123 rule 4; docs/design/save-cleanup Part 5).
//
// Two shapes said nothing. Twelve throws in four screens were `new Error(data.error)` — an undefined message when the server sent
// no words, an empty banner — after a bare `res.json()`, so a body that was not JSON said "Unexpected token '<'"
// (ExportDetail, ApiKeysDetail, AutomationsDetail, WebhooksDetail); and error states were set that nothing drew (the
// Documents library's `docsError`: a failed read showed "No documents yet"; the Price Book's `productModalError`,
// §0.242). This guard parses every source under src/ (.js, .jsx) and asks:
//   (i)  every useState whose name matches /error|refus/i is READ somewhere in the function that holds it, other than
//        inside its own setter's call; a hook's state that is only handed out (a `use…` function's returned object)
//        is read by its name in some other file under src/, handed on in a shorthand property (App.jsx's context
//        value) being no read — or it is NAMED below with its reason;
//        A hook's state handed out under another key (`settingsLoadError: loadError`) is read by that KEY elsewhere,
//        and a use under a node that binds the name again (a catch param, a function or arrow param, a nested
//        declaration) is not a read of the state; a read in a condition or a hook's dependency list is. A read in
//        another file counts for a handed-out key only where that file TOOK it — the read's nearest binding an object
//        pattern's property of that key (`const { loadError } = useHook()`, `{ loadError: le }`, a component's props) —
//        never a name the file binds itself (a useState, a const or let, a parameter, a catch param, an import);
//   (ii) no `throw new Error(<expr>.error)` without fallback words (`x.error || '…'`), unless NAMED below;
//   (iii) in every source under src/ (SWEPT — since §0.249, docs/design/refusal-sweep Part 12; until then the files the
//        sweep owned: the four Settings panels, BackupDetail, the Documents library and its hook, Dispatch's Vehicles &
//        equipment, and from §0.245 each Part's own), no body read (`res.json()`; since §0.411 `res.blob()` too) before
//        that response's ok check — a check is what decides the path to the read, of the read's own binding (§0.411) —
//        unless NAMED below with its reason — and, where a real check stands where the scan cannot see it, the `check`
//        that must stand before the read;
//   (iv) in every source under src/ (SWEPT, since §0.411; until then the files each Part cleaned), no caught failure is
//        said in its raw words — a caught failure says failureWords(e) — unless NAMED below. Caught: a catch param, the
//        param of a `.catch(fn)` or `.then(ok, fn)` handler, of the callback settingsSaid hands the error to (HANDS_ON) and
//        of a function of the same file called with it — written there, or named and defined in the file; followed
//        through `const x = e`, `x = e`, `e || y` and `a ? e : b`. Its raw words: `.message` or
//        `['message']`, a destructure of `message`, `String(e)`, `new …Error(e)`, `e.toString()`, `${e}`, `e + …`. An
//        argument of a console.* call is exempt (a line no member sees).
// A named one that is gone fails until its name goes (no stale names). Self-tests show each scan catches its shape.
// KNOWN LIMITS (filed, not chased — measured again in §0.411; a source under src/ is named where it stands on one):
//   - scan (i): scopes — `var` hoisted out of a nested block, and a class's name inside its own body, are not bound
//     where the language binds them;
//   - scan (i): a read in another file through a member (`hook.loadError`) is no read of the key — a false alarm, never
//     a miss;
//   - scan (i): a state handed out through a call's argument or a function (`{ k: words(loadError) }`), or in an object
//     built before the return (`const api = { loadError }; return api;`, a useMemo with a block for its body), is no
//     handout — the read counts as an own read in the hook, and nothing elsewhere is asked; nor is one handed out bare or in
//     a list (`return loadError;`, `return [loadError, l];`), by a `? :`, a spread, a getter or Object.freeze (no hook in
//     src/ hands one out so);
//   - scan (i): a hook called in other files alone is read by its KEY there, whoever that file took it from — a plain key
//     (`error`) would pass on any file's; one called in its own file is read there, off its own call (BackupDetail's
//     useRestoreRun), by one caller or more;
//   - scan (iii): a new answer is seen as `res = …` between the check and the read — not one taken by a destructure
//     (`[res] = …`), nor a loop's later round; one given only in an earlier branch voids the check too (a false alarm);
//   - scan (iii): a branch turned round (`res.ok ? null : await res.json()`) is still a check — the count of the reads made on a
//     refused answer holds it, never the line; a check with no landed body read after it (a write that reads none) is not asked
//     which way it points;
//   - scan (iii): a named read's `check` is words in order, not meaning — it holds while those words stand between the
//     start of the reading function (or, `outer`, of the function holding it: App.jsx's `.then(checkOk)` chain until §0.294 — none is named so now) and
//     the read; a named read with no `check` (a helper that reads at any status, a per-invite list read by design)
//     stands on its text alone, so a change to its caller's check is the caller's own pins' to catch;
//   - scan (iii): `.text()`, `.arrayBuffer()` and `.formData()` are not read as body reads — the one in src/ is a File's
//     (src/utils/csvCells.js readCsvFile), no answer's;
//   - scan (iv): an error handed to a function of another file, or to a member's (`api.say(e)`), is that function's to say
//     (failureWords by its own tests); one kept in a state, a ref or an object and drawn later is not
//     followed — the error boundaries (ErrorBoundary, RootBoundary, LayerBoundary) draw theirs from state, by design; and
//     JSON.stringify(e), `e.stack`, `e.cause`, `words.concat(e)`, `[words, e].join()`, Object.assign(e, …), a handler that
//     returns the error (`await f().catch((e) => e)`) and an error no catch caught (an event's, a settled promise's
//     `reason`) are not seen — none in src/ is said so;
//   - scan (iv): a name that held the error and was then given plain words (`w = e; w = failureWords(w);`) still holds it — a
//     false alarm, never a miss.
// RUN: the words (src/utils/refusalWords.js: refusalWords, readRefusal, failureWords), BackupDetail's downloadSnapshot (§0.340),
// handleDownload, handleRunBackup, handleSaveSchedule and the download banner's clear (5b), the create paths' ok-first lines (5a),
// ExportDetail's Pause / Enable and Mark complete refusals; WIRING for 5c and 5d.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { parse } from '@babel/parser';
import { refusalWords, readRefusal, failureWords } from '../src/utils/refusalWords.js';
// Since §0.264 (the unknown-save rule, Part 5): the Settings handlers run here read the rule's helpers — the real ones.
import { maybeSaid, writeRefusalOf, refusalError, unknownOf, saidError, thrownSaid } from '../src/utils/refusalWords.js';
// §0.340: the backup schedule's own rule, run by 5b's schedule save.
import { SCHEDULE_FIELDS, scheduleRefusal, readSchedule } from '../src/utils/backupSchedule.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, a); const j = s.indexOf(b, i + a.length); assert.ok(j > i, b); return s.slice(i, j); };
const order = (s, ...needles) => {
    let at = -1;
    for (const n of needles) { const i = s.indexOf(n, at + 1); assert.ok(i > at, `in order: ${n}`); at = i; }
};

const srcFiles = () => {
    const out = [];
    const walk = (rel) => {
        for (const name of readdirSync(new URL(rel, ROOT))) {
            const p = `${rel}${name}`;
            const st = statSync(new URL(p, ROOT));
            if (st.isDirectory()) walk(`${p}/`);
            else if (/\.(js|jsx)$/.test(name)) out.push(p);
        }
    };
    walk('src/');
    return out.sort();
};
const ast = (src) => parse(src, { sourceType: 'module', plugins: ['jsx'], errorRecovery: false });
const SKIP = new Set(['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments']);
const kids = (n) => Object.keys(n).filter((k) => !SKIP.has(k))
    .flatMap((k) => (Array.isArray(n[k]) ? n[k] : [n[k]])).filter((v) => v && typeof v === 'object' && typeof v.type === 'string');
const FUNCS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod']);

// The bindings a pattern makes (a parameter, a declarator's id, a catch param): { name, by, key } — `by` is
// 'destructure' for an object pattern's property whose value is a plain name (`{ loadError }`, `{ loadError: le }`,
// `{ loadError = '' }`): the value was TAKEN from something else under `key` (a hook's answer, the context, props);
// 'own' for every other binding (a name, an array pattern's element — a useState —, a parameter, a catch param).
const keyName = (q) => (!q.computed && q.key.type === 'Identifier' ? q.key.name : !q.computed && q.key.type === 'StringLiteral' ? q.key.value : null);
const OWN = (name) => ({ name, by: 'own', key: null });
const patternBindings = (p) => {
    if (!p) return [];
    switch (p.type) {
        case 'Identifier': return [OWN(p.name)];
        case 'AssignmentPattern': return patternBindings(p.left);
        case 'RestElement': return patternBindings(p.argument);
        case 'ArrayPattern': return p.elements.flatMap(patternBindings);
        case 'ObjectPattern': return p.properties.flatMap((q) => {
            if (q.type === 'RestElement') return patternBindings(q.argument);
            const v = q.value.type === 'AssignmentPattern' ? q.value.left : q.value;
            const k = keyName(q);
            return v.type === 'Identifier' && k ? [{ name: v.name, by: 'destructure', key: k }] : patternBindings(q.value);
        });
        default: return [];
    }
};
const patternNames = (p) => patternBindings(p).map((b) => b.name);
// The name a declarator's value was called by (`const { error } = useX()`: useX), or null.
const calledIn = (init) => (init && init.type === 'CallExpression' && init.callee.type === 'Identifier' ? init.callee.name : null);
// The bindings a statement list declares directly (let, const, var, a function or class declaration, an import).
const declaredBindingsIn = (stmts) => stmts.flatMap((s) => {
    if (s.type === 'VariableDeclaration') return s.declarations.flatMap((d) => patternBindings(d.id).map((b) => ({ ...b, from: calledIn(d.init) })));
    if ((s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') && s.id) return [OWN(s.id.name)];
    if ((s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration') && s.declaration) return declaredBindingsIn([s.declaration]);
    if (s.type === 'ImportDeclaration') return s.specifiers.map((sp) => OWN(sp.local.name));
    return [];
});
// The bindings a node makes for its own subtree: a function's params (and a function expression's own name), a catch
// param, a program's, a block's or a switch's declarations, a for loop's declared names. A read under a node that binds
// its name is not a read of the outer binding (scan (i) is scope-aware: a `catch (error)` or `(error) => …` reads its
// own `error`); the nearest binding of a read says where its value came from (keysReadIn).
const scopeBindings = (n) => {
    if (FUNCS.has(n.type)) return [...n.params.flatMap(patternBindings), ...(n.type === 'FunctionExpression' && n.id ? [OWN(n.id.name)] : [])];
    switch (n.type) {
        case 'Program': return declaredBindingsIn(n.body);
        case 'CatchClause': return patternBindings(n.param);
        case 'BlockStatement': case 'StaticBlock': return declaredBindingsIn(n.body);
        case 'SwitchStatement': return declaredBindingsIn(n.cases.flatMap((c) => c.consequent));
        case 'ForStatement': return n.init && n.init.type === 'VariableDeclaration' ? declaredBindingsIn([n.init]) : [];
        case 'ForInStatement': case 'ForOfStatement': return n.left.type === 'VariableDeclaration' ? declaredBindingsIn([n.left]) : [];
        default: return [];
    }
};

// Every identifier READ in a node: not a binding (a declared name, a parameter, a destructured name), not a member's
// or an object key's name. `inSetter`: the names of setters whose call the walk is inside. A read is
// { name, node, inSetters, handout, passed, shadowed } — `handout`: the KEY a returned object's property hands the
// value out under in the function `fn` (`return { settingsLoadError: loadError }` hands loadError out as
// settingsLoadError; a shorthand keeps the name); `passed`: a shorthand property's value (`{ docsError }`), which hands
// the name on and draws nothing — App.jsx's context value passed the Price Book's productModalError to every screen,
// and none read it (§0.242); `shadowed`: read under a node (not `root`) that binds the name again; `boundBy`: the
// nearest binding of the name the walk is inside, `root`'s own included ({ name, by, key }, or null when none).
function readsIn(root, fn = null) {
    const out = [];
    const bound = new Map();   // a name bound again by a node the walk is inside → how many such nodes
    const nearest = new Map(); // a name → the bindings of it the walk is inside, innermost last
    const push = (r) => out.push({ ...r, shadowed: (bound.get(r.name) || 0) > 0, boundBy: (nearest.get(r.name) || []).at(-1) || null });
    const keyOf = (p) => (!p.computed && p.key.type === 'Identifier' ? p.key.name : !p.computed && p.key.type === 'StringLiteral' ? p.key.value : null);
    const walk = (n, inSetters, handout) => {
        if (!n || typeof n.type !== 'string') return;
        const binds = scopeBindings(n);
        const names = n === root ? [] : binds.map((b) => b.name);
        for (const x of names) bound.set(x, (bound.get(x) || 0) + 1);
        for (const b of binds) { if (!nearest.has(b.name)) nearest.set(b.name, []); nearest.get(b.name).push(b); }
        try { visit(n, inSetters, handout); } finally {
            for (const x of names) bound.set(x, bound.get(x) - 1);
            for (const b of binds) nearest.get(b.name).pop();
        }
    };
    // Under a returned object's property, whatever the value is worked out from is handed out under its key (§0.411); a call's
    // arguments and a function's body are not (KNOWN LIMITS).
    const keyed = (handout) => (typeof handout === 'string' ? handout : false);
    const visit = (n, inSetters, handout) => {
        switch (n.type) {
            case 'Identifier': push({ name: n.name, node: n, inSetters, handout: typeof handout === 'string' ? handout : false }); return;
            case 'MemberExpression': case 'OptionalMemberExpression':
                walk(n.object, inSetters, keyed(handout)); if (n.computed) walk(n.property, inSetters, false); return;
            case 'ObjectProperty':
                if (n.computed) walk(n.key, inSetters, false);
                if (n.shorthand && n.value.type === 'Identifier') { push({ name: n.value.name, node: n.value, inSetters, handout: handout ? n.value.name : false, passed: true }); return; }
                walk(n.value, inSetters, handout ? (keyOf(n) || false) : false); return;
            case 'ObjectMethod': case 'ClassMethod':
                if (n.computed) walk(n.key, inSetters, false);
                for (const p of n.params) walkPattern(p, inSetters);
                walk(n.body, inSetters, false); return;
            case 'VariableDeclarator': walkPattern(n.id, inSetters); walk(n.init, inSetters, false); return;
            case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression':
                for (const p of n.params) walkPattern(p, inSetters);
                walk(n.body, inSetters, false); return;
            case 'CatchClause': walk(n.body, inSetters, false); return;
            case 'ImportDeclaration': case 'ExportNamedDeclaration':
                if (n.declaration) walk(n.declaration, inSetters, false); return;
            case 'LabeledStatement': case 'BreakStatement': case 'ContinueStatement': if (n.body) walk(n.body, inSetters, false); return;
            case 'JSXAttribute': walk(n.value, inSetters, false); return;
            case 'CallExpression': case 'OptionalCallExpression': {
                const setter = n.callee.type === 'Identifier' ? n.callee.name : null;
                walk(n.callee, inSetters, false);
                const inner = setter ? [...inSetters, setter] : inSetters;
                for (const a of n.arguments) walk(a, inner, false);
                return;
            }
            case 'ReturnStatement':
                { const made = fn && returnsOf(fn).includes(n) ? returnedObject(n.argument) : null; walk(made || n.argument, inSetters, !!made); return; }
            case 'ObjectExpression': for (const p of n.properties) walk(p, inSetters, handout); return;
            default: for (const k of kids(n)) walk(k, inSetters, keyed(handout));
        }
    };
    // A pattern binds its names; only its defaults and computed keys are read.
    const walkPattern = (p, inSetters) => {
        if (!p) return;
        if (p.type === 'AssignmentPattern') { walkPattern(p.left, inSetters); walk(p.right, inSetters, false); return; }
        if (p.type === 'ObjectPattern') { for (const q of p.properties) { if (q.type === 'RestElement') walkPattern(q.argument, inSetters); else { if (q.computed) walk(q.key, inSetters, false); walkPattern(q.value, inSetters); } } return; }
        if (p.type === 'ArrayPattern') { for (const q of p.elements) walkPattern(q, inSetters); return; }
        if (p.type === 'RestElement') { walkPattern(p.argument, inSetters); return; }
        if (p.type === 'Identifier') return;
        walk(p, inSetters, false);   // a member as an assignment target
    };
    walk(root, [], false);
    return out;
}
// The object a return hands out: `return { … }`, or `return useMemo(() => ({ … }), deps)` — its dependencies are no read of
// what it hands out (§0.411) — else null.
function returnedObject(arg) {
    if (!arg) return null;
    if (arg.type === 'ObjectExpression') return arg;
    const c = arg.type === 'CallExpression' ? arg.callee : null;
    const memo = c && ((c.type === 'Identifier' && c.name === 'useMemo')
        || (c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier' && c.object.name === 'React' && c.property.name === 'useMemo'));
    const made = memo && arg.arguments[0] && arg.arguments[0].type === 'ArrowFunctionExpression' ? arg.arguments[0].body : null;
    return made && made.type === 'ObjectExpression' ? made : null;
}
// The return statements of a function itself (not of the functions inside it).
function returnsOf(fn) {
    const out = [];
    const walk = (n) => { if (n.type === 'ReturnStatement') out.push(n); for (const k of kids(n)) if (!FUNCS.has(k.type)) walk(k); };
    if (fn.body.type === 'BlockStatement') walk(fn.body);
    return out;
}
const fnName = (fn, parent) => (fn.id && fn.id.name) || (parent && parent.type === 'VariableDeclarator' && parent.id.type === 'Identifier' ? parent.id.name : '');
const isUseState = (init) => init && init.type === 'CallExpression' && (
    (init.callee.type === 'Identifier' && init.callee.name === 'useState')
    || (init.callee.type === 'MemberExpression' && !init.callee.computed && init.callee.object.type === 'Identifier' && init.callee.object.name === 'React' && init.callee.property.name === 'useState'));

// (i) Every error state of a source: { name, setter, line, fn, hook, reads, handedOut, keys } — `reads`: reads in the
// function that holds it, outside its own setter's call and outside any node that binds its name again; `handedOut`:
// every such read is a hook's returned property; `keys`: the keys it is handed out under.
function errorStatesOf(src) {
    const out = [];
    const walk = (n, fnStack) => {
        let stack = fnStack;
        if (FUNCS.has(n.type)) stack = [...fnStack, n];
        if (n.type === 'VariableDeclarator' && n.id.type === 'ArrayPattern' && isUseState(n.init)) {
            const [v, s] = n.id.elements;
            if (v && v.type === 'Identifier' && /error|refus/i.test(v.name)) {
                const fn = stack[stack.length - 1];
                const setter = s && s.type === 'Identifier' ? s.name : null;
                const reads = (fn ? readsIn(fn.body, fn) : readsIn(n))
                    .filter((r) => r.name === v.name && r.node !== v && !r.shadowed && !(setter && r.inSetters.includes(setter)));
                const hook = !!fn && /^use[A-Z]/.test(fn.__name || '');
                const handedOut = hook && reads.length > 0 && reads.every((r) => r.handout);
                out.push({ name: v.name, setter, line: n.loc.start.line, hook, by: hook ? fn.__name : null, reads: reads.length, handedOut,
                    keys: handedOut ? [...new Set(reads.map((r) => r.handout))] : [] });
            }
        }
        for (const k of kids(n)) {
            if (FUNCS.has(k.type)) k.__name = fnName(k, n);
            walk(k, stack);
        }
    };
    walk(ast(src).program, []);
    return out;
}
// Every name read anywhere in a source — handed on in a shorthand property is no read.
const namesReadIn = (src) => new Set(readsIn(ast(src).program).filter((r) => !r.passed).map((r) => r.name));
// Every KEY a source reads a value under that it TOOK from somewhere else (for a hook's handed-out state): a read (not
// handed on) whose nearest binding is an object pattern's property — `const { loadError } = useHook()`, `{ loadError:
// le }`, a component's `({ loadError })` — reads that property's key. A read of a name the file binds itself — a
// useState, a const or let, a parameter, a catch param, an import — reads no key (§0.243's second fix round: a hook's
// shorthand `{ loadError }` was "read" by any other file's own loadError). With `hook`, only what was taken from a call of it.
const keysReadIn = (src, hook = null) => new Set(readsIn(ast(src).program)
    .filter((r) => !r.passed && r.boundBy && r.boundBy.by === 'destructure' && (!hook || r.boundBy.from === hook)).map((r) => r.boundBy.key));
// (i) over a set of sources ({ file: src }): the states nothing reads — { file, name, line, handedOut, keys } — and how
// many states were seen. A hook's handed-out state is read when another file reads, as taken from elsewhere, one of the
// KEYS it is handed out under (useSettings' loadError was handed out as settingsLoadError until §0.296: App.jsx's settingsLoadError,
// destructured from the hook, reads it; another file's own `loadError` — or its own `settingsLoadError` — does not). A hook
// called in its own file is read there, off its own call, never by another file's key of the name (§0.411).
function unreadStatesIn(sources) {
    const files = Object.keys(sources);
    const readByFile = Object.fromEntries(files.map((f) => [f, keysReadIn(sources[f])]));
    const found = [];
    let states = 0;
    for (const f of files) {
        for (const st of errorStatesOf(sources[f])) {
            states++;
            const takers = !st.handedOut ? [] : sources[f].includes(`= ${st.by}(`) ? [keysReadIn(sources[f], st.by)] : files.filter((g) => g !== f).map((g) => readByFile[g]);
            if (st.reads === 0 || (st.handedOut && !takers.some((keys) => st.keys.some((k) => keys.has(k))))) found.push({ file: f, name: st.name, line: st.line, handedOut: st.handedOut, keys: st.keys });
        }
    }
    return { found, states };
}

// (iii) Every body read (`<res>.json()`, `<res>.blob()`) with no ok check of that response before it in the function that
// reads it: { line, text, name }. Since §0.411 a check is what decides the path to the read, never a mention: a condition
// that, true or false, SAYS the response was ok or was not (`says`) —
//   - of an `if`, a `? :`, a `&&`/`||` or a loop whose branch holds the read; or
//   - of an `if` before the read, in a block that holds the read, whose other branch always leaves (return, throw, break,
//     continue) unless the response was ok: `if (!res.ok) return;` then the read. One that leaves when it was ok (`if (res.ok)
//     return;`) is none: a read past it is a refused body's, named below.
// `if (!res.ok && x) return;` leaves a refusal through, `if (x || res.ok)` lets one in, `console.log(res.ok);` and
// `if (!res.ok) say();` decide nothing: none is a check. A check in a branch the read is not under is none (§0.248's hidden
// shape: the edit's check passed the create's read), nor is one of another binding of the name (an outer `res` checked, a
// loop's own `const res` read), nor is one the response was given a new answer after (`res = await g()`: its own check is
// asked). `bad`: the reads made where the response was not ok. A refusal's own body read under `!res.ok` is checked.
// A body read off no named response cannot be checked and counts.
const BODY_READS = new Set(['json', 'blob']);
const BLOCKS = new Set(['BlockStatement', 'Program', 'StaticBlock', 'SwitchCase']);
const LEAVES = new Set(['ReturnStatement', 'ThrowStatement', 'ContinueStatement', 'BreakStatement']);
const leaves = (s) => !!s && (LEAVES.has(s.type) || (s.type === 'BlockStatement' && s.body.some(leaves))
    || (s.type === 'IfStatement' && leaves(s.consequent) && leaves(s.alternate)));
// Each node's parent, the key it sits under and, in a list, its place.
function parentsOf(program) {
    const up = new Map();
    const link = (n) => {
        for (const k of Object.keys(n)) {
            if (SKIP.has(k)) continue;
            const v = n[k];
            const list = Array.isArray(v) ? v : [v];
            list.forEach((c, i) => { if (c && typeof c === 'object' && typeof c.type === 'string') { up.set(c, { parent: n, key: k, at: Array.isArray(v) ? i : -1 }); link(c); } });
        }
    };
    link(program);
    return up;
}
// The node that binds an identifier's name where it stands — the nearest around it — or null.
const binderOf = (up, id) => {
    for (let x = up.get(id)?.parent; x; x = up.get(x)?.parent) if (scopeBindings(x).some((b) => b.name === id.name)) return x;
    return null;
};
function bodyReadsBeforeOkOf(src) {
    const out = [];
    const lines = src.split('\n');
    const program = ast(src).program;
    const up = parentsOf(program);
    const isMember = (n) => n && (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression') && !n.computed && n.property.type === 'Identifier';
    // What a const of that name was set to, in the block that binds it.
    const constOf = (id) => {
        const list = binderOf(up, id)?.body;
        return (Array.isArray(list) ? list : []).filter((s) => s.type === 'VariableDeclaration' && s.kind === 'const')
            .flatMap((s) => s.declarations).find((d) => d.id.type === 'Identifier' && d.id.name === id.name)?.init || null;
    };
    const blank = (n) => n.type === 'NullLiteral' || (n.type === 'StringLiteral' && !n.value) || (n.type === 'BooleanLiteral' && !n.value);
    // What `n` being true (or false) says of the response: 'ok', 'bad', or null — nothing.
    const says = (n, truth, same, depth = 0) => {
        if (!n || depth > 4) return null;
        if (isMember(n) && n.property.name === 'ok' && n.object.type === 'Identifier' && same(n.object)) return truth ? 'ok' : 'bad';
        if (n.type === 'UnaryExpression' && n.operator === '!') return says(n.argument, !truth, same, depth);
        if (n.type === 'LogicalExpression' && n.operator !== '??') {
            const a = says(n.left, truth, same, depth), b = says(n.right, truth, same, depth);
            if ((n.operator === '&&') === truth) return a || b;   // both sides hold: either may say it
            return a === b ? a : null;                            // one side holds, unknown which: both must say it
        }
        if (n.type === 'BinaryExpression' && /^[=!]==?$/.test(n.operator) && n.right.type === 'BooleanLiteral') {
            return says(n.left, (n.operator[0] === '=') === (truth === n.right.value), same, depth);
        }
        if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'Boolean') return says(n.arguments[0], truth, same, depth);
        // `why = res.ok ? '' : words`: true only where the blank side was not taken; false says nothing (the words may be blank).
        if (n.type === 'ConditionalExpression' && truth) return blank(n.consequent) ? says(n.test, false, same, depth) : blank(n.alternate) ? says(n.test, true, same, depth) : null;
        if (n.type === 'Identifier') return says(constOf(n), truth, same, depth + 1);
        return null;
    };
    // What the nearest check says of the response where it is read: 'ok', 'bad', or null — no check.
    const checked = (id, read) => {
        const binder = binderOf(up, id);
        const same = (x) => x.name === id.name && binderOf(up, x) === binder;
        const anew = given.filter((a) => a.end <= read.start && same(a.left));
        const asks = (test, truth) => (anew.some((a) => a.start >= test.end) ? null : says(test, truth, same));
        let v;
        for (let x = read; x !== program && !FUNCS.has(x.type); x = up.get(x).parent) {
            const { parent: p, key, at } = up.get(x);
            if (p.type === 'IfStatement' || p.type === 'ConditionalExpression') {
                if (key !== 'test' && (v = asks(p.test, key === 'consequent'))) return v;
            } else if (p.type === 'LogicalExpression') {
                if (key === 'right' && p.operator !== '??' && (v = asks(p.left, p.operator === '&&'))) return v;
            } else if ((p.type === 'WhileStatement' || p.type === 'ForStatement') && key === 'body') {
                if (p.test && (v = asks(p.test, true))) return v;
            } else if (BLOCKS.has(p.type) && at >= 0) {
                for (const s of p[key].slice(0, at)) {
                    if (s.type === 'IfStatement' && ((leaves(s.consequent) && asks(s.test, false) === 'ok') || (leaves(s.alternate) && asks(s.test, true) === 'ok'))) return 'ok';
                }
            }
        }
        return null;
    };
    const given = [];   // every `name = …` the walk has passed
    let reads = 0, bad = 0;
    const walk = (n, fnStack) => {
        const stack = FUNCS.has(n.type) ? [...fnStack, n] : fnStack;
        if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier') given.push(n);
        if ((n.type === 'CallExpression' || n.type === 'OptionalCallExpression') && isMember(n.callee) && BODY_READS.has(n.callee.property.name) && n.arguments.length === 0) {
            reads++;
            const obj = n.callee.object;
            const scope = stack.length ? stack[stack.length - 1] : program;
            const verdict = obj.type === 'Identifier' ? checked(obj, n) : null;
            if (verdict === 'bad') bad++;
            if (!verdict) {
                // `at` the read's place in the source, `from` its function's start — for a named site's `check` (below);
                // `outer` the start of the function holding that one (§0.249: a `.then(r => r.json())` after a chain's
                // own check; no shipped read since §0.294).
                const holder = stack.length > 1 ? stack[stack.length - 2] : program;
                out.push({ line: n.loc.start.line, text: lines[n.loc.start.line - 1].trim(), name: obj.type === 'Identifier' ? obj.name : '', at: n.start, from: scope.start, outer: holder.start });
            }
        }
        for (const k of kids(n)) walk(k, stack);
    };
    walk(program, []);
    return { reads, bad, found: out };
}

// (ii) Every `throw new Error(<expr>.error)` with no fallback words: { line, text }.
function bareThrowsOf(src) {
    const out = [];
    const lines = src.split('\n');
    const walk = (n) => {
        if (n.type === 'ThrowStatement' && n.argument && ['NewExpression', 'CallExpression'].includes(n.argument.type)
            && n.argument.callee.type === 'Identifier' && n.argument.callee.name === 'Error') {
            const a = n.argument.arguments[0];
            if (a && ['MemberExpression', 'OptionalMemberExpression'].includes(a.type) && !a.computed && a.property.type === 'Identifier' && a.property.name === 'error') {
                out.push({ line: n.loc.start.line, text: lines[n.loc.start.line - 1].trim() });
            }
        }
        for (const k of kids(n)) walk(k);
    };
    walk(ast(src).program);
    return out;
}

// ── The named ones, each with its reason ────────────────────────────────────────────────────────────────────────
// (i) error states read nowhere but their setter — none today. A name here is { file, name, why }.
const UNREAD_STATES = [];
// (ii) a throw of `<expr>.error` that holds words: { file, text (the trimmed line), why }.
// (The lead import's `if (res.error) throw new Error(res.error);` in ModalLayer.jsx is gone since §0.249, the review's
// round 2: it ends on a receipt — settle(receiptFromInsert(res), 'lead') — as the other three importers do.)
const BARE_THROWS = [
    { file: 'src/Tabs/settings/quoting/QuoteTemplatesDetail.jsx', text: 'if (typedRate.error) { setSaveError(typedRate.error); throw new Error(typedRate.error); }',
        why: 'the typed rate\'s own refusal words (taxRateFromInput), thrown only when its `if` found them, and drawn first' },
];

// ── (i) ─────────────────────────────────────────────────────────────────────────────────────────────────────────
test('(i) every error state under src/ is read — in its own function, outside its setter; a hook\'s, by a screen — or named', () => {
    const files = srcFiles();
    const { found, states } = unreadStatesIn(Object.fromEntries(files.map((f) => [f, read(f)])));
    // Moved floor (§0.249, the review's fixes, round 2: G2): 126 error states over every source under src/, measured after
    // round 2 (it was 100 since §0.243 — the scan could lose a fifth of the states it reads and stay green). Fewer means
    // the scan lost its shape, or a change took states out: say so here. Re-measured after every round 3 fix (§0.249,
    // G3): still 126. Re-measured after every round 4 fix (§0.249, G4): still 126. 125 since §0.296: useSettings' own error
    // state is the tracker's (useListLoads) — its load says nothing itself. 130 since §0.411: re-measured (at 125 it had 5 to spare). 136 since §0.448.
    assert.ok(states >= 136, `the scan sees the error states (${states}) — fewer means it lost its shape`);
    const named = (x) => UNREAD_STATES.some((u) => u.file === x.file && u.name === x.name);
    const unnamed = found.filter((x) => !named(x));
    assert.deepEqual(unnamed, [], `an error state nothing draws — draw it, or name it in UNREAD_STATES with its reason:\n${unnamed.map((x) => `  ${x.file}:${x.line} ${x.name}${x.handedOut ? ` (handed out by its hook as ${x.keys.join(', ')}, read by no screen)` : ''}`).join('\n')}`);
    const stale = UNREAD_STATES.filter((u) => !found.some((x) => x.file === u.file && x.name === u.name));
    assert.deepEqual(stale, [], 'a named state that is now read, or gone — take its name out');
    for (const u of UNREAD_STATES) assert.ok(u.why && u.why.length > 10, `${u.file} ${u.name}: a reason`);
});

test('(i) self-test: the scan catches a state read nowhere, one read only inside its setter, and a hook\'s state no screen reads', () => {
    const never = errorStatesOf(`function A() { const [saveError, setSaveError] = useState(''); const go = () => setSaveError('x'); return <div/>; }`);
    assert.deepEqual(never.map((s) => [s.name, s.reads]), [['saveError', 0]], 'set, never read');
    const ownSetter = errorStatesOf(`function A() { const [loadError, setLoadError] = React.useState(''); const go = () => setLoadError(loadError ? loadError + '!' : 'x'); return <div/>; }`);
    assert.deepEqual(ownSetter.map((s) => [s.name, s.reads]), [['loadError', 0]], 'read only inside its own setter');
    const keyOnly = errorStatesOf(`function A() { const [error, setError] = useState(''); return <X error="a" style={{ error: 1 }} onClick={() => obj.error}/>; }`);
    assert.deepEqual(keyOnly.map((s) => [s.name, s.reads]), [['error', 0]], 'a key, an attribute name or a member named the same is not a read');
    const shadow = errorStatesOf(`function A() { const [error, setError] = useState(''); return <div/>; }\nfunction B() { const error = 1; return error; }`);
    assert.deepEqual(shadow.map((s) => [s.name, s.reads]), [['error', 0]], 'a read in another function of the file is not this state\'s');
    const drawn = errorStatesOf(`function A() { const [refusal, setRefusal] = useState(''); return <div>{refusal && <p>{refusal}</p>}</div>; }`);
    assert.deepEqual(drawn.map((s) => [s.name, s.reads]), [['refusal', 2]], 'drawn: read');
    // The Documents library's shape before §0.243: the hook hands docsError out, and no screen reads it.
    const hook = errorStatesOf(`export function useDocuments() { const [docsError, setDocsError] = useState(null); const load = () => setDocsError('x'); return { docsError, load }; }`);
    assert.deepEqual(hook.map((s) => [s.name, s.hook, s.handedOut]), [['docsError', true, true]], 'a hook\'s state only handed out');
    const tabBefore = namesReadIn(`export default function DocumentsTab() { const { documents = [], docsLoading } = useApp(); return <div>{docsLoading}</div>; }`);
    assert.ok(!tabBefore.has('docsError'), 'no screen reads it: caught');
    const destructuredOnly = namesReadIn(`export default function T() { const { docsError } = useApp(); return <div/>; }`);
    assert.ok(!destructuredOnly.has('docsError'), 'taken from the context but never drawn is no read');
    const tabAfter = namesReadIn(`export default function DocumentsTab() { const { docsError } = useApp(); return <div>{docsError && <p>{docsError}</p>}</div>; }`);
    assert.ok(tabAfter.has('docsError'), 'drawn by a screen: read');
    // The Price Book's shape before §0.242 (bb0c88e): App.jsx wires the hook's state into the context value, and no
    // screen reads it — handed on is no read.
    const wired = namesReadIn(`function App() { const quotesHook = useQuotes(); const { productModalError, setProductModalError } = quotesHook; const appContextValue = { productModalError, setProductModalError }; return <Ctx value={appContextValue}/>; }`);
    assert.ok(!wired.has('productModalError'), 'handed on in the context value, never drawn: caught');
    const drawnOn = namesReadIn(`function T() { const { quoteModalError } = useApp(); return <p>{error || quoteModalError}</p>; }`);
    assert.ok(drawnOn.has('quoteModalError'), 'drawn: read');
});

test('(i) self-test: a hook\'s state handed out under another key is read by that KEY elsewhere, never by its local name', () => {
    // useSettings' shape until §0.296: loadError handed out as settingsLoadError. It passed only because other files have a
    // loadError of their own — the probe: nothing reads settingsLoadError → caught.
    const hook = `export function useS() { const [loadError, setLoadError] = useState(''); const load = () => setLoadError('x'); return { settingsLoadError: loadError, load }; }`;
    const [st] = errorStatesOf(hook);
    assert.deepEqual([st.name, st.handedOut, st.keys], ['loadError', true, ['settingsLoadError']], 'handed out under its key');
    const probe = unreadStatesIn({
        'src/hooks/useS.js': hook,
        'src/Other.jsx': `export default function Other() { const [loadError, setLoadError] = useState(''); return <p>{loadError}</p>; }`,
    });
    assert.deepEqual(probe.found.map((x) => [x.file, x.name, x.keys]), [['src/hooks/useS.js', 'loadError', ['settingsLoadError']]],
        'REGRESSION: another file\'s own loadError counted as a read of the key settingsLoadError');
    const readByKey = unreadStatesIn({
        'src/hooks/useS.js': hook,
        'src/App.jsx': `function App() { const { settingsLoadError } = useS(); return <p>{settingsLoadError}</p>; }`,
    });
    assert.deepEqual(readByKey.found, [], 'read elsewhere under its key: read');
    // A shorthand keeps the name: read elsewhere by that name.
    const shorthand = `export function useD() { const [docsError, setDocsError] = useState(null); const l = () => setDocsError('x'); return { docsError, l }; }`;
    assert.deepEqual(errorStatesOf(shorthand)[0].keys, ['docsError']);
    assert.deepEqual(unreadStatesIn({ 'src/hooks/useD.js': shorthand, 'src/T.jsx': `function T() { const { docsError } = useApp(); return <p>{docsError}</p>; }` }).found, []);
    assert.equal(unreadStatesIn({ 'src/hooks/useD.js': shorthand, 'src/T.jsx': `function T() { const { docsError } = useApp(); return <p/>; }` }).found.length, 1, 'taken, never drawn: caught');
    // Handed out under two keys: a read of either is a read.
    const twoKeys = `export function useB() { const [saveError, setSaveError] = useState(''); const s = () => setSaveError('x'); return { saveError, lastError: saveError, s }; }`;
    assert.deepEqual(errorStatesOf(twoKeys)[0].keys.sort(), ['lastError', 'saveError']);
    assert.deepEqual(unreadStatesIn({ 'src/hooks/useB.js': twoKeys, 'src/T.jsx': `function T() { const { lastError } = useB(); return <p>{lastError}</p>; }` }).found, []);
});

test('(i) self-test: a SHORTHAND handout is read only where a file TOOK it — another file\'s own binding of the name is no read', () => {
    // §0.243's second fix round: `return { loadError, l }` keeps the name, and any other file's own loadError passed it.
    const hook = `export function useL() { const [loadError, setLoadError] = useState(''); const l = () => setLoadError('x'); return { loadError, l }; }`;
    const ofHook = (others) => unreadStatesIn({ 'src/hooks/useL.js': hook, ...others }).found
        .filter((x) => x.file === 'src/hooks/useL.js').map((x) => [x.name, x.keys]);
    // The probe: nothing takes it from the hook, and another file reads a loadError of its own → caught, each shape.
    const own = {
        'a useState': `export default function O() { const [loadError, setLoadError] = useState(''); return <p>{loadError}</p>; }`,
        'a const': `export default function O() { const loadError = compute(); return <p>{loadError}</p>; }`,
        'a let at module scope': `let loadError = ''; export const O = () => <p>{loadError}</p>;`,
        'a parameter': `export default function O(loadError) { return <p>{loadError}</p>; }`,
        'a catch param': `export async function o() { try { await x(); } catch (loadError) { show(loadError); } }`,
        'an import': `import { loadError } from './x.js'; export const O = () => <p>{loadError}</p>;`,
        'an array destructure': `export default function O() { const [loadError] = pair(); return <p>{loadError}</p>; }`,
    };
    for (const [what, other] of Object.entries(own)) {
        assert.deepEqual(ofHook({ 'src/O.jsx': other }), [['loadError', ['loadError']]],
            `REGRESSION (${what}): another file's own loadError counted as a read of the hook's handed-out loadError`);
    }
    // Taken, then shadowed where it is read: the read is the inner binding's → caught.
    assert.deepEqual(ofHook({ 'src/T.jsx': `function T() { const { loadError } = useL(); return list.map((loadError) => <p>{loadError}</p>); }` }),
        [['loadError', ['loadError']]], 'a read of an inner binding of the name');
    // One function takes it and never draws it, another draws its own → caught.
    assert.deepEqual(ofHook({ 'src/T.jsx': `function A() { const [loadError, s] = useState(''); return <p>{loadError}</p>; }\nfunction B() { const { loadError } = useL(); return <p/>; }` }),
        [['loadError', ['loadError']]], 'taken in one function, never drawn; an own state drawn in another');
    // Taken from the hook (or the context, or props) and drawn → read.
    const taken = {
        'a destructure of the hook': `export default function T() { const { loadError } = useL(); return <p>{loadError}</p>; }`,
        'a destructure of the context': `export default function T() { const { loadError } = useApp(); return <p>{loadError}</p>; }`,
        'a renamed destructure': `export default function T() { const { loadError: le } = useL(); return <p>{le}</p>; }`,
        'a destructure with a default': `export default function T() { const { loadError = '' } = useL(); return <p>{loadError}</p>; }`,
        'props': `export default function T({ loadError }) { return <p>{loadError}</p>; }`,
        'in a condition': `export default function T() { const { loadError } = useL(); if (loadError) return null; return <p/>; }`,
    };
    for (const [what, reader] of Object.entries(taken)) {
        assert.deepEqual(ofHook({ 'src/T.jsx': reader, 'src/O.jsx': own['a useState'] }), [], `${what}: read`);
    }
    // A key's binding by another name reads nothing under the hook's key: `{ other: loadError }` took `other`.
    assert.deepEqual(ofHook({ 'src/T.jsx': `export default function T() { const { other: loadError } = useX(); return <p>{loadError}</p>; }` }),
        [['loadError', ['loadError']]], 'a value taken under another key');
});

test('(i) self-test (§0.411): a state handed out through an expression, or in a useMemo\'d return, is handed out — caught until a screen reads its key', () => {
    const hook = (ret) => `export function useL() { const [loadError, setLoadError] = useState(''); const l = () => setLoadError('x'); ${ret} }`;
    const ofHook = (ret, others = {}) => unreadStatesIn({ 'src/hooks/useL.js': hook(ret), ...others }).found.map((x) => [x.name, x.keys]);
    const reader = (key) => ({ 'src/T.jsx': `export default function T() { const { ${key} } = useL(); return <p>{${key}}</p>; }` });
    const HANDED = {
        'a fallback': ['return { k: loadError || null, l };', 'k'],
        'a condition': ["return { k: loadError ? loadError : '', l };", 'k'],
        'a flag': ['return { bad: !!loadError, l };', 'bad'],
        'a member of it': ['return { words: loadError.words, l };', 'words'],
        'a useMemo': ['return useMemo(() => ({ loadError, l }), [loadError]);', 'loadError'],
        'a React.useMemo, under another key': ['return React.useMemo(() => ({ settingsLoadError: loadError || null }), [loadError, l]);', 'settingsLoadError'],
    };
    for (const [what, [ret, key]] of Object.entries(HANDED)) {
        assert.deepEqual(ofHook(ret), [['loadError', [key]]], `caught: ${what} no screen reads`);
        assert.deepEqual(ofHook(ret, reader(key)), [], `read by its key: ${what}`);
        assert.deepEqual(ofHook(ret, { 'src/O.jsx': 'export default function O() { const [loadError, s] = useState(\'\'); return <p>{loadError}</p>; }' }), [['loadError', [key]]], `another file's own name is no read: ${what}`);
    }
    // A read of the hook's own stays one: a condition before the return, a dependency list elsewhere, a memo that is not the return.
    assert.deepEqual(ofHook('if (loadError) retry(); return { k: loadError || null };'), [], 'read in the hook itself');
    assert.deepEqual(ofHook('const n = useMemo(() => ({ loadError }), [loadError]); return { n };'), [], 'a memo that is not the return (KNOWN LIMITS)');
    assert.deepEqual(ofHook('return { k: words(loadError) };'), [], 'through a call (KNOWN LIMITS)');
});

test('(i) self-test (§0.411): a hook called in its own file is read there, off its own call — another file\'s `error` is no read of it', () => {
    const hook = (drawn) => `const useRun = () => { const [error, setError] = useState(''); const go = () => setError('x'); return { error, go }; };\nexport const M = () => { ${drawn} };`;
    const other = { 'src/O.jsx': 'export default function O({ error }) { return <p>{error}</p>; }' };
    const found = (drawn) => unreadStatesIn({ 'src/M.jsx': hook(drawn), ...other }).found.map((x) => [x.file, x.name]);
    assert.deepEqual(found('const { go } = useRun(); return <b onClick={go}/>;'), [['src/M.jsx', 'error']], 'REGRESSION: a plain key read by an unrelated file passed for the hook\'s');
    assert.deepEqual(found('const { go } = useRun(); const { error } = useOther(); return <b onClick={go}>{error}</b>;'), [['src/M.jsx', 'error']], 'another call\'s error');
    assert.deepEqual(found('const { error, go } = useRun(); return <b onClick={go}>{error}</b>;'), [], 'read off its own call');
    // On the shipped file: the restore windows no longer drawing the run's error.
    const B = 'src/Tabs/settings/data/BackupDetail.jsx';
    const shipped = read(B);
    assert.equal(shipped.split('<RestoreError error={error}').length, 5, 'both windows, before an answer and beside one (§0.436)');
    assert.deepEqual(unreadStatesIn({ [B]: shipped, ...other }).found, [], 'as shipped');
    assert.deepEqual(unreadStatesIn({ [B]: shipped.replaceAll('<RestoreError error={error}', '<RestoreError'), ...other }).found.map((x) => [x.file, x.name]), [[B, 'error']], 'REGRESSION: a failed restore that says nothing passed');
});

test('(i) self-test: scope-aware — a catch param, a function or arrow param, or a nested declaration of the same name is not the state', () => {
    const reads = (body) => errorStatesOf(`function A() { const [error, setError] = useState(''); ${body} return <div/>; }`)[0].reads;
    assert.equal(reads(`const go = async () => { try { await x(); } catch (error) { console.log(error); setError(String(error)); } };`), 0,
        'REGRESSION: a catch param\'s uses counted as reads of the state');
    assert.equal(reads(`const f = (error) => error.message;`), 0, 'REGRESSION: an arrow param\'s use counted as a read');
    assert.equal(reads(`const f = ({ error }) => error;`), 0, 'a destructured param');
    assert.equal(reads(`function g(error = null) { return error; }`), 0, 'a function param with a default');
    assert.equal(reads(`const g = function error() { return error; };`), 0, 'a function expression\'s own name');
    assert.equal(reads(`if (x) { const error = 2; use(error); }`), 0, 'a nested block\'s declaration');
    assert.equal(reads(`for (const error of list) use(error);`), 0, 'a loop\'s declared name');
    assert.equal(reads(`items.forEach((it) => { const { error } = it; log(error); });`), 0, 'a declaration inside a nested function');
    // ...and outside the rebinding node it is the state.
    assert.equal(reads(`const go = async () => { try { await x(); } catch (e) { log(error); } };`), 1, 'a catch with its own name: the state read');
    assert.equal(reads(`const f = (e) => error || e;`), 1, 'an arrow with other params: the state read');
    assert.equal(reads(`try { x(); } catch (error) { log(error); } log(error);`), 1, 'only the read outside the catch counts');
    // The guard's written rule stands: a read in a condition or a hook's dependency list is a read.
    assert.equal(reads(`if (error) return null;`), 1, 'a condition-only read still counts');
    assert.equal(reads(`useEffect(() => { ping(); }, [error]);`), 1, 'a useEffect dependency still counts');
});

// ── (ii) ────────────────────────────────────────────────────────────────────────────────────────────────────────
test('(ii) no `throw new Error(<expr>.error)` under src/ without fallback words, unless named', () => {
    const found = [];
    for (const f of srcFiles()) for (const t of bareThrowsOf(read(f))) found.push({ file: f, ...t });
    const named = (x) => BARE_THROWS.some((b) => b.file === x.file && b.text === x.text);
    const unnamed = found.filter((x) => !named(x));
    assert.deepEqual(unnamed, [], `a throw whose words can be undefined — \`throw new Error(await readRefusal(res))\` (src/utils/refusalWords.js), or \`x.error || 'words'\`, or name it in BARE_THROWS:\n${unnamed.map((x) => `  ${x.file}:${x.line} ${x.text}`).join('\n')}`);
    const stale = BARE_THROWS.filter((b) => !found.some((x) => x.file === b.file && x.text === b.text));
    assert.deepEqual(stale, [], 'a named throw that is gone or now has fallback words — take its name out');
});

test('(ii) self-test: the scan catches every bare shape the sweep fixed, and passes a fallback', () => {
    const shapes = (s) => bareThrowsOf(s).map((t) => t.text);
    assert.deepEqual(shapes(`async function a(res) { const data = await res.json(); if (!res.ok) throw new Error(data.error); }`), ['async function a(res) { const data = await res.json(); if (!res.ok) throw new Error(data.error); }']);
    assert.equal(bareThrowsOf(`async function a(res) {\n  if (!res.ok) { const d = await res.json(); throw new Error(d.error); }\n}`).length, 1, 'the DELETE shape');
    assert.equal(bareThrowsOf(`async function a(res) { throw new Error((await res.json()).error); }`).length, 1, 'read and thrown in one');
    assert.equal(bareThrowsOf(`function a(r) { throw new Error(r?.error); }`).length, 1, 'optional member');
    assert.equal(bareThrowsOf(`function a(r) { throw Error(r.error); }`).length, 1, 'Error called without new');
    assert.equal(bareThrowsOf(`function a(r, res) { throw new Error(r.error || \`The server returned \${res.status}.\`); }`).length, 0, 'fallback words');
    assert.equal(bareThrowsOf(`async function a(res) { throw new Error(await readRefusal(res)); }`).length, 0, 'the helper');
    assert.equal(bareThrowsOf(`function a(r) { throw new Error(r['error']); }`).length, 0, 'a computed member is not the shape (none in src)');
});

// ── (iii) ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Scans (iii) and (iv) read every source under src/ — (iii) since §0.249 (docs/design/refusal-sweep Part 12), (iv) since
// §0.411; until then the files each Part of the sweep had cleaned. A body read before its ok check anywhere is named below
// with its reason, or fails.
const SWEPT = srcFiles();
// A body read before its ok check by design: { file, text (the trimmed line), why, check? }. A read whose ok check the
// scan cannot see — an ok read through a `.filter` (§0.248, docs/design/refusal-sweep Part 11) — names its `check`: the
// words, in order, that must stand before the read in the function that reads it. Naming alone would let a change that
// drops the real check pass (namedCheckMissing, below).
const LOAD_ALL_CHECK = ['.filter(([, r]) => r && !r.ok);', 'if (failed.length) throw await listsRefused(failed);'];
const LOAD_ALL_WHY = 'DispatchTab\'s load: its nine lists checked first through `failed` (a `.filter` of the answers not ok; a technician is asked for four, §0.445), each refusal said in the server\'s words — the scan sees no plain `res.ok`';
// Since §0.411 (the path rule): Dispatch's creates an earlier press may have landed — `held`, set only inside
// `if (!res.ok)`, which throws or returns unless it is; the body is read only where nothing is held.
const HELD_WHY = 'a create: a refused answer throws unless it hands back what an earlier press made (heldCreate), and then no body is read — the scan does not follow `held`';
const PLANS_CHECK = ['.filter(([, r]) => !r.ok);', 'if (bad.length) {', 'throw new Error('];
const BODY_FIRST = [
    ...['techsRes', 'custsRes', 'jobsRes', 'blocksRes'].map((r) => `${r}.json(),`).concat(['vehiclesRes', 'equipRes', 'plansRes', 'visitsRes', 'locsRes'].map((r) => `${r} ? ${r}.json() : {},`)).map((text) => (
        { file: 'src/Tabs/DispatchTab.jsx', text, why: LOAD_ALL_WHY, check: LOAD_ALL_CHECK })),
    { file: 'src/Tabs/DispatchTab.jsx', text: 'const data = held ? {} : await res.json().catch(() => ({}));   // landed: an answer that cannot be read keeps the copy sent',
        why: `a customer's save — ${HELD_WHY}`, check: ['let held = null;', 'if (!res.ok) {', 'heldCreate(res.status, r.body, \'customer\'', 'if (!held) throw refusalError('] },
    { file: 'src/Tabs/DispatchTab.jsx', text: 'const data = held ? { block: held } : res ? await res.json().catch(() => null) : { block: blocks.find(b => b.id === blk.id) };',
        why: `a time-off block's save — ${HELD_WHY}`, check: ['let held = null;', 'if (res && !res.ok) {', 'heldCreate(res.status, refused.body, \'block\'', 'if (!held) {', 'throw refusalError('] },
    { file: 'src/Tabs/DispatchTab.jsx', text: 'const [ts, cs, js, bs] = await Promise.all([tRes.json(), cRes.json(), jRes.json(), bRes.json()]);',
        why: 'a technician\'s Refresh (§0.445): its four lists checked first through `failed`, as the load\'s', check: ['.filter(([, r]) => !r.ok);', 'if (failed.length) throw await listsRefused(failed);'] },
    { file: 'src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx', text: 'const [pJson, cJson] = await Promise.all([pRes.json(), cRes.json()]);',
        why: 'the service plans load: plans and customers checked first through `bad` (a `.filter` of the answers not ok), each refusal in the server\'s words', check: PLANS_CHECK },
    { file: 'src/Tabs/settings/data/BackupDetail.jsx', text: 'data = await res.json().catch(() => null);   // an answer that is no JSON is no answer (state §0.205)',
        why: 'the restore\'s answer, a file\'s or a stored snapshot\'s by id (sendRestore, §0.340), is read at any status: a refused restore\'s errors and counts are its words, read before res.ok is (§0.205)' },
    { file: 'src/hooks/useOpportunities.js', text: 'try { body = await res.json(); } catch { body = null; }',
        why: 'saveDealNote: a refused note\'s answer carries the notes as stored (§0.236) — the list takes them on a refusal too; its words fall back to the status' },
    // Since §0.249 (docs/design/refusal-sweep Part 12) every source under src/ — the rest, each with its reason.
    { file: 'src/utils/refusalWords.js', text: 'try { body = await res.json(); } catch { /* not JSON, or no body */ }',
        why: 'readRefusal itself: the words of an answer its caller found refused — read at any status, by design' },
    // Since §0.262 (the unknown-save rule, Part 4) writeRefusalOf reads a refused write's body once, for its words and heardRefusal.
    { file: 'src/utils/refusalWords.js', text: 'const body = await res.json().catch(() => null);',
        why: 'writeRefusalOf itself: a refused write\'s body, read once after its caller\'s `if (!res.ok)` — its words and whether the server itself refused (heardRefusal), null when not JSON (§0.262)' },
    // Since §0.261 refusalOf reads its body through bodyOf (dbWrite reads a refused one once, for its words and heardRefusal).
    { file: 'src/utils/storage.js', text: 'const bodyOf = async (res) => { try { return await res.json(); } catch { return null; } };',
        why: 'dbWrite\'s bodyOf: a landed answer after `if (res.ok)` in dbWrite, null when not JSON; and a refused one\'s, read once after that check (dbWrite, refusalOf) for its words and whether the server itself refused (heardRefusal, §0.261) — never thrown' },
    // The Audit log's errorOf is gone (§0.249, the review's fixes): its destinations' refusals read readRefusal, the ref kept.
    { file: 'src/utils/bulkClient.js', text: 'try { return await r.json(); } catch { return null; }',
        why: 'readJson: each chunk\'s answer, its `r.ok` read on the next line — a refused chunk\'s words, a landed one\'s ids; a body that is not JSON is null' },
    { file: 'src/Tabs/settings/shared/saveSettings.js', text: 'const answer = await res.json().catch(() => null);',
        why: 'writeSettings: read once at any status — a landed save\'s tokens, a refusal\'s stale keys and words (refusalOf over it)' },
    { file: 'src/Tabs/ReportsTab.jsx', text: 'let data = await res.json().catch(() => ({}));',
        why: 'the pin: a refusal\'s `field` (a stale pin list) is read before the ok check to decide the one retry; the refusal is said after it (refusalWords)' },
    // Since §0.411: a read past `if (r.ok) return …` is a refusal's (scan (iii)); a new answer voids the check before it.
    { file: 'src/utils/myProfileLoad.js', text: 'const body = await r.json().catch(() => null);',
        why: 'the profile load: the landed row is returned above it; this is the refused answer\'s body, read for its words' },
    { file: 'src/utils/exportRecord.js', text: 'const body = await res.json().catch(() => null);',
        why: 'recordExport: a record made leaves above it; this is the refused answer\'s body, read for its words' },
    { file: 'src/Tabs/ReportsTab.jsx', text: 'data = await res.json().catch(() => ({}));',
        why: 'the pin\'s one retry: its second answer, read before the ok check both answers meet after it (`if (!res.ok) { setLibError(`)' },
    { file: 'src/Tabs/settings/people/UsersDetail.jsx', text: 'const d = await resp.json().catch(() => ({}));',
        why: 'the invite: one answer for every invitation — each one\'s `errors` read at any status, by design; the ok check follows' },
    { file: 'src/Tabs/settings/people/UsersDetail.jsx', text: 'const d = await res.json().catch(() => ({}));',
        why: 'Resend: the per-invite `errors` read at any status, by design; the refusal said in refusalWords\' words after it' },
    { file: 'src/components/layout/ModalLayer.jsx', text: 'd = await res.json().catch(() => ({}));',
        why: 'the invitation import: the per-invite `errors` read at any status, by design; a refusal stops the run in refusalWords\' words' },
    { file: 'src/utils/errorReport.js', text: 'const body = await res.clone().json().catch(() => null);',
        why: 'a 5xx read from a copy, only for whether a function of ours answered it (§0.450): nothing is drawn, the caller reads its own' },
    { file: 'src/Tabs/settings/integrations/ConnectedAppsDetail.jsx', text: 'const data = await res.json();',
        why: 'the jobs line is silent by design: drawn only when `res.ok` and its list read — a failed read draws no line and claims nothing' },
];

// A named read's `check` (§0.248): true when the words of `b.check` do not stand, in order, between the start of the
// function that reads (x.from) and the read itself (x.at) — the real check dropped, moved after the read, or in
// another function. A name with no `check` asks nothing here. Since §0.249 a name marked `outer` reads its check from the
// start of the function holding the reading one (x.outer): App.jsx's leads load until §0.294;
// none is named so now, its self-test aside.
const namedCheckMissing = (src, b, x) => {
    if (!b.check) return false;
    let at = x.from;
    if (b.outer) at = x.outer;
    for (const w of b.check) {
        const i = src.indexOf(w, at);
        if (i < 0 || i + w.length > x.at) return true;
        at = i + w.length;
    }
    return false;
};
// The named reads of one source whose `check` is missing: [{ line, text }].
const uncheckedOf = (file, src) => bodyReadsBeforeOkOf(src).found
    .map((x) => ({ x, b: BODY_FIRST.find((b) => b.file === file && b.text === x.text) }))
    .filter(({ x, b }) => b && namedCheckMissing(src, b, x)).map(({ x }) => ({ line: x.line, text: x.text }));

test('(iii) under src/, no body is read before its response\'s ok check, unless named (§0.249: every source, SWEPT = srcFiles())', () => {
    const found = [];
    let reads = 0, bad = 0;
    const unchecked = [];
    const lineCount = {};   // a named text → how many lines of its file read it (one, or the name could pass another)
    for (const f of SWEPT) {
        const src = read(f);
        const r = bodyReadsBeforeOkOf(src); reads += r.reads; bad += r.bad; for (const x of r.found) found.push({ file: f, ...x });
        for (const u of uncheckedOf(f, src)) unchecked.push(`  ${f}:${u.line} ${u.text}`);
        for (const b of BODY_FIRST.filter((q) => q.file === f)) lineCount[`${f} ${b.text}`] = src.split('\n').filter((l) => l.trim() === b.text).length;
    }
    // Moved floor (§0.249, docs/design/refusal-sweep Part 12): 188 body reads over all of src/ at the build (it was 20 over
    // the sweep's own files) — fewer means the scan lost its shape, or a Part took reads out: say so here. 187 since the
    // review's fixes (§0.249): the Audit log's errorOf — one body read — is gone, its refusals read through readRefusal.
    // 185 since the review's fixes L (§0.249): Leads' claim-request refusals read through readRefusal, their landed
    // answers once each — the body reads that went are in readRefusal now. Re-measured at 185 after every review fix
    // (§0.249, the review's fixes G). 188 since the review's fixes, round 2 (§0.249, G2), re-measured after every round 2
    // fix: the document record's and new version's refusal bodies, read in their ok checks (D2: recordRefusal), and the
    // invitation import's roster read again after an unread answer (I2) — three checked reads. SWEPT is the 242 sources.
    // 190 since the review's fixes, round 3 (§0.249, G3), re-measured after every round 3 fix: the Audit log's Pause /
    // Resume / Rotate and Send test read a refusal's body inside their ok checks, to tell the server's own 4xx words
    // (nothing written) from an answer that proves nothing (A3: destRefusedOwn) — two checked reads, where readRefusal
    // read them before. SWEPT is still the 242 sources.
    // 192 since the review's fixes, round 4 (§0.249, G4), re-measured after every round 4 fix: the Audit log's Add and
    // Remove read a refusal's body inside their ok checks too, judged by destRefusedOwn (A4) — two checked reads where
    // readRefusal read them before. SWEPT is still the 242 sources.
    // 360 sources since §0.411, re-measured (at 242 it had 117 to spare).
    assert.ok(SWEPT.length >= 365 && SWEPT.includes('src/App.jsx') && SWEPT.includes('src/utils/storage.js'), `every source under src/ (${SWEPT.length})`);
    // 228 since §0.287 (23 Nov): re-measured — the body reads the batches since §0.249 added. At 192 the floor had 36 to
    // spare, and a floor with room passes a deletion (the scoped run's survivor passed owner-writes' at one to spare).
    // 220 since §0.294: the nine list loads' reads are the one loader's (listLoads.js readList).
    // 217 since §0.295: the team's and the SPIFF claims' loads likewise. 216 since §0.296: the settings'.
    // 229 since §0.411: re-measured, a `.blob()` read with them (at 216 the floor had 12 `.json()` reads to spare).
    // 232 since §0.417: Load older events' and Edit destination's.
    // 227 since §0.445: the four office presses and the Jobs editor read their answers in the one sender (jobSend.js pressJob). 231 since §0.448, measured.
    assert.ok(reads >= 231, `the scan sees the body reads (${reads}) — fewer means it lost its shape`);
    // Since §0.411, a ceiling: a branch turned round (`res.ok ? null : await res.json()`) reads the refusal as the answer.
    // 48 since §0.417: the Audit log's Edit destination reads its refusal's words. 49 since §0.433: a GDPR request reopened.
    assert.ok(bad <= 49, `the reads made on a refused answer (${bad}) — more: a branch turned round, or a new read of a refusal's words (say so here)`);
    for (const b of BODY_FIRST) assert.equal(lineCount[`${b.file} ${b.text}`], 1, `${b.file}: the named text "${b.text}" is one line of its file — a second would pass under its name`);
    const named = (x) => BODY_FIRST.some((b) => b.file === x.file && b.text === x.text);
    const unnamed = found.filter((x) => !named(x));
    assert.deepEqual(unnamed, [], `a body read before its ok check — a refusal's words undefined, or a page that was not JSON said as "Unexpected token '<'" — check \`res.ok\` first and \`throw new Error(await readRefusal(res))\`, or name it in BODY_FIRST:\n${unnamed.map((x) => `  ${x.file}:${x.line} ${x.text}`).join('\n')}`);
    const stale = BODY_FIRST.filter((b) => !found.some((x) => x.file === b.file && x.text === b.text));
    assert.deepEqual(stale, [], 'a named body read that is gone or now checked — take its name out');
    for (const b of BODY_FIRST) assert.ok(SWEPT.includes(b.file) && b.why.length > 10, `${b.file}: a swept file, with a reason`);
    // A named read whose ok check the scan cannot see stands only while its `check` does (§0.248).
    assert.deepEqual(unchecked, [], `a named body read whose check is gone — the read now takes a refusal's body as the list:\n${unchecked.join('\n')}`);
    for (const b of BODY_FIRST) if (b.check) assert.ok(Array.isArray(b.check) && b.check.length >= 2 && b.check.every((w) => typeof w === 'string' && w.length > 5), `${b.file}: a check is words, in order`);
    // Moved in §0.294: App.jsx's leads load, the one check read from a holding function (`outer`), is the one loader's now.
    assert.equal(BODY_FIRST.filter((b) => b.check).length, 13, 'the load-all\'s nine reads, a technician\'s Refresh, the service plans load and, since §0.411, Dispatch\'s held creates (two since §0.445) carry a check');
    assert.deepEqual(BODY_FIRST.filter((b) => b.outer), [], 'no check read from a holding function');
});

test('(iii) self-test (§0.248): a named read stands only while its `check` stands before it in its function — gone, after, or elsewhere, it fails', () => {
    const site = { file: 'x', text: 'const [x, y] = await Promise.all([a.json(), b.json()]);', why: 'a self-test', check: ['.filter(([, r]) => !r.ok);', 'if (bad.length) {', 'throw new Error('] };
    const missing = (s) => bodyReadsBeforeOkOf(s).found.map((x) => namedCheckMissing(s, site, x));
    const good = "async function l() { const [a, b] = await Promise.all([f(), g()]); const bad = [['a', a], ['b', b]].filter(([, r]) => !r.ok);\n"
        + "if (bad.length) { throw new Error('x'); }\nconst [x, y] = await Promise.all([a.json(), b.json()]); }";
    assert.deepEqual(missing(good), [false, false], 'the check before the read, in its function');
    assert.deepEqual(missing(good.replace('.filter(([, r]) => !r.ok);', ';')), [true, true], 'REGRESSION: the filter gone, the named read passed');
    assert.deepEqual(missing(good.replace('if (bad.length) {', 'if (false) {')), [true, true], 'REGRESSION: the refusal never thrown, the named read passed');
    assert.deepEqual(missing(good.replace("throw new Error('x');", 'void 0;')), [true, true], 'REGRESSION: nothing thrown, the named read passed');
    assert.deepEqual(missing("async function l(a, b) { const [x, y] = await Promise.all([a.json(), b.json()]); const bad = [['a', a]].filter(([, r]) => !r.ok); if (bad.length) { throw new Error('x'); } }"),
        [true, true], 'a check after the read is none');
    assert.deepEqual(missing("function c(a, b) { const bad = [['a', a]].filter(([, r]) => !r.ok); if (bad.length) { throw new Error('x'); } }\nasync function l(a, b) { const [x, y] = await Promise.all([a.json(), b.json()]); }"),
        [true, true], 'a check in another function is none');
    assert.equal(namedCheckMissing(good, { ...site, check: undefined }, bodyReadsBeforeOkOf(good).found[0]), false, 'a name with no check asks nothing');
    // On the shipped files: each load's check taken out leaves every one of its named reads unchecked.
    const d = read('src/Tabs/DispatchTab.jsx');
    assert.deepEqual(uncheckedOf('src/Tabs/DispatchTab.jsx', d), [], 'the load-all, as shipped');
    for (const [from, to] of [['].filter(([, r]) => r && !r.ok);\n                if (failed', '];\n                if (failed'], ['                if (failed.length) throw', '                if (false) throw']]) {
        assert.equal(d.split(from).length, 2, from);
        assert.equal(uncheckedOf('src/Tabs/DispatchTab.jsx', d.replace(from, to)).length, 9, `REGRESSION: the load-all's check gone (${to.trim()}), its nine reads passed`);
    }
    // Since §0.411: each held create's read, its throw taken out (the last one before the read).
    for (const b of BODY_FIRST.filter((q) => q.file === 'src/Tabs/DispatchTab.jsx' && q.why.includes(HELD_WHY))) {
        const last = b.check.at(-1);
        const i = d.lastIndexOf(last, d.indexOf(b.text));
        assert.ok(i > 0, last);
        assert.deepEqual(uncheckedOf(b.file, d.slice(0, i) + 'void (' + d.slice(i + last.length)).map((x) => x.text), [b.text], `REGRESSION: ${b.why.split(' — ')[0]}: its throw gone, its named read passed`);
    }
    const p = read('src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx');
    assert.deepEqual(uncheckedOf('src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx', p), [], 'the service plans load, as shipped');
    assert.equal(p.split('            if (bad.length) {\n').length, 2);
    assert.equal(uncheckedOf('src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx', p.replace('            if (bad.length) {\n', '            if (false) {\n')).length, 2,
        'REGRESSION: the service plans load\'s check gone, its reads passed');
});

test('(iii) self-test: the scan catches a body read before the ok check, in each shape the sweep fixed, and passes the checked ones', () => {
    const at = (s) => bodyReadsBeforeOkOf(s).found.map((x) => x.name);
    // The four create paths before the fix: read, org check, then ok.
    assert.deepEqual(at(`async function c(askedOrg) { const res = await dbFetch('/x', { method: 'POST' }); const data = await res.json(); if (!stillOrg(askedOrg)) return; if (!res.ok) throw new Error(data.error || 'Failed'); }`), ['res']);
    assert.deepEqual(at(`async function c() { const res = await f(); const data = await res.json().catch(() => ({})); if (!res.ok) throw new Error(data.error); }`), ['res'], 'a .catch read');
    assert.deepEqual(at(`async function l() { const [a, b] = await Promise.all([f(), g()]); const [x, y] = await Promise.all([a.json(), b.json()]); if (!a.ok) throw 1; if (!b.ok) throw 2; }`), ['a', 'b'], 'ExportDetail\'s load: both bodies before both checks');
    assert.deepEqual(at(`async function l() { const r = await f(); const data = await r.json(); setRows(data.rows || []); }`), ['r'], 'no ok check at all (the backups\' load)');
    assert.deepEqual(at(`async function l() { const data = await (await f()).json(); }`), [''], 'a body read off no named response');
    assert.deepEqual(at(`async function l(other) { if (!other.ok) return; const r = await f(); return r.json(); }`), ['r'], 'another response\'s check is not this one\'s');
    assert.deepEqual(at(`function a(res) { if (!res.ok) return; }\nasync function b(res) { return res.json(); }`), ['res'], 'a check in another function is not this one\'s');
    // Checked first: passes.
    assert.deepEqual(at(`async function c() { const res = await f(); if (!res.ok) throw new Error(await readRefusal(res)); const data = await res.json(); }`), []);
    assert.deepEqual(at(`async function c(askedOrg) { const res = await f(); const why = res.ok ? '' : await readRefusal(res); const data = res.ok ? await res.json() : null; if (!stillOrg(askedOrg)) return; if (why) throw new Error(why); }`), [], 'the create paths\' shape');
    assert.deepEqual(at(`async function l() { const [a, b] = await Promise.all([f(), g()]); if (!a.ok) throw 1; if (!b.ok) throw 2; const [x, y] = await Promise.all([a.json(), b.json()]); }`), []);
    assert.deepEqual(at(`async function t(tRes) { if (!tRes.ok) { say(); } else { const j = await tRes.json().catch(() => null); } }`), [], 'the technicians\' read');
    assert.equal(bodyReadsBeforeOkOf('const s = `const data = await res.json();`;').reads, 0, 'code in a string is no read (ApiKeysDetail\'s sample)');
});

test('(iii) self-test (§0.248): a check counts only where the read is under it — the hidden shape is caught, the enclosing shape passes', () => {
    const at = (s) => bodyReadsBeforeOkOf(s).found.map((x) => x.name);
    // The hidden shape: a check in a branch the read is not under.
    assert.deepEqual(at(`async function s(a, res) { if (a) { if (!res.ok) return; } else { const d = await res.json(); } }`), ['res'],
        'REGRESSION: a check in the other branch of an `if` taken as the read\'s');
    assert.deepEqual(at(`async function s(a) { const res = await f(); if (a) { if (!res.ok) return; } const d = await res.json(); }`), ['res'],
        'REGRESSION: a check inside an earlier statement\'s own block taken as the read\'s');
    // The hooks' shape before Part 10: the edit's check hid the create's read.
    assert.deepEqual(at(`async function s(e) { if (e) { const res = await f(); if (!res.ok) return; const d = await res.json(); } else { const res = await g(); const d = await res.json(); if (!res.ok) return; } }`), ['res'],
        'REGRESSION: the edit\'s check passed the create\'s read');
    assert.deepEqual(at(`async function s(res) { items.forEach(() => { if (!res.ok) return; }); const d = await res.json(); }`), ['res'], 'a check in a function of its own');
    assert.deepEqual(at(`async function s(res, x) { const d = x ? (res.ok ? 1 : 2) : await res.json(); }`), ['res'], 'a check in the other branch of a `? :`');
    assert.deepEqual(at(`async function s(res) { try { if (!res.ok) throw new Error('x'); } catch { return; } const d = await res.json(); }`), ['res'], 'a check inside a try\'s block');
    assert.deepEqual(at(`async function s(res) { const d = await res.json(); if (!res.ok) return; }`), ['res'], 'a check after the read');
    // The enclosing shape: the read under the check's condition, or after the check in a block that holds both.
    assert.deepEqual(at(`async function s() { const res = await f(); if (!res.ok && x) { const d = await res.json(); } }`), [],
        'REGRESSION: an enclosing check flagged (ReportsTab\'s pin retry reads `field` inside `if (!res.ok && …)`)');
    assert.deepEqual(at(`async function s(res) { if (!res.ok) { const b = await res.json().catch(() => null); return b; } const d = await res.json(); }`), [],
        'a refusal\'s body read inside the check, the landed body after it');
    assert.deepEqual(at(`async function s(res) { if (res.ok) { return res.json(); } }`), [], 'under the check');
    assert.deepEqual(at(`async function s(res) { if (!res.ok) { say(); } else { const j = await res.json(); } }`), [], 'in the check\'s else');
    assert.deepEqual(at(`async function s(res) { if (x || !res.ok) return; const d = await res.json(); }`), [], 'a check combined in a condition, before');
    assert.deepEqual(at(`async function s(res) { const d = res.ok && await res.json(); }`), [], 'a `&&`\'s left');
    assert.deepEqual(at(`const l = (r) => r.ok ? r.json() : null;`), [], 'an arrow\'s `? :`');
    assert.deepEqual(at(`async function s(e) { if (e) { const res = await f(); if (!res.ok) return; const d = await res.json(); } else { const res = await g(); if (!res.ok) return; const d = await res.json(); } }`), [],
        'each branch checked first');
});

test('(iii) self-test (§0.411): a check is what decides the path to the read — a mention, half a condition, a check that does not leave, or another binding\'s is none', () => {
    const at = (s) => bodyReadsBeforeOkOf(s).found.map((x) => x.name);
    const after = (body) => at(`async function s(x, gone, list) { const res = await f(); ${body} }`);
    const CAUGHT = {
        'a check that lets a refusal through when x is false': 'if (!res.ok && x) return; const d = await res.json();',
        'a condition that holds without the check': 'if (x || res.ok) { const d = await res.json(); }',
        'a mention': 'console.log(res.ok); const d = await res.json();',
        'a const never asked': 'const ok = res.ok; const d = await res.json();',
        'a check that does not leave': "if (!res.ok) say('x'); const d = await res.json();",
        'a check whose one branch leaves': 'if (!res.ok) { if (x) return; } const d = await res.json();',
        'words that may be blank': "const why = res.ok ? '' : wordsOf(res); if (why) return; const d = await res.json();",
        'a `||` that reads when it is not ok or x': 'const d = (res.ok && x) || await res.json();',
        'a `??`': 'const d = res.ok ?? await res.json();',
        'a loop\'s own response, the outer one checked': 'if (!res.ok) return; for (const q of list) { const res = await g(q); const d = await res.json(); }',
        'a nested block\'s own response': 'if (!res.ok) return; { const res = await g(); const d = await res.json(); }',
        'an inner function\'s own param': 'if (!res.ok) return; list.map(async (res) => { const d = await res.json(); });',
        'the outer response, a loop\'s own checked': 'for (const q of list) { const res = await g(q); if (!res.ok) return; } const d = await res.json();',
        'a blob': 'const file = await res.blob(); if (!res.ok) return;',
        'a blob with no check': 'save(await res.blob());',
    };
    for (const [what, body] of Object.entries(CAUGHT)) assert.deepEqual(after(body), ['res'], `caught: ${what}`);
    const PASSES = {
        'a check with another reason to leave': 'if (!res.ok || gone) return; const d = await res.json();',
        'a check and x': 'if (res.ok && x) { const d = await res.json(); }',
        'a refusal\'s body, under the check': 'if (!res.ok) { const d = await res.json(); throw wordsOf(d); }',
        'the landed body after the refusal\'s branch throws': 'if (!res.ok) { say(); throw new Error(await readRefusal(res)); } const d = await res.json();',
        'both branches leave': 'if (!res.ok) { if (x) return; else throw 1; } const d = await res.json();',
        'the other branch leaves': 'if (res.ok) { go(); } else { return; } const d = await res.json();',
        'a const of the check': 'const bad = !res.ok; if (bad) return; const d = await res.json();',
        'a const of the check, in a `? :`': 'const ok = res.ok === true; const d = ok ? await res.json() : null;',
        'false said as false': 'if (res.ok === false) return; const d = await res.json();',
        'true said as not true': 'if (res.ok !== true) return; const d = await res.json();',
        'Boolean()': 'if (!Boolean(res?.ok)) return; const d = await res.json();',
        'words only a refusal has': "const why = res.ok ? '' : wordsOf(res); if (why) { const d = await res.json(); }",
        'a loop left': 'for (const q of list) { const res = await g(q); if (!res.ok) continue; const d = await res.json(); }',
        'a switch\'s case': "switch (x) { case 1: if (!res.ok) break; { const d = await res.json(); } }",
        'a `||` that reads only a refusal': 'const d = res.ok || await res.json();',
        'a blob after its check': 'if (!res.ok) return; save(await res.blob());',
    };
    for (const [what, body] of Object.entries(PASSES)) assert.deepEqual(after(body), [], `passes: ${what}`);
    assert.equal(bodyReadsBeforeOkOf('async function s(res) { if (!res.ok) return; await res.blob(); await res.json(); }').reads, 2, 'both kinds of read are counted');
    // A new answer after the check is asked its own (ReportsTab's pin retry).
    const again = (body) => at(`async function s(x) { let res = await f(); ${body} }`);
    assert.deepEqual(again('if (!res.ok && x) { res = await g(); const d = await res.json(); }'), ['res'], 'REGRESSION: the first answer\'s check passed the second\'s read');
    assert.deepEqual(again('if (!res.ok) return; res = await g(); const d = await res.json(); if (!res.ok) return;'), ['res'], 'a check before the new answer, and one after its read');
    assert.deepEqual(again('if (!res.ok) return; res = await g(); if (!res.ok) return; const d = await res.json();'), [], 'the new answer checked');
    assert.deepEqual(again('if (!res.ok) return; res = await res.json();'), [], 'the body kept under the response\'s own name');
});

test('(iii) self-test (§0.411): a check turned round — the read past it is caught, a branch\'s read is counted as a refusal\'s', () => {
    const way = (body) => { const { found, bad } = bodyReadsBeforeOkOf(`async function s() { const res = await f(); ${body} }`); return [found.length, bad]; };
    assert.deepEqual(way('if (!res.ok) { const r = await res.json(); throw r; } const d = await res.json();'), [0, 1], 'a refusal\'s words, then the landed body');
    assert.deepEqual(way('if (res.ok) { const r = await res.json(); throw r; } const d = await res.json();'), [1, 0], 'REGRESSION: turned round, the landed body read only when refused, and passed');
    assert.deepEqual(way('if (res.ok) return; const d = await res.json();'), [1, 0]);
    assert.deepEqual(way('return res.ok ? res.json() : null;'), [0, 0]);
    assert.deepEqual(way('return res.ok ? null : res.json();'), [0, 1], 'a branch turned round');
    // On a shipped file: the export schedules' check turned round.
    const ex = read('src/Tabs/settings/data/ExportDetail.jsx');
    assert.equal(ex.split('if (!schRes.ok) ').length, 2);
    const names = (s) => bodyReadsBeforeOkOf(s).found.map((x) => x.name);
    assert.deepEqual([names(ex), names(ex.replace('if (!schRes.ok) ', 'if (schRes.ok) '))], [[], ['schRes']], 'REGRESSION: a check turned round passed');
});

test('(iii) self-test (§0.249): a name marked `outer` reads its check from the function holding the read', () => {
    const site = { file: 'x', text: '.then(ok).then(r => r.json())', why: 'a self-test', outer: true, check: ['const ok = (r) => {', 'if (!r.ok) throw new Error(', '.then(ok).then('] };
    const missing = (s, b = site) => bodyReadsBeforeOkOf(s).found.map((x) => namedCheckMissing(s, b, x));
    const good = "async function l() {\n  const ok = (r) => { if (!r.ok) throw new Error('x'); return r; };\n  f()\n    .then(ok).then(r => r.json())\n    .then(d => d); }";
    assert.deepEqual(missing(good), [false], 'the check before the read, in the holding function');
    assert.deepEqual(missing(good, { ...site, outer: undefined }), [true], 'without `outer` the arrow alone is read: no check');
    assert.deepEqual(missing(good.replace('if (!r.ok) throw', 'if (false) throw')), [true], 'REGRESSION: the refusal never thrown, the named read passed');
    assert.deepEqual(missing(good.replace('.then(ok).then(r', '.then(r')), [true], 'the chain that skips the check');
    assert.deepEqual(missing("const ok = (r) => { if (!r.ok) throw new Error('x'); return r; };\nasync function l() { f()\n    .then(ok).then(r => r.json()); }"), [true],
        'a check outside the holding function is none');
});

// ── (iv) ────────────────────────────────────────────────────────────────────────────────────────────────────────
// A caught failure is said in plain words (§0.247, docs/design/refusal-sweep Part 8): failureWords(e) — a refusal thrown
// in readRefusal's words passes through as said, a request that never left says "The server could not be reached.",
// anything else "Its answer could not be read." A catch param's raw `.message` said "Failed to fetch", "Unexpected token
// '<'" or a runtime error's own words. Since §0.411 over every source under src/ (SWEPT; until then an explicit list of
// the files each Part cleaned, outside which 27 catches of 24 Settings panels said e.message) and in every shape below,
// unless NAMED — but an argument of a console.* call is exempt: a line no member sees.
// A caught failure's raw words said by design: { file, text (the trimmed line), why } — none today.
const CAUGHT_MESSAGES = [];
// The helpers that hand a caught error, their first argument, on to a callback: the callback's param is the error too — the
// callback written there or named and defined in the file; one the scan cannot find is found itself.
// Any other call of that shape fails until it is named here (`handed`, below).
const HANDS_ON = new Set(['settingsSaid']);
// Every place a caught error's raw words are read: { line, text, shape }. The error is a catch param, the param of an
// `.catch(fn)` or `.then(ok, fn)` handler, a HANDS_ON callback's, or that of a function of this file called with it; any
// name given it carries it (`const x = e`,
// `x = e`, through `||`, `??`, `&&` and `? :`) as far as that name's own binding reaches; a node that binds the name again
// hides it. Also: `handlers` — the catch clauses with a param, the promise handlers, the callbacks and the functions of the file it
// read — and `handed`, the name of each call given the caught error first and a function with a param after it.
function caughtMessagesOf(src) {
    const found = [], handed = [], after = [];
    const lines = src.split('\n');
    const program = ast(src).program;
    const up = parentsOf(program);
    const seen = new Set(), entered = new Set(), widened = new Set();
    const at = (n, shape) => {
        if (seen.has(n)) return;
        seen.add(n);
        found.push({ line: n.loc.start.line, text: lines[n.loc.start.line - 1].trim(), shape });
    };
    const isCall = (n) => n.type === 'CallExpression' || n.type === 'OptionalCallExpression';
    const isMember = (n) => n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression';
    const propOf = (n) => (!n.computed && n.property.type === 'Identifier' ? n.property.name : n.computed && n.property.type === 'StringLiteral' ? n.property.value : null);
    const isConsoleCall = (n) => isCall(n) && isMember(n.callee) && n.callee.object.type === 'Identifier' && n.callee.object.name === 'console';
    const takesMessage = (p) => p.type === 'ObjectPattern' && p.properties.some((q) => q.type !== 'RestElement' && keyName(q) === 'message');
    // The function an argument is: written there, or named and defined in this file (a const's — a useCallback's too — or a
    // function declaration's); null for any other, or one with no param.
    const fnOf = (a) => {
        if (!a) return null;
        let f = a;
        if (a.type === 'Identifier') {
            const list = binderOf(up, a)?.body;
            f = (Array.isArray(list) ? list : []).map((s) => (s.type.startsWith('Export') && s.declaration) || s)
                .flatMap((s) => (s.type === 'VariableDeclaration' ? s.declarations : [s]))
                .find((d) => d.id && d.id.type === 'Identifier' && d.id.name === a.name);
            if (f?.type === 'VariableDeclarator') f = f.init;
            if (f?.type === 'CallExpression') f = f.arguments[0];
        }
        return f && FUNCS.has(f.type) && f.params.length > 0 ? f : null;
    };
    const scan = (body, names) => {
        const own = new Set(names);   // the names that hold the caught error, where the walk stands
        const is = (n) => !!n && (n.type === 'Identifier' ? own.has(n.name)
            : n.type === 'LogicalExpression' ? (n.operator !== '&&' && is(n.left)) || is(n.right)
            : n.type === 'ConditionalExpression' ? is(n.consequent) || is(n.alternate) : false);
        const given = (to, n) => {   // `to = <the error>`, declared or assigned
            if (takesMessage(to)) at(n, 'destructured');
            if (to.type !== 'Identifier') return;
            own.add(to.name);
            // A name bound outside the handler carries it as far as its own binding: read there afterwards.
            const binder = n.type === 'AssignmentExpression' ? binderOf(up, to) : null;
            if (binder && binder !== body && binder.start <= body.start && binder.end >= body.end) after.push([binder, to.name]);
        };
        const look = (m) => {
            if (isConsoleCall(m)) return;   // its arguments: a line no member sees
            const again = m === body ? [] : scopeBindings(m).map((b) => b.name);
            const held = again.filter((x) => own.has(x));
            for (const x of again) own.delete(x);
            if (isMember(m) && propOf(m) === 'message' && is(m.object)) at(m, 'message');
            if (m.type === 'VariableDeclarator' && is(m.init)) given(m.id, m);
            if (m.type === 'AssignmentExpression' && is(m.right)) { if (m.operator === '+=') at(m, '+'); else given(m.left, m); }
            if (m.type === 'TemplateLiteral') for (const x of m.expressions) if (is(x)) at(x, 'template');
            if (m.type === 'BinaryExpression' && m.operator === '+' && (is(m.left) || is(m.right))) at(m, '+');
            if ((isCall(m) || m.type === 'NewExpression') && m.callee.type === 'Identifier' && (['String', 'Error'].includes(m.callee.name) || (m.type === 'NewExpression' && /Error$/.test(m.callee.name))) && is(m.arguments[0])) at(m, `${m.callee.name}()`);
            if (isCall(m) && isMember(m.callee) && propOf(m.callee) === 'toString' && is(m.callee.object)) at(m, 'toString()');
            if (isCall(m) && is(m.arguments[0]) && m.arguments.length > 1) {
                const to = src.slice(m.callee.start, m.callee.end);
                const fns = m.arguments.slice(1).map(fnOf);
                if (HANDS_ON.has(to)) fns.forEach((f, i) => { if (f) enter(f.params[0], f.body); else at(m.arguments[i + 1], 'a callback not found'); });
                if (fns.some(Boolean)) handed.push({ to, line: m.loc.start.line });
            }
            const called = isCall(m) && m.callee.type === 'Identifier' && m.arguments.some(is) ? fnOf(m.callee) : null;
            if (called) m.arguments.forEach((a, i) => { if (is(a) && called.params[i]) enter(called.params[i], called.body); });
            for (const k of kids(m)) look(k);
            for (const x of again) if (held.includes(x)) own.add(x); else own.delete(x);
        };
        look(body);
    };
    const enter = (param, body) => {
        if (entered.has(param)) return;
        entered.add(param);
        if (takesMessage(param)) at(param, 'destructured');
        const p = param.type === 'AssignmentPattern' ? param.left : param;
        scan(body, p.type === 'Identifier' ? [p.name] : []);
    };
    const walk = (n) => {
        if (n.type === 'CatchClause' && n.param) enter(n.param, n.body);
        if (isCall(n) && isMember(n.callee)) {
            const f = fnOf(propOf(n.callee) === 'catch' ? n.arguments[0] : propOf(n.callee) === 'then' ? n.arguments[1] : null);
            if (f) enter(f.params[0], f.body);
        }
        for (const k of kids(n)) walk(k);
    };
    walk(program);
    while (after.length) {   // each outer name once, over its own binding
        const [binder, name] = after.pop();
        const key = `${binder.type} ${binder.start} ${name}`;
        if (!widened.has(key)) { widened.add(key); scan(binder, [name]); }
    }
    return { handlers: entered.size, found: found.sort((a, b) => a.line - b.line), handed };
}

test('(iv) under src/, no caught failure is said in its raw words — failureWords(e) — unless named; a console line is exempt (§0.411: every source, SWEPT)', () => {
    const found = [], handed = [];
    let handlers = 0;
    // Moved floor (§0.411): 269 handlers over all of src/ (274 since §0.448), measured after the panels' part — the catch clauses with a param, the
    // promise handlers, settingsSaid's callbacks and the functions of a file its caught errors are handed to (it was
    // 187 catch clauses over the 55 files the sweep had cleaned). Fewer
    // means the scan lost its shape, or a change took handlers out: say so here, and in refusal-sweep's G4.
    for (const f of SWEPT) {
        const r = caughtMessagesOf(read(f));
        handlers += r.handlers;
        for (const x of r.found) found.push({ file: f, ...x });
        for (const x of r.handed) handed.push({ file: f, ...x });
    }
    assert.ok(handlers >= 274, `the scan sees the handlers of caught failures (${handlers}) — fewer means it lost its shape`);
    const named = (x) => CAUGHT_MESSAGES.some((b) => b.file === x.file && b.text === x.text);
    const unnamed = found.filter((x) => !named(x));
    assert.deepEqual(unnamed, [], `a caught failure said in its raw words — "Failed to fetch", "Unexpected token '<'" — say failureWords(e) (src/utils/refusalWords.js), or name it in CAUGHT_MESSAGES:\n${unnamed.map((x) => `  ${x.file}:${x.line} [${x.shape}] ${x.text}`).join('\n')}`);
    const stale = CAUGHT_MESSAGES.filter((b) => !found.some((x) => x.file === b.file && x.text === b.text));
    assert.deepEqual(stale, [], 'a named read that is gone — take its name out');
    for (const b of CAUGHT_MESSAGES) assert.ok(SWEPT.includes(b.file) && b.why.length > 10, `${b.file}: a source under src/, with a reason`);
    // A helper given the caught error and a callback hands it on: the callback is read only where the helper is in HANDS_ON.
    assert.deepEqual(handed.filter((x) => !HANDS_ON.has(x.to)), [], 'a call that takes the caught error and a callback — read what it hands the callback: name it in HANDS_ON');
    assert.deepEqual([...HANDS_ON].filter((to) => !handed.some((x) => x.to === to)), [], 'a named helper no source hands an error to — take its name out');
});

test('(iv) self-test: the scan catches each shape a catch said its raw words in, passes failureWords and a console line', () => {
    const at = (s) => caughtMessagesOf(s).found.map((x) => x.text);
    assert.equal(at(`async function a() { try { await f(); } catch (e) { setError(e.message); } }`).length, 1, 'e.message (the panels\' shape)');
    assert.equal(at(`async function a() { try { await f(); } catch (err) { setError(err?.message); } }`).length, 1, 'e?.message');
    assert.equal(at(`async function a() { try { await f(); } catch (e) { const error = (e && e.message) || 'Could not get a download link'; say(error); } }`).length, 1, '(e && e.message) — useDocuments\' shape');
    assert.equal(at('async function a(label) { try { await f(); } catch (e) { setCalError(`${label} not saved — ${e.message}`); } }').length, 1, 'in a template — the calendar\'s shape');
    assert.equal(at(`async function a() { try { await f(); } catch (e) { setRunsFor({ runs: [], error: e.message || 'No answer from the server.' }); } }`).length, 1, 'with fallback words');
    assert.equal(at(`async function a() { try { await f(); } catch ({ message }) { setError(message); } }`).length, 1, 'destructured for its message');
    assert.equal(at(`async function a() { try { await f(); } catch (e) { list.forEach(() => say(e.message)); } }`).length, 1, 'inside a nested function that does not bind the name');
    // Passes: plain words, the console, another name, a name bound again.
    assert.deepEqual(at(`async function a() { try { await f(); } catch (e) { setError(failureWords(e)); } }`), [], 'failureWords');
    assert.deepEqual(at(`async function a() { try { await f(); } catch (err) { console.warn('a follow-up (non-blocking):', err.message); } }`), [], 'REGRESSION: a console line flagged — no member sees it');
    assert.deepEqual(at(`async function a() { try { await f(); } catch (e) { console.error(\`load: \${e?.message}\`); } }`), [], 'a console template');
    assert.deepEqual(at(`async function a() { try { await f(); } catch (e) { setError(data.message); } }`), [], 'another name\'s message');
    assert.deepEqual(at(`async function a() { try { await f(); } catch (e) { list.forEach((e) => say(e.message)); } }`), [], 'a param that binds the name again');
    assert.deepEqual(at(`async function a(e) { say(e.message); }`), [], 'no catch: not this scan\'s');
    assert.deepEqual(at(`async function a() { try { await f(); } catch { setError('x'); } }`), [], 'a catch with no param');
    // ...and a console call that says the words on screen as well is still caught on the screen's line.
    assert.equal(at(`async function a() { try { await f(); } catch (e) { console.warn(e.message); setError(e.message); } }`).length, 1, 'the screen\'s read, not the console\'s');
    // An inner catch of the same name is its own: one read each, never counted twice.
    assert.equal(at(`async function a() { try { await f(); } catch (e) { try { g(); } catch (e) { say(e.message); } } }`).length, 1, 'the inner catch\'s read once');
});

test('(iv) self-test (§0.411): the scan catches the raw words by every other road — another name, String(), a template, a sum, a promise\'s handler, settingsSaid\'s callback', () => {
    const shapes = (s) => caughtMessagesOf(s).found.map((x) => x.shape);
    const inCatch = (body) => shapes(`async function a() { try { await f(); } catch (e) { ${body} } }`);
    const CAUGHT = {
        'an alias': ['const err = e; say(err.message);', 'message'],
        'an alias with a fallback': ['const err = e || {}; say(err.message);', 'message'],
        'an alias by a condition': ['const err = e instanceof Error ? e : null; say(err.message);', 'message'],
        'an alias of an alias': ['const x = e; const y = x; say(y.message);', 'message'],
        'given to a name inside the catch': ['let last; last = e; say(last.message);', 'message'],
        'a computed key': ["say(e['message']);", 'message'],
        'destructured in the body': ['const { message } = e; say(message);', 'destructured'],
        'destructured under another name': ['const { message: m } = e; say(m);', 'destructured'],
        'destructured into a name that stands': ['let message; ({ message } = e); say(message);', 'destructured'],
        'String()': ['say(String(e));', 'String()'],
        'toString()': ['say(e.toString());', 'toString()'],
        'an Error made of it': ['throw new Error(e);', 'Error()'],
        'a template': ['say(`Not saved: ${e}`);', 'template'],
        'a sum': ["say('Not saved: ' + e);", '+'],
        'a sum, the error first': ["say(e + '.');", '+'],
        'added to the words': ["let w = ''; w += e; say(w);", '+'],
        'settingsSaid\'s callback': ['say(settingsSaid(e, (x) => `Team not deleted: ${x.message}`));', 'message'],
        'settingsSaid\'s callback under the same name': ['say(settingsSaid(e, (e) => `Team not deleted: ${e.message}`));', 'message'],
        'an error of another kind made of it': ['throw new TypeError(e);', 'TypeError()'],
        'settingsSaid\'s callback, by its name': ['const notSaid = (x) => `Not saved: ${x.message}`; say(settingsSaid(e, notSaid));', 'message'],
        'settingsSaid\'s callback, a name the file does not define': ['say(settingsSaid(e, props.notSaid));', 'a callback not found'],
        'a function of the file': ['const fail = (err) => setError(err.message); fail(e);', 'message'],
        'a function of the file, the error its second': ['say(wordsBy("Team", e)); function wordsBy(what, err) { return `${what}: ${err}`; }', 'template'],
        'a function of the file through another': ['const words = (y) => String(y); const fail = (x) => setError(words(x)); fail(e);', 'String()'],
        'a function of the file, a useCallback': ['const fail = useCallback((err) => setError(err.message), []); fail(e);', 'message'],
        'settingsSaid\'s callback, String()': ['say(settingsSaid(e, (x) => String(x)));', 'String()'],
    };
    for (const [what, [body, shape]] of Object.entries(CAUGHT)) assert.deepEqual(inCatch(body), [shape], `caught: ${what}`);
    assert.deepEqual(shapes('f().catch((err) => setError(err.message));'), ['message'], 'a .catch handler');
    assert.deepEqual(shapes('f().catch(function (err) { setError(err.message); });'), ['message'], 'a .catch handler, a function');
    assert.deepEqual(shapes('f().then(ok, (err) => setError(err.message));'), ['message'], 'a .then\'s second argument');
    assert.deepEqual(shapes('f().catch(({ message }) => setError(message));'), ['destructured'], 'a handler that destructures it');
    for (const by of ['f().catch(fail);', 'f().then(ok, fail);']) {
        assert.deepEqual(shapes(`const fail = (err) => setError(err.message); ${by}`), ['message'], `a handler by its name: ${by}`);
        assert.deepEqual(shapes(`export function fail(err) { setError(err.message); } ${by}`), ['message'], `an exported function: ${by}`);
    }
    // On the shipped files: each function that says a caught error for its file, its plain words taken out.
    for (const [f, from, to] of [
        ['src/Tabs/settings/company/CompanyCalendarDetail.jsx', '`Failed to sync — ${failureWords(e)}`', '`Failed to sync — ${e.message}`'],
        ['src/Tabs/ReportsTab.jsx', '`Schedule not saved — ${failureWords(e)}`', '`Schedule not saved — ${e.message}`'],
        ['src/Tabs/settings/people/UsersDetail.jsx', '`${notWords}${failureWords(err)}`', '`${notWords}${err.message}`'],
    ]) {
        const src = read(f);
        assert.equal(src.split(from).length, 2, `${f}: ${from}`);
        assert.deepEqual(shapes(src.replace(from, () => to)), ['message'], `REGRESSION: ${f}: its helper says the raw words and passed`);
    }
    // Given to a name of the function's own, and said after the catch.
    assert.deepEqual(shapes('async function a() { let failed = null; try { await f(); } catch (e) { failed = e; } if (failed) say(failed.message); }'), ['message'], 'kept, and said after the catch');
    const PASSES = {
        'failureWords': 'say(failureWords(e));',
        'failureWords of an alias': 'const err = e; say(`Not saved: ${failureWords(err)}`);',
        'settingsSaid alone': 'say(settingsSaid(e));',
        'settingsSaid\'s callback in failureWords': 'say(settingsSaid(e, (x) => `Team not deleted: ${failureWords(x)}`));',
        'a function of the file that says plain words': 'const fail = (err) => setError(failureWords(err)); fail(e);',
        'a function of the file not given the error': 'const say2 = (row) => say(row.message); say2(data);',
        'a function of the file given it elsewhere': 'const both = (row, err) => say(row.message, failureWords(err)); both(data, e);',
        'its other fields': 'const unknown = e.unknown === true; if (e?.landed) readAgain(id); throw e;',
        'a name bound again by a callback': 'list.map((e) => e.message);',
        'an alias bound again by a callback': 'const err = e; list.map((err) => err.message); say(failureWords(err));',
        'an alias of a block, its name another\'s outside': '{ const row = e; note(failureWords(row)); } say(row.message);',
        'a sum of numbers': 'say(1 + n);',
        'a template of the plain words': 'const words = failureWords(e); say(`Not saved: ${words}`);',
        'a console sum': "console.warn('x: ' + e, String(e), `${e}`);",
    };
    for (const [what, body] of Object.entries(PASSES)) assert.deepEqual(inCatch(body), [], `passes: ${what}`);
    assert.deepEqual(shapes("f().catch((err) => console.warn('x', err.message));"), [], 'a handler\'s console line (App.jsx addAudit)');
    assert.deepEqual(shapes('f().then((row) => say(row.message), () => say(null));'), [], 'a .then\'s first argument is no failure');
    assert.deepEqual(shapes('async function a() { let failed = null; try { await f(); } catch (e) { failed = e; } if (failed) say(failureWords(failed)); }'), [], 'kept, and said in plain words');
    // A helper that takes the error and a callback is named, or fails: the callback of one not in HANDS_ON is not read.
    const handed = (body) => caughtMessagesOf(`async function a() { try { await f(); } catch (e) { ${body} } }`).handed.map((x) => x.to);
    assert.deepEqual(handed('say(wordsBy(e, (x) => x.message));'), ['wordsBy'], 'another helper of the shape is seen');
    assert.deepEqual(handed('say(shell.wordsBy(e, 1, (x) => x.message));'), ['shell.wordsBy'], 'a member\'s too');
    assert.deepEqual(handed('const w = (x) => x.message; say(wordsBy(e, w));'), ['wordsBy'], 'its callback by a name');
    assert.deepEqual(handed('later(e, () => go()); say(wordsBy(x, (y) => y));'), [], 'a callback that takes nothing, or a call not given the error, hands on none');
    // Each handler counted once.
    assert.equal(caughtMessagesOf('async function a() { try { await f(); } catch (e) { say(settingsSaid(e, (x) => failureWords(x))); } } f().catch((e) => 1).then(ok, (e) => 2); try { g(); } catch { h(); }').handlers, 4, 'a catch, a callback, two promise handlers; a catch with no param is none');
});

// ── The words (src/utils/refusalWords.js) — RUN ─────────────────────────────────────────────────────────────────
test('refusalWords: the server\'s words with its ref, else "The server returned N." — never undefined', () => {
    const res = (status) => ({ status });
    assert.equal(refusalWords(res(400), { error: 'listPrice is required', field: 'listPrice' }), 'listPrice is required');
    assert.equal(refusalWords(res(500), { error: 'Internal error', requestId: 'req_9' }), 'Internal error (ref req_9)');
    assert.equal(refusalWords(res(403), { error: 'Admin only' }), 'Admin only', 'a 403 keeps the server\'s words (refusalOf, the write paths\', does not)');
    assert.equal(refusalWords(res(404), {}), 'The server returned 404.');
    assert.equal(refusalWords(res(502), null), 'The server returned 502.', 'a body that was not JSON');
    assert.equal(refusalWords(res(500), { error: '   ' }), 'The server returned 500.', 'blank words are no words');
    assert.equal(refusalWords(res(500), { error: { message: 'x' } }), 'The server returned 500.', 'words that are not a string');
    assert.equal(refusalWords(res(500), 'Bad Gateway'), 'The server returned 500.', 'a body that is not an object');
    assert.equal(refusalWords(res(409), { error: ' In use ', requestId: '' }), 'In use', 'trimmed; an empty ref is none');
    assert.equal(refusalWords(undefined, undefined), 'The server returned no answer.');
});

test('readRefusal: reads the body once, as JSON when it is; never throws', async () => {
    const answer = (status, body) => ({ status, json: async () => { if (body instanceof Error) throw body; return body; } });
    assert.equal(await readRefusal(answer(400, { error: 'name is required' })), 'name is required');
    assert.equal(await readRefusal(answer(502, new SyntaxError("Unexpected token '<'"))), 'The server returned 502.', 'an HTML page');
    assert.equal(await readRefusal(answer(500, new TypeError('body used already'))), 'The server returned 500.');
    assert.equal(await readRefusal(answer(404, null)), 'The server returned 404.', 'an empty body');
});

// failureWords (§0.243's second fix round): the BackupDetail load banner and the Documents library said `e.message` — a
// 200 whose body was not JSON said "Unexpected token '<'", a request that never reached the server "Failed to fetch".
test('failureWords: a refusal\'s words pass through; a network or parse failure says plain words — never a parse error\'s', async () => {
    assert.equal(failureWords(new Error('Admin only')), 'Admin only', 'readRefusal\'s words, as thrown');
    assert.equal(failureWords(new Error('Internal error (ref req_9)')), 'Internal error (ref req_9)');
    assert.equal(failureWords(new Error('The server returned 502.')), 'The server returned 502.');
    for (const m of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed']) {
        assert.equal(failureWords(new TypeError(m)), 'The server could not be reached.', m);
    }
    assert.equal(failureWords(new SyntaxError("Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON")), 'Its answer could not be read.', 'REGRESSION: a parse error\'s words');
    assert.equal(failureWords(new TypeError("Cannot read properties of null (reading 'snapshots')")), 'Its answer could not be read.', 'a body of null read as an object');
    assert.equal(failureWords(new RangeError('Invalid time value')), 'Its answer could not be read.', 'a runtime error\'s words are not said');
    assert.equal(failureWords(new Error('   ')), 'Its answer could not be read.', 'blank words are no words');
    for (const v of [undefined, null, 'Failed to fetch', { message: 'x' }]) assert.equal(failureWords(v), 'Its answer could not be read.', String(v));
    // As the screens use it: the ok check first, readRefusal's words thrown, failureWords in the catch.
    const said = async (res) => { try { if (!res.ok) throw new Error(await readRefusal(res)); await res.json(); return ''; } catch (e) { return failureWords(e); } };
    const html = async () => { throw new SyntaxError("Unexpected token '<'"); };
    assert.equal(await said({ ok: false, status: 403, json: async () => ({ error: 'Admin only' }) }), 'Admin only');
    assert.equal(await said({ ok: false, status: 502, json: html }), 'The server returned 502.');
    assert.equal(await said({ ok: true, status: 200, json: html }), 'Its answer could not be read.', 'a 200 whose body is not JSON');
    assert.equal(await said({ ok: true, status: 200, json: async () => ({}) }), '');
});

test('the four settings panels throw the words, reading the body only after the ok check (5a)', () => {
    const S = 'src/Tabs/settings/';
    // ExportDetail 4 → 5: the ad-hoc export's refusal joined (§0.243's re-check). Moved pin (§0.243's second fix round):
    // ExportDetail's import names failureWords too — its Pause / Enable and Mark complete say their refusals. Moved pin
    // (§0.247, docs/design/refusal-sweep Part 8): ONE_HELPER became the two names in every panel — each catch says
    // failureWords(e), never a raw e.message (scan (iv) below).
    // Moved in §0.264 (the unknown-save rule, Part 5): each write's refusal is thrown with whether it is the server's own
    // (WRITE_THROW — writeRefusalOf's words, refusalError's `unknown`), so its catch says "not …" only for that and any other
    // answer as may-have; a read keeps `throw new Error(await readRefusal(res))`. Each file's count split, none dropped:
    //   ExportDetail 5 = 0 reads + 2 WRITE_THROW (Pause / Enable, Mark complete) + 3 writes that read the refused body
    //     themselves for heardRefusal and landedBefore (a schedule's save, a GDPR request's save, the ad-hoc export —
    //     each a create that keeps its id, `const refused = await res.json().catch(() => null);`);
    //   ApiKeysDetail 2 = 1 read (the keys' load) + 1 WRITE_THROW (Revoke) — its create pinned in 5a below;
    //   AutomationsDetail 4 = 2 reads (the load, the run history) + 2 WRITE_THROW (Pause / Resume, Delete);
    //   WebhooksDetail 3 = 1 read (the load) + 2 WRITE_THROW (Pause / Resume, Delete).
    const WRITE_THROW = '{ const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }';
    const IMPORTS = {
        'data/ExportDetail.jsx': "import { readRefusal, failureWords, refusalWords, heardRefusal, landedBefore, maybeSaid, writeRefusalOf, refusalError, unknownOf } from '../../../utils/refusalWords.js';",
        'integrations/ApiKeysDetail.jsx': "import { readRefusal, failureWords, writeRefusalOf, refusalError, unknownOf, thrownSaid, landedBefore } from '../../../utils/refusalWords.js';",
        'integrations/AutomationsDetail.jsx': "import { readRefusal, failureWords, maybeSaid, writeRefusalOf, refusalError, unknownOf, thrownSaid } from '../../../utils/refusalWords.js';",
        'integrations/WebhooksDetail.jsx': "import { readRefusal, failureWords, writeRefusalOf, refusalError, unknownOf, thrownSaid, landedBefore } from '../../../utils/refusalWords.js';",
    };
    // Moved in §0.342: ExportDetail's Run now reads its refused body too (heardRefusal, landedBefore — its run id kept): 3 → 4;
    // 4 → 5 in §0.433: a completed erasure's Reopen (as it stands now, 'already').
    for (const [file, reads, writes, ownReads] of [['data/ExportDetail.jsx', 0, 2, 5], ['integrations/ApiKeysDetail.jsx', 1, 1, 0], ['integrations/AutomationsDetail.jsx', 2, 2, 0], ['integrations/WebhooksDetail.jsx', 1, 2, 0]]) {
        const s = code(read(S + file));
        assert.ok(s.includes(IMPORTS[file]), `${file}: the one helper`);
        assert.equal(s.split('throw new Error(await readRefusal(res));').length - 1, reads, `${file}: ${reads} read refusals said in the server's words`);
        // Since §0.271 a Delete or Revoke throws unless the answer says it is done already (landedBefore) — the same refusal, counted.
        const WRITE_THROW_UNLESS_DONE = '{ const r = await writeRefusalOf(res); if (!landedBefore(res.status, r.body)) throw refusalError(r.words, r.heard); }';
        // Since §0.341 the Mark complete throws unless the server handed back the request as stored, 'already' (keptAsStored).
        const WRITE_THROW_UNLESS_KEPT = '{ const r = await writeRefusalOf(res); if (!keptAsStored(r)) throw refusalError(r.words, r.heard); }';
        assert.equal(s.split(WRITE_THROW).length - 1 + s.split(WRITE_THROW_UNLESS_DONE).length - 1 + s.split(WRITE_THROW_UNLESS_KEPT).length - 1, writes, `${file}: ${writes} write refusals said in the server's words, with whether they are its own`);
        assert.equal(s.split('const refused = await res.json().catch(() => null);').length - 1, ownReads, `${file}: ${ownReads} writes that read the refused body themselves`);
        assert.ok(!/const (d|data)\s*= await res\.json\(\);\s*if \(!res\.ok\) throw new Error\(\1\.error\)/.test(s), `${file}: REGRESSION — the body read before the ok check, its words undefined`);
    }
    // A refused run history is not "No runs yet" (the same file, same shape): it says it couldn't be opened.
    const a = code(read(S + 'integrations/AutomationsDetail.jsx'));
    order(between(a, '    const handleViewRuns = async (rule) => {', '\n    };'),
        "const res  = await dbFetch(`/.netlify/functions/automations?runs=${rule.id}`);",
        'if (!res.ok) throw new Error(await readRefusal(res));',
        'const data = await res.json();',
        // Moved pin (§0.247 Part 8): `e.message || 'No answer from the server.'` → failureWords(e).
        '} catch(e) { setRunsFor({ rule, runs: [], error: failureWords(e) }); }');
    order(a, ') : runsFor.error ? (', "The run history couldn't be opened", ') : runsFor.runs.length === 0 ? (');
    // The ad-hoc export and the panel's load: the ok checks first, each list's refusal named.
    const ex = code(read(S + 'data/ExportDetail.jsx'));
    // Moved in §0.264 (the unknown-save rule, Part 5): the ad-hoc export reads its refused body once, for its words and
    // whether an earlier press landed; a landed answer that cannot be read is a run made whose file never came.
    order(between(ex, '    const handleAdHoc = async () => {', '\n    };'),
        'if (!res.ok) {', 'const refused = await res.json().catch(() => null);', 'if (held && landedBefore(res.status, refused)) {',
        'const data = await res.json().catch(() => null);',
        "if (!data || !data.download) { setAdhocError('The export ran, but its file could not be read — press Download now for a new one.'); return; }",
        'const dl  = data.download;');
    order(between(ex, '        const load = async () => {', '\n        };'),
        "if (!schRes.ok)  throw new Error(`Failed to load schedules: ${await readRefusal(schRes)}`);",
        "if (!runRes.ok)  throw new Error(`Failed to load runs: ${await readRefusal(runRes)}`);",
        "if (!dsrRes.ok)  throw new Error(`Failed to load DSR queue: ${await readRefusal(dsrRes)}`);",
        'schRes.json(), runRes.json(), dsrRes.json(),');
});

// ExportDetail's Pause / Enable and Mark complete (§0.243's second fix round): they threw readRefusal's words, and the
// catch only put the row back — nothing said why. RUN: both extracted and run; WIRING: the banner kept until closed.
test('Export: a refused Pause / Enable or Mark complete puts the row back AND says why, kept until closed — RUN', async () => {
    const ex = code(read('src/Tabs/settings/data/ExportDetail.jsx'));
    const fns = between(ex, '    const handleToggle = async (sched) => {', '\n    };') + '\n    };\n'
        + between(ex, '    const handleDsrStatus = async (dsr, newStatus) => {', '\n    };') + '\n    };';
    // The banner as React holds it: a string set, or an updater over it (a landed retry clears its own row's words).
    const bannerSetter = (state) => (v) => { if (typeof v === 'function') state.banner = v(state.banner); else { state.banner = v; state.said.push(v); } };
    const run = async (answer) => {
        const state = { schedules: [{ id: 'sch_1', name: 'Weekly accounts', enabled: true }, { id: 'sch_2', name: 'Paused one', enabled: false }],
            dsr: [{ id: 'dsr_1', subject: 'a@x.test', status: 'open' }], said: [], banner: '' };
        // Moved (§0.247 review fix): the toggle holds its schedule (busyScheds, setBusyIds) and names its banner's schedule
        // (errorSched), which a request's words let go.
        // Moved in §0.264 (the unknown-save rule, Part 5): the handlers read the rule's helpers — handed in as the real ones.
        const make = new Function('setSchedules', 'setDsrItems', 'dbFetch', 'readRefusal', 'failureWords', 'setActionError', 'busyScheds', 'setBusyIds', 'errorSched',
            'writeRefusalOf', 'refusalError', 'unknownOf', 'maybeSaid',
            `${fns}\nreturn { handleToggle, handleDsrStatus };`);
        const h = make((f) => { state.schedules = f(state.schedules); }, (f) => { state.dsr = f(state.dsr); },
            async () => { if (answer instanceof Error) throw answer; return answer; }, readRefusal, failureWords, bannerSetter(state),
            { current: new Set() }, () => {}, { current: null }, writeRefusalOf, refusalError, unknownOf, maybeSaid);
        await h.handleToggle(state.schedules[0]);
        await h.handleToggle(state.schedules[1]);
        await h.handleDsrStatus(state.dsr[0], 'completed');
        return state;
    };
    const refused = await run({ ok: false, status: 403, json: async () => ({ error: 'Admin only' }) });
    assert.deepEqual(refused.schedules.map((s) => s.enabled), [true, false], 'put back');
    assert.equal(refused.dsr[0].status, 'open', 'put back');
    assert.deepEqual(refused.said, ['"Weekly accounts" was not paused — Admin only', '"Paused one" was not enabled — Admin only',
        'Request dsr_1 was not marked complete — Admin only'], 'REGRESSION: a refusal put the row back and said nothing');
    // Moved in §0.264 (the unknown-save rule, Part 5): a page and a request with no answer prove nothing — each row keeps
    // the change and says it may have been made, in plain words (never "Failed to fetch" or the page's parse error).
    const html = await run({ ok: false, status: 502, json: async () => { throw new SyntaxError("Unexpected token '<'"); } });
    assert.equal(html.said[0], '"Weekly accounts" may have been paused — reload the page to see whether it was: The server returned 502.');
    assert.deepEqual(html.schedules.map((s) => s.enabled), [false, true], 'kept as pressed (state §0.264)');
    assert.equal(html.dsr[0].status, 'completed', 'kept as pressed (state §0.264)');
    const offline = await run(new TypeError('Failed to fetch'));
    assert.deepEqual(offline.said, ['"Weekly accounts" may have been paused — reload the page to see whether it was: The server could not be reached.',
        '"Paused one" may have been enabled — reload the page to see whether it was: The server could not be reached.',
        'Request dsr_1 may have been marked complete — reload the page to see whether it was: The server could not be reached.'], 'REGRESSION: "Failed to fetch" said');
    assert.deepEqual(offline.schedules.map((s) => s.enabled), [false, true], 'kept as pressed (state §0.264)');
    // A 403 with no words of the server's (a gateway's) proves nothing either (state §0.264).
    const wordless = await run({ ok: false, status: 403, json: async () => ({}) });
    assert.equal(wordless.said[0], '"Weekly accounts" may have been paused — reload the page to see whether it was: The server returned 403.');
    const landed = await run({ ok: true, status: 200, json: async () => ({ schedule: { id: 'sch_1', name: 'Weekly accounts', enabled: false }, dsr: { id: 'dsr_1', status: 'completed' } }) });
    assert.deepEqual(landed.said, [], 'landed: nothing said');
    assert.equal(landed.dsr[0].status, 'completed');
    // A refusal, then its retry landing: the banner about that row goes; one about another row stands (the re-check).
    {
        const state = { schedules: [{ id: 'sch_1', name: 'Weekly accounts', enabled: true }], dsr: [{ id: 'dsr_1', status: 'open' }], said: [], banner: '' };
        const answers = [new TypeError('Failed to fetch'), { ok: true, status: 200, json: async () => ({ schedule: { id: 'sch_1', name: 'Weekly accounts', enabled: false } }) }];
        const errorSched = { current: null };
        const h = new Function('setSchedules', 'setDsrItems', 'dbFetch', 'readRefusal', 'failureWords', 'setActionError', 'busyScheds', 'setBusyIds', 'errorSched',
            'writeRefusalOf', 'refusalError', 'unknownOf', 'maybeSaid',
            `${fns}\nreturn { handleToggle, handleDsrStatus };`)(
            (f) => { state.schedules = f(state.schedules); }, (f) => { state.dsr = f(state.dsr); },
            async () => { const a = answers.shift(); if (a instanceof Error) throw a; return a; }, readRefusal, failureWords, bannerSetter(state),
            { current: new Set() }, () => {}, errorSched, writeRefusalOf, refusalError, unknownOf, maybeSaid);
        await h.handleToggle(state.schedules[0]);
        // Moved in §0.264 (the unknown-save rule, Part 5): no answer — may have been paused.
        assert.equal(state.banner, '"Weekly accounts" may have been paused — reload the page to see whether it was: The server could not be reached.');
        await h.handleToggle(state.schedules[0]);
        assert.equal(state.banner, '', 'REGRESSION: the banner still says "not paused" beside a schedule that paused');
        state.banner = 'Request dsr_9 was not marked complete — Admin only';
        answers.push({ ok: true, status: 200, json: async () => ({ schedule: { id: 'sch_1', name: 'Weekly accounts', enabled: true } }) });
        await h.handleToggle(state.schedules[0]);
        assert.equal(state.banner, 'Request dsr_9 was not marked complete — Admin only', 'another row\'s words stand until closed');
    }
    // Kept until closed (§18b123 rule 4): its own Close, never a timer; drawn on the panel.
    // Moved pin (§0.247 review fix): the Close also lets go of the schedule the banner spoke of.
    order(between(ex, '{actionError && (', '\n            )}'), '<div role="alert"', '✕ {actionError}', "<button onClick={() => { errorSched.current = null; setActionError(''); }}", 'Close');
    assert.ok(!/setTimeout\([^)]*setActionError/.test(ex), 'REGRESSION: the words closed on a timer');
});

// The three create paths (an API key, a webhook, an automation): the ok check first, the org checked after every read
// and before anything is done (each file's stillOrg in its place) — RUN, the lines extracted from each file.
// Moved in §0.264 (the unknown-save rule, Part 5): the refusal is read by writeRefusalOf and thrown with whether it is the
// server's own (refusalError — `unknown: false` only for a 4xx in its words), so the catch says "not …" only for that;
// and every create's landed answer is read with a catch (null) — landed is landed, never thrown as "not created" (the
// webhook's since §0.247; the key's and the rule's since §0.264, each then saying its value or row could not be read).
const CREATE_LINES = [
    'const r    = res.ok ? null : await writeRefusalOf(res);',
    'const data = res.ok ? await res.json().catch(() => null) : null;',
    'if (!stillOrg(askedOrg)) return;',
    'if (r) throw refusalError(r.words, r.heard);',
];
test('5a: a create refused says the server\'s words and parses no body; an org switched away from does nothing — RUN', async () => {
    const S = 'src/Tabs/settings/integrations/';
    for (const [file, from, to] of [
        [S + 'ApiKeysDetail.jsx', '    const handleCreate = async () => {', 'setResult(data);'],
        [S + 'WebhooksDetail.jsx', '    const handleCreate = async () => {', "setSecret(typeof data?.secret === 'string' ? data.secret : '');"],
        // Moved in §0.264: the rule's answer is `saved` — an edit whose answer cannot be read keeps the copy sent.
        [S + 'AutomationsDetail.jsx', '    const handleSave = async () => {', 'if (onSaved) onSaved(saved || '],
    ]) {
        const fnText = between(code(read(file)), from, to);
        order(fnText, 'const res  = await dbFetch(', ...CREATE_LINES);
        assert.ok(!/const data = await res\.json\(\);\s*if \(!stillOrg/.test(fnText), `${file}: REGRESSION — the body read before the ok check`);
        const lines = fnText.split('\n').map((l) => l.trim()).filter((l) => CREATE_LINES.includes(l));
        assert.deepEqual(lines, CREATE_LINES, `${file}: the four lines, together, in order`);
        const run = new Function('writeRefusalOf', 'refusalError', 'stillOrg', `return async (res, askedOrg) => { ${lines.join('\n')}\nreturn data; };`)(writeRefusalOf, refusalError, (o) => o === 'org_a');
        assert.equal(await run({ ok: true, status: 201, json: async () => { throw new SyntaxError("Unexpected token '<'"); } }, 'org_a'), null,
            `${file}: a create made whose answer cannot be read: landed, its body null — never thrown as not made`);
        let parsed = 0;
        const answer = (status, body, json = true) => ({ ok: status < 300, status, json: async () => { parsed++; if (!json) throw new SyntaxError("Unexpected token '<'"); return body; } });
        // A page proves nothing: its status said, and `unknown` — the catch says it may have been made (state §0.264).
        await assert.rejects(run(answer(502, null, false), 'org_a'), (e) => e.message === 'The server returned 502.' && e.unknown === true, `${file}: a page that was not JSON`);
        await assert.rejects(run(answer(400, { error: 'name is required' }), 'org_a'), (e) => e.message === 'name is required' && e.unknown === false, 'the server\'s own refusal');
        await assert.rejects(run(answer(400, {}), 'org_a'), (e) => e.message === 'The server returned 400.' && e.unknown === true, 'a wordless 400 is not the server\'s own refusal (state §0.264)');
        parsed = 0;
        assert.deepEqual(await run(answer(200, { key: { id: 'k1' } }), 'org_a'), { key: { id: 'k1' } }, 'accepted: its answer');
        assert.equal(parsed, 1, 'the body read once');
        assert.equal(await run(answer(200, { key: { id: 'k1' } }), 'org_b'), undefined, 'an org switched away from: nothing done');
        assert.equal(await run(answer(403, { error: 'Admin only' }), 'org_b'), undefined, 'a refusal for an org switched away from: not said');
    }
});

// ── 5b BackupDetail's downloads — RUN ───────────────────────────────────────────────────────────────────────────
// Moved in §0.340 (real backups; Jeff, 7 Dec: "downloaded by a short signed link", "Log every export"): the page no longer
// fetches a snapshot's JSON and saves it — saveSnapshotFile, its Blob and its object URL are gone. It asks backup.mjs
// `?id&link=1&zone` for a short signed link and follows it only when it is https; the server writes the audit row. The
// same answers are run (ok, refused, crashed, offline) and three more (no https link, a stored-file refusal, a switch).
test('5b: a snapshot\'s file is followed only from an https link the server sent; a refusal follows nothing and says why', async () => {
    const bd = code(read('src/Tabs/settings/data/BackupDetail.jsx'));
    // Moved in §0.342: the one link rule (signedDownload.js downloadByLink) under BackupDetail's one-line caller.
    const fnText = between(code(read('src/utils/signedDownload.js')), 'const downloadByLink = async (path, askedOrg) => {', '\n};') + '\n};\n'
        + bd.split('\n').find((l) => l.startsWith('export const downloadSnapshot = ')).replace(/^export /, '');
    const unstoppedText = bd.split('\n').find((l) => l.startsWith('const unstopped = '));
    assert.ok(unstoppedText, 'the words helper');
    const run = async (got, { switched = false, zone = 'America/Chicago' } = {}) => {
        const did = [];
        let org = 'org_a';
        const dbFetch = async (url) => { did.push(['fetch', url]); if (switched) org = 'org_b'; if (got instanceof Error) throw got; return got; };
        const document = {
            createElement: (tag) => { const a = { tag, click: () => did.push(['followed', a.tag, a.href, a.download, a.rel]), remove: () => did.push(['removed']) }; return a; },
            body: { appendChild: () => did.push(['appended']) },
        };
        const follow = new Function('dbFetch', 'readRefusal', 'stillOrg', 'document', 'BACKUP_FN', 'browserZone', `${fnText}\nreturn downloadSnapshot;`)(
            dbFetch, readRefusal, (o) => o === org, document, '/.netlify/functions/backup', () => 'UTC');
        const why = await follow('bk_1', 'org_a', zone);
        return { why, did };
    };
    const link = (data) => ({ ok: true, status: 200, json: async () => data });
    const ok = await run(link({ url: 'https://r2.example/bk_1?sig=x', expiresIn: 300, fileName: 'backup-2026-12-07-0300.json' }));
    assert.equal(ok.why, '');
    assert.deepEqual(ok.did, [['fetch', '/.netlify/functions/backup?id=bk_1&link=1&zone=America%2FChicago'], ['appended'],
        ['followed', 'a', 'https://r2.example/bk_1?sig=x', 'backup-2026-12-07-0300.json', 'noopener'], ['removed']]);
    // No zone handed in: the browser's own.
    const noZone = await run(link({ url: 'https://r2.example/bk_1', fileName: 'f.json' }), { zone: '' });
    assert.equal(noZone.did[0][1], '/.netlify/functions/backup?id=bk_1&link=1&zone=UTC');
    const refused = await run({ ok: false, status: 403, json: async () => ({ error: 'Admin only' }) });
    assert.equal(refused.why, 'Admin only');
    assert.ok(!refused.did.some(([k]) => k === 'followed'), 'REGRESSION: a refusal followed as a file');
    const noFile = await run({ ok: false, status: 409, json: async () => ({ error: 'This snapshot has no stored file.', code: 'noFile' }) });
    assert.equal(noFile.why, 'This snapshot has no stored file.');
    const crashed = await run({ ok: false, status: 502, json: async () => { throw new SyntaxError('<html>'); } });
    assert.equal(crashed.why, 'The server returned 502.');
    const offline = await run(new TypeError('Failed to fetch'));
    assert.equal(offline.why, 'The server could not be reached.');
    assert.ok(!offline.did.some(([k]) => k === 'followed'));
    // A link that is not https — or none, or an answer that is no JSON — is never followed (guide §18b165).
    for (const bad of [link({ url: 'http://r2.example/bk_1' }), link({ url: 'javascript:alert(1)' }), link({ fileName: 'f.json' }), link(null),
        { ok: true, status: 200, json: async () => { throw new SyntaxError('<html>'); } }]) {
        const r = await run(bad);
        assert.equal(r.why, 'Its download link could not be read.');
        assert.ok(!r.did.some(([k]) => k === 'followed' || k === 'appended'), 'REGRESSION: a link that is not https followed');
    }
    // An org switch while it was out (state §0.175): nothing followed, nothing said.
    const switched = await run(link({ url: 'https://r2.example/bk_1', fileName: 'f.json' }), { switched: true });
    assert.equal(switched.why, null);
    assert.ok(!switched.did.some(([k]) => k === 'followed'), 'REGRESSION: the old org\'s file followed on the new org\'s screen');
    const switchedRefused = await run({ ok: false, status: 403, json: async () => ({ error: 'Admin only' }) }, { switched: true });
    assert.equal(switchedRefused.why, null);
    const unstopped = new Function(`${unstoppedText}\nreturn unstopped;`)();
    assert.equal(unstopped('The server returned 502.'), 'The server returned 502');
    assert.equal(unstopped('Admin only'), 'Admin only');

    // Every download goes through it — the table's, its one caller now (the run stores its snapshot and saves nothing;
    // a restore by id needs no file) — and each refusal is said.
    assert.ok(!bd.includes('dlRes'), 'REGRESSION: a download of its own that saves whatever came back');
    assert.ok(!bd.includes('saveSnapshotFile') && !bd.includes('createObjectURL') && !bd.includes('new Blob('), 'REGRESSION: the file fetched through the function and saved by the page');
    assert.equal(bd.split('await downloadSnapshot(').length - 1, 1, 'the table\'s Download');
    assert.ok(bd.includes('if (why) setDownloadError({ id: s.id, words: `The snapshot of ${whenOf(s)} was not downloaded (${unstopped(why)}). Please try again.` });\n        else fileSaved(s.id);'), 'the table\'s Download: said, or its banner cleared');
    assert.ok(!bd.includes('/* silent */'), 'REGRESSION: the table\'s Download silent on a refusal');
    // Kept until closed (§18b123 rule 4): each banner closes by its own Close, never on a timer.
    order(between(bd, '{backupError && (', '\n            )}'), '✕ {backupError}', "<button onClick={() => setBackupError('')}", 'Close');
    order(between(bd, '{downloadError && (', '\n            )}'), '<div ref={downloadBannerRef} role="alert"', '✕ {downloadError.words}', '<button onClick={() => setDownloadError(null)}', 'Close');
    assert.ok(!/setTimeout\([^)]*set(Backup|Download)Error/.test(bd), 'REGRESSION: a refusal banner closed on a timer');
});

// The download banner clears once the file it names is saved — not on another file's save, and never a refused run's
// banner (§0.243's re-check: it stayed after the table's Download of the same file succeeded) — RUN and WIRING.
test('5b: the download banner clears when the file it names is saved; an unrelated error stays', async () => {
    const bd = code(read('src/Tabs/settings/data/BackupDetail.jsx'));
    const clearedBy = new Function(`${bd.split('\n').find((l) => l.startsWith('const clearedBy = '))}\nreturn clearedBy;`)();
    const unstopped = new Function(`${bd.split('\n').find((l) => l.startsWith('const unstopped = '))}\nreturn unstopped;`)();
    const banner = { id: 'bk_1', words: 'The snapshot of 7 Dec 2026, 03:00 was not downloaded (Admin only). Please try again.' };
    assert.equal(clearedBy(banner, 'bk_1'), null, 'its file saved: cleared');
    assert.equal(clearedBy(banner, 'bk_2'), banner, 'another file saved: the banner still true, kept');
    assert.equal(clearedBy(null, 'bk_1'), null);
    // Each save of a file clears through it — the table's Download (since §0.340 the one file saved here).
    assert.ok(bd.includes('const fileSaved = (id) => setDownloadError((banner) => clearedBy(banner, id));'));
    assert.ok(!between(bd, 'const fileSaved = ', '\n').includes('setBackupError'), 'REGRESSION: a file saved clears a refused run\'s banner');
    // Moved in §0.340: the Download moved from the restore window (it saved the file before a restore) to the table —
    // handleDownload(s) now, RUN: checked for the org first (§0.175, tests/late-answers.test.mjs), one at a time.
    const fnText = between(bd, '    const handleDownload = async (s) => {', '\n    };') + '\n    };';
    order(fnText, 'if (downloading) return;', 'const askedOrg = requestOrg();', 'const why = await downloadSnapshot(s.id, askedOrg, zone);',
        'if (!stillOrg(askedOrg)) return;', 'if (why) setDownloadError(', 'else fileSaved(s.id);');
    const runDownload = async (why, { switched = false, downloading = null } = {}) => {
        const did = { asked: [], banner: [], saved: [], busy: [] };
        let org = 'org_a';
        const go = new Function('downloading', 'requestOrg', 'setDownloading', 'downloadSnapshot', 'zone', 'stillOrg', 'setDownloadError', 'whenOf',
            'unstopped', 'fileSaved', `${fnText}\nreturn handleDownload;`)(downloading, () => 'org_a', (v) => did.busy.push(v),
            async (id, askedOrg, zone) => { did.asked.push([id, askedOrg, zone]); if (switched) org = 'org_b'; return why; }, 'Europe/London',
            (o) => o === org, (v) => did.banner.push(v), () => '7 Dec 2026, 03:00', unstopped, (id) => did.saved.push(id));
        await go({ id: 'bk_1' });
        return did;
    };
    const saved = await runDownload('');
    assert.deepEqual([saved.asked, saved.banner, saved.saved, saved.busy], [[['bk_1', 'org_a', 'Europe/London']], [], ['bk_1'], ['bk_1', null]]);
    const refused = await runDownload('Admin only.');
    assert.deepEqual([refused.banner, refused.saved], [[banner], []]);
    const gone = await runDownload('Admin only', { switched: true });
    assert.deepEqual([gone.banner, gone.saved], [[], []], 'REGRESSION: an answer after an org switch said or cleared on the new org\'s screen');
    const busy = await runDownload('', { downloading: 'bk_2' });
    assert.deepEqual(busy.asked, [], 'one at a time: a second press asks nothing');
    assert.ok(bd.includes('<RestoreModal snap={restoreSnap} zone={zone} onRan={readListAgain} onClose={()=>setRestoreSnap(null)}/>'));
    assert.ok(bd.includes('export const RestoreModal = ({ snap, zone, onRan, onClose }) => {'));
    // Brought into view when said (the table's Download sits far below the banner): the smaller honest change, a ref
    // and scrollIntoView({ block: 'nearest' }) — the words stay in the one banner.
    order(bd, 'const downloadBannerRef = useRef(null);', 'useEffect(() => {', 'const el = downloadBannerRef.current;',
        "if (downloadError && el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });", '}, [downloadError]);');
});

// handleRunBackup, extracted and run (§0.243's re-check): the ok check first — a refusal's words, never the parse
// error of a page that was not JSON; nothing listed for a refused run.
test('5b: Run backup now — a refusal says the server\'s words and lists nothing — RUN', async () => {
    const bd = code(read('src/Tabs/settings/data/BackupDetail.jsx'));
    const fnText = between(bd, '    const handleRunBackup = async () => {', '\n    };') + '\n    };';
    // Moved (§0.247, docs/design/refusal-sweep Part 8): it asks the org first and says failureWords(e) — its scope gains
    // requestOrg, stillOrg and failureWords; `switched` is an org switch while the POST is out.
    // Moved in §0.264 (the unknown-save rule, Part 5): it reads the rule's helpers (the real ones) and holds the button
    // (`backupHeld`, `setBackupHeld`) after an answer that proved nothing — a second press would make a second snapshot.
    // Moved in §0.340 (real backups): the snapshot is stored, so the run saves no file — saveSnapshotFile, setDownloadError
    // and unstopped leave its scope; the stored row heads the table (`listed` is now that row) and its success is said.
    const run = async (posted, switched = false, backupHeld = false) => {
        const did = { backupError: [], listed: [], success: [], held: [], sent: 0 };
        let org = 'org_a';
        const make = new Function('runningBackup', 'setRunningBackup', 'setBackupError', 'setBackupSuccess', 'setSnapshots',
            'dbFetch', 'readRefusal', 'failureWords', 'requestOrg', 'stillOrg',
            'backupHeld', 'setBackupHeld', 'writeRefusalOf', 'refusalError', 'saidError', 'unknownOf', 'thrownSaid', 'listOut', 'readListAgain', `${fnText}\nreturn handleRunBackup;`);
        const go = make(false, () => {}, (v) => did.backupError.push(v), (v) => did.success.push(v),
            (f) => { did.listed.push(f([{ id: 'bk_old' }, { id: 'bk_9' }])); },
            async () => { did.sent++; if (switched) org = 'org_b'; if (posted instanceof Error) throw posted; return posted; }, readRefusal, failureWords,
            () => 'org_a', (o) => o === org,
            backupHeld, (v) => did.held.push(v), writeRefusalOf, refusalError, saidError, unknownOf, thrownSaid, { current: 0 }, () => { did.sent++; });
        await go();
        return did;
    };
    const html = { ok: false, status: 502, json: async () => { throw new SyntaxError("Unexpected token '<'"); } };
    const r1 = await run(html);
    // Moved in §0.264: a page proves nothing — a backup may have been started; said so, the button held.
    assert.deepEqual(r1.backupError, ['', 'The backup may have been started — reload the page to see whether it was: The server returned 502.'], 'REGRESSION: the parse error said, not the status');
    assert.deepEqual(r1.listed, []);
    assert.deepEqual(r1.held, [true], 'held after an answer that proved nothing (state §0.264)');
    const r2 = await run({ ok: false, status: 403, json: async () => ({ error: 'Admin only' }) });
    assert.deepEqual(r2.backupError, ['', 'Admin only']);
    assert.deepEqual(r2.held, [], 'the server\'s own refusal: no backup, nothing held');
    // A held button sends nothing (state §0.264).
    const rHeld = await run(html, false, true);
    assert.deepEqual([rHeld.sent, rHeld.backupError, rHeld.held], [0, [], []], 'REGRESSION: a held Run backup now sends a second POST');
    const row = { id: 'bk_9', recordCount: 3, sizeLabel: '1 KB', stored: true, status: 'ready', type: 'manual' };
    const made = { ok: true, status: 200, json: async () => row };
    const r3 = await run(made);
    assert.deepEqual([r3.backupError, r3.listed, r3.sent], [[''], [[row, { id: 'bk_old' }]], 1], 'made: the stored row heads the table, once, and nothing else is asked');
    assert.deepEqual(r3.success, ['', 'Backup made · 3 records · 1 KB — download or restore it from the table below.']);
    // Offline, and a 200 whose body is not JSON (§0.247 Part 8): plain words — never "Failed to fetch" or "Unexpected token".
    // Moved in §0.264 (the unknown-save rule, Part 5): no answer may have made a backup — said so, held; a 200 that cannot
    // be read is a backup made (landed is landed), said so, not held.
    const r5 = await run(new TypeError('Failed to fetch'));
    assert.deepEqual([r5.backupError, r5.listed, r5.held], [['', 'The backup may have been started — reload the page to see whether it was: The server could not be reached.'], [], [true]], 'REGRESSION: "Failed to fetch" said');
    const r6 = await run({ ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected token '<'"); } });
    assert.deepEqual(r6.backupError, ['', 'The backup was made, but its answer could not be read — reload the page to see it.'], 'REGRESSION: a parse error\'s words said');
    assert.deepEqual([r6.listed, r6.held], [[], []], 'landed: nothing listed from an unread answer, nothing held');
    // Since §0.340 a 200 naming no snapshot id is the same: nothing listed that the table cannot key.
    const r6b = await run({ ok: true, status: 200, json: async () => ({ recordCount: 3 }) });
    assert.deepEqual([r6b.backupError, r6b.listed, r6b.held], [['', 'The backup was made, but its answer could not be read — reload the page to see it.'], [], []]);
    // An org switch while the POST was out (state §0.175): nothing listed or said on the new org's screen — since §0.340
    // a failure's words too (the catch asks the org first).
    const r7 = await run(made, true);
    assert.deepEqual([r7.listed, r7.success, r7.backupError], [[], [''], ['']], 'REGRESSION: the old org\'s snapshot listed on the new org\'s screen');
    const r8 = await run(new TypeError('Failed to fetch'), true);
    assert.deepEqual([r8.backupError, r8.held], [[''], []], 'REGRESSION: the old org\'s failure said on the new org\'s screen');
});

// The backups' load and the schedule's save (§0.243's re-check; scan (iii) holds the order): a failed read is no count.
test('5b: a backups read that failed says so — never "No backups yet", "Never" or 0', () => {
    const bd = code(read('src/Tabs/settings/data/BackupDetail.jsx'));
    order(between(bd, "const res  = await dbFetch('/.netlify/functions/backup');", 'setSnapshots(data.snapshots || []);'),
        'if (!res.ok) throw new Error(await readRefusal(res));', 'const data = await res.json();');
    // Moved pin (§0.243's second fix round): `e.message` → failureWords(e) — never a parse error's or "Failed to fetch".
    assert.ok(bd.includes('setLoadError(`Failed to load backup data (${unstopped(failureWords(e))}). Please refresh.`);'), 'why it failed, in plain words');
    assert.ok(!/setLoadError\([^\n]*e\.message/.test(bd), 'REGRESSION: a parse error\'s words in the load banner');
    order(bd, ') : snapshots.length === 0 && loadError ? (', 'Nothing to show until the backups can be loaded.', ') : snapshots.length === 0 ? (', 'No backups yet.');
    assert.equal(bd.split("value={loading ? '…' : loadError ? '—' : ").length - 1, 3, 'the three counts say no number');
    // Moved pin (§0.243's second fix round): the save sends `changes`, and the schedule saved is the read one with them
    // (was `setSchedule(editSched)`).
    // Moved in §0.264 (the unknown-save rule, Part 5): thrown with whether it is the server's own refusal.
    // Moved in §0.340: the refusal carries the field the server's 400 names, and the schedule saved is marked saved.
    order(between(bd, '    const handleSaveSchedule = async () => {', '\n    };'), "method: 'PUT',", 'body: JSON.stringify(changes),',
        'if (!res.ok) { const r = await writeRefusalOf(res); throw Object.assign(refusalError(r.words, r.heard), { field: r.heard && typeof r.body?.field === \'string\' ? r.body.field : null }); }',
        'const saved = { ...schedule, ...changes, saved: true };', 'setSchedule(saved);');
});

// The schedule (§0.243's second fix round): until it was READ nothing shows it as stored and nothing saves it — a failed
// read drew the client's defaults as the stored schedule ("30 days") and Save PUT them over the real one (backup.mjs takes
// every field a body names) — and a save sends only the fields the Admin changed. RUN: handleSaveSchedule and
// scheduleChanges extracted and run; WIRING: the card, the form and its Save.
test('5b: the backup schedule is never saved from defaults never read; a save sends only what changed — RUN', async () => {
    const bd = code(read('src/Tabs/settings/data/BackupDetail.jsx'));
    // Moved in §0.340: SCHEDULE_FIELDS is the shared rule's (backupSchedule.js — the weekday added), handed in here.
    const helpers = between(bd, 'const scheduleChanges = ', '\n};') + '\n};';
    const scheduleChanges = new Function('SCHEDULE_FIELDS', `${helpers}\nreturn scheduleChanges;`)(SCHEDULE_FIELDS);
    const stored = { id: 'sched_org_a', orgId: 'org_a', frequency: 'Weekly', weekday: 2, timeUtc: '05:00', retentionDays: 14, notifyOnFailure: 'ops@x.test', updatedAt: '2026-11-01', saved: true };
    assert.deepEqual(scheduleChanges(stored, { ...stored }), {}, 'nothing changed');
    assert.deepEqual(scheduleChanges(stored, { ...stored, retentionDays: 30 }), { retentionDays: 30 }, 'only the field changed');
    assert.deepEqual(scheduleChanges(stored, { ...stored, weekday: 4 }), { weekday: 4 }, 'the weekday is a field the form owns (§0.340)');
    assert.deepEqual(scheduleChanges(stored, { ...stored, id: 'x', orgId: 'org_b', updatedAt: 'y', saved: false }), {}, 'never a field the schedule form does not own');
    assert.deepEqual(scheduleChanges({ ...stored, notifyOnFailure: null }, { ...stored, notifyOnFailure: '' }), { notifyOnFailure: '' }, 'a cleared address is a change');

    const fnText = between(bd, '    const handleSaveSchedule = async () => {', '\n    };') + '\n    };';
    const run = async ({ read: wasRead, edited, answer }) => {
        const did = { sent: [], schedError: [], schedField: [], schedule: [], editSched: [], dirty: [], notes: [] };
        // Moved in §0.264 (the unknown-save rule, Part 5): it reads the rule's helpers — the real ones.
        // Moved in §0.340: and the schedule's own rule (scheduleRefusal, readSchedule — the real ones), the field said
        // beside (setSchedField) and the notes read again from the schedule saved (setScheduleNotes).
        const make = new Function('schedSaving', 'scheduleRead', 'schedule', 'editSched', 'setSchedSaving', 'setSchedError', 'setSchedSaved',
            'setSchedule', 'setEditSched', 'setSchedDirty', 'dbFetch', 'readRefusal', 'failureWords', 'scheduleChanges', 'setTimeout',
            'writeRefusalOf', 'refusalError', 'thrownSaid', 'setSchedField', 'scheduleRefusal', 'setScheduleNotes', 'readSchedule', 'unknownOf', 'noteToGuard', 'setSchedUnproven',
            `${fnText}\nreturn handleSaveSchedule;`);
        const defaults = { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '', saved: false };
        const go = make(false, wasRead, wasRead ? stored : defaults, edited, () => {}, (v) => did.schedError.push(v), () => {},
            (v) => did.schedule.push(v), (v) => did.editSched.push(v), (v) => did.dirty.push(v),
            async (url, opts) => { did.sent.push([url, opts.method, opts.body]); if (answer instanceof Error) throw answer; return answer; },
            readRefusal, failureWords, scheduleChanges, () => {}, writeRefusalOf, refusalError, thrownSaid,
            (v) => did.schedField.push(v), scheduleRefusal, (v) => did.notes.push(v), readSchedule, unknownOf, () => {}, () => {});
        await go();
        return did;
    };
    const ok = { ok: true, status: 200, json: async () => ({ ok: true }) };
    // A failed read: the client's defaults, even "edited", are never sent.
    const unread = await run({ read: false, edited: { frequency: 'Daily', timeUtc: '03:00', retentionDays: 7, notifyOnFailure: '' }, answer: ok });
    assert.deepEqual(unread.sent, [], 'REGRESSION: a schedule never read was saved over the stored one');
    assert.deepEqual(unread.schedError, ['The schedule could not be read, so nothing was saved. Reload the page to try again.']);
    assert.deepEqual(unread.schedule, []);
    // Read, one field changed: only it is sent; the schedule saved is the read one with it, its notes read again.
    const one = await run({ read: true, edited: { ...stored, retentionDays: 30 }, answer: ok });
    assert.deepEqual(one.sent, [['/.netlify/functions/backup', 'PUT', '{"retentionDays":30}']], 'REGRESSION: the whole working copy sent');
    assert.deepEqual(one.schedule, [{ ...stored, retentionDays: 30, saved: true }]);
    assert.deepEqual(one.dirty, [false]);
    assert.deepEqual(one.notes, [[]], 'a schedule the job reads whole has no notes');
    // Nothing changed: nothing sent, the form clean.
    const none = await run({ read: true, edited: { ...stored }, answer: ok });
    assert.deepEqual([none.sent, none.dirty, none.schedule], [[], [false], []]);
    // A field the server would refuse is said beside it, nothing sent (scheduleRefusal, the PUT's own rule).
    const noDay = await run({ read: true, edited: { ...stored, weekday: null }, answer: ok });
    assert.deepEqual([noDay.sent, noDay.schedField, noDay.schedError], [[], ['weekday'], ['Weekly needs a day of the week — pick one.']], 'REGRESSION: Weekly with no day sent');
    // Refused or unreached: said, nothing kept as saved; the server's 400 names its field, said beside it.
    const refused = await run({ read: true, edited: { ...stored, timeUtc: '06:00' }, answer: { ok: false, status: 403, json: async () => ({ error: 'Admin only' }) } });
    assert.deepEqual([refused.schedError, refused.schedule, refused.schedField], [['', 'Admin only'], [], [null, null]]);
    const field = await run({ read: true, edited: { ...stored, timeUtc: '06:00' }, answer: { ok: false, status: 400, json: async () => ({ error: 'Time of day: "6" (not a time from 00:00 to 23:59).', field: 'timeUtc' }) } });
    assert.deepEqual([field.schedError, field.schedField], [['', 'Time of day: "6" (not a time from 00:00 to 23:59).'], [null, 'timeUtc']]);
    // Moved in §0.264 (the unknown-save rule, Part 5): no answer, or a 5xx, may have saved it — said so, the edit kept
    // (nothing set as saved, the form still dirty for Save again).
    const offline = await run({ read: true, edited: { ...stored, timeUtc: '06:00' }, answer: new TypeError('Failed to fetch') });
    assert.deepEqual(offline.schedError, ['', 'The schedule may have been saved — reload the page to see whether it was: The server could not be reached.']);
    assert.deepEqual([offline.schedule, offline.dirty, offline.schedField], [[], [], [null, null]]);
    const crashed = await run({ read: true, edited: { ...stored, timeUtc: '06:00' }, answer: { ok: false, status: 500, json: async () => ({ error: 'Internal server error', requestId: 'req_1', field: 'timeUtc' }) } });
    assert.deepEqual(crashed.schedError, ['', 'The schedule may have been saved — reload the page to see whether it was: Internal server error (ref req_1)']);
    assert.deepEqual(crashed.schedField, [null, null], 'a field named by an answer that is no refusal of the server\'s own is said beside nothing');

    // WIRING: read only from an answer that had one; the card and the form wait for it; Save offered only then.
    assert.ok(bd.includes('const [scheduleRead, setScheduleRead] = useState(false);'));
    order(between(bd, "const res  = await dbFetch('/.netlify/functions/backup');", '} catch (e) {'),
        "if (data.schedule && typeof data.schedule === 'object') {", 'setSchedule(data.schedule);', 'setEditSched(data.schedule);', 'setScheduleRead(true);');
    assert.equal(bd.split('setScheduleRead(').length - 1, 1, 'set once, by the read');
    // Moved in §0.340, again in §0.341: a retention the job cannot read runs at the 90-day ceiling — said, never a number
    // the job does not keep, never the client's default; one saved that it cannot read drawn as itself, as the select draws
    // it, "none picked" only when none is saved (review §0.341 #7).
    assert.ok(bd.includes("value={loading ? '…' : !scheduleRead ? '—' : retentionReadable(schedule.retentionDays) ? `${schedule.retentionDays} days` : schedule.retentionDays == null || schedule.retentionDays === '' ? `${RETENTION_CEILING_DAYS} days (none picked)` : `${RETENTION_CEILING_DAYS} days (${heldShown(schedule.retentionDays)} saved is not 7, 14, 30, 60 or 90 days)`}/>"), 'REGRESSION: the Retention card reads the client\'s default');
    assert.equal(bd.split('none picked').length - 1, 1, 'none picked: said once, for none saved');
    // Moved in §0.340: the fields are ScheduleFields', handed the working copy and updateSched.
    order(between(bd, '<DataCard title="Schedule"', '</DataCard>'), 'scheduleRead && schedDirty ? (', "label={schedSaving ? 'Saving…' : 'Save schedule'}",
        '{loading ? (', ') : !scheduleRead ? (', "The schedule couldn't be read, so it can't be changed here.", ') : (', '<ScheduleFields sched={curSched} onChange={updateSched}');
    assert.ok(bd.includes("<select value={freqHeld ? HELD_VALUE : freq} onChange={e => onChange('frequency', e.target.value)} style={selSt}>"));
});

// ── 5c a new quote that was refused opens no builder ────────────────────────────────────────────────────────────
test('5c: New quote stops when the create was refused (the banner says why), and opens the quote the hook saved', () => {
    const q = code(read('src/Tabs/QuotesTab.jsx'));
    const nq = between(q, '    const handleNewQuoteForOpp = async (oppId, template = null) => {', '\n    };');
    // Moved in §0.262 (Part 6): the create goes through createQuote, which keeps its id across presses.
    order(nq, 'const made = await createQuote(payload);', 'if (made) openConfigurator(oppId, made.saved.id || made.id);');
    assert.equal(nq.split('openConfigurator(').length - 1, 1, 'REGRESSION: the builder opens on a quote that was never made');
    // The words: handleSaveQuote keeps them in quoteModalError, drawn on the tab's banner.
    assert.ok(q.includes('{(error || quoteModalError) && <div'), 'the banner draws the hook\'s words');
});

// ── 5d the Documents library says a read that failed ────────────────────────────────────────────────────────────
test('5d: the Documents library says it couldn\'t be opened, and why — never "No documents yet" over a failed read', () => {
    const hook = code(read('src/hooks/useDocuments.js'));
    const load = between(hook, 'const loadDocuments = useCallback(async () => {', '}, []);');
    // Moved in §0.294: the words are the one loader's — readRefusal's for a refusal, failureWords' for a failure (tests/
    // list-loads.test.mjs RUNS both).
    order(load, 'setDocsError(null);', "const { current, error } = await readList('documents', {", 'if (!current) return;', 'setDocsError(error);');
    assert.ok(!/setDocsError\([^\n]*e\.message/.test(load), 'REGRESSION: a parse error\'s words in the library\'s banner');
    const tab = code(read('src/Tabs/DocumentsTab.jsx'));
    assert.ok(/documents = \[\], docsLoading, docsError,/.test(tab), 'the tab takes it');
    order(tab, '{docsError && (', "⚠ The documents couldn't be opened ({String(docsError).replace(/[.\\s]+$/, '')}). Reload the page to try again.", '{/* Table */}');
    assert.ok(tab.includes("{documents.length === 0 ? (docsError ? 'Nothing to show until the documents can be opened.' : canEdit ?"), 'REGRESSION: a failed read reads "No documents yet"');
    // No counts over a failed read (§0.243's re-check; §18b123 rule 4): the caption read "0 files · 0 B", the toolbar
    // "0 shown".
    order(tab, '{docsError ? (', "The library couldn't be read", ') : (', '{documents.length}</span>', '{fmtSize(totalSize)}</span>');
    assert.ok(tab.includes("{docsError ? \"Couldn't be read\" : `${filtered.length} shown`}"), 'the toolbar');
    assert.ok(!tab.includes('{filtered.length} shown</span>'), 'REGRESSION: "0 shown" over a failed read');
});

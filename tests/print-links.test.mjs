// tests/print-links.test.mjs — THE GUARD for the print windows and the links built from stored values (state §0.334;
// guide §18b165; OPEN_ITEMS "Left by §0.329" (a), (b); Jeff, 6 Dec: "Print windows + all links (Recommended)", "Show
// priced qty + refuse (Recommended)").
//
// Until §0.334 every print copy was written into window.open('') — an about:blank window that shares the app's origin
// and holds window.opener — with no policy, and three stored values went into it raw: a quote line's quantity, and in
// both history prints an activity's type (`<script>/*` fits the ten characters the label keeps), so a Sales Rep's
// activity could run script as the Manager or Admin who printed it (worked out from code, never run). Every link built
// from a stored value was the value as typed: nine mailto:, three tel:, an account's LinkedIn link — a "javascript:"
// address a link React 18 draws and runs.
//   RULE      webHref, webAddressRefused, mailtoHref, telHref and linkedInRefused, run
//   WINDOW    printPage and openPrint run on a made-up window: the policy first, the title escaped, no script, the
//             window cut off from the app, written once, printed from the app; a blocked window writes nothing
//   ONE       no file under src/ but printWindow.js names markup by any name it goes by — a member, a key, an
//             attribute, a text, a global (write, innerHTML, insertAdjacentHTML, DOMParser, execCommand, srcdoc,
//             dangerouslySetInnerHTML, …), any case — or opens a document or a blank window; every other window
//             opened — by any of its names, a frame's, a document's or an event's too — is a fixed https page or named,
//             with noopener; the window and its open never handed on
//   PRINT     every printPage and openPrint call, by the import each name is bound to (the module by its path):
//             openPrint writes a page printPage built; printPage's own keys, each once; its style a module constant
//             (the house tokens by their import), its body held — every value an escape (by what its name is bound to,
//             in every binding form), a literal, or a piece built the same way, or named with what holds it
//   LINKS     no file under src/ but linkHrefs.js writes a mail, phone or script scheme; every link a file lands —
//             an attribute or key of any case, a props object, setAttribute, a property, pattern or location write, a
//             location navigated, a window opened — is a literal, a link helper's answer, a fixed https or app path, a
//             blob URL on a named download, or named with what holds it; a link's name as text, setAttribute handed
//             on, the location handed on, SVG's set and animate, and an element that loads a page made by name, never
// Each scan's own tests trip one rule a case, by the rule's one-word reason; a named site is held by what its name is
// bound to or the condition it stands under, never its text alone (the second review).
//   QUANTITY  quantityRefused, lineQuantityRefusal and pricedQuantity run; every document shows the priced quantity;
//             quotes.mjs refuses one named anew before any write
//   LINKEDIN  accounts.mjs's four writes and merge.mjs's account merge refuse a LinkedIn address that is no web
//             address, naming the field, before any write
// The endpoints import db/index.js and cannot load under `npm test` (§18b23): where each refusal sits is pinned by scan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { parse } from '@babel/parser';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const count = (s, needle) => s.split(needle).length - 1;
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, a); const j = s.indexOf(b, i + a.length); assert.ok(j > i, b); return s.slice(i, j); };
const order = (s, ...needles) => {
    let at = -1;
    for (const n of needles) { const i = s.indexOf(n, at + 1); assert.ok(s.includes(n) && i > at, `in order: ${n}`); at = i; }
};
const srcFiles = () => readdirSync(new URL('src', ROOT), { recursive: true })
    .map((f) => `src/${String(f).split('\\').join('/')}`)
    .filter((f) => /\.(m?js|jsx)$/.test(f) && !f.includes('node_modules'));
// A file's AST, an optional member or call read as the plain one (`a?.b` reaches what `a.b` does, for every scan).
const ASTS = new Map();   // a file's AST, read once for the three scans (a made-up source each time)
function astOf(f) {
    if (!MADE_UP[f] && ASTS.has(f)) return ASTS.get(f);
    const ast = parse(sourceOf(f), { sourceType: 'module', plugins: ['jsx'], errorRecovery: false });
    walk(ast, (n) => {
        if (n.type === 'OptionalMemberExpression') n.type = 'MemberExpression';
        if (n.type === 'OptionalCallExpression') n.type = 'CallExpression';
    });
    if (!MADE_UP[f]) ASTS.set(f, ast);
    return ast;
}
const at = (f, n) => `${f}:${n.loc?.start.line}`;
// A file's source; the scans' own tests hand in made-up ones, at a path beside the screens (src/Tabs/).
const MADE_UP = {};
const MADE = 'src/Tabs/made-up.jsx';
const sourceOf = (f) => MADE_UP[f] ?? read(f);
const textOf = (f, n) => sourceOf(f).slice(n.start, n.end);
// What a scan found wrong: its reason first — one word each rule, so a scan's own tests name the rule a case trips.
const flag = (bad, reason, f, n, what = '') => bad.push(`${reason} ${at(f, n)} ${what}${textOf(f, n).replace(/\s+/g, ' ').slice(0, 70)}`);
const reasonsOf = (bad) => [...new Set(bad.map((b) => b.split(' ')[0]))].sort();

// A walk over every node with its parent chain (the nearest function and the program on it).
function walk(node, visit, parents = []) {
    if (!node || typeof node.type !== 'string') return;
    visit(node, parents);
    const next = [...parents, node];
    for (const [k, v] of Object.entries(node)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments') continue;
        if (Array.isArray(v)) v.forEach((c) => walk(c, visit, next));
        else if (v && typeof v.type === 'string') walk(v, visit, next);
    }
}
// Every function form — a private method's too (the second review: `#m(q, esc)`'s parameters were no bindings).
const FUNCTION = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod|ClassPrivateMethod)$/;
// A walk that does not enter a function inside the node it starts on.
function walkOwn(node, visit) {
    walk(node, (n, ps) => { if (!ps.slice(1).some((p) => FUNCTION.test(p.type)) && !(FUNCTION.test(n.type) && n !== node)) visit(n, ps); });
}

// What a name is bound to where it is read — the scope rules of a module, read from the AST (the review: a resolver that
// knew only `const x = …` resolved a destructured, function, catch or pattern-written name to the module's trusted one).
// A scope is the program, a function (its parameters, its own name, its var), a block, a switch, a for head or a catch
// clause; a name resolves to the nearest scope that declares it, else it is a global. Every declaration is kept with its
// form: an `init` (`const|let x = …`, the only form a value is read through), an `import` (by module and exported name,
// `*` a namespace) — and any other (a parameter, a pattern, a function or class, a catch parameter, a var, a for-in/of
// head), which holds nothing. The writes are every assignment, pattern write, update or for-in/of head naming it in the
// scope, but in a scope inside that declares the name again.
const keyName = (k, computed) => (!computed && k?.type === 'Identifier') ? k.name : k?.type === 'StringLiteral' ? k.value
    : (k?.type === 'TemplateLiteral' && k.expressions.length === 0) ? k.quasis[0].value.cooked : null;
const isScope = (n) => FUNCTION.test(n.type) || /^(Program|BlockStatement|StaticBlock|SwitchStatement|ForStatement|ForInStatement|ForOfStatement|CatchClause)$/.test(n.type);
function patternNames(p, out = []) {
    if (!p) return out;
    if (p.type === 'Identifier') out.push(p.name);
    else if (p.type === 'ObjectPattern') for (const q of p.properties) patternNames(q.type === 'RestElement' ? q.argument : q.value, out);
    else if (p.type === 'ArrayPattern') for (const e of p.elements) patternNames(e, out);
    else if (p.type === 'RestElement') patternNames(p.argument, out);
    else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
    return out;
}
// The members a pattern writes (`({ href: a.href } = x)`, `[a.src] = xs`, `for (a.href of xs)`).
function patternMembers(p, out = []) {
    if (!p) return out;
    if (p.type === 'MemberExpression') out.push(p);
    else if (p.type === 'ObjectPattern') for (const q of p.properties) patternMembers(q.type === 'RestElement' ? q.argument : q.value, out);
    else if (p.type === 'ArrayPattern') for (const e of p.elements) patternMembers(e, out);
    else if (p.type === 'RestElement') patternMembers(p.argument, out);
    else if (p.type === 'AssignmentPattern') patternMembers(p.left, out);
    return out;
}
const TABLES = new WeakMap();
function tableOf(S) {
    if (TABLES.has(S)) return TABLES.get(S);
    const t = new Map();
    const add = (name, d) => { if (!t.has(name)) t.set(name, []); t.get(name).push(d); };
    const declared = (d, own) => {
        if (d?.type === 'VariableDeclaration') {
            if ((d.kind === 'var') !== !own) return;   // a var is the function's or the program's; let and const the block's
            for (const v of d.declarations) {
                if (v.id.type === 'Identifier' && d.kind !== 'var') add(v.id.name, { kind: 'init', init: v.init, declKind: d.kind });
                else for (const name of patternNames(v.id)) add(name, { kind: d.kind === 'var' ? 'var' : 'pattern' });
            }
        }
        if (own && (d?.type === 'FunctionDeclaration' || d?.type === 'ClassDeclaration') && d.id) add(d.id.name, { kind: d.type });
    };
    const statements = S.type === 'SwitchStatement' ? S.cases.flatMap((c) => c.consequent)
        : /^(Program|BlockStatement|StaticBlock)$/.test(S.type) ? S.body : [];
    for (const s of statements) {
        declared(/^Export(Named|Default)Declaration$/.test(s.type) ? s.declaration : s, true);
        if (s.type === 'ImportDeclaration') for (const sp of s.specifiers) add(sp.local.name, { kind: 'import', from: s.source.value,
            name: sp.type === 'ImportNamespaceSpecifier' ? '*' : sp.type === 'ImportDefaultSpecifier' ? 'default' : (sp.imported.name ?? sp.imported.value) });
    }
    if (FUNCTION.test(S.type)) {
        for (const p of S.params) for (const name of patternNames(p)) add(name, { kind: 'param' });
        if ((S.type === 'FunctionExpression' || S.type === 'ClassExpression') && S.id) add(S.id.name, { kind: 'self' });
    }
    if (FUNCTION.test(S.type) || S.type === 'Program') walkOwn(S.type === 'Program' ? S : S.body, (n) => declared(n, false));
    if (/^For(In|Of)?Statement$/.test(S.type)) {
        const head = S.type === 'ForStatement' ? S.init : S.left;
        if (head?.type === 'VariableDeclaration' && head.kind !== 'var') for (const v of head.declarations) {
            for (const name of patternNames(v.id)) add(name, S.type === 'ForStatement' && v.id.type === 'Identifier' ? { kind: 'init', init: v.init, declKind: head.kind } : { kind: 'pattern' });
        }
    }
    if (S.type === 'CatchClause') for (const name of patternNames(S.param)) add(name, { kind: 'catch' });
    TABLES.set(S, t);
    return t;
}
// Every write of a file, found in one pass and registered under the scope its name binds to where it is written.
const WRITES = new WeakMap();   // scope node → name → [{ node, parents }]
const SCANNED = new WeakSet();  // the roots read
function registerWrites(root) {
    if (SCANNED.has(root)) return;
    SCANNED.add(root);
    walk(root, (n, parents) => {
        const names = [];
        if (n.type === 'AssignmentExpression') {
            if (n.left.type === 'Identifier') names.push([n.left.name, n]);
            else for (const name of patternNames(n.left)) names.push([name, { type: 'PatternWrite' }]);
        }
        if (n.type === 'UpdateExpression' && n.argument.type === 'Identifier') names.push([n.argument.name, { type: 'UpdateWrite' }]);
        if ((n.type === 'ForInStatement' || n.type === 'ForOfStatement') && n.left.type !== 'VariableDeclaration') {
            for (const name of patternNames(n.left)) names.push([name, { type: 'ForWrite' }]);
        }
        for (const [name, node] of names) {
            const S = [...parents, n].reverse().find((q) => isScope(q) && tableOf(q).has(name));
            if (!S) continue;   // a global's
            if (!WRITES.has(S)) WRITES.set(S, new Map());
            if (!WRITES.get(S).has(name)) WRITES.get(S).set(name, []);
            WRITES.get(S).get(name).push({ node, parents });
        }
    });
}
// The binding `name` reads where `parents` stand: its declarations, the scope that makes them, the parents a declaration
// is read under (that scope's), and its writes. Null for a global.
function bindingOf(name, parents) {
    for (let i = parents.length - 1; i >= 0; i--) {
        const S = parents[i];
        if (!isScope(S) || !tableOf(S).has(name)) continue;
        registerWrites(parents[0]);
        return { decls: tableOf(S).get(name), scope: S, at: parents.slice(0, i + 1), writes: WRITES.get(S)?.get(name) ?? [] };
    }
    return null;
}
// The one value a name holds: declared once, as `const|let x = …`, never written — else null.
const onlyInit = (b) => (b && b.decls.length === 1 && b.decls[0].kind === 'init' && b.writes.length === 0 ? b.decls[0].init : null);
// A module an import names, as a path from the repo's root (the review: a module matched by its base name alone trusted
// a second linkHrefs.js anywhere). A bare package keeps its name.
const moduleOf = (f, from) => {
    if (from.startsWith('/')) return posix.normalize(from.slice(1)).replace(/^(?!.*\.(m?js|jsx)$)(.*)$/, '$2.js');   // Vite's root path
    if (!from.startsWith('.')) return from;
    const p = posix.normalize(posix.join(posix.dirname(f), from));
    return /\.(m?js|jsx)$/.test(p) ? p : `${p}.js`;
};
// The one import a name is bound to where it is read: { from: the module's path, name: the export ('*' a namespace) }.
function importOf(name, parents, f) {
    const b = bindingOf(name, parents);
    const d = b?.decls.length === 1 ? b.decls[0] : null;
    return d?.kind === 'import' ? { from: moduleOf(f, d.from), name: d.name } : null;
}
// The export a callee is, by the import its name is bound to — under any local name, or a namespace's member — of the
// module at `path`; null when it is anything else (a local function of the same name, a parameter, a global).
function importedCallee(callee, parents, f, path) {
    if (callee?.type === 'Identifier') {
        const d = importOf(callee.name, parents, f);
        return d && d.name !== '*' && d.from === path ? d.name : null;
    }
    if (callee?.type === 'MemberExpression' && callee.object.type === 'Identifier') {
        const d = importOf(callee.object.name, parents, f);
        return d && d.name === '*' && d.from === path ? keyName(callee.property, callee.computed) : null;
    }
    return null;
}
const PRINT_MODULE = 'src/utils/printWindow.js';
const LINK_MODULE = 'src/utils/linkHrefs.js';
// The window a page runs in, by any of its global names (a local binding of the name is not the window).
const WINDOWS = /^(window|self|globalThis|top|parent|frames|opener)$/;
const isWindow = (n, parents) => n?.type === 'Identifier' && WINDOWS.test(n.name) && !bindingOf(n.name, parents);
// A window by a member: names that are a window on whatever holds them (a frame's contentWindow, a document's
// defaultView), and a window's own names for windows (window.top, window.parent, window.opener) — on a window only:
// `rect.top`, `t.parent`, a saved `cfg.view` and a modal's `opener` are data (the second and third reviews). An event's
// `view` is no window here; its open is a window opened all the same (opensWindow reads every open).
const WINDOW_ANYWHERE = /^(contentWindow|defaultView)$/;
const WINDOW_OF_WINDOW = /^(window|self|top|parent|frames|opener)$/;
const windowLike = (n, parents) => isWindow(n, parents) || (n?.type === 'MemberExpression' && (
    WINDOW_ANYWHERE.test(keyName(n.property, n.computed) ?? '')
    || (WINDOW_OF_WINDOW.test(keyName(n.property, n.computed) ?? '') && windowLike(n.object, parents))));
// A document: the global, or a member that names one.
const documentLike = (n, parents) => (n?.type === 'Identifier' && n.name === 'document' && !bindingOf('document', parents))
    || (n?.type === 'MemberExpression' && /^(document|ownerDocument|contentDocument)$/.test(keyName(n.property, n.computed) ?? ''));
// A document by a name that is never data: the global, a node's ownerDocument, a frame's contentDocument, a window's
// document (a record's `r.data.document` is a stored document — the app has a Documents tab).
const documentStrict = (n, parents) => (n?.type === 'Identifier' && n.name === 'document' && !bindingOf('document', parents))
    || (n?.type === 'MemberExpression' && (/^(ownerDocument|contentDocument)$/.test(keyName(n.property, n.computed) ?? '')
        || (keyName(n.property, n.computed) === 'document' && windowLike(n.object, parents))));
// A call that opens a window: open on anything — a window by any name, an alias, an event's view — but a document (its
// own rule) and a request (its method named first, as a text: `xhr.open('PUT', u)`), or a global open() (the third
// review: a window no name rule knows was opened unchecked).
const REQUEST_METHOD = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/i;
const opensWindow = (n, parents) => n.type === 'CallExpression' && (
    (n.callee.type === 'MemberExpression' && keyName(n.callee.property, n.callee.computed) === 'open' && !documentLike(n.callee.object, parents)
        && !REQUEST_METHOD.test(textHeld(n.arguments[0], parents) ?? ''))
    || (n.callee.type === 'Identifier' && n.callee.name === 'open' && !bindingOf('open', parents)));
// A text a name holds: a literal, or a name whose one value is one (`const k = 'href'`).
const textHeld = (n, parents) => {
    const lit = (x) => (x?.type === 'StringLiteral' ? x.value : x?.type === 'TemplateLiteral' && x.expressions.length === 0 ? x.quasis[0].value.cooked ?? '' : null);
    if (n?.type === 'Identifier') { const b = bindingOf(n.name, parents); return lit(onlyInit(b)); }
    return lit(n);
};
// The text a URL is read as: tabs, LF and CR set aside, then C0 controls and spaces at its start (the URL Standard).
const urlText = (s) => String(s).replace(/[\t\n\r]/g, '').replace(/^[\x00-\x20]+/, '');
const blankUrl = (n) => !n || (n.type === 'StringLiteral' && /^(about:blank)?$/i.test(urlText(n.value).trim()))
    || (n.type === 'TemplateLiteral' && n.expressions.length === 0 && /^(about:blank)?$/i.test(urlText(n.quasis[0].value.cooked ?? '').trim()));
// Where a node is read: a member's object, a call's callee, an object's key, a comparison — the forms that hand nothing on.
const parentOf = (parents) => parents[parents.length - 1];
const isObjectOf = (n, p) => p?.type === 'MemberExpression' && p.object === n;
const isPropertyName = (n, p) => (p?.type === 'MemberExpression' && p.property === n && !p.computed)
    || (/^(ObjectProperty|ObjectMethod|ClassMethod|ClassProperty|ClassPrivateMethod)$/.test(p?.type ?? '') && p.key === n && !p.computed && p.value !== n);
const compared = (p) => p?.type === 'BinaryExpression' || (p?.type === 'UnaryExpression' && p.operator === 'typeof');

// ── The named sites, each held by what it is bound to or the condition it stands under (the second review: a name matched
// by its text alone held whatever a later edit bound it to).
// `url` is the signed storage URL documentsStorage.js reads for this org's file: one value, getSignedUrlFor's answer.
const signedUrl = (f) => (n, parents) => {
    if (n.type !== 'Identifier') return false;
    const b = bindingOf(n.name, parents);
    const init = onlyInit(b);
    return !!init && /^await getSignedUrlFor\(dbFetch, \{ id, v, inline: (true|false) \}\)$/.test(textOf(f, init))
        && bindingOf('getSignedUrlFor', b.at)?.decls.every((d) => d.kind === 'FunctionDeclaration') === true;
};
// `data.url` under the condition that it is https: inside the consequent of an `if` whose test requires it — of the same
// `data`, bound where the test reads it and never written inside the branch (the third review: a `.then((data) => …)` or a
// `const data` inside the branch was held by its text).
const underHttps = (f) => (n, parents) => {
    const root = n.type === 'MemberExpression' && n.object.type === 'Identifier' ? n.object.name : null;
    const here = root && bindingOf(root, parents);
    return !!here && parents.some((p, i) => p.type === 'IfStatement' && parents[i + 1] === p.consequent
        && conjuncts(p.test).some((c) => textOf(f, c) === `${textOf(f, n)}.startsWith('https://')`)
        && bindingOf(root, parents.slice(0, i + 1))?.decls === here.decls
        && !here.writes.some((w) => w.parents.includes(p.consequent))
        && !touched(p.consequent, root, here, [...parents.slice(0, i + 1)]));
};
// Whether a block writes a member of a binding (`data.url = …`, a pattern or for head naming one, `++data.n`) or hands the
// binding to a call (`Object.assign(data, …)`, `f(data)`) — what changes the value its condition read.
function touched(block, root, here, outer) {
    let hit = false;
    const same = (id, ps) => id?.type === 'Identifier' && id.name === root && bindingOf(root, ps)?.decls === here.decls;
    const rootOf = (m) => { while (m?.type === 'MemberExpression') m = m.object; return m; };
    walk(block, (n, ps) => {
        const at = [...outer, ...ps];
        const targets = n.type === 'AssignmentExpression' ? (/Pattern$/.test(n.left.type) ? patternMembers(n.left) : [n.left])
            : n.type === 'UpdateExpression' ? [n.argument]
            : (n.type === 'ForInStatement' || n.type === 'ForOfStatement') ? patternMembers(n.left) : [];
        if (targets.some((t) => t.type === 'MemberExpression' && same(rootOf(t), at))) hit = true;
        if ((n.type === 'CallExpression' || n.type === 'NewExpression') && n.arguments.some((a) => same(a.type === 'SpreadElement' ? a.argument : a, at))) hit = true;
    }, []);
    return hit;
}
const conjuncts = (t) => (t.type === 'LogicalExpression' && t.operator === '&&' ? [...conjuncts(t.left), ...conjuncts(t.right)] : [t]);
// The app's own return page: calendarReturn.js's calendarReturnUrl on the window's own origin.
const ownReturn = (f) => (n, parents) => n.type === 'CallExpression' && n.callee.type === 'Identifier'
    && importOf(n.callee.name, parents, f)?.from === 'src/utils/calendarReturn.js' && textOf(f, n.arguments[0] ?? n) === 'window.location.origin';
// A member of a callback's parameter, the callback handed to `<list>.map` — each element of `list`.
const elementOf = (f, list) => (n, parents) => {
    const o = n.type === 'MemberExpression' ? n.object : n.type === 'ObjectProperty' ? n.value : null;
    if (o?.type !== 'Identifier') return false;
    const b = bindingOf(o.name, parents);
    if (!(b?.decls.length === 1 && b.decls[0].kind === 'param' && b.writes.length === 0 && FUNCTION.test(b.scope.type))) return false;
    const call = b.at[b.at.length - 2];
    return call?.type === 'CallExpression' && call.arguments[0] === b.scope && textOf(f, call.callee) === `${list}.map`;
};
// SDK_LIST: a module constant of https pages, each written as text.
const httpsConstants = (f, list) => (n, parents) => {
    if (!elementOf(f, list)(n, parents)) return false;
    const b = bindingOf(list, parents);
    const init = onlyInit(b);
    return !!init && b.scope.type === 'Program' && init.type === 'ArrayExpression' && init.elements.every((e) => e?.type === 'ObjectExpression'
        && e.properties.some((q) => keyName(q.key, q.computed) === 'url' && q.value.type === 'StringLiteral' && q.value.value.startsWith('https://')));
};
// `el` is the report the screen drew: one value, document.querySelector('[data-rpt]').
const drawnReport = (f) => (n, parents) => {
    if (!(n.type === 'MemberExpression' && n.object.type === 'Identifier')) return false;
    const init = onlyInit(bindingOf(n.object.name, parents));
    return !!init && textOf(f, init) === "document.querySelector('[data-rpt]')";
};

// ── RULE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('RULE: webHref is a link only for http(s) — any other scheme is no link, however a browser would read it', { timeout: 5000 }, async () => {
    const { webHref, webAddressRefused } = await import(new URL('src/utils/linkHrefs.js', ROOT).href);
    const C1 = String.fromCharCode(1);
    for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', 'java\nscript:x', `${C1}javascript:x`,
        'data:text/html,<script>x</script>', 'vbscript:x', 'file:///etc/passwd', 'mailto:a@b.co', 'localhost:3000', 'blob:https://x/y',
        // http(s) with no two slashes: a browser reads the rest as a path on the app's own site (the review).
        'https:/?open=deal&id=opp_1', 'https:?open=tasks', 'https:', 'HTTPS:/x', 'https:\\x', 'https:.netlify/functions/users']) {
        assert.equal(webHref(bad), null, `no link: ${JSON.stringify(bad)}`);
        assert.equal(webAddressRefused(bad), true, `refused: ${JSON.stringify(bad)}`);
    }
    assert.equal(webHref('https://linkedin.com/company/x'), 'https://linkedin.com/company/x');
    assert.equal(webHref('HTTP://Example.com'), 'HTTP://Example.com');
    assert.equal(webHref('example.com'), 'https://example.com', 'a website typed with no scheme');
    assert.equal(webHref('//evil.com'), 'https://evil.com', 'a scheme-relative link is a web address, never the app\'s');
    assert.equal(webHref('www.x.com:8080/p'), 'https://www.x.com:8080/p', 'a host with a dot and a port is a host');
    for (const none of [null, undefined, '', '   ']) {
        assert.equal(webHref(none), null);
        assert.equal(webAddressRefused(none), false, 'nothing typed is no refusal');
    }
    assert.equal(webAddressRefused('example.com'), false);
    assert.equal(webHref('https:\\\\x.test'), 'https:\\\\x.test', 'two backslashes are a host, as a browser reads them');
    // Read in one pass each way (the review: a long run of spaces inside took seconds a call). Sized so a trim that reads
    // the run again at each place takes seconds, and bounded by the test's own timeout below (the second review: at
    // 200,000 spaces a quadratic trim ran ~144 s before the check, and the harness sets no timeout).
    const long = 'a' + ' '.repeat(50000) + 'a';
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) { webHref(long); webAddressRefused(long); }
    assert.ok(performance.now() - t0 < 250, `slow: ${performance.now() - t0} ms`);
    assert.equal(webHref(` ${String.fromCharCode(1)}https://x.test ${String.fromCharCode(31)} `), 'https://x.test');
});

test('RULE: mailtoHref and telHref encode what was typed — no second recipient, field or scheme', async () => {
    const { mailtoHref, telHref } = await import(new URL('src/utils/linkHrefs.js', ROOT).href);
    assert.equal(mailtoHref('a@b.co'), 'mailto:a@b.co');
    assert.equal(mailtoHref(' a@b.co ', 'Hi & bye', 'Line 1\nLine 2'), 'mailto:a@b.co?subject=Hi%20%26%20bye&body=Line%201%0ALine%202');
    assert.equal(mailtoHref('a@b.co?bcc=x@y.test, c@d.co'), 'mailto:a@b.co%3Fbcc%3Dx@y.test%2C%20c@d.co', 'one address, never a Bcc or a second');
    assert.equal(mailtoHref('a@b.co&cc=x@y.test'), 'mailto:a@b.co%26cc%3Dx@y.test');
    assert.equal(mailtoHref(null), 'mailto:');
    assert.equal(telHref('+1 (555) 010-0000'), 'tel:+1%20(555)%20010-0000');
    assert.equal(telHref('555;ext=1?x=y'), 'tel:555%3Bext%3D1%3Fx%3Dy');
    assert.equal(telHref('javascript:alert(1)'), 'tel:javascript%3Aalert(1)', 'the scheme is tel:, whatever was typed');
    for (const none of [null, undefined, '', '  ']) assert.equal(telHref(none), null);
});

test('RULE: linkedInRefused — a LinkedIn address named anew that is no web address; one a record holds as sent never asked', async () => {
    const { linkedInRefused, LINKEDIN_REFUSED } = await import(new URL('src/utils/linkHrefs.js', ROOT).href);
    assert.equal(LINKEDIN_REFUSED, 'The LinkedIn address must be a web address (https://…).');
    assert.equal(linkedInRefused({ linkedInUrl: 'javascript:alert(1)' }, null), true);
    assert.equal(linkedInRefused({ linkedInUrl: 'javascript:alert(1)' }), true, 'no stored row');
    assert.equal(linkedInRefused({ linkedInUrl: 'https://linkedin.com/x' }, null), false);
    assert.equal(linkedInRefused({ linkedInUrl: 'linkedin.com/x' }, null), false);
    assert.equal(linkedInRefused({ linkedInUrl: '' }, null), false);
    assert.equal(linkedInRefused({ linkedInUrl: null }, null), false);
    assert.equal(linkedInRefused({ name: 'x' }, null), false, 'a write not naming it');
    assert.equal(linkedInRefused(null, null), false);
    assert.equal(linkedInRefused({ linkedInUrl: ' data:x ' }, { linkedInUrl: 'data:x' }), false, 'the row\'s own, sent again');
    assert.equal(linkedInRefused({ linkedInUrl: 'data:x' }, { linkedInUrl: 'https://a' }, { linkedInUrl: 'data:x' }), false, 'either record\'s own (a merge)');
    assert.equal(linkedInRefused({ linkedInUrl: 'data:y' }, { linkedInUrl: 'https://a' }, { linkedInUrl: 'data:x' }), true);
});

// ── WINDOW ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const madeUpWindow = ({ blocked = false } = {}) => {
    const did = { opened: [], html: '', writes: 0, opens: 0, closes: 0, printed: 0, focused: 0, timers: [] };
    const w = { opener: 'the app', document: { open: () => { did.opens++; }, write: (h) => { did.writes++; did.html += h; }, close: () => { did.closes++; } },
        focus: () => { did.focused++; }, print: () => { did.printed++; } };
    const win = { open: (...a) => { did.opened.push(a); return blocked ? null : w; }, setTimeout: (f, ms) => did.timers.push([f, ms]) };
    return { did, w, win };
};

test('WINDOW: printPage — the policy first, the title escaped, the caller\'s style and body as built, no script', async () => {
    const { printPage, PRINT_POLICY } = await import(new URL('src/utils/printWindow.js', ROOT).href);
    assert.equal(PRINT_POLICY, "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https:");
    assert.ok(!/script-src/.test(PRINT_POLICY) && /default-src 'none'/.test(PRINT_POLICY), 'no script runs: default-src none, no script-src');
    const page = printPage({ title: '</title><script>x()</script>', style: 'td{padding:1px}', body: '<p>ok</p>' });
    assert.ok(page.startsWith(`<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="${PRINT_POLICY}"><meta charset="UTF-8">`), 'the policy before anything else');
    assert.ok(page.includes('<title>&lt;/title&gt;&lt;script&gt;x()&lt;/script&gt;</title>'), 'the title escaped');
    assert.ok(page.includes('<style>td{padding:1px}</style></head><body><p>ok</p></body></html>'));
    assert.ok(!/<script/i.test(page));
    assert.ok(printPage({ title: 'T' }).includes('<style></style></head><body></body>'), 'style and body default to none');
});

test('WINDOW: openPrint — cut off from the app, written once, printed from the app after its wait; a blocked window writes nothing', async () => {
    const { openPrint } = await import(new URL('src/utils/printWindow.js', ROOT).href);
    const { did, w, win } = madeUpWindow();
    assert.equal(openPrint('<p>x</p>', 'width=900,height=700', { win }), w);
    assert.deepEqual(did.opened, [['', '_blank', 'width=900,height=700']]);
    assert.equal(w.opener, null, 'REGRESSION: the print window holds the app');
    assert.deepEqual([did.opens, did.writes, did.closes, did.html], [1, 1, 1, '<p>x</p>']);
    assert.deepEqual([did.printed, did.timers.length, did.timers[0][1]], [0, 1, 400], 'printed after its wait, from the app');
    did.timers[0][0]();
    assert.deepEqual([did.focused, did.printed], [1, 1]);
    const blocked = madeUpWindow({ blocked: true });
    assert.equal(openPrint('<p>x</p>', '', { win: blocked.win }), null);
    assert.deepEqual([blocked.did.writes, blocked.did.timers.length], [0, 0]);
    // A window that will not give up its opener still gets its page (it holds no script); one closed before the wait prints nothing.
    const stubborn = madeUpWindow();
    Object.defineProperty(stubborn.w, 'opener', { get: () => 'the app', set: () => { throw new Error('read-only'); } });
    assert.equal(openPrint('<p>y</p>', '', { win: stubborn.win, wait: 5 }), stubborn.w);
    assert.deepEqual([stubborn.did.writes, stubborn.did.timers[0][1]], [1, 5]);
    stubborn.w.print = () => { throw new Error('closed'); };
    assert.doesNotThrow(() => stubborn.did.timers[0][0]());
});

// ── ONE ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Each window opened outside printWindow.js that is not a literal https page: how often, why, and what holds it.
const OPENS_NAMED = {
    'src/utils/documentsStorage.js': { url: [1, 'a document\'s signed storage URL, read from the documents function for this org\'s file (getSignedUrlFor)', signedUrl('src/utils/documentsStorage.js')] },
};
// Markup a page reads as markup, by every name it goes by — a member, a key, an attribute, a text naming one, a global
// (the second review: DOMParser, execCommand('insertHTML'), setHTMLUnsafe, a key held in a const all got past a scan that
// read only `x.write(…)` and `x.innerHTML = …`). Never outside printWindow.js; any case.
const MARKUP = /^(innerhtml|outerhtml|insertadjacenthtml|createcontextualfragment|sethtmlunsafe|parsehtmlunsafe|parsefromstring|domparser|execcommand|inserthtml|srcdoc|dangerouslysetinnerhtml|__html|createhtmldocument|getrootnode)$/i;
// A document's write, by its member name — on a document only (the third review: a scope 'write', a Write tab and the
// clipboard's write are no markup). The document is never handed on, nor read by a name held elsewhere, so its write is
// read where it is written (`const d = w.document`, `document[k]`, `const { write } = document` are refused).
const DOCUMENT_WRITE = /^(write|writeln)$/;
// The markup reads named, by their text: how often, why, and what holds each.
const MARKUP_NAMED = {
    'src/Tabs/ReportsTab.jsx': { 'el.innerHTML': [1, 'the report as the screen drew it, read for its print page (React\'s own escaped text, under the page\'s policy)', drawnReport('src/Tabs/ReportsTab.jsx')] },
};
// The packages src/ may import, each with why (the third review: a library that renders an HTML string — html-react-parser,
// react-markdown with rehype-raw — holds its sink in node_modules, where no scan here reads it). A new one is named here
// with what it renders, after it is read for that.
const PACKAGES = {
    react: 'the screens; renders text as text',
    'react-dom': 'createPortal for the popovers and menus (guide §16)',
    'react-dom/client': 'main.jsx\'s createRoot',
    '@clerk/clerk-react': 'sign-in and the org switcher; renders no stored markup',
};
// The module specifiers a file names: its imports, its re-exports and its import() calls.
const specifiersOf = (n) => ((n.type === 'ImportDeclaration' || ((n.type === 'ExportNamedDeclaration' || n.type === 'ExportAllDeclaration') && n.source)) ? [n.source]
    : n.type === 'ImportExpression' ? [n.source]   // Babel 8 reads every import() as an ImportExpression
    : n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.type === 'MetaProperty' ? [null] : []);   // import.meta.glob
// One file: what it writes or opens that it may not, and the named reads and opens it holds.
function scanOne(f) {
    const bad = [], named = {}, blanks = [];
    const own = f === PRINT_MODULE;
    walk(astOf(f), (n, parents) => {
        const p = parentOf(parents);
        // A package no one has read for what it renders.
        for (const s of specifiersOf(n)) {
            const spec = s?.type === 'StringLiteral' ? s.value : null;
            if (spec == null) flag(bad, 'package', f, n, 'a module named by a value: ');
            else if (!spec.startsWith('.') && !spec.startsWith('/') && !Object.hasOwn(PACKAGES, spec)) flag(bad, 'package', f, n);
            else if ((spec.startsWith('.') || spec.startsWith('/')) && !moduleOf(f, spec).startsWith('src/')) flag(bad, 'package', f, n, 'a path out of src/: ');
        }
        // Markup, by any name.
        let token = null;
        if (n.type === 'MemberExpression') token = keyName(n.property, n.computed);
        else if (/^(ObjectProperty|ObjectMethod|ClassMethod|ClassProperty|ClassPrivateMethod)$/.test(n.type)) token = keyName(n.key, n.computed);
        else if (n.type === 'JSXAttribute') token = n.name.type === 'JSXNamespacedName' ? n.name.name.name : n.name.name;
        else if (n.type === 'StringLiteral' && !(isPropertyName(n, p) || (p?.type === 'MemberExpression' && p.property === n)) && p?.type !== 'ImportDeclaration') token = n.value.trim();
        else if (n.type === 'TemplateLiteral' && n.expressions.length === 0 && !(p?.type === 'MemberExpression' && p.property === n)) token = (n.quasis[0].value.cooked ?? '').trim();
        else if (n.type === 'Identifier' && !isPropertyName(n, p) && !bindingOf(n.name, parents)) token = n.name;   // a global
        if (!own && token != null && MARKUP.test(token)) {
            const text = textOf(f, n);
            const name = MARKUP_NAMED[f]?.[text];
            if (name && name[2](n, parents)) named[text] = (named[text] || 0) + 1;
            else flag(bad, 'markup', f, n);
        }
        if (!own && n.type === 'MemberExpression' && DOCUMENT_WRITE.test(keyName(n.property, n.computed) ?? '') && documentLike(n.object, parents)) flag(bad, 'markup', f, n);
        // The document: read where it is used, never handed on, never by a name held elsewhere.
        if (!own && documentStrict(n, parents) && !(n.type === 'Identifier' && isPropertyName(n, p)) && !isObjectOf(n, p) && !compared(p)) flag(bad, 'docalias', f, n);
        if (!own && n.type === 'MemberExpression' && n.computed && keyName(n.property, true) == null && (documentStrict(n.object, parents) || windowLike(n.object, parents))) flag(bad, 'byname', f, n);
        // A document taken out by a pattern's key (the fourth review: `const { contentDocument: d } = frame` reached no rule), or
        // reached through its class (`Document.prototype.write.call(…)`, `new Document()`).
        if (!own && n.type === 'ObjectProperty' && p?.type === 'ObjectPattern' && /^(ownerDocument|contentDocument)$/.test(keyName(n.key, n.computed) ?? '')) flag(bad, 'docalias', f, n);
        if (!own && n.type === 'Identifier' && /^(Document|HTMLDocument|XMLDocument)$/.test(n.name) && !isPropertyName(n, p) && !bindingOf(n.name, parents)) flag(bad, 'docalias', f, n);
        // A document opened to write into.
        const call = n.type === 'CallExpression' && n.callee.type === 'MemberExpression' ? keyName(n.callee.property, n.callee.computed) : null;
        if (!own && call === 'open' && documentLike(n.callee.object, parents)) flag(bad, 'document', f, n);
        if (own && call === 'open' && n.callee.object.type === 'Identifier' && n.callee.object.name === 'win') blanks.push(at(f, n));
        // The window: opened only by a call right there, never handed on — not window.open, not a global open, not the
        // window itself by any of its names.
        if (n.type === 'MemberExpression' && keyName(n.property, n.computed) === 'open' && windowLike(n.object, parents) && !(p?.type === 'CallExpression' && p.callee === n)) flag(bad, 'open', f, n);
        if (n.type === 'Identifier' && n.name === 'open' && !bindingOf('open', parents) && !(p?.type === 'CallExpression' && p.callee === n) && !isPropertyName(n, p)) flag(bad, 'open', f, n);
        if (!own && windowLike(n, parents) && !(n.type === 'Identifier' && isPropertyName(n, p)) && !isObjectOf(n, p) && !compared(p)) flag(bad, 'window', f, n);
        // Every window opened, on whatever object: a page named or a fixed https one, with noopener; never a blank one.
        if (own || !opensWindow(n, parents)) return;
        const [first, , features] = n.arguments;
        if (blankUrl(first)) { flag(bad, 'blank', f, n); return; }
        const literal = first?.type === 'StringLiteral' ? first.value : null;
        const name = first?.type === 'Identifier' ? OPENS_NAMED[f]?.[first.name] : null;
        const held = !!name && name[2](first, [...parents, n]);
        if (held) named[first.name] = (named[first.name] || 0) + 1;
        if (!(literal?.startsWith('https://') || held)) flag(bad, 'url', f, n);
        if (!(features?.type === 'StringLiteral' && /\bnoopener\b/.test(features.value))) flag(bad, 'noopener', f, n);
    });
    return { bad, named, blanks };
}
test('ONE: only printWindow.js writes a document or markup, or opens a window to write into; every other window is https or named, with noopener', () => {
    const bad = [], blanks = [], seen = {};
    for (const f of srcFiles()) {
        const r = scanOne(f);
        bad.push(...r.bad); blanks.push(...r.blanks);
        for (const [k, n] of Object.entries(r.named)) seen[`${f} ${k}`] = (seen[`${f} ${k}`] || 0) + n;
    }
    assert.deepEqual(bad, [], 'a document or markup written, or a window opened, outside the rule');
    assert.equal(blanks.length, 1, 'printWindow.js opens its one window');
    for (const list of [OPENS_NAMED, MARKUP_NAMED]) for (const [f, names] of Object.entries(list)) for (const [name, [n]] of Object.entries(names)) {
        assert.equal(seen[`${f} ${name}`] || 0, n, `${f} ${name}: named for ${n}, read ${seen[`${f} ${name}`] || 0} — take it off or count it`);
    }
});

// A made-up source's reasons: each case trips the one rule it is for, so a rule taken out fails its own case (the second
// review: a case two rules caught kept passing with either gone).
const reasonsIn = (scan, src) => { MADE_UP[MADE] = src; return reasonsOf(scan(MADE).bad ?? []); };
const tripsOnly = (scan, src, reason) => assert.deepEqual(reasonsIn(scan, src), [reason], `${reason}: ${src}`);

test('ONE: the scan itself — each rule on made-up sources, one rule a case', () => {
    // Held.
    for (const src of [
        "export const f = () => window.open('https://dashboard.clerk.com', '_blank', 'noopener');",
        "const open = (k) => k;\nexport const f = () => open('');",
        "export const f = (xhr, u) => xhr.open('PUT', u, true);",
        "export const f = (xhr, u) => xhr.open('put', u, true);",
        "const METHOD = 'PUT';\nexport const f = (xhr, u) => xhr.open(METHOD, u, true);",
        "import { x } from '../../src/utils/x.js';\nexport const f = () => x;",
        'export const f = (e) => e.target === window;',
        'export const f = (top) => top.open;',
        'export const f = (r, t) => r.top + t.parent.id + t.window;',
        'function write(x) { return x; }\nexport const f = (q) => write(q);',
        'export const f = (n) => `write ${n} rows`;',
        'export const f = () => typeof window;',
        // Words that are no markup and fields that are no window (the third review).
        "export const SCOPES = ['read', 'write'];",
        'export const A = () => <select><option value="write">Write</option></select>;',
        "export const TABS = ['Write', 'Preview'];",
        'export const f = (x) => navigator.clipboard.write([x]);',
        "export const f = (cfg) => cfg.view || 'board';",
        'export const f = (saved, set) => { if (saved.view) set(saved.view); };',
        'export const f = (modal) => modal.opener;',
        'export const f = (g, e) => g(e.view);',
        'export const f = (r, g) => g(r.data.document);',
        "import { useState } from 'react';\nexport const f = () => useState(0);",
    ]) assert.deepEqual(reasonsIn(scanOne, src), [], src);
    // Refused — each rule alone.
    for (const [src, reason] of [
        ['export const f = (el, q) => { el.innerHTML = q.x; };', 'markup'],
        ["export const f = (el, q) => el.insertAdjacentHTML('beforeend', q.x);", 'markup'],
        ['export const A = ({ c }) => <div dangerouslySetInnerHTML={c.x} />;', 'markup'],
        ['export const A = ({ c }) => <iframe SRCDOC={c.notes} />;', 'markup'],
        ['export const f = (el, q) => { el.outerHTML = q.x; };', 'markup'],
        ['export const f = (q) => new DOMParser();', 'markup'],
        ["export const f = (q) => document.execCommand('insertHTML', false, q.x);", 'markup'],
        ['export const f = (el, q) => el.setHTMLUnsafe(q.x);', 'markup'],
        ['export const f = (q) => document.write.call(null, q.x);', 'markup'],
        ['export const f = (q) => { const k = `innerHTML`; return k; };', 'markup'],
        ["export const f = (el, q) => { const k = 'innerHTML'; el[k] = q.x; };", 'markup'],
        ['export const f = (q) => document[`write`](q.x);', 'markup'],
        ['export const f = (fr, q) => fr.contentDocument.writeln(q.x);', 'markup'],
        ['export const f = (fr, q) => { const { contentDocument: d } = fr; d.write(q.x); };', 'docalias'],
        ['export const f = (el, q) => { const { ownerDocument } = el; ownerDocument.write(q.x); };', 'docalias'],
        ['export const f = (el, q) => Document.prototype.write.call(el, q.x);', 'docalias'],
        ['export const f = (q) => document.implementation.createHTMLDocument(q.t);', 'markup'],
        ['export const f = (el, q) => el.getRootNode().write(q.x);', 'markup'],
        ['export const f = (g) => g(opener);', 'window'],
        ['export const f = (q) => ({ innerHTML: q.x });', 'markup'],
        ['export const f = (q) => { const { writeln: w } = document; w(q.x); };', 'docalias'],
        ['export const f = () => { const d = window.document; return d; };', 'docalias'],
        ['export const f = (el) => [el.ownerDocument];', 'docalias'],
        ['export const f = (k, q) => document[k](q.x);', 'byname'],
        ['export const f = (k) => window[k];', 'byname'],
        ["import parse from 'html-react-parser';\nexport const A = ({ n }) => <div>{parse(n.body)}</div>;", 'package'],
        ["export const f = () => import('marked');", 'package'],
        ["import parse from '../../node_modules/html-react-parser/esm/index.mjs';\nexport const f = (n) => parse(n);", 'package'],
        ["import { marked } from '/node_modules/marked/lib/marked.esm.js';\nexport const f = (n) => marked(n);", 'package'],
        ["export const f = () => import.meta.glob('../utils/*.js', { eager: true });", 'package'],
        ["export * from 'react-markdown';", 'package'],
        ['export const f = (m) => import(m);', 'package'],
        ['export const f = () => document.open();', 'document'],
        ["export const f = (frame) => frame.contentDocument.open('text/html');", 'document'],
        ["export const f = (w) => w.open('');", 'blank'],
        ['export const f = (w) => w.open();', 'blank'],
        ["export const f = () => window.open('', '_blank', 'noopener');", 'blank'],
        ['export const f = () => { const o = window.open; return o; };', 'open'],
        ['export const f = () => [open];', 'open'],
        ["export const f = () => { const w = window; return w; };", 'window'],
        ['export const f = () => [self, 1];', 'window'],
        ['export const f = (g) => g(top);', 'window'],
        ['export const f = (g) => g(parent);', 'window'],
        ['export const f = (g) => g(frames);', 'window'],
        ['export const f = (g) => g(globalThis);', 'window'],
        ['export const f = (g) => g(window.top);', 'window'],
        ['export const f = (g, d) => g(d.defaultView);', 'window'],
        ['export const f = (g, fr) => g(fr.contentWindow);', 'window'],
        ['export const f = (g) => g(window.opener);', 'window'],
        ["export const f = (u) => globalThis.open(u, '_blank', 'noopener');", 'url'],
        ["export const f = (e, u) => e.view.open(u, '_blank', 'noopener');", 'url'],
        ["export const f = (e, u) => { const w = e.source; w.open(u, '_blank', 'noopener'); };", 'url'],
        ["export const f = (d, u) => d.defaultView.open(u, '_blank', 'noopener');", 'url'],
        ["export const f = (u) => open(u, '_blank', 'noopener');", 'url'],
        ["export const f = () => window.open('https://x.test/', '_blank');", 'noopener'],
        ["export const f = () => top.open('https://x.test/');", 'noopener'],
        ["export const f = () => window.open('https://x.test/', '_blank', 'width=900,noopenerx');", 'noopener'],
    ]) tripsOnly(scanOne, src, reason);
    // A named open is held by what its name is bound to, never its text (the second review).
    MADE_UP['src/utils/documentsStorage.js'] = "async function getSignedUrlFor() {}\nexport async function p(dbFetch, { id, v }) {\n  const url = await getSignedUrlFor(dbFetch, { id, v, inline: true });\n  window.open(url, '_blank', 'noopener');\n}";
    assert.deepEqual(scanOne('src/utils/documentsStorage.js'), { bad: [], named: { url: 1 }, blanks: [] });
    MADE_UP['src/utils/documentsStorage.js'] = "export async function p(id) {\n  const url = id.externalLink;\n  window.open(url, '_blank', 'noopener');\n}";
    assert.deepEqual(reasonsOf(scanOne('src/utils/documentsStorage.js').bad), ['url'], 'a rebound url');
    delete MADE_UP['src/utils/documentsStorage.js'];
    MADE_UP['src/Tabs/ReportsTab.jsx'] = 'export const f = (q) => { const el = q.node; return el.innerHTML; };';
    assert.deepEqual(reasonsOf(scanOne('src/Tabs/ReportsTab.jsx').bad), ['markup'], 'a named read on another element');
    delete MADE_UP['src/Tabs/ReportsTab.jsx'];
});

// ── PRINT ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The escapes, by the module a file takes them from (its path) and the name it exports them by (as markup-escapes holds).
const ESCAPES = [['src/utils/historyFeed.js', ['escapeHtml']], ['src/utils/customerNotifications.js', ['esc']],
    ['src/utils/escapeMarkup.js', ['escapeHtml', 'escapeHtmlLines']]];
const isEscape = (callee, parents, f) => ESCAPES.some(([path, names]) => names.includes(importedCallee(callee, parents, f, path)));
// A body piece no escape holds: how often it is read, why, and what holds it.
const PRINT_NAMED = {
    'src/Tabs/ReportsTab.jsx': { 'el.innerHTML': [1, 'the report as the screen drew it — React\'s own escaped text and attributes, under the page\'s policy', drawnReport('src/Tabs/ReportsTab.jsx')] },
};
// Whether a value spliced into a print page's markup is held: a literal, an escape's answer, or a piece built the same way.
function held(n, parents, f, why, seen = new Set()) {
    if (!n) return false;
    switch (n.type) {
        case 'StringLiteral': case 'NumericLiteral': return true;
        case 'TemplateLiteral': return n.expressions.every((e) => held(e, parents, f, why, seen));
        case 'BinaryExpression': return n.operator === '+' && held(n.left, parents, f, why, seen) && held(n.right, parents, f, why, seen);
        case 'ConditionalExpression': return held(n.consequent, parents, f, why, seen) && held(n.alternate, parents, f, why, seen);
        case 'LogicalExpression': return held(n.left, parents, f, why, seen) && held(n.right, parents, f, why, seen);
        case 'MemberExpression': {
            const text = textOf(f, n);
            const name = PRINT_NAMED[f]?.[text];
            if (name && name[2](n, parents)) { why.push(text); return true; }
            return false;
        }
        case 'Identifier': {
            const b = bindingOf(n.name, parents);
            const key = b && `${n.name}@${b.scope.start}`;
            if (!b || seen.has(key) || !b.decls.every((d) => d.kind === 'init')) return false;   // a parameter, pattern, function, import or global
            const next = new Set([...seen, key]);
            // `let x;` holds nothing until written: each write is read below (the third review).
            return b.decls.every((d) => d.init == null || held(d.init, b.at, f, why, next))
                && b.writes.every((w) => (w.node.operator === '=' || w.node.operator === '+=') && held(w.node.right, w.parents, f, why, next));
        }
        case 'CallExpression': {
            const c = n.callee;
            if (isEscape(c, parents, f)) return true;
            // [a, b].join(sep): each element held, the separator too (the third review).
            if (c.type === 'MemberExpression' && keyName(c.property, c.computed) === 'join' && c.object.type === 'ArrayExpression') {
                return c.object.elements.every((e) => e && e.type !== 'SpreadElement' && held(e, parents, f, why, seen)) && n.arguments.every((a) => held(a, parents, f, why, seen));
            }
            // xs.map(cb).join(sep): each return of the callback held, the separator too.
            if (c.type === 'MemberExpression' && keyName(c.property, c.computed) === 'join' && c.object.type === 'CallExpression'
                && c.object.callee.type === 'MemberExpression' && keyName(c.object.callee.property, c.object.callee.computed) === 'map') {
                const cb = c.object.arguments[0];
                if (!cb || !FUNCTION.test(cb.type)) return false;
                if (!n.arguments.every((a) => held(a, parents, f, why, seen))) return false;
                const inner = [...parents, cb];
                if (cb.body.type !== 'BlockStatement') return held(cb.body, inner, f, why, seen);
                const returns = [];
                walk(cb.body, (r, ps) => { if (r.type === 'ReturnStatement' && !ps.some((p) => FUNCTION.test(p.type))) returns.push([r, ps]); });
                return returns.length > 0 && returns.every(([r, ps]) => held(r.argument, [...inner, ...ps], f, why, seen));
            }
            return false;
        }
        default: return false;
    }
}
// A print page's style: a module constant, never written — a literal, or a template whose only values are the house
// tokens (`T`, by the import it is bound to: src/tokens.js's — the second review: any `T` was trusted).
const styleHeld = (n, parents, f) => {
    if (n?.type !== 'Identifier') return false;
    const b = bindingOf(n.name, parents);
    const init = onlyInit(b);
    if (!init || b.scope.type !== 'Program' || b.decls[0].declKind !== 'const') return false;
    const token = (e) => e.type === 'MemberExpression' && !e.computed && e.object.type === 'Identifier'
        && JSON.stringify(importOf(e.object.name, b.at, f)) === JSON.stringify({ from: 'src/tokens.js', name: 'T' });
    return init.type === 'StringLiteral' || (init.type === 'TemplateLiteral' && init.expressions.every(token));
};
const PAGE_KEYS = ['title', 'style', 'body'];
// One file: its printPage and openPrint calls, by the import each name is bound to, and what they may not hold.
function scanPrint(f) {
    const pages = [], opens = [], bad = [], named = {};
    if (f === PRINT_MODULE) return { pages, opens, bad, named };
    const ast = astOf(f);
    // The names this file takes from printWindow.js: each read only as a call of itself, never handed on.
    const locals = new Set(ast.program.body.filter((s) => s.type === 'ImportDeclaration' && moduleOf(f, s.source.value) === PRINT_MODULE).flatMap((s) => s.specifiers.map((sp) => sp.local.name)));
    const isPage = (n, parents) => n?.type === 'CallExpression' && importedCallee(n.callee, parents, f, PRINT_MODULE) === 'printPage';
    walk(ast, (n, parents) => {
        const p = parentOf(parents);
        // printWindow.js reached any way but a static import read here — an import(), a re-export, a module named by a value — is
        // a page no scan finds (the third review: PRINT read only static imports, and found nothing to refuse).
        for (const sp of specifiersOf(n)) {
            const spec = sp?.type === 'StringLiteral' ? sp.value : null;
            if (n.type === 'ImportDeclaration' && spec != null && moduleOf(f, spec) === PRINT_MODULE) continue;
            if (spec == null || /printWindow/i.test(spec)) flag(bad, 'module', f, n);
        }
        const reexport = /^Export(Namespace)?Specifier$/.test(p?.type ?? '') && parents[parents.length - 2]?.source;   // another module's name
        if (n.type === 'Identifier' && locals.has(n.name) && !/^Import(Default|Namespace)?Specifier$/.test(p?.type ?? '') && !reexport && !isPropertyName(n, p)) {
            const called = (p?.type === 'CallExpression' && p.callee === n)
                || (p?.type === 'MemberExpression' && p.object === n && keyName(p.property, p.computed) != null && parents[parents.length - 2]?.type === 'CallExpression' && parents[parents.length - 2].callee === p);
            if (!called && importOf(n.name, parents, f)?.from === PRINT_MODULE) flag(bad, 'handed', f, n);
        }
        if (n.type !== 'CallExpression') return;
        const which = importedCallee(n.callee, parents, f, PRINT_MODULE);
        if (which === 'openPrint') {
            opens.push(at(f, n));
            // What it writes is a page printPage built: a call right there, or a name whose one value is one.
            const page = n.arguments[0];
            const init = page?.type === 'Identifier' ? onlyInit(bindingOf(page.name, parents)) : null;
            if (!(isPage(page, parents) || (init && isPage(init, bindingOf(page.name, parents).at)))) flag(bad, 'page', f, n);
        }
        if (which !== 'printPage') return;
        pages.push(at(f, n));
        const arg = n.arguments[0];
        if (n.arguments.length !== 1 || arg?.type !== 'ObjectExpression') { flag(bad, 'shape', f, n); return; }
        // Its own keys, each once: a spread, a computed or quoted key, or a key twice can stand in for the one read here.
        const keys = arg.properties.map((q) => (q.type === 'ObjectProperty' && !q.computed && q.key.type === 'Identifier' ? q.key.name : null));
        if (keys.includes(null) || new Set(keys).size !== keys.length || keys.some((k) => !PAGE_KEYS.includes(k))) { flag(bad, 'shape', f, n); return; }
        const valueOf = (k) => arg.properties.find((q) => q.key.name === k)?.value;
        if (!styleHeld(valueOf('style'), [...parents, n], f)) flag(bad, 'style', f, n);
        const why = [];
        if (!held(valueOf('body'), [...parents, n], f, why)) flag(bad, 'body', f, arg);
        for (const w of why) named[w] = (named[w] || 0) + 1;
    });
    return { pages, opens, bad, named };
}
test('PRINT: every print page is printPage\'s, its style a module constant and its body held — every value escaped, or named', () => {
    const pages = [], opens = [], bad = [], named = {};
    for (const f of srcFiles()) {
        const r = scanPrint(f);
        pages.push(...r.pages); opens.push(...r.opens); bad.push(...r.bad);
        for (const [k, n] of Object.entries(r.named)) named[`${f} ${k}`] = (named[`${f} ${k}`] || 0) + n;
    }
    assert.deepEqual(bad, [], 'a print page whose style or body holds a value no escape holds, or a page printPage did not build');
    // A floor at the count (§18b136): the quote's print copy, both history prints, the report tab's Export PDF.
    assert.ok(pages.length >= 4 && opens.length >= 4, `the print pages read: ${pages.join(', ')}; opened: ${opens.join(', ')}`);
    for (const [f, names] of Object.entries(PRINT_NAMED)) for (const [name, [k]] of Object.entries(names)) {
        assert.equal(named[`${f} ${name}`] || 0, k, `${f} ${name}: named for ${k}`);
    }
});

test('PRINT: the scan itself — what it holds and what it does not, on made-up sources, one rule a case', () => {
    const head = "import { printPage, openPrint } from '../utils/printWindow.js';\nimport { esc } from '../utils/customerNotifications';\nimport { T } from '../tokens.js';\nconst S = 'td{}';\n";
    // Held.
    for (const src of [
        'export const f = (q) => openPrint(printPage({ title: q.t, style: S, body: `<td>${esc(q.x)}</td>` }), \'\');',
        'export const f = (q) => { const page = printPage({ title: \'t\', style: S, body: esc(q.x) }); openPrint(page, \'\'); };',
        'export const f = (q) => { const rows = q.xs.map(x => `<tr>${esc(x)}</tr>`).join(\'\'); openPrint(printPage({ style: S, body: `<table>${rows}</table>` })); };',
        'export const f = (q) => { let body = `<p>${esc(q.a)}</p>`; body += esc(q.b); openPrint(printPage({ style: S, body })); };',
        'const body = \'<p>x</p>\';\nexport const f = (q) => { for (const body of q.xs) q.go(body); openPrint(printPage({ style: S, body })); };',
        'const ST = `h1{color:${T.ink}}`;\nexport const f = () => openPrint(printPage({ style: ST, body: \'\' }));',
        'class X { #p(q) { openPrint(printPage({ style: S, body: esc(q.notes) })); } }',
        // The third review: a name declared bare and written in branches, a literal list joined.
        'export const f = (q) => { let body; if (q.a) body = esc(q.a); else body = esc(q.b); openPrint(printPage({ style: S, body })); };',
        "export const f = (q) => openPrint(printPage({ style: S, body: [esc(q.a), '<hr>', esc(q.b)].join('') }));",
        "export const f = (q) => openPrint(printPage({ style: S, body: q.a ? esc(q.x) : '<p></p>' }));",
        "export const f = (q) => openPrint(printPage({ style: S, body: '<p>' + esc(q.x) }));",
    ]) assert.deepEqual(reasonsIn(scanPrint, head + src), [], src);
    // Refused — each rule alone.
    for (const [src, reason] of [
        ['export const f = (q) => openPrint(printPage({ style: S, body: `<td>${q.x}</td>` }));', 'body'],
        ["import { printPage as page } from '../utils/printWindow.js';\nexport const f = (q) => openPrint(page({ style: S, body: q.notes }));", 'body'],
        ["import * as PW from '../utils/printWindow.js';\nexport const f = (q) => PW.openPrint(PW.printPage({ style: S, body: q.notes }));", 'body'],
        ['const body = \'\';\nexport const f = (q) => { const { body } = q; openPrint(printPage({ style: S, body })); };', 'body'],
        ['export const f = (q) => { const { esc } = q.helpers; openPrint(printPage({ style: S, body: esc(q.notes) })); };', 'body'],
        ['export const f = (q) => { function esc(s) { return s; } openPrint(printPage({ style: S, body: esc(q.notes) })); };', 'body'],
        ['export const f = (q) => { let body = \'\'; [body] = [q.notes]; openPrint(printPage({ style: S, body })); };', 'body'],
        ['const body = \'\';\nexport const f = (q) => { try { q.go(); } catch (body) { openPrint(printPage({ style: S, body })); } };', 'body'],
        ['const body = \'\';\nexport const f = (q) => { if (q.a) { const body = q.notes; openPrint(printPage({ style: S, body })); } };', 'body'],
        ['const body = \'<p>x</p>\';\nexport function f(q) { var body = q.notes; openPrint(printPage({ style: S, body })); }', 'body'],
        ['let body = \'<p>x</p>\';\nexport const f = (q) => { for (body of q.xs); openPrint(printPage({ style: S, body })); };', 'body'],
        ['const body = \'<p>x</p>\';\nexport const f = (q) => { for (let body = q.notes; ;) { openPrint(printPage({ style: S, body })); break; } };', 'body'],
        ['export const f = (q) => { const rows = q.xs.map(x => `<tr>${esc(x)}</tr>`).join(q.sep); openPrint(printPage({ style: S, body: rows })); };', 'body'],
        ['export const f = (q) => { const rows = q.xs.map(x => { const l = x.t; return `<tr>${l}</tr>`; }).join(\'\'); openPrint(printPage({ style: S, body: rows })); };', 'body'],
        ['export const f = (q) => { let body = `<p>${esc(q.a)}</p>`; body += q.b; openPrint(printPage({ style: S, body })); };', 'body'],
        ['export const f = (q, esc) => openPrint(printPage({ style: S, body: `<td>${esc(q.x)}</td>` }));', 'body'],
        ['class X { #p(q, esc) { openPrint(printPage({ style: S, body: esc(q.notes) })); } }', 'body'],
        ["import { esc as e2 } from './vendor/customerNotifications.js';\nexport const f = (q) => openPrint(printPage({ style: S, body: e2(q.notes) }));", 'body'],
        ['export const f = (q) => openPrint(`<html><body>${q.notes}</body></html>`, \'\');', 'page'],
        ['export const f = (q) => { let page = printPage({ style: S, body: \'\' }); page = q.x; openPrint(page); };', 'page'],
        ['export const f = (q) => openPrint(printPage({ title: \'t\', style: S, body: \'\', ...q }));', 'shape'],
        ['export const f = (q) => openPrint(printPage({ style: S, body: esc(q.x), body: q.notes }));', 'shape'],
        ['export const f = (q) => { const p = openPrint; p(q.x); };', 'handed'],
        ["import * as PW from '../utils/printWindow.js';\nexport const f = (q, k) => PW[k](q.notes);", 'handed'],
        ["export const f = (q) => { const m = import.meta.glob('../utils/*.js', { eager: true }); return m; };", 'module'],
        ['export const f = (q) => openPrint(printPage({ style: q.css, body: \'\' }));', 'style'],
        ['const ST = `h1{color:${q.brand}}`;\nexport const f = () => openPrint(printPage({ style: ST, body: \'\' }));', 'style'],
        ["export const f = (q) => { let body; if (q.a) body = esc(q.a); else body = q.b; openPrint(printPage({ style: S, body })); };", 'body'],
        ["export const f = (q) => openPrint(printPage({ style: S, body: [esc(q.a), q.b].join('') }));", 'body'],
        ['export const f = (q) => openPrint(printPage({ style: S, body: [esc(q.a)].join(q.sep) }));', 'body'],
        ['export const f = (q) => openPrint(printPage({ style: S, body: [...q.xs].join(\'\') }));', 'body'],
        ['export const f = (q) => openPrint(printPage({ style: S, body: q.a ? esc(q.x) : q.notes }));', 'body'],
        ['export const f = (q) => openPrint(printPage({ style: S, body: q.a ? q.notes : esc(q.x) }));', 'body'],
        ['export const f = (q) => openPrint(printPage({ style: S, body: q.notes || esc(q.x) }));', 'body'],
        ['export const f = (q) => openPrint(printPage({ style: S, body: esc(q.x) && q.notes }));', 'body'],
        ["export const f = (q) => openPrint(printPage({ style: S, body: '<p>' + q.notes }));", 'body'],
        ["export const f = (q) => openPrint(printPage({ style: S, body: q.notes + '<p>' }));", 'body'],
        ["export const f = (q) => openPrint(printPage({ style: S, body: esc(q.x) - q.y }));", 'body'],
        ["export const f = async (q) => { const { printPage: p, openPrint: o } = await import('../utils/printWindow.js'); o(p({ style: S, body: q.notes })); };", 'module'],
        ["export { printPage as pp } from '../utils/printWindow.js';", 'module'],
        ["import { printPage as pp } from './vendor/printWindow.js';\nexport const f = (q) => pp(q);", 'module'],
        ["import { T as U } from '../utils/orgBrand.js';\nconst ST = `h1{color:${U.brand}}`;\nexport const f = () => openPrint(printPage({ style: ST, body: '' }));", 'style'],
    ]) tripsOnly(scanPrint, head + src, reason);
    tripsOnly(scanPrint, "import { printPage as pp, openPrint as op } from '/src/utils/printWindow.js';\nconst S = '';\nexport const f = (q) => op(pp({ style: S, body: q.notes }));", 'body');
    // T bound anywhere but src/tokens.js is no house token.
    tripsOnly(scanPrint, "import { printPage, openPrint } from '../utils/printWindow.js';\nconst T = JSON.parse(localStorage.getItem('brand') || '{}');\nconst ST = `h1{color:${T.brand}}`;\nexport const f = () => openPrint(printPage({ style: ST, body: '' }));", 'style');
    assert.deepEqual(reasonsIn(scanPrint, "const esc = (s) => s;\nimport { printPage, openPrint } from '../utils/printWindow.js';\nconst S = '';\nexport const f = (q) => openPrint(printPage({ style: S, body: esc(q.x) }));"), ['body'], 'an escape is what its name is bound to');
});

// ── LINKS ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const LINK_HELPERS = ['webHref', 'mailtoHref', 'telHref'];
// A link no helper builds and no literal fixes: how often it is read (by its value's text, or an object key's whole
// property), why, and what holds it — what its name is bound to, or the condition it stands under.
const LINKS_NAMED = {
    'src/Tabs/settings/integrations/ApiKeysDetail.jsx': { 's.url': [1, 'an SDK page of SDK_LIST, the module\'s own https constants', httpsConstants('src/Tabs/settings/integrations/ApiKeysDetail.jsx', 'SDK_LIST')] },
    'src/utils/documentsStorage.js': { url: [2, 'a document\'s signed storage URL, read from the documents function for this org\'s file (getSignedUrlFor) — its download and its preview', signedUrl('src/utils/documentsStorage.js')] },
    'src/utils/calendarConnect.js': {
        'data.url': [1, 'the calendar provider\'s consent page the server built — taken only when it starts https://', underHttps('src/utils/calendarConnect.js')],
        'calendarReturnUrl(window.location.origin, { status: \'error\', provider, scope, from, reason })': [1, 'the app\'s own return page on its own origin', ownReturn('src/utils/calendarConnect.js')],
    },
    // §0.340 (real backups): the table's Download follows the short signed link backup.mjs ?link answers for this org's
    // stored snapshot — taken only when it starts https:// (downloadSnapshot). Moved in §0.342 to the one link rule both
    // Settings → Data pages follow (signedDownload.js downloadByLink): a snapshot's and an export run's (export-runs.mjs ?link).
    'src/utils/signedDownload.js': {
        'data.url': [1, 'a stored file\'s signed link from backup.mjs or export-runs.mjs ?link, for this org\'s file — taken only when it starts https://', underHttps('src/utils/signedDownload.js')],
    },
};
// The names a page reads a URL by, any case (the second review: <a HREF>, <button formaction> and { HREF: } are live
// links React 18 draws as given): on any element, and on a DOM element's own (a component's `action` is its prop).
const LINK_ATTRS = /^(href|src|xlinkhref|xlink:href|srcset)$/i;
const DOM_LINK_ATTRS = /^(action|formaction|data|poster|background|ping|codebase|manifest)$/i;
// A link's name handed to a write that takes a key: Reflect.set's, defineProperty's (a const holding it too).
const LINK_NAMES = /^(href|src|formaction|srcdoc|xlink:href|xlinkhref|poster|ping|srcset|codebase|action|location)$/i;
// A property write that lands a link (a page's location: on a window or a document only — the third review: a record's
// `job.location` is a place).
const LINK_WRITES = /^(href|src|action|formaction|poster|ping|srcset|codebase|xlinkhref)$/i;
// The elements a spread could hand a link to — refused there: the spread's keys are not read here.
const LINK_ELEMENTS = /^(a|area|iframe|frame|form|object|embed|img|image|base|link|script|source|video|audio|track|use|input|button)$/;
// Elements that set another element's link (SVG's set and animate) or load a page by one: never drawn, never made.
const SVG_ANIMATIONS = /^(set|animate|animatemotion|animatetransform)$/i;
const MADE_ELEMENTS = /^(object|embed|iframe|frame|script|base|set|animate|animatemotion|animatetransform)$/i;
// A text that starts a link no helper encodes: a mail, phone or message scheme, or one that runs or reads a page.
const SCHEME_TEXT = /(^|[^A-Za-z])(mailto|tel|sms|callto|javascript|vbscript):/i;
// A value set as a download's name that names one: never none, never chosen (the second review: `download={false}` and
// `a.download = q.x ? 'x' : ''` left the anchor a page link).
const downloadNamed = (v) => !!v && !/^(ConditionalExpression|LogicalExpression|NullLiteral|BooleanLiteral|NumericLiteral)$/.test(v.type)
    && !(v.type === 'StringLiteral' && v.value.trim() === '') && !(v.type === 'Identifier' && v.name === 'undefined')
    && !(v.type === 'TemplateLiteral' && v.expressions.length === 0 && !(v.quasis[0].value.cooked ?? '').trim());
// In JSX a download the code writes: the attribute alone, `true`, a text or a template — what React keeps. It drops false,
// null and undefined, and the anchor is a page link again (the third review: `download={d.name}` with no name stored), so
// a value read from data or chosen by a condition is no download; an empty text is one (the fourth review).
const downloadWritten = (v, present) => (present && v == null) || v?.type === 'StringLiteral' || v?.type === 'TemplateLiteral'
    || (v?.type === 'BooleanLiteral' && v.value === true);
// `X.href = …` lands on a download when the same block, as its own statement, names X's download — the same X (a block
// holds one binding a name), never under a condition, never another block's anchor. (The DOM's own `download` holds
// whatever it is set to: null is the text "null".)
function downloadBeside(n, parents) {
    const stmt = parentOf(parents), block = parents[parents.length - 2];
    const body = /^(BlockStatement|Program|StaticBlock)$/.test(block?.type ?? '') ? block.body : block?.type === 'SwitchCase' ? block.consequent : null;
    if (stmt?.type !== 'ExpressionStatement' || !body || n.left.object.type !== 'Identifier') return false;
    return body.some((s) => s.type === 'ExpressionStatement' && s.expression.type === 'AssignmentExpression' && s.expression.operator === '='
        && s.expression.left.type === 'MemberExpression' && s.expression.left.object.type === 'Identifier' && s.expression.left.object.name === n.left.object.name
        && keyName(s.expression.left.property, s.expression.left.computed) === 'download' && downloadNamed(s.expression.right));
}
// No value at all: a link not drawn (`href={x ? webHref(x) : null}` — the third review).
const noValue = (n, parents) => n?.type === 'NullLiteral' || (n?.type === 'Identifier' && n.name === 'undefined' && !bindingOf('undefined', parents));
// Whether a link is held at its site: `site.download` when the anchor it lands on is a download (a blob URL is held only
// there — the review: an HTML blob opened as a page runs on the app's origin).
function linkHeld(n, parents, f, why, site, seen = new Set()) {
    if (!n) return false;
    const text = textOf(f, n);
    const name = LINKS_NAMED[f]?.[text];
    if (name) {
        if (!name[2](n, parents)) return false;
        why.push(text); return true;
    }
    if (noValue(n, parents)) return true;
    if (n.type === 'StringLiteral') return !/^(javascript|data|vbscript|blob|file):/i.test(urlText(n.value));
    if (n.type === 'TemplateLiteral') {
        // A scheme the code fixes: an https page or an app path in the template's own first text.
        const lead = urlText(n.quasis[0].value.cooked ?? '');
        return n.expressions.length === 0 ? !/^(javascript|data|vbscript|blob|file):/i.test(lead) : /^(https:\/\/[^/\\]+\/|\/[^/\\])/.test(lead);
    }
    if (n.type === 'ConditionalExpression') return linkHeld(n.consequent, parents, f, why, site, seen) && linkHeld(n.alternate, parents, f, why, site, seen);
    // `a && b` is a link only when a is truthy, else a falsy value — no link.
    if (n.type === 'LogicalExpression') return (n.operator === '&&' || linkHeld(n.left, parents, f, why, site, seen)) && linkHeld(n.right, parents, f, why, site, seen);
    if (n.type === 'CallExpression') {
        if (LINK_HELPERS.includes(importedCallee(n.callee, parents, f, LINK_MODULE))) return true;
        const c = n.callee;
        return !!site.download && c.type === 'MemberExpression' && c.object.type === 'Identifier' && c.object.name === 'URL' && !bindingOf('URL', parents)
            && keyName(c.property, c.computed) === 'createObjectURL';
    }
    if (n.type === 'Identifier') {
        const b = bindingOf(n.name, parents);
        const init = onlyInit(b);
        const key = b && `${n.name}@${b.scope.start}`;
        if (!init || seen.has(key)) return false;
        return linkHeld(init, b.at, f, why, site, new Set([...seen, key]));
    }
    return false;
}
const attrName = (a) => (a.name.type === 'JSXNamespacedName' ? `${a.name.namespace.name}:${a.name.name.name}` : a.name.name);
// A call that hands an element its props: React's createElement, cloneElement and jsx (never the document's
// createElement, whose second is its options), and Object.assign onto an object that is not a new one of its own (an
// error's or `{}`'s fields are data). Whether `n` is one of the props it hands: React's second argument alone (the rest are
// children), every source of an assign.
function isProps(c, n, parents, f) {
    const i = c?.type === 'CallExpression' ? c.arguments.indexOf(n) : -1;
    if (i < 1) return false;
    const callee = c.callee;
    if (reactMaker(callee, parents, f) && !(callee.type === 'MemberExpression' && documentLike(callee.object, parents))) {
        const tag = c.arguments[0];
        const component = /^(Identifier|MemberExpression)$/.test(tag?.type ?? '') && /^[A-Z]/.test(tag.type === 'Identifier' ? tag.name : keyName(tag.property, tag.computed) ?? '');
        return i === 1 && (component ? 'component' : 'element');
    }
    const name = callee.type === 'MemberExpression' ? keyName(callee.property, callee.computed) : null;
    if (name === 'assign' && callee.object.type === 'Identifier' && callee.object.name === 'Object' && !bindingOf('Object', parents))
        return /^(ObjectExpression|NewExpression)$/.test(c.arguments[0]?.type ?? '') ? 'data' : 'element';
    return false;
}
// React's element makers: createElement, cloneElement and the JSX runtime's jsx — by their own name on a member (React.x),
// or a name bound by import from react or its runtime, under any local name (the fourth review: `import { createElement as
// h } from 'react'` landed a stored href unread).
const REACT_MAKERS = /^(createElement|cloneElement|jsx|jsxs|jsxDEV)$/;
function reactMaker(callee, parents, f) {
    if (callee?.type === 'MemberExpression') return REACT_MAKERS.test(keyName(callee.property, callee.computed) ?? '');
    if (callee?.type !== 'Identifier') return false;
    const d = importOf(callee.name, parents, f);
    return REACT_MAKERS.test(callee.name) || (!!d && /^react(\/jsx(-dev)?-runtime)?$/.test(d.from) && REACT_MAKERS.test(d.name));
}
// One file: every link it builds — where it lands and whether it is held — the scheme texts it holds and the helpers it calls.
function scanLinks(f) {
    const bad = [], named = {}, helpers = {};
    walk(astOf(f), (n, parents) => {
        const p = parentOf(parents);
        const lit = n.type === 'StringLiteral' ? n.value : n.type === 'TemplateElement' ? (n.value.cooked ?? n.value.raw) : null;
        if (lit != null && f !== LINK_MODULE && SCHEME_TEXT.test(lit)) flag(bad, 'scheme', f, n);
        if (n.type === 'CallExpression') {
            const h = importedCallee(n.callee, parents, f, LINK_MODULE);
            if (LINK_HELPERS.includes(h)) helpers[h] = (helpers[h] || 0) + 1;
        }
        const sites = [];   // [value, site]
        if (n.type === 'JSXOpeningElement' && n.name.type === 'JSXIdentifier' && SVG_ANIMATIONS.test(n.name.name)) flag(bad, 'animation', f, n);
        if (n.type === 'JSXAttribute') {
            const name = attrName(n);
            const el = p?.type === 'JSXOpeningElement' && p.name.type === 'JSXIdentifier' ? p.name.name : null;
            const dom = /^[a-z]/.test(el ?? '');
            // A blob URL is held on an anchor's href beside a download name the code writes — nowhere else.
            const dl = /^(a|area)$/.test(el ?? '') && /^href$/i.test(name) ? p.attributes.find((a) => a.type === 'JSXAttribute' && attrName(a).toLowerCase() === 'download') : null;
            const download = !!dl && downloadWritten(dl.value?.type === 'JSXExpressionContainer' ? dl.value.expression : dl.value, true);
            if (LINK_ATTRS.test(name) || (dom && DOM_LINK_ATTRS.test(name))) {
                if (n.value?.type === 'JSXExpressionContainer') sites.push([n.value.expression, { download }]);
                else if (n.value?.type === 'StringLiteral') sites.push([n.value, { download }]);
            }
        }
        if (n.type === 'JSXSpreadAttribute' && p?.type === 'JSXOpeningElement' && p.name.type === 'JSXIdentifier' && LINK_ELEMENTS.test(p.name.name)) flag(bad, 'spread', f, n);
        // A props object — an element's props (createElement's, cloneElement's, a spread's) or Object.assign's onto an
        // element: written out where it is handed, its link keys held, never a spread, never a DOM element's own link name.
        // A props object held in a name is not read here (the third review: `const props = { action: … }` passed whole).
        const props = isProps(p, n, parents, f);
        if (props && props !== 'data' && n.type !== 'ObjectExpression' && !noValue(n, parents)) flag(bad, 'props', f, n);
        if (n.type === 'ObjectExpression' && (props || p?.type === 'JSXSpreadAttribute')) {
            for (const q of n.properties) {
                const key = q.type === 'SpreadElement' ? null : keyName(q.key, q.computed);
                if (/^(href|src|xlinkhref|formaction|srcset)$/i.test(key ?? '')) sites.push([q.value, {}]);
                else if (props === 'data') continue;   // a fresh object's other keys are data; its link keys are read all the same
                else if (key == null || (props !== 'component' && DOM_LINK_ATTRS.test(key))) flag(bad, 'props', f, q);   // a spread, a computed key, a DOM link name
            }
        }
        // React's makers are called where they are named, never handed on or taken out by a pattern (an alias's call reads
        // as a maker all the same; a handed one reaches no rule).
        if ((n.type === 'MemberExpression' && REACT_MAKERS.test(keyName(n.property, n.computed) ?? '') && !documentLike(n.object, parents)
                && !(p?.type === 'CallExpression' && p.callee === n))
            || (n.type === 'ObjectProperty' && p?.type === 'ObjectPattern' && REACT_MAKERS.test(keyName(n.key, n.computed) ?? ''))) flag(bad, 'props', f, n);
        // A link's name handed to a write that takes a key: Reflect.set, Reflect.defineProperty, Object.defineProperty.
        if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && /^(Reflect|Object)$/.test(n.callee.object.name ?? '')
            && /^(set|defineProperty)$/.test(keyName(n.callee.property, n.callee.computed) ?? '') && LINK_NAMES.test((textHeld(n.arguments[1], parents) ?? '').trim())) flag(bad, 'name', f, n);
        // setAttribute: read only as its own call, its name a text (or a name holding one).
        if (n.type === 'MemberExpression' && /^setAttribute(NS)?$/.test(keyName(n.property, n.computed) ?? '') && !(p?.type === 'CallExpression' && p.callee === n)) flag(bad, 'setattribute', f, n);
        if (n.type === 'MemberExpression' && /^(setAttributeNode|getAttributeNode|createAttribute|attributes)(NS)?$/.test(keyName(n.property, n.computed) ?? '')) flag(bad, 'setattribute', f, n, 'an attribute node: ');
        if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && /^setAttribute(NS)?$/.test(keyName(n.callee.property, n.callee.computed) ?? '')) {
            const ns = keyName(n.callee.property, n.callee.computed) === 'setAttributeNS';
            const [attr, value] = ns ? n.arguments.slice(1) : n.arguments;
            const name = textHeld(attr, parents);
            if (name == null) flag(bad, 'setattribute', f, n);
            else if (/^(xlink:)?(href|src|action|formaction|srcdoc|srcset|data|poster|background|ping|codebase)$/i.test(name)) sites.push([value, {}]);
        }
        // An element made by its name: never one that loads a page by a link or sets another's; a name read here.
        if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && /^createElement(NS)?$/.test(keyName(n.callee.property, n.callee.computed) ?? '')) {
            const tag = n.arguments[keyName(n.callee.property, n.callee.computed) === 'createElementNS' ? 1 : 0];
            if (tag?.type === 'StringLiteral' ? MADE_ELEMENTS.test(tag.value) : documentLike(n.callee.object, parents)) flag(bad, 'element', f, n);
        }
        // A member's name: as written, or a name holding the text (`const k = 'href'; el[k] = …`).
        const propOf = (m) => keyName(m.property, m.computed) ?? (m.computed ? textHeld(m.property, parents) : null);
        const pageLocation = (m) => /^location$/i.test(propOf(m) ?? '') && (windowLike(m.object, parents) || documentLike(m.object, parents));
        if (n.type === 'AssignmentExpression') {
            const left = n.left;
            const prop = left.type === 'MemberExpression' ? propOf(left) : null;
            const bare = left.type === 'Identifier' && left.name === 'location' && !bindingOf('location', parents);
            if (bare || LINK_WRITES.test(prop ?? '') || (left.type === 'MemberExpression' && pageLocation(left))) {
                if (n.operator !== '=') flag(bad, 'added', f, n);
                else sites.push([n.right, { download: /^href$/i.test(prop ?? '') && downloadBeside(n, parents) }]);
            }
            for (const m of /Pattern$/.test(left.type) ? patternMembers(left) : []) if (LINK_WRITES.test(propOf(m) ?? '') || pageLocation(m)) flag(bad, 'pattern', f, m);
        }
        if ((n.type === 'ForInStatement' || n.type === 'ForOfStatement') && n.left.type !== 'VariableDeclaration') {
            for (const m of patternMembers(n.left)) if (LINK_WRITES.test(propOf(m) ?? '') || pageLocation(m)) flag(bad, 'pattern', f, m);
        }
        // The page's location: written or navigated right where it is read, never handed on (the second review: `const
        // loc = window.location; loc.assign(u)` reached no site).
        const isLocation = (n.type === 'MemberExpression' && keyName(n.property, n.computed) === 'location' && (windowLike(n.object, parents) || documentLike(n.object, parents)))
            || (n.type === 'Identifier' && n.name === 'location' && !isPropertyName(n, p) && !bindingOf('location', parents));
        if (isLocation && !isObjectOf(n, p) && !(p?.type === 'AssignmentExpression' && p.left === n) && !compared(p)) flag(bad, 'location', f, n);
        if (isLocation && p?.type === 'MemberExpression' && p.object === n && /^(assign|replace)$/.test(keyName(p.property, p.computed) ?? '')) {
            const call = parents[parents.length - 2];
            if (call?.type === 'CallExpression' && call.callee === p) sites.push([call.arguments[0], {}]);
            else flag(bad, 'location', f, p);
        }
        if (f !== PRINT_MODULE && opensWindow(n, parents)) sites.push([n.arguments[0], {}]);
        for (const [value, site] of sites) {
            const why = [];
            if (!linkHeld(value, [...parents, n], f, why, site)) flag(bad, 'link', f, value ?? n);
            for (const w of why) named[w] = (named[w] || 0) + 1;
        }
    });
    return { bad, named, helpers };
}
test('LINKS: only linkHrefs.js writes a mail, phone or script scheme; every link a file builds is held, or named', () => {
    const bad = [], named = {}, helpers = {};
    for (const f of srcFiles()) {
        const r = scanLinks(f);
        bad.push(...r.bad);
        for (const [k, n] of Object.entries(r.named)) named[`${f} ${k}`] = (named[`${f} ${k}`] || 0) + n;
        for (const [k, n] of Object.entries(r.helpers)) helpers[k] = (helpers[k] || 0) + n;
    }
    assert.deepEqual(bad, [], 'a scheme written outside linkHrefs.js, or a link built from a value no helper encodes');
    for (const [f, names] of Object.entries(LINKS_NAMED)) for (const [name, [k]] of Object.entries(names)) {
        assert.equal(named[`${f} ${name}`] || 0, k, `${f} ${name}: named for ${k}, read ${named[`${f} ${name}`] || 0}`);
    }
    // A floor at the count (§18b136): every stored email, phone and web address the screens link.
    assert.ok((helpers.mailtoHref || 0) >= 8 && (helpers.telHref || 0) >= 3 && (helpers.webHref || 0) >= 7, JSON.stringify(helpers));
});

test('LINKS: the scan itself — every way the reviews found to land a link, on made-up sources, one rule a case', () => {
    const head = "import { mailtoHref, webHref } from '../utils/linkHrefs.js';\n";
    // Held.
    for (const src of [
        'export const A = ({ c }) => <a href={mailtoHref(c.email)}>x</a>;',
        'export const A = ({ c }) => { const u = webHref(c.w); return u ? <a href={u}>x</a> : null; };',
        'export const A = ({ c }) => <a href={`/docs#${c.tag}`}>x</a>;',
        'const U = "https://x.test/";\nexport const A = () => <a href={U}>x</a>;',
        "export const f = (rows) => { const url = URL.createObjectURL(new Blob([rows])); const a = document.createElement('a'); a.href = url; a.download = 'x.csv'; a.click(); };",
        "export const f = (rows, d) => { const url = URL.createObjectURL(new Blob([rows])); const a = document.createElement('a'); a.href = url; a.download = d.filename; a.click(); };",
        "export const A = ({ u }) => <a href={URL.createObjectURL(u)} download=\"x.csv\">x</a>;",
        'export const f = (c) => { window.location.href = mailtoHref(c.email); };',
        "export const f = () => window.location.assign('/settings');",
        'export const f = () => window.location.origin + location.pathname;',
        'export const A = ({ c }) => <Row action={c.go} />;',
        "export const f = (el) => el.setAttribute('href', '#top');",
        "export const f = (q) => ({ action: 'ACTION', ldata: q.location, kind: q.view });",
        // The third review: no link where the other branch is none; words and data fields that are no link.
        'export const A = ({ c }) => <a href={c.website ? webHref(c.website) : null}>x</a>;',
        'export const A = ({ c }) => <a href={c.email ? mailtoHref(c.email) : undefined}>x</a>;',
        'export const A = ({ c }) => <a href={c.w && webHref(c.w)}>x</a>;',
        "export const f = (ws) => ws.send(JSON.stringify({ type: 'ping' }));",
        "export const f = () => new URLSearchParams(window.location.search).get('src');",
        'export const f = (r) => ({ id: r.id, src: r.source, href: r.link });',
        'export const f = (job, loc) => { job.location = loc.name; return job; };',
        "export const f = (u, a) => { const url = URL.createObjectURL(u); return <a href={url} download={`report-${a}.csv`}>x</a>; };",
        "export const f = (e) => Object.assign(new Error(e.m), { unknown: e.u });",
        "export const f = (c) => React.createElement('a', { href: webHref(c.w) }, c.name);",
        'export const f = (c) => Object.assign({}, c.a, c.b);',
        "export const f = (c) => React.createElement(Chart, { data: c.rows, action: c.a });",
        "export const f = (e) => Object.assign(new Error(e.m), { data: e.d, action: e.a });",
        'export const A = ({ d }) => <a href={URL.createObjectURL(d.b)} download>x</a>;',
        'export const A = ({ d }) => <a href={URL.createObjectURL(d.b)} download={true}>x</a>;',
        'export const A = ({ d }) => <a href={URL.createObjectURL(d.b)} download={`${d.name}.csv`}>x</a>;',
        'export const A = ({ d }) => <a href={URL.createObjectURL(d.b)} download="">x</a>;',
        "export const f = (o) => document.createElement('a', o);",
        "export const f = (c) => React.createElement('div', null, c.text, c.more);",
    ]) assert.deepEqual(reasonsIn(scanLinks, head + src), [], src);
    // Refused — each rule alone.
    for (const [src, reason] of [
        ['export const A = ({ c }) => <a href={c.website}>x</a>;', 'link'],
        ['export const A = ({ c }) => <a href={`${c.base}/docs`}>x</a>;', 'link'],
        ['export const A = ({ c }) => <a HREF={c.website}>x</a>;', 'link'],
        ['export const A = ({ c }) => <button formaction={c.website}>x</button>;', 'link'],
        ['export const A = ({ c }) => <iframe Src={c.website} />;', 'link'],
        ['export const A = ({ c }) => <object data={c.website} />;', 'link'],
        ["export const f = (el, c) => el.setAttribute('HREF', c.website);", 'link'],
        ['export const f = (form, c) => { form.action = c.website; };', 'link'],
        ['export const f = (a, c) => { a.Href = c.website; };', 'link'],
        ['export const f = (c) => { location = c.website; };', 'link'],
        ['export const f = (c) => window.location.assign(c.website);', 'link'],
        ['export const f = (c) => document.location.replace(c.website);', 'link'],
        ['export const f = (c) => self.open(c.website);', 'link'],
        ["export const A = ({ c }) => { const u = URL.createObjectURL(new Blob([c.notes], { type: 'text/html' })); return <a href={u} target=\"_blank\">x</a>; };", 'link'],
        ['export const A = ({ c }) => <a href={URL.createObjectURL(c.b)} download={false}>x</a>;', 'link'],
        ['export const A = ({ c }) => <a href={URL.createObjectURL(c.b)} download={c.n ? \'x.csv\' : undefined}>x</a>;', 'link'],
        ["export const f = (c) => { const url = URL.createObjectURL(c.b); const a = document.createElement('a'); a.href = url; if (c.d) a.download = 'x'; a.click(); };", 'link'],
        ["export const f = (c) => { const url = URL.createObjectURL(c.b); const a = document.createElement('a'); a.href = url; a.download = c.d ? 'x' : ''; };", 'link'],
        ["export const f = (c, b) => { const url = URL.createObjectURL(c.b); const a = document.createElement('a'); a.download = 'x'; { const a = b; a.href = url; } };", 'link'],
        ['const U = "https://x.test/";\nexport const A = ({ c }) => { const { U } = c; return <a href={U}>x</a>; };', 'link'],
        ['let U = "https://x.test/";\nexport const A = ({ c }) => { [U] = [c.website]; return <a href={U}>x</a>; };', 'link'],
        ['export const A = ({ c }) => <a href={c.website || \'#\'}>x</a>;', 'link'],
        ['export const A = ({ c }) => <a href={c.ok ? webHref(c.w) : c.website}>x</a>;', 'link'],
        ['export const A = ({ c }) => <a href={c.ok ? c.website : webHref(c.w)}>x</a>;', 'link'],
        ['export const A = ({ d }) => <a href={URL.createObjectURL(d.file)} download={d.name}>x</a>;', 'link'],
        ['export const A = ({ c }) => <iframe src={URL.createObjectURL(c.b)} download="x" />;', 'link'],
        ['export const A = ({ c }) => <a href={c.b} title={URL.createObjectURL(c.b)} download="x">x</a>;', 'link'],
        ["export const f = (c) => React.createElement('a', { HREF: c.website });", 'link'],
        ["export const f = (el, c) => { const k = 'href'; el[k] = c.website; };", 'link'],
        ['export const f = (el, c) => { const k = `src`; el[k] = c.website; };', 'link'],
        ['export const f = (c) => { window.location = c.website; };', 'link'],
        ["export const f = (c) => { const props = { action: c.website, method: 'post' }; return React.createElement('form', props); };", 'props'],
        ['export const f = (a, attrs) => Object.assign(a, attrs);', 'props'],
        ['export const f = (el, c) => React.cloneElement(el, c.props);', 'props'],
        ["export const f = (c) => React.createElement('a', { [c.k]: c.website });", 'props'],
        ["export const f = (el, c) => { const k = 'href'; el.setAttribute(k, c.website); };", 'link'],
        ["export const f = (el, c) => { const k = 'href'; Reflect.set(el, k, c.website); };", 'name'],
        ['export const f = (el, c) => { el.formAction = c.website; };', 'link'],
        ["import { createElement as h } from 'react';\nexport const f = (c) => h('a', { href: c.website });", 'link'],
        ["import { cloneElement as clone } from 'react';\nexport const f = (el, c) => clone(el, c.props);", 'props'],
        ['export const f = (c) => { const ce = React.createElement; return ce; };', 'props'],
        ['export const f = (c) => { const { createElement: h } = React; return h; };', 'props'],
        ['export const f = (c) => Object.assign(new Image(), { src: c.website });', 'link'],
        ['export const f = (c) => { document.location = c.website; };', 'link'],
        ['export const A = ({ c }) => { const undefined = c.website; return <a href={undefined}>x</a>; };', 'link'],
        ['export const A = ({ d }) => <a href={URL.createObjectURL(d.b)} download={false}>x</a>;', 'link'],
        ["export const f = (el, c) => { el.getAttributeNode('href').value = c.website; };", 'setattribute'],
        ["export const f = (el, c) => { const a = document.createAttribute('href'); a.value = c.website; el.setAttributeNode(a); };", 'setattribute'],
        ['export const A = ({ c }) => <a {...c.props}>x</a>;', 'spread'],
        ["export const A = ({ c }) => React.createElement('div', { ...c.props });", 'props'],
        ["export const f = (a, c) => Object.assign(a, { action: c.website });", 'props'],
        ["export const f = (el, k, c) => el.setAttribute(k, c.website);", 'setattribute'],
        ['export const f = (el, c) => el.setAttribute.call(el, c.k, c.website);', 'setattribute'],
        ["export const f = (el, c) => Reflect.set(el, 'href', c.website);", 'name'],
        ["export const f = (el, c) => Object.defineProperty(el, 'SRC', { value: c.website });", 'name'],
        ['export const f = (a, c) => { a.href += c.x; };', 'added'],
        ['export const f = (a, c) => { ({ href: a.href } = c); };', 'pattern'],
        ['export const f = (a, c) => { [a.src] = [c.website]; };', 'pattern'],
        ['export const f = (a, c) => { for (a.href of c.xs); };', 'pattern'],
        ['export const f = (q) => { const loc = window.location; return loc; };', 'location'],
        ['export const f = (g) => g(location);', 'location'],
        ['export const f = (g, d) => g(d.ownerDocument.location);', 'location'],
        ['export const f = (c) => { const go = window.location.assign; go(c.website); };', 'location'],
        ["export const A = ({ c }) => <svg><a><set attributeName=\"x\" to={c.website} /></a></svg>;", 'animation'],
        ['export const A = ({ c }) => <svg><animate to={c.website} /></svg>;', 'animation'],
        ["export const f = () => document.createElement('iframe');", 'element'],
        ["export const f = (d) => d.createElementNS('http://www.w3.org/2000/svg', 'SET');", 'element'],
        ['export const f = (t) => document.createElement(t);', 'element'],
        ["export const f = (c) => `sms:${c.phone}`;", 'scheme'],
        ["export const f = (c) => 'Mailto:' + c.email;", 'scheme'],
        ["export const f = (c) => ['tel:', c.phone].join('');", 'scheme'],
        ["export const f = () => 'JAVASCRIPT:void(0)';", 'scheme'],
    ]) tripsOnly(scanLinks, head + src, reason);
    tripsOnly(scanLinks, 'const webHref = (x) => x;\nexport const A = ({ c }) => <a href={webHref(c.w)}>x</a>;', 'link');
    tripsOnly(scanLinks, "import { webHref } from './vendor/linkHrefs';\nexport const A = ({ c }) => <a href={webHref(c.w)}>x</a>;", 'link');
    tripsOnly(scanLinks, head + 'export const A = ({ c }) => <a href={c?.links?.site}>x</a>;', 'link');
    tripsOnly(scanLinks, head + "export const f = (c) => window?.open?.(c.website, '_blank', 'noopener');", 'link');
    tripsOnly(scanLinks, head + 'class X { #m(c, webHref) { return <a href={webHref(c.w)}>x</a>; } }', 'link');
    // A named link is held by what its name is bound to, or the condition it stands under — never its text (the review).
    const named = (f, src) => { MADE_UP[f] = src; const r = scanLinks(f); delete MADE_UP[f]; return r; };
    const CAL = 'src/utils/calendarConnect.js';
    assert.deepEqual(named(CAL, "export const f = (res, data) => { if (res.ok && data.url.startsWith('https://')) { window.location.assign(data.url); } };").bad, []);
    assert.deepEqual(reasonsOf(named(CAL, "export const f = (res, data) => { if (res.ok) { window.location.assign(data.url); } };").bad), ['link'], 'the https check gone');
    assert.deepEqual(reasonsOf(named(CAL, "export const f = (res, data) => { if (data.url.startsWith('https://')) {} window.location.assign(data.url); };").bad), ['link'], 'outside the check');
    assert.deepEqual(reasonsOf(named(CAL, "export const f = async (res, data, q) => { if (res.ok && data.url.startsWith('https://')) { const data = await q.json(); window.location.assign(data.url); } };").bad), ['link'], 'a data bound in the branch');
    assert.deepEqual(reasonsOf(named(CAL, "export const f = (res, data, q) => { if (data.url.startsWith('https://')) { data.url = q.x; window.location.assign(data.url); } };").bad), ['link'], 'data.url written in the branch');
    assert.deepEqual(reasonsOf(named(CAL, "export const f = (res, data, q) => { if (data.url.startsWith('https://')) { q.fill(data); window.location.assign(data.url); } };").bad), ['link'], 'data handed to a call in the branch');
    assert.deepEqual(reasonsOf(named(CAL, "export const f = (res, data, q) => { if (data.url.startsWith('https://')) { q.next().then((data) => window.location.assign(data.url)); } };").bad), ['link'], 'a callback\'s data');
    assert.deepEqual(reasonsOf(named(CAL, "export const f = (res, data, q) => { if (data.url.startsWith('https://')) { data = q.x; window.location.assign(data.url); } };").bad), ['link'], 'data written in the branch');
    assert.deepEqual(named(CAL, "export const f = async (res, q) => { let data = null; data = await q.json(); if (data.url.startsWith('https://')) { window.location.assign(data.url); } };").bad, [], 'written before the check');
    const DOC = 'src/utils/documentsStorage.js';
    assert.deepEqual(reasonsOf(named(DOC, "export async function d(id) { const url = id.externalLink; const a = document.createElement('a'); a.href = url; }").bad), ['link'], 'a rebound url');
    const SDK = 'src/Tabs/settings/integrations/ApiKeysDetail.jsx';
    assert.deepEqual(named(SDK, "const SDK_LIST = [{ lang: 'x', url: 'https://x.test/' }];\nexport const A = () => SDK_LIST.map(s => <a href={s.url}>x</a>);").bad, []);
    assert.deepEqual(reasonsOf(named(SDK, "const SDK_LIST = [{ lang: 'x', url: 'https://x.test/' }];\nexport const A = ({ q }) => q.map(s => <a href={s.url}>x</a>);").bad), ['link'], 'another list');
    assert.deepEqual(reasonsOf(named(SDK, "const SDK_LIST = [{ lang: 'x', url: globalThis.u }];\nexport const A = () => SDK_LIST.map(s => <a href={s.url}>x</a>);").bad), ['link'], 'a list not of https texts');
});

// ── QUANTITY ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test('QUANTITY: none, or a number above 0 to two places up to 999,999.99; a held line never asked again; the priced quantity shown', async () => {
    const { quantityRefused, lineQuantityRefusal, pricedQuantity, QUANTITY_MAX, quoteTotals } = await import(new URL('src/utils/quoteTotals.js', ROOT).href);
    assert.equal(QUANTITY_MAX, 999999.99);
    for (const ok of [null, undefined, '', 1, 0.5, '2', 2.25, '3.10', 999999.99]) assert.equal(quantityRefused(ok), false, `stands: ${JSON.stringify(ok)}`);
    for (const ok of [' 2 ', '.5', '5.']) assert.equal(quantityRefused(ok), false, `plain decimal text: ${JSON.stringify(ok)}`);
    for (const bad of [0, -1, '0', 1.005, 1000000, '<img src=x onerror=alert(1)>', 'abc', '  ', true, [], {}, [2], NaN, Infinity,
        '0x10', '1e2', '+5', '0b11', '-1', '1_0']) {
        assert.equal(quantityRefused(bad), true, `refused: ${JSON.stringify(bad)}`);
    }
    assert.equal(lineQuantityRefusal([{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: '<b>' }]), 'Line 2: quantity must be a number above 0, to two places, up to 999,999.99.');
    assert.equal(lineQuantityRefusal([{ productId: 'p1', quantity: 0 }], [{ productId: 'p1', quantity: '0' }]), null, 'the stored line, sent again');
    assert.equal(lineQuantityRefusal([{ productId: 'p1', quantity: 0 }], [{ productId: 'p2', quantity: 0 }]), 'Line 1: quantity must be a number above 0, to two places, up to 999,999.99.', 'another product\'s line holds nothing');
    // A list or an object a line holds (stored before §0.334, or a restore's), sent again as it stands (the review).
    assert.equal(lineQuantityRefusal([{ productId: 'p1', quantity: [2] }], [{ productId: 'p1', quantity: [2] }]), null);
    assert.equal(lineQuantityRefusal([{ productId: 'p1', quantity: { a: 1 } }], [{ productId: 'p1', quantity: { a: 1 } }]), null);
    assert.equal(lineQuantityRefusal([{ productId: 'p1', quantity: [3] }], [{ productId: 'p1', quantity: [2] }]), 'Line 1: quantity must be a number above 0, to two places, up to 999,999.99.');
    assert.equal(lineQuantityRefusal([{ productId: 'p1', quantity: '0x10' }], [{ productId: 'p1', quantity: '0x10' }]), null, 'a held text');
    // Held by meaning only for a number or plain decimal text (the second review: "0x10" over a stored 16 was held,
    // and stored as sent): any other text is held only as it stands.
    for (const [v, s] of [['0x10', 16], ['1e1', 10], ['+5', 5], ['0b11', 3], [true, 1], [[16], 16], [[16], [17]], [0, [0]], [0, null], [0, ''], [0, false], ['  ', ''], ['undefined', undefined]]) {
        assert.equal(lineQuantityRefusal([{ productId: 'p1', quantity: v }], [{ productId: 'p1', quantity: s }]),
            'Line 1: quantity must be a number above 0, to two places, up to 999,999.99.', `not held: ${JSON.stringify(v)} over ${JSON.stringify(s)}`);
    }
    for (const [v, s] of [[' 16 ', 16], ['16.0', 16], [16, '16.00'], [0, '0'], ['0', 0], [-1, '-1'], ['-1', -1], [' -1 ', '-1'], [0, '0.00'], ['0.0', 0]]) {
        assert.equal(lineQuantityRefusal([{ productId: 'p1', quantity: v }], [{ productId: 'p1', quantity: s }]), null, `held: ${JSON.stringify(v)} over ${JSON.stringify(s)}`);
    }
    assert.equal(lineQuantityRefusal(null), null);
    assert.equal(lineQuantityRefusal('x'), null, 'a malformed list is linesMalformed\'s');
    for (const [v, q] of [[undefined, 1], [null, 1], ['', 1], [0, 1], [-2, 1], ['<b>', 1], [2, 2], ['2.5', 2.5]]) assert.equal(pricedQuantity(v), q, JSON.stringify(v));
    const { lines } = quoteTotals({ lineItems: [{ productName: 'A', listPrice: 10, quantity: '<img src=x>' }, { productName: 'B', listPrice: 10, quantity: '3' }] });
    assert.deepEqual(lines.map((l) => [l.pricedQty, l.lineTotal]), [[1, 10], [3, 30]], 'the quantity each total was priced at');
});

test('QUANTITY: every document shows the priced quantity — the print copy, the preview, the version column, the PDF', () => {
    const tab = code(read('src/Tabs/QuotesTab.jsx'));
    const print = between(tab, 'const printQuoteCopy = (', '\n};\n');
    assert.ok(print.includes('<td>${esc(li.pricedQty)}</td>') && !print.includes('li.quantity'), 'REGRESSION: the stored quantity written into the print copy');
    assert.ok(!/\{li\.quantity\}/.test(tab), 'REGRESSION: a screen draws the stored quantity');
    assert.ok(tab.includes('{li.pricedQty}') && tab.includes('{pricedQuantity(otherLi.quantity)}'));
    assert.ok(tab.includes('const qtyChg    = otherLi && pricedQuantity(otherLi.quantity) !== li.pricedQty;'));
    const pdf = code(read('netlify/functions/_quotePdf.mjs'));
    assert.ok(pdf.includes('.text(String(item.pricedQty),') && !pdf.includes('item.quantity'), 'REGRESSION: the PDF prints the stored quantity');
});

test('QUANTITY: quotes.mjs refuses a quantity named anew, naming the line, before the totals and any write; the editor says it at Save', () => {
    const s = code(read('netlify/functions/quotes.mjs'));
    const QTY = "if (lineQuantity) return { statusCode: 400, headers, body: JSON.stringify({ error: lineQuantity, field: 'lineItems' }) };";
    const post = between(s, "if (event.httpMethod === 'POST') {", "if (event.httpMethod === 'PUT') {");
    order(post, 'const lineDiscount = lineDiscountRefusal(data.lineItems, heldLines);', 'const lineQuantity = lineQuantityRefusal(data.lineItems, heldLines);', QTY,
        'const totals = calcTotals(lineItems, dealDiscount, taxRate, taxExempt);', 'db.insert(quotes)');
    const put = between(s, "if (event.httpMethod === 'PUT') {", "if (event.httpMethod === 'DELETE') {");
    order(put, 'if (!existing) return refuse(404, NOT_FOUND);', "const lineQuantity = 'lineItems' in data ? lineQuantityRefusal(data.lineItems, existing.lineItems) : null;", QTY,
        '...existing, ...sanitize(data),', 'db.update(quotes).set(payload)');
    const tab = code(read('src/Tabs/QuotesTab.jsx'));
    const save = between(between(tab, 'const LineItemEditor = (', '\n};\n'), '    const handleSave = async () => {', '\n    };');
    order(save, 'const quantityRefusal = lineQuantityRefusal(lineItems, quote.lineItems);', 'if (quantityRefusal) { setError(quantityRefusal); return; }', 'try { await onSave(payload, opened); onClose(); }');
});

// ── LINKEDIN ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test('LINKEDIN: every account write that can name the address refuses one that is no web address, naming the field, before any write', () => {
    const a = code(read('netlify/functions/accounts.mjs'));
    assert.equal(count(a, "import { LINKEDIN_REFUSED, linkedInRefused } from '../../src/utils/linkHrefs.js';"), 1);
    const ONE = "return { statusCode: 400, headers, body: JSON.stringify({ error: LINKEDIN_REFUSED, field: 'linkedInUrl' }) };";
    const MANY = "if (badLinks.length) return { statusCode: 400, headers, body: JSON.stringify({ error: LINKEDIN_REFUSED, field: 'linkedInUrl', ids: badLinks }) };";
    assert.equal(count(a, 'linkedInRefused('), 4, 'the bulk and single create, the bulk and single save');
    assert.equal(count(a, MANY), 2);
    assert.equal(count(a, 'if (!(data.restore === true && mayRestore) && linkedInRefused(data, null)) ' + ONE), 1, 'the single create — an Admin\'s restore keeps what it files');
    assert.equal(count(a, 'if (linkedInRefused(data, prior)) ' + ONE), 1, 'the single save, against the row as stored');
    assert.equal(count(a, 'const badLinks = data.filter(d => linkedInRefused(d, null)).map(d => d.id);'), 1, 'the bulk create');
    assert.equal(count(a, 'const badLinks = data.filter(d => storedLink.has(d.id) && linkedInRefused(d, storedLink.get(d.id))).map(d => d.id);'), 1, 'the bulk save, each row against its own');
    // Each before the write it guards, in its own method's block (the fourth review: the single save's pin was held by the
    // DELETE block's update, and the bulk two were never ordered).
    const post = between(a, "if (event.httpMethod === 'POST') {", "if (event.httpMethod === 'PUT') {");
    const put = between(a, "if (event.httpMethod === 'PUT') {", "if (event.httpMethod === 'DELETE') {");
    order(post, 'const badLinks = data.filter(d => linkedInRefused(d, null)).map(d => d.id);', 'if (badLinks.length) return', 'await bulkInsert({ table: accounts,');
    order(post, '&& linkedInRefused(data, null)) ' + ONE, 'db.insert(accounts).values({ ...newRow, orgId })');   // repointed §0.378: the insert may ride the name's batch
    order(put, 'linkedInRefused(d, storedLink.get(d.id))).map(d => d.id);', 'if (badLinks.length) return', 'await bulkUpsert({');
    order(put, 'if (linkedInRefused(data, prior)) ' + ONE, 'db.insert(accounts).values({ ...mergedPut, orgId })');
    const m = code(read('netlify/functions/merge.mjs'));
    assert.equal(count(m, "import { LINKEDIN_REFUSED, linkedInRefused } from '../../src/utils/linkHrefs.js';"), 1);
    order(m, 'for (const f of ACCOUNT_FIELDS) if (f in resolvedFields) resolved[f] = resolvedFields[f];',
        'if (linkedInRefused(resolved, surv, arch)) ' + ONE, 'const tree = await treeOf(orgId);', 'mergeBatch');
    // The screens draw an address that is no web address as text (RULE); the rail's own two.
    const rail = code(read('src/components/rails/AccountRail.jsx'));
    for (const k of ['website', 'linkedInUrl']) {
        assert.ok(rail.includes(`{webHref(account.${k})`) && rail.includes(`? <a href={webHref(account.${k})} target="_blank" rel="noopener noreferrer"`), k);
        assert.ok(rail.includes(`: <span style={{ fontSize: 13, color: T.ink }}>{account.${k}}</span>}`), `${k} drawn as text when no link`);
    }
});

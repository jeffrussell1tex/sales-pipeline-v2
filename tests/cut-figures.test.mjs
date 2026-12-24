// tests/cut-figures.test.mjs
//
// State §0.353 (Jeff, 14 Dec: "Fix the other figures in one batch") — a figure is read off the whole list, never the
// rows a panel cuts it to. Sales Manager's Stuck Deals tile counted the card's eight rows (§0.352); a sweep of src/ and
// netlify/functions/ found three more: Reports → Pipeline's "N open deals have risk flags" (never above 5), Reports →
// Activity's Coaching flag (it looked only at the 8 busiest reps, so the quietest — the ones it is for — were never
// flagged), and the Distribute Leads rail (its bars scaled to the 8 lightest-loaded reps, the heaviest left out unsaid).
// The batch's review found one more, on the server: a report delivery's "… N more rows in the app" counted the 200
// groups the engine handed it, never every group (CF4); and three bar scales that read their cut (each right only
// because its list is sorted by the value it scales) now read the whole list.
//
// THE GUARD: a parse of src/ and netlify/functions/ finds every list cut for display — a name bound to a cut
// (`.slice(0, n)` or `.slice(-n)`, with only map, filter, sort or reverse after it; either branch of a conditional; what a
// useMemo returns; a `let` assigned one; a list made from one by map, sort, reverse or slice) whose rows are drawn into
// markup — and every use of it that does not draw its rows or decide what to draw. Drawing: a map into markup (through
// a slice, filter or sort first too), the list handed to markup. Deciding: its length in a comparison, a `!`, a test or
// an `&&`'s left side; its first row; a hook's dependency. Anything else — a length or a total printed, put in a tile or
// stored in a name, a filter kept, a scale (`Math.max(...rows.map(...))`) — is a read, named in HELD with why it is the
// cut's own figure, or the guard fails; a held entry no longer made fails too. Each name is read by the binding that
// holds it where it is used: a block's or the module's own statements, a switch's cases, a function's parameters, a
// loop's head, a catch's parameter. A cut a server builds into an email or a post draws no markup and is not scanned:
// those are held by their own tests (CF4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { parse } from '@babel/parser';
import { buildSync, build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isoLocal } from '../src/utils/dateLocal.js';
import { runReport, groupsOf } from '../src/utils/reportQuery.js';
import { deliveryTable, deliveryText, deliveryHtmlTable, moreWords, MAX_DELIVERY_ROWS } from '../src/utils/reportDelivery.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const filesUnder = (dir) => readdirSync(new URL(dir, ROOT), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesUnder(`${dir}/${e.name}`) : /\.(jsx?|mjs)$/.test(e.name) ? [`${dir}/${e.name}`] : []);

const SKIP = new Set(['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments']);
const walk = (node, visit, anc = []) => {
    if (!node || typeof node.type !== 'string') return;
    visit(node, anc);
    const here = [...anc, node];
    for (const k of Object.keys(node)) {
        if (SKIP.has(k)) continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach((c) => walk(c, visit, here));
        else if (v && typeof v.type === 'string') walk(v, visit, here);
    }
};
const isCall = (e) => !!e && (e.type === 'CallExpression' || e.type === 'OptionalCallExpression');
const isMember = (e) => !!e && (e.type === 'MemberExpression' || e.type === 'OptionalMemberExpression');
const methodOf = (call) => (isCall(call) && isMember(call.callee) && !call.callee.computed ? call.callee.property.name : null);
const FUNCS = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration', 'ObjectMethod', 'ClassMethod', 'ClassPrivateMethod']);
const AFTER_CUT = new Set(['map', 'filter', 'sort', 'reverse', 'toSorted', 'toReversed']);
const DERIVES = new Set(['map', 'sort', 'reverse', 'slice', 'toSorted', 'toReversed']);   // a list made from a cut, row for row (a filter keeps a figure's choice)
const DRAWS_THROUGH = new Set(['slice', 'filter', 'sort', 'reverse', 'toSorted', 'toReversed']);
// After a map that draws, a read of what it drew is a figure: its count, a total, a search.
const FIGURE_AFTER = new Set(['length', 'reduce', 'reduceRight', 'filter', 'find', 'findIndex', 'some', 'every', 'indexOf', 'includes', 'at']);
const isHook = (callee, name) => (callee?.type === 'Identifier' && name.test(callee.name)) || (isMember(callee) && !callee.computed && callee.object.type === 'Identifier' && callee.object.name === 'React' && name.test(callee.property.name));
// The expressions a function returns (its own, not a nested function's).
const returnsOf = (fn) => {
    if (fn.body.type !== 'BlockStatement') return [fn.body];
    const rets = [];
    walk(fn.body, (n, anc) => { if (n.type === 'ReturnStatement' && !anc.slice(1).some((a) => FUNCS.has(a.type))) rets.push(n.argument); });
    return rets;
};
const isSliceCut = (call) => {
    if (methodOf(call) !== 'slice') return false;
    const a = call.arguments;
    // The first n (never `slice(0, -1)`, all but the last), or the last n.
    return (a.length === 2 && a[0].type === 'NumericLiteral' && a[0].value === 0 && !(a[1].type === 'UnaryExpression' && a[1].operator === '-'))
        || (a.length === 1 && a[0].type === 'UnaryExpression' && a[0].operator === '-' && a[0].argument.type === 'NumericLiteral');
};
export const isCut = (e) => {
    if (!e) return false;
    if (e.type === 'ConditionalExpression') return isCut(e.consequent) || isCut(e.alternate);
    if (e.type === 'LogicalExpression') return isCut(e.left) || isCut(e.right);
    if (isCall(e) && isHook(e.callee, /^useMemo$/) && FUNCS.has(e.arguments[0]?.type)) return returnsOf(e.arguments[0]).some(isCut);
    if (isCall(e) && FUNCS.has(e.callee.type)) return returnsOf(e.callee).some(isCut);   // an IIFE
    if (e.type === 'ArrayExpression' && e.elements.length === 1 && e.elements[0]?.type === 'SpreadElement') return isCut(e.elements[0].argument);
    for (let n = e; methodOf(n); n = n.callee.object) {
        if (isSliceCut(n)) return true;
        if (!AFTER_CUT.has(methodOf(n))) return false;
    }
    return false;
};
// The identifier a chain of DERIVES calls starts from, else null.
const derivedFrom = (e, through = DERIVES) => {
    let n = e;
    for (;;) {
        if (through.has(methodOf(n))) n = n.callee.object;
        else if (n?.type === 'ArrayExpression' && n.elements.length === 1 && n.elements[0]?.type === 'SpreadElement') n = n.elements[0].argument;
        else if (isCall(n) && isMember(n.callee) && n.callee.object.type === 'Identifier' && n.callee.object.name === 'Array' && n.callee.property.name === 'from' && n.arguments.length === 1) n = n.arguments[0];
        else break;
    }
    return n !== e && n?.type === 'Identifier' ? n : null;
};
const LINKS = new Set([...DERIVES, 'filter']);   // a list drawn in a cut's place: its rows are the cut's
const namesOf = (p) => !p ? [] : p.type === 'Identifier' ? [p.name]
    : p.type === 'ObjectPattern' ? p.properties.flatMap((q) => namesOf(q.type === 'RestElement' ? q.argument : q.value))
    : p.type === 'ArrayPattern' ? p.elements.flatMap(namesOf)
    : p.type === 'AssignmentPattern' ? namesOf(p.left) : p.type === 'RestElement' ? namesOf(p.argument) : [];
const declsIn = (stmts) => stmts.flatMap((st) => {
    const d = st.type === 'ExportNamedDeclaration' ? st.declaration : st;
    if (!d) return [];
    if (d.type === 'VariableDeclaration') return d.declarations.flatMap((x) => namesOf(x.id).map((name) => ({ name, node: x.id.type === 'Identifier' ? x : 'pattern' })));
    if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) return [{ name: d.id.name, node: d }];
    return [];
});
// What binds `name` where `anc` reaches: its declarator, or a word for a binding that holds no cut.
const bindingOf = (name, anc) => {
    for (let i = anc.length - 1; i >= 0; i--) {
        const s = anc[i];
        let found = null;
        if (s.type === 'Program' || s.type === 'BlockStatement' || s.type === 'StaticBlock') found = declsIn(s.body).find((d) => d.name === name);
        else if (s.type === 'SwitchStatement') found = declsIn(s.cases.flatMap((c) => c.consequent)).find((d) => d.name === name);
        else if (FUNCS.has(s.type)) {
            if (s.params.some((p) => namesOf(p).includes(name))) return 'param';
            if (s.type === 'FunctionExpression' && s.id?.name === name) return 'function';
        } else if (s.type === 'ForStatement' && s.init?.type === 'VariableDeclaration') found = declsIn([s.init]).find((d) => d.name === name);
        else if ((s.type === 'ForOfStatement' || s.type === 'ForInStatement') && s.left.type === 'VariableDeclaration') found = declsIn([s.left]).find((d) => d.name === name);
        else if (s.type === 'CatchClause' && namesOf(s.param).includes(name)) return 'catch';
        if (found) return found.node;
    }
    return null;
};
const isReference = (n, p) => !(
    (isMember(p) && p.property === n && !p.computed)
    || ((p.type === 'ObjectProperty' || p.type === 'ObjectMethod' || p.type === 'ClassMethod' || p.type === 'ClassProperty') && p.key === n && !p.computed && !(p.shorthand && p.value === n))
    || (p.type === 'VariableDeclarator' && p.id === n)
    || (FUNCS.has(p.type) && (p.params.includes(n) || p.id === n))
    || ['ImportSpecifier', 'ImportDefaultSpecifier', 'ImportNamespaceSpecifier', 'ExportSpecifier', 'LabeledStatement', 'BreakStatement', 'ContinueStatement', 'ClassDeclaration', 'CatchClause'].includes(p.type));
const inMarkup = (anc, upTo) => {
    for (let i = upTo; i >= 0; i--) {
        if (anc[i].type === 'JSXExpressionContainer') return true;
        if (FUNCS.has(anc[i].type)) return false;
    }
    return false;
};
const hasJsx = (node) => { let yes = false; walk(node, (n) => { if (n.type === 'JSXElement' || n.type === 'JSXFragment') yes = true; }); return yes; };
const COMPARE = new Set(['===', '!==', '==', '!=', '>', '<', '>=', '<=']);
const HOOKS = /^use(?:Memo|Effect|Callback|LayoutEffect)$/;
// How a use of a cut reads it: 'draw', 'decide', 'derive' (the start of a list made from it, row for row) or 'read'.
const useOf = (n, anc) => {
    const p = anc[anc.length - 1];
    if (isMember(p) && p.object === n) {
        if (p.computed) return p.property.type === 'NumericLiteral' && p.property.value === 0 ? 'decide' : 'read';
        if (p.property.name === 'length') {
            let cur = p, i = anc.length - 2;
            while (i >= 0 && anc[i].type === 'BinaryExpression' && ['+', '-', '*', '/'].includes(anc[i].operator)) { cur = anc[i]; i--; }
            const q = anc[i];
            if (q?.type === 'BinaryExpression' && COMPARE.has(q.operator)) return 'decide';
            if (q?.type === 'LogicalExpression' && q.operator === '&&' && q.left === cur) return 'decide';
            // A test: through any logical to an if's, a loop's or a conditional's test, or a `!`.
            while (i >= 0 && anc[i].type === 'LogicalExpression') { cur = anc[i]; i--; }
            const t = anc[i];
            if (t?.type === 'UnaryExpression' && t.operator === '!') return 'decide';
            if (['ConditionalExpression', 'IfStatement', 'WhileStatement', 'DoWhileStatement', 'ForStatement'].includes(t?.type) && t.test === cur) return 'decide';
            return 'read';
        }
        // A chain of calls off the cut: drawn when a map in it draws markup (or the chain sits in markup); a list made from
        // it when every call derives and the chain is a declaration's value; else a read.
        let i = anc.length - 1, onlyDerives = true;
        for (;;) {
            const member = anc[i], call = anc[i - 1];
            if (!isMember(member) || !isCall(call) || call.callee !== member) return 'read';
            const m = member.property.name;
            if (m === 'map' && (hasJsx(call.arguments[0]) || inMarkup(anc, i - 2))) {
                const up = anc[i - 2];
                const figured = (isMember(up) && up.object === call && (up.computed || FIGURE_AFTER.has(up.property.name))) || up?.type === 'SpreadElement';
                return figured ? 'read' : 'draw';
            }
            if (!DRAWS_THROUGH.has(m) && m !== 'map') return 'read';
            if (!DERIVES.has(m)) onlyDerives = false;
            const up = anc[i - 2];
            if (isMember(up) && up.object === call && !up.computed && (DRAWS_THROUGH.has(up.property.name) || up.property.name === 'map')) { i -= 2; continue; }
            return onlyDerives && up?.type === 'VariableDeclarator' && up.init === call ? 'derive' : 'read';
        }
    }
    if (p.type === 'JSXExpressionContainer') return 'draw';
    const g = anc[anc.length - 2];
    // A copy of it as a declaration's value — `[...c]`, `Array.from(c)` — is a list made from it, row for row.
    const copyOf = p.type === 'SpreadElement' && g?.type === 'ArrayExpression' && g.elements.length === 1 ? g
        : isCall(p) && p.arguments.length === 1 && p.arguments[0] === n && isMember(p.callee) && p.callee.object.type === 'Identifier' && p.callee.object.name === 'Array' && p.callee.property.name === 'from' ? p : null;
    if (copyOf) { const d = anc[anc.indexOf(copyOf) - 1]; if (d?.type === 'VariableDeclarator' && d.init === copyOf) return 'derive'; }
    if (p.type === 'ArrayExpression' && isCall(g) && g.arguments[1] === p && isHook(g.callee, HOOKS)) return 'decide';
    return 'read';
};
// Every read of a list cut for display, by its line.
export const cutReads = (src) => {
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    const lines = src.split('\n');
    const cutOf = new Map();   // a cut's declarator -> the declarator of the cut it was made from (itself when cut)
    const decls = [];
    walk(ast, (n, anc) => {
        if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier') { decls.push([n, anc]); if (isCut(n.init)) cutOf.set(n, n); }
        if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier' && isCut(n.right)) { const b = bindingOf(n.left.name, anc); if (b && typeof b === 'object') cutOf.set(b, b); }
    });
    for (let grew = true; grew;) {
        grew = false;
        for (const [d, anc] of decls) {
            const from = derivedFrom(d.init);
            const b = from && bindingOf(from.name, [...anc, d]);
            if (b && b !== d && cutOf.has(b) && cutOf.get(d) !== cutOf.get(b)) { cutOf.set(d, cutOf.get(b)); grew = true; }   // a cut of a cut is the cut
        }
    }
    // A list drawn in a cut's place — a filter of it too — draws the cut's rows; its own uses are not the cut's.
    const drawsFor = new Map();
    for (const [d, anc] of decls) {
        if (cutOf.has(d)) continue;
        const from = derivedFrom(d.init, LINKS);
        const b = from && bindingOf(from.name, [...anc, d]);
        if (b && cutOf.has(b)) drawsFor.set(d, cutOf.get(b));
    }
    if (!cutOf.size) return [];
    const uses = [], drawn = new Set(), seen = new Set();
    walk(ast, (n, anc) => {
        if (n.type !== 'Identifier' || !anc.length || !isReference(n, anc[anc.length - 1]) || seen.has(n.start)) return;
        const b = bindingOf(n.name, anc);
        if (drawsFor.has(b)) { if (useOf(n, anc) === 'draw') drawn.add(drawsFor.get(b)); return; }
        if (!cutOf.has(b)) return;
        seen.add(n.start);
        // The cut's own making — `s = s.slice(0, n)`, its target and its source — is no use of it.
        if (anc.some((a) => a.type === 'AssignmentExpression' && a.left.type === 'Identifier' && a.left.name === n.name && isCut(a.right))) return;
        const kind = useOf(n, anc), p = anc[anc.length - 1];
        if (kind === 'draw') drawn.add(cutOf.get(b));
        uses.push({ root: cutOf.get(b), kind, line: n.loc.start.line, text: isMember(p) && p.object === n && !p.computed ? `${n.name}.${p.property.name}` : n.name });
    });
    return uses.filter((u) => u.kind === 'read' && drawn.has(u.root)).map(({ line, text }) => ({ line, text, src: lines[line - 1].trim() })).sort((a, b) => a.line - b.line);
};

// Each read of a cut for display, by file, the read and a piece of its line — with why it is the cut's own figure.
const HELD = [
    ['src/Tabs/SalesManagerTab.jsx', 'stuckDeals.length', '· the ${stuckDeals.length} longest shown', 'says how many rows the card draws, beside the count of all (§0.352)'],
    ['src/Tabs/ReportsTab.jsx', 'riskDeals.length', '· the ${riskDeals.length} most at risk shown', 'says how many rows the panel draws, beside the count of all'],
    ['src/Tabs/ReportsTab.jsx', 'heatRows.length', '· the ${heatRows.length} busiest of ${heatRowsAll.length} reps shown', 'says how many rows the grid draws, beside the count of all'],
    ['src/Tabs/LeadsTab.jsx', 'loadByRep.length', 'The {loadByRep.length} lightest-loaded of {loadAll.length} reps shown', 'says how many rows the rail draws, beside the count of all'],
    ['src/Tabs/LeadsTab.jsx', 'loadByRep.length', 'const loadHeld = loadAll.length - loadByRep.length;', 'the reps the rail leaves out: every rep less the rows drawn'],
    ['src/components/documents/atoms.jsx', 'shown.length', 'const extra = links.length - shown.length;', 'the "+N" chip: every link less the chips drawn'],
    ['src/Tabs/DispatchTab.jsx', 'finished', 'const drawn = new Set([...earlier, ...today, ...upcoming, ...finished]', 'the jobs a technician\'s page draws: one past the last five is not among them, and its words are said above (§0.445)'],
    ['src/Tabs/DispatchTab.jsx', 'candidates.some', 'did not reach the shortlist', 'asks whether the preferred technician is on the shortlist drawn — the cut is what it is about'],
    ['src/Tabs/ReportsTab.jsx', 'actRows.length', '<CutNote shown={actRows.length} all={actRowsAll.length}', 'says how many rows the activity mix draws, beside the count of all'],
    ['src/Tabs/ReportsTab.jsx', 'lossReasons.length', '<CutNote shown={lossReasons.length} all={lossReasonsAll.length}', 'says how many rows Why we lost draws, beside the count of all'],
    ['src/Tabs/ReportsTab.jsx', 'lostTo.length', '<CutNote shown={lostTo.length} all={lostToAll.length}', 'says how many names Who we lost to draws, beside the count of all'],
    ['src/Tabs/ReportsTab.jsx', 'industryRows.length', '<CutNote shown={industryRows.length} all={industryRowsAll.length}', 'says how many rows the industry mix draws, beside the count of all'],
    ['src/Tabs/ReportsTab.jsx', 'topOpenByARR.map', 'const maxArr3 = Math.max(...topOpenByARR.map(', 'the coverage matrix draws the 9 largest open deals and scales them among themselves (largest first: the whole list\'s largest too)'],
    ['src/Tabs/ReportsTab.jsx', 'oppActs.map', 'const maxAct3 = Math.max(...oppActs.map(', 'the coverage matrix\'s activity bars, scaled among the 9 deals it draws'],
];

// The verdict over what the walk found: each read not held, and each held entry no longer found.
const judged = (found, held) => ({
    unheld: found.filter((r) => !held.some(([f, t, piece]) => f === r.file && t === r.text && r.src.includes(piece))).map((r) => `${r.file}:${r.line} ${r.text} — ${r.src.slice(0, 140)}`),
    gone: held.filter(([f, t, piece]) => !found.some((r) => r.file === f && r.text === t && r.src.includes(piece))).map(([f, t]) => `${f} ${t}`),
});

test('THE GUARD — nothing is read off a list cut for display but its rows drawn, what decides them, and the reads HELD names (§0.353)', () => {
    const files = [...filesUnder('src'), ...filesUnder('netlify/functions')];
    assert.ok(files.length > 300, `the walk reads the app: ${files.length} files`);
    const found = files.flatMap((f) => cutReads(read(f)).map((r) => ({ ...r, file: f })));
    const { unheld, gone } = judged(found, HELD);
    assert.deepEqual(unheld, [], 'a figure read off the rows a panel cuts its list to under-reads once the list is longer — read the whole list (keep it as `…All`), cut only the rows drawn; or name the read in HELD with why it is the cut\'s own');
    assert.deepEqual(gone, [], 'a held read no longer made — take it out of HELD');
    // Its teeth: a read not held is named, and so is a held entry nothing makes.
    const r = { file: 'src/x.jsx', line: 3, text: 'rows.length', src: '<b>{rows.length}</b>' };
    assert.deepEqual(judged([r], []), { unheld: ['src/x.jsx:3 rows.length — <b>{rows.length}</b>'], gone: [] });
    assert.deepEqual(judged([], [['src/x.jsx', 'rows.length', '{rows.length}', 'why']]), { unheld: [], gone: ['src/x.jsx rows.length'] });
    assert.deepEqual(judged([r], [['src/x.jsx', 'rows.length', '{rows.length}', 'why']]), { unheld: [], gone: [] });
});

const DRAW = ' const el = <ul>{s.map((r) => <li key={r.id}/>)}</ul>;';
const hits = (src) => cutReads(src).map((r) => r.text);
test('the guard finds each shape the four were in, and each a cut can be written in', () => {
    // As they were: the tile's count (an object's value), a header's template, the Coaching flag's filter, the rail's scale.
    assert.deepEqual(hits('const s = all.slice(0, 8); const t = { value: s.length };' + DRAW), ['s.length'], 'the §0.352 tile');
    assert.deepEqual(hits('const s = all.slice(0, 5); const x = <SecHdr sub={`${s.length} open deals`}/>;' + DRAW), ['s.length']);
    assert.deepEqual(hits('const s = all.slice(0, 8); const low = s.filter((r) => r.z >= 5); const x = <b>{low.map((r) => r.rep).join(", ")}</b>;' + DRAW), ['s.filter'], 'the Coaching flag');
    assert.deepEqual(hits('const s = all.slice(0, 8); const max = Math.max(...s.map((r) => r.count), 1);' + DRAW), ['s.map'], 'the rail\'s scale');
    // Printed in each way.
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <Tile value={s.length}/>;' + DRAW), ['s.length'], 'an attribute');
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <b>{s.length} rows</b>;' + DRAW), ['s.length'], 'a child');
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <b>{fmt(s.reduce((t, r) => t + r.n, 0))}</b>;' + DRAW), ['s.reduce']);
    assert.deepEqual(hits('const s = all.slice(0, 8); const n = s.length; const x = <b>{n}</b>;' + DRAW), ['s.length'], 'stored in a name first');
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <b>{s.length || "none"}</b>;' + DRAW), ['s.length'], 'an || prints its left side');
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <b>{s.length + 1}</b>;' + DRAW), ['s.length'], 'through arithmetic');
    // A cut, each way it is written.
    assert.deepEqual(hits('const s = open ? all : all.slice(0, 8); const x = <b>{s.length}</b>;' + DRAW), ['s.length'], 'a conditional');
    assert.deepEqual(hits('const s = useMemo(() => { if (!all) return []; return all.filter(f).slice(0, 5); }, [all]); const x = <b>{s.length}</b>;' + DRAW), ['s.length'], 'a useMemo');
    assert.deepEqual(hits('const s = done.slice(-5).reverse(); const x = <b>{s.length}</b>;' + DRAW), ['s.length'], 'the last n');
    assert.deepEqual(hits('const s = all?.slice(0, 5); const x = <b>{s.length}</b>;' + DRAW), ['s.length'], 'an optional call');
    assert.deepEqual(hits('let s = all; s = s.slice(0, 5); const x = <b>{s.length}</b>;' + DRAW), ['s.length'], 'a let assigned a cut');
    assert.deepEqual(hits('const c = all.slice(0, 9); const s = c.map((o) => ({ ...o })); const m = Math.max(...s.map((r) => r.n), 1);' + DRAW), ['s.map'], 'a list made from a cut, drawn');
    assert.deepEqual(hits('const c = all.slice(0, 9); const s = c.map((o) => ({ ...o })); const m = Math.max(...c.map((r) => r.n), 1);' + DRAW), ['c.map'], 'a cut whose made list is drawn');
    // The second review's (none in the app when found): a figure after a map in markup; a cut drawn through another name;
    // a cut written as an IIFE, React.useMemo or a spread.
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <Bar w={v / Math.max(...s.map((r) => r.n))}/>;' + DRAW), ['s.map'], 'a scale inline in markup');
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <b>{s.map((r) => r.n).reduce((a, b) => a + b, 0)}</b>;' + DRAW), ['s.map'], 'a total after a map');
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <b>{s.map((r) => <i/>).length}</b>;' + DRAW), ['s.map'], 'a count after a map');
    const c9 = 'const c = all.slice(0, 9); const x = <b>{c.length}</b>; ';
    for (const [drawnBy, what] of [
        ['const s = c.slice(0, 3); const el = <ul>{s.map((r) => <li/>)}</ul>;', 'a cut of the cut'],
        ['const s = [...c]; const el = <ul>{s.map((r) => <li/>)}</ul>;', 'a spread of it'],
        ['const s = Array.from(c); const el = <ul>{s.map((r) => <li/>)}</ul>;', 'Array.from'],
        ['const s = c.toSorted(f); const el = <ul>{s.map((r) => <li/>)}</ul>;', 'toSorted'],
    ]) assert.deepEqual(hits(c9 + drawnBy), ['c.length'], 'drawn through ' + what);
    assert.deepEqual(hits(c9 + 'const s = c.filter(g); const el = <ul>{s.map((r) => <li/>)}</ul>;'), ['c.length', 'c.filter'], 'drawn through a filter of it — and the filter is a read');
    assert.deepEqual(hits('const s = (() => all.slice(0, 8))(); const x = <b>{s.length}</b>;' + DRAW), ['s.length'], 'an IIFE');
    assert.deepEqual(hits('const s = React.useMemo(() => all.slice(0, 8), [all]); const x = <b>{s.length}</b>;' + DRAW), ['s.length'], 'React.useMemo');
    assert.deepEqual(hits('const s = [...all.slice(0, 8)]; const x = <b>{s.length}</b>;' + DRAW), ['s.length'], 'a spread of a cut');
});

test('the guard leaves alone what draws, what decides, a cut never drawn, and a name bound elsewhere', () => {
    // Drawing and deciding.
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <div>{s.length === 0 ? <i/> : s.map((r, i) => <p key={i} style={{ b: i < s.length - 1 ? 1 : 0 }}/>)}</div>;'), []);
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <div>{!s.length && <i/>}{s.length > 0 && <List rows={s}/>}{s.length ? 1 : 0}</div>;'), []);
    assert.deepEqual(hits('const s = all.slice(0, 8); const top = s[0]; const m = useMemo(() => 1, [s]); const x = <div>{s.slice(0, 3).map((r) => <p/>)}{s.filter(f).map((r) => <p/>)}</div>;'), []);
    assert.deepEqual(hits('const s = all.slice(0, 8); const x = <b>{s.map((r) => r.name).join(", ")}</b>;'), [], 'a map read into markup draws its rows');
    assert.deepEqual(hits('const s = all.slice(0, 8); while (s.length) f(); if (s.length || ok) g(); do {} while (!s.length && x); const y = s.length * 2 > n; const m = React.useMemo(() => 1, [s]);' + DRAW), [], 'a test through a logical, a loop\'s test, a scaled comparison, React\'s hook');
    assert.deepEqual(hits('const s = stages.slice(0, -1); const x = <b>{s.length}</b>;' + DRAW), [], 'all but the last is no cut for display');
    // A cut never drawn into markup: a string's, a server's.
    assert.deepEqual(hits('const d = iso.slice(0, 10); const n = d.length + 1; const t = `${d.length}`;'), []);
    assert.deepEqual(hits('function t(rows) { const body = rows.slice(0, 25); return { more: rows.length - body.length }; }'), [], 'a server table: held by its own test (CF4)');
    // Not a cut: an uncut list, a cut from 1, a filter of a cut kept under its own name (the filter is the read).
    assert.deepEqual(hits('const s = all.filter(Boolean); const x = <b>{s.length}</b>;' + DRAW), []);
    assert.deepEqual(hits('const s = all.slice(1, 8); const x = <b>{s.length}</b>;' + DRAW), []);
    // A name bound elsewhere: another function's, a parameter, a loop's head, a catch's, a destructured or defaulted
    // parameter, a method's, a switch case's.
    const outer = 'const s = all.slice(0, 8);' + DRAW;
    for (const [inner, what] of [
        ['function b() { const s = all; return <b>{s.length}</b>; }', 'another function\'s own'],
        ['function b(s) { return <b>{s.length}</b>; }', 'a parameter'],
        ['for (const s of lists) { const x = <b>{s.length}</b>; }', 'a for-of head'],
        ['try { f(); } catch (s) { const x = <b>{s.length}</b>; }', 'a catch'],
        ['const b = ({ s }) => <b>{s.length}</b>;', 'a destructured parameter'],
        ['const b = (s = []) => <b>{s.length}</b>;', 'a defaulted parameter'],
        ['const o = { m(s) { return <b>{s.length}</b>; } };', 'a method\'s parameter'],
        ['switch (k) { case 1: { break; } default: const s = all; const x = <b>{s.length}</b>; }', 'a switch case\'s'],
    ]) assert.deepEqual(hits(`${outer} ${inner}`), [], what);
});

// ── Rendered ─────────────────────────────────────────────────────────────────

const require = createRequire(import.meta.url);
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
let builtCache = null;
const built = () => {
    if (builtCache) return builtCache;
    const out = buildSync({ stdin: { contents: "export { default as ReportsTab, RISK_SHOWN, RHYTHM_SHOWN, ACT_TYPES_SHOWN, LOSS_REASONS_SHOWN, INDUSTRIES_SHOWN } from './src/Tabs/ReportsTab.jsx'; export { DistributePanel, LOAD_SHOWN } from './src/Tabs/LeadsTab.jsx'; export { AppProvider } from './src/AppContext.jsx';", resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return (builtCache = m.exports);
};
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const ORG = 'org_cut_a';
const reportsCtx = ({ users = [], deals = [], activities = [] }) => ({
    settings: { users, fiscalYearStart: '' }, opportunities: deals, visibleAllPipelines: deals, accounts: [], contacts: [], tasks: [], activities, leads: [],
    currentUser: 'Ada Admin', userRole: 'Admin', getQuarter: () => 'Q4', getQuarterLabel: () => 'Q4', getStageColor: () => '#000', exportToCSV: () => {},
    isRepVisible: () => true, visibleAccounts: [], visibleContacts: [], visibleTasks: [], isMobile: false, setViewingAccount: () => {}, showConfirm: () => {},
    myProfileHere: null, loads: {}, setViewingRep: () => {}, activeOrgId: ORG, settingsOrgId: ORG,
});
const drawReports = (subTab, ctx) => {
    const { ReportsTab, AppProvider } = built();
    const was = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => (k === 'tab:reports:subTab' ? subTab : null), setItem: () => {}, removeItem: () => {} };
    try { return textOf(renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(ReportsTab)))); }
    finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
};
const REP = { id: 'usr_cut_rae', name: 'Rae Rep', userType: 'User', role: 'User' };
// An open deal whose close date has passed: one high flag, so the order is by ARR, largest first.
const lapsed = (i, arr) => ({ id: `opp_cut_${i}`, orgId: ORG, ownerId: REP.id, salesRep: REP.name, opportunityName: `Lapsed ${String(i).padStart(2, '0')}`,
    account: 'Acme', stage: 'Proposal', arr, forecastedCloseDate: '2020-01-01', nextSteps: 'Call', pipelineId: 'p1' });

test('CF1 Reports → Pipeline, Deals at risk: the header counts every flagged deal, the panel draws the RISK_SHOWN (5) most at risk and says so — RENDERED', () => {
    assert.equal(built().RISK_SHOWN, 5);
    const deals = Array.from({ length: 9 }, (_, i) => lapsed(i + 1, (i + 1) * 1000));   // Lapsed 09 the largest
    const t = drawReports('pipeline', reportsCtx({ users: [REP], deals }));
    const panel = t.slice(t.indexOf('Deals at risk'));
    assert.ok(panel.startsWith('Deals at risk 9 open deals have risk flags · the 5 most at risk shown '), `REGRESSION (§0.353): the header counted its five rows — ${panel.slice(0, 90)}`);
    for (const i of [9, 8, 7, 6, 5]) assert.ok(panel.includes(`Lapsed 0${i} `), `the five most at risk drawn: Lapsed 0${i}`);
    for (const i of [4, 3, 2, 1]) assert.ok(!panel.includes(`Lapsed 0${i} `), `not drawn: Lapsed 0${i}`);
    assert.ok(panel.includes('Lapsed 09 ') && panel.indexOf('Lapsed 09 ') < panel.indexOf('Lapsed 05 '), 'most at risk first');
    const one = drawReports('pipeline', reportsCtx({ users: [REP], deals: [lapsed(1, 1000)] }));
    assert.ok(one.includes('Deals at risk 1 open deal has risk flags Lapsed 01 '), 'one flagged deal: its own words, nothing said of a cut');
});

// Reps for the rhythm grid: eight busy (a log every weekday of the last 14 days), two quiet (none).
const day = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return d; };
const weekdays = Array.from({ length: 14 }, (_, back) => day(back)).filter((d) => d.getDay() !== 0 && d.getDay() !== 6).map(isoLocal);
const rhythm = (busy, quiet) => {
    const users = [...busy, ...quiet].map((name, i) => ({ id: `usr_cut_r${i}`, name, userType: 'User', role: 'User' }));
    const activities = busy.flatMap((name, i) => weekdays.flatMap((d) => Array.from({ length: i + 1 }, (_, k) => ({ id: `act_${name}_${d}_${k}`, orgId: ORG, ownerId: `usr_cut_r${i}`, author: name, date: d, type: 'Call' }))));
    return reportsCtx({ users, activities });
};
const BUSY = ['Bea', 'Bo', 'Bram', 'Bree', 'Brit', 'Bud', 'Byrd', 'Bix'].map((n) => n + ' Busy');

test('CF2 Reports → Activity, Team activity rhythm: the Coaching flag reads every rep in scope — the quietest, cut from the grid, flagged — and the grid says it draws the RHYTHM_SHOWN (8) busiest — RENDERED', () => {
    assert.equal(built().RHYTHM_SHOWN, 8);
    const t = drawReports('activity', rhythm(BUSY, ['Quinn Quiet', 'Quill Quiet']));
    const grid = t.slice(t.indexOf('Team activity rhythm'));
    assert.ok(grid.startsWith('Team activity rhythm Daily activity density by rep, last 14 days · the 8 busiest of 10 reps shown '), `the grid says what it holds back — ${grid.slice(0, 110)}`);
    assert.match(grid, /Coaching flag: Quill Quiet, Quinn Quiet have 5 or more zero-activity weekdays out of the last 10\./,
        'REGRESSION (§0.353): the flag read only the 8 busiest rows, so the two reps with nothing logged — cut from the grid — were never flagged');
    const rows = grid.slice(0, grid.indexOf('Coaching flag'));
    for (const n of BUSY) assert.ok(rows.includes(` ${n} `), `drawn: ${n}`);
    for (const n of ['Quinn Quiet', 'Quill Quiet']) assert.ok(!rows.includes(n), `cut from the grid: ${n}`);
    const few = drawReports('activity', rhythm(BUSY.slice(0, 3), ['Quinn Quiet']));
    assert.ok(few.includes('Daily activity density by rep, last 14 days Less'), 'four reps: nothing said of a cut');
    assert.match(few, /Coaching flag: Quinn Quiet has 5 or more/);
});

test('CF3 Leads → Distribute Leads: the bars are scaled to every rep\'s load, the rail draws the LOAD_SHOWN (8) lightest-loaded and says how many of how many — RENDERED', () => {
    const { DistributePanel, LOAD_SHOWN } = built();
    assert.equal(LOAD_SHOWN, 8);
    const loads = [0, 1, 1, 2, 2, 3, 3, 4, 20, 25];
    const reps = loads.map((_, i) => ({ id: `usr_cut_l${i}`, name: `Rep ${String.fromCharCode(65 + i)}` }));
    // Each lead its org's, and the panel the org's (since §0.366 a rep's load is the leads they own in the org, isOwnedBy).
    const leads = reps.flatMap((r, i) => Array.from({ length: loads[i] }, (_, k) => ({ id: `lead_${i}_${k}`, ownerId: r.id, orgId: 'org_cf' })));
    const draw = (rs, ls) => renderToStaticMarkup(createElement(DistributePanel, { leads: ls, reps: rs, orgId: 'org_cf', onSaveLead: () => {}, canDistribute: false, onShowUnassigned: () => {} }));
    const html = draw(reps, leads);
    const t = textOf(html);
    for (const n of ['Rep A', 'Rep H']) assert.ok(t.includes(` ${n} `), `drawn: ${n}`);
    for (const n of ['Rep I', 'Rep J']) assert.ok(!t.includes(` ${n} `), `not drawn: ${n}`);
    assert.ok(t.includes('The 8 lightest-loaded of 10 reps shown'), 'REGRESSION (§0.353): the rail left the heaviest reps out unsaid');
    const widths = [...html.matchAll(/width:([\d.]+)%/g)].map((m) => Number(m[1]));
    assert.deepEqual(widths, [0, 4, 4, 8, 8, 12, 12, 16], 'REGRESSION (§0.353): the bars were scaled to the eight drawn — 4 leads read a full bar beside 25');
    const few = textOf(draw(reps.slice(0, 3), leads));
    assert.ok(!few.includes('lightest-loaded'), 'three reps: nothing said of a cut');
    // A row's key is not in a server render, so it is read from the source: two reps of one name are two rows, each its own.
    const ast = parse(read('src/Tabs/LeadsTab.jsx'), { sourceType: 'module', plugins: ['jsx'] });
    const keys = [];
    walk(ast, (n) => {
        if (methodOf(n) !== 'map' || n.callee.object.type !== 'Identifier' || n.callee.object.name !== 'loadByRep') return;
        walk(n.arguments[0], (j) => { if (j.type === 'JSXAttribute' && j.name.name === 'key') keys.push(read('src/Tabs/LeadsTab.jsx').slice(j.value.expression.start, j.value.expression.end)); });
    });
    assert.deepEqual(keys, ['r.id'], 'a rail row is keyed by the rep\'s id, never their name — a source check');
});

test('CF4 a report delivery\'s "more rows" line counts every group the engine found, never the 200 it was handed (state §0.353)', () => {
    const opportunities = Array.from({ length: 669 }, (_, i) => ({ id: `o${i}`, opportunityName: `D${i}`, account: `Acct ${i}`, ownerId: `usr_${i}`, stage: 'Proposal', arr: String(1000 + i), createdDate: '2026-09-01' }));
    const settings = { users: Array.from({ length: 669 }, (_, i) => ({ id: `usr_${i}`, name: `Rep ${i}` })) };   // a group an owner, by id (state §0.364)
    const result = runReport({ source: 'Opportunities', dims: ['owner'], metrics: ['deals'], limit: 200 },
        { opportunities, accounts: [], leads: [], activities: [], settings }, { today: new Date('2026-09-14T15:00:00Z'), fiscalStart: 1 });
    assert.equal(result.rows.length, 200, 'the engine hands the delivery 200 groups (report-deliveries.mjs limit: 200)');
    assert.equal(result.groups, 669, 'and says how many there were');
    const table = deliveryTable(result);
    assert.equal(table.body.length, MAX_DELIVERY_ROWS);
    assert.equal(table.more, 669 - MAX_DELIVERY_ROWS, 'REGRESSION (§0.353): the line read 200 - 25 = 175');
    assert.match(deliveryText(table), /… 644 more rows; the app lists the top 200$/, 'never "in the app" for rows the app does not list (the review)');
    assert.match(deliveryHtmlTable(table), /… 644 more rows; the app lists the top 200\./);
    const few = deliveryTable(runReport({ source: 'Opportunities', dims: ['owner'], metrics: ['deals'], limit: 200 },
        { opportunities: opportunities.slice(0, 30), accounts: [], leads: [], activities: [], settings }, { today: new Date('2026-09-14T15:00:00Z'), fiscalStart: 1 }));
    assert.equal(few.more, 5, 'no limit reached: the rows it has, less those drawn');
    assert.equal(deliveryTable({ rows: Array.from({ length: 30 }, () => ({ keys: [], values: {} })) }).more, 5, 'a result with no group count: its rows');
    // An Activity report by month (state §0.363): the latest months, and what is left out said as the earlier ones.
    const act = (month, type = 'Call', i = 0) => ({ id: `${month}${type}${i}`, type, date: month ? `${month}-09` : '' });
    const month = (i) => `${2000 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`;
    const sent = (activities, dims = ['date']) => { const t = deliveryTable(runReport({ source: 'Activity', dims, metrics: ['activities'], limit: 200 }, { opportunities: [], accounts: [], leads: [], activities, settings }, { today: new Date('2026-09-14T15:00:00Z'), fiscalStart: 1 })); return [t.body.length, t.body[0][0], t.body.at(-1)[0], moreWords(t)]; };
    const many = (n) => Array.from({ length: n }, (_, i) => act(month(i)));
    assert.deepEqual(sent(many(40)), [25, 'Apr 2001', 'Apr 2003', '15 earlier rows in the app'], 'REGRESSION: an emailed history stopped at its oldest months');
    assert.deepEqual(sent(many(26)).at(-1), '1 earlier row in the app');
    assert.deepEqual(sent([...many(40), act('')]).slice(1), ['Apr 2001', 'Apr 2003', '16 more rows (earlier, or with no day) in the app']);
    assert.deepEqual(sent([...many(240), act('')]), [25, 'Dec 2017', 'Dec 2019', '216 more rows (earlier, or with no day); the app lists the latest 200'], 'what the engine set aside is counted too');
    assert.deepEqual(sent(Array.from({ length: 30 }, (_, i) => act('2026-08', `T${String(i).padStart(2, '0')}`)), ['date', 'type']), [25, 'Aug 2026', 'Aug 2026', '5 more rows (earlier, or of Aug 2026) in the app'], 'the latest month in part: named, its other rows not called earlier');
    const people = Array.from({ length: 30 }, (_, i) => ({ ...act('2026-08', 'Call', i), ownerId: `usr_${i}` }));
    assert.deepEqual(sent([...people, act('2026-09'), act('')], ['date', 'rep']), [25, 'Aug 2026', 'Sep 2026', '7 more rows (earlier, or of Aug 2026, or with no day) in the app'], 'REGRESSION: an email of one row, on the 1st');
    // The engine set so much aside that nothing is left to cut here: what it lists are still the latest.
    assert.deepEqual(sent([...many(10), ...Array.from({ length: 195 }, (_, i) => act('', `T${i}`))], ['date', 'type']), [10, 'Jan 2000', 'Oct 2000', '195 more rows (earlier, or with no day); the app lists the latest 10'], 'REGRESSION: called the top');
    const msg = deliveryText(deliveryTable(runReport({ source: 'Activity', dims: ['date'], metrics: ['activities'], limit: 200 }, { activities: many(40) }, { fiscalStart: 1 })));
    assert.ok(msg.includes('Apr 2003') && !msg.includes('Jan 2000') && msg.endsWith('… 15 earlier rows in the app'), msg);
});

// The panels of shares (each row a % of the whole): a panel holding more than it draws says so (the second review).
const seededCache = new Map();
const builtSeeded = async (template) => {
    if (seededCache.has(template)) return seededCache.get(template);
    const SEED = 'const [activeTemplate, setActiveTemplate] = React.useState(null);';
    const out = await build({ stdin: { contents: "export { default as ReportsTab } from './src/Tabs/ReportsTab.jsx'; export { AppProvider } from './src/AppContext.jsx';", resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' },
        plugins: [{ name: 'seed-template', setup(b) { b.onLoad({ filter: /ReportsTab\.jsx$/ }, (args) => {
            const src = readFileSync(args.path, 'utf8');
            assert.equal(src.split(SEED).length, 2, 'the template is seeded at its one state');
            return { contents: src.replace(SEED, `const [activeTemplate, setActiveTemplate] = React.useState(${JSON.stringify(template)});`), loader: 'jsx' };
        }); } }] });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    seededCache.set(template, m.exports);
    return m.exports;
};
const drawWith = (mod, subTab, ctx) => {
    const was = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => (k === 'tab:reports:subTab' ? subTab : null), setItem: () => {}, removeItem: () => {} };
    try { return textOf(renderToStaticMarkup(createElement(mod.AppProvider, { value: ctx }, createElement(mod.ReportsTab)))); }
    finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
};
const counted = (spec) => Object.entries(spec).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => [k, i]));

test('CF5 Reports → Performance, Activity mix: it draws the ACT_TYPES_SHOWN (6) most logged types and says how many of how many — RENDERED', async () => {
    const { ACT_TYPES_SHOWN } = built();
    assert.equal(ACT_TYPES_SHOWN, 6);
    const today = isoLocal(new Date());
    const seven = { Call: 7, Email: 6, Meeting: 5, Demo: 4, Note: 3, Other: 2, 'Site Visit': 1 };
    const acts = (spec) => counted(spec).map(([type, i]) => ({ id: `act_${type}_${i}`, orgId: ORG, author: REP.name, date: today, type }));
    const t = drawReports('performance', { ...reportsCtx({ users: [REP] }), activities: acts(seven) });
    const panel = t.slice(t.indexOf('Activity mix'));
    assert.ok(panel.includes('Other 2 7% The 6 most logged types of 7 shown'), `REGRESSION (§0.353): the seventh type was left out unsaid — ${panel.slice(0, 260)}`);
    assert.ok(!panel.slice(0, panel.indexOf('The 6 most logged')).includes('Site Visit'), 'the seventh not drawn');
    const six = drawReports('performance', { ...reportsCtx({ users: [REP] }), activities: acts({ ...seven, 'Site Visit': 0 }) });
    assert.ok(six.includes('Activity mix') && !six.includes('most logged types of'), 'six types: nothing said of a cut');
});

test('CF6 Reports → Custom, Win / loss analysis, Why we lost: it draws the LOSS_REASONS_SHOWN (6) most common reasons and says how many of how many — RENDERED', async () => {
    const { LOSS_REASONS_SHOWN } = built();
    assert.equal(LOSS_REASONS_SHOWN, 6);
    const mod = await builtSeeded('t2');
    const lost = (spec) => counted(spec).map(([lostCategory, i]) => ({ id: `opp_l_${lostCategory}_${i}`, orgId: ORG, ownerId: REP.id, salesRep: REP.name, opportunityName: `L ${lostCategory} ${i}`, account: 'Acme', stage: 'Closed Lost', lostCategory, arr: '1000', pipelineId: 'p1' }));
    const eight = { Price: 8, Timing: 7, Competitor: 6, Budget: 5, Champion: 4, Fit: 3, Legal: 2, Security: 1 };
    const t = drawWith(mod, 'custom', reportsCtx({ users: [REP], deals: lost(eight) }));
    const panel = t.slice(t.indexOf('Why we lost'));
    assert.ok(panel.includes('The 6 most common reasons of 8 shown Biggest leak'), `REGRESSION (§0.353): two reasons left out unsaid — ${panel.slice(0, 400)}`);
    for (const r of ['Legal', 'Security']) assert.ok(!panel.slice(0, panel.indexOf('The 6 most')).includes(r), `not drawn: ${r}`);
    const six = drawWith(mod, 'custom', reportsCtx({ users: [REP], deals: lost({ Price: 2, Timing: 1, Competitor: 1, Budget: 1, Champion: 1, Fit: 1 }) }));
    assert.ok(six.includes('Why we lost') && !six.includes('most common reasons of'), 'six reasons: nothing said of a cut');
});

test('CF6b Reports → Custom, Win / loss analysis, Who we lost to: every lost deal whose reason says "lost to" is counted, a name of any length, no win and no rate — RENDERED', async () => {
    const mod = await builtSeeded('t2');
    const L = (id, lostReason, more) => ({ id, orgId: ORG, ownerId: REP.id, salesRep: REP.name, opportunityName: id, account: 'Acme', stage: 'Closed Lost', lostReason, arr: '1000', pipelineId: 'p1', ...more });
    const LONG = 'Consolidated Industrial Scheduling Partners of North America';
    const panelOf = (deals) => { const t = drawWith(mod, 'custom', reportsCtx({ users: [REP], deals })); const i = t.indexOf('Who we lost to'); assert.ok(i >= 0, 'the panel is drawn'); return t.slice(i, t.indexOf('Losses by stage exited', i)); };
    const p = panelOf([L('a', 'Lost to Rival One'), L('b', 'We lost to rival one.'), L('c', `Lost to ${LONG}`), L('d', 'Lost touch with the buyer'), L('e', null, { lostCategory: 'Competitor' }), { ...L('w', null), stage: 'Closed Won', competitor: 'Rival One' }]);
    assert.ok(p.includes(`Competitor Lost Rival One 2 ${LONG} 1 `), `REGRESSION (§0.362): a name of 40 characters or more threw, and the report drew nothing — ${p}`);
    assert.ok(!/Win rate|Won|Rate|%|buyer/.test(p), p);
    assert.ok(!p.includes('names we lost to most'), 'two names: nothing said of a cut');
    const six = panelOf(['A', 'B', 'C', 'D', 'E', 'F'].map((n) => L(n, `Lost to Rival ${n}`)));
    assert.ok(six.includes('The 5 names we lost to most of 6 shown') && !six.includes('Rival F'), six);
    assert.ok(panelOf([L('n', 'Price')]).includes('No lost deal names a competitor.'));
});

test('CF7 Reports → Custom, Territory analysis, Industry mix: it draws the INDUSTRIES_SHOWN (7) largest and says how many of how many — RENDERED', async () => {
    const { INDUSTRIES_SHOWN } = built();
    assert.equal(INDUSTRIES_SHOWN, 7);
    const mod = await builtSeeded('t4');
    const WEST = { ...REP, territory: 'West' };   // the report draws nothing until a rep holds a territory
    const open = (spec) => counted(spec).map(([vertical, i]) => ({ id: `opp_i_${vertical}_${i}`, orgId: ORG, ownerId: REP.id, salesRep: REP.name, opportunityName: `I ${vertical} ${i}`, account: 'Acme', stage: 'Proposal', vertical, arr: '1000', pipelineId: 'p1' }));
    const nine = { Health: 9, Retail: 8, Energy: 7, Food: 6, Logistics: 5, Media: 4, Legal: 3, Mining: 2, Water: 1 };
    const t = drawWith(mod, 'custom', reportsCtx({ users: [WEST], deals: open(nine) }));
    const panel = t.slice(t.indexOf('Industry mix'));
    assert.ok(panel.includes('The 7 largest industries of 9 shown Coverage gaps'), `REGRESSION (§0.353): two industries left out unsaid — ${panel.slice(0, 400)}`);
    for (const r of ['Mining', 'Water']) assert.ok(!panel.slice(0, panel.indexOf('The 7 largest')).includes(r), `not drawn: ${r}`);
    const few = drawWith(mod, 'custom', reportsCtx({ users: [WEST], deals: open({ Health: 2, Retail: 1 }) }));
    assert.ok(few.includes('Industry mix') && !few.includes('largest industries of'), 'two industries: nothing said of a cut');
});

test('CF8 the builder\'s footer and a delivery read one group count (groupsOf); the "more rows" words never promise rows the app does not list', () => {
    assert.equal(groupsOf({ rows: [1, 2], groups: 669 }), 669);
    assert.equal(groupsOf({ rows: [1, 2, 3] }), 3, 'no count: its rows');
    assert.equal(groupsOf({ rows: [1, 2, 3], groups: 2 }), 3, 'never below its rows');
    assert.equal(groupsOf(null), 0);
    const footer = read('src/Tabs/ReportsTab.jsx').split('\n').find((l) => l.includes('in the period${builderResult.where?.length'));
    assert.ok(footer && footer.includes("· ${groupsOf(builderResult)} group${groupsOf(builderResult)===1?'':'s'}") && !footer.includes('builderResult.rows.length'),
        'REGRESSION (§0.353, the second review): the footer counted the 12 (or 200) groups the engine handed it, under "Showing the top 12 of 669 groups." — a source check (the builder opens on a press)');
    assert.equal(moreWords({ more: 644, groups: 669, listed: 200 }), '644 more rows; the app lists the top 200');
    assert.equal(moreWords({ more: 4, groups: 29, listed: 29 }), '4 more rows in the app');
    assert.equal(moreWords({ more: 1 }), '1 more row in the app', 'a table with no counts: its old words');
});

test('CF9: this file is graded by the harness (§0.354: left out of SUITES in §0.353, its entries graded without it)', () => {
    const suites = readFileSync(new URL('scripts/mutate-import.mjs', ROOT), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/cut-figures.test.mjs'), 'SUITES runs this file');
});

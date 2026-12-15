// tests/document-refusals.test.mjs
//
// A refused document request says so (state §0.181; §0.180's found (b); Jeff: "Let's fix
// those two").
//
// Before: the documents hook's edits — a document's description, category and visibility,
// its delete, a version's restore, a link, an unlink — threw 'HTTP 403' on a refusal, and
// no screen caught one. The document rail sends its edits and moves on, so a refused edit
// was an unhandled rejection with nothing on screen: the description stayed as typed while
// the library kept the old one. The rail closed on Delete before the answer; the link
// picker logged a refusal to the console and closed; a download or a preview refused threw
// the same way; and a version history that did not load said "No version history."
//
// Now each of those requests puts what was not done, and why, in the app's message, and
// resolves { ok } — it never throws; the rail closes once a delete has landed, the link
// picker stays open on a refusal, and the history says it did not load.
//
// Run here: the REAL hook, through React's own renderer (react-dom/server), its requests
// answered by a stubbed fetch. Scanned: every handler the hook returns is one of those or
// is named below with how its failure is shown, and every call to one that still throws (a
// load, an upload) is caught where it is made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settled } from './helpers/settled.mjs';   // every handler's answer bounded: one can reach stopped() (§0.357)
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const between = (src, from, to) => { const a = src.indexOf(from); assert.ok(a >= 0, from); const b = src.indexOf(to, a + from.length); assert.ok(b > a, to); return src.slice(a, b + to.length); };

// The requests and their answers. dbFetch reads the token from window and calls fetch.
const respond = (status, body) => ({
    ok: status >= 200 && status < 300, status, statusText: '',
    json: async () => { if (body === undefined) throw new Error('not json'); return body; },
});
const sent = [];
let answer = () => respond(200, {});
globalThis.window = { __getClerkToken: async () => 'tok' };
globalThis.fetch = async (url, opts = {}) => { sent.push(`${opts.method || 'GET'} ${url}`); return answer(url, opts); };

const { setRequestOrg } = await import('../src/utils/storage.js');
const { useDocuments } = await import('../src/hooks/useDocuments.js');

// The hook, rendered once; its handlers are called after, as a screen calls them.
const messages = [];
let docs;
function Probe() {
    docs = useDocuments({ setUndoToast: (t) => messages.push(t) });
    return null;
}
renderToString(createElement(Probe));
setRequestOrg('org_qa');

const DOCS = '/.netlify/functions/documents';
// Each edit: what it sends, and what its refusal says was not done.
// Since §0.261 (the unknown-save rule — Jeff's Q1): an answer that proves nothing — a 5xx, a page, a request that never left —
// says the edit may have been done (the fifth column), never "not".
const EDITS = [
    ['the description', () => docs.updateDocument('doc_1', { note: 'typed' }), `PUT ${DOCS}`, 'Description not saved', 'Description may have been saved — reload the page to see whether it was'],
    ['the category', () => docs.updateDocument('doc_1', { category: 'Contract' }), `PUT ${DOCS}`, 'Category not saved', 'Category may have been saved — reload the page to see whether it was'],
    ['the visibility', () => docs.updateDocument('doc_1', { visibility: 'private' }), `PUT ${DOCS}`, 'Visibility not saved', 'Visibility may have been saved — reload the page to see whether it was'],
    ['a delete', () => docs.removeDocument('doc_1'), `DELETE ${DOCS}?id=doc_1`, 'Document not deleted', 'The document may have been deleted — reload the page to see whether it was'],
    ['a restore', () => docs.restoreVersion('doc_1', 2), `POST ${DOCS}?action=restore-version`, 'Version 2 not restored', 'Version 2 may have been restored — reload the page to see whether it was'],
    ['a link', () => docs.linkDocument('doc_1', [{ type: 'task', recordId: 'tsk_1', name: 'Call' }]), `POST ${DOCS}?action=link`, 'Link not added', 'The link may have been added — reload the page to see whether it was'],
    ['two links', () => docs.linkDocument('doc_1', [{ type: 'task', recordId: 'tsk_1' }, { type: 'contact', recordId: 'ctc_1' }]), `POST ${DOCS}?action=link`, 'Links not added', 'The links may have been added — reload the page to see whether they were'],
    ['an unlink', () => docs.unlinkDocument('doc_1', 'dlk_1'), `DELETE ${DOCS}?action=link&linkId=dlk_1`, 'Link not removed', 'The link may have been removed — reload the page to see whether it was'],
];
// How a refusal reads: dbWrite's words (storage.js refusalOf).
const REFUSALS = [
    [403, { error: 'Forbidden: read-only role' }, 'You do not have permission to make this change.'],
    [404, { error: 'Not found' }, 'Not found'],
    [500, { error: 'Internal server error', requestId: 'req-181' }, 'Internal server error (ref req-181)'],
    [502, undefined, 'The server returned 502.'],
];

test('each edit, refused, resolves { ok: false } and says what was not done, in the server\'s words', async () => {
    for (const [what, run, request, said, maybe] of EDITS) {
        for (const [status, body, words] of REFUSALS) {
            messages.length = 0; sent.length = 0;
            answer = () => respond(status, body);
            const r = await settled(run());
            assert.equal(r.ok, false, `${what}, ${status}`);
            assert.deepEqual(sent, [request], `${what}: the request is as it was`);
            assert.deepEqual(messages, [{ error: status < 500 ? `${said} — ${words}` : `${maybe}: ${words}` }], `${what}, ${status}`);
        }
    }
});

test('a network failure resolves too, and says so', async () => {
    for (const [what, run, , , maybe] of EDITS) {
        messages.length = 0;
        answer = () => { throw new TypeError('Failed to fetch'); };
        const r = await settled(run());
        assert.equal(r.ok, false, what);
        // Moved pin (§0.249, docs/design/refusal-sweep Q4): NETWORK_ERROR is the house words — it said "Network error —
        // the change was not saved." Moved in §0.261: a request that threw proves nothing — said as maybe.
        assert.deepEqual(messages, [{ error: `${maybe}: The server could not be reached.` }], what);
    }
});

test('an edit that lands says nothing, and hands back the answer', async () => {
    messages.length = 0;
    answer = (url, opts) => {
        if (opts.method === 'PUT') return respond(200, { document: { id: 'doc_1', note: 'typed' } });
        if (url.includes('restore-version')) return respond(200, { ok: true, version: 3 });
        if (opts.method === 'POST') return respond(200, { links: [{ id: 'dlk_9', type: 'task', recordId: 'tsk_1' }] });
        return respond(200, { ok: true });
    };
    assert.deepEqual(await settled(docs.updateDocument('doc_1', { note: 'typed' })), { ok: true, document: { id: 'doc_1', note: 'typed' } });
    assert.deepEqual(await settled(docs.restoreVersion('doc_1', 2)), { ok: true, version: 3 });
    assert.deepEqual(await settled(docs.linkDocument('doc_1', [{ type: 'task', recordId: 'tsk_1' }])), { ok: true, links: [{ id: 'dlk_9', type: 'task', recordId: 'tsk_1' }] });
    assert.equal((await settled(docs.removeDocument('doc_1'))).ok, true);
    assert.equal((await settled(docs.unlinkDocument('doc_1', 'dlk_9'))).ok, true);
    assert.deepEqual(messages, []);
});

test('a refusal that lands after an org switch says nothing in the org on screen (§0.175)', async () => {
    for (const [what, run] of EDITS) {
        messages.length = 0;
        answer = () => { setRequestOrg('org_other'); return respond(403, { error: 'Forbidden' }); };
        const r = await settled(run());
        setRequestOrg('org_qa');
        assert.equal(r.ok, false, what);
        assert.deepEqual(messages, [], `${what}: the last org's refusal, said under the new org's name`);
    }
});

test('a download or a preview refused says so; one that gets its link opens it', async () => {
    const clicked = [], opened = [];
    globalThis.document = { createElement: () => ({ click() { clicked.push(this.href); }, remove() {} }), body: { appendChild() {} } };
    window.open = (url) => { opened.push(url); };
    for (const [run, said] of [[() => docs.downloadDoc('doc_1'), 'Download failed'], [() => docs.previewDoc('doc_1', 2), 'Preview failed']]) {
        messages.length = 0;
        answer = () => respond(403, { error: 'Forbidden' });
        assert.equal((await settled(run())).ok, false);
        assert.deepEqual(messages, [{ error: `${said} — Forbidden` }]);
        messages.length = 0;
        answer = () => { throw new TypeError('Failed to fetch'); };
        assert.equal((await settled(run())).ok, false, 'a network failure resolves');
        // Moved pin (§0.247, docs/design/refusal-sweep Part 8): the raw "Failed to fetch" became failureWords' plain words.
        assert.deepEqual(messages, [{ error: `${said} — The server could not be reached.` }], 'REGRESSION: "Failed to fetch" said');
        messages.length = 0;
        answer = () => respond(200, { url: 'https://files.example/doc_1' });
        assert.equal((await settled(run())).ok, true);
        assert.deepEqual(messages, []);
    }
    assert.deepEqual(clicked, ['https://files.example/doc_1']);
    assert.deepEqual(opened, ['https://files.example/doc_1']);
});

// ── the handlers the hook returns ───────────────────────────────────────────

// Every handler the hook hands the screens, by how a failure reaches the person:
// it reports its own refusal (run above) —
const REPORTS = ['updateDocument', 'removeDocument', 'restoreVersion', 'linkDocument', 'unlinkDocument', 'downloadDoc', 'previewDoc'];
// it throws, and every call is caught where it is made (scanned below) — the uploads,
// whose screen holds the file and shows the error beside it, and the reads —
const THROWS = ['createDocument', 'addDocumentVersion', 'fetchVersions'];   // fetchRecordDocuments had no caller — removed (§0.182)
// not a request, or the library's load, which the app's banner reports (dbStatusOf) and the library draws as a read
// that failed (docsError, DocumentsTab — state §0.243; tests/refusals-said.test.mjs).
const OTHER = ['documents', 'setDocuments', 'docsLoading', 'docsError', 'loadDocuments'];

const jsx = (src) => parse(src, { sourceType: 'module', plugins: ['jsx'] });
const walk = (node, visit, anc = []) => {
    if (!node || typeof node.type !== 'string') return;
    visit(node, anc);
    const here = [...anc, node];
    for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach((c) => walk(c, visit, here));
        else if (v && typeof v.type === 'string') walk(v, visit, here);
    }
};

test('every handler the hook returns is placed — a new one fails here until it is', () => {
    let keys = null;
    walk(jsx(read('src/hooks/useDocuments.js')), (n, anc) => {
        if (n.type === 'ReturnStatement' && n.argument && n.argument.type === 'ObjectExpression'
            && anc.some((a) => a.type === 'FunctionDeclaration' && a.id.name === 'useDocuments')) {
            keys = n.argument.properties.map((p) => p.key.name);
        }
    });
    assert.ok(keys, 'useDocuments returns an object');
    assert.deepEqual([...keys].sort(), [...REPORTS, ...THROWS, ...OTHER].sort());
});

// Every call under src to a handler that throws, with whether it is caught there: inside a
// try's block, or in a promise chain that ends in .catch.
const throwingCalls = (file, src) => {
    const out = [];
    walk(jsx(src), (n, anc) => {
        if (n.type !== 'CallExpression' || n.callee.type !== 'Identifier' || !THROWS.includes(n.callee.name)) return;
        const inTry = anc.some((a, i) => a.type === 'TryStatement' && anc[i + 1] === a.block);
        const inCatch = anc.some((a) => a.type === 'CallExpression' && a.callee.type === 'MemberExpression'
            && a.callee.property.name === 'catch' && a.callee.object.start <= n.start && n.end <= a.callee.object.end);
        out.push({ at: `${file}:${n.loc.start.line} ${n.callee.name}`, caught: inTry || inCatch });
    });
    return out;
};
const srcFiles = () => {
    const out = [];
    const dir = (d) => {
        for (const e of readdirSync(new URL(d, ROOT), { withFileTypes: true })) {
            if (e.isDirectory()) dir(d + e.name + '/');
            else if (/\.(jsx?|mjs)$/.test(e.name)) out.push(d + e.name);
        }
    };
    dir('src/');
    return out;
};

test('THE GUARD: every call to a document handler that throws is caught where it is made', () => {
    const calls = srcFiles().filter((f) => f !== 'src/hooks/useDocuments.js').flatMap((f) => throwingCalls(f, read(f)));
    assert.ok(calls.length >= 4, `the scan sees the calls: ${calls.map((c) => c.at).join(', ')}`);
    assert.deepEqual(calls.filter((c) => !c.caught).map((c) => c.at), [], 'an uncaught failure is an unhandled rejection, and nothing on screen');
});

test('the guard finds the shape it guards', () => {
    const fixture = [
        'function a(f) { createDocument(f); }',                                                   // dropped
        'async function b(f) { try { await createDocument(f); } catch (e) { show(e); } }',        // caught
        'function c(id) { fetchVersions(id).then(set).catch(clear); }',                           // caught
        'async function d(f) { try { x(); } finally { await addDocumentVersion(f); } }',          // in the finally: not caught
    ].join('\n');
    assert.deepEqual(throwingCalls('fixture.js', fixture).map((c) => `${c.at} ${c.caught}`),
        ['fixture.js:1 createDocument false', 'fixture.js:2 createDocument true', 'fixture.js:3 fetchVersions true', 'fixture.js:4 addDocumentVersion false']);
});

// ── the screens ─────────────────────────────────────────────────────────────

test('the document rail closes on a delete that landed, and says when the history did not load', () => {
    const rail = read('src/components/documents/DocumentRail.jsx');
    const onDelete = between(rail, 'const onDelete = () => {', '\n    };');
    assert.ok(onDelete.includes('removeDocument && removeDocument(doc.id);'), 'the delete is sent');
    assert.ok(!onDelete.includes('close()'), 'and the rail stays until the document leaves the library — a refused delete leaves it open');
    assert.ok(rail.includes('useEffect(() => { if (documentRailId && !doc) close(); }, [documentRailId, doc, close]);'), 'what closes it: the document gone');
    // Moved pins (§0.243's second fix round): the history that did not load keeps WHY (failureWords) and says it —
    // `setVersionsFailed(true)` and the bare "Version history could not be loaded." before.
    assert.ok(rail.includes('.catch((e) => { if (!cancelled) { setVersions([]); setVersionsFailed(failureWords(e)); } })'), 'a history that did not load is marked, with why');
    assert.ok(rail.includes("import { failureWords } from '../../utils/refusalWords.js';"));
    assert.ok(rail.includes(') : versionsFailed ? ('), 'and shown before "No version history."');
    assert.ok(rail.includes("Version history could not be loaded ({String(versionsFailed).replace(/[.\\s]+$/, '')}).</div>"), 'and why');
    assert.ok(rail.includes("const [versionsFailed, setVersionsFailed] = useState('');") && rail.includes("setVersionsFailed('');"), 'cleared as each load begins');
});

// fetchVersions, the REAL hook (§0.243's second fix round): a refused history throws the server's words — it threw
// "HTTP 403" — and what the rail says of each failure (failureWords) is plain words, never a parse error's.
test('a refused version history throws the server\'s words, else its status; the rail says plain words', async () => {
    const { failureWords } = await import('../src/utils/refusalWords.js');
    const failed = async () => { try { await settled(docs.fetchVersions('doc_1')); return null; } catch (e) { return [e.message, failureWords(e)]; } };
    sent.length = 0;
    answer = () => respond(403, { error: 'Forbidden: not shared with you' });
    assert.deepEqual(await settled(failed()), ['Forbidden: not shared with you', 'Forbidden: not shared with you'], 'REGRESSION: "HTTP 403"');
    assert.deepEqual(sent, [`GET ${DOCS}?action=versions&id=doc_1`]);
    answer = () => respond(500, { error: 'Internal error', requestId: 'req-243' });
    assert.deepEqual(await settled(failed()), ['Internal error (ref req-243)', 'Internal error (ref req-243)']);
    answer = () => respond(502, undefined);
    assert.deepEqual(await settled(failed()), ['The server returned 502.', 'The server returned 502.'], 'a page that was not JSON');
    answer = () => { throw new TypeError('Failed to fetch'); };
    assert.deepEqual((await settled(failed()))[1], 'The server could not be reached.');
    answer = () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected token '<'"); } });
    assert.deepEqual((await settled(failed()))[1], 'Its answer could not be read.', 'a 200 whose body is not JSON');
    answer = () => respond(200, { versions: [{ v: 1 }, { v: 2 }] });
    assert.deepEqual(await settled(docs.fetchVersions('doc_1')), [{ v: 1 }, { v: 2 }]);
});

test('the link picker stays open on a refused link; a record\'s Link existing stops at one', () => {
    const picker = read('src/components/documents/DocumentLinkPicker.jsx');
    const done = between(picker, 'const done = async () => {', '\n    };');
    // Since §0.252 the writes go out held (no close, no second Done, while they are out); a refusal still stops it open.
    assert.ok(done.includes('if (added.length && linkDocument && !(await linkDocument(ctx.documentId, added)).ok) landed = false;'));
    assert.ok(done.includes('if (r.id && unlinkDocument && !(await unlinkDocument(ctx.documentId, r.id)).ok) landed = false;'));
    assert.ok(done.includes('                    if (!landed) break;'), 'no unlink after a refusal');
    const held = done.indexOf('} finally { busyRef.current = false; setBusy(false); }');
    assert.ok(held > 0 && done.indexOf('            if (!landed) return;') > held, 'let go of the hold, then stop open on a refusal');
    assert.ok(!done.includes('console.error'), 'a refusal is not left in the console');
    assert.ok(done.trimEnd().endsWith('close();\n    };'), 'it closes once every change has landed');
    const record = read('src/components/documents/RecordDocuments.jsx');
    assert.ok(between(record, 'const linkExisting = async (picked) => {', '\n    };').includes('if (linkDocument && !(await linkDocument(d.id, [recordLink])).ok) return;'));
});

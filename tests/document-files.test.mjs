// tests/document-files.test.mjs — a document's file, and what its links say (state §0.393, guide §18b207; the batch plan's
// step 49, the documents half).
//
// A stored file's type was whatever the request named, so a page could be stored as x.pdf and open as one; every answer told
// the screens where the file was kept; a Technician, who reads no CRM record, was told the name of each record a document
// is linked to; a link kept the name a record had when it was linked, a merged-away one said nothing of the merge; and an
// upload that stopped moving waited for ever.
//
// The endpoint runs on the gate engine's stand-in database and file store; the screens are mounted and pressed.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { linkNamer, CANT_OPEN } from '../src/utils/documentLinks.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');
for (const [k, v] of Object.entries({ R2_ENDPOINT: 'https://r2.example.test', R2_BUCKET: 'bucket', R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test' })) process.env[k] = v;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const doc = (o) => ({ id: 'x1', orgId: 'org_a', name: 'Proposal', ext: 'pdf', category: 'Note', sizeKb: 10, ownerId: 'user_me', ownerName: 'Me', visibilityKind: 'team', visibilityUserIds: [],
    version: 1, storageKey: 'org_a/x1/v1/proposal.pdf', contentType: 'application/pdf', ...o });
const LINK = { id: 'dlk_1', orgId: 'org_a', documentId: 'x1', recordType: 'opportunity', recordId: 'opp_1', recordName: 'Big deal', recordSub: 'line' };
const ask = async (method, { qs = {}, body, rows = {}, role = 'Admin' } = {}) => {
    invalidateRoster();
    Object.assign(G, { ops: [], signed: [], sql: true, execute: null, auth: { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], error: null },
        rows: (op) => (typeof rows === 'function' ? rows(op) : rows[op.table]) || (op.table === 'users' ? [{ id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', role, active: true, profile: {} }] : []) });
    const r = await (await load('documents'))({ httpMethod: method, headers: {}, queryStringParameters: qs, body: body && JSON.stringify(body) }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), text: r.body, ops: G.ops, signed: G.signed.map((c) => c.input) };
};
const wrote = (r, table) => r.ops.filter((o) => o.table === table && o.given).map((o) => o.given);

test('DF1 an upload is signed for the type its file\'s ending names, whatever the request says; the ending stays on the key however long the name', async () => {
    for (const [filename, type] of [['x.pdf', 'application/pdf'], ['Terms.DOCX', DOCX], ['rows.csv', 'text/csv'], ['a.b.png', 'image/png'], ['n.txt', 'text/plain'], ['a.jpg', 'image/jpeg'], ['a.jpeg', 'image/jpeg'], ['a.gif', 'image/gif'], ['a.webp', 'image/webp'], ['a.doc', 'application/msword'], ['a.xls', 'application/vnd.ms-excel'],
        ['a.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], ['a.ppt', 'application/vnd.ms-powerpoint'], ['a.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']]) {
        const r = await ask('POST', { qs: { action: 'upload-url' }, body: { documentId: 'x9', filename, contentType: 'text/html', sizeKb: 3 } });
        assert.equal(r.status, 200, r.text);
        assert.deepEqual([r.signed[0].ContentType, r.body.contentType], [type, type], `REGRESSION: ${filename} stored as the type the request named`);
        assert.equal(r.signed[0].Key, r.body.storageKey);
    }
    const long = await ask('POST', { qs: { action: 'upload-url' }, body: { documentId: 'x9', filename: `${'long name '.repeat(40)}.docx`, sizeKb: 3 } });
    assert.match(long.body.storageKey, /^org_a\/x9\/v1\/[A-Za-z0-9._-]{170}\.docx$/);
    assert.equal(long.signed[0].ContentType, DOCX);
    const next = await ask('POST', { qs: { action: 'upload-url' }, body: { documentId: 'x1', filename: 'Final.docx', kind: 'version', sizeKb: 3 }, rows: { documents: [doc({ version: 4 })] } });
    assert.deepEqual([next.body.storageKey, next.body.version], ['org_a/x1/v5/Final.docx', 5]);
});

test('DF2 a file is handed out by its own ending: a version of another type under its own, one stored as a page never as one', async () => {
    const get = async (row, qs = {}, versions = []) => { const r = await ask('GET', { qs: { action: 'download', id: 'x1', ...qs }, rows: { documents: [row], document_versions: versions } }); assert.equal(r.status, 200, r.text); return r.signed[0]; };
    const kept = await get(doc({ contentType: 'text/html' }), { disposition: 'inline' });
    assert.deepEqual([kept.ResponseContentType, kept.ResponseContentDisposition], ['application/pdf', 'inline; filename="Proposal.pdf"'], 'REGRESSION: a page stored as x.pdf opens as a page');
    const old = await get(doc({ ext: 'docx', storageKey: 'org_a/x1/v2/b.docx', version: 2 }), { v: '1' }, [{ v: 1, storageKey: 'org_a/x1/v1/a.pdf' }]);
    assert.deepEqual([old.Key, old.ResponseContentType, old.ResponseContentDisposition], ['org_a/x1/v1/a.pdf', 'application/pdf', 'attachment; filename="Proposal-v1.pdf"']);
    // A name 180 long was cut before §0.393: its ending gone, or cut into another.
    const long = (end) => `org_a/x1/v1/${'a'.repeat(180 - end.length)}${end}`;
    const over = await get(doc({ ext: 'docx', contentType: DOCX, storageKey: 'org_a/x1/v2/b.docx', version: 2 }), { v: '1' }, [{ v: 1, storageKey: long('.p'), contentType: 'application/pdf' }]);
    assert.deepEqual([over.ResponseContentType, over.ResponseContentDisposition], ['application/pdf', 'attachment; filename="Proposal-v1.pdf"'], 'REGRESSION: an old PDF handed out as the Word file that came after it');
    const word = await get(doc({ ext: 'docx', contentType: DOCX, storageKey: long('.doc') }));
    assert.deepEqual([word.ResponseContentType, word.ResponseContentDisposition], [DOCX, 'attachment; filename="Proposal.docx"'], 'REGRESSION: .docx cut to .doc, and served so');
    const sheet = await get(doc({ ext: 'csv', contentType: 'application/vnd.ms-excel', storageKey: long('.cs') }));
    assert.equal(sheet.ResponseContentType, 'text/csv', 'what Windows calls a .csv');
    const cut = await get(doc({ ext: 'csv', contentType: 'text/html', storageKey: 'org_a/x1/v1/a_name_cut_before_its_ending' }));
    assert.deepEqual([cut.ResponseContentType, cut.ResponseContentDisposition], ['text/csv', 'attachment; filename="Proposal.csv"'], 'a key with no ending: the document\'s');
    const none = await get(doc({ ext: '', contentType: 'image/svg+xml', storageKey: 'org_a/x1/v1/file.svg' }));
    assert.deepEqual([none.ResponseContentType, none.ResponseContentDisposition], ['application/octet-stream', 'attachment; filename="Proposal.bin"'], 'an ending no upload is taken with is never served as itself');
});

test('DF3 a document\'s type is its current file\'s — made, a new version, a restore — and no answer says where a file is kept', async () => {
    const made = await ask('POST', { body: { id: 'x2', name: 'N', ext: 'pdf', contentType: 'text/html', storageKey: 'org_a/x2/v1/n.csv', sizeKb: 4 } });
    assert.equal(made.status, 201, made.text);
    assert.deepEqual([wrote(made, 'documents')[0].ext, wrote(made, 'documents')[0].contentType, wrote(made, 'document_versions')[0].contentType], ['csv', 'text/csv', 'text/csv']);
    const bare = await ask('POST', { body: { id: 'x2', name: 'N', ext: 'PDF', storageKey: 'org_a/x2/v1/n', sizeKb: 4 } });
    assert.deepEqual([wrote(bare, 'documents')[0].ext, wrote(bare, 'documents')[0].contentType], ['pdf', 'application/pdf']);
    const added = await ask('POST', { qs: { action: 'new-version' }, body: { id: 'x1', storageKey: 'org_a/x1/v2/b.docx', sizeKb: 5, contentType: 'text/html' }, rows: { documents: [doc()] } });
    assert.deepEqual([wrote(added, 'documents')[0].storageKey, wrote(added, 'documents')[0].sizeKb, wrote(added, 'document_versions')[0].storageKey], ['org_a/x1/v2/b.docx', 5, 'org_a/x1/v2/b.docx'], 'the document moved to its new file');
    assert.deepEqual([wrote(added, 'documents')[0].ext, wrote(added, 'documents')[0].contentType, wrote(added, 'document_versions')[0].contentType], ['docx', DOCX, DOCX], 'REGRESSION: a Word file handed out as .pdf');
    const versions = [{ id: 'dvr_1', v: 1, storageKey: 'org_a/x1/v1/a.pdf', sizeKb: 10, contentType: 'text/html' }];
    const back = await ask('POST', { qs: { action: 'restore-version' }, body: { id: 'x1', v: 1 }, rows: { documents: [doc({ ext: 'docx', version: 2, storageKey: 'org_a/x1/v2/b.docx' })], document_versions: versions } });
    assert.deepEqual([wrote(back, 'documents')[0].storageKey, wrote(back, 'documents')[0].sizeKb, wrote(back, 'document_versions')[0].storageKey], ['org_a/x1/v1/a.pdf', 10, 'org_a/x1/v1/a.pdf']);
    assert.deepEqual([wrote(back, 'documents')[0].ext, wrote(back, 'documents')[0].contentType, wrote(back, 'document_versions')[0].contentType], ['pdf', 'application/pdf', 'application/pdf']);
    const kept = await ask('POST', { qs: { action: 'restore-version' }, body: { id: 'x1', v: 1 }, rows: { documents: [doc({ ext: 'docx', version: 2, storageKey: 'org_a/x1/v2/b.docx' })], document_versions: [{ ...versions[0], storageKey: 'org_a/x1/v1/no_ending', contentType: 'application/pdf' }] } });
    assert.equal(wrote(kept, 'documents')[0].ext, 'pdf', 'a version whose key has no ending: the type it was stored as');
    assert.deepEqual([wrote(added, 'documents')[0].version, wrote(back, 'documents')[0].version], [2, 3], 'REGRESSION: the version answered, the document left on its last one');
    // The longest key one is stored under (170 and its ending) is no cut one: its own ending stands.
    const long = await ask('POST', { qs: { action: 'new-version' }, body: { id: 'x1', version: 2, storageKey: `org_a/x1/v2/${'a'.repeat(170)}.docx`, sizeKb: 5 }, rows: { documents: [doc()] } });
    assert.deepEqual([long.status, wrote(long, 'documents')[0].ext], [200, 'docx'], 'REGRESSION: a long name\'s own ending read as cut');
    const before = await ask('GET', { rows: { documents: [doc({ version: 2, storageKey: 'org_a/x1/v2/b.docx' })] } });
    assert.equal(before.body.documents[0].ext, 'docx', 'REGRESSION: a Word version added before §0.393 still listed as a PDF');
    const rows = { documents: [doc()], document_links: [LINK], document_versions: versions };
    const all = [made, back, added, await ask('GET', { rows }), await ask('GET', { qs: { linkedTo: 'opp_1' }, rows }), await ask('GET', { qs: { action: 'versions', id: 'x1' }, rows }), await ask('PUT', { body: { id: 'x1', name: 'M' }, rows })];
    for (const r of all) assert.ok(r.status < 300 && !/storageKey|org_a\//.test(r.text), `REGRESSION: where a file is kept, answered: ${r.text}`);
    assert.equal(all[5].body.versions[0].sizeKb, 10);
    assert.equal(all[3].body.documents[0].name, 'Proposal');
    const word = { documents: [doc({ version: 2, storageKey: 'org_a/x1/v2/b.docx' })] };
    assert.equal((await ask('PUT', { body: { id: 'x1', name: 'M' }, rows: word })).body.document.ext, 'docx', 'an edit answers its file\'s type too');
});

test('DF4 a Technician is told a document has a link, and of what kind — never which record or its name, nor which documents a record holds; everyone else as stored', async () => {
    const rows = { documents: [doc()], document_links: [LINK] };
    for (const role of ['Admin', 'Manager', 'User', 'Dispatcher', 'ReadOnly', 'Technician']) {
        const r = await ask('GET', { rows, role }), of = await ask('GET', { qs: { linkedTo: 'opp_1', type: 'opportunity' }, rows, role });
        const link = r.body.documents[0].links[0];
        if (role !== 'Technician') { assert.deepEqual(link, { id: 'dlk_1', type: 'opportunity', recordId: 'opp_1', name: 'Big deal', sub: 'line' }, role); assert.equal(of.body.documents.length, 1, role); assert.deepEqual(of.body.documents[0].links, r.body.documents[0].links, role); continue; }
        assert.deepEqual(link, { id: 'dlk_1', type: 'opportunity', recordId: null, name: null, sub: null, withheld: true }, 'REGRESSION: a Technician is told which record');
        assert.deepEqual([of.body.documents, of.ops.some((o) => o.table === 'document_links')], [[], false], 'REGRESSION: a Technician asks what a record holds');
    }
});

// ── What a link says ─────────────────────────────────────────────────────────
const LISTS = {
    account: [{ id: 'acme', name: 'Acme Corp' }, { id: 'old', name: 'Acme Co', mergeArchived: true, mergedIntoId: 'acme' }, { id: 'far', name: 'Far', mergeArchived: true, mergedIntoId: 'elsewhere' }],
    contact: [{ id: 'bill', firstName: 'Bill', lastName: 'Stone', mergeArchived: true, mergedIntoId: 'will' }, { id: 'will', firstName: 'Will', lastName: 'Stone' }],
    opportunity: [{ id: 'd1', opportunityName: '', account: 'Acme Corp' }], task: [{ id: 't1', title: 'Call Will' }], activity: [{ id: 'v1', subject: '', type: 'Email' }],
};
const link = (id, type, recordId, name) => ({ id, type, recordId, name });

test('DF5 a link is drawn by its record now: renamed, by its new name; merged away, by the record kept, said — both links to one record one chip; one the list lacks, as stored', () => {
    const of = (...links) => linkNamer(LISTS)(links).map((c) => [c.name, c.title, c.ids]);
    assert.deepEqual(of(link('1', 'account', 'acme', 'Acme')), [['Acme Corp', '', ['1']]], 'REGRESSION: the name it had when it was linked');
    assert.deepEqual(of(link('1', 'account', 'old', 'Acme Co'), link('2', 'account', 'acme', 'Acme Corp')), [['Acme Corp', '“Acme Co” was merged into “Acme Corp”', ['1', '2']]], 'REGRESSION: a merged-away account, with no word of it');
    assert.deepEqual(of(link('1', 'account', 'far', 'Far')), [['Far', '“Far” was merged into another account', ['1']]]);
    assert.deepEqual(of(link('1', 'contact', 'bill', 'Bill Stone'), link('2', 'opportunity', 'd1', 'x'), link('3', 'task', 't1', 'x'), link('4', 'activity', 'v1', 'x')).map((c) => c[0]), ['Will Stone', 'Acme Corp', 'Call Will', 'Email']);
    const full = linkNamer({ opportunity: [{ id: 'd', opportunityName: 'Big deal', account: 'Acme Corp' }], activity: [{ id: 'v', subject: 'Kickoff', type: 'Email' }], contact: [{ id: 'c', firstName: 'Bo', lastName: '', mergeArchived: true, mergedIntoId: 'away' }] });
    assert.deepEqual(full([link('1', 'opportunity', 'd', 'x'), link('2', 'activity', 'v', 'x'), link('3', 'contact', 'c', 'x')]).map((c) => [c.name, c.title]), [['Big deal', ''], ['Kickoff', ''], ['Bo', '“Bo” was merged into another contact']], 'in the order linked, each by its own first name for itself');
    // One id under two kinds is two records; the merge is said whichever of the two links came first.
    assert.equal(linkNamer(LISTS)([link('1', 'account', 'acme', 'x'), link('2', 'contact', 'acme', 'Someone')]).length, 2);
    assert.deepEqual(of(link('2', 'account', 'acme', 'Acme Corp'), link('1', 'account', 'old', 'Acme Co')), [['Acme Corp', '“Acme Co” was merged into “Acme Corp”', ['2', '1']]]);
    assert.deepEqual(of(link('1', 'account', 'theirs', 'Their account'), link('2', 'contact', 'gone', null)), [['Their account', '', ['1']], [CANT_OPEN.contact, '', ['2']]]);
    const withheld = Object.keys(CANT_OPEN).map((type, i) => ({ id: String(i), type, recordId: null, name: null, withheld: true }));
    assert.deepEqual(of(...withheld, { ...withheld[0], id: '9' }).map((c) => c[0]), ["An account you can't open", "A deal you can't open", "A contact you can't open", "A task you can't open", "An activity you can't open", "An account you can't open"]);
    assert.deepEqual([linkNamer()([link('1', 'account', 'acme', 'Acme')])[0].name, linkNamer()(undefined)], ['Acme', []]);
});

const { DocumentsTab, DocumentRail, AppProvider, useDocuments, setRequestOrg } = bundleOf(`export { default as DocumentsTab } from './src/Tabs/DocumentsTab.jsx';
    export { default as DocumentRail } from './src/components/documents/DocumentRail.jsx';
    export { AppProvider } from './src/AppContext.jsx'; export { useDocuments } from './src/hooks/useDocuments.js'; export { setRequestOrg } from './src/utils/storage.js';`);
const LINKS = [link('1', 'account', 'old', 'Acme Co'), link('2', 'account', 'acme', 'Acme Corp'), link('3', 'opportunity', 'd1', 'Old deal name')];
const APP = (o) => ({ documents: [{ ...doc(), links: LINKS }], accounts: LISTS.account, contacts: LISTS.contact, opportunities: LISTS.opportunity, tasks: [], activities: [], userRole: 'Admin', escapeBlocked: () => false, settings: { users: [] }, ...o });
const drawn = (part, app) => mount(() => createElement(AppProvider, { value: app }, createElement(part)));

test('DF6 the library draws and finds a document by its records\' names now, and by the names they were linked under', () => {
    page();
    const s = drawn(DocumentsTab, APP());
    assert.ok(s.text().includes('Acme Corp') && !s.text().includes('Acme Co ') && !s.text().includes('+'), s.text());
    assert.equal(s.all((n) => n.type === 'span' && n.props.title === '“Acme Co” was merged into “Acme Corp”').length, 1);
    const search = s.one((n) => n.props.placeholder === 'Search documents');
    for (const [q, shown] of [['acme corp', 1], ['old deal', 1], ['acme co', 1], ['nobody', 0]]) { s.type(search, q); assert.ok(s.text().includes(`${shown} shown`), q); }
    const three = drawn(DocumentsTab, APP({ documents: [{ ...doc(), links: [...LINKS, link('4', 'contact', 'will', 'Will Stone')] }] }));
    assert.ok(three.text().includes('+1'), 'REGRESSION: a third record is not said to be there');
    const tech = drawn(DocumentsTab, APP({ userRole: 'Technician', accounts: [], contacts: [], opportunities: [], documents: [{ ...doc(), links: [{ id: '3', type: 'opportunity', recordId: null, name: null, withheld: true }] }] }));
    assert.ok(tech.text().includes("A deal you can't open"), tech.text());
    tech.type(tech.one((n) => n.props.placeholder === 'Search documents'), 'deal you');
    assert.ok(tech.text().includes('1 shown'));
});

test('DF6b the library and the rail take a record\'s name as its list arrives, the search with them; one record is one record in words, none says so; the picker is handed the links as stored', async () => {
    page();
    setRequestOrg('org_a');
    const late = async (part, more) => {
        let app = APP({ accounts: [], contacts: [], opportunities: [], fetchVersions: async () => [], ...more });
        const s = mount(() => createElement(AppProvider, { value: app }, createElement(part)));
        await s.turns();
        return [s, (next) => { app = { ...app, ...next }; s.settle(); }];
    };
    for (const [list, type, id, was, now] of [['accounts', 'account', 'acme', 'Acme', 'Acme Corp'], ['contacts', 'contact', 'will', 'Bill', 'Will Stone'], ['opportunities', 'opportunity', 'd1', 'Old', 'Acme Corp'], ['tasks', 'task', 't1', 'Ring', 'Call Will'], ['activities', 'activity', 'v1', 'Note', 'Email']]) {
        const documents = [{ ...doc(), links: [link('1', type, id, was)] }];
        const [lib, there] = await late(DocumentsTab, { documents });
        const search = lib.one((n) => n.props.placeholder === 'Search documents');
        lib.type(search, now);
        assert.ok(lib.text().includes('0 shown'), `${type}: ${lib.text()}`);
        there({ [list]: LISTS[type] });
        assert.ok(lib.text().includes('1 shown') && lib.text().includes(now), `REGRESSION: ${type}: the list arrived and the library stands as it was`);
        const [rail, here] = await late(DocumentRail, { documents, documentRailId: 'x1' });
        assert.ok(rail.text().includes('Linked to · 1 record') && !rail.text().includes('1 records') && rail.text().includes(was));
        here({ [list]: LISTS[type] });
        assert.ok(rail.text().includes(now), `REGRESSION: ${type}: the rail`);
    }
    const [none] = await late(DocumentRail, { documents: [{ ...doc(), links: [] }], documentRailId: 'x1' });
    assert.ok(none.text().includes('Linked to · 0 records') && none.text().includes('Not linked to any records yet.'));
    let handed;
    const [full] = await late(DocumentRail, { documentRailId: 'x1', setDocLinkPickerContext: (c) => { handed = c; }, setShowDocLinkPicker() {}, accounts: LISTS.account });
    full.press(full.button('＋ Add link'));
    assert.deepEqual(handed.currentLinks, LINKS, 'REGRESSION: the picker offers a record already linked');
});

test('DF7 the rail counts records, not links; a chip\'s × takes off every link it stands for, stopping at a refusal and at an org switch', async () => {
    page();
    const run = async (answer) => {
        setRequestOrg('org_a');
        const sent = [];
        const s = drawn(DocumentRail, APP({ documentRailId: 'x1', fetchVersions: async () => [], unlinkDocument: async (id, l) => { sent.push([id, l]); return answer(l); } }));
        await s.turns();
        assert.ok(s.text().includes('Linked to · 2 records'), s.text());
        s.press(s.all((n) => n.props.title === 'Remove link')[0]);
        await s.turns();
        return sent;
    };
    assert.deepEqual(await run(() => ({ ok: true })), [['x1', '1'], ['x1', '2']], 'REGRESSION: the chip stays, one link of two taken off');
    assert.deepEqual(await run(() => ({ ok: false })), [['x1', '1']]);
    assert.deepEqual(await run(() => { setRequestOrg('org_b'); return { ok: true }; }), [['x1', '1']], 'REGRESSION: the next unlink sent under the new org');
});

test('DF8 a rail still open as the org switches asks nothing of the new org about the last one\'s document', async () => {
    page();
    for (const [org, asked] of [['org_a', ['x1']], ['org_b', []]]) {
        setRequestOrg(org);
        const read = [];
        const s = drawn(DocumentRail, APP({ documentRailId: 'x1', fetchVersions: async (id) => { read.push(id); return []; } }));
        await s.turns();
        assert.deepEqual(read, asked, `REGRESSION: ${org} asked for ${read}`);
    }
});

// ── The upload ───────────────────────────────────────────────────────────────
// The app's own upload, through its hook: `put` says what R2's side does with the file. Answers what was said, the header
// the file went under, how often the library was read, and the hook.
const upload = async ({ library, readIn = null, kind = 'new', put = (x) => x.end(200), record, file = { name: 'rows.csv', size: 2048, type: 'application/vnd.ms-excel' } }) => {
    page();
    setRequestOrg('org_a');
    window.__getClerkToken = async () => 'tok';
    const had = [globalThis.fetch, globalThis.XMLHttpRequest], seen = { type: null, reads: 0, aborted: false };
    let hook;
    const body = (status, b) => ({ ok: status < 300, status, json: async () => { if (b === undefined) throw new Error('no json'); return b; }, text: async () => '', headers: new Map() });
    globalThis.fetch = async (url, o = {}) => {
        if (String(url).includes('upload-url')) return body(200, { storageKey: 'org_a/x1/v2/rows.csv', uploadUrl: 'https://r2.test/put', contentType: 'text/csv', version: 2 });
        if ((o.method || 'GET') === 'GET') { seen.reads += 1; hook.setDocuments((was) => [{ id: 'next' }, ...was]); if (readIn) setRequestOrg(readIn); if (library === null) throw new TypeError('Failed to fetch'); return body(200, { documents: library || [{ id: 'other', from: 'read' }, { id: seen.id, from: 'read' }, { id: 'x1', from: 'read' }] }); }
        if (kind === 'new') seen.id = JSON.parse(o.body).id;
        return record || body(kind === 'new' ? 201 : 200, kind === 'new' ? { document: { id: 'made' } } : { version: 2 });
    };
    globalThis.XMLHttpRequest = class {
        constructor() { this.upload = {}; }
        open() {} setRequestHeader(k, v) { if (k === 'Content-Type') seen.type = v; } abort() { this.gone = true; seen.aborted = true; }
        end(status) { this.status = status; this.onload(); }
        send() { setImmediate(() => put(this)); }
    };
    const Probe = () => { hook = useDocuments({ reportLoad() {} }); return null; };
    const s = mount(() => createElement(Probe));
    hook.setDocuments([{ id: 'x1', ext: 'pdf', version: 1 }]); s.settle();
    try {
        const out = await settled((kind === 'new' ? hook.createDocument(file, {}) : hook.addDocumentVersion('x1', file)).then(() => 'done', (e) => e.message));
        await s.turns(10);
        return { said: out, ...seen, documents: hook.documents, error: hook.docsError };
    } finally { [globalThis.fetch, globalThis.XMLHttpRequest] = had; setRequestOrg(null); }
};

test('DF9 the file goes up under the type it was signed for, and the document takes its new file\'s type', async () => {
    const made = await upload({});
    assert.deepEqual([made.said, made.type, made.reads], ['done', 'text/csv', 0], 'REGRESSION: stored as the browser\'s type');
    const added = await upload({ kind: 'version' });
    assert.deepEqual([added.said, added.type, added.documents[0].ext, added.documents[0].version], ['done', 'text/csv', 'csv', 2]);
    const dotted = await upload({ kind: 'version', file: { name: 'Q4.final.CSV', size: 2048, type: '' } });
    assert.equal(dotted.documents[0].ext, 'csv');
});

test('DF10 an upload that landed, or may have, with no answer to show has its document read again, and it alone; one refused does not', async () => {
    const answer = (status, b) => ({ ok: status < 300, status, json: async () => { if (b === undefined) throw new Error('no json'); return b; }, headers: new Map() });
    for (const kind of ['new', 'version']) {
        const maybe = await upload({ kind, record: answer(502) });
        assert.match(maybe.said, /may have been saved/);
        // Read while the next file of the batch was made: that one, and all else on screen, stays as it is.
        assert.deepEqual([maybe.reads, maybe.documents.map((d) => `${d.id === maybe.id ? 'it' : d.id}:${d.from || 'here'}`), maybe.error], [1, kind === 'new' ? ['it:read', 'next:here', 'x1:here'] : ['x1:read', 'next:here'], null], `REGRESSION: ${kind}: the list stands without it, or lost what was made since`);
        const dead = await upload({ kind, record: answer(502), library: null });
        assert.deepEqual([dead.documents.map((d) => d.id), dead.error], [['next', 'x1'], null], 'REGRESSION: a loaded library called unreadable');
        const none = await upload({ kind, record: answer(502), library: [{ id: 'other' }] });
        assert.deepEqual(none.documents.map((d) => d.id), ['next', 'x1'], 'not stored: nothing changes');
        const gone = await upload({ kind, record: answer(502), readIn: 'org_b' });
        assert.deepEqual(gone.documents.map((d) => d.id), ['next', 'x1'], 'REGRESSION: the last org\'s document put on the new org\'s screen');
        assert.equal((await upload({ kind, record: answer(400, { error: 'No.' }) })).reads, 0);
        assert.equal((await upload({ kind, put: (x) => x.end(403) })).reads, 0);
    }
    assert.equal((await upload({ record: answer(201) })).reads, 1, 'made, its answer unreadable');
});

test('DF11 an upload that stops moving for a minute is given up, in words; one that moves goes on however long it takes', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
        const still = await upload({ put: (x) => { x.upload.onprogress({ lengthComputable: true, loaded: 1, total: 4 }); mock.timers.tick(59_999); assert.equal(x.gone, undefined); mock.timers.tick(1); } });
        assert.deepEqual([still.said, still.aborted], ['The file was not stored — It stopped moving for a minute, so the upload was given up. Try again.', true], 'REGRESSION: it waits for ever');
        const never = await upload({ put: () => mock.timers.tick(60_000) });
        assert.ok(never.aborted && never.said.startsWith('The file was not stored'), 'nothing ever sent');
        const slow = await upload({ put: (x) => { for (let i = 0; i < 10; i++) { mock.timers.tick(50_000); x.upload.onprogress({ lengthComputable: false }); } mock.timers.tick(50_000); x.end(200); mock.timers.tick(120_000); } });
        assert.deepEqual([slow.said, slow.aborted], ['done', false], 'REGRESSION: a slow upload cut off, or one that ended given up after');
        const lost = await upload({ put: (x) => { x.onerror(); mock.timers.tick(120_000); } });
        assert.deepEqual([lost.said, lost.aborted], ['The file was not stored — The server could not be reached.', false]);
    } finally { mock.timers.reset(); }
});

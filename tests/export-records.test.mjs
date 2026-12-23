// tests/export-records.test.mjs
//
// The CSV and export class (state §0.337; guide §18b168; OPEN_ITEMS §1 item 7.4, batch 4a — "Found by §0.337's map"
// (1)-(5), (8), (12)-(16), (18), (19), (21), (26)-(31), (33)-(37), (39); Jeff, 7 Dec: "Log every export", "Take it
// off", "Accepted the invite", "Screen sends its day", "Every CSV file", "Everything now", "Buyer Persona", "Refuse
// in words").
//   FILE       every CSV the app writes carries the byte-order mark (csvFile) — Excel read UTF-8 as its own code page;
//              parseCsv takes one off; a file that is not UTF-8 is refused in words, by its bytes (readCsvFile), never read with its
//              accented letters lost
//   RECORD     an export the browser builds is recorded in the audit log before its file is saved: the row the
//              server's whole (_exportAudit.mjs), each kind behind its screen's gate; no record, no file; the words
//              keep the unknown-save rule (exportRecord.js)
//   FIELDS     the Users export: Last active gone (nothing stored it), Phone, Title and Joined filled, MFA by the
//              member's Clerk id; the Contacts export's Buyer Persona (Role was empty); the Accounts export's Last
//              Contact the stored day; the Audit export's every field, its time an instant
//   RUNS       Settings → Data: the run and file named by the screen's day, a body naming the run refused, a format
//              it does not make refused, JSON without the org's id, the maker by member name
//   ROWS       every importer names a row by its row in the file: the lead import, the account/contact/deal Preview
//              and conflicts, the team import's reasons, territories, pain points
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROOT } from './gates/engine.mjs';   // its import hooks fake the database, so export-runs loads as it runs

const read = (f) => readFileSync(new URL(f, ROOT), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));   // a CRLF file read as LF
const imp = (f) => import(new URL(f, ROOT).href);
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, `missing: ${a.slice(0, 80)}`); const j = s.indexOf(b, i + a.length); assert.ok(j >= 0, `missing end: ${b.slice(0, 80)}`); return s.slice(i, j); };
// An order pin holds its earlier line present (tests/order-pins.test.mjs): -1 is before everything.
const order = (s, ...parts) => {
    let at = -1;
    for (const p of parts) { const i = s.indexOf(p, at + 1); assert.ok(i >= 0 && i > at, `out of order or missing: ${p.slice(0, 90)}`); at = i; }
};
const count = (s, x) => s.split(x).length - 1;

const cells = await imp('src/utils/csvCells.js');
const { csvText, csvFile, parseCsv, utf8TextOf, readCsvFile, NOT_UTF8, BYTE_ORDER_MARK } = cells;
const BOM = String.fromCharCode(0xFEFF);

// ── FILE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

test('FILE: csvFile is csvText behind one byte-order mark; parseCsv takes one off, so a file the app wrote reads back as it was', () => {
    assert.equal(BYTE_ORDER_MARK, BOM);
    const h = ['Name', 'City'], r = [['Zoë Ångström', 'Montréal'], ['=1+1', '-5']];
    assert.equal(csvFile(h, r), BOM + csvText(h, r), 'REGRESSION: a file with no mark — Excel reads its UTF-8 as its own code page');
    assert.ok(!csvText(h, r).startsWith(BOM), 'csvText is the bare text (export-runs adds the mark to its own file)');
    const back = parseCsv(csvFile(h, r));
    assert.deepEqual(back.map((x) => x.cells), [h, ['Zoë Ångström', 'Montréal'], ['=1+1', '-5']], 'round trip: the mark gone, the guard taken off');
    assert.equal(back[0].row, 1, 'the mark is no row and moves no row number');
    assert.deepEqual(parseCsv('a,b').map((x) => x.cells), [['a', 'b']], 'a file with no mark reads as before');
});

test('FILE: a file that is not UTF-8 is refused in words — decided by its bytes, so a UTF-8 file holding U+FFFD itself reads as it is (the review) — RUN', async () => {
    const enc = (t) => new TextEncoder().encode(t);
    const cp1252 = new Uint8Array([0x4A, 0x6F, 0x73, 0xE9, 0x2C, 0x78]);   // "José,x" as Windows' code page writes it
    assert.equal(utf8TextOf(cp1252), null, 'REGRESSION: a Windows code page file read with its accents lost');
    assert.equal(utf8TextOf(enc('Café,Zoë')), 'Café,Zoë');
    const lost = 'Jos' + String.fromCharCode(0xFFFD);
    assert.equal(utf8TextOf(enc(csvFile(['Account Name'], [[lost]]))), 'Account Name' + String.fromCharCode(13, 10) + lost,
        'REGRESSION: the app\'s own export of a name an earlier import lost refused as "not UTF-8" — and its mark taken off');
    assert.equal(utf8TextOf(new Uint8Array([])), '');
    assert.equal(await readCsvFile({ arrayBuffer: async () => cp1252.buffer }), null);
    assert.equal(await readCsvFile({ arrayBuffer: async () => enc('a,b').buffer }), 'a,b');
    assert.ok(NOT_UTF8.includes('CSV UTF-8 (Comma delimited)') && NOT_UTF8.includes('Nothing was imported.'), 'says how to save the file, and that nothing was imported');
    // Every importer reads its file by readCsvFile, refuses null in words, and parses only what it read.
    const modal = between(read('src/components/modals/CsvImportModal.jsx'), '    const handleFileUpload = async (file) => {', '\n    };');
    order(modal, 'try { text = await readCsvFile(file); }', 'if (text === null) { setParseError(NOT_UTF8); return; }', 'parseCSV(text);');
    const lead = read('src/components/modals/LeadImportModal.jsx');
    order(between(lead, '    const readFile = async (file) => {', '\n    };'), 'try { text = await readCsvFile(file); }', 'if (text === null) { setParseError(NOT_UTF8); return; }', 'parseCSV(text);');
    assert.ok(lead.includes('const handleFile = (e) => readFile(e.target.files[0]);') && lead.includes('readFile(e.dataTransfer.files[0]);'), 'a file chosen or dropped alike');
    order(read('src/Tabs/settings/people/TerritoriesDetail.jsx'), 'const text = await readCsvFile(file);', 'if (text === null) { refuse(NOT_UTF8); return; }', 'planTerritoryImport(parseCsv(text), territories)');
    order(read('src/Tabs/settings/salesProcess/PainPointsDetail.jsx'), 'try { text = await readCsvFile(file); }', 'if (text === null) { setImportNote(NOT_UTF8); return; }', 'const records = parseCsv(text);');
    for (const f of ['src/components/modals/CsvImportModal.jsx', 'src/components/modals/LeadImportModal.jsx', 'src/Tabs/settings/people/TerritoriesDetail.jsx', 'src/Tabs/settings/salesProcess/PainPointsDetail.jsx']) {
        assert.ok(!/FileReader|readAsText|\.text\(\)/.test(read(f)), `${f}: a lenient read again — a file not UTF-8 read with "�"`);
    }
});

test('FILE: every writer in the browser saves csvFile — the tabs, Settings → Users and the Audit log; export-runs its own mark', () => {
    assert.ok(read('src/App.jsx').includes("const blob = new Blob([csvFile(headers, rows)], { type: 'text/csv;charset=utf-8;' });"));
    assert.ok(read('src/Tabs/settings/people/UsersDetail.jsx').includes("const blob = new Blob([csvFile(checkedFields, rows)], { type:'text/csv' });"));
    assert.ok(read('src/Tabs/settings/audit/AuditDetail.jsx').includes('content = csvFile(EXPORT_COLS, events.map(e => EXPORT_COLS.map(c => exportEventOf(e)[c])));'));
    // Moved in §0.342: the server's file is buildExportFile's (_exportRun.mjs) — the ad-hoc Download, Run now and a slot alike.
    assert.ok(read('netlify/functions/_exportRun.mjs').includes("    const payload = format === 'JSON' ? JSON.stringify(rowsForJson(rows), null, 2) : BYTE_ORDER_MARK + rowsToCsv(rows);"));
    assert.ok(read('netlify/functions/export-runs.mjs').includes('            const file       = await buildExportFile(orgId, data.scope, format);'));
});

// ── RECORD ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const exp = await imp('netlify/functions/_exportAudit.mjs');

test('RECORD: a body names a kind, a format and a count of rows — anything else is a 400 in words, naming the field', () => {
    const { exportRecordRefusal } = exp;
    assert.equal(exportRecordRefusal({ kind: 'accounts', format: 'CSV', rows: 0 }), null);
    assert.equal(exportRecordRefusal({ kind: 'audit', format: 'NDJSON', rows: 12 }), null);
    for (const bad of [null, 'x', [], 3]) assert.deepEqual(exportRecordRefusal(bad), { error: 'An export record takes an object naming its kind, format and rows.' });
    assert.deepEqual(exportRecordRefusal({ kind: 'toString', format: 'CSV', rows: 1 }), { error: 'No export of the app is named "toString".', field: 'kind' }, 'a prototype key is no kind');
    assert.deepEqual(exportRecordRefusal({ kind: 'accounts', format: 'JSON', rows: 1 }), { error: 'The Accounts export is made as CSV.', field: 'format' });
    assert.deepEqual(exportRecordRefusal({ kind: 'audit', format: 'csv', rows: 1 }), { error: 'The Audit log export is made as CSV, JSON, NDJSON.', field: 'format' });
    for (const rows of [-1, 1.5, '3', null, exp.EXPORT_ROWS_MAX + 1]) {
        assert.deepEqual(exportRecordRefusal({ kind: 'users', format: 'CSV', rows }), { error: 'An export record names its rows as a whole number of at least 0.', field: 'rows' }, String(rows));
    }
    assert.deepEqual(exportRecordRefusal({ kind: 'users', format: 'CSV', rows: 1, detail: '<!channel>' }),
        { error: 'An export record names only its kind, format and rows, so a request may not name "detail".', field: 'detail' }, 'REGRESSION: a body\'s own text stored in the trail');
});

test('RECORD: each kind behind the gate of the screen that makes it — the Accounts and Contacts lists every role that reads them, the Pipeline, the forecast and the trail an Admin or a Manager, the roster an Admin; a role no rule knows none', () => {
    const { mayExport } = exp;
    const ROLES = ['Admin', 'Manager', 'User', 'Dispatcher', 'Technician', 'ReadOnly', 'Nonsense', undefined];
    const may = (kind) => ROLES.map((r) => mayExport(kind, r));
    for (const kind of ['accounts', 'contacts']) assert.deepEqual(may(kind), [true, true, true, true, false, true, false, false], kind);
    // Moved pin (§0.338; Left by §0.337 (h) — Jeff, 7 Dec: "Narrow the gate"): the Pipeline tab draws its Export for canSeeAll.
    assert.deepEqual(may('pipeline'), [true, true, false, false, false, false, false, false]);
    assert.deepEqual(may('forecast'), [true, true, false, false, false, false, false, false]);
    assert.deepEqual(may('audit'), [true, true, false, false, false, false, false, false]);
    assert.deepEqual(may('users'), [true, false, false, false, false, false, false, false]);
    assert.equal(mayExport('nothing', 'Admin'), false);
});

test('RECORD: the entry is built by the server from the checked body alone', () => {
    assert.deepEqual(exp.exportEntryOf({ kind: 'contacts', format: 'CSV', rows: 1 }), {
        action: 'export.download', entityType: 'export', entityId: 'contacts', entityName: 'Contacts export',
        detail: 'Contacts · CSV · 1 row · made in the browser',
    });
    assert.equal(exp.exportEntryOf({ kind: 'audit', format: 'JSON', rows: 40 }).detail, 'Audit log · JSON · 40 rows · made in the browser');
});

test('RECORD: audit-log.mjs — the export branch refuses the body, then the role, before it names the caller or writes; one row, streamed, a 201; before the client entries\' POST', () => {
    const s = read('netlify/functions/audit-log.mjs');
    const branch = between(s, "if (event.httpMethod === 'POST' && event.queryStringParameters?.export === 'true') {", "        if (event.httpMethod === 'POST') {");
    order(branch, 'const refused = exportRecordRefusal(body);', 'if (refused) return { statusCode: 400,',
        "if (!mayExport(body.kind, userRole)) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden: insufficient role' }) };",
        'const callerName = await getCallerName(userId, orgId);', 'db.insert(auditLog).values({ orgId,', '...exportEntryOf(body),',
        '}).returning();', 'await streamAudit(orgId, recorded);', 'return { statusCode: 201, headers, body: JSON.stringify({ entry: recorded }) };');
    assert.ok(!/body\.(detail|entityName|action|entityType)/.test(branch), 'REGRESSION: an entry field read from the body');
    order(s, "event.queryStringParameters?.export === 'true'", "        if (event.httpMethod === 'POST') {\n            const data = JSON.parse(event.body);");
});

// recordExport, run with a fake dbFetch: '' only on a 201; a 4xx in the server's words "could not be recorded"; any
// other answer, or none, "may have been recorded" — the file never saved.
const recordSrc = read('src/utils/exportRecord.js');
const ew = await imp('src/utils/refusalWords.js');
const makeRecord = (answer) => {
    const sent = [];
    const fn = new Function('dbFetch', 'refusalWords', 'failureWords', 'heardRefusal', 'notRecordedWords', 'maybeRecordedWords',
        `${between(recordSrc, 'export async function recordExport', '\n}\n').replace(/^export /, '')}\n}\nreturn recordExport;`);
    const rec = fn(async (url, opts) => { sent.push([url, opts.method, JSON.parse(opts.body)]); if (answer instanceof Error) throw answer; return answer; },
        ew.refusalWords, ew.failureWords, ew.heardRefusal, (w) => `NOT: ${w}`, (w) => `MAYBE: ${w}`);
    return { rec, sent };
};
const answerOf = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => { if (body instanceof Error) throw body; return body; } });

test('RECORD: recordExport — RUN: it sends the kind, format and rows alone; a 201 is the go-ahead; every other answer says why, in the house words', async () => {
    const ok = makeRecord(answerOf(201, { entry: {} }));
    assert.equal(await ok.rec({ kind: 'accounts', format: 'CSV', rows: 3, extra: 'x' }), '');
    assert.deepEqual(ok.sent, [['/.netlify/functions/audit-log?export=true', 'POST', { kind: 'accounts', format: 'CSV', rows: 3 }]]);
    assert.equal(await makeRecord(answerOf(403, { error: 'Forbidden: insufficient role' })).rec({ kind: 'users', format: 'CSV', rows: 1 }), 'NOT: Forbidden: insufficient role');
    assert.equal(await makeRecord(answerOf(500, { error: 'Internal server error' })).rec({ kind: 'users', format: 'CSV', rows: 1 }), 'MAYBE: Internal server error',
        'REGRESSION: a 500 said as "could not be recorded" — it may have been written');
    assert.equal(await makeRecord(answerOf(403, new SyntaxError('<html>'))).rec({ kind: 'users', format: 'CSV', rows: 1 }), 'MAYBE: The server returned 403.', 'a refusal not in the server\'s words proves nothing');
    let reads = 0;
    const ok200 = { status: 200, ok: true, json: async () => { reads++; return { error: 'from the body' }; } };
    assert.equal(await makeRecord(ok200).rec({ kind: 'users', format: 'CSV', rows: 1 }), 'MAYBE: The server returned 200.', 'an ok that is not the 201: nothing proven');
    assert.equal(reads, 0, 'REGRESSION: an ok answer\'s body read — the ok check comes before the body');
    assert.equal(await makeRecord(new TypeError('Failed to fetch')).rec({ kind: 'users', format: 'CSV', rows: 1 }), 'MAYBE: The server could not be reached.');
    const w = await imp('src/utils/exportRecord.js');
    assert.equal(w.notRecordedWords('x'), 'Not downloaded — the export could not be recorded in the audit log: x');
    assert.equal(w.maybeRecordedWords('x'), 'Not downloaded — the export may have been recorded in the audit log, but its answer did not say so: x');
});

test('RECORD: every export built in the browser asks the record first, saves no file without it, and after an org switch saves nothing and says nothing', () => {
    const app = read('src/App.jsx');
    const tabs = between(app, '    const exportToCSV = async (filename, headers, rows, exportKey) => {', '\n    };');
    order(tabs, 'if (exportingCSV) return;', 'const askedOrg = requestOrg();', "const unrecorded = await recordExport({ kind: exportKey, format: 'CSV', rows: rows.length });",
        'if (!stillOrg(askedOrg)) return;', 'if (unrecorded) { setPressNotices(list => [...list, pressNoticeOf(filename, unrecorded)]); return; }', 'new Blob([csvFile(headers, rows)]');
    // Each tab hands it a kind the server knows, on its own call (the review: a pin ORed across files held nothing —
    // a call that dropped its kind sends none, refused 400, and the tab saves no file again).
    const kinds = Object.keys(exp.EXPORT_KINDS);
    for (const [f, call, kind] of [
        ['src/Tabs/AccountsTab.jsx', "exportToCSV(`accounts-${todayLocal()}.csv`, headers, rows, 'accounts');", 'accounts'],
        ['src/Tabs/ContactsTab.jsx', "exportToCSV(`contacts-${todayLocal()}.csv`, headers, csvRows, 'contacts');", 'contacts'],
        ['src/Tabs/PipelineTab.jsx', "exportToCSV('pipeline.csv', headers, rows, 'pipeline');", 'pipeline'],
        ['src/Tabs/SalesManagerTab.jsx', "            ['Team total', '', '', period.label, teamQuota, teamClosed, teamCommit, '', Math.round(teamBest), '', teamPipe, teamAttain ?? '', teamPace.pacePct ?? '', '', '', '', ''],\n        ],\n        'forecast');", 'forecast'],
    ]) {
        assert.equal(count(read(f), call), 1, `${f}: exports as '${kind}', on its call`);
        assert.ok(kinds.includes(kind), `${kind}: a kind the server records`);
    }
    assert.equal(count(read('src/Tabs/AccountsTab.jsx') + read('src/Tabs/ContactsTab.jsx') + read('src/Tabs/PipelineTab.jsx') + read('src/Tabs/SalesManagerTab.jsx'), 'exportToCSV('), 4, 'the four calls, each pinned');
    const users = between(read('src/Tabs/settings/people/UsersDetail.jsx'), '    const handleExport = async () => {', '\n    };');
    order(users, 'if (exporting) return;', 'const askedOrg = requestOrg();', 'const rows = filteredUsers.map(cellsOf);',
        "const unrecorded = await recordExport({ kind: 'users', format: 'CSV', rows: rows.length });", 'if (!stillOrg(askedOrg)) return;',
        'if (unrecorded) { setExportError(unrecorded); return; }', 'new Blob([csvFile(checkedFields, rows)]');
    assert.ok(!users.includes('setTimeout(() => {') || !/setTimeout\(\(\) => \{[\s\S]*Blob/.test(users), 'REGRESSION: the file built on a timer — the old org\'s roster saved after a switch');
    const audit = read('src/Tabs/settings/audit/AuditDetail.jsx');
    const dl = between(audit, 'const downloadEvents = async (events, fmt) => {', '\n};');
    order(dl, 'const askedOrg = requestOrg();', "const unrecorded = await recordExport({ kind: 'audit', format: fmt, rows: events.length });",
        "if (!stillOrg(askedOrg)) return '';", 'if (unrecorded) return unrecorded;', 'const blob = new Blob([content], { type: mime });');
    order(between(audit, '    const exportAs = async (fmt) => {', '\n    };'), 'if (exportingRef.current) return;', 'exportingRef.current = true;',
        'const words = await downloadEvents(visible, fmt);', 'if (words) setExportError(words);', 'finally { exportingRef.current = false; }');
    assert.ok(audit.includes('<span style={{ flex:1 }}>{exportError}</span>'), 'the Audit log says a refusal, kept until its ✕');
    const usersPage = read('src/Tabs/settings/people/UsersDetail.jsx');
    order(between(usersPage, '            {exportError && (', '\n            )}'), '<span style={{ flex:1 }}>{exportError}</span>',
        `<button onClick={() => setExportError('')} aria-label="Close"`);   // Settings → Users too (the review): kept until its ✕
});

// ── FIELDS ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const cm = await imp('src/Tabs/settings/people/clerkMembers.js');

test('FIELDS: MFA is read by the member\'s Clerk id — a first-listed address that differs is still the member; an unlinked row by its email; Joined the membership\'s day or null — RUN', () => {
    const at = new Date(2026, 10, 3, 23, 30).getTime();   // late in the member's own day
    const data = { enrolledUsers: [{ userId: 'user_1', email: 'other@x.test', name: 'A', role: 'Admin', joinedAt: at }],
        notEnrolled: [{ userId: 'user_2', email: 'b@x.test', name: 'B', role: 'User', joinedAt: null }] };
    const byId = cm.clerkMembersOf(data);
    const byEmail = new Map([['other@x.test', true], ['b@x.test', false]]);
    assert.equal(cm.clerkMembersOf(null), null);
    assert.equal(cm.mfaOfMember({ clerkUserId: 'user_1', email: 'a@x.test' }, byId, byEmail), true, 'REGRESSION: a member whose first-listed address differs reads Unknown');
    assert.equal(cm.mfaOfMember({ clerkUserId: 'user_2', email: 'b@x.test' }, byId, byEmail), false);
    assert.equal(cm.mfaOfMember({ clerkUserId: 'user_9', email: 'b@x.test' }, byId, byEmail), null, 'a linked row Clerk does not list is not known — never another\'s by email');
    assert.equal(cm.mfaOfMember({ email: 'B@x.test' }, byId, byEmail), false, 'an unlinked row by its email, as before');
    assert.equal(cm.mfaOfMember({ clerkUserId: 'user_1' }, null, null), null, 'no answer read: not known');
    assert.equal(cm.joinedOfMember({ clerkUserId: 'user_1' }, byId), '2026-11-03', 'the member\'s own calendar day');
    assert.equal(cm.joinedOfMember({ clerkUserId: 'user_2' }, byId), null);
    assert.equal(cm.joinedOfMember({ email: 'b@x.test' }, byId), null);
    assert.equal(cm.joinedOfMember({ email: 'OTHER@x.test' }, byId), '2026-11-03', 'REGRESSION: an unlinked row read Unknown — by its email, as MFA is');
    assert.equal(cm.joinedOfMember({ clerkUserId: 'user_9', email: 'other@x.test' }, byId), null, 'a linked row never another\'s by email');
    assert.equal(cm.joinedOfMember({ clerkUserId: 'user_1' }, null), null);
    const fn = read('netlify/functions/clerk-mfa-status.mjs');
    // The membership's own day — never the Clerk account's, which another org's invite may have made (the review).
    assert.equal(count(fn, 'const joined  = allMembers[idx]?.createdAt;'), 1);
    assert.ok(!fn.includes('user.createdAt') && !fn.includes('u.createdAt'), 'REGRESSION: Joined read from the Clerk account');
    assert.ok(fn.includes('const record = { userId, email, name, role, hasMfa, joinedAt };'));
    assert.equal(count(fn, 'role: u.role, joinedAt: u.joinedAt }))'), 2, 'both lists send it');
});

test('FIELDS: the Users export — Last active gone; Phone, Title, Joined and MFA filled; Status and Role filters; the page promises only what happens', () => {
    const s = read('src/Tabs/settings/people/UsersDetail.jsx');
    const page = between(s, "    const fieldGroups = [", '    const handleExport = async () => {');
    assert.ok(!page.includes('Last active'), 'REGRESSION: Last active — nothing stores it');
    assert.ok(page.includes("{ group:'Status',   items:[['Status',true],['MFA',true],['Joined',false]] },"));
    assert.ok(page.includes("if (f === 'Phone') return u.phone || u.mobile || '';") && page.includes("if (f === 'Title') return u.title || '';"));
    assert.ok(page.includes("if (f === 'MFA') { const v = mfaOfMember(u, clerkById, mfaByEmail); return v === true ? 'On' : v === false ? 'Off' : 'Unknown'; }"));
    assert.ok(page.includes("if (f === 'Joined') return joinedOfMember(u, clerkById) || 'Unknown';"));
    assert.ok(page.includes("const filteredUsers = users.filter(u => (statusFilter === 'All' || exportStatusOf(u) === statusFilter) && (roleFilter === 'All' || u.role === roleFilter));"));
    assert.ok(s.includes('Each export is recorded in the audit log. The file is saved by your browser; nothing is kept on the server.'));
    assert.ok(!/LAST ACTIVE|lastActive|isStale|Last login/.test(s), 'REGRESSION: a last-active or last-login field nothing stores');
});

test('FIELDS: the Contacts export writes Buyer Persona (an id as its name); the Accounts export the stored day of the last touch', () => {
    const c = read('src/Tabs/ContactsTab.jsx');
    assert.ok(c.includes("const headers = ['First Name', 'Last Name', 'Company', 'Title', 'Email', 'Phone', 'Buyer Persona'];"));
    assert.ok(c.includes("personaNamed(c.buyerPersona)]);"));
    const personaNamed = new Function('settings', `${between(c, '        const personaNamed = (v) => {', '\n        };')}\n        };\nreturn personaNamed;`)({ buyerPersonas: [{ id: 'bp_1', name: 'Champion' }, 'Economic Buyer'] });
    assert.deepEqual([personaNamed('bp_1'), personaNamed('Economic Buyer'), personaNamed(''), personaNamed(undefined)], ['Champion', 'Economic Buyer', '', '']);
    const a = read('src/Tabs/AccountsTab.jsx');
    assert.ok(a.includes("w?.lastTouch?.day || '',   // the stored day"), 'REGRESSION: "3d ago" — wrong the next day');
    // Its figures are the row's (state §0.339): sub-accounts included, the file says how many, in the view's order.
    // Owner the owner alone, the Assign Rep its own column (state §0.356; Jeff, 14 Dec: "Separate columns").
    assert.ok(a.includes("const headers = ['Account Name', 'Industry', 'Owner', 'Assign Rep', 'Pipeline Revenue', 'Active Deals', 'Last Contact', 'Warmth', 'Sub-Accounts Included', 'Phone', 'Website'];"));
    assert.ok(a.includes("                ownerExportName(ownerShownOf(a, roster, 'account')),\n                a.assignedRep || '',\n"));
    assert.ok(a.includes('                w?.subAccounts || 0,'));
});

test('FIELDS: the Audit export — every field of each event, its time the instant as stored', () => {
    const s = read('src/Tabs/settings/audit/AuditDetail.jsx');
    assert.ok(s.includes("const EXPORT_COLS = ['timestamp', 'actor', 'userId', 'action', 'target', 'detail', 'cat', 'sev'];"));
    assert.ok(s.includes('const exportEventOf = (e) => ({ id: e.id, timestamp: e.rawTs, actor: e.actor, userId: e.userId, action: e.action, entityType: e.entityType, entityId: e.entityId, target: e.target, detail: e.detail, cat: e.cat, sev: e.sev });'));
    assert.equal(count(s, 'userId:     e.userId || null,'), 1, 'REGRESSION: the member who acted left out — two members of one name read as one');
    assert.ok(s.includes('content = JSON.stringify(events.map(exportEventOf), null, 2);') && s.includes("content = events.map(e => JSON.stringify(exportEventOf(e))).join("));
});

// ── RUNS ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const runs = await imp('netlify/functions/export-runs.mjs');
const maker = await imp('src/utils/runMaker.js');

test('RUNS: JSON leaves out the org\'s id; the formats are CSV and JSON; the maker said by name — RUN', () => {
    assert.deepEqual(runs.rowsForJson([{ id: 'a1', orgId: 'org_a', name: 'Acme' }]), [{ id: 'a1', name: 'Acme' }]);
    assert.deepEqual(runs.rowsForJson(null), []);
    assert.deepEqual([...runs.RUN_FORMATS], ['CSV', 'JSON']);
    // The maker by the roster's name: a Clerk id no member holds, or a member with no name, is null — never the id (the
    // grade: no run of the map held it).
    const roster = [{ clerkUserId: 'user_1', name: 'Pat Smith' }, { clerkUserId: null, name: 'Ghost' }, { clerkUserId: 'user_3', name: '' }];
    assert.deepEqual(runs.namedRuns([{ id: 'r1', triggeredBy: 'user_1' }, { id: 'r2', triggeredBy: 'user_2' }, { id: 'r3', triggeredBy: 'user_3' }, { id: 'r4', triggeredBy: null }], roster),
        [{ id: 'r1', triggeredBy: 'user_1', byName: 'Pat Smith' }, { id: 'r2', triggeredBy: 'user_2', byName: null }, { id: 'r3', triggeredBy: 'user_3', byName: null }, { id: 'r4', triggeredBy: null }],
        'REGRESSION: a maker who is no member named by their Clerk id');
    assert.deepEqual(runs.namedRuns([{ id: 'r1', triggeredBy: 'user_1' }], null), [{ id: 'r1', triggeredBy: 'user_1', byName: null }]);
    // Moved in §0.342 to _exportRun.mjs (export-runs.mjs re-exports it): the GET, the POST and a Run now name by the one map.
    assert.equal(count(read('netlify/functions/_exportRun.mjs'), '    return namedRuns(rows, roster);'), 1, 'the GET and POST name by the one map');
    assert.equal(count(read('netlify/functions/export-runs.mjs'), 'namedRuns(rows, roster)'), 0, 'no second copy');
    // A slot's run is the job's: never looked up as a member (its schedule names it on the screen).
    assert.deepEqual(runs.namedRuns([{ id: 'xr_1', triggeredBy: 'export-job' }], roster), [{ id: 'xr_1', triggeredBy: 'export-job' }]);
    assert.equal(maker.runByWords({ triggeredBy: null }), 'system');
    assert.equal(maker.runByWords({ triggeredBy: 'user_1' }), 'Not known', 'a name never read: never the Clerk id');
    assert.equal(maker.runByWords({ triggeredBy: 'user_1', byName: null }), 'Unknown member');
    assert.equal(maker.runByWords({ triggeredBy: 'user_1', byName: 'Pat Smith' }), 'Pat Smith');
});

test('RUNS: the POST refuses a body naming the run and a format it does not make, names the run and file by the screen\'s day within one of the server\'s, and names the maker', () => {
    const s = read('netlify/functions/export-runs.mjs');
    const post = between(s, "if (Object.prototype.hasOwnProperty.call(data, 'name')) {", 'filename:    `accelerep-export-${data.scope}-${day}.${ext}`,');
    // Moved in §0.342: the file by the one rule (buildExportFile), its record before it is handed over, the run read back
    // through the answers' shape (never its key), then named.
    order(post, 'An export run is named by the server, so a request may not name "name".', 'if (!RUN_FORMATS.includes(format)) {',
        'const day        = moveDayOf(data.today, new Date().toISOString().slice(0, 10));', 'const file       = await buildExportFile(orgId, data.scope, format);',
        'const name       = `Ad-hoc · ${data.scope} · ${day}`;', "await recordAuditAs(orgId, userId, { action: 'export.run',",
        '[shown] = await runsOut(orgId, { ids: [run.id], limit: 1 });', 'try { [shown] = await runsNamed([shown], orgId); }');
    // The GET names each maker; a failed name read still answers the runs, drawn "Not known" (the review: it was a 500
    // that emptied the page's schedules, runs and requests).
    order(s, '            let shown = rows;',
        "            try { shown = await runsNamed(rows, orgId); } catch (e) { console.warn('export-runs: the makers could not be named:', e.message); }",
        '            return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ runs: shown }) };');
    assert.ok(!s.includes('runs: await runsNamed('), 'REGRESSION: the name read awaited inside the answer');
    const ui = read('src/Tabs/settings/data/ExportDetail.jsx');
    assert.ok(ui.includes('body: JSON.stringify({ id, ...body, today: todayLocal() }),') && ui.includes('const key  = JSON.stringify(body);'),
        'the day beside the press, never in the held key');
    assert.equal(count(ui, 'runByWords('), 2, 'the header and each row');
    assert.ok(!/r\.triggeredBy \|\|/.test(ui), 'REGRESSION: a Clerk id drawn as who ran it');
});

// ── ROWS ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const leads = await imp('src/utils/leadImport.js');

test('ROWS: the lead import names each row by its row in the file — a blank line above counted; a repeat and a known lead each said — RUN', () => {
    // A blank line above the first lead too: every row's place among the kept rows differs from its row in the file.
    const file = 'First Name,Last Name,Email\n\nAnn,Lee,a@x.test\n\n,,\nBo,Ray,A@x.test\nCy,,c@x.test\n,,d@x.test\nDee,Fox,known@x.test\n';
    const rows = leads.leadRowsOf(parseCsv(file));
    const plan = leads.planLeadImport(rows, { firstName: 0, lastName: 1, email: 2 }, [{ email: 'KNOWN@x.test' }]);
    assert.deepEqual(plan.leads.map((l) => l.email), ['a@x.test', 'c@x.test']);
    assert.deepEqual(plan.errors, [
        "Row 6: repeats row 3's email (A@x.test)",
        'Row 8: missing first and last name',
        'Row 9: already a lead (known@x.test)',
    ], 'REGRESSION: a row named by its place among the rows kept');
    assert.equal(plan.added, 2);
    assert.equal(plan.duplicates.length, 2);
    assert.equal(plan.missingName.length, 1);
    assert.equal(leads.pastedTextRefusal('  '), 'Paste the CSV text first.');
    assert.ok(leads.pastedTextRefusal('a' + String.fromCharCode(9) + 'b').startsWith('This text is separated by tabs'));
    assert.equal(leads.pastedTextRefusal('a,b\nc,d'), '');
    // A spreadsheet's copy whose cell holds a comma is still tab-separated: read by its header line (the review).
    assert.ok(leads.pastedTextRefusal('First\tLast\tCompany\nAnn\tLee\tAcme, Inc.').startsWith('This text is separated by tabs'),
        'REGRESSION: a comma inside one cell let a tab-separated copy through, split on that comma');
    assert.ok(leads.pastedTextRefusal('\n\nFirst\tLast\nAnn\tLee').startsWith('This text is separated by tabs'), 'the header is the first line holding text');
    assert.equal(leads.pastedTextRefusal('First,Last,Note\nAnn,Lee,a\tb'), '', 'a comma header with a tab in a cell is CSV');
    const m = read('src/components/modals/LeadImportModal.jsx');
    // Typing only holds the text; the button reads it, refused in words before anything is parsed (the review: a pin
    // that no onChange calls parseCSV held nothing once the handler was named).
    assert.equal(count(m, 'onChange={e => setPasteText(e.target.value)}'), 1, 'the textarea only holds what is typed');
    assert.equal(count(m, '<button onClick={readPasted}'), 1, 'the button reads it');
    order(between(m, '    const readPasted = () => {', '\n    };'), 'const refused = pastedTextRefusal(pasteText);',
        'if (refused) { setParseError(refused); return; }', 'parseCSV(pasteText);');
    assert.equal(count(m, 'parseCSV(pasteText)'), 1, 'REGRESSION: pasted text parsed anywhere but on its button');
});

test('ROWS: the account Preview and its conflicts carry each record\'s row in the file; the team import\'s reasons name the row that claimed an email or a name — RUN', async () => {
    const { planAccountImport } = await imp('src/utils/importLinks.js');
    const plan = planAccountImport([{ name: 'Acme' }, { name: 'Beta' }, { name: 'Cora' }], [2, 5, 9], [{ id: 'a1', name: 'Beta' }]);
    assert.deepEqual(plan.rowNumbers, [2, 5, 9], 'aligned to the records kept');
    assert.deepEqual(plan.conflicts.map((c) => [c.incomingIndex, c.rowNumber]), [[1, 5]]);
    // With refused rows between them, each kept row still carries its own row; a conflict names it (the review).
    const sum = (p) => [p.rowNumbers, p.conflicts.map((x) => [x.incomingIndex, x.rowNumber]), p.refused.map((r) => r.rowNumber)];
    const L = await imp('src/utils/importLinks.js');
    assert.deepEqual(sum(planAccountImport([{ name: 'Acme' }, { name: 'Dup' }, { name: 'dup' }, { name: 'Cora' }, { name: 'Beta' }], [2, 5, 7, 9, 12],
        [{ id: 'x1', name: 'Dup' }, { id: 'x2', name: 'Beta' }])), [[2, 9, 12], [[2, 12]], [5, 7]], 'accounts: two rows on one account refused, the rest by their rows');
    assert.deepEqual(sum(L.planContactImport([{ firstName: 'A', lastName: 'B', email: 'a@x.test' }, { firstName: 'K', lastName: 'N', email: 'known@x.test' },
        { firstName: 'C', lastName: 'D', email: 'c@x.test' }], [2, 6, 9], [], [{ id: 'c1', email: 'known@x.test', firstName: 'K', lastName: 'N' }])),
        [[2, 6, 9], [[1, 6]], []], 'contacts: the duplicate by its row in the file');
    assert.deepEqual(sum(L.planDealImport([{ opportunityName: 'D1', account: 'Acme' }, { opportunityName: 'Old', account: 'Acme' },
        { opportunityName: 'X', account: 'Nowhere' }, { opportunityName: 'D2', account: 'Acme' }], [3, 7, 8, 11], [{ id: 'a1', name: 'Acme' }],
        [{ id: 'o1', opportunityName: 'Old', accountId: 'a1', account: 'Acme', stage: 'Proposal' }])),
        [[3, 7, 11], [[1, 7]], [8]], 'deals: a refused row between them moves no other row\'s number');
    const { userConflicts } = await imp('src/utils/userImport.js');
    const c = userConflicts([{ email: 'a@x.test', memberName: 'Al' }, { email: 'b@x.test', memberName: 'AL' }, { email: 'A@x.test', memberName: 'Zed' }],
        { roster: [], rowNumbers: [3, 7, 12] });
    assert.deepEqual(c.map((x) => [x.incomingIndex, x.rowNumber, x.matchReason]), [[1, 7, 'row 3 is also named "AL"'], [2, 12, "repeats row 3's email"]]);
    const m = read('src/components/modals/CsvImportModal.jsx');
    assert.ok(m.includes("<td style={{ ...tdStyle, color: T.inkMid }}>{previewMap.rowNumbers?.[idx] ?? '—'}</td>"), 'the Preview\'s Row');
    assert.equal(count(m, "{c.rowNumber ?? '—'}</td>"), 2, 'both conflict tables');
});

test('ROWS: territories — a name too long refused by its row before anything is sent, a row with no name said, a held name never asked; pain points — a first row read as a header only by its exact words — RUN', async () => {
    const t = await imp('src/utils/territoryImport.js');
    const long = 'x'.repeat(256);
    const held = 'y'.repeat(300);
    const plan = t.planTerritoryImport(parseCsv(`Name,Parent\nNorth,\n\n,East\n${long},\n${held},Z\n`), [{ id: 'terr_1', name: held }]);
    assert.deepEqual(plan.refused, ['Row 5: A territory name can be at most 255 characters.']);
    assert.deepEqual(plan.noName, [4]);
    assert.deepEqual([plan.added, plan.updated], [1, 1]);
    assert.equal(t.territoryImportWords(plan), 'Imported: 1 new territory, 1 territory updated. Skipped, no name: row 4.');
    assert.deepEqual(t.planTerritoryImport(parseCsv('Region\nx\n'), []), { error: 'CSV must include a "Name" column.' });
    // A name an earlier row gave, in any case, is skipped and said — never a second territory of one name (the review).
    const twice = t.planTerritoryImport(parseCsv('Name,Parent\nWest,North\nwest,South\n,x\n'), []);
    assert.deepEqual(twice.list.map((x) => [x.name, x.parent]), [['West', 'North']]);
    assert.deepEqual(twice.repeated, [3]);
    assert.equal(t.territoryImportWords(twice), 'Imported: 1 new territory, 0 territories updated. Skipped, no name: row 4. Skipped, a name an earlier row gave: row 3.');
    // Since §0.408 the stored list is changed in its place: two names in different capitals stay two, a plain-text entry is
    // kept, an empty cell changes nothing, and a name more than one entry fits is refused by its row.
    const { listShapeRefused } = await imp('src/utils/linkIds.js');
    const west = { id: 'w1', name: 'West', parent: 'NAM', rule: 'CA', ownerId: 'usr_1', repIds: ['usr_a'] }, low = { id: 'w2', name: 'west', parent: 'EU', rule: 'FR', ownerId: 'usr_2', repIds: ['usr_b'] };
    const stored = [west, 'Old One', low, 'Old Two'];
    const into = (csv, list = stored) => t.planTerritoryImport(parseCsv(csv), list);
    for (const [csv, want, counts] of [
        ['Name,Parent\nWest,APAC\n', [{ ...west, parent: 'APAC' }, 'Old One', low, 'Old Two'], [0, 1]],
        ['Name,Parent\nWest,A\nwest,B\n', [{ ...west, parent: 'A' }, 'Old One', { ...low, parent: 'B' }, 'Old Two'], [0, 2]],
        ['Name,Parent,Rule\nwest,,\n', stored, [0, 1]],
        ['Name\nWest\n', stored, [0, 1]],
    ]) {
        const got = into(csv);
        assert.deepEqual([got.list, [got.added, got.updated], got.refused], [want, counts, []], 'REGRESSION: a territory lost, or emptied, by an import — ' + csv);
        assert.equal(listShapeRefused('territories', got.list, stored), null);
    }
    const plain = into('Name,Rule\nold one,TX\nNew,\n');
    const { id, ...named } = plain.list[1];
    assert.ok(/^terr_/.test(id));
    assert.deepEqual([named, plain.list[3], plain.list.length], [{ name: 'Old One', parent: '', rule: 'TX', ownerId: '', repIds: [], status: 'Unassigned' }, 'Old Two', 5]);
    assert.equal(listShapeRefused('territories', plain.list, stored), null);
    assert.deepEqual(into('Name\nNew\nWEST\n').refused, ['Row 3: more than one territory is named "WEST" in different capitals — type the name exactly as listed.']);
    for (const typed of ['West', 'WEST']) assert.deepEqual(into('Name\n' + typed + '\n', [west, { ...west, id: 'w3' }]).refused, ['Row 2: more than one territory is named "' + typed + '" — rename one first.']);
    const terr = read('src/Tabs/settings/people/TerritoriesDetail.jsx');
    order(terr, 'if (plan.refused.length) { refuse([', 'const w = await writeSettings({ territories: updated }, { territories: listRev });', 'setImportNote({ words: territoryImportWords(plan), bad: false });');
    const p = await imp('src/utils/painPointImport.js');
    const real = p.planPainPointImport(parseCsv('Pain of manual entry,Slow quotes\nCost,Price\n,Orphan\n'), []);
    assert.deepEqual(real.groups.map((g) => g.cat), ['Pain of manual entry', 'Cost'], 'REGRESSION: a real first row dropped as a header');
    assert.deepEqual(real.noCategory, [3]);
    const headed = p.planPainPointImport(parseCsv('Category,Pain point\nCost,Price\n'), [{ cat: 'cost', items: ['price'] }]);
    assert.deepEqual([headed.added, headed.newCategories], [0, 0], 'the header skipped; an item held in any case not added twice');
    // A real first row that only starts like a header word is kept; a header in its other words is dropped (the review).
    assert.deepEqual(p.planPainPointImport(parseCsv('Forecasting,Pain in forecasting\nCost,Price\n'), []).groups.map((g) => g.cat), ['Forecasting', 'Cost']);
    assert.deepEqual(p.planPainPointImport(parseCsv('Categorization,Manual tags\n'), []).groups.map((g) => g.cat), ['Categorization']);
    for (const real of ['Category management', 'Categories of cost', 'Constructor', '__proto__']) assert.deepEqual(p.planPainPointImport(parseCsv(`${real},Orphaned tags\n`), []).groups, [{ cat: real, items: ['Orphaned tags'] }], real);
    assert.deepEqual(p.planPainPointImport(parseCsv('Categoryless,Orphaned tags\n'), []).groups.map((g) => g.cat), ['Categoryless'], 'the header word whole, never its start');
    for (const h of ['Category Name,Item', 'Categories,Items', 'Pain point category,Description', 'Category:,Why', 'Category *,Why', 'Category (required),Why']) {
        assert.deepEqual(p.planPainPointImport(parseCsv(`${h}\nCost,Price\n`), []).groups.map((g) => g.cat), ['Cost'], h);
    }
    // A name a deal would read as two is left out and named; one the saved library holds, and one already listed, ask nothing (§0.413).
    const lib = [{ cat: 'Cost', items: ['Old, held'] }];
    const comma = p.planPainPointImport(parseCsv('Cost,"Slow, late"\nCost,"old, HELD"\nTeam,"Old, held"\nNew,"A, B"\nCost,"No,space"\n'), lib, lib);
    assert.deepEqual(comma.groups, [{ cat: 'Cost', items: ['Old, held', 'No,space'] }, { cat: 'Team', items: ['Old, held'] }], 'REGRESSION: a name that reads as two on a deal taken, or a category made for it');
    assert.deepEqual([comma.comma, comma.added], [[1, 4], 2]);
    assert.equal(p.painPointImportWords(comma), 'From the file: 2 pain points added, 1 new category. Save changes to keep them. Skipped, a comma and a space in the name: rows 1, 4.');
    assert.equal(p.painPointImportWords(real),'From the file: 2 pain points added, 2 new categories. Save changes to keep them. Skipped, no category: row 3.');
});

test('WIRING: this file runs in the harness — in SUITES', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/export-records.test.mjs'), 'SUITES runs this file');
});

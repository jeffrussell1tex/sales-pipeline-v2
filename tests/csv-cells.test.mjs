// tests/csv-cells.test.mjs
//
// One rule for every CSV the app writes and reads (state §0.332; guide §18b164; OPEN_ITEMS "Left by §0.329" (g);
// Jeff, 4 Dec: "CSV formula guard"). A spreadsheet reads a cell that starts with =, +, -, @, a tab or a carriage
// return as a formula. Until §0.332 four writers built CSV with four cell escapes and none guarded one: Settings →
// Data's export (export-runs.mjs, its leads scope a web-form visitor's own fields), the tabs' exportToCSV (Accounts,
// Contacts, Pipeline, the forecast ledger), the Audit log's (a web-form lead's audit row names the visitor) and
// Settings → Users' (which doubled no quote, and wrote the same CSV under .xlsx and .json). Four importers parsed with
// four parsers, three of them line by line (a quoted line break broke the row) and the deal, account and contact
// import's dropping a doubled quote inside a cell; and Settings → Data wrote every timestamp in literal quotes.
//   RULE       csvCell, csvRow, csvText, cellText, cellOf, readsAsFormula: a formula's start guarded by an apostrophe,
//              a number alone written as it is (Jeff: "Leave plain numbers"), quoted as a spreadsheet reads it; the
//              writer and the reader ask one question of the same text (§0.332's review: "-5 " out guarded, in kept)
//   PARSE      parseCsv: quoted commas, line breaks and doubled quotes; a quote mid-cell the character itself (a stray
//              O"Neil swallowed every later row); LF, CRLF and a lone CR; Excel's row number with blank rows counted;
//              the guard's apostrophe taken off (Jeff: "Strip it on import")
//   ROUND TRIP every hard value written and read back as it was, trimmed as every imported cell is
//   SERVER     export-runs' rowsToCsv run: a timestamp its ISO instant, no quotes of JSON's; a formula guarded
//   WIRING     every file that writes, reads, takes or names a CSV, or joins or splits on a comma, named with what it
//              does: the writers build by csvText and the readers parse by parseCsv, imported from src/utils/csvCells.js
//              itself; each other file's marks pinned exactly; Settings → Users offers CSV alone (Jeff: "CSV only")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { ROOT } from './gates/engine.mjs';   // its import hooks fake the database, so export-runs loads as it runs

const read = (f) => readFileSync(new URL(f, ROOT), 'utf8');
const filesUnder = (dir) => readdirSync(new URL(dir, ROOT), { recursive: true })
    .map((f) => `${dir}/${String(f).split(String.fromCharCode(92)).join('/')}`)
    .filter((f) => /\.(m?js|jsx)$/.test(f));
const cells = await import(new URL('src/utils/csvCells.js', ROOT).href);
const { csvCell, csvRow, csvText, cellText, cellOf, readsAsFormula, parseCsv } = cells;
const TAB = String.fromCharCode(9);
const CR = String.fromCharCode(13);

test('RULE: a formula\'s start is guarded, a number alone is not, and a cell is quoted as a spreadsheet reads it', () => {
    for (const s of ['=1+1', '=HYPERLINK("https://evil.test","Click")', '+cmd', '-2+3', '@SUM(A1)', `${TAB}=1`, `${CR}=1`, ' =1', '+1 555-0100', '-', '+', '=', '@', '-1e5', '--1']) {
        assert.equal(readsAsFormula(s), true, s);
    }
    for (const s of ['-500', '+5', '3.25', '-0.50', '.5', '-.5', '500.', '-5 ', `+5${TAB}`, 'Acme', `${TAB}foo`, `${CR}foo`, "'=1", '', '1-2', 'a=b']) {
        assert.equal(readsAsFormula(s), false, s);
    }
    assert.equal(csvCell('=1+1'), "'=1+1");
    assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(csvCell('-2+3'), "'-2+3");
    assert.equal(csvCell('=HYPERLINK("x","y")'), `"'=HYPERLINK(""x"",""y"")"`, 'guarded, then quoted with its quotes doubled');
    assert.equal(csvCell(`${TAB}=1`), `'${TAB}=1`);
    assert.equal(csvCell("'=x"), "''=x", 'an apostrophe of its own before a formula is kept behind the guard\'s');
    assert.equal(csvCell("'Acme"), "'Acme");
    assert.equal(csvCell("'-500"), "'-500");
    assert.equal(csvCell(`${CR}=1`), `"'${CR}=1"`, 'a carriage return is quoted too');
    assert.equal(csvCell(' =1'), "' =1", 'a formula behind a space: a spreadsheet that trims computes it');
    assert.equal(csvCell(" '=1"), "' '=1");
    assert.equal(csvCell(-500), '-500', 'an amount stays a number');
    assert.equal(csvCell('-500.00'), '-500.00');
    assert.equal(csvCell('-5 '), '-5 ', 'a number with a space after it is a number still — never guarded on the way out and kept on the way in');
    assert.equal(csvCell(`+15551234567${TAB}`), `+15551234567${TAB}`);
    assert.equal(csvCell(TAB), TAB, 'whitespace alone is no formula');
    assert.equal(csvCell(`${TAB}foo`), `${TAB}foo`, 'nor a tab before plain text — the writer answers as readsAsFormula does');
    for (const s of ['=1', `${TAB}=1`, ' @x', `${TAB}foo`, '-5 ', 'Acme', '+1 555-0100', '-500', `${TAB}`]) {
        assert.equal(csvCell(s) === `'${s}`, readsAsFormula(s), `the writer guards exactly what readsAsFormula calls a formula: ${JSON.stringify(s)}`);
    }
    assert.equal(csvCell('+15551234567'), '+15551234567');
    assert.equal(csvCell('Acme, Inc'), '"Acme, Inc"');
    assert.equal(csvCell('Say "hi"'), '"Say ""hi"""');
    assert.equal(csvCell(`a${CR}b`), `"a${CR}b"`);
    assert.equal(csvCell('two\nlines'), '"two\nlines"');
    assert.equal(csvCell(null), '');
    assert.equal(csvCell(undefined), '');
    assert.equal(csvCell(0), '0');
    assert.equal(csvCell(false), 'false');
    assert.equal(cellText(new Date('2026-12-04T15:30:00.000Z')), '2026-12-04T15:30:00.000Z', 'a date its ISO instant — never in JSON\'s quotes');
    assert.equal(cellText(new Date('nope')), '');
    assert.equal(csvCell({ a: 1 }), '"{""a"":1}"');
    assert.equal(csvCell([1, 2]), '"[1,2]"');
    assert.equal(csvRow(['a', '=b', 'c,d']), 'a,\'=b,"c,d"');
    assert.equal(csvText(['Name', 'ARR'], [['=x', -5], ['Acme', 10]]), "Name,ARR\r\n'=x,-5\r\nAcme,10");
    assert.equal(csvText(['Only'], []), 'Only');
});

test('PARSE: one parser — quoted commas, line breaks and doubled quotes, LF or CRLF, Excel\'s row numbers, the guard taken off', () => {
    assert.deepEqual(parseCsv('a,b\n1,2'), [{ cells: ['a', 'b'], row: 1 }, { cells: ['1', '2'], row: 2 }]);
    assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [{ cells: ['a', 'b'], row: 1 }, { cells: ['1', '2'], row: 2 }]);
    assert.deepEqual(parseCsv(`a${CR}b${CR}${CR}c`).map((r) => [r.cells, r.row]), [[['a'], 1], [['b'], 2], [['c'], 4]], 'a lone CR ends a record (a Mac CSV), counted as Excel counts it');
    assert.deepEqual(parseCsv('"He said ""hi, there""",x').map((r) => r.cells), [['He said "hi, there"', 'x']], 'a doubled quote is one quote, and the comma after it stays in the cell');
    assert.deepEqual(parseCsv('"a ""b"" c",d').map((r) => r.cells), [['a "b" c', 'd']]);
    assert.deepEqual(parseCsv('"a","b,c",""').map((r) => r.cells), [['a', 'b,c', '']], 'each cell opens its own quotes');
    assert.deepEqual(parseCsv('a, "b,c"').map((r) => r.cells), [['a', 'b,c']], 'a quote after a space still opens the cell');
    assert.deepEqual(parseCsv('n,note\nA,"two\nlines"\nB,x').map((r) => r.cells), [['n', 'note'], ['A', 'two\nlines'], ['B', 'x']], 'a quoted line break stays in its cell');
    assert.deepEqual(parseCsv('First,Last,Co\nBob,O"Neil,Acme\nAmy,Lee,Beta\nCat,24" monitor,Gamma').map((r) => [r.cells, r.row]),
        [[['First', 'Last', 'Co'], 1], [['Bob', 'O"Neil', 'Acme'], 2], [['Amy', 'Lee', 'Beta'], 3], [['Cat', '24" monitor', 'Gamma'], 4]],
        'a quote mid-cell is the character itself — never swallows the rows after it (§0.332\'s review)');
    assert.deepEqual(parseCsv('"ab"c"d",e').map((r) => r.cells), [['abc"d"', 'e']], 'after a closed quote, a quote is the character');
    assert.deepEqual(parseCsv('First,Last,Co\nAnn,Lee,"Acme\nBob,Ray,Beta\nCat,Kim,Gamma').map((r) => [r.cells, r.row]),
        [[['First', 'Last', 'Co'], 1], [['Ann', 'Lee', '"Acme'], 2], [['Bob', 'Ray', 'Beta'], 3], [['Cat', 'Kim', 'Gamma'], 4]],
        'an opening quote that never closes is the character — never the rest of the file one cell (§0.332\'s second review)');
    assert.deepEqual(parseCsv('F,N\nAnn, "6 ft\nBob,ok').map((r) => r.cells), [['F', 'N'], ['Ann', '"6 ft'], ['Bob', 'ok']]);
    assert.deepEqual(parseCsv('a,"').map((r) => r.cells), [['a', '"']]);
    assert.deepEqual(parseCsv('x,"a\nb","c\nd').map((r) => [r.cells, r.row]), [[['x', 'a\nb', '"c'], 1], [['d'], 2]], 'a closed quote kept, the one after it the character');
    assert.deepEqual(parseCsv('h\n\nA\n  \nB').map((r) => r.row), [1, 3, 5], 'a blank record is counted, then left out');
    assert.deepEqual(parseCsv('h\n,,\n').map((r) => r.cells), [['h'], ['', '', '']], 'a record of empty cells is no blank line');
    assert.deepEqual(parseCsv("'=1+1,'-2+3,'-500,'Acme,  x  ").at(0).cells, ['=1+1', '-2+3', "'-500", "'Acme", 'x'], 'the apostrophe off a guarded cell only; trimmed');
    assert.deepEqual(parseCsv(`"'${TAB}=1"`).at(0).cells, ['=1'], 'the guard off, then trimmed as every cell is');
    assert.deepEqual(parseCsv(''), []);
    assert.deepEqual(parseCsv(null), []);
    assert.deepEqual(parseCsv('last,"row"').map((r) => r.cells), [['last', 'row']], 'a last record with no line break');
    assert.equal(cellOf("  '@x "), '@x');
    assert.equal(cellOf("'"), "'");
    assert.equal(cellOf("''=x"), "'=x", 'one apostrophe off, the typed one kept');
    assert.equal(cellOf("'-5 "), "'-5", 'a number is never guarded, so an apostrophe before one is the member\'s own');
    assert.equal(cellOf("' =1"), '=1');
    assert.equal(cellOf(undefined), '');
});

test('PARSE: linear — a record of many quoted cells and a cell of many quote marks read in one pass', () => {
    // §0.332's third review: a trim of the cell at every quote and a copy of the record at every opening quote made
    // these 73 s and 14 s (0.6 MB and 0.7 MB); one pass reads each in well under a second. The bound is generous.
    const many = 'h\r\n' + ',""'.repeat(200000);
    const marks = 'Notes\r\nx' + '12" pipe '.repeat(80000);
    for (const [what, text, cells] of [['200,000 quoted cells', many, 200001], ['80,000 inch marks in one cell', marks, 1]]) {
        const t0 = performance.now();
        const records = parseCsv(text);
        const ms = performance.now() - t0;
        assert.equal(records[1].cells.length, cells, what);
        assert.ok(ms < 3000, `${what}: ${Math.round(ms)} ms — read in one pass`);
    }
});

test('ROUND TRIP: every hard value written by csvText and read by parseCsv comes back as it was, trimmed as every imported cell is', () => {
    const values = ['=1+1', '=HYPERLINK("https://evil.test","Click")', '+1 555-0100', '-2+3', '@here', `${TAB}=x`, '-500', '+5', '3.25',
        'Acme, Inc', 'Say "hi", then go', 'two\nlines', `cr${CR}\nlf`, `lone${CR}cr`, "O'Brien", 'O"Neil', "'quoted'", '', 'plain', 'a,b,"c"', '"', '""', ',',
        "'=already", "''=twice", '-5 ', '+15551234567 ', `-1200.50${TAB}`, `${TAB} `, '\r\n', '-5\n', `${TAB}foo`, ' =1', " '=1", '  padded  '];
    const headers = ['Value', 'Twin'];
    const rows = values.map((v) => [v, `${v}`]);
    const back = parseCsv(csvText(headers, rows));
    assert.deepEqual(back.map((r) => r.cells), [headers, ...rows.map((r) => r.map((v) => v.trim()))], 'no apostrophe left on, none taken off a member\'s own');
    assert.deepEqual(back.map((r) => r.row), back.map((_, i) => i + 1), 'no record split, none joined');
});

test('SERVER: Settings → Data\'s export writes a timestamp as its instant and guards a visitor\'s formula', async () => {
    const { rowsToCsv } = await import(new URL('netlify/functions/export-runs.mjs', ROOT).href);
    const rows = [
        { id: 'lead_web_1', orgId: 'org_A', firstName: '=HYPERLINK("https://evil.test","Open")', company: '@Acme', estimatedArr: '-500.00', notes: { a: 1 }, createdAt: new Date('2026-12-04T15:30:00.000Z'), score: null },
        { id: 'lead_2', orgId: 'org_A', firstName: 'Ann', company: 'Smith, Jones & Co', estimatedArr: '1200.00', notes: null, createdAt: new Date('2026-12-03T09:00:00.000Z'), score: 72 },
    ];
    assert.equal(rowsToCsv(rows), [
        'id,firstName,company,estimatedArr,notes,createdAt,score',
        `lead_web_1,"'=HYPERLINK(""https://evil.test"",""Open"")",'@Acme,-500.00,"{""a"":1}",2026-12-04T15:30:00.000Z,`,
        'lead_2,Ann,"Smith, Jones & Co",1200.00,,2026-12-03T09:00:00.000Z,72',
    ].join('\r\n'));
    assert.equal(rowsToCsv([]), '');
    assert.equal(parseCsv(rowsToCsv(rows))[1].cells[1], rows[0].firstName, 'it reads back as typed');
});

// ── WIRING ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// What a file does with CSV, read from its parse: a `text/csv`, `.csv` or `csv` text (a writer's type or name, an
// importer's accept, a format); a text holding a doubled quote `""` (a cell's quoting); a comparison or a case with a
// comma (a parser's split); a row joined on a comma (a join, a template's `${a},${b}`, a `+ ','`) or cut on one (a
// split or a match on a comma or a pattern holding one); a file made (a Blob, an object URL, a download) — every
// writer the screens have makes one, however it joins its cells; a file taken (an input's or a drop's `files`, a file
// input, getAsFile) or read (a FileReader, a file's or blob's text()); and the module's calls — the module's only when
// imported by name from src/utils/csvCells.js itself. A comma is a literal, or a name a const binds to one.
const MODULE = 'src/utils/csvCells.js';
const API = ['csvText', 'csvRow', 'csvCell', 'parseCsv', 'cellOf', 'cellText', 'readsAsFormula'];
const walk = (n, fn) => {
    if (!n || typeof n.type !== 'string') return;
    fn(n);
    for (const k of Object.keys(n)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach((c) => walk(c, fn));
        else if (v && typeof v.type === 'string') walk(v, fn);
    }
};
const textsOf = (n) => (n.type === 'StringLiteral' ? [n.value]
    : n.type === 'TemplateLiteral' ? n.quasis.map((q) => q.value.cooked ?? q.value.raw)
    : n.type === 'RegExpLiteral' ? [n.pattern] : []);
const BS = String.fromCharCode(92);
// A comma alone: ", " joins a list for a sentence (sixty files), and a writer however it joins its cells makes a file.
const commaText = (t) => t === ',';
// A pattern that matches a comma: one outside a quantifier's braces and not escaped as something else.
const patternHasComma = (p) => p.split(BS + BS).join('').replace(/\{\d*,\d*\}/g, '').includes(',');
const literalComma = (a) => !!a && ((a.type === 'StringLiteral' && commaText(a.value))
    || (a.type === 'TemplateLiteral' && a.expressions.length === 0 && commaText(a.quasis[0].value.cooked)));
// An import's path from the importing file, as the bundler finds it (`./x` is `./x.js`).
export const resolvedFrom = (file, spec) => {
    if (!spec.startsWith('.')) return spec;
    const parts = file.split('/').slice(0, -1);
    for (const p of spec.split('/')) { if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); }
    const f = parts.join('/');
    return /\.(m?js|jsx)$/.test(f) ? f : `${f}.js`;
};
const isMember = (n, prop) => /MemberExpression$/.test(n.type)
    && ((!n.computed && n.property.name === prop) || (n.computed && n.property.type === 'StringLiteral' && n.property.value === prop));
export function csvMarks(src, file = 'src/x/y.js') {
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    const marks = new Set();
    const imported = new Set();
    const commaNames = new Set();
    walk(ast.program, (n) => { if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && literalComma(n.init)) commaNames.add(n.id.name); });
    const isComma = (a) => literalComma(a) || (!!a && a.type === 'Identifier' && commaNames.has(a.name));
    walk(ast.program, (n) => {
        if (n.type === 'ImportDeclaration' && resolvedFrom(file, n.source.value) === MODULE) {
            for (const s of n.specifiers) if (s.type === 'ImportSpecifier' && s.imported.name === s.local.name) imported.add(s.local.name);
        }
        for (const t of textsOf(n)) {
            if (/text\/csv/i.test(t)) marks.add('text/csv');
            if (/\.csv\b/i.test(t)) marks.add('.csv');
            if (/^csv$/i.test(t.trim())) marks.add("'csv'");
            if (t.includes('""')) marks.add('""');
        }
        if (n.type === 'BinaryExpression' && /^[!=]==?$/.test(n.operator) && [n.left, n.right].some(isComma)) marks.add("=== ','");
        if (n.type === 'SwitchCase' && isComma(n.test)) marks.add("=== ','");
        if (n.type === 'BinaryExpression' && n.operator === '+' && [n.left, n.right].some(isComma)) marks.add("joins on ','");
        if (n.type === 'TemplateLiteral' && n.quasis.some((q, i) => i > 0 && i < n.quasis.length - 1 && commaText(q.value.cooked))) marks.add("joins on ','");
        if (isMember(n, 'files')) marks.add('takes a file');
        if (n.type === 'ObjectPattern' && n.properties.some((p) => p.type === 'ObjectProperty' && !p.computed && (p.key.name === 'files' || p.key.value === 'files'))) marks.add('takes a file');
        if (n.type === 'JSXAttribute' && n.name.name === 'type' && n.value?.type === 'StringLiteral' && n.value.value === 'file') marks.add('takes a file');
        if (n.type === 'AssignmentExpression' && isMember(n.left, 'type') && n.right.type === 'StringLiteral' && n.right.value === 'file') marks.add('takes a file');
        if (n.type === 'NewExpression' && n.callee.type === 'Identifier' && n.callee.name === 'Blob') marks.add('makes a file');
        if (isMember(n, 'createObjectURL')) marks.add('makes a file');
        if (n.type === 'AssignmentExpression' && isMember(n.left, 'download')) marks.add('makes a file');
        if (n.type === 'JSXAttribute' && n.name.name === 'download') marks.add('makes a file');
        if (n.type === 'NewExpression' && n.callee.type === 'Identifier' && n.callee.name === 'FileReader') marks.add('reads a file');
        if (n.type === 'CallExpression' || n.type === 'OptionalCallExpression') {
            const c = n.callee;
            const member = /MemberExpression$/.test(c.type) && !c.computed;
            const name = c.type === 'Identifier' ? c.name : (member ? c.property.name : null);
            const arg = n.arguments[0];
            if (['readAsText', 'readAsBinaryString', 'readAsArrayBuffer', 'readAsDataURL'].includes(name)) marks.add('reads a file');
            if (name === 'getAsFile') marks.add('takes a file');
            if ((name === 'text' || name === 'arrayBuffer') && n.arguments.length === 0 && member && /file|blob|upload/i.test(src.slice(c.object.start, c.object.end))) marks.add('reads a file');
            if (member && name === 'join' && isComma(arg)) marks.add("joins on ','");
            if (member && name === 'split' && isComma(arg)) marks.add("splits on ','");
            if (member && ['split', 'match', 'matchAll'].includes(name) && arg?.type === 'RegExpLiteral' && patternHasComma(arg.pattern)) marks.add("splits on ','");
            if (c.type === 'Identifier' && API.includes(name)) marks.add(imported.has(name) ? `${name}()` : `${name}() not the module's`);
        }
    });
    return [...marks].sort();
}
// A file's code without its comments: a pin is held by code, never by a comment that repeats it.
const codeOf = (src) => {
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    let out = src;
    for (const c of [...ast.comments].reverse()) out = out.slice(0, c.start) + ' '.repeat(c.end - c.start) + out.slice(c.end);
    return out;
};
// The writers: each builds its file by csvText, imported from the module — the line that builds it pinned below.
const WRITERS = {
    'netlify/functions/export-runs.mjs': 'Settings → Data\'s export (rowsToCsv, run by SERVER), every column of a scope; the leads scope a web-form visitor\'s fields',
    'src/App.jsx': 'exportToCSV, the tabs\' one writer — Accounts, Contacts, Pipeline, the forecast ledger',
    'src/Tabs/settings/audit/AuditDetail.jsx': 'the Audit log\'s Export CSV (downloadEvents); a web-form lead\'s audit row names the visitor',
    'src/Tabs/settings/people/UsersDetail.jsx': 'Settings → Users → Export, CSV alone (Jeff, 4 Dec: "CSV only")',
};
const BUILDS = {
    'netlify/functions/export-runs.mjs': '    return csvText(allKeys, rows.map(r => allKeys.map(k => r[k])));',
    'src/App.jsx': "            const blob = new Blob([csvText(headers, rows)], { type: 'text/csv;charset=utf-8;' });",
    'src/Tabs/settings/audit/AuditDetail.jsx': "        content = csvText(EXPORT_COLS, events.map(e => EXPORT_COLS.map(c => (c === 'timestamp' ? e.rawTs : e[c]))));",
    'src/Tabs/settings/people/UsersDetail.jsx': "            const blob = new Blob([csvText(checkedFields, filteredUsers.map(cellsOf))], { type:'text/csv' });",
};
// The readers: each parses by parseCsv, imported from the module.
const READERS = {
    'src/components/modals/CsvImportModal.jsx': 'the account, contact, deal and member import — its row numbers from the parser',
    'src/components/modals/LeadImportModal.jsx': 'the lead import, a file or pasted text',
    'src/Tabs/settings/salesProcess/PainPointsDetail.jsx': 'Settings → Pain points → Import CSV',
    'src/Tabs/settings/people/TerritoriesDetail.jsx': 'Settings → Territories → Import CSV',
};
// A file that names, makes, takes or hands on a file and neither writes nor parses a CSV — its marks exactly, and why.
const NAMES_ONE = {
    'src/Tabs/AccountsTab.jsx': [['.csv'], 'the file name it hands exportToCSV'],
    'src/Tabs/ContactsTab.jsx': [['.csv'], 'the file name it hands exportToCSV'],
    'src/Tabs/PipelineTab.jsx': [['.csv'], 'the file name it hands exportToCSV'],
    'src/Tabs/SalesManagerTab.jsx': [['.csv'], 'the file name it hands exportToCSV'],
    'src/components/documents/DocumentUploadRail.jsx': [['.csv', 'takes a file'], 'a member\'s own upload may be a .csv — stored and served as uploaded, never written or parsed by the app'],
    'src/components/documents/RecordDocuments.jsx': [['takes a file'], 'a record\'s documents dropped on it — uploaded as they are, never parsed'],
    'src/components/documents/atoms.jsx': [["'csv'"], 'a document\'s type label'],
    'src/utils/documentsStorage.js': [["'csv'"], 'an upload\'s allowed types'],
    'netlify/functions/documents.mjs': [["'csv'"], 'an upload\'s allowed types'],
    'src/Tabs/settings/data/ExportDetail.jsx': [["'csv'", 'makes a file'], 'Settings → Data: the format picked; it saves the file the server built (rowsToCsv) as handed back'],
    'netlify/functions/export-schedules.mjs': [["'csv'"], 'an export schedule\'s stored format — nothing runs one (OPEN_ITEMS "Left by §0.332")'],
    'src/Tabs/settings/data/BackupDetail.jsx': [['makes a file', 'reads a file', 'takes a file'], 'a JSON backup saved as the server wrote it, and one read back (JSON.parse) — no CSV'],
    'src/Tabs/QuotesTab.jsx': [['makes a file'], 'a quote\'s PDF, as the server made it'],
    'src/Tabs/settings/data/FeaturesDetail.jsx': [['makes a file'], 'the feature settings as JSON'],
    'src/Tabs/settings/salesProcess/PipelinesDetail.jsx': [['makes a file'], 'the pipelines as JSON'],
};
// A doubled quote, or a comparison, join or split on a comma, that is no CSV — its marks exactly, and why.
const NOT_CSV = {
    'src/utils/dealEngagement.js': [["=== ','"], 'splits a list on its commas outside brackets — no file'],
    'netlify/functions/dispatch-jobs.mjs': [['""'], 'SQL: a jsonb empty string, `\'""\'::jsonb`'],
    'src/Tabs/DispatchTab.jsx': [["joins on ','"], 'an effect\'s dependency key of the listed ids; an rgba() colour'],
    'src/Tabs/ReportsTab.jsx': [["joins on ','"], 'an SVG path\'s points; a gradient\'s stops'],
    'src/Tabs/settings/salesProcess/shared.jsx': [["joins on ','"], 'an SVG point'],
    'src/components/layout/MeetingPrepPanel.jsx': [["splits on ','"], 'a meeting title\'s words'],
    'src/utils/contactDeals.js': [["splits on ','"], 'a deal\'s typed list of contact names'],
    'src/utils/oppText.js': [["splits on ','"], 'a typed list'],
    'src/Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx': [["splits on ','"], 'a template\'s typed equipment list'],
    'src/Tabs/settings/salesProcess/BuyerPersonasDetail.jsx': [["splits on ','"], 'a persona\'s typed lists'],
    'src/Tabs/settings/salesProcess/LeadScoringDetail.jsx': [["splits on ','"], 'a scoring rule\'s typed "in" values'],
    'netlify/functions/email-inbound.mjs': [["splits on ','"], 'an address header\'s parts'],
    'netlify/functions/_reportPromptShape.mjs': [["splits on ','"], 'a report filter\'s typed "in" values'],
};

test('WIRING: every file that writes, reads, takes or names a CSV does so through the one module, as named', () => {
    const files = [...filesUnder('src'), ...filesUnder('netlify/functions')];
    assert.ok(files.length >= 389, `files read: ${files.length} — a floor at its count (274 under src, 115 under netlify/functions, 4 Dec)`);
    const seen = {};
    for (const f of files) {
        if (f === MODULE) continue;
        const marks = csvMarks(read(f), f);
        if (marks.length) seen[f] = marks;
    }
    const named = { ...WRITERS, ...READERS, ...NAMES_ONE, ...NOT_CSV };
    assert.deepEqual(Object.keys(seen).sort(), Object.keys(named).sort(), 'a file that writes, reads, takes or names a CSV — name it, and build or parse it through src/utils/csvCells.js');
    for (const [f, marks] of Object.entries(seen)) {
        assert.ok(!marks.some((m) => m.endsWith("not the module's")), `${f}: ${marks.join(', ')} — the module's own, imported by name`);
        if (f in NOT_CSV) { assert.deepEqual(marks, NOT_CSV[f][0], `${f}: only what it is named for`); continue; }
        if (f in NAMES_ONE) { assert.deepEqual(marks, NAMES_ONE[f][0], `${f}: only what it is named for — a CSV built or parsed here goes through the module`); continue; }
        assert.ok(!['""', "=== ','", "joins on ','", "splits on ','"].some((m) => marks.includes(m)), `${f}: its own quoting, joining or parsing — the module's alone (${marks.join(', ')})`);
        if (f in WRITERS) assert.ok(marks.includes('csvText()'), `${f}: builds its file by csvText`);
        if (f in READERS) assert.ok(marks.includes('parseCsv()'), `${f}: parses by parseCsv`);
        if (marks.includes('makes a file')) assert.ok(f in WRITERS, `${f}: makes a file — a CSV is built by csvText`);
        if (marks.includes('reads a file') || marks.includes('takes a file')) assert.ok(f in READERS, `${f}: takes a file — a CSV is parsed by parseCsv`);
    }
    for (const [f, line] of Object.entries(BUILDS)) {
        assert.equal(codeOf(read(f)).split(line).length - 1, 1, `${f}: its file built by csvText, on its one line — in code, not a comment`);
    }
    const users = read('src/Tabs/settings/people/UsersDetail.jsx');
    // The export page whole, as parsed (its comments say why XLSX and JSON went): every text it draws or writes, every
    // name it binds or reads.
    let pageNode = null;
    walk(parse(users, { sourceType: 'module', plugins: ['jsx'] }).program, (n) => { if (n.type === 'VariableDeclarator' && n.id.name === 'UsersExportPage') pageNode = n; });
    assert.ok(pageNode, 'the export page');
    const texts = [];
    const names = [];
    walk(pageNode, (n) => {
        if (n.type === 'StringLiteral' || n.type === 'JSXText') texts.push(n.value);
        if (n.type === 'TemplateLiteral') texts.push(...n.quasis.map((q) => q.value.cooked ?? q.value.raw));
        if (n.type === 'Identifier') names.push(n.name);
    });
    assert.ok(texts.includes('Download CSV'), 'its button');
    assert.deepEqual(texts.filter((t) => /xlsx|json|ndjson/i.test(t)), [], 'Settings → Users → Export: CSV alone — no other format drawn or written');
    assert.deepEqual(names.filter((n) => /^(set)?(format|fmt)$/i.test(n)), [], 'no format to choose');
    const usersCode = codeOf(users);   // a pin is held by code, never by a comment repeating it (§0.332's third review)
    const page = usersCode.slice(usersCode.indexOf('const UsersExportPage'), usersCode.indexOf('const UsersPendingPage'));
    assert.ok(page.includes('a.download = `accelerep-users-${todayLocal()}.csv`;'), 'its file a .csv');
});

test('WIRING: the scan itself, on made-up sources', () => {
    const at = (s, f) => csvMarks(s, f);
    assert.deepEqual(at("import { csvText } from '../utils/csvCells.js'; const b = new Blob([csvText(h, r)], { type: 'text/csv' });", 'src/Tabs/X.jsx'), ['csvText()', 'makes a file', 'text/csv']);
    assert.deepEqual(at("import { parseCsv } from '../../../utils/csvCells'; parseCsv(t);", 'src/Tabs/settings/people/X.jsx'), ['parseCsv()'], 'a path without its .js is the module');
    assert.deepEqual(at("import { csvText } from './csvCells.js'; csvText(1);", 'src/Tabs/settings/people/X.jsx'), ["csvText() not the module's"], 'another file named csvCells is not the module');
    assert.deepEqual(at("const csvText = (h) => h; csvText(1);"), ["csvText() not the module's"], 'a copy of the name is not the module');
    assert.deepEqual(at("import { csvText as t } from '../utils/csvCells.js'; t(1); csvText(2);", 'src/Tabs/X.jsx'), ["csvText() not the module's"], 'a renamed import is not read as the module');
    assert.deepEqual(at("import { parseCsv as csvText } from '../utils/csvCells.js'; csvText(1);", 'src/Tabs/X.jsx'), ["csvText() not the module's"], 'one of its names bound to another of its functions is not that function');
    assert.deepEqual(at('const q = (s) => s.replace(/"/g, `""`);'), ['""']);
    assert.deepEqual(at("const q = (s) => '\"' + s.split('\"').join('\"\"') + '\"';"), ['""']);
    assert.deepEqual(at("for (const ch of s) if (',' === ch) n++;"), ["=== ','"]);
    assert.deepEqual(at("if (ch !== ',') cur += ch;"), ["=== ','"]);
    assert.deepEqual(at("switch (ch) { case ',': n++; }"), ["=== ','"]);
    assert.deepEqual(at("const line = cells.join(',');"), ["joins on ','"]);
    assert.deepEqual(at('const line = cells.join(`,`);'), ["joins on ','"]);
    assert.deepEqual(at("const line = names.join(', ');"), [], 'a list for a sentence — a writer that joins so is held by the file it makes');
    assert.deepEqual(at("const SEP = ','; const line = cells.join(SEP); if (ch === SEP) n++;"), ["=== ','", "joins on ','"], 'a comma by a name a const binds');
    assert.deepEqual(at('const row = `${r.name},${r.email}`;'), ["joins on ','"], 'a row by template');
    assert.deepEqual(at("const row = r.name + ',' + r.email;"), ["joins on ','"], 'a row by +');
    assert.deepEqual(at('const s = `${a}, then ${b}`; const t = `(${x},`;'), [], 'a comma in a sentence, or at a template\'s end, is no row');
    assert.deepEqual(at("const c = line.split(',');"), ["splits on ','"]);
    assert.deepEqual(at('const c = line.split(/\\s*,\\s*/);'), ["splits on ','"]);
    assert.deepEqual(at('const c = line.split(/ *, */);'), ["splits on ','"]);
    assert.deepEqual(at('const c = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);'), ["splits on ','"], 'the quote-aware split');
    assert.deepEqual(at('const c = line.match(/("[^"]*"|[^,]+)/g);'), ["splits on ','"]);
    assert.deepEqual(at('const m = t.match(/^(\\d{1,2}):(\\d{2,})$/);'), [], 'a quantifier\'s comma is no comma');
    assert.deepEqual(at("const c = line.split(';'); const d = ids.join(' ');"), [], 'another separator is no comma');
    assert.deepEqual(at("a.download = `x-${d}.csv`;"), ['.csv', 'makes a file']);
    assert.deepEqual(at("input.accept = '.CSV';"), ['.csv']);
    assert.deepEqual(at("const ext = 'csv'; a.download = `${n}.${ext}`;"), ["'csv'", 'makes a file'], 'a format named apart from its file name');
    assert.deepEqual(at("const t = 'CSV export';"), [], 'a word in a sentence is no format');
    assert.deepEqual(at('const b = new Blob([rows]);'), ['makes a file'], 'a file made, however its cells were joined');
    assert.deepEqual(at('const u = URL.createObjectURL(b);'), ['makes a file']);
    assert.deepEqual(at('const v = <a href={u} download="x">Save</a>;'), ['makes a file']);
    assert.deepEqual(at("a['download'] = name;"), ['makes a file']);
    assert.deepEqual(at('reader.readAsText(f);'), ['reads a file']);
    assert.deepEqual(at('reader.readAsArrayBuffer(f);'), ['reads a file']);
    assert.deepEqual(at('reader.readAsDataURL(f);'), ['reads a file']);
    assert.deepEqual(at('const r = new FileReader();'), ['reads a file']);
    assert.deepEqual(at('const t = await file.text();'), ['reads a file']);
    assert.deepEqual(at('const t = await blob.arrayBuffer();'), ['reads a file']);
    assert.deepEqual(at('const [f] = input.files; const t = await f.text();'), ['takes a file'], 'a file however named is taken from files');
    assert.deepEqual(at('drop(e.dataTransfer.files);'), ['takes a file']);
    assert.deepEqual(at('const f = e.target?.files?.[0];'), ['takes a file']);
    assert.deepEqual(at("const f = e.target['files'][0];"), ['takes a file']);
    assert.deepEqual(at('const { files } = e.target;'), ['takes a file']);
    assert.deepEqual(at('const f = e.dataTransfer.items[0].getAsFile();'), ['takes a file']);
    assert.deepEqual(at('const v = <input type="file" onChange={go} />;'), ['takes a file']);
    assert.deepEqual(at("input.type = 'file';"), ['takes a file']);
    assert.deepEqual(at("input.type = 'text'; const f = x.file;"), [], 'another input, a field named file');
    assert.deepEqual(at('const t = await res.text();'), [], 'an answer\'s text is no file');
    assert.deepEqual(at("const s = 'csvish'; const n = x.csvLines;"), [], 'a word is no file');
    assert.equal(codeOf('// csvText(h, r)\nconst a = 1; /* csvText(h, r) */').split('csvText(h, r)').length - 1, 0, 'a comment is no code — a pin it repeats is not held');
});

test('WIRING: this file runs in the harness — in SUITES', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/csv-cells.test.mjs'), 'SUITES runs this file');
});

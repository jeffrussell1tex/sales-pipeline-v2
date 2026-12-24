// tests/import-window.test.mjs — the one import window and the one column matcher (state §0.447).
//
// The lead import and the four other CSV imports each drew a window of their own. The lead import's four resize corners stood
// outside its box, so none of them took a press; the other's lower two lay over the body's scrollbar and its buttons. And the
// lead import matched its columns by a rule of its own: a blank header took First Name, "Name" both names, "Phone Ext" Phone.
// Both real windows are mounted here, walked through every step and read as they are drawn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { autoMapHeaders } from '../src/utils/csvAutoMap.js';
import { LEAD_FIELDS, leadColumnsOf } from '../src/utils/leadImport.js';
import { NOT_UTF8 } from '../src/utils/csvCells.js';
import { importOwnerWords } from '../src/utils/importRows.js';
import { emptyReceipt, receiptFromInsert, ImportError } from '../src/utils/importReceipt.js';

const { Lead, Csv, AppProvider } = bundleOf(`export { default as Lead } from './src/components/modals/LeadImportModal.jsx';
export { default as Csv } from './src/components/modals/CsvImportModal.jsx';
export { AppProvider } from './src/AppContext.jsx';`);
const NODE = { offsetWidth: 900, offsetHeight: 700, contains: () => false, addEventListener() {}, removeEventListener() {}, click() { NODE.clicked = true; }, getBoundingClientRect: () => ({ top: 0, left: 0, right: 900, bottom: 700, width: 900, height: 700 }) };
const APP = { escapeBlocked: () => false, canSeeAll: true, myIdHere: 'usr_1', activeOrgId: 'org_a', loads: { users: { read: true } } };
const fileOf = (text) => ({ arrayBuffer: async () => (typeof text === 'string' ? new TextEncoder().encode(text) : text).buffer });
/** An import that ends when the test says how. */
const held = () => { let end; const over = new Promise((yes, no) => { end = { yes, no }; }); return { over, ...end }; };

const open = (Window, props, app = {}) => {
    const pg = page(), closed = [];
    const s = mount(() => createElement(AppProvider, { value: { ...APP, ...app } }, createElement(Window, { onClose: () => closed.push(1), ...props })), { nodeOf: () => NODE });
    const divs = () => s.all((n) => n.type === 'div').map((n) => s.textOf(n));
    const button = (words) => s.one((n) => n.type === 'button' && s.textOf(n).includes(words), words);
    const escape = () => pg.fire('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
    const pickFile = async (text) => { s.one((n) => n.type === 'input' && n.props.type === 'file', 'the file input').props.onChange({ target: { files: [fileOf(text)] } }); await s.turns(); };
    return { s, pg, closed, divs, button, escape, pickFile, press: (words) => s.press(button(words)) };
};
const lead = (props = {}, app) => {
    const w = open(Lead, { onImport: async () => null, existingLeads: [], ...props }, app);
    return { ...w, paste: (text) => { w.s.type(w.s.one((n) => n.type === 'textarea', 'the paste box'), text); w.press('Read pasted text'); } };
};
const LISTS = { contacts: [], accounts: [], opportunities: [], users: [], teams: [], territories: [], stages: null };
const csv = (importType, props = {}, app) => open(Csv, { importType, ...LISTS, ...props }, app);

// ── Reading the window ──────────────────────────────────────────────────────────────────────────────────────────────

const isHandle = (n) => /-resize$/.test(n.props.style?.cursor || '');
const px = (v) => parseInt(v, 10);
/** The window's parts, as drawn: the box is the one that holds the corners. */
const partsOf = (s) => {
    const box = s.one((n) => n.children.some((c) => c.type && isHandle(c)), 'boxes holding a corner');
    const kids = box.children, first = kids.findIndex(isHandle);
    return { box, kids, corners: kids.slice(first), footer: kids[first - 1], body: kids[first - 2], header: kids[0], steps: kids[1] };
};
const footerWords = (s) => s.all((n) => n.type === 'button', partsOf(s).footer.children).map((n) => `${s.textOf(n)}${n.props.disabled ? ' (off)' : ''}`);
const stepsDrawn = (s) => s.all((n) => n.type === 'span', partsOf(s).steps.children).map((n) => `${s.textOf(n)}${n.props.style.fontWeight === '600' ? '*' : ''}`);
const cornersHold = (s, at) => {
    const { box, corners, footer, body, header } = partsOf(s);
    assert.deepEqual(corners.map((n) => n.props.style.cursor), ['nw-resize', 'ne-resize', 'se-resize', 'sw-resize'], `${at}: the four corners are the box's last children`);
    assert.equal(s.all(isHandle).length, 4, `${at}: and nowhere else`);
    assert.deepEqual([box.props.style.position, box.props.style.overflow], ['fixed', 'hidden'], `${at}: the box places them`);
    assert.deepEqual([body.props.style.overflowY, body.props.style.minHeight, body.props.style.flex], ['auto', 0, 1], `${at}: one box scrolls`);
    // The lower two lie in the footer, clear of its buttons: it is as tall as they are, and its sides are wider.
    const size = corners[2].props.style.height;
    assert.ok(footer.props.style.minHeight >= size && footer.props.style.flexShrink === 0 && px(footer.props.style.padding.split(' ')[1]) >= size, `${at}: a corner over the scrollbar or a button`);
    assert.ok(px(header.props.style.padding.split(' ')[1]) >= size, `${at}: a corner over the ×`);
};

// ── The windows ─────────────────────────────────────────────────────────────────────────────────────────────────────

const LEADS = 'First Name,Last Name,Company,Email,Lead Source,Status,Score,Amount\nAnn,One,Acme,ann@x.test,LinkedIn,New,80,1200\nBo,Two,,bo@x.test,,,,';
const CONTACTS = 'First Name,Last Name,Email\nAnn,One,ann@x.test\nBo,Two,bo@x.test';
const HELD_CONTACT = { id: 'c1', orgId: 'org_a', firstName: 'Ann', lastName: 'One', email: 'ann@x.test' };

test('IW1, IW2 the lead import, step by step: four corners that take a press, each step\'s buttons in the footer — RUN', async () => {
    const run = held(), w = lead({ onImport: () => run.over }), { s } = w;
    const at = (step, words, row) => { cornersHold(s, step); assert.deepEqual([footerWords(s), stepsDrawn(s)], [words, row], step); };
    at('Upload', ['Cancel'], ['Upload*', 'Map Columns', 'Preview', 'Done']);
    w.paste(LEADS);
    at('Map Columns', ['← Back', 'Preview Import →'], ['Upload', 'Map Columns*', 'Preview', 'Done']);
    w.press('Preview Import');
    at('Preview', ['← Back', '✓ Import 2 Leads'], ['Upload', 'Map Columns', 'Preview*', 'Done']);
    w.press('✓ Import');
    assert.deepEqual(footerWords(s), ['← Back (off)', 'Importing… (off)'], 'REGRESSION (§0.447): Back, Back, Cancel closed the window over its import');
    // Nothing closes it while its import is out.
    assert.equal(w.button('×').props.disabled, true);
    w.button('×').props.onClick(); w.escape();
    assert.deepEqual(w.closed, [], 'REGRESSION: closed over an import that is out');
    run.yes(null); await s.turns();
    at('Done', ['Done'], ['Upload', 'Map Columns', 'Preview', 'Done*']);
    w.escape(); w.press('×'); w.press('Done');
    assert.equal(w.closed.length, 3);
});

test('IW1, IW2 the contacts import, step by step, with a duplicate to settle — RUN', async () => {
    const run = held(), w = csv('contacts', { contacts: [HELD_CONTACT], onImportContacts: () => run.over }), { s } = w;
    const at = (step, words, row) => { cornersHold(s, step); assert.deepEqual([footerWords(s), stepsDrawn(s)], [words, row], step); };
    at('Upload', ['Cancel'], ['Upload*', 'Mapping', 'Preview', 'Results']);
    await w.pickFile(CONTACTS);
    at('Mapping', ['← Back', 'Preview Import →'], ['Upload', 'Mapping*', 'Preview', 'Results']);
    w.press('Preview Import');
    at('Preview', ['← Back', 'Check for Duplicates →'], ['Upload', 'Mapping', 'Preview*', 'Results']);
    w.press('Check for Duplicates');
    at('Conflicts', ['← Back', 'Import 1 contact →'], ['Upload', 'Mapping', 'Preview', 'Conflicts*', 'Results']);
    const pick = s.one((n) => n.type === 'select' && n.children.some((o) => o.props?.value === 'overwrite'), 'the row\'s own choice');
    assert.ok(s.one((n) => n.type === 'div' && n.props.style?.overflowX === 'auto' && s.all((x) => x === pick, n.children).length, 'the box it scrolls sideways in'), 'cut off on a phone');
    w.press('Import 1 contact');
    assert.deepEqual(footerWords(s), ['← Back (off)', 'Saving… (off)'], 'REGRESSION (§0.447): Back, Back, Cancel closed the window over its import');
    w.button('×').props.onClick(); w.escape();
    assert.deepEqual(w.closed, [], 'REGRESSION: closed over an import that is out');
    run.yes({ ...emptyReceipt(), attempted: 1, failed: 1 }); await s.turns();
    at('Results', ['← Back', 'Close'], ['Upload', 'Mapping', 'Preview', 'Conflicts', 'Results*']);
    w.press('Close');
    assert.equal(w.closed.length, 1);
});

test('IW2 the holds: nothing to import, a team not read, invitations with nobody to invite, rows that may have saved — RUN', async () => {
    const none = csv('contacts');
    await none.pickFile('First Name,Last Name,Email\n,,ann@x.test');
    none.press('Preview Import');
    assert.deepEqual(footerWords(none.s), ['← Back', 'Check for Duplicates → (off)']);

    const unread = csv('contacts', {}, { loads: {} });
    await unread.pickFile(CONTACTS);
    unread.press('Preview Import');
    assert.deepEqual(footerWords(unread.s), ['← Back', 'Check for Duplicates → (off)'], 'the choice of owner cannot be shown yet');

    const sent = [];
    const team = csv('users', { users: [{ id: 'u1', name: 'Ann One', email: 'ann@x.test', active: true }], onImportUsers: async (v) => { sent.push(v.length); return { receipt: { ...emptyReceipt(), attempted: 1, created: 1 }, refusals: [] }; } });
    await team.pickFile('Email\nann@x.test\nbo@x.test');
    team.press('Preview Import');
    assert.deepEqual(footerWords(team.s), ['← Back', 'Review →']);
    team.press('Review');
    cornersHold(team.s, 'Review');
    assert.deepEqual(footerWords(team.s), ['← Back', 'Send 1 invitation →']);
    team.press('Send 1 invitation'); await team.s.turns();
    assert.deepEqual(sent, [1]);
    const nobody = csv('users', { users: [{ id: 'u1', name: 'Ann One', email: 'ann@x.test', active: true }] });
    await nobody.pickFile('Email\nann@x.test');
    nobody.press('Preview Import'); nobody.press('Review');
    assert.deepEqual(footerWords(nobody.s), ['← Back', 'Send 0 invitations → (off)']);

    // An import sent from the Preview, and invitations from the Review: no way back while either is out.
    const out = held(), straight = csv('contacts', { onImportContacts: () => out.over });
    await straight.pickFile(CONTACTS);
    straight.press('Preview Import'); straight.press('Check for Duplicates');
    assert.deepEqual(footerWords(straight.s), ['← Back (off)', 'Checking… (off)']);
    const away = held(), inviting = csv('users', { onImportUsers: () => away.over });
    await inviting.pickFile('Email\nbo@x.test');
    inviting.press('Preview Import'); inviting.press('Review'); inviting.press('Send 1 invitation');
    assert.deepEqual(footerWords(inviting.s), ['← Back (off)', 'Sending… (off)']);

    // Rows that may have saved: no way back to a second Import.
    const maybe = csv('contacts', { onImportContacts: async () => ({ ...emptyReceipt(), attempted: 2, maybe: 2 }) });
    await maybe.pickFile(CONTACTS);
    maybe.press('Preview Import'); maybe.press('Check for Duplicates'); await maybe.s.turns();
    assert.deepEqual(footerWords(maybe.s), ['Close']);
    const clean = csv('contacts', { onImportContacts: async () => ({ ...emptyReceipt(), attempted: 2, created: 2 }) });
    await clean.pickFile(CONTACTS);
    clean.press('Preview Import'); clean.press('Check for Duplicates'); await clean.s.turns();
    assert.deepEqual(footerWords(clean.s), ['Done']);
});

test('IW2 the second press of a double-click never reaches the button the first one\'s step put there — RUN', () => {
    const w = lead(), { footer } = partsOf(w.s);
    const stopped = (detail) => { let n = 0; footer.props.onClickCapture({ detail, stopPropagation: () => { n++; } }); return n; };
    assert.deepEqual([stopped(0), stopped(1), stopped(2), stopped(3)], [0, 0, 1, 1], 'a key\'s press and a first press pass');
});

test('IW1 a mapping row fits the window whatever its headers: the middle track and its select may shrink — RUN', async () => {
    const wide = 'x'.repeat(200), rows = [];
    const l = lead(); l.paste(`First Name,Last Name,${wide}\nAnn,One,2`); rows.push([l, LEAD_FIELDS.length]);
    const c = csv('contacts'); await c.pickFile(`First Name,Last Name,${wide}\nAnn,One,2`); rows.push([c, 15]);
    for (const [w, n] of rows) {
        const selects = w.s.all((x) => x.type === 'select');
        assert.equal(selects.length, n);
        for (const x of selects) assert.deepEqual([x.props.style.width, x.props.style.minWidth], ['100%', 0]);
        const grids = w.s.all((x) => x.children.some((k) => k.type === 'select'));
        for (const g of grids) assert.equal(g.props.style.gridTemplateColumns, '180px minmax(0, 1fr) 104px');
        // A phone's window: the label above its select, which had 18 px left beside it.
        for (const at of [375, 560]) { w.pg.size(at, 700); w.pg.fire('resize'); await w.s.turns();
        for (const g of w.s.all((x) => x.children.some((k) => k.type === 'select'))) assert.deepEqual([g.props.style.gridTemplateColumns, g.children[0].props.style.gridColumn], ['minmax(0, 1fr) 104px', '1 / -1'], 'REGRESSION (§0.447): no room for a word in a phone\'s column picker'); }
    }
});

// ── What the lead import did, it does (one test a line of the design's list) ─────────────────────────────────────────

test('IW3 its title and the line under it; on top of the draggable windows it takes the Escape, under a layer it does not — RUN', () => {
    const w = lead();
    const { header } = partsOf(w.s);
    assert.equal(w.s.textOf(header), 'Import Leads from CSV Upload a CSV file to bulk-import leads ×');
    w.escape(); assert.equal(w.closed.length, 1);
    const under = lead({}, { escapeBlocked: () => true });
    under.escape(); assert.equal(under.closed.length, 0);
});

test('IW3 a file chosen or dropped is read, or refused in words: not UTF-8, not readable, no rows — RUN', async () => {
    const w = lead(), { s } = w;
    const input = () => s.one((n) => n.type === 'input' && n.props.type === 'file', 'the file input');
    assert.equal(input().props.accept, '.csv,text/csv');
    const zone = () => s.one((n) => typeof n.props.onDrop === 'function', 'the drop zone');
    assert.equal(s.textOf(zone()), '📄 Click to upload or drag & drop CSV files only');
    NODE.clicked = false; zone().props.onClick(); assert.equal(NODE.clicked, true, 'a press opens the file picker');
    await w.pickFile(new Uint8Array([0x4e, 0xe9, 0x65]));
    assert.ok(w.divs().includes(NOT_UTF8));
    input().props.onChange({ target: { files: [{ arrayBuffer: async () => { throw new Error('x'); } }] } }); await s.turns();
    assert.ok(w.divs().includes('Failed to read file.') && !w.divs().includes(NOT_UTF8));
    await w.pickFile('First Name,Last Name');
    assert.ok(w.divs().includes('CSV must have a header row and at least one data row.'));
    zone().props.onDrop({ preventDefault() {}, currentTarget: { style: {} }, dataTransfer: { files: [fileOf(LEADS)] } }); await s.turns();
    assert.ok(s.text().includes('Found 2 rows and 8 columns . Map your CSV columns to lead fields below.'), 'a dropped file is read');
});

test('IW3 pasted text is read on its button alone, a spreadsheet\'s copy refused in words; the columns are named — RUN', () => {
    const w = lead(), { s } = w, box = () => s.one((n) => n.type === 'textarea', 'the paste box');
    assert.equal(w.button('Read pasted text').props.disabled, true);
    s.type(box(), LEADS);
    assert.ok(s.text().includes('Or paste CSV content directly:'), 'nothing is read as it is typed');
    s.type(box(), 'First Name\tLast Name\nAnn\tOne'); w.press('Read pasted text');
    assert.ok(s.text().includes('This text is separated by tabs'));
    const chips = s.one((n) => n.type === 'div' && n.children.length === LEAD_FIELDS.length && n.children.every((c) => c.type === 'span'), 'the chips');
    assert.deepEqual(chips.children.map((c) => s.textOf(c)), LEAD_FIELDS.map((f) => `${f.label}${f.required ? ' *' : ''}`));
    assert.ok(w.divs().includes("* Required. A row whose email is already a lead, or repeats an earlier row's, is skipped and named on the Preview. Imported leads run no automations and no webhooks."));
});

test('IW3 the mapping: every field with its column, an example from the first row and how sure; Preview off, and why, until both names are mapped — RUN', () => {
    const w = lead(), { s } = w;
    w.paste('Given Name,Phone 2,Extra\nAnn,713,x');
    const row = (label) => { const g = s.one((n) => n.children.some((c) => c.type === 'label' && s.textOf(c) === label), label); return { select: g.children[1], sure: s.textOf(g.children[2]) }; };
    assert.deepEqual(row('First Name *').select.children.map((o) => s.textOf(o)), ['— Skip this field —', 'Given Name (e.g. "Ann")', 'Phone 2 (e.g. "713")', 'Extra (e.g. "x")']);
    assert.deepEqual([row('First Name *').select.props.value, row('First Name *').sure, row('Phone').sure, row('Last Name *').select.props.value, row('Last Name *').sure], [0, '100%', '72%', '', '']);
    const WHY = 'Map First Name and Last Name to go on.';
    assert.deepEqual(footerWords(s), ['← Back', 'Preview Import → (off)']);
    assert.ok(s.textOf(partsOf(s).footer).startsWith(WHY), 'said beside the button');
    s.type(row('Last Name *').select, '2');
    assert.deepEqual([footerWords(s), row('Last Name *').select.props.value, row('Last Name *').sure, s.text().includes(WHY)], [['← Back', 'Preview Import →'], 2, '100%', false]);
    s.type(row('Phone').select, '1');
    assert.equal(row('Phone').sure, '100%', 'a column picked by hand is sure');
    s.type(row('First Name *').select, '');
    assert.deepEqual([footerWords(s)[1], row('First Name *').sure], ['Preview Import → (off)', '']);
    w.press('← Back');
    assert.ok(s.text().includes('Expected CSV columns'), 'back to the upload');
});

test('IW3 a column picked by hand in the other imports: sure, and every other field as it was; a tick on each step done — RUN', async () => {
    const w = csv('contacts'), { s } = w;
    await w.pickFile('First Name,Last Name,Phone 2,Extra\nAnn,One,713,x');
    const rows = () => s.all((n) => n.children.some((c) => c.type === 'select')).map((g) => [s.textOf(g.children[0]), g.children[1].props.value, s.textOf(g.children[2])]);
    const was = rows(), phone = was.findIndex(([, v]) => v === 2);
    assert.equal(was[phone][2], '72%');
    s.type(s.all((n) => n.type === 'select')[phone], '3');
    assert.deepEqual(rows(), was.map((r, i) => (i === phone ? [r[0], 3, '100%'] : r)));
    assert.deepEqual(s.all((n) => n.type === 'div' && n.props.style?.borderRadius === '50%', partsOf(s).steps.children).map((n) => s.textOf(n)), ['✓', '2', '3', '4']);
});

test('IW3 the Preview: whose the leads are, the counts, the rows left out, ten rows drawn — RUN', () => {
    const w = lead({ existingLeads: [{ email: 'held@x.test' }] }), { s } = w;
    const rows = Array.from({ length: 12 }, (_, i) => `A${i},Z,Co${i},a${i}@x.test,Web,New,80,1200`);
    w.paste(['First Name,Last Name,Company,Email,Source,Status,Score,Est. ARR', ...rows, 'H,H,,held@x.test,,,,', ',,No Name,n@x.test,,,,', ...Array.from({ length: 5 }, () => 'D,D,,a1@x.test,,,,')].join('\n'));
    w.press('Preview Import');
    const divs = w.divs();
    assert.ok(divs.includes(importOwnerWords('leads', true)));
    assert.ok(divs.includes('12 Will Import 6 Duplicates 1 Missing name'));
    assert.equal(divs.filter((t) => t.startsWith('• Row ')).length, 5);
    assert.ok(divs.includes('Rows with issues (will be skipped):') && divs.includes('• Row 14: already a lead (held@x.test)') && divs.includes('...and 2 more'));
    assert.deepEqual(s.all((n) => n.type === 'th').map((n) => s.textOf(n)), ['Name', 'Company', 'Email', 'Source', 'Status', 'Score', 'Est. ARR']);
    const drawn = s.all((n) => n.type === 'tr').map((n) => n.children.map((c) => s.textOf(c)));
    assert.deepEqual([drawn.length, drawn[1], drawn[11]], [12, ['A0 Z', 'Co0', 'a0@x.test', 'Web', 'New', '80', '$1,200'], ['...and 2 more']]);
});

test('IW3 a file whose every row is left out imports nothing: Import is off, and the Preview says so — RUN', () => {
    const w = lead({ existingLeads: [{ email: 'ann@x.test' }] });
    w.paste('First Name,Last Name,Email\nAnn,One,ann@x.test');
    w.press('Preview Import');
    assert.ok(w.divs().includes('No valid leads to import.'));
    assert.ok(!w.s.text().includes(importOwnerWords('leads', true)));
    assert.deepEqual(footerWords(w.s), ['← Back', '✓ Import 0 Leads (off)']);
});

test('IW3 the plan is the one taken at the Preview press, and what is sent — RUN', async () => {
    const sent = [];
    const props = { existingLeads: [], onImport: async (leads) => { sent.push(leads); return { ...emptyReceipt(), attempted: 2, created: 2 }; } };
    const w = lead(props);
    w.paste(LEADS); w.press('Preview Import');
    props.existingLeads.push({ email: 'ann@x.test' });
    w.press('✓ Import'); await w.s.turns();
    assert.deepEqual(sent[0].map((l) => [l.firstName, l.lastName, l.company, l.email, l.source, l.status, l.score, l.estimatedARR, l._row]),
        [['Ann', 'One', 'Acme', 'ann@x.test', 'LinkedIn', 'New', 80, 1200, 2], ['Bo', 'Two', '', 'bo@x.test', 'CSV Import', 'New', 50, 0, 3]]);
});

test('IW3 the Results: complete, or partly with how many did not save, the owners and the rows skipped; no second Import. None landed: Preview says why, and it may be tried again — RUN', async () => {
    const run = async (onImport, text = LEADS) => { const w = lead({ onImport }); w.paste(text); w.press('Preview Import'); w.press('✓ Import'); await w.s.turns(); return w; };
    const text = `${LEADS}\nC,C,,ann@x.test,,,,`;
    const done = await run(async () => ({ ...emptyReceipt(), attempted: 2, created: 2, unmatchedOwners: ['Jon Smith'] }), text);
    assert.ok(done.divs().includes('2 Leads Imported 1 Skipped') && done.s.text().includes('Import Complete') && done.s.text().includes('Jon Smith'));
    assert.ok(done.divs().includes("Skipped rows: Row 4: repeats row 2's email (ann@x.test)"));
    assert.deepEqual(footerWords(done.s), ['Done']);

    const part = await run(async () => { throw new ImportError(receiptFromInsert({ landed: [{ id: 'l1' }], failed: [{ id: 'l2' }], attempted: 2 }), 'lead'); }, text);
    assert.ok(part.divs().includes('1 Lead Imported 1 Did Not Save 1 Skipped') && part.s.text().includes('Partially Imported'));
    assert.deepEqual(footerWords(part.s), ['Done'], 'no second Import over leads that landed');

    let tries = 0;
    const failed = await run(async () => { if (tries++) return { ...emptyReceipt(), attempted: 2, created: 2 }; throw new TypeError('Failed to fetch'); });
    assert.ok(failed.divs().includes('Import failed — The server could not be reached.'));
    failed.press('← Back'); failed.press('Preview Import');
    assert.equal(failed.s.text().includes('Import failed'), false, 'a new Preview has sent nothing');
    assert.deepEqual([footerWords(failed.s), stepsDrawn(failed.s)[2]], [['← Back', '✓ Import 2 Leads'], 'Preview*']);
    failed.press('✓ Import'); await failed.s.turns();
    assert.deepEqual([tries, footerWords(failed.s), failed.s.text().includes('Import failed')], [2, ['Done'], false]);
});

// ── The matcher ─────────────────────────────────────────────────────────────────────────────────────────────────────

const columnsOf = (headers) => Object.fromEntries(Object.entries(leadColumnsOf(headers).mapping).map(([k, i]) => [k, headers[i]]));

test('IW4 a lead file\'s columns: its own labels, other systems\' names for them, and none guessed from a blank or half a word', () => {
    const own = LEAD_FIELDS.map((f) => f.label);
    assert.deepEqual(columnsOf(own), Object.fromEntries(LEAD_FIELDS.map((f) => [f.key, f.label])));
    const alone = (h) => Object.keys(leadColumnsOf([h]).mapping).join();
    const FOUND = { firstName: ['First', 'Given Name', 'FName', 'Forename'], lastName: ['Last', 'Surname', 'LName'], company: ['Company Name', 'Account Name', 'Organization'], title: ['Title', 'Job Title', 'Position'],
        email: ['E-mail', 'Email Address', 'Work Email', 'Email 2', 'Personal Email'], phone: ['Phone Number', 'Telephone', 'Work Phone', 'Business Phone', 'Mobile', 'Mobile Phone', 'Cell', 'Home Phone', 'Other Phone'],
        source: ['Lead Source', 'Original Source'], status: ['Lead Status'], score: ['Lead Score', 'Lead Score (0-100)'], estimatedARR: ['Est. ARR', 'Est ARR', 'ARR', 'Annual Recurring Revenue', 'Deal Value', 'Amount', 'Value'],
        assignedTo: ['Assigned To', 'Assigned', 'Assigned Rep', 'Owner', 'Lead Owner', 'Contact Owner', 'Sales Rep'], notes: ['Note'] };
    assert.deepEqual(Object.entries(FOUND).flatMap(([key, hs]) => hs.filter((h) => alone(h) !== key).map((h) => `${h}: ${alone(h)}`)), []);
    assert.deepEqual(['', ' ', 'Name', 'Full Name', 'Email Opt Out', 'Phone Ext', 'Lead', 'No', 'To', 'ID', 'Fax'].filter((h) => alone(h)).map((h) => `${h}: ${alone(h)}`), []);
    assert.deepEqual(['Lead Source', 'Lead Status', 'Lead Score', 'Est. ARR', 'Lead Owner', 'Assigned Rep'].map((h) => Object.values(leadColumnsOf([h]).confidence)), [[1], [1], [1], [1], [1], [1]], 'its own names for them are sure');
    assert.equal(columnsOf(['First Name', 'Last Name', 'Company Phone']).company, undefined, 'a phone number is no company');
    assert.deepEqual(columnsOf(['', 'First Name', 'Last Name']), { firstName: 'First Name', lastName: 'Last Name' });
    assert.deepEqual(columnsOf(['Name', 'Email']), { email: 'Email' }, 'one column never fills two fields');
    // A day, an id or an address is no name: a lead was stored as "1/2/2026", and a file with an OwnerId refused whole.
    assert.deepEqual(['First Contact Date', 'Last Contacted', 'Last Activity', 'First Touch', 'LastModifiedDate', 'OwnerId', 'Owner ID', 'Date Assigned', 'Assigned On', 'Unassigned'].filter((h) => alone(h)).map((h) => `${h}: ${alone(h)}`), []);
    // Google's file: an entry's kind stands before the entry, and an address was read as an amount.
    const GOOGLE = ['First Name', 'Middle Name', 'Last Name', 'Organization Name', 'Organization 1 - Type', 'E-mail 1 - Label', 'E-mail 1 - Value', 'Phone 1 - Label', 'Phone 1 - Value', 'Website 1 - Value'];
    assert.deepEqual(columnsOf(GOOGLE), { firstName: 'First Name', lastName: 'Last Name', company: 'Organization Name', email: 'E-mail 1 - Value', phone: 'Phone 1 - Value' });
    assert.deepEqual(['Email Type', 'Phone Label', 'Company Type'].filter((h) => alone(h)), []);
    assert.deepEqual(columnsOf(['FIRST_NM', 'LAST_NM', 'Candidate Owner']), { firstName: 'FIRST_NM', lastName: 'LAST_NM', assignedTo: 'Candidate Owner' });
    assert.deepEqual(columnsOf(['Last', 'First MI']), { firstName: 'First MI', lastName: 'Last' });
    assert.deepEqual(columnsOf(['Owner Email', 'Owner Name', 'Contact First', 'Contact Last']), { email: 'Owner Email', assignedTo: 'Owner Name', firstName: 'Contact First', lastName: 'Contact Last' });
});

test('IW4 a stand-in is taken only where the field found no column of its own, and its bar warns', () => {
    const of = (headers) => { const { mapping, confidence } = leadColumnsOf(headers); return [headers[mapping.phone], confidence.phone, headers[mapping.email], confidence.email, headers[mapping.notes], confidence.notes, Object.keys(mapping).filter((k) => !LEAD_FIELDS.some((f) => f.key === k)), Object.keys(confidence).length === Object.keys(mapping).length]; };
    assert.deepEqual(of(['Mobile Phone', 'Email 2', 'Note']), ['Mobile Phone', 0.7, 'Email 2', 0.7, 'Note', 0.7, [], true]);
    assert.deepEqual(of(['Mobile', 'Phone', 'Email 2', 'Email', 'Note', 'Notes']), ['Phone', 0.9, 'Email', 1, 'Notes', 1, [], true]);
    assert.deepEqual(of(['Other Phone', 'Home Phone', 'Mobile'])[0], 'Mobile', 'the mobile first');
});

test('IW5 a header that only ends in lname or mname is no last or middle name', () => {
    const FIELDS = [{ key: 'firstName', label: 'First Name' }, { key: 'middleName', label: 'Middle Name' }, { key: 'lastName', label: 'Last Name' }];
    const took = ['Full Name', 'Legal Name', 'Email Name', 'Team Name', 'Custom Name'].map((h) => [h, Object.keys(autoMapHeaders([h], FIELDS).mapping)]);
    assert.deepEqual(took.filter(([, keys]) => keys.length), []);
    for (const [h, key] of [['Contact FName', 'firstName'], ['CUST_LNAME', 'lastName'], ['Fname1', 'firstName'], ['ContactMName', 'middleName'], ['FName', 'firstName'], ['MName', 'middleName'], ['LName', 'lastName'], ['L. Name', 'lastName'], ['Contact Last Name', 'lastName']]) assert.deepEqual(Object.keys(autoMapHeaders([h], FIELDS).mapping), [key], h);
    assert.deepEqual(['address', 'personalEmail'].map((key) => ['Address 1 - Label', 'E-mail 2 - Label', 'Address 1 - Street', 'E-mail 2 - Value'].filter((h) => key in autoMapHeaders([h], [{ key, label: key }]).mapping)), [['Address 1 - Street'], ['E-mail 2 - Value']], 'the kind of an entry is not the entry');
    // The accounts' and the deals' owners likewise: an id, an address or a day is no name.
    for (const [key, label] of [['accountOwner', 'Account Owner'], ['salesRep', 'Sales Rep']]) assert.deepEqual(['OwnerId', 'Owner Email', 'Owner Assigned Date', label, 'Owner Name'].map((h) => Object.keys(autoMapHeaders([h], [{ key, label }]).mapping).length), [0, 0, 0, 1, 1], label);
});

test('IW6 one row and many, in each window\'s words — RUN', async () => {
    const l = lead({ onImport: async () => ({ ...emptyReceipt(), attempted: 1, created: 1 }) });
    l.paste('First Name,Last Name\nAnn,One'); l.press('Preview Import');
    assert.equal(footerWords(l.s)[1], '✓ Import 1 Lead');
    l.press('✓ Import'); await l.s.turns();
    assert.ok(l.divs().includes('1 Lead Imported'), 'REGRESSION: "1 Leads Imported"');

    const ACME = { id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'customer' };
    const SCREENS = [
        ['contacts', { contacts: [HELD_CONTACT] }, 'First Name,Last Name,Email\nAnn,One,ann@x.test', '\nBo,Two,bo@x.test', 'contact', 'contacts'],
        ['accounts', { accounts: [ACME] }, 'Account Name\nAcme', '\nBeta', 'account', 'accounts'],
        ['opportunities', { accounts: [ACME], opportunities: [{ id: 'd1', orgId: 'org_a', opportunityName: 'Roof', account: 'Acme', accountId: 'a1' }] }, 'Opportunity Name,Account Name\nRoof,Acme', '\nWall,Acme', 'opportunity', 'opportunities'],
    ];
    for (const [type, lists, head, more, one, many] of SCREENS) {
        const w = csv(type, lists);
        assert.ok(w.s.text().includes(`Upload a CSV file with your ${many}.`));
        await w.pickFile(`${head}${more}${more.replace(/Bo|Beta|Wall/, 'Cy').replace('bo@', 'cy@')}`);
        w.press('Preview Import'); w.press('Check for Duplicates');
        assert.equal(footerWords(w.s)[1], `Import 2 ${many} →`);
        const first = csv(type, lists);
        await first.pickFile(`${head}${more}`);
        first.press('Preview Import'); first.press('Check for Duplicates');
        assert.equal(footerWords(first.s)[1], `Import 1 ${one} →`);
    }
});

test('IW7 the lead import holds no matcher of its own, and neither import a mapping row', () => {
    for (const f of ['LeadImportModal', 'CsvImportModal']) {
        const s = readFileSync(new URL(`../src/components/modals/${f}.jsx`, import.meta.url), 'utf8');
        assert.ok(!/\.findIndex\(|toLowerCase\(\)\.replace\(/.test(s), `${f}: a matcher of its own`);
        assert.ok(!s.includes('Headers.map(') && s.split('<MappingRows ').length === 2, `${f}: a mapping row of its own`);
    }
});

// ── The rows the import itself refused ──────────────────────────────────────────────────────────────────────────────

test('IW8 a row the import refused is listed with Preview\'s, by its row in the file — answered, or thrown with a receipt; an Overwrite carries its row — RUN', async () => {
    const FILE = 'First Name,Last Name,Email,Business Phone\nAnn,One,ann@x.test,713\nBo,Two,bo@x.test,713\nCy,Three,cy@x.test,' + '7'.repeat(51) + '\nDi,Four,di@x.test,713';
    const late = (rowNumber) => ({ rowNumber, field: 'Company', value: 'Acme', why: 'A name is taken.' });
    const listed = (w) => w.s.all((n) => n.type === 'span' && /^Row [0-9]+$/.test(w.s.textOf(n))).map((n) => w.s.textOf(n));
    const receipt = { ...emptyReceipt(), attempted: 2, created: 1, refused: 2, refusedRows: [late(5), late(2)] };
    for (const answer of [async () => receipt, async () => { throw new ImportError(receipt, 'contact'); }]) {
        const got = [];
        const w = csv('contacts', { contacts: [HELD_CONTACT], onImportContacts: async (news, overs) => { got.push(news, overs); return answer(); } });
        await w.pickFile(FILE);
        w.press('Preview Import'); w.press('Check for Duplicates');
        w.s.type(w.s.one((n) => n.type === 'select' && n.children.some((o) => w.s.textOf(o) === 'Overwrite') && n.props.value === 'skip' && n.props.onChange, 'the row\'s choice'), 'overwrite');
        w.press('Import '); await w.s.turns();
        assert.deepEqual([got[0].map((r) => r._row), got[1].map((r) => [r._existingId, r._row])], [[3, 5], [['c1', 2]]]);
        assert.deepEqual(listed(w), ['Row 2', 'Row 4', 'Row 5'], 'REGRESSION: a row refused and never named, or out of the file\'s order');
    }
    // Nothing refused by the import: Preview's alone.
    const w = csv('contacts', { onImportContacts: async () => ({ ...emptyReceipt(), attempted: 3, created: 3 }) });
    await w.pickFile(FILE);
    w.press('Preview Import'); w.press('Check for Duplicates'); await w.s.turns();
    assert.deepEqual(listed(w), ['Row 4']);
});

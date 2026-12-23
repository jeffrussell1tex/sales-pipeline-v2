// tests/import-cells.test.mjs — what a cell of an imported file may hold (state §0.420, guide §18b234; the batch plan's step 71).
// A cell longer than its column was sent: the row came back refused with no reason on the Results, an account's Vertical
// Market was cut without a word. "50,000" was saved as $50 and "$50,000" as $0. Here, RUN: the amounts, each import's cells at
// their column's length, the four plans, and the Results' reason for a new row the server refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { amountOfCell, cellRefusal } from '../src/utils/importCells.js';
import { planAccountImport, planContactImport, planDealImport } from '../src/utils/importLinks.js';
import { planLeadImport, leftOutLines } from '../src/utils/leadImport.js';
import { buildOpportunityRow } from '../src/utils/importRows.js';
import { COLUMN_MAX } from '../src/utils/columnFit.js';
import { makeBulkClient, BULK_CHUNK } from '../src/utils/bulkClient.js';
import { receiptFromInsert, mergeReceipts, describeReceipt, companiesStopped } from '../src/utils/importReceipt.js';

const long = (n) => 'x'.repeat(n);
// A cell that holds an address is one (state §0.430): its fill is that long and reads as one.
const fill = (key, n) => (/email/i.test(key) ? `${long(n - 5)}@x.co` : long(n));
const EMOJI = '\u{1F600}';

test('IC1 — an amount is read as a spreadsheet writes it; one that is none is refused, never a number it does not say — RUN', () => {
    for (const [cell, value] of [['50000', 50000], ['50,000', 50000], ['$50,000.00', 50000], ['$ 1,234,567.89', 1234567.89], [' 1,200 ', 1200], ['-500', -500], ['-$500', -500], ['$-500', -500],
        ['+50000', 50000], ['+$1,200.5', 1200.5], ['(500.00)', -500], ['$ (1,250.00)', -1250], ['($500)', -500], ['.5', 0.5], ['12.', 12], ['0', 0], ['-', 0], ['$ -', 0], ['9999999999.99', 9999999999.99], ['-9999999999.99', -9999999999.99], ['', null], ['   ', null], [null, null], [undefined, null], [75, 75]]) {
        assert.deepEqual(amountOfCell(cell), { value }, String(cell));
    }
    for (const cell of ['50K', '50.000,00', '1,23', '50,0000', 'TBD', '$', '.', '(-500)', '-(500)', '()', '(500', '500)', '-$-5', '+-5', '1 000', '12 USD', '1.2.3', ',500']) {
        assert.deepEqual(amountOfCell(cell), { refused: true, why: 'This is not an amount. Write it as 50000 or 50,000.00.' }, cell);
    }
    // A spreadsheet's short form has lost its digits: 1.23E+06 was 1,234,567.
    for (const cell of ['1e5', '1.23E+06', '5.00E+04', '-2e3', '1.5e-3']) assert.deepEqual(amountOfCell(cell), { refused: true, why: 'The spreadsheet shortened this amount. Show the column as a plain number there, save the file and import it again.' }, cell);
    for (const cell of ['10000000000', '10,000,000,000', '-10000000000', '(10000000000)']) assert.deepEqual(amountOfCell(cell), { refused: true, why: 'An amount can be at most 9,999,999,999.99.' }, cell);
});

// Every cell of each import that goes to a column with a length, by its name at Map Columns.
const HELD = {
    contacts: { firstName: ['First Name', 'contacts.first_name'], middleName: ['Middle Name', 'contacts.middle_name'], lastName: ['Last Name', 'contacts.last_name'], email: ['Email', 'contacts.email'],
        personalEmail: ['Email 2', 'contacts.personal_email'], phone: ['Business Phone', 'contacts.phone'], mobile: ['Mobile Phone', 'contacts.mobile'], title: ['Title / Job Title', 'contacts.title'],
        company: ['Company', 'accounts.name'], workLocation: ['Work Location', 'contacts.work_location'], city: ['City', 'contacts.city'], state: ['State/Prov.', 'contacts.state'], zip: ['ZIP Code', 'contacts.zip'], country: ['Country', 'contacts.country'] },
    accounts: { name: ['Account Name', 'accounts.name'], verticalMarket: ['Vertical Market', 'accounts.vertical_market'], phone: ['Phone', 'accounts.phone'], website: ['Website', 'accounts.website'],
        city: ['City', 'accounts.city'], state: ['State', 'accounts.state'], zip: ['ZIP Code', 'accounts.zip'], country: ['Country', 'accounts.country'] },
    opportunities: { opportunityName: ['Opportunity Name', 'opportunities.opportunity_name'], territory: ['Territory', 'opportunities.territory'], vertical: ['Vertical', 'opportunities.vertical'] },
    leads: { firstName: ['First Name', 'leads.first_name'], lastName: ['Last Name', 'leads.last_name'], company: ['Company', 'leads.company'], title: ['Title / Job Title', 'leads.title'],
        email: ['Email', 'leads.email'], phone: ['Phone', 'leads.phone'], source: ['Source', 'leads.source'] },
};
test('IC2 — each import\'s cells are held at their column\'s length, counted in characters, the cell named and cut in the words; one that fits is not — RUN', () => {
    for (const [kind, cells] of Object.entries(HELD)) {
        for (const [key, [field, column]] of Object.entries(cells)) {
            const most = COLUMN_MAX[column];
            assert.ok(most > 0, column);
            assert.equal(cellRefusal(kind, { [key]: fill(key, most) }), null, `${kind}.${key} at its length`);
            assert.equal(cellRefusal(kind, { [key]: ` ${fill(key, most)} ` }), null, 'the spaces round it are not counted');
            assert.equal(cellRefusal(kind, { [key]: /email/i.test(key) ? `${EMOJI.repeat(most - 5)}@x.co` : EMOJI.repeat(most) }), null, 'an emoji is one character');
            const r = cellRefusal(kind, { [key]: long(most + 1) });
            assert.equal(r?.field, field, `REGRESSION: ${kind}.${key} over its column is sent`);
            assert.equal(r.why, `${most + 1} characters — ${field} holds ${most} at most.`);
            assert.equal(r.value, most + 1 > 60 ? `${long(60)}…` : long(most + 1));
        }
        assert.equal(cellRefusal(kind, {}), null);
        assert.equal(cellRefusal(kind, { notes: long(9000) }), null, 'a text column holds any length');
    }
    assert.deepEqual(cellRefusal('opportunities', { arr: '50K' }), { field: 'ARR ($)', value: '50K', why: 'This is not an amount. Write it as 50000 or 50,000.00.' });
    assert.equal(cellRefusal('opportunities', { arr: '1', implementationCost: 'n/a' }).field, 'Implementation Cost ($)');
    assert.equal(cellRefusal('leads', { estimatedARR: 'lots' }).field, 'Estimated ARR');
    assert.equal(cellRefusal('users', { firstName: long(900) }), null, 'an import with no list of its own asks nothing');
});

test('IC3 — the account plan: a cell its column cannot hold refuses its row by its number in the file, and the row naming it as parent; the rest import — RUN', () => {
    const p = planAccountImport([{ name: 'Good', phone: '713 555 0100' }, { name: 'Long Phone', phone: long(51) }, { name: 'Its Child', parentAccount: 'Long Phone' }, { name: 'Vertical', verticalMarket: long(256) }], [2, 5, 6, 9], []);
    assert.deepEqual(p.records.map((r) => r.name), ['Good']);
    assert.deepEqual(p.refused.map((r) => [r.rowNumber, r.field]), [[5, 'Phone'], [6, 'Parent Account'], [9, 'Vertical Market']]);
    assert.equal(p.refused[0].why, '51 characters — Phone holds 50 at most.');
    // An overwrite's row too.
    const o = planAccountImport([{ name: 'Acme', city: long(300) }], [2], [{ id: 'a1', name: 'Acme', accountTier: 'account' }]);
    assert.deepEqual([o.records, o.conflicts, o.refused.map((r) => r.field)], [[], [], ['City']]);
});

test('IC4 — the contact and deal plans: the same, an amount that is none refused — RUN', () => {
    const c = planContactImport([{ firstName: 'Ann', lastName: 'One' }, { firstName: 'Bo', lastName: 'Two', mobile: long(51) }], [2, 3], [], []);
    assert.deepEqual([c.records.map((r) => r.firstName), c.refused.map((r) => [r.rowNumber, r.field])], [['Ann'], [[3, 'Mobile Phone']]]);
    const accounts = [{ id: 'a1', name: 'Acme', accountTier: 'account' }];
    const d = planDealImport([{ opportunityName: 'One', account: 'Acme', arr: '$50,000' }, { opportunityName: 'Two', account: 'Acme', arr: '50K' }, { opportunityName: long(501), account: 'Acme' }], [2, 3, 4], accounts, []);
    assert.deepEqual([d.records.map((r) => r.opportunityName), d.refused.map((r) => [r.rowNumber, r.field])], [['One'], [[3, 'ARR ($)'], [4, 'Opportunity Name']]]);
});

test('IC5 — a deal\'s amounts are the file\'s, commas and dollar signs read; a blank one none — RUN', () => {
    const row = buildOpportunityRow({ opportunityName: 'One', account: 'Acme', arr: '$50,000', implementationCost: '1,250.50' }, { today: '2026-12-22', newId: () => 'o1' });
    assert.deepEqual([row.arr, row.implementationCost], [50000, 1250.5], 'REGRESSION: "50,000" saved as $50');
    assert.deepEqual((({ arr }) => arr)(buildOpportunityRow({ arr: '7,500' }, { existingId: 'o9' })), 7500, 'an overwrite too');
    assert.equal(buildOpportunityRow({ opportunityName: 'One', arr: '' }, { today: '2026-12-22', newId: () => 'o1' }).arr, 0);
});

test('IC6 — the lead plan: a refused row named by its row, counted on its own, never brought in; the amount read by the one rule — RUN', () => {
    const rows = [{ cells: ['Ann', 'ann@x.test', '$1,500', ''], row: 2 }, { cells: ['Bo', 'bo@x.test', '', long(51)], row: 4 }, { cells: ['Cy', 'cy@x.test', 'lots', ''], row: 5 }, { cells: ['Di', 'bo@x.test', '', ''], row: 6 }];
    const p = planLeadImport(rows, { firstName: 0, email: 1, estimatedARR: 2, phone: 3 }, []);
    assert.deepEqual(p.leads.map((l) => [l.firstName, l.estimatedARR]), [['Ann', 1500], ['Di', 0]], 'a refused row holds no email against a later one');
    assert.deepEqual(p.refused, [`Row 4: Phone “${long(51)}” — 51 characters — Phone holds 50 at most.`, 'Row 5: Estimated ARR “lots” — This is not an amount. Write it as 50000 or 50,000.00.']);
    assert.deepEqual([p.errors, p.missingName, p.duplicates, p.added], [p.refused, [], [], 2]);
    const refused = Array.from({ length: 203 }, (_, i) => `r${i}`), others = ['a', 'b', 'c'];
    const l = leftOutLines({ refused, errors: ['a', ...refused, 'b', 'c'] }, 2);
    assert.deepEqual([l.lines.length, l.lines[0], l.lines.slice(-2), l.more], [202, 'r0', ['a', 'b'], 4]);
    assert.deepEqual(leftOutLines({ refused: [], errors: others }, 5), { lines: others, more: 0 });
});

const answer = (body, status = 201) => ({ ok: status < 300, status, json: async () => body });
test('IC7 — the Results say why a new row did not land, in the server\'s words: the first reason, never as the import\'s own failure — RUN', async () => {
    const rows = [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }];
    const post = (body) => makeBulkClient(async () => answer(body)).postNew('/x', rows, {});
    const two = await post({ insertedIds: ['c1'], inserted: 1, failed: [{ id: 'c2', error: 'Phone can be at most 50 characters.', field: 'phone' }, { id: 'c3', error: 'City can be at most 255 characters.' }] });
    assert.deepEqual([two.landed.length, two.failed.length, two.error, two.why], [1, 2, null, 'Phone can be at most 50 characters.']);
    const said = describeReceipt(receiptFromInsert(two), 'contact');
    assert.equal(said, '1 contact created. 2 did not save (the first: Phone can be at most 50 characters).');
    const one = receiptFromInsert(await post({ insertedIds: ['c1', 'c2'], inserted: 2, failed: [{ id: 'c3', error: 'That id is already in use.' }] }));
    assert.match(describeReceipt(one, 'contact'), /That id is already in use/);
    assert.ok(!describeReceipt(one, 'contact').includes('the first:'), 'one row, no "first"');
    // The first phase's reason stands through the merge, and is never the fatal error.
    const all = mergeReceipts({ ...one, why: null }, one, { ...one, why: 'Another.' });
    assert.deepEqual([all.why, all.error], ['That id is already in use.', null]);
    for (const failed of [undefined, null, [], [{ id: 'c3' }], [{ id: 'c3', error: ' ' }], [{ id: 'c3', error: 7 }]]) assert.equal((await post({ insertedIds: ['c1', 'c2'], inserted: 2, failed })).why, null);
    assert.equal(receiptFromInsert({ attempted: 1, landed: [{ id: 'c1' }] }).why, null);
    // Sent in two requests, a row refused in each: the first request's reason.
    const many = Array.from({ length: BULK_CHUNK + 1 }, (_, i) => ({ id: `r${i}` })), said2 = ['First.', 'Second.'];
    const r = await makeBulkClient(async (url, init) => { const ids = JSON.parse(init.body).map((x) => x.id); return answer({ insertedIds: ids.slice(1), inserted: ids.length - 1, failed: [{ id: ids[0], error: said2.shift() }] }); }).postNew('/x', many, {});
    assert.deepEqual([said2.length, r.why], [0, 'First.']);
});

test('IC7b — a contact import whose new company did not save says why, or that it may have — RUN', () => {
    const why = 'This row could not be saved.', landed = [{ id: 'a1' }, { id: 'a2' }];
    assert.equal(companiesStopped({ landed, why }, 3), '1 of 3 new companies did not save (This row could not be saved), so no contact was sent.');
    assert.equal(companiesStopped({ landed: [], error: 'The server returned 502.', why, unsure: 3 }, 3), '3 of 3 new companies may have saved — reload the page to see whether they did (The server returned 502); no contact was sent.');
    assert.equal(companiesStopped({ landed, unsure: 5 }, 3), '1 of 3 new companies may have saved — reload the page to see whether they did; no contact was sent.', 'no more than did not land');
    assert.equal(companiesStopped({ landed }, 3), '1 of 3 new companies did not save, so no contact was sent.');
});

test('IC8 — the lead import\'s Preview and Results, the real screen: the rows it refuses counted on their own and each said by its row; none, no count — RUN', async () => {
    const { LeadImportModal, AppProvider } = bundleOf("export { default as LeadImportModal } from './src/components/modals/LeadImportModal.jsx'; export { AppProvider } from './src/AppContext.jsx';");
    const preview = (text, onImport = () => null) => {
        page();
        const s = mount(() => createElement(AppProvider, { value: { escapeBlocked: () => false, canSeeAll: true } }, createElement(LeadImportModal, { onClose() {}, onImport, existingLeads: [] })), { nodeOf: () => ({ offsetWidth: 900, offsetHeight: 700, contains: () => false, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ top: 0, left: 0, right: 900, bottom: 700, width: 900, height: 700 }) }) });
        const press = (words) => s.press(s.one((n) => n.type === 'button' && s.textOf(n).includes(words), words));
        s.type(s.one((n) => n.type === 'textarea', 'the paste box'), text);
        press('Read pasted text');
        press('Preview');
        return s;
    };
    const s = preview(`First Name,Last Name,Phone\nAnn,One,713\nBo,Two,${long(51)}`);
    const divs = (x) => x.all((n) => n.type === 'div').map((n) => x.textOf(n));
    assert.ok(divs(s).includes('1 Will Import 0 Duplicates 0 Missing name 1 Refused'), 'the counts');
    assert.ok(divs(s).includes(`• Row 3: Phone “${long(51)}” — 51 characters — Phone holds 50 at most.`), 'the row said');
    // Behind more duplicates than are drawn, the refused row is still said: its words alone say which cell to fix.
    const dupes = Array.from({ length: 7 }, () => 'Cy,Two,cy@x.test,');
    const behind = preview(['First Name,Last Name,Email,Phone', 'Ann,One,cy@x.test,', ...dupes, `Bo,Two,bo@x.test,${long(51)}`].join('\n'));
    const drawn = divs(behind).filter((t) => t.startsWith('• '));
    assert.deepEqual([drawn.length, drawn[0].slice(0, 14)], [6, '• Row 10: Phon'], 'REGRESSION: a refused row counted and never named');
    assert.ok(divs(behind).includes('...and 2 more'));
    // The Results too, after an import that landed and after one that landed in part.
    const partial = Object.assign(new Error('x'), { receipt: receiptFromInsert({ landed: [{ id: 'l1' }], failed: [{ id: 'l2' }], attempted: 2 }) });
    for (const onImport of [async () => null, async () => { throw partial; }]) {
        const x = preview(['First Name,Last Name,Email,Phone', 'Ann,One,cy@x.test,', ...dupes, `Bo,Two,bo@x.test,${long(51)}`].join('\n'), onImport);
        x.press(x.one((n) => n.type === 'button' && /Import [0-9]+ Lead/.test(x.textOf(n)), 'Import'));
        await x.turns();
        const skipped = divs(x).find((t) => t.startsWith('Skipped rows: '));
        assert.match(skipped || '', /^Skipped rows: Row 10: Phone /, 'REGRESSION: a refused row never named on the Results');
        assert.ok(skipped.endsWith('(+4 more)'), skipped);
    }
    const none = preview('First Name,Last Name,Phone\nAnn,One,713');
    assert.ok(divs(none).includes('1 Will Import 0 Duplicates 0 Missing name'), 'none refused, none counted');
});

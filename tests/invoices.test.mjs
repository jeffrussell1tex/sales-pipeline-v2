// tests/invoices.test.mjs
//
// Quote → job → invoice (state §0.149). The pure module is RUN here — the
// transitions, the line cleaning, the totals, the terms, the quote-line
// mapping, the customer resolution. The wiring — the schema and its apply
// script, the two endpoints' gates and their org scoping, the job endpoint's
// refusal to write the mirror or the quote link, the Quotes card, the Dispatch
// panel and view, the audit category — is pinned by source scan (§18b23), and
// the whole path is proven against the real test database in
// tests/integration/invoices.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
    INVOICE_STATUSES, INVOICE_TRANSITIONS, canTransition, isInvoiceEditable, isLiveInvoice, invoiceStatusLabel,
    JOB_LINE_TYPES, DEFAULT_PAYMENT_TERMS, QUOTE_ACCEPTABLE_STATUSES, quoteCanBeAccepted, quoteCanBecomeJob,
    isYmd, todayYmd, addDaysYmd, cleanInvoiceLines, linesFromJobItems, invoiceTotals, dueDateFromTerms,
    cleanInvoicePatch, mirrorForJob, quoteLineToJobItem, jobFromQuote, fmtMoney,
    BUILTIN_PRODUCT_TYPES, DEFAULT_PRODUCT_TYPES, cleanProductTypes, lineKindFor, productTypeLabel,
    sortInvoicesForList,
} from '../src/utils/invoices.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

// ── the vocabulary and the transitions ───────────────────────────────────────

test('four statuses; draft goes to issued or void, issued to paid or void, and nothing leaves paid or void', () => {
    assert.deepEqual([...INVOICE_STATUSES], ['draft', 'issued', 'paid', 'void']);
    assert.ok(canTransition('draft', 'issued') && canTransition('draft', 'void'));
    assert.ok(canTransition('issued', 'paid') && canTransition('issued', 'void'));
    assert.equal(canTransition('draft', 'paid'), false, 'a draft is not paid — it is issued first');
    assert.equal(canTransition('paid', 'void'), false, 'money received is not undone by a status');
    assert.equal(canTransition('void', 'issued'), false);
    assert.equal(canTransition('issued', 'draft'), false);
    assert.equal(canTransition('bogus', 'issued'), false);
    assert.deepEqual([...INVOICE_TRANSITIONS.paid], []);
    assert.deepEqual([...INVOICE_TRANSITIONS.void], []);
    assert.equal(isInvoiceEditable('draft'), true);
    for (const s of ['issued', 'paid', 'void', undefined]) assert.equal(isInvoiceEditable(s), false, `${s} is not editable`);
    assert.equal(isLiveInvoice({ status: 'void' }), false);
    assert.equal(isLiveInvoice({ status: 'paid' }), true);
    assert.equal(isLiveInvoice(null), false);
    assert.equal(invoiceStatusLabel('issued'), 'Issued');
    assert.equal(invoiceStatusLabel('nope'), 'nope');
    assert.deepEqual([...JOB_LINE_TYPES], ['labor', 'part', 'material', 'fee', 'discount']);
    assert.equal(DEFAULT_PAYMENT_TERMS, 'Net 30');
});

test('the Invoices list order: issued (soonest due first) → draft → paid (latest payment first) → void last; newest number breaks a tie; the input is not mutated', () => {
    const list = [
        { invoiceNumber: 'INV-2026-0001', status: 'void' },
        { invoiceNumber: 'INV-2026-0002', status: 'paid',   paidAt: '2026-09-01' },
        { invoiceNumber: 'INV-2026-0003', status: 'issued', dueDate: '2026-11-01' },
        { invoiceNumber: 'INV-2026-0004', status: 'draft' },
        { invoiceNumber: 'INV-2026-0005', status: 'issued', dueDate: '2026-10-01' },
        { invoiceNumber: 'INV-2026-0006', status: 'paid',   paidAt: '2026-09-20' },
        { invoiceNumber: 'INV-2026-0007', status: 'void' },
        { invoiceNumber: 'INV-2026-0008', status: 'issued' },
        { invoiceNumber: 'INV-2026-0009', status: 'draft' },
        { invoiceNumber: 'INV-2026-10000', status: 'draft' },
    ];
    const before = list.map(i => i.invoiceNumber);
    assert.deepEqual(sortInvoicesForList(list).map(i => i.invoiceNumber), [
        'INV-2026-0005', 'INV-2026-0003', 'INV-2026-0008',   // owed: the soonest due leads; no due date last
        'INV-2026-10000', 'INV-2026-0009', 'INV-2026-0004',  // drafts: newest number first, numerically
        'INV-2026-0006', 'INV-2026-0002',                    // paid: the latest payment first
        'INV-2026-0007', 'INV-2026-0001',                    // void: the bottom
    ]);
    assert.deepEqual(list.map(i => i.invoiceNumber), before, 'a copy is sorted');
    assert.deepEqual(sortInvoicesForList(null), []);
});

test('a quote is accepted from Approved, Sent, Sent to Customer or Negotiating; only an Accepted quote becomes a job', () => {
    assert.deepEqual([...QUOTE_ACCEPTABLE_STATUSES], ['Approved', 'Sent', 'Sent to Customer', 'Negotiating']);
    for (const s of QUOTE_ACCEPTABLE_STATUSES) assert.ok(quoteCanBeAccepted({ status: s }), s);
    for (const s of ['Draft', 'Pending Approval', 'Accepted', 'Rejected / Lost', undefined]) assert.equal(quoteCanBeAccepted({ status: s }), false, `${s}`);
    assert.equal(quoteCanBecomeJob({ status: 'Accepted' }), true);
    for (const s of ['Draft', 'Approved', 'Sent to Customer', 'Declined']) assert.equal(quoteCanBecomeJob({ status: s }), false, s);
    assert.equal(quoteCanBecomeJob(null), false);
});

// ── dates ────────────────────────────────────────────────────────────────────

test('isYmd, todayYmd and addDaysYmd: calendar days, never a UTC shift', () => {
    assert.ok(isYmd('2026-09-16'));
    assert.equal(isYmd('2026-9-16'), false);
    assert.equal(isYmd('2026-13-40'), false);
    assert.equal(isYmd(20260916), false);
    assert.equal(todayYmd(new Date(2026, 8, 16, 23, 30)), '2026-09-16', 'late evening is still today locally');
    assert.equal(addDaysYmd('2026-01-31', 30), '2026-03-02');
    assert.equal(addDaysYmd('2026-12-25', 10), '2027-01-04');
    assert.equal(addDaysYmd('bad', 3), null);
});

test('dueDateFromTerms: Net N adds N days, Due on receipt is the issue date, anything else is unknown', () => {
    assert.equal(dueDateFromTerms('2026-09-16', 'Net 30 · Annual'), '2026-10-16', 'the quote’s own terms string');
    assert.equal(dueDateFromTerms('2026-09-16', 'net15'), '2026-10-01');
    assert.equal(dueDateFromTerms('2026-09-16', 'Due on receipt'), '2026-09-16');
    assert.equal(dueDateFromTerms('2026-09-16', 'Annual'), null);
    assert.equal(dueDateFromTerms('2026-09-16', ''), null);
    assert.equal(dueDateFromTerms('not a date', 'Net 30'), null);
});

// ── lines and totals ─────────────────────────────────────────────────────────

test('cleanInvoiceLines: allowlisted, coerced, recomputed — a blank line drops, a bad kind is a part, a lying total is ignored', () => {
    assert.deepEqual(cleanInvoiceLines(undefined), []);
    assert.deepEqual(cleanInvoiceLines('x'), []);
    const out = cleanInvoiceLines([
        { description: '  Compressor  ', itemType: 'part', partNumber: ' CP-9 ', quantity: '2', unitPrice: '149.999', taxable: true, totalPrice: 1 },
        { description: 'Labor', itemType: 'labor', quantity: 0, unitPrice: 95, taxable: 'false' },
        { description: 'Loyalty discount', itemType: 'discount', quantity: 1, unitPrice: -20 },
        { description: '', quantity: 5, unitPrice: 100 },
        { description: 'Mystery', itemType: 'gadget', quantity: 'many', unitPrice: 'free', extra: 'ignored' },
        null, 7,
    ]);
    assert.deepEqual(out, [
        { itemType: 'part', description: 'Compressor', partNumber: 'CP-9', quantity: 2, unitPrice: 150, totalPrice: 300, taxable: true },
        { itemType: 'labor', description: 'Labor', partNumber: null, quantity: 1, unitPrice: 95, totalPrice: 95, taxable: false },
        { itemType: 'discount', description: 'Loyalty discount', partNumber: null, quantity: 1, unitPrice: -20, totalPrice: -20, taxable: true },
        { itemType: 'part', description: 'Mystery', partNumber: null, quantity: 1, unitPrice: 0, totalPrice: 0, taxable: true },
    ]);
    assert.equal(Object.keys(out[0]).includes('extra'), false, 'unknown keys never reach the row');
    assert.equal(cleanInvoiceLines([{ description: 'x'.repeat(600), unitPrice: 1 }])[0].description.length, 500);
});

test('invoiceTotals: tax on the taxable lines only, the rate clamped, everything to the cent', () => {
    const lines = cleanInvoiceLines([
        { description: 'A', quantity: 2, unitPrice: 90, taxable: true },
        { description: 'B', quantity: 1, unitPrice: 500, taxable: true },
        { description: 'C', quantity: 1, unitPrice: 25, taxable: false },
    ]);
    assert.deepEqual(invoiceTotals(lines, 8.25), { subtotal: 705, taxRate: 8.25, taxAmount: 56.1, total: 761.1 });
    assert.deepEqual(invoiceTotals(lines, 0), { subtotal: 705, taxRate: 0, taxAmount: 0, total: 705 });
    assert.deepEqual(invoiceTotals(lines, -5), { subtotal: 705, taxRate: 0, taxAmount: 0, total: 705 }, 'a negative rate is zero');
    assert.equal(invoiceTotals(lines, 500).taxRate, 100, 'a rate above 100 is 100');
    assert.deepEqual(invoiceTotals([], 8), { subtotal: 0, taxRate: 8, taxAmount: 0, total: 0 });
    assert.deepEqual(invoiceTotals(undefined, 'x'), { subtotal: 0, taxRate: 0, taxAmount: 0, total: 0 });
    // three dimes at 8.25% — 0.02475 tax — rounds to two cents, and the float sum of the dimes is a clean 0.30
    const dimes = cleanInvoiceLines([1, 2, 3].map(i => ({ description: 'd' + i, quantity: 1, unitPrice: 0.1 })));
    assert.deepEqual(invoiceTotals(dimes, 8.25), { subtotal: 0.3, taxRate: 8.25, taxAmount: 0.02, total: 0.32 });
    // a line without totalPrice is priced from quantity × unit
    assert.equal(invoiceTotals([{ quantity: 3, unitPrice: 10 }], 0).subtotal, 30);
});

test('linesFromJobItems: the job’s rows, in sort order, decimals coerced', () => {
    const out = linesFromJobItems([
        { itemType: 'labor', description: 'Second', partNumber: null, quantity: '1.50', unitPrice: '95.00', taxable: false, sortOrder: 1 },
        { itemType: 'part', description: 'First', partNumber: 'P1', quantity: '2', unitPrice: '10.00', taxable: true, sortOrder: 0 },
    ]);
    assert.deepEqual(out.map(l => l.description), ['First', 'Second']);
    assert.deepEqual(out[1], { itemType: 'labor', description: 'Second', partNumber: null, quantity: 1.5, unitPrice: 95, totalPrice: 142.5, taxable: false });
    assert.deepEqual(linesFromJobItems(null), []);
});

test('cleanInvoicePatch: the draft’s editable fields, a bad date or rate named, unknown keys ignored', () => {
    const { patch, errors } = cleanInvoicePatch({ issueDate: '2026-09-16', dueDate: '', paymentTerms: 'Net 15', customerPoNumber: 'PO-7', notes: 'Thanks', taxRate: '8.25', lineItems: [{ description: 'A', unitPrice: 1 }], status: 'paid', total: 999, orgId: 'other' });
    assert.deepEqual(Object.keys(patch).sort(), ['customerPoNumber', 'dueDate', 'issueDate', 'lineItems', 'notes', 'paymentTerms', 'taxRate']);
    assert.equal(patch.dueDate, null, 'an empty date clears');
    assert.equal(patch.taxRate, 8.25);
    assert.equal(patch.lineItems[0].totalPrice, 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(cleanInvoicePatch({ issueDate: '16/09/2026' }).errors, ['issueDate must be YYYY-MM-DD']);
    assert.deepEqual(cleanInvoicePatch({ taxRate: 101 }).errors, ['taxRate must be between 0 and 100']);
    assert.deepEqual(cleanInvoicePatch({ lineItems: 'x' }).errors, ['lineItems must be a list']);
    assert.deepEqual(cleanInvoicePatch({ paidAt: '2026-09-20' }).patch, { paidAt: '2026-09-20' });
    assert.deepEqual(cleanInvoicePatch(null), { patch: {}, errors: [] });
});

test('mirrorForJob: the three job columns from the live invoice, or none', () => {
    assert.deepEqual(mirrorForJob(null), { invoiceAmount: null, invoiceStatus: 'none', invoicePaidAt: null });
    assert.deepEqual(mirrorForJob({ total: 761.1, status: 'paid', paidAt: '2026-09-20' }), { invoiceAmount: '761.1', invoiceStatus: 'paid', invoicePaidAt: '2026-09-20' });
    assert.deepEqual(mirrorForJob({ total: '590.00', status: 'draft' }), { invoiceAmount: '590.00', invoiceStatus: 'draft', invoicePaidAt: null });
});

// ── quote → job ──────────────────────────────────────────────────────────────

// ── product & service types — the Admin's kinds ──────────────────────────────

test('cleanProductTypes: the three built-ins always and first (names fixed, kinds the Admin’s), then the org’s own; a bad kind is a part, a blank name or a bad id drops', () => {
    assert.deepEqual(cleanProductTypes(undefined), [...BUILTIN_PRODUCT_TYPES].map(t => ({ ...t })));
    assert.equal(DEFAULT_PRODUCT_TYPES, BUILTIN_PRODUCT_TYPES);
    assert.deepEqual(cleanProductTypes([
        { id: 'service', name: 'Renamed', lineKind: 'fee' },              // a built-in: the kind wins, the name does not
        { id: 'pt_equip', name: ' Equipment ', lineKind: 'material' },
        { id: 'pt_permit', name: 'Permit', lineKind: 'gadget', extra: 1 },  // unknown kind → part; unknown key dropped
        { id: 'pt_blank', name: '  ', lineKind: 'fee' },                    // no name
        { id: 'Bad Id!', name: 'x', lineKind: 'fee' },                      // bad id
        { id: 'pt_equip', name: 'Duplicate', lineKind: 'labor' },           // duplicate id
        null, 'x',
    ]), [
        { id: 'recurring', name: 'Recurring', lineKind: 'fee' },
        { id: 'one_time',  name: 'One-time',  lineKind: 'part' },
        { id: 'service',   name: 'Service',   lineKind: 'fee' },
        { id: 'pt_equip',  name: 'Equipment', lineKind: 'material' },
        { id: 'pt_permit', name: 'Permit',    lineKind: 'part' },
    ]);
    assert.equal(cleanProductTypes([{ id: 'pt_' + 'x'.repeat(40), name: 'Long', lineKind: 'fee' }])[3].id.length, 20, 'an id fits products.product_type varchar(20)');
});

test('lineKindFor and productTypeLabel: the type decides the kind; an undefined type is a part and keeps its id as its label', () => {
    const types = cleanProductTypes([{ id: 'service', lineKind: 'fee' }, { id: 'pt_equip', name: 'Equipment', lineKind: 'material' }]);
    assert.equal(lineKindFor('recurring', types), 'fee');
    assert.equal(lineKindFor('one_time', types), 'part');
    assert.equal(lineKindFor('one-time', types), 'part', 'the hyphenated spelling the tab normalises to');
    assert.equal(lineKindFor('service', types), 'fee', 'the Admin changed it');
    assert.equal(lineKindFor('pt_equip', types), 'material');
    assert.equal(lineKindFor('pt_gone', types), 'part');
    assert.equal(lineKindFor(undefined), 'part');
    assert.equal(lineKindFor('service'), 'labor', 'the default list');
    assert.equal(productTypeLabel('pt_equip', types), 'Equipment');
    assert.equal(productTypeLabel('one-time', types), 'One-time');
    assert.equal(productTypeLabel('pt_gone', types), 'pt_gone');
    assert.equal(productTypeLabel(''), '—');
});

test('quoteLineToJobItem: the NET price the customer accepted; the kind from the org’s types (the Admin’s mapping, no guess from the unit); the SKU from the catalog', () => {
    const product = { id: 'p1', name: 'Platform', sku: 'PLT-1', productType: 'recurring', listPrice: '100.00', unit: 'month' };
    assert.deepEqual(quoteLineToJobItem({ productId: 'p1', productName: 'Platform', productType: 'recurring', unit: 'month', listPrice: 100, quantity: 2, discountPct: 10 }, 3, product),
        { itemType: 'fee', description: 'Platform', partNumber: 'PLT-1', quantity: '2', unitPrice: '90.00', totalPrice: '180.00', taxable: true, sortOrder: 3 });
    assert.equal(quoteLineToJobItem({ productName: 'Install', productType: 'service', listPrice: 500 }).itemType, 'labor');
    assert.equal(quoteLineToJobItem({ productName: 'Consulting', productType: 'one_time', unit: 'hour', listPrice: 150 }).itemType, 'part', 'the unit says nothing — the type does');
    assert.equal(quoteLineToJobItem({ productName: 'Furnace', productType: 'one_time', unit: 'flat', listPrice: 3000 }).itemType, 'part');
    const types = cleanProductTypes([{ id: 'one_time', lineKind: 'material' }, { id: 'pt_permit', name: 'Permit', lineKind: 'fee' }]);
    assert.equal(quoteLineToJobItem({ productName: 'Furnace', productType: 'one_time', listPrice: 3000 }, 0, null, types).itemType, 'material', 'the Admin retyped one-time');
    assert.equal(quoteLineToJobItem({ productId: 'p9', productName: 'City permit', productType: 'pt_permit', listPrice: 120 }, 0, null, types).itemType, 'fee');
    assert.equal(quoteLineToJobItem({ productId: 'p9', productName: 'Old thing', productType: 'pt_removed', listPrice: 1 }, 0, null, types).itemType, 'part', 'a removed type is a part until retyped');
    assert.equal(quoteLineToJobItem({ productName: 'Furnace', productType: 'one-time', listPrice: 3000, discountPct: 150 }).unitPrice, '0.00', 'a discount past 100% is 100%');
    // the catalog fills what the line lacks; a missing product leaves the SKU null
    const fromCatalog = quoteLineToJobItem({ productId: 'p1', quantity: 0 }, 0, product);
    assert.equal(fromCatalog.description, 'Platform');
    assert.equal(fromCatalog.unitPrice, '100.00');
    assert.equal(fromCatalog.quantity, '1', 'a zero quantity is one');
    assert.equal(quoteLineToJobItem({ productName: 'X', listPrice: 1 }).partNumber, null);
    assert.equal(quoteLineToJobItem({}).description, 'Quoted item');
});

test('jobFromQuote: the quote’s name without its version suffix, else the deal; the description names the quote', () => {
    assert.deepEqual(jobFromQuote({ name: 'Acme rooftop units v2', quoteNumber: 'Q-2026-004', version: 2 }, { opportunityName: 'ignored' }),
        { title: 'Acme rooftop units', description: 'From quote Q-2026-004 v2' });
    assert.equal(jobFromQuote({ name: '  ', quoteNumber: 'Q-2026-005' }, { opportunityName: 'Deal name', account: 'Acme' }).title, 'Deal name');
    assert.equal(jobFromQuote({ name: null }, { account: 'Acme' }).title, 'Acme');
    assert.equal(jobFromQuote({}, null).title, 'Job from quote');
    assert.equal(jobFromQuote({ quoteNumber: 'Q-1' }, null).description, 'From quote Q-1 v1');
});

// The deal's dispatch customer (resolveCustomerForOpp, "the first name match") is Dispatch's one rule since state
// §0.214 — src/utils/dispatchCustomer.js customerForDeal, run in tests/dispatch-customer.test.mjs.

test('fmtMoney: two places, a thousands separator, a leading minus', () => {
    assert.equal(fmtMoney(761.1), '$761.10');
    assert.equal(fmtMoney('1234567.891'), '$1,234,567.89');
    assert.equal(fmtMoney(-20), '-$20.00');
    assert.equal(fmtMoney(null), '$0.00');
});

// ── the schema and its apply script ──────────────────────────────────────────

test('schema: dispatch_jobs.quote_id and the invoices table with its unique (org, number) index; the apply script and the test-schema guard name both', () => {
    const s = code(read('db/schema.ts'));
    assert.ok(s.includes("    quoteId:            text('quote_id'),"), 'the quote link on the job');
    assert.ok(s.includes("export const invoices = pgTable('invoices', {"));
    assert.ok(s.includes("    uniqueIndex('invoices_org_number_uq').on(t.orgId, t.invoiceNumber),"));
    assert.ok(s.includes("    index('invoices_org_job_idx').on(t.orgId, t.jobId),"));
    for (const col of ['quickbooksId', 'quickbooksRealmId', 'quickbooksSyncedAt', 'quickbooksSyncError']) assert.ok(s.includes(col + ':'), `${col} reserved for the export`);
    assert.ok(existsSync(new URL('../db/apply-invoices.mjs', import.meta.url)));
    const a = read('db/apply-invoices.mjs');
    assert.ok(a.includes('ALTER TABLE "dispatch_jobs" ADD COLUMN IF NOT EXISTS "quote_id" text'));
    assert.ok(a.includes('CREATE TABLE IF NOT EXISTS "invoices" ('));
    assert.ok(a.includes('CREATE UNIQUE INDEX IF NOT EXISTS "invoices_org_number_uq" ON "invoices" ("org_id", "invoice_number")'));
    assert.ok(!/DROP |TRUNCATE|ALTER COLUMN/.test(a), 'additive only');
    const g = code(read('tests/integration/_schema-guard.mjs'));
    assert.ok(g.includes("    ['invoices', 'id'],"));
    assert.ok(g.includes("    ['dispatch_jobs', 'quote_id'],"));
});

// ── the job endpoint: the mirror and the link are not the client’s to write ──

test('dispatch-jobs.mjs: quoteId is read, never accepted on PUT; the three invoice columns are off the PUT allowlist and untouched by a POST sent again (§18b44)', () => {
    const f = code(read('netlify/functions/dispatch-jobs.mjs'));
    assert.ok(f.includes('export function normaliseJob(row) {'), 'shared with the two new functions');
    assert.ok(f.includes('export async function nextJobNumber(orgId, year) {'));
    assert.ok(f.includes("        quoteId:          row.quoteId           ?? row.quote_id           ?? null,"));
    const scalar = f.slice(f.indexOf('const scalarFields = ['), f.indexOf('];', f.indexOf('const scalarFields = [')));
    for (const k of ['quoteId', 'invoiceAmount', 'invoiceStatus', 'invoicePaidAt', 'jobNumber']) assert.ok(!scalar.includes(`'${k}'`), `${k} is not client-writable`);
    assert.ok(scalar.includes("'customerPoNumber'"), 'the PO stays writable');
    // Moved in §0.268: the write answers its own row (.returning()).
    // Reversed in §0.290: the POST was an upsert, its set leaving the three invoice columns out; it is a create only — a job
    // this org holds is answered before the insert, and a taken id writes nothing, so a create sent again leaves the mirror alone.
    const post = f.slice(f.indexOf("'id, customerId, title required'"), f.indexOf("action: 'dispatch_job.created'"));
    assert.ok(post.includes('const landed = await heldJob(orgId, data.id);\n            if (landed) return landed;')
        && post.includes('if (landed) return landed;') && post.indexOf('if (landed) return landed;') < post.indexOf('db.insert(dispatchJobs).values(row).returning(),'),
        'a create sent again leaves the mirror of the job it made alone');
    assert.ok(!/onConflictDoUpdate|db\.update\(/.test(post) && (post.match(/db\.insert\(dispatchJobs\)/g) || []).length === 1, 'REGRESSION: the create writes over a job it finds');
    assert.ok(!/quoteId:\s+data\.quoteId/.test(f), 'the POST never takes a quote id from the body');
    const c = code(read('netlify/functions/dispatch-customers.mjs'));
    assert.ok(c.includes('export async function nextCustomerNumber(orgId) {'));
});

// ── quote-to-job.mjs ─────────────────────────────────────────────────────────

test('quote-to-job.mjs: technician 403, the one Dispatch gate (the switch and the role) before any read, the quote read BY ORG, Accepted only, one job per quote, the link written on insert, the audit word', () => {
    const f = code(read('netlify/functions/quote-to-job.mjs'));
    assert.ok(f.includes("import { quoteCanBecomeJob, jobFromQuote, quoteLineToJobItem, quoteDiscountJobItems, cleanProductTypes } from '../../src/utils/invoices.js';"));
    // Moved in §0.444: through the one reader New Job's create asks too (_jobDeal.mjs, run by tests/job-create.test.mjs).
    assert.ok(f.includes('const { found, linkTo, account, lists } = await customerOfDeal(orgId, opp);') && code(read('netlify/functions/_jobDeal.mjs')).includes('const found = customerForDeal(lists.customers, opp, lists.accounts);'), "the deal's customer by Dispatch's one rule (state §0.214)");
    assert.ok(f.includes("if (isTechnician(auth.userRole)) return reply(403, { error: 'Technicians cannot convert quotes.' });"));
    assert.ok(!f.includes('requireWrite') && !f.includes('dispatchEnabledFor'), 'one gate, not a local copy of it');
    const gate = f.indexOf('const gate = await dispatchGate(auth, event, headers);');
    const quoteRead = f.indexOf('await db.select().from(quotes).where(and(eq(quotes.id, quoteId), eq(quotes.orgId, orgId))).limit(1);');
    assert.ok(gate !== -1 && quoteRead !== -1 && gate < quoteRead, 'the gate answers before the quote is read');
    assert.ok(f.includes('const extra = gate.extra;'), 'the product types come from the gate’s one settings read');
    assert.ok(f.includes("if (!quote) return reply(404, { error: 'Quote not found' });"), 'another org’s quote is a 404, never a probe');
    assert.ok(f.includes('if (!quoteCanBecomeJob(quote)) {'));
    // Moved in §0.261: said 'already' — an earlier press made it, read by the screen as landed (the unknown-save rule's Part 6).
    assert.ok(f.includes("if (existing) return reply(409, { error: `${existing.jobNumber || 'A job'} already exists for this quote.`, code: 'already', job: existing });"));
    assert.ok(f.includes('                quoteId: quote.id,'), 'the link is written with the job');
    assert.ok(f.includes("status: 'unscheduled', priority: 'normal', timeSlot: 'anytime',"), 'created unscheduled — no notification is due');
    assert.ok(f.includes("action: 'dispatch_job.created_from_quote'"));
    assert.ok(code(read('netlify/functions/_jobDeal.mjs')).includes('.from(dispatchCustomers).where(eq(dispatchCustomers.orgId, orgId));'), 'customers resolved in THIS org');
    assert.ok(f.includes('.from(products).where(eq(products.orgId, orgId))'), 'SKUs from THIS org’s catalog');
    assert.ok(f.includes('.where(and(eq(dispatchJobs.orgId, orgId), eq(dispatchJobs.quoteId, quoteId)))'), 'the link is read by org');
    assert.ok(f.includes('const types = cleanProductTypes(extra.productTypes);'), 'the Admin’s kinds, from THIS org’s settings');
    assert.ok(f.includes('...jobItemToTheCent(quoteLineToJobItem(li, i, byId.get(li?.productId) || null, types)),'), 'and handed to every line');
});

test('product & service types: settings.mjs carries productTypes in BOTH halves (18b12); the Settings card, its panel and the Catalog’s Type select read the org’s list', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    assert.ok(s.includes("import { cleanProductTypes } from '../../src/utils/invoices.js';"));
    assert.ok(s.includes('                productTypes:         cleanProductTypes(row.extra?.productTypes),'), 'the GET half — the built-ins even when never saved');
    assert.ok(s.includes("                productTypes:         'productTypes'         in data ? cleanProductTypes(data.productTypes)    : existingExtra.productTypes         || null,"), 'the PUT half — read-then-merge, cleaned');
    const cat = read('src/Tabs/settings/catalogue.js');
    assert.ok(cat.includes("{ id:'product-types',    scope:'workspace', category:'Quoting', name:'Product & service types',"));
    const cards = code(read('src/utils/settingsCards.js'));
    assert.ok(cards.includes("    if (item.id === 'product-types')   statusDetail = countOrNull(len(settings?.productTypes), 'type');"));
    const av = code(read('src/Tabs/AdminView.jsx'));
    assert.ok(av.includes("import { ProductTypesDetail } from './settings/quoting/ProductTypesDetail.jsx';"));
    assert.ok(av.includes("        'product-types':        'product-types',"));
    assert.ok(av.includes("        if (id === 'product-types')   return <ProductTypesDetail  settings={settings} setSettings={setSettings} onBack={onBack} setSettingsDirty={setSettingsDirty} settingsSaveRef={settingsSaveRef}/>;"));
    const panel = code(read('src/Tabs/settings/quoting/ProductTypesDetail.jsx'));
    assert.ok(panel.includes("import { cleanProductTypes, BUILTIN_PRODUCT_TYPES, JOB_LINE_TYPES } from '../../../utils/invoices.js';"), 'one vocabulary');
    assert.ok(panel.includes('const payload = { productTypes: cleanProductTypes(types) };'), 'saved cleaned');
    assert.ok(panel.includes('const answer = await putSettings(payload, opened);'), 'through the shared save (a refusal throws), naming the tokens the panel opened with (state §0.226)');
    // Moved in §0.264 (the unknown-save rule, Part 5): "Could not save" only for the server's own refusal; a save whose
    // answer proved nothing says putSettings' may-have sentence as it is (settingsSaid).
    assert.ok(panel.includes("setError(settingsSaid(e, (e) => 'Could not save: ' + failureWords(e)));"), 'and is shown');
    assert.ok(panel.includes('{builtin ? <span/> : ('), 'a built-in cannot be removed');
    assert.ok(!panel.includes('updatedAt="') && !panel.includes('updatedBy='), 'no typed edit history');
    const q = code(read('src/Tabs/QuotesTab.jsx'));
    assert.ok(q.includes('    const typeOpts  = cleanProductTypes(settings?.productTypes);'), 'the Catalog’s Type select is the org’s list');
    assert.ok(!q.includes("pbCfg.types      || ['recurring', 'one_time', 'service']"), 'the fixed list is gone');
    assert.ok(q.includes('{typeOpts.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}'), 'names shown, ids stored');
    assert.ok(q.includes('    const productTypes  = useMemo(() => cleanProductTypes(settings?.productTypes), [settings?.productTypes]);')
        && q.includes("label: productTypeWords(type, productTypes) || '—' };"), 'the badge names a custom type — the org\'s, through the quote configuration (§0.173)');
});

// ── invoices.mjs ─────────────────────────────────────────────────────────────

test('invoices.mjs: technician 403, every read and write by org, totals recomputed, the transition table and the draft-only edit enforced, the job re-mirrored after every write, Admin-only draft-only delete', () => {
    const f = code(read('netlify/functions/invoices.mjs'));
    assert.ok(f.includes("if (isTechnician(auth.userRole)) return reply(403, { error: 'Technicians cannot view invoices.' });"));
    assert.ok(f.includes("const prefix = `INV-${year}-`;"));
    assert.ok(f.includes("return prefix + String(max + 1).padStart(4, '0');"));
    assert.ok((f.match(/eq\(invoices\.orgId, orgId\)/g) || []).length >= 11, 'every invoice statement carries the org');   // Moved in §0.287 (a floor with room to spare passes a deletion — the scoped run's survivor): 9 → 10, measured; 11 since §0.448
    assert.ok(f.includes('lineItems: lines, ...totalsFor(lines, taxRate),'), 'the client never sets a total');
    assert.ok(f.includes("if (editing.length && !isInvoiceEditable(current.status)) {"));
    assert.ok(f.includes('if (!canTransition(current.status, to)) {'));
    assert.ok(f.includes('if (live) return openOn(live);') && f.includes("const openOn = (live) => reply(409, { error: `${live.invoiceNumber} is already open on this job. Void it to start another.`, invoice: normaliseInvoice(live) });"));
    // Moved in §0.267: each write and the job's mirror are one batch (withMirror), the mirror reading the live invoice in SQL.
    assert.equal((f.match(/await withMirror\(orgId, /g) || []).length, 2, 'PUT and DELETE each re-mirror the job with their write');
    assert.ok(f.includes('return withMirror(orgId, jobId, db.insert(invoices).values({'), 'POST too, inside its number retry');
    assert.ok(f.includes('const [rows, [job]] = (await db.batch([...first, write, mirrorStatement(orgId, jobId)])).slice(first.length);'), 'REGRESSION: the mirror written apart from its invoice');
    assert.ok(!f.includes('mirrorJob('), 'REGRESSION: a mirror read and written after the invoice, on its own');
    // The live invoice in SQL, as isLiveInvoice and liveInvoiceFor read it: the job's, this org's, not void, newest first;
    // no live invoice reads 'none' (mirrorForJob). tests/integration/invoices.itest.mjs runs it.
    const liveAt = f.indexOf('const liveInvoiceCol = (orgId, jobId, col) => sql`(${db.select({ v: col }).from(invoices)');
    assert.ok(liveAt >= 0, 'the live invoice read in SQL');
    const live = f.slice(liveAt, f.indexOf('.limit(1)})`;', liveAt));
    assert.ok(live.includes("eq(invoices.orgId, orgId), eq(invoices.jobId, jobId), sql`${invoices.status} <> 'void'`") && live.includes('.orderBy(desc(invoices.createdAt))'),
        'REGRESSION: the mirror reads a void invoice, another job\'s or another org\'s, or not the newest');
    assert.ok(f.includes("invoiceStatus: sql`coalesce(${liveInvoiceCol(orgId, jobId, invoices.status)}, 'none')`,"), 'no live invoice: none');
    assert.ok(f.includes('invoiceAmount: liveInvoiceCol(orgId, jobId, invoices.total),') && f.includes('invoicePaidAt: liveInvoiceCol(orgId, jobId, invoices.paidAt),'));
    assert.ok(f.includes('if (!updated) return await missedInvoice(orgId, id);') && f.includes("if (!now) return reply(404, { error: 'Not found' });"), 'a PUT whose invoice went since it was read: 404, never a crash on its row');
    assert.ok(f.includes("const forbidden = requireRole(auth, ['Admin'], headers);\n            if (forbidden) return forbidden;"));
    assert.ok(f.includes("if (current.status !== 'draft') return reply(422, { error: `${current.invoiceNumber} is ${current.status} — void it instead of deleting it.` });"));
    for (const a of ['invoice.created', 'invoice.issued', 'invoice.paid', 'invoice.voided', 'invoice.updated', 'invoice.deleted']) assert.ok(f.includes(`'${a}'`), a);
    const s = code(read('src/Tabs/settings/audit/AuditDetail.jsx'));
    assert.ok(s.includes("invoice:'data',"), 'the log files an invoice under Data');
});

// ── the Quotes card ──────────────────────────────────────────────────────────

test('QuotesTab: Customer accepted for an acceptable quote (editors only); the job card for an accepted one — off-switch note, the job once it exists, the button for editors; the read keyed on the quote, its status and the org’s switch', () => {
    const s = code(read('src/Tabs/QuotesTab.jsx'));
    assert.ok(s.includes("import { quoteCanBeAccepted, quoteCanBecomeJob, invoiceStatusLabel, fmtMoney, cleanProductTypes, productTypeWords, productTypeListed, productTypeHeld, DEFAULT_PRODUCT_TYPES } from '../utils/invoices.js';"));
    assert.ok(s.includes('{quoteCanBeAccepted(quote) && onAccept && ('));
    assert.ok(s.includes('Customer accepted this quote →'));
    assert.ok(s.includes('{quoteCanBecomeJob(quote) && ('));
    assert.ok(s.includes('Dispatch is off for this workspace.'));
    assert.ok(s.includes("{jobBusy ? 'Creating job…' : 'Create dispatch job →'}"));
    assert.ok(s.includes("onAccept={canEdit ? handleAccept : null} dispatchEnabled={!!settings?.dispatchEnabled}"));
    assert.ok(s.includes('onCreateJob={canCreateJob ? handleCreateJob : null} />}'), 'only whoever runs Dispatch is offered the button (§0.152)');
    assert.ok(s.includes("const canCreateJob = dispatchAccessOf(userRole, settings) === 'full';"));
    // The accept names only the status since §0.156 — the server merges over the stored quote.
    assert.ok(s.includes("const handleAccept          = () => leavingEditor(() => moveQuote(activeQuote, 'Accepted'));"));
    // Moved in §0.280: with the stamp its screen's copy holds — still no copy of the lines.
    assert.ok(s.includes('try { return await handleSaveQuote({ id: q.id, status, ...extra, ifStamp: q.stamp }, q); }'), 'a move carries no copy of the lines');
    // Moved in §0.249 (the refusal sweep, Part 12): the ok check first, the refusal read once — RUN in tests/refusal-sweep.test.mjs Part 12b.
    assert.ok(s.includes("if (res.status === 409 && refused?.job) { setLinkedJob(refused.job); setJobUnread(false); return; }"), 'an existing job is adopted');
    // Moved in §0.262 (the unknown-save rule, Part 3): only the server's own refusal is "not created"; any other may have made it.
    assert.ok(s.includes("setJobError(heardRefusal(res.status, refused) ? `The job was not created — ${refusalWords(res, refused)}` : maybeSaid('The job', 'created', refusalWords(res, refused)));"), 'a refusal is shown, never logged');
    assert.ok(s.includes("}, [activeQuote?.id, activeQuote?.status, settings?.dispatchEnabled]);"), 'the read re-keys on the quote and the switch');
    assert.ok(s.includes("if (!activeQuote || !quoteCanBecomeJob(activeQuote) || !settings?.dispatchEnabled) { setJobLoading(false); return; }"));
    assert.ok(s.includes('{jobError && <div role="alert"'));
});

// ── the Dispatch panel and view ──────────────────────────────────────────────

test('DispatchTab: the invoice panel and the Invoices view at module scope; the sub-tab, the caption and the mount; the panel under the job editor adopting the mirrored job; a void through the app-wide confirm; the board reads the mirror', () => {
    const s = code(read('src/Tabs/DispatchTab.jsx'));
    assert.ok(s.includes("    JOB_LINE_TYPES, todayYmd as invoiceToday, fmtMoney, sortInvoicesForList, dueDateFollowing } from '../utils/invoices.js';"));
    assert.ok(s.includes("const rows = sortInvoicesForList(list.filter(i => filter === 'all' || i.status === filter));"), 'the Invoices view runs the list order');
    assert.ok(s.includes("opacity: inv.status === 'void' ? 0.55 : 1"), 'a void row is dimmed');
    assert.ok(s.includes("style={{ width: '100%', marginTop: 2, background: T.surface2, border: `1px solid ${T.borderStrong}`, color: T.ink, padding: '8px 12px', fontSize: 12.5, fontWeight: 600,"), '+ Add line is a full-width button, not a faint dashed chip');
    for (const c of ['InvoiceStatusPill', 'InvoiceLineEditor', 'InvoiceTotals', 'JobInvoicePanel', 'InvoicesView']) {
        assert.ok(new RegExp(`^const ${c} = \\(`, 'm').test(s), `${c} is declared at module scope`);
    }
    assert.ok(s.includes("                    { id: 'invoices',  label: 'Invoices' },"));
    assert.ok(s.includes("view === 'invoices' ? 'Invoices' :"));
    assert.ok(s.includes("                ) : view === 'invoices' ? (\n                    <InvoicesView customers={customers} jobsRaw={jobsRaw} onOpenJob={openJobRecord}/>"));
    assert.ok(s.includes('{selected && <JobInvoicePanel key={selected.id} job={selected} showConfirm={showConfirm} onJobMirror={onSaved}\n                            onSaid={onSaid} onWork={setInvoiceWork} onEnded={ended}/>}'));
    assert.ok(s.includes('openJobRequest={openJobRequest} showConfirm={showConfirm}'));
    // Moved in §0.286: the editor's onSaved (the panel's onJobMirror) puts the job through adoptJob, which maps it by the
    // board's one mapping (boardJobOf) — the mirrored amount is that mapping's `value`, no copy of its own.
    assert.ok(s.includes('onSaved={adoptJob}/>'), 'the mirror reaches the parent\'s adoptJob');
    assert.ok(s.includes('const drawn = boardJobOf(row, customers, at ? [at] : locations);') && s.includes('prev.map(j => (j.id === row.id ? { ...j, ...drawn } : j))'), 'adoptJob maps it into the board');
    const boardJobOf = s.slice(s.indexOf('const boardJobOf = (j, customers, locations) => {'), s.indexOf('export default function DispatchTab()'));
    assert.ok(boardJobOf.includes('        value:          parseFloat(j.invoiceAmount || 0),'), 'the board adopts the mirrored amount');
    assert.ok(s.includes('if (showConfirm) showConfirm(`Void ${invoice.invoiceNumber}? It stays on record as void, and a new invoice can be raised for this job.`, go, true, { confirm: \'Void invoice\' });'), 'the danger variant');
    // Moved pin (§0.272): its button says "Void invoice", never the danger default "Delete" (tests/house-dialogs.test.mjs).
    // Moved in §0.263 (the unknown-save rule, Part 4): the refusal's body read once (writeRefusalOf); only the server's own
    // refusal says "not", any other answer may have written it; a create answered 409 naming the job's invoice adopts it.
    assert.ok(s.includes('                const r = await writeRefusalOf(res);'), 'a refusal\'s body read once');
    assert.ok(s.includes("say(!r.heard ? maybeSaid('The invoice', done, r.words) : creates && createUnsure.current"), 'a refusal is shown in the panel, in the house words (state §0.248); one that proves nothing as maybe (§0.263)');
    assert.ok(s.includes("if (options.method === 'POST' && res.status === 409 && r.body?.invoice && typeof r.body.invoice === 'object') { adopt({ invoice: r.body.invoice }); if (!shownRef.current) say(r.words); return r.body; }"), 'a create answered that the job holds an invoice shows it (§0.263)');
    assert.ok(s.includes("if (r.body?.code === 'stale' && r.body.invoice) { adopt({ invoice: r.body.invoice }); setDraft(null); setPaying(null); }"), 'changed meanwhile: shown as it stands, the old form over it closed (§0.439)');
    assert.ok(s.includes('if (data.job && onJobMirror) onJobMirror(data.job);'), 'the server’s job is adopted');
    assert.ok(s.includes("setInvoice(list.find(isLiveInvoice) || list[0] || null);"), 'the live invoice leads');
    assert.ok(s.includes("<InvoiceTotals lines={cleanInvoiceLines(draft.lineItems)} taxRate={draft.taxRate}/>"), 'the draft’s preview runs the same arithmetic');
    // The five old native time inputs elsewhere in this file are a sweep of their own (state §9); none is added here.
    const panel = s.slice(s.indexOf('const InvoiceStatusPill = ('), s.indexOf('const JobsView = ('));
    assert.ok(panel.length > 1000 && !panel.includes('type="time"'), 'no native time picker in the invoice panel or the Invoices view');
});

test('the price book is ONE: Quotes → Price Book (the products table) — the sub-tab renamed, the Settings card opens it, the demo panel gone', () => {
    const q = code(read('src/Tabs/QuotesTab.jsx'));
    assert.ok(q.includes("                    { id: 'catalog',      label: 'Price Book' },"), 'the sub-tab reads Price Book; the id keeps the stored preference');
    assert.ok(q.includes(">Price Book</div>"), 'the builder rail');
    assert.ok(!/label: 'Catalog'|Product Catalog|build your catalog|from the catalog on the left|No products in catalog yet/.test(q), 'no "catalog" left in the tab’s copy');
    const av = code(read('src/Tabs/AdminView.jsx'));
    assert.ok(!av.includes('PriceBookDetail'), 'the panel is not imported or rendered');
    assert.ok(av.includes("onOpen={it.id === 'price-book' ? openQuotesPriceBook : DETAIL_PANELS[it.id] ? () => openItem(it) : undefined}/>)}"), 'the card opens the price book');
    assert.ok(av.includes("const go = () => { localStorage.setItem('tab:quotes:subTab', 'catalog'); if (setActiveTab) setActiveTab('quotes'); };"), 'Quotes, on its Price Book sub-tab');
    assert.ok(/const openQuotesPriceBook = \(\) => \{\s*const go = [^\n]*\n\s*askLeave\(go\);/.test(av), 'behind the same leave guard as a panel');
    assert.ok(!existsSync(new URL('../src/Tabs/settings/quoting/PriceBookDetail.jsx', import.meta.url)), 'the demo panel is deleted');
    const cat = read('src/Tabs/settings/catalogue.js');
    assert.ok(cat.includes("name:'Price book',            desc:'The products and services your quotes draw from — opens Quotes → Price Book', status:'linked',  statusDetail:null,   link:true },"));
    const cards = code(read('src/utils/settingsCards.js'));
    assert.ok(!cards.includes("item.id === 'price-book'"), 'no count from the unread demo list');
    const p = code(read('src/Tabs/settings/quoting/ProductTypesDetail.jsx'));
    assert.ok(p.includes('Each product in Quotes → Price Book carries one of these types.'));
});

test('the suites: the integration suite is in test:int and this file is in the harness', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.ok(pkg.scripts['test:int'].includes('tests/integration/invoices.itest.mjs'));
    // The SUITES value itself, never the whole harness: a comment there naming this file met the old pin (§0.204 review P1).
    const suites = read('scripts/mutate-import.mjs').replace(/\r\n/g, '\n').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/invoices.test.mjs'), 'SUITES runs this file');
    const a = read('tests/audit-coverage.test.mjs');
    assert.ok(a.includes("'quote-to-job.mjs':             ['dispatch_job.created_from_quote', 'dispatch_customer.created'],"));
    assert.ok(a.includes("'invoices.mjs':                 ['invoice.created', 'invoice.updated', 'invoice.issued', 'invoice.paid', 'invoice.voided', 'invoice.deleted'],"));
});

// tests/integration/invoices.itest.mjs
// Quote → job → invoice (state §0.149) against the real test database. Proves:
// an ACCEPTED quote becomes one job — the customer resolved through the deal's
// account (or created), the quote's lines as the job's line items at the net
// price, quote_id on the job, a history row, an audit row naming the quote;
// a second conversion is a 409 with the job; a Draft quote is refused; an org
// with Dispatch off is refused before anything is read; another org's quote is
// a 404; a Technician and a ReadOnly user are refused. Then the invoice: a
// draft from the job's lines, numbered INV-YYYY-0001, terms from the quote, the
// due date from the terms, the job MIRRORED; one live invoice per job; a draft
// edit recomputes the totals server-side; draft → paid is refused; issued;
// lines refused once issued; paid with the date and amount mirrored; nothing
// leaves paid; void then a fresh invoice; delete Admin-only and draft-only,
// the mirror reset; org B reads nothing and cannot touch org A's rows.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST; db/apply-invoices.mjs --test first)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { GATES } from './_gates.mjs';

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            const userRole = event.headers?.['x-test-role'] || 'Dispatcher';   // the role that runs Dispatch (§0.152)
            const userId = event.headers?.['x-test-user'] || 'clerk_' + orgId;
            return { userId, orgId, userRole, managedReps: [], error: null };
        },
        ...GATES,
    },
});
// dispatch-jobs.mjs (imported for its number generator) pulls the senders in;
// nothing here schedules a job, so nothing should send — recorded, never sent.
const mails = [];
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async (o) => { mails.push(o); return { success: true }; }, emailTemplates: {} },
});
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, {
    namedExports: { sendSms: async () => ({ success: true }), smsTemplates: {}, normalizePhone: (p) => p },
});

const { handler: toJob }   = await import('../../netlify/functions/quote-to-job.mjs');
const { handler: invoicesFn } = await import('../../netlify/functions/invoices.mjs');
const { handler: jobsFn } = await import('../../netlify/functions/dispatch-jobs.mjs');
const { db } = await import('../../db/index.js');
const {
    invoices, quotes, opportunities, products, settings, users, auditLog,
    dispatchJobs, dispatchJobLineItems, dispatchJobStatusHistory, dispatchCustomers, accounts,
} = await import('../../db/schema.js');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { eq, and, asc } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');
const { dueDateFromTerms } = await import('../../src/utils/invoices.js');

const ORG_A = 'itest_inv_A', ORG_B = 'itest_inv_B', ORG_C = 'itest_inv_C';
const ORGS = [ORG_A, ORG_B, ORG_C];
const ACCT_A = 'acct_itest_inv_a';
const CUST_A = 'dcust_itest_inv_a';
const OPP_A = 'opp_itest_inv_a', OPP_A2 = 'opp_itest_inv_a2', OPP_B = 'opp_itest_inv_b';
const Q_ACCEPTED = 'q_itest_inv_accepted', Q_DRAFT = 'q_itest_inv_draft', Q_A2 = 'q_itest_inv_a2', Q_B = 'q_itest_inv_b';
const PROD = 'prod_itest_inv', PROD_EQUIP = 'prod_itest_inv_equip';
const DISPATCHER = 'clerk_itest_inv_dispatcher';
// Two sales reps in A (§0.155): REP owns OPP_A, the deal Q_ACCEPTED sits on; REP2
// owns nothing. A quote's deal decides who may see the job it became.
const REP = 'clerk_itest_inv_rep', REP2 = 'clerk_itest_inv_rep2';
const YEAR = new Date().getFullYear();

const call = (fn, method, org, { body, params, role, user } = {}) => fn({
    httpMethod: method,
    queryStringParameters: params || {},
    headers: { 'x-test-org': org, 'x-test-user': user || DISPATCHER, ...(role ? { 'x-test-role': role } : {}) },
    body: body ? JSON.stringify(body) : undefined,
});
const parse = (r) => ({ status: r.statusCode, body: JSON.parse(r.body || '{}') });
const jobRow = async (id) => (await db.select().from(dispatchJobs).where(eq(dispatchJobs.id, id)))[0];
const auditRows = (org, action) => db.select().from(auditLog).where(and(eq(auditLog.orgId, org), eq(auditLog.action, action)));

const cleanup = async () => {
    for (const o of ORGS) {
        await db.delete(invoices).where(eq(invoices.orgId, o));
        await db.delete(dispatchJobLineItems).where(eq(dispatchJobLineItems.orgId, o));
        await db.delete(dispatchJobStatusHistory).where(eq(dispatchJobStatusHistory.orgId, o));
        await db.delete(dispatchJobs).where(eq(dispatchJobs.orgId, o));
        await db.delete(dispatchCustomers).where(eq(dispatchCustomers.orgId, o));
        await db.delete(quotes).where(eq(quotes.orgId, o));
        await db.delete(opportunities).where(eq(opportunities.orgId, o));
        await db.delete(accounts).where(eq(accounts.orgId, o));
        await db.delete(products).where(eq(products.orgId, o));
        await db.delete(settings).where(eq(settings.orgId, o));
        await db.delete(users).where(eq(users.orgId, o));
        await db.delete(auditLog).where(eq(auditLog.orgId, o));
    }
};

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values([
        // Org A's Admin defined a custom type (Equipment → material) and left the built-ins alone.
        { id: 'settings_' + ORG_A, orgId: ORG_A, companyName: 'Itest Invoicing A', extra: { dispatchEnabled: true, productTypes: [{ id: 'pt_equip', name: 'Equipment', lineKind: 'material' }] } },
        { id: 'settings_' + ORG_B, orgId: ORG_B, companyName: 'Itest CRM-only B', extra: { dispatchEnabled: false } },
        // Org C opens Dispatch to its sales reps (§0.152) — the one org where a rep gets past the gate.
        { id: 'settings_' + ORG_C, orgId: ORG_C, companyName: 'Itest Dispatch C', extra: { dispatchEnabled: true, repsCanUseDispatch: true } },
    ]);
    await db.insert(users).values([
        { id: 'usr_itest_inv_a', clerkUserId: DISPATCHER, name: 'Itest Dispatcher', email: 'inv-dispatcher@itest.local', role: 'Dispatcher', orgId: ORG_A },
        { id: 'usr_itest_inv_rep', clerkUserId: REP, name: 'Itest Rep', email: 'inv-rep@itest.local', role: 'User', orgId: ORG_A },
        { id: 'usr_itest_inv_rep2', clerkUserId: REP2, name: 'Itest Rep Two', email: 'inv-rep2@itest.local', role: 'User', orgId: ORG_A },
    ]);
    invalidateRoster();
    await db.insert(products).values([
        { id: PROD, orgId: ORG_A, name: 'Itest Platform', sku: 'PLT-1', productType: 'recurring', listPrice: '100.00', unit: 'month' },
        { id: PROD_EQUIP, orgId: ORG_A, name: 'Itest Condenser', sku: 'CND-9', productType: 'pt_equip', listPrice: '1200.00', unit: 'flat' },
    ]);
    // Live, as the deal and the customer name it: a job links to no account the org no longer holds (state §0.444).
    await db.insert(accounts).values({ id: ACCT_A, orgId: ORG_A, name: 'Itest Customer A' });
    await db.insert(dispatchCustomers).values([
        { id: CUST_A, orgId: ORG_A, name: 'Itest Customer A', accountId: ACCT_A, customerType: 'commercial', customerNumber: 'CUST-0001' },
    ]);
    await db.insert(opportunities).values([
        { id: OPP_A,  orgId: ORG_A, pipelineId: 'pipe_itest', stage: 'Closed Won', opportunityName: 'Itest rooftop units', account: 'Itest Customer A', accountId: ACCT_A, ownerId: 'usr_itest_inv_rep', salesRep: 'Itest Rep' },
        { id: OPP_A2, orgId: ORG_A, pipelineId: 'pipe_itest', stage: 'Closed Won', opportunityName: 'Brand new deal', account: 'Brand New Co', accountId: null },
        { id: OPP_B,  orgId: ORG_B, pipelineId: 'pipe_itest', stage: 'Closed Won', opportunityName: 'B deal', account: 'B Co' },
    ]);
    const lines = [
        { productId: PROD, productName: 'Itest Platform', productType: 'recurring', unit: 'month', listPrice: 100, quantity: 2, discountPct: 10 },
        { productId: 'p_none', productName: 'Install service', productType: 'service', listPrice: 500, quantity: 1 },
        { productId: PROD_EQUIP, productName: 'Itest Condenser', productType: 'pt_equip', listPrice: 1200, quantity: 1 },
    ];
    await db.insert(quotes).values([
        { id: Q_ACCEPTED, orgId: ORG_A, opportunityId: OPP_A,  quoteNumber: 'Q-2026-901', version: 2, name: 'Itest rooftop units v2', status: 'Accepted', paymentTerms: 'Net 15 · Annual', lineItems: lines },
        { id: Q_DRAFT,    orgId: ORG_A, opportunityId: OPP_A,  quoteNumber: 'Q-2026-902', version: 1, name: 'Itest draft v1', status: 'Draft', lineItems: lines },
        { id: Q_A2,       orgId: ORG_A, opportunityId: OPP_A2, quoteNumber: 'Q-2026-903', version: 1, name: 'Brand new deal v1', status: 'Accepted', lineItems: [] },
        { id: Q_B,        orgId: ORG_B, opportunityId: OPP_B,  quoteNumber: 'Q-2026-904', version: 1, name: 'B v1', status: 'Accepted', lineItems: lines },
    ]);
});

after(async () => { await cleanup(); });

let jobA = null;     // the job Q_ACCEPTED became
let jobA2 = null;    // the job Q_A2 became (a created customer)
let invA = null;     // the invoice on jobA

// ── quote → job ──────────────────────────────────────────────────────────────

test('an accepted quote becomes one unscheduled job: the customer resolved by the deal’s account, the quote’s lines at net price, quote_id, a history row, an audit row naming the quote', async () => {
    const r = parse(await call(toJob, 'POST', ORG_A, { body: { quoteId: Q_ACCEPTED } }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    jobA = r.body.job;
    assert.equal(r.body.customerCreated, false);
    assert.equal(jobA.customerId, CUST_A, 'resolved through the account, not created');
    assert.equal(jobA.quoteId, Q_ACCEPTED);
    assert.equal(jobA.opportunityId, OPP_A);
    assert.equal(jobA.accountId, ACCT_A);
    assert.equal(jobA.title, 'Itest rooftop units', 'the " v2" dropped');
    assert.equal(jobA.description, 'From quote Q-2026-901 v2');
    assert.equal(jobA.status, 'unscheduled');
    assert.match(jobA.jobNumber, /^JOB-\d{4}-\d{4}$/);
    assert.equal(jobA.invoiceStatus, 'none');
    assert.equal(jobA.invoice, null);

    const items = await db.select().from(dispatchJobLineItems)
        .where(and(eq(dispatchJobLineItems.orgId, ORG_A), eq(dispatchJobLineItems.jobId, jobA.id))).orderBy(asc(dispatchJobLineItems.sortOrder));
    assert.equal(items.length, 3);
    assert.deepEqual([items[0].itemType, items[0].description, items[0].partNumber, items[0].quantity, items[0].unitPrice, items[0].totalPrice, items[0].taxable],
        ['fee', 'Itest Platform', 'PLT-1', '2.00', '90.00', '180.00', true], 'list 100 less 10% = 90, ×2; the SKU from THIS org’s catalog; a built-in type at its default kind');
    assert.deepEqual([items[1].itemType, items[1].description, items[1].partNumber, items[1].unitPrice], ['labor', 'Install service', null, '500.00']);
    assert.deepEqual([items[2].itemType, items[2].description, items[2].partNumber, items[2].unitPrice], ['material', 'Itest Condenser', 'CND-9', '1200.00'], 'the Admin’s own type decides the kind');

    const hist = await db.select().from(dispatchJobStatusHistory).where(and(eq(dispatchJobStatusHistory.orgId, ORG_A), eq(dispatchJobStatusHistory.jobId, jobA.id)));
    assert.equal(hist.length, 1);
    assert.equal(hist[0].note, 'Job created from quote Q-2026-901 v2');

    const audit = await auditRows(ORG_A, 'dispatch_job.created_from_quote');
    assert.equal(audit.length, 1);
    assert.equal(audit[0].entityId, jobA.id);
    assert.equal(audit[0].userName, 'Itest Dispatcher', 'the caller is named');
    assert.match(audit[0].detail, /^from Q-2026-901 v2 · 3 line items$/);
    assert.equal(mails.length, 0, 'an unscheduled job tells the customer nothing');
});

test('a second conversion is a 409 carrying the job; GET names the linked job (no invoice yet)', async () => {
    const again = parse(await call(toJob, 'POST', ORG_A, { body: { quoteId: Q_ACCEPTED } }));
    assert.equal(again.status, 409);
    assert.equal(again.body.job.id, jobA.id);
    assert.match(again.body.error, /already exists for this quote/);
    const got = parse(await call(toJob, 'GET', ORG_A, { params: { quoteId: Q_ACCEPTED } }));
    assert.equal(got.status, 200);
    assert.equal(got.body.job.id, jobA.id);
    assert.equal(got.body.job.invoice, null);
    assert.equal((await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.orgId, ORG_A), eq(dispatchJobs.quoteId, Q_ACCEPTED)))).length, 1, 'still one job');
});

test('a Draft quote is refused; an org with Dispatch off is refused before its quote is read; another org’s quote is a 404; a Technician and a ReadOnly user are refused', async () => {
    const draft = parse(await call(toJob, 'POST', ORG_A, { body: { quoteId: Q_DRAFT } }));
    assert.equal(draft.status, 422);
    assert.match(draft.body.error, /Only an accepted quote becomes a job — this one is Draft/);

    const off = parse(await call(toJob, 'POST', ORG_B, { body: { quoteId: Q_B } }));
    assert.equal(off.status, 403, 'the one Dispatch gate answers (§0.152) — it was a local 422');
    assert.match(off.body.error, /Dispatch is not enabled/);
    assert.equal((await db.select().from(dispatchJobs).where(eq(dispatchJobs.orgId, ORG_B))).length, 0, 'a CRM-only org grew no dispatch rows');

    const cross = parse(await call(toJob, 'POST', ORG_C, { body: { quoteId: Q_ACCEPTED } }));
    assert.equal(cross.status, 404, 'org C (Dispatch on) cannot see org A’s quote');
    assert.equal((await db.select().from(dispatchJobs).where(eq(dispatchJobs.orgId, ORG_C))).length, 0);
    const crossGet = parse(await call(toJob, 'GET', ORG_C, { params: { quoteId: Q_ACCEPTED } }));
    assert.equal(crossGet.status, 404, 'nor its job — a 404, as for any quote the caller cannot see (§0.155)');

    assert.equal(parse(await call(toJob, 'POST', ORG_A, { body: { quoteId: Q_A2 }, role: 'Technician' })).status, 403);
    assert.equal(parse(await call(toJob, 'GET', ORG_A, { params: { quoteId: Q_ACCEPTED }, role: 'Technician' })).status, 403);
    assert.equal(parse(await call(toJob, 'POST', ORG_A, { body: { quoteId: Q_A2 }, role: 'ReadOnly' })).status, 403);
    // A sales rep (§0.152, Jeff: reps "should not have dispatch power"): org A keeps reps out, so
    // creating the job is refused by name — and her quote card still reads the job's status.
    const repPost = parse(await call(toJob, 'POST', ORG_A, { body: { quoteId: Q_A2 }, role: 'User' }));
    assert.equal(repPost.status, 403);
    assert.match(repPost.body.error, /not open to sales reps/);
    const repGet = parse(await call(toJob, 'GET', ORG_A, { params: { quoteId: Q_ACCEPTED }, role: 'User', user: REP }));
    assert.equal(repGet.status, 200, 'the card’s read-only status — her own deal’s quote');
    assert.ok(repGet.body.job?.jobNumber, 'the job she handed off');
    // Another rep in the same org: the quote's deal is not hers, so neither is its job (§0.155).
    assert.equal(parse(await call(toJob, 'GET', ORG_A, { params: { quoteId: Q_ACCEPTED }, role: 'User', user: REP2 })).status, 404);
    // Org C opens Dispatch to reps: the gate lets her through, and org A's quote is a 404 there.
    assert.equal(parse(await call(toJob, 'POST', ORG_C, { body: { quoteId: Q_ACCEPTED }, role: 'User' })).status, 404);
    assert.equal(parse(await call(toJob, 'POST', ORG_A, { body: {} })).status, 400);
});

test('a deal with no dispatch customer gets one created in THIS org, numbered, named after the account', async () => {
    const r = parse(await call(toJob, 'POST', ORG_A, { body: { quoteId: Q_A2 } }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    jobA2 = r.body.job;
    assert.equal(r.body.customerCreated, true);
    const [cust] = await db.select().from(dispatchCustomers).where(and(eq(dispatchCustomers.orgId, ORG_A), eq(dispatchCustomers.id, jobA2.customerId)));
    assert.ok(cust, 'the customer exists in org A');
    assert.equal(cust.name, 'Brand New Co');
    assert.equal(cust.customerNumber, 'CUST-0002', 'the next number after the seeded CUST-0001');
    assert.equal((await auditRows(ORG_A, 'dispatch_customer.created')).length, 1);
    const items = await db.select().from(dispatchJobLineItems).where(and(eq(dispatchJobLineItems.orgId, ORG_A), eq(dispatchJobLineItems.jobId, jobA2.id)));
    assert.equal(items.length, 0, 'a quote with no lines makes a job with none');
});

// ── the invoice ──────────────────────────────────────────────────────────────

test('a draft invoice from the job’s lines: INV-YYYY-0001, terms from the quote, the due date from the terms, totals server-side, the job mirrored', async () => {
    const r = parse(await call(invoicesFn, 'POST', ORG_A, { body: { jobId: jobA.id, issueDate: '2026-09-16', total: 1, subtotal: 1 } }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    invA = r.body.invoice;
    assert.equal(invA.invoiceNumber, `INV-${YEAR}-0001`);
    assert.equal(invA.status, 'draft');
    assert.equal(invA.jobId, jobA.id);
    assert.equal(invA.quoteId, Q_ACCEPTED);
    assert.equal(invA.customerId, CUST_A);
    assert.equal(invA.opportunityId, OPP_A);
    assert.equal(invA.paymentTerms, 'Net 15 · Annual', 'the quote’s terms');
    assert.equal(invA.issueDate, '2026-09-16');
    assert.equal(invA.dueDate, '2026-10-01', 'Net 15 from the issue date');
    assert.equal(invA.lineItems.length, 3);
    assert.deepEqual(invA.lineItems[0], { itemType: 'fee', description: 'Itest Platform', partNumber: 'PLT-1', quantity: 2, unitPrice: 90, totalPrice: 180, taxable: true });
    assert.equal(invA.subtotal, 1880);
    assert.equal(invA.taxRate, 0);
    assert.equal(invA.total, 1880, 'the body’s total was ignored');
    assert.equal(r.body.job.id, jobA.id);
    assert.equal(r.body.job.invoiceStatus, 'draft');
    assert.equal(r.body.job.invoiceAmount, '1880.00');
    const row = await jobRow(jobA.id);
    assert.equal(row.invoiceStatus, 'draft');
    assert.equal(row.invoiceAmount, '1880.00');
    assert.equal(row.invoicePaidAt, null);
    assert.equal((await auditRows(ORG_A, 'invoice.created')).length, 1);
    const linked = parse(await call(toJob, 'GET', ORG_A, { params: { quoteId: Q_ACCEPTED } }));
    assert.equal(linked.body.job.invoice.invoiceNumber, invA.invoiceNumber, 'the quote card sees the invoice');
});

test('one live invoice per job; a draft edit recomputes the totals (tax on taxable lines only); draft → paid is refused', async () => {
    const dup = parse(await call(invoicesFn, 'POST', ORG_A, { body: { jobId: jobA.id } }));
    assert.equal(dup.status, 409);
    assert.match(dup.body.error, /is already open on this job/);

    const edit = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id: invA.id }, body: {
        lineItems: [...invA.lineItems, { description: 'Disposal fee', itemType: 'fee', quantity: 1, unitPrice: 25, taxable: false, totalPrice: 9999 }],
        taxRate: 8.25, customerPoNumber: 'PO-77', notes: 'Thank you', total: 1,
    } }));
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    assert.equal(edit.body.invoice.lineItems.length, 4);
    assert.equal(edit.body.invoice.lineItems[3].totalPrice, 25, 'the lying total was recomputed');
    assert.equal(edit.body.invoice.subtotal, 1905);
    assert.equal(edit.body.invoice.taxAmount, 155.1, '8.25% of the 1880 taxable, not of 1905');
    assert.equal(edit.body.invoice.total, 2060.1);
    assert.equal(edit.body.invoice.customerPoNumber, 'PO-77');
    assert.equal(edit.body.job.invoiceAmount, '2060.10', 'the mirror follows');
    assert.equal((await jobRow(jobA.id)).invoiceAmount, '2060.10');

    const bad = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id: invA.id }, body: { taxRate: 250 } }));
    assert.equal(bad.status, 400);
    const skip = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id: invA.id }, body: { status: 'paid' } }));
    assert.equal(skip.status, 422);
    assert.match(skip.body.error, /cannot go from draft to paid/);
    invA = edit.body.invoice;
});

test('issued: stamped and mirrored; the lines are then frozen; paid with the date and amount, mirrored to the job; nothing leaves paid', async () => {
    const issued = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id: invA.id }, body: { status: 'issued' } }));
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    assert.equal(issued.body.invoice.status, 'issued');
    assert.ok(issued.body.invoice.issuedAt);
    assert.equal((await jobRow(jobA.id)).invoiceStatus, 'issued');
    assert.equal((await auditRows(ORG_A, 'invoice.issued')).length, 1);

    const frozen = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id: invA.id }, body: { lineItems: [] } }));
    assert.equal(frozen.status, 422);
    assert.match(frozen.body.error, /only a draft can be edited/);
    assert.equal((await db.select().from(invoices).where(eq(invoices.id, invA.id)))[0].lineItems.length, 4, 'nothing changed');

    const paid = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id: invA.id }, body: { status: 'paid', paidAt: '2026-09-20' } }));
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    assert.equal(paid.body.invoice.status, 'paid');
    assert.equal(paid.body.invoice.paidAt, '2026-09-20');
    assert.equal(paid.body.invoice.amountPaid, 2060.1, 'the total when no amount is given');
    const row = await jobRow(jobA.id);
    assert.deepEqual([row.invoiceStatus, row.invoiceAmount, row.invoicePaidAt], ['paid', '2060.10', '2026-09-20']);
    assert.equal((await auditRows(ORG_A, 'invoice.paid')).length, 1);

    const undo = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id: invA.id }, body: { status: 'void' } }));
    assert.equal(undo.status, 422, 'paid is final');
    const reopen = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id: invA.id }, body: { status: 'draft' } }));
    assert.equal(reopen.status, 422);
});

test('void then a fresh invoice on the same job; delete is Admin-only and draft-only, and resets the mirror when nothing live remains', async () => {
    const first = parse(await call(invoicesFn, 'POST', ORG_A, { body: { jobId: jobA2.id, lineItems: [{ description: 'Site survey', itemType: 'labor', quantity: 2, unitPrice: 75 }] } }));
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal(first.body.invoice.invoiceNumber, `INV-${YEAR}-0002`);
    assert.equal(first.body.invoice.paymentTerms, 'Net 30', 'no quote terms on this one and no default the org saved — the app\'s');
    assert.equal(first.body.invoice.total, 150);
    assert.equal((await jobRow(jobA2.id)).invoiceStatus, 'draft');

    const voided = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id: first.body.invoice.id }, body: { status: 'void' } }));
    assert.equal(voided.status, 200);
    assert.ok(voided.body.invoice.voidedAt);
    assert.equal((await jobRow(jobA2.id)).invoiceStatus, 'none', 'a void invoice is not live — the mirror clears');
    assert.equal((await auditRows(ORG_A, 'invoice.voided')).length, 1);

    const second = parse(await call(invoicesFn, 'POST', ORG_A, { body: { jobId: jobA2.id } }));
    assert.equal(second.status, 201, 'a new invoice may follow a void one');
    assert.equal(second.body.invoice.invoiceNumber, `INV-${YEAR}-0003`);
    assert.equal(second.body.invoice.lineItems.length, 0, 'from the job’s (empty) lines');
    assert.equal((await jobRow(jobA2.id)).invoiceStatus, 'draft');

    const asUser = parse(await call(invoicesFn, 'DELETE', ORG_A, { params: { id: second.body.invoice.id } }));
    assert.equal(asUser.status, 403);
    const paidDelete = parse(await call(invoicesFn, 'DELETE', ORG_A, { params: { id: invA.id }, role: 'Admin' }));
    assert.equal(paidDelete.status, 422, 'a paid invoice is never deleted');
    const gone = parse(await call(invoicesFn, 'DELETE', ORG_A, { params: { id: second.body.invoice.id }, role: 'Admin' }));
    assert.equal(gone.status, 200);
    assert.equal((await db.select().from(invoices).where(eq(invoices.id, second.body.invoice.id))).length, 0);
    const row = await jobRow(jobA2.id);
    assert.deepEqual([row.invoiceStatus, row.invoiceAmount, row.invoicePaidAt], ['none', null, null], 'only the void one remains — the mirror is reset');
    assert.equal((await auditRows(ORG_A, 'invoice.deleted')).length, 1);
});

test('§0.441 two presses at once on one accepted quote make one job: one 201, one 409 already with that job; a line held at 1.005 is on it at the total accepted', async () => {
    const id = 'q_itest_inv_twice';
    await db.insert(quotes).values({ id, orgId: ORG_A, opportunityId: OPP_A, quoteNumber: 'Q-2026-905', version: 1, name: 'Twice v1', status: 'Accepted',
        lineItems: [{ productId: PROD, productName: 'Itest Platform', productType: 'recurring', unit: 'month', listPrice: 1000, quantity: 1.005 }] });
    const both = (await Promise.all([1, 2].map(() => call(toJob, 'POST', ORG_A, { body: { quoteId: id } })))).map(parse).sort((a, b) => a.status - b.status);
    assert.deepEqual(both.map((r) => r.status), [201, 409], JSON.stringify(both.map((r) => r.body)));
    assert.equal(both[1].body.code, 'already');
    assert.equal(both[1].body.job.id, both[0].body.job.id);
    const made = await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.orgId, ORG_A), eq(dispatchJobs.quoteId, id)));
    assert.equal(made.length, 1, 'REGRESSION: two jobs, and an invoice each');
    const [li] = await db.select().from(dispatchJobLineItems).where(eq(dispatchJobLineItems.jobId, made[0].id));
    assert.deepEqual([li.quantity, li.unitPrice, li.totalPrice].map(Number), [1, 1005, 1005]);
});

test('org C lists nothing of org A’s and cannot read, edit or delete its rows; org B (Dispatch off) is refused outright; a Technician sees no invoice at all; a ReadOnly user reads and cannot write; a rep reads only where the org opens Dispatch to reps', async () => {
    assert.equal(parse(await call(invoicesFn, 'GET', ORG_B)).status, 403, 'a CRM-only org has no invoices — the gate refuses (§0.152)');
    const list = parse(await call(invoicesFn, 'GET', ORG_C));
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.invoices, []);
    assert.equal(parse(await call(invoicesFn, 'GET', ORG_C, { params: { id: invA.id } })).status, 404);
    assert.equal(parse(await call(invoicesFn, 'GET', ORG_C, { params: { jobId: jobA.id } })).body.invoices.length, 0);
    assert.equal(parse(await call(invoicesFn, 'PUT', ORG_C, { params: { id: invA.id }, body: { notes: 'x' } })).status, 404);
    assert.equal(parse(await call(invoicesFn, 'DELETE', ORG_C, { params: { id: invA.id }, role: 'Admin' })).status, 404);
    assert.equal(parse(await call(invoicesFn, 'POST', ORG_C, { body: { jobId: jobA.id } })).status, 404, 'org A’s job is not org C’s to invoice');
    assert.equal((await db.select().from(invoices).where(eq(invoices.id, invA.id)))[0].notes, 'Thank you', 'untouched');

    assert.equal(parse(await call(invoicesFn, 'GET', ORG_A, { role: 'Technician' })).status, 403);
    const ro = parse(await call(invoicesFn, 'GET', ORG_A, { role: 'ReadOnly' }));
    assert.equal(ro.status, 200);
    assert.equal(ro.body.invoices.length, 2, 'the paid one and the void one');
    assert.equal(parse(await call(invoicesFn, 'POST', ORG_A, { body: { jobId: jobA2.id }, role: 'ReadOnly' })).status, 403);
    assert.equal(parse(await call(invoicesFn, 'GET', ORG_A, { role: 'User' })).status, 403, 'a rep in org A, which keeps reps out of Dispatch');
    assert.equal(parse(await call(invoicesFn, 'GET', ORG_C, { role: 'User' })).status, 200, 'a rep in org C, which opens it');
});

// Last: it leaves a draft on jobA2.
test("§0.442 an invoice whose quote names no terms takes the org's own default, never another org's; its due date follows its issue date and terms until one is typed; issued with no dates it is given both; no rate but its quote's", async () => {
    const keep = async (org, quoteDefaults) => {
        const [s] = await db.select().from(settings).where(eq(settings.orgId, org));
        await db.update(settings).set({ extra: { ...s.extra, quoteDefaults } }).where(eq(settings.orgId, org));
    };
    await keep(ORG_A, { paymentTerms: 'Net-45', taxRate: 8.25 });   // as the page stored it until §0.442
    await keep(ORG_C, { paymentTerms: 'Net 15' });
    const made = parse(await call(invoicesFn, 'POST', ORG_A, { body: { jobId: jobA2.id, issueDate: '2026-09-01' } }));
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const { id } = made.body.invoice;
    assert.deepEqual([made.body.invoice.paymentTerms, made.body.invoice.dueDate, made.body.invoice.taxRate], ['Net 45', '2026-10-16', 0], "the org's default terms, never its default tax rate (Q91 B)");
    const save = async (body) => {
        const r = parse(await call(invoicesFn, 'PUT', ORG_A, { params: { id }, body }));
        assert.equal(r.status, 200, JSON.stringify(r.body));
        return [r.body.invoice.issueDate, r.body.invoice.paymentTerms, r.body.invoice.dueDate];
    };
    assert.deepEqual(await save({ paymentTerms: 'Net 60' }), ['2026-09-01', 'Net 60', '2026-10-31'], 'REGRESSION: the terms moved and the due date did not');
    assert.deepEqual(await save({ issueDate: '2026-09-02' }), ['2026-09-02', 'Net 60', '2026-11-01']);
    assert.deepEqual(await save({ dueDate: '2026-12-24' }), ['2026-09-02', 'Net 60', '2026-12-24'], 'typed by hand');
    assert.deepEqual(await save({ paymentTerms: 'Net 30' }), ['2026-09-02', 'Net 30', '2026-12-24'], 'REGRESSION: a due date typed by hand moved');
    assert.deepEqual(await save({ issueDate: null, dueDate: null }), [null, 'Net 30', null]);
    const [issued, , due] = await save({ status: 'issued' });
    assert.match(issued, /^\d{4}-\d{2}-\d{2}$/, 'the day it was issued');
    assert.equal(due, dueDateFromTerms(issued, 'Net 30'), 'REGRESSION: issued with no due date');
});

test('§0.445 a job moved to another customer beside its invoice: the invoice bills the customer the job is on — one of the two refused, or the invoice made after the move', async () => {
    const TO = 'dcust_itest_inv_to';
    await db.insert(dispatchCustomers).values({ id: TO, orgId: ORG_A, name: 'Itest Moved To', customerType: 'commercial', customerNumber: 'CUST-0901' });
    const seed = async (tag) => { const id = 'djob_itest_inv_' + tag; await db.insert(dispatchJobs).values({ id, orgId: ORG_A, jobNumber: 'JOB-INV-' + tag, customerId: CUST_A, title: 'Moved ' + tag, status: 'scheduled' }); return id; };
    const bill = async (id) => parse(await call(invoicesFn, 'POST', ORG_A, { body: { jobId: id, lineItems: [] } }));
    const move = async (id) => parse(await call(jobsFn, 'PUT', ORG_A, { params: { id }, body: { customerId: TO } }));
    const liveOn = async (id) => (await db.select().from(invoices).where(and(eq(invoices.orgId, ORG_A), eq(invoices.jobId, id)))).map((i) => i.customerId);
    // Staged: the job moved the moment the invoice's batch is handed over.
    const staged = await seed('staged'), real = db.batch, own = Object.hasOwn(db, 'batch');
    let moved = null;
    db.batch = async (list) => { if (!moved) { moved = 'on its way'; moved = await move(staged); } return real.call(db, list); };
    let r;
    try { r = await bill(staged); } finally { if (own) db.batch = real; else delete db.batch; }
    assert.equal(moved?.status, 200, JSON.stringify(moved));
    assert.deepEqual([r.status, r.body.error, await liveOn(staged)], [409, 'This job changed while its invoice was being made. Nothing was saved — reload to see the job.', []], 'REGRESSION: the customer the job left is billed for it');
    for (let k = 0; k < 4; k++) {
        const id = await seed('both' + k);
        const [billed, went] = await Promise.all([bill(id), move(id)]);
        const said = JSON.stringify([billed.status, billed.body, went.status, went.body]).slice(0, 600);
        assert.ok([201, 409].includes(billed.status) && [200, 409].includes(went.status) && (billed.status === 201 || went.status === 200), said);
        if (went.status === 409) assert.equal(went.body.field, 'customerId', said);
        const on = (await jobRow(id)).customerId;
        assert.deepEqual(await liveOn(id), billed.status === 201 ? [on] : [], 'REGRESSION: an invoice on a customer its job is not on — ' + said);
    }
});

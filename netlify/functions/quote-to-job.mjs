// netlify/functions/quote-to-job.mjs — an accepted quote becomes a dispatch job
// (state §0.149). The first link in quote → job → invoice → QuickBooks.
//
// POST { quoteId }  → 201 { job, customerCreated }
//   Gates, in order: Clerk auth; no Technician; the ONE Dispatch gate
//   (_dispatchGate.mjs, §0.152) — the org has Dispatch ON (a CRM-only
//   workspace never grows dispatch rows) and the caller runs Dispatch: Admin,
//   Manager, Dispatcher, a sales rep only where the org lets reps use it;
//   the quote is THIS org's (404 otherwise — never a probe);
//   the quote is Accepted (422); no job already carries this quote (409, with
//   the job). Then, server-side and org-scoped: the dispatch customer is
//   resolved from the opportunity by the one rule Dispatch's screens read
//   (dispatchCustomer.js customerForDeal, state §0.214): the one customer linked
//   to its account, else the one of its account's name — or created; two or more
//   is a 409 naming them, nothing written (Jeff, 28 Oct: "Refuse, name both"); the job is inserted with quote_id, opportunity_id, account_id,
//   the quote's lines as its line items (net price each, each line's Taxable kept),
//   the quote's deal discount as discount lines (state §0.241, R7), a status-history
//   row, and an audit row that names the quote.
// GET ?quoteId=   → 200 { job: { …, invoice } | null } — the linked job and its
//   live invoice, for the quote card: READ-ONLY status for a quote the caller can
//   SEE — its deal decides (_dealAccess.mjs, §0.155) — but never a Technician; a rep
//   keeps it on HER quotes with Dispatch closed to reps (Jeff, §0.152), and any
//   other quote is a 404. Creating the job is Dispatch work; the GET is not behind
//   the gate. The POST, past the gate, also needs the quote's deal to be one the
//   caller can see.
//
// The job is created UNSCHEDULED, so no customer notification is due (§0.111
// confirms on a date); scheduling it later goes through dispatch-jobs.mjs as
// any job does.
import { db } from '../../db/index.js';
import {
    quotes, opportunities, products, invoices, accounts,
    dispatchJobs, dispatchJobLineItems, dispatchJobStatusHistory, dispatchCustomers,
} from '../../db/schema.js';
import { eq, and, desc, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { verifyAuth, isTechnician } from './auth.mjs';
import { dispatchGate } from './_dispatchGate.mjs';
import { dealAccess } from './_dealAccess.mjs';
import { serverErrorBody, withNumberRetry, auditAs, CUSTOMER_ACCOUNT_INDEX, violatesIndex, claimRefused, rowLock } from './_lib.mjs';
import { nextJobNumber, normaliseJob } from './dispatch-jobs.mjs';
import { requestYear } from './_screenDay.mjs';   // a job number's year (state §0.425)
import { nextCustomerNumber } from './dispatch-customers.mjs';
import { misfitOf } from '../../src/utils/columnFit.js';
import { quoteCanBecomeJob, jobFromQuote, quoteLineToJobItem, quoteDiscountJobItems, cleanProductTypes } from '../../src/utils/invoices.js';
import { jobItemToTheCent } from '../../src/utils/invoices.js';   // a held quantity past two places, at the total accepted (state §0.441)
import { customerForDeal, dealCustomerRefusal, JOB_CUSTOMER_RACE } from '../../src/utils/dispatchCustomer.js';
import { defaultPropertyTypeOf } from '../../src/utils/propertyTypes.js';

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const reply = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });

// One job for one quote (state §0.441): two presses at once each read no job, and made two, each with an invoice of its own. The
// batch opens with the quote locked, then asks — a statement of its own, so it sees what the press it waited for made — that the
// quote is still accepted and no job of the org names it; else it aborts (1 / 0: 22012, claimRefused) and nothing lands.
const oneJobOf = (orgId, quoteId) => [
    rowLock(quotes, quoteId, orgId),
    db.execute(sql`select 1 / (case when exists (select 1 from ${quotes} where ${quotes.id} = ${quoteId} and ${quotes.orgId} = ${orgId} and ${quotes.status} = 'Accepted')
        and not exists (select 1 from ${dispatchJobs} where ${dispatchJobs.orgId} = ${orgId} and ${dispatchJobs.quoteId} = ${quoteId}) then 1 else 0 end)`),
];

async function linkedJob(orgId, quoteId) {
    const [row] = await db.select().from(dispatchJobs)
        .where(and(eq(dispatchJobs.orgId, orgId), eq(dispatchJobs.quoteId, quoteId)))
        .orderBy(desc(dispatchJobs.createdAt)).limit(1);
    if (!row) return null;
    const [inv] = await db.select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, status: invoices.status, total: invoices.total })
        .from(invoices)
        .where(and(eq(invoices.orgId, orgId), eq(invoices.jobId, row.id)))
        .orderBy(desc(invoices.createdAt)).limit(1);
    return { ...normaliseJob(row), invoice: inv || null };
}

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return reply(auth.status || 401, { error: auth.error });
    const { orgId, userId } = auth;
    // A technician neither reads quotes nor makes jobs.
    if (isTechnician(auth.userRole)) return reply(403, { error: 'Technicians cannot convert quotes.' });

    try {
        if (event.httpMethod === 'GET') {
            const quoteId = event.queryStringParameters?.quoteId;
            if (!quoteId) return reply(400, { error: 'quoteId is required' });
            // Only for a quote the caller can see (its deal decides) — any quote id
            // used to answer for any member.
            const [q] = await db.select({ opportunityId: quotes.opportunityId }).from(quotes)
                .where(and(eq(quotes.id, String(quoteId)), eq(quotes.orgId, orgId))).limit(1);
            if (!q || !(await dealAccess(auth, q.opportunityId)).canRead) return reply(404, { error: 'Quote not found' });
            // What the quote's card draws, with the job's and its invoice's ids, and no more (state §0.298): the whole job was answered — its customer's status
            // link, its costs, its crew — to anyone who may read the quote.
            const job = await linkedJob(orgId, quoteId);
            return reply(200, { job: job && { id: job.id, jobNumber: job.jobNumber, status: job.status, scheduledDate: job.scheduledDate, invoice: job.invoice } });
        }

        if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });

        // Creating the job is Dispatch work — the one gate (§0.152), before the
        // body is read. Its settings read carries the Admin's product types too.
        const gate = await dispatchGate(auth, event, headers);
        if (gate.response) return gate.response;
        const extra = gate.extra;

        let data;
        try { data = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid JSON' }); }
        const quoteId = String(data.quoteId || '').trim();
        if (!quoteId) return reply(400, { error: 'quoteId is required' });


        const [quote] = await db.select().from(quotes).where(and(eq(quotes.id, quoteId), eq(quotes.orgId, orgId))).limit(1);
        if (!quote) return reply(404, { error: 'Quote not found' });
        // A quote on a deal the caller can see — a rep (where the org opens Dispatch
        // to reps) her own deals'; the Dispatch roles the org's (§0.155).
        if (!(await dealAccess(auth, quote.opportunityId)).canRead) return reply(404, { error: 'Quote not found' });
        if (!quoteCanBecomeJob(quote)) {
            return reply(422, { error: `Only an accepted quote becomes a job — this one is ${quote.status || 'Draft'}.` });
        }
        const existing = await linkedJob(orgId, quoteId);
        // An earlier press made it (state §0.261, Part 6): code 'already' — the screen reads it as landed.
        if (existing) return reply(409, { error: `${existing.jobNumber || 'A job'} already exists for this quote.`, code: 'already', job: existing });

        const [opp] = quote.opportunityId
            ? await db.select().from(opportunities).where(and(eq(opportunities.id, quote.opportunityId), eq(opportunities.orgId, orgId))).limit(1)
            : [null];

        // ── the customer: resolved in THIS org, else created ─────────────────
        const orgCustomers = await db.select({ id: dispatchCustomers.id, name: dispatchCustomers.name, accountId: dispatchCustomers.accountId,
            customerNumber: dispatchCustomers.customerNumber })
            .from(dispatchCustomers).where(eq(dispatchCustomers.orgId, orgId));
        // The deal's account as Dispatch's screen finds it — by its link (one merged away: its survivor), a deal with
        // no account id the one live account of its name — from this org's accounts, merge marks included.
        const orgAccounts = await db.select({ id: accounts.id, name: accounts.name, mergeArchived: accounts.mergeArchived,
            mergedIntoId: accounts.mergedIntoId, parentAccountId: accounts.parentAccountId })
            .from(accounts).where(eq(accounts.orgId, orgId));
        // Two or more customers stand for the deal — linked to its account, or of its account's name: none is taken
        // (the read is unordered, so "the first" was any of them), and nothing is written (state §0.214).
        const found = customerForDeal(orgCustomers, opp, orgAccounts);
        // The 409 names what it refuses over: the customers, or — a deal on no account whose name two live accounts
        // have, or only accounts merged into others — those accounts.
        if (found.refusal) {
            const named = (found.matches || []).map(({ id, name, customerNumber }) => (found.refusal === 'many' && found.of !== 'account' ? { id, name, customerNumber } : { id, name }));
            return reply(409, { error: dealCustomerRefusal(found, 'server'),
                [found.refusal === 'many' && found.of !== 'account' ? 'customers' : 'accounts']: named });
        }
        // The account a made customer and the job link to: the one the deal stands on, where the org still holds it
        // live — a deal on an account deleted since (or merged into a chain that leads nowhere) links none; it stored
        // the dead id, which no write may name (§0.214's eighth review; CLAUDE.md, a link names a live row).
        const linkTo = orgAccounts.some((a) => a.id === found.accountId && a.mergeArchived !== true) ? found.accountId : null;
        // The customer a deal has none for is made in the job's batch, below — never alone (state §0.269).
        const customerCreated = !found.customer;
        const customer = found.customer || {
            id: 'dcust_' + randomUUID(),
            name: String(opp?.account || opp?.opportunityName || quote.name || 'Customer').trim().slice(0, 255),
            accountId: linkTo,   // the account the deal stands on (state §0.214)
        };

        // ── the job ──────────────────────────────────────────────────────────
        const { title, description } = jobFromQuote(quote, opp);
        const jobId = 'djob_' + randomUUID();
        const now = new Date();

        // ── the lines: the quote's, at the price the customer accepted ───────
        const quoteLines = Array.isArray(quote.lineItems) ? quote.lineItems : [];
        const rows = [];
        if (quoteLines.length) {
            const ids = [...new Set(quoteLines.map(li => li?.productId).filter(Boolean))];
            const catalog = ids.length
                ? await db.select({ id: products.id, name: products.name, sku: products.sku, productType: products.productType, listPrice: products.listPrice, unit: products.unit })
                    .from(products).where(eq(products.orgId, orgId))
                : [];
            const byId = new Map(catalog.map(p => [p.id, p]));
            const types = cleanProductTypes(extra.productTypes);   // the Admin's kinds
            rows.push(...quoteLines.map((li, i) => ({
                id: 'djli_' + randomUUID(), orgId, jobId,
                ...jobItemToTheCent(quoteLineToJobItem(li, i, byId.get(li?.productId) || null, types)),
                createdAt: now, updatedAt: now,
            })));
            // The deal discount the customer accepted, after the lines: one line on the taxable items and one on the rest,
            // so the invoice taxes what the quote taxed (state §0.241, R7) — until §0.241 it never reached the job.
            rows.push(...quoteDiscountJobItems(rows, quote, rows.length).map((item) => ({
                id: 'djli_' + randomUUID(), orgId, jobId, ...item, createdAt: now, updatedAt: now,
            })));
        }
        // A line's figures its columns cannot hold are said, naming the line (state §0.419): the batch failed whole, a 500.
        for (const row of rows) {
            const misfit = misfitOf(dispatchJobLineItems, row);
            if (misfit) return reply(422, { error: `“${row.description}”: ${misfit.error}` });
        }
        const lineCount = rows.length;

        // The customer it makes, the job, its lines and its history: ONE batch, all or none (state §0.269). They were four
        // statements, the history's failure swallowed: a failure after the job left it with no lines, or no customer row
        // behind it, answered 500 — and every press after was refused "already exists for this quote" over that job, so its
        // lines never came (census-D §2B-C). The numbers are taken inside the retry; one another press took fails the batch
        // whole and is tried again. The job is answered by its own insert — no read after the commit.
        let written;
        try {
        written = await withNumberRetry(async () => {
            const customerNumber = customerCreated ? await nextCustomerNumber(orgId) : null;
            const jobNumber = await nextJobNumber(orgId, requestYear(event));
            const made = await db.batch([
                ...oneJobOf(orgId, quote.id),
                ...(customerCreated ? [db.insert(dispatchCustomers).values({
                    id: customer.id, orgId, customerNumber, name: customer.name,
                    accountId: linkTo,   // the account the deal stands on (state §0.214)
                    customerType: defaultPropertyTypeOf(extra.dispatchPropertyTypes),
                    tags: JSON.stringify([]),
                    createdAt: now, updatedAt: now,
                })] : []),
                db.insert(dispatchJobs).values({
                    id: jobId, orgId, jobNumber,
                    customerId: customer.id,
                    accountId: linkTo || customer.accountId || null,
                    opportunityId: quote.opportunityId ?? null,
                    quoteId: quote.id,
                    title, description,
                    trade: '', jobType: '',
                    status: 'unscheduled', priority: 'normal', timeSlot: 'anytime',
                    needSkills: JSON.stringify([]), coTechIds: JSON.stringify([]),
                    equipmentIds: JSON.stringify([]), assignedEquipmentIds: JSON.stringify([]),
                    tags: JSON.stringify([]), customFields: JSON.stringify({}),
                    invoiceStatus: 'none',
                    createdBy: userId ?? null,
                    createdAt: now, updatedAt: now,
                }).returning(),
                ...(rows.length ? [db.insert(dispatchJobLineItems).values(rows)] : []),
                db.insert(dispatchJobStatusHistory).values({
                    id: `sh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    orgId, jobId, fromStatus: null, toStatus: 'unscheduled',
                    changedBy: userId ?? null, note: `Job created from quote ${quote.quoteNumber} v${quote.version || 1}`, createdAt: now,
                }),
            ]);
            return made[customerCreated ? 3 : 2][0];   // past the two that open the batch, and the customer when one is made
        }, { label: 'job or customer number' });
        } catch (raced) {
            // The press it waited for made this quote's job, or the quote went or is no longer accepted: nothing was written, and it
            // is asked again from the top, once — each said there as it is to any press.
            if (claimRefused(raced) && !event.askedAgain) return await handler({ ...event, askedAgain: true });
            // The customer it made met the index — another press gave the deal's account one since this read (state §0.318):
            // the batch wrote nothing; said, never a 500. Pressed again, the account's customer is found and taken.
            if (customerCreated && violatesIndex(raced, CUSTOMER_ACCOUNT_INDEX)) return reply(409, { error: JOB_CUSTOMER_RACE, code: 'stale' });
            throw raced;
        }

        if (customerCreated) await auditAs(orgId, userId, { action: 'dispatch_customer.created', entityType: 'dispatch_customer', entityId: customer.id, entityName: customer.name, detail: `from quote ${quote.quoteNumber}` });
        await auditAs(orgId, userId, {
            action: 'dispatch_job.created_from_quote', entityType: 'dispatch_job', entityId: jobId,
            entityName: `${written.jobNumber} · ${written.title || 'Untitled'}`,
            detail: `from ${quote.quoteNumber} v${quote.version || 1} · ${lineCount} line item${lineCount === 1 ? '' : 's'}${customerCreated ? ' · customer created' : ''}`,
        });
        return reply(201, { job: { ...normaliseJob(written), invoice: null }, customerCreated });
    } catch (err) {
        console.error('quote-to-job error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'quote-to-job') };
    }
};

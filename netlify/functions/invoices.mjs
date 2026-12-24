// netlify/functions/invoices.mjs — the invoice a job produces (state §0.149).
//
// GET                 → { invoices } — the org's, newest first; ?jobId= narrows; ?id= one
// POST { jobId, … }   → 201 { invoice, job } — a DRAFT from the job's line items
//                       (or the body's), numbered INV-YYYY-NNNN, terms from the
//                       quote the job came from (else the org's default, else Net
//                       30 — state §0.442), due date from the terms; the tax rate the body's, else that quote's (0 when
//                       it is exempt or has none — state §0.241, R7), else 0.
//                       One live (non-void) invoice per job: 409 otherwise.
// PUT ?id= { … }      → 200 { invoice, job } — on a draft: lines, tax rate, dates,
//                       terms, PO, notes (totals recomputed here, never trusted);
//                       and/or a status move: issued (stamps issuedAt), paid
//                       ({ paidAt?, amountPaid? } — defaults today and the total),
//                       void. A move the table forbids is a 422, as is editing
//                       lines on anything but a draft.
// DELETE ?id=         → 200 — a DRAFT only, Admin only.
//
// Every write re-mirrors the job's three invoice_* columns from the job's live
// invoice (guide §18b44) and returns the job row so the client adopts it.
// Technicians see none of this (403 on every method); ReadOnly reads. Behind the
// ONE Dispatch gate (§0.152): the module on, and Admin, Manager, Dispatcher — a
// sales rep only where the org lets reps use Dispatch.
import { db } from '../../db/index.js';
import { invoices, quotes, dispatchJobs, dispatchJobLineItems } from '../../db/schema.js';
import { eq, and, desc, sql, getTableColumns } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { verifyAuth, isTechnician, requireRole } from './auth.mjs';
import { isRecordId, fitRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { dispatchGate } from './_dispatchGate.mjs';
import { serverErrorBody, withNumberRetry, auditAs, batchLost, rowLock, stampAsRead, stampStill } from './_lib.mjs';
import { endKept } from './_visitEnd.mjs';
import { requestDay, requestYear } from './_screenDay.mjs';   // the day an invoice is issued or paid, and its number's year (state §0.425)
import { normaliseJob } from './dispatch-jobs.mjs';
import {
    canTransition, isInvoiceEditable, isLiveInvoice, cleanInvoicePatch, linesFromJobItems,
    invoiceTotals, dueDateFromTerms, dueDateFollowing, isYmd, mirrorForJob, DEFAULT_PAYMENT_TERMS, invoiceTaxRateOfQuote,
} from '../../src/utils/invoices.js';
import { defaultTermsOf } from '../../src/utils/paymentTerms.js';

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const reply = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });

// INV-2026-0001, per org per year, server-issued and immutable — the same
// shape and the same SQL as nextJobNumber (the numeric part MAX'd as an
// integer, TRIM'd, the year prefix narrowing the scan). A collision on the
// unique (org, number) index is retried by withNumberRetry.
async function nextInvoiceNumber(orgId, year) {
    const prefix = `INV-${year}-`;
    const [row] = await db
        .select({ max: sql`MAX(CAST(SUBSTRING(TRIM(${invoices.invoiceNumber}) FROM ${'^' + prefix + '([0-9]+)$'}) AS INTEGER))` })
        .from(invoices)
        .where(and(eq(invoices.orgId, orgId), sql`TRIM(${invoices.invoiceNumber}) ~ ${'^' + prefix + '[0-9]+$'}`));
    const max = parseInt(row?.max, 10) || 0;
    return prefix + String(max + 1).padStart(4, '0');
}

// Decimal columns come back as strings; the client wants numbers to add.
function normaliseInvoice(row) {
    if (!row) return null;
    const n = (v) => (v == null ? null : Number(v));
    return {
        ...row,
        lineItems:  Array.isArray(row.lineItems) ? row.lineItems : [],
        subtotal:   n(row.subtotal), taxRate: n(row.taxRate), taxAmount: n(row.taxAmount),
        total:      n(row.total),    amountPaid: n(row.amountPaid),
    };
}

const totalsFor = (lines, taxRate) => {
    const t = invoiceTotals(lines, taxRate);
    return { subtotal: t.subtotal.toFixed(2), taxRate: t.taxRate.toFixed(2), taxAmount: t.taxAmount.toFixed(2), total: t.total.toFixed(2) };
};

// The job's live invoice, newest first — what the mirror follows.
async function liveInvoiceFor(orgId, jobId) {
    if (!jobId) return null;
    const rows = await db.select().from(invoices)
        .where(and(eq(invoices.orgId, orgId), eq(invoices.jobId, jobId)))
        .orderBy(desc(invoices.createdAt));
    return rows.find(isLiveInvoice) || null;
}

// The job's mirror of its live invoice (mirrorForJob's three columns: its total, its status — 'none' with none — and when
// it was paid), as one UPDATE that reads the live invoice in SQL: the newest of the job's invoices whose status is not
// void (isLiveInvoice). It rides in the same db.batch as the invoice write it follows (state §0.267), so it reads that
// write and lands with it or not at all — it was a read and an update after the write, and a failure between left the
// job showing the invoice as it was, answered 500 (census-D §2C). Returns the job row, answered by the update itself.
const liveInvoiceCol = (orgId, jobId, col) => sql`(${db.select({ v: col }).from(invoices)
    .where(and(eq(invoices.orgId, orgId), eq(invoices.jobId, jobId), sql`${invoices.status} <> 'void'`))
    .orderBy(desc(invoices.createdAt)).limit(1)})`;
const mirrorStatement = (orgId, jobId) => db.update(dispatchJobs).set({
    invoiceAmount: liveInvoiceCol(orgId, jobId, invoices.total),
    invoiceStatus: sql`coalesce(${liveInvoiceCol(orgId, jobId, invoices.status)}, 'none')`,
    invoicePaidAt: liveInvoiceCol(orgId, jobId, invoices.paidAt),
    // A visit finished before its end was kept (state §0.439): its last change is its end, and stays so — this write moves it.
    actualEnd: endKept,
    updatedAt: new Date(),
}).where(and(eq(dispatchJobs.id, jobId), eq(dispatchJobs.orgId, orgId))).returning();
// A create's first statements (state §0.439): the job locked — a second create, or the job's delete, waits — then asked to be
// there still, on the customer and the account the invoice bills (state §0.445: one moved to another customer at that moment
// billed the first), with no live invoice; else the whole batch aborts (1 / 0: 22012). Two presses at once each made one.
const jobFree = (orgId, job) => [
    rowLock(dispatchJobs, job.id, orgId),
    db.execute(sql`select 1 / (case when exists (select 1 from ${dispatchJobs} where ${dispatchJobs.id} = ${job.id} and ${dispatchJobs.orgId} = ${orgId}
            and ${dispatchJobs.customerId} is not distinct from ${job.customerId ?? null}::text and ${dispatchJobs.accountId} is not distinct from ${job.accountId ?? null}::text)
        and not exists (select 1 from ${invoices} where ${invoices.orgId} = ${orgId} and ${invoices.jobId} = ${job.id} and ${invoices.status} <> 'void') then 1 else 0 end)`),
];
const openOn = (live) => reply(409, { error: `${live.invoiceNumber} is already open on this job. Void it to start another.`, invoice: normaliseInvoice(live) });
// A write that found the invoice not as its rules were judged on (state §0.439): gone, or changed meanwhile — an edit of a
// draft landed on the invoice another member had just issued.
async function missedInvoice(orgId, id) {
    const [now] = await db.select().from(invoices).where(and(eq(invoices.id, id), eq(invoices.orgId, orgId)));
    if (!now) return reply(404, { error: 'Not found' });
    return reply(409, { error: `${now.invoiceNumber} was changed meanwhile — it is ${now.status} now. Nothing was saved.`, code: 'stale', invoice: normaliseInvoice(now) });
}
// An invoice write and the job's mirror, as one batch: [the write's rows, the job as the client reads it (null with no
// job)]. An invoice with no job writes alone.
async function withMirror(orgId, jobId, write, first = []) {
    if (!jobId) return [await write, null];
    const [rows, [job]] = (await db.batch([...first, write, mirrorStatement(orgId, jobId)])).slice(first.length);
    return [rows, job ? normaliseJob(job) : null];
}

const detailOf = (inv) => `${inv.status} · $${Number(inv.total || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}${inv.dueDate ? ' · due ' + inv.dueDate : ''}`;

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return reply(auth.status || 401, { error: auth.error });
    const { orgId, userId } = auth;
    if (isTechnician(auth.userRole)) return reply(403, { error: 'Technicians cannot view invoices.' });
    const gate = await dispatchGate(auth, event, headers);
    if (gate.response) return gate.response;

    const params = event.queryStringParameters || {};

    try {
        if (event.httpMethod === 'GET') {
            if (params.id) {
                const [row] = await db.select().from(invoices).where(and(eq(invoices.id, params.id), eq(invoices.orgId, orgId)));
                if (!row) return reply(404, { error: 'Not found' });
                return reply(200, { invoice: normaliseInvoice(row) });
            }
            const where = params.jobId
                ? and(eq(invoices.orgId, orgId), eq(invoices.jobId, params.jobId))
                : eq(invoices.orgId, orgId);
            const rows = await db.select().from(invoices).where(where).orderBy(desc(invoices.createdAt));
            return reply(200, { invoices: rows.map(normaliseInvoice) });
        }

        if (event.httpMethod === 'POST') {
            let data;
            try { data = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid JSON' }); }
            const jobId = isRecordId(data?.jobId) ? data.jobId.trim() : '';
            if (!jobId) return reply(400, { error: 'jobId is required' });

            const [job] = await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.id, jobId), eq(dispatchJobs.orgId, orgId)));
            if (!job) return reply(404, { error: 'Job not found' });
            const live = await liveInvoiceFor(orgId, jobId);
            if (live) return openOn(live);

            const { patch, errors } = cleanInvoicePatch(data);
            if (errors.length) return reply(400, { error: errors.join('; ') });

            // Lines: the body's when it sends any, else the job's own line items.
            let lines = patch.lineItems;
            if (!lines) {
                const items = await db.select().from(dispatchJobLineItems)
                    .where(and(eq(dispatchJobLineItems.orgId, orgId), eq(dispatchJobLineItems.jobId, jobId)));
                lines = linesFromJobItems(items);
            }
            // Terms and the tax rate: the quote the job came from (read in this org) — its terms, else the org's default
            // (state §0.442, off the settings the gate read), else the app's; its rate (R7, Jeff's Q4: 0 when it is exempt or has
            // none), unless the request names one. The org's default RATE is never read here: a job with no quote is taxed 0
            // (Jeff, Q91 B). The rate stays editable on the draft.
            let paymentTerms = patch.paymentTerms;
            let taxRate = patch.taxRate;
            if (paymentTerms === undefined || taxRate === undefined) {
                const [q] = job.quoteId
                    ? await db.select({ paymentTerms: quotes.paymentTerms, taxRate: quotes.taxRate, taxExempt: quotes.taxExempt }).from(quotes).where(and(eq(quotes.id, job.quoteId), eq(quotes.orgId, orgId))).limit(1)
                    : [null];
                if (paymentTerms === undefined) paymentTerms = q?.paymentTerms || defaultTermsOf(gate.extra?.quoteDefaults) || DEFAULT_PAYMENT_TERMS;
                if (taxRate === undefined) taxRate = invoiceTaxRateOfQuote(q);
            }
            const issueDate = patch.issueDate === undefined ? requestDay(event) : patch.issueDate;
            const dueDate   = patch.dueDate   === undefined ? dueDateFromTerms(issueDate, paymentTerms) : patch.dueDate;
            const id = 'inv_' + randomUUID();
            const now = new Date();
            const asked = totalsFor(lines, taxRate);
            const misfit = fitRefusal(invoices, { ...asked, issueDate, dueDate, paymentTerms, customerPoNumber: patch.customerPoNumber, notes: patch.notes }, headers) || fitRefusal(dispatchJobs, { invoiceAmount: asked.total }, headers);   // the job mirrors its total
            if (misfit) return misfit;
            // The invoice and the job's mirror of it, one batch (state §0.267); a number another press took fails the batch
            // whole and is tried again.
            let made;
            try { made = await withNumberRetry(async () => {
                const invoiceNumber = await nextInvoiceNumber(orgId, requestYear(event));
                return withMirror(orgId, jobId, db.insert(invoices).values({
                    id, orgId, invoiceNumber,
                    jobId, quoteId: job.quoteId ?? null, customerId: job.customerId ?? null,
                    accountId: job.accountId ?? null, opportunityId: job.opportunityId ?? null,
                    status: 'draft', issueDate, dueDate, paymentTerms,
                    customerPoNumber: patch.customerPoNumber ?? job.customerPoNumber ?? null,
                    lineItems: lines, ...totalsFor(lines, taxRate),
                    amountPaid: null, paidAt: null, notes: patch.notes ?? null,
                    createdBy: userId ?? null, createdAt: now, updatedAt: now,
                }).returning(), jobFree(orgId, job));
            }, { label: 'invoice number' }); } catch (lost) {
                if (!batchLost(lost)) throw lost;
                const beside = await liveInvoiceFor(orgId, jobId);
                return beside ? openOn(beside) : reply(409, { error: 'This job changed while its invoice was being made. Nothing was saved — reload to see the job.' });
            }
            const [[inserted], mirrored] = made;
            await auditAs(orgId, userId, { action: 'invoice.created', entityType: 'invoice', entityId: inserted.id, entityName: inserted.invoiceNumber, detail: `${detailOf(inserted)} · ${job.jobNumber || jobId} · ${lines.length} line item${lines.length === 1 ? '' : 's'}` });
            return reply(201, { invoice: normaliseInvoice(inserted), job: mirrored });
        }

        if (event.httpMethod === 'PUT') {
            const id = params.id;
            if (!id) return reply(400, { error: 'id required' });
            let data;
            try { data = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid JSON' }); }
            if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400, { error: 'Invalid JSON' });
            const [current] = await db.select({ ...getTableColumns(invoices), stamp: stampAsRead(invoices) }).from(invoices).where(and(eq(invoices.id, id), eq(invoices.orgId, orgId)));
            if (!current) return reply(404, { error: 'Not found' });

            const { patch, errors } = cleanInvoicePatch(data);
            if (errors.length) return reply(400, { error: errors.join('; ') });
            const editing = Object.keys(patch).filter(k => k !== 'paidAt');
            if (editing.length && !isInvoiceEditable(current.status)) {
                return reply(422, { error: `${current.invoiceNumber} is ${current.status} — only a draft can be edited.` });
            }

            const updates = { updatedAt: new Date() };
            for (const k of ['issueDate', 'dueDate', 'paymentTerms', 'customerPoNumber', 'notes']) if (k in patch) updates[k] = patch[k];
            const lines   = patch.lineItems ?? (Array.isArray(current.lineItems) ? current.lineItems : []);
            const taxRate = patch.taxRate ?? Number(current.taxRate || 0);
            if ('lineItems' in patch || 'taxRate' in patch) { updates.lineItems = lines; Object.assign(updates, totalsFor(lines, taxRate)); }
            let action = 'invoice.updated';
            const to = data.status;
            if (to !== undefined && to !== current.status) {
                if (!canTransition(current.status, to)) {
                    return reply(422, { error: `${current.invoiceNumber} cannot go from ${current.status} to ${to}.` });
                }
                updates.status = to;
                if (to === 'issued') {
                    updates.issuedAt = new Date();
                    // Issued with a day on it (state §0.442): one the draft lacks, or this very request clears.
                    if (!('issueDate' in updates ? updates.issueDate : current.issueDate)) updates.issueDate = requestDay(event);
                    action = 'invoice.issued';
                } else if (to === 'paid') {
                    const paidAt = patch.paidAt ?? requestDay(event);
                    if (!isYmd(paidAt)) return reply(400, { error: 'paidAt must be YYYY-MM-DD' });
                    // Left empty, the total; else a figure (state §0.439): spaces were stored as $0.00, and a true as $1.00.
                    const typed = typeof data.amountPaid === 'string' ? data.amountPaid.trim() : data.amountPaid ?? '';
                    const amt = typed === '' ? Number(current.total || 0) : ['string', 'number'].includes(typeof typed) ? Number(typed) : NaN;
                    if (!Number.isFinite(amt) || amt < 0) return reply(400, { error: 'Amount paid must be a number, 0 or more.', field: 'amountPaid' });
                    updates.paidAt = paidAt;
                    updates.amountPaid = amt.toFixed(2);
                    action = 'invoice.paid';
                } else if (to === 'void') {
                    updates.voidedAt = new Date();
                    action = 'invoice.voided';
                }
            }

            // The due date follows the issue date and the terms, unless one was typed by hand or is named here (state §0.442): a
            // draft moved from Net 30 to Net 60 kept the thirty days, and one issued with no dates had no due date.
            if (!('dueDate' in patch) && ('issueDate' in updates || 'paymentTerms' in updates)) {
                const due = dueDateFollowing(current, { ...current, ...updates });
                if (due !== (current.dueDate || null)) updates.dueDate = due;
            }

            const misfit = fitRefusal(invoices, updates, headers) || (current.jobId && 'total' in updates ? fitRefusal(dispatchJobs, { invoiceAmount: updates.total }, headers) : null);
            if (misfit) return misfit;
            // The change and the job's mirror of it, one batch (state §0.267). A PUT never moves the invoice's job.
            const [[updated], mirrored] = await withMirror(orgId, current.jobId, db.update(invoices).set(updates)
                .where(and(eq(invoices.id, id), eq(invoices.orgId, orgId), stampStill(invoices, current.stamp))).returning());
            // Changed or deleted since it was read: nothing changed (the mirror reads what stands).
            if (!updated) return await missedInvoice(orgId, id);
            const changed = Object.keys(updates).filter(k => k !== 'updatedAt');
            await auditAs(orgId, userId, { action, entityType: 'invoice', entityId: updated.id, entityName: updated.invoiceNumber, detail: `${detailOf(updated)}${action === 'invoice.updated' ? ' · ' + changed.join(', ') : action === 'invoice.paid' ? ` · $${updated.amountPaid} received ${updated.paidAt}` : ''}`.slice(0, 300) });
            return reply(200, { invoice: normaliseInvoice(updated), job: mirrored });
        }

        if (event.httpMethod === 'DELETE') {
            const forbidden = requireRole(auth, ['Admin'], headers);
            if (forbidden) return forbidden;
            const id = params.id;
            if (!id) return reply(400, { error: 'id required' });
            const [current] = await db.select().from(invoices).where(and(eq(invoices.id, id), eq(invoices.orgId, orgId)));
            if (!current) return reply(404, { error: 'Not found' });
            if (current.status !== 'draft') return reply(422, { error: `${current.invoiceNumber} is ${current.status} — void it instead of deleting it.` });
            // The delete and the job's mirror, one batch (state §0.267).
            const [[gone], mirrored] = await withMirror(orgId, current.jobId, db.delete(invoices).where(and(eq(invoices.id, id), eq(invoices.orgId, orgId), eq(invoices.status, 'draft'))).returning({ id: invoices.id }));
            if (!gone) return await missedInvoice(orgId, id);
            await auditAs(orgId, userId, { action: 'invoice.deleted', entityType: 'invoice', entityId: current.id, entityName: current.invoiceNumber, detail: detailOf(current) });
            return reply(200, { ok: true, job: mirrored });
        }

        return reply(405, { error: 'Method not allowed' });
    } catch (err) {
        console.error('invoices error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'invoices') };
    }
};

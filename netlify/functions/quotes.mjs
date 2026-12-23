import { db } from '../../db/index.js';
import { quotes, opportunities, auditLog, users, settings as settingsTable, accounts, dispatchCustomers, products } from '../../db/schema.js';
import { eq, ne, asc, and, desc, sql, inArray, gte, getTableColumns } from 'drizzle-orm';
import { verifyAuth, requireWrite, requireRole } from './auth.mjs';
import { isRecordId, fitRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { serverErrorBody, withNumberRetry, auditAs, getCallerName, getCallerId, resolveCaller, ownerWriteFilter, ownerClaim, claimRefused, rowAsRead } from './_lib.mjs';
import { rescoreDeals, withDealScore } from './_dealScore.mjs';
import { ownIdTaken, violatesIndex } from './_lib.mjs';   // a create's taken id, this org's (state §0.261); a version taken (§0.441)
import { fitColumn } from '../../src/utils/columnFit.js';   // a quote's name cut to its column (state §0.335)
import { fitWithTail } from '../../src/utils/columnFit.js';   // a version's name keeps its vN (state §0.441)
// A quote belongs to its DEAL (state §0.155, guide §18b48): who may read or change a
// quote is who may read or change the deal — the deals list's own rule, imported
// directly so a suite that mocks auth.mjs still runs the real one. What may HAPPEN
// to a quote is one rule too; QuotesTab's buttons read the same module.
import { dealVisibleTo } from '../../src/utils/roles.js';
import { dealReadContext, dealAccess } from './_dealAccess.mjs';
// Who hears of an approval's step (§0.158): the approver, or the person who submitted.
import { sendApprovalNotices } from './_approvalMail.mjs';
import {
    DEFAULT_QUOTE_APPROVAL_TIERS, approvalTierFor, quoteDiscountPct, quoteNeedsApproval,
    quoteTransitionRefusal, quoteEditOutcome, quoteTermsChanged, canApproveQuotes, quoteSendBackRefusal,
    mayDecideQuote, decidedByWords, quoteHoldsBody, quoteIsLocked, discountShown,
} from '../../src/utils/quoteRules.js';
// What the approvals DID is read from the record (state §0.156): the audit log's
// quote events, which this function writes as it moves a quote.
// The action words stay literals here, as every writer's do (tests/audit-coverage);
// tests/approval-stats.test.mjs pins them to approvalStats.js's.
import { APPROVAL_FLOW_ACTIONS, SENT_BACK_MARK, CLEARED_MARK, approvalTierStats } from '../../src/utils/approvalStats.js';
import { checkLinks } from './_links.mjs';
import { productIdsOf } from '../../src/utils/linkIds.js';
// A quote's money, one copy (state §0.241): the pre-tax totals as they were always stored, and the tax beside them.
import { quoteTotals, cleanTaxRate, cleanTaxExempt, defaultTaxRateOf, cleanDealDiscount, percentRefused, lineDiscountRefusal, lineQuantityRefusal, heldDealDiscount } from '../../src/utils/quoteTotals.js';
// A line's price is the price book's (state §0.441), by the rule the line editor asks too.
import { productsAsked, linePriceRefusal, repeatedProductRefusal, lineMoneyRefusal, unpricedRefusal, movesForward } from '../../src/utils/quotePrices.js';
import { defaultTermsOf, QUOTE_TERMS_FALLBACK } from '../../src/utils/paymentTerms.js';   // a new quote's terms where it names none (state §0.442)
import { billingContactRefused } from '../../src/utils/quoteRecipient.js';
import { DISCOUNTS_MARK } from '../../src/utils/quoteHistory.js';
// A new quote's "Tax exempt" is its deal's dispatch customer's — the customer found by Dispatch's one rule.
import { customerForDeal } from '../../src/utils/dispatchCustomer.js';
import { requestYear } from './_screenDay.mjs';   // a quote number's year (state §0.425)

// The product each quote line names is one of this org's — any, an inactive one too — when a write names it
// anew; one the stored lines hold is never asked again (state §0.204 — Jeff: "Any of this org's, refuse").
// Asked through productIdsOf's view of the lines, which is never written back.
const QUOTE_LINES = [{ key: 'lineItems', kind: 'product', shape: 'many' }];

// A status a save MOVES the quote to names the event (§0.143); anything else is an
// update. The words are the ones the app stores: this map listed 'Sent' and
// 'Rejected', which nothing sends, so a send or a reject was audited as a plain
// update and sentAt was never stamped (§0.155).
// Pending Approval → Draft is decided in the PUT: an approver's send-back
// ('quote.sentback') or the rep's withdrawal ('quote.withdrawn') — §0.156.
const QUOTE_STATUS_ACTIONS = Object.freeze({
    'Pending Approval': 'quote.submitted',
    Approved:           'quote.approved',
    'Rejected / Lost':  'quote.rejected',
    'Sent to Customer': 'quote.sent',
    Accepted:           'quote.accepted',
});

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

// Fields that may be written by clients.
//
// `quoteNumber` is deliberately ABSENT. It used to be here, and was generated in
// the browser (useQuotes.js) from whatever quotes that user happened to have
// loaded — so two reps quoting at once produced the same number, and a filtered
// quote list produced one that collided with an existing quote. It is now
// server-assigned and immutable, matching dispatch_customers.customerNumber and
// dispatch_jobs.jobNumber.
const ALLOWED_FIELDS = [
    'id', 'opportunityId', 'version', 'name', 'status',
    'validUntil', 'paymentTerms', 'billingContact', 'lineItems',
    'subtotal', 'dealDiscount', 'totalValue', 'recurringValue', 'oneTimeValue',
    'notes', 'approvalNote', 'approvalTier', 'approvalReason',
    // The quote's tax rate and "Tax exempt" switch (state §0.241) — each cleaned below before it is stored; the
    // tax AMOUNT is the server's, never the body's, so it is not here.
    'taxRate', 'taxExempt',
    // Whether the customer's copy shows the line discounts (state §0.442): true only for true.
    'showDiscounts',
    // createdBy is NOT here (guide §18b125 rule 2): who made a quote is the server's, stamped by the POST.
];

function sanitize(data) {
    const out = Object.fromEntries(
        Object.entries(data).filter(([k]) => ALLOWED_FIELDS.includes(k))
    );
    // A quote's name is the app's own ("<deal> v1", "<base> vN" — QuotesTab), never typed: cut to its column at the write
    // (state §0.335; Jeff, 7 Dec: "Cut it to fit").
    if ('name' in out) out.name = fitColumn(quotes.name, out.name);
    if ('showDiscounts' in out) out.showDiscounts = out.showDiscounts == null ? null : out.showDiscounts === true;
    return out;
}

// Human-readable quote number, Q-2026-001. Sequential per org per year.
//
// Concurrency: this is still read-max-then-add-one across two statements, so a
// unique index on (org_id, quote_number) plus a retry is the proper fix — the
// same outstanding item that applies to customerNumber and jobNumber. Moving
// generation to the server closes the much wider window that existed while the
// number was derived from one browser's partial list.
// See nextCustomerNumber. Quote numbers pad to only THREE digits, so the
// lexicographic-MAX bug would appear at just 1000 quotes in a year rather than
// 10000 — the shortest fuse of the three.
async function nextQuoteNumber(orgId, year) {
    const prefix = `Q-${year}-`;
    const [row] = await db
        .select({ max: sql`MAX(CAST(SUBSTRING(TRIM(${quotes.quoteNumber}) FROM ${'^' + prefix + '([0-9]+)$'}) AS INTEGER))` })
        .from(quotes)
        .where(and(
            eq(quotes.orgId, orgId),
            sql`TRIM(${quotes.quoteNumber}) ~ ${'^' + prefix + '[0-9]+$'}`,
        ));
    const max = parseInt(row?.max, 10) || 0;
    return prefix + String(max + 1).padStart(3, '0');
}

// A new VERSION of an existing quote keeps that quote's number — v2 of Q-2026-004
// is still Q-2026-004. The client sends the number it is versioning, but it is
// treated as a REFERENCE to be verified, never as a value to store: the row must
// already exist in this org on the same opportunity. Anything else gets a fresh
// server-issued number.
async function resolveQuoteNumber(orgId, data, year) {
    const claimed = String(data.quoteNumber || '').trim();
    const version = Number(data.version) || 1;
    if (version > 1 && claimed && data.opportunityId) {
        const [sibling] = await db.select({ n: quotes.quoteNumber })
            .from(quotes)
            .where(and(
                eq(quotes.orgId, orgId),
                eq(quotes.opportunityId, data.opportunityId),
                eq(quotes.quoteNumber, claimed)))
            .limit(1);
        if (sibling?.n) return sibling.n;
    }
    return nextQuoteNumber(orgId, year);
}

// Recalculate totals server-side from line items to prevent client tampering — through the one copy
// (src/utils/quoteTotals.js, state §0.241), whose pre-tax figures are exactly what this function always stored.
// totalValue stays PRE-TAX: an accept writes it to the deal's arr (syncToOpportunity), so tax never raises a deal's
// revenue. The tax is worked out from the rate STORED on the quote — never the org's default read live, so a default
// change never reprices a quote on its next save; a quote with no rate (every one written before tax) stores none.
function calcTotals(lineItems = [], dealDiscountPct = 0, taxRate = null, taxExempt = null) {
    const t = quoteTotals({ lineItems, dealDiscount: dealDiscountPct, taxRate, taxExempt });
    return {
        subtotal: t.subtotal.toFixed(2),
        totalValue: t.totalValue.toFixed(2),
        recurringValue: t.recurringValue.toFixed(2),
        oneTimeValue: t.oneTimeValue.toFixed(2),
        taxAmount: t.taxRate == null ? null : t.taxAmount.toFixed(2),
    };
}

// A rate a request names that is not none (null or blank) and not a number 0-100 is refused, naming the field — never
// stored as no tax without a word (the review, 10 Nov). A third decimal place is kept to two (the column's).
const TAX_RATE_REFUSED = 'taxRate must be a number from 0 to 100, or null for no tax';
const taxRateRefused = (data) => 'taxRate' in data && data.taxRate != null && data.taxRate !== '' && cleanTaxRate(data.taxRate) == null;
// The deal discount and each line's discount a request names (state §0.242, guide §18b125 rule 3 — Jeff, 10 Nov:
// "Refuse it"): none or a number 0-100, else refused naming the field and nothing written — before the deal's sync.
// The value the quote already holds (its stored deal discount; a stored line's product at its discount) is never
// asked again. A save that leaves the deal discount out keeps the stored one; a create's is 0.
const DEAL_DISCOUNT_REFUSED = 'dealDiscount must be a number from 0 to 100';
const dealDiscountRefused = (data, stored) => 'dealDiscount' in data && percentRefused(data.dealDiscount, stored);

// What a write's lines are refused for beyond their own figures (state §0.441), as the 400's body, or null: a product twice, then
// a price that is not the price book's. `heldLists`: the stored quote's lines, or each version's of the number, a list each.
// The products a line names anew are read in the org, inactive ones too, and only where there are any; a read that fails throws.
async function linesRefused(orgId, lines, heldLists) {
    const repeated = repeatedProductRefusal(lines, heldLists);
    if (repeated) return { error: repeated, field: 'lineItems' };
    const held = heldLists.flatMap((list) => (Array.isArray(list) ? list : []));
    const ids = productsAsked(lines, held);
    const book = ids.length
        ? await db.select({ id: products.id, name: products.name, listPrice: products.listPrice, unit: products.unit, productType: products.productType, customPrice: products.customPrice })
            .from(products).where(and(eq(products.orgId, orgId), inArray(products.id, ids)))
        : [];
    const price = linePriceRefusal(lines, book, held);
    if (price) return { error: price, field: 'lineItems', code: 'priceBook' };
    // A line at a new price whose product no row of the org is: one an old quote holds (saved before §0.204), which the link
    // check never asks again. No book price is known for it, so none may be typed; held as it stands, it stands.
    const stray = ids.length ? lines.findIndex((li) => productsAsked([li], held).some((id) => !book.some((p) => p.id === id))) : -1;
    return stray < 0 ? null : { error: `Line ${stray + 1}: pick a product from the price book.`, field: 'lineItems' };
}

// A new version is made here (state §0.441): the screen names a quote (`versionOf`) and the server copies the deal's highest
// version of its number as stored — a tab that had not seen the last save made v3 of v2's old lines. null: no such quote on
// this deal, in this org. `versions` are the number's, whose values the copy holds; `copy` what the create then reads as sent.
async function versionCopy(orgId, dealId, id) {
    const rows = await db.select({ id: quotes.id, quoteNumber: quotes.quoteNumber, version: quotes.version, name: quotes.name, lineItems: quotes.lineItems, dealDiscount: quotes.dealDiscount,
        taxRate: quotes.taxRate, taxExempt: quotes.taxExempt, showDiscounts: quotes.showDiscounts, validUntil: quotes.validUntil, paymentTerms: quotes.paymentTerms, billingContact: quotes.billingContact, notes: quotes.notes })
        .from(quotes).where(and(eq(quotes.orgId, orgId), eq(quotes.opportunityId, dealId)));
    const named = rows.find((q) => q.id === id);
    if (!named) return null;
    const versions = rows.filter((q) => q.quoteNumber === named.quoteNumber);
    const top = versions.reduce((best, q) => ((q.version || 1) > (best.version || 1) ? q : best));
    const version = (top.version || 1) + 1;
    const { lineItems, dealDiscount, taxExempt, showDiscounts, validUntil, paymentTerms, billingContact, notes, quoteNumber } = top;
    return { versions, copy: { lineItems, dealDiscount, taxExempt, showDiscounts, validUntil, paymentTerms, billingContact, notes, quoteNumber, version,
        taxRate: defaultTaxRateOf({ taxRate: top.taxRate }),   // the rate it is taxed at: none stays none, never the org's default
        name: fitWithTail(String(top.name || '').replace(/\s+v\d+$/, ''), ` v${version}`, quotes.name.length) } };
}
const VERSION_INDEX = 'quotes_org_number_version_uq';
const VERSION_TRIES = 5;   // how often a copy is made again when its version was taken meanwhile

// The org's quote defaults: its tax rate (R3) and, since §0.442, its payment terms — Settings → Quotes keeps both in quoteDefaults,
// each read through its one reader (defaultTaxRateOf, defaultTermsOf — the blob is stored as sent). Only a NEW quote reads them,
// once, and only for what it does not name; from then on they are the quote's.
// A failed read throws to the 500 — a quote quietly made untaxed is worse than one not made.
export async function getQuoteDefaults(orgId) {
    const [row] = await db.select({ extra: settingsTable.extra }).from(settingsTable).where(eq(settingsTable.orgId, orgId)).limit(1);
    return row?.extra?.quoteDefaults ?? null;
}

// A new quote's "Tax exempt" (Jeff's Q3): on when the deal's dispatch customer is marked exempt — the customer
// Dispatch's one rule finds (dispatchCustomer.js customerForDeal: the one linked to the deal's account, else the one
// of its name), from this org's rows alone. No customer, or two (which that rule refuses to choose between): off.
async function dealCustomerExempt(orgId, opportunityId) {
    const [opp] = await db.select({ id: opportunities.id, accountId: opportunities.accountId, account: opportunities.account })
        .from(opportunities).where(and(eq(opportunities.id, String(opportunityId)), eq(opportunities.orgId, orgId))).limit(1);
    if (!opp) return false;
    const orgCustomers = await db.select({ id: dispatchCustomers.id, name: dispatchCustomers.name, accountId: dispatchCustomers.accountId,
        customerNumber: dispatchCustomers.customerNumber, taxExempt: dispatchCustomers.taxExempt })
        .from(dispatchCustomers).where(eq(dispatchCustomers.orgId, orgId));
    if (!orgCustomers.length) return false;
    const orgAccounts = await db.select({ id: accounts.id, name: accounts.name, mergeArchived: accounts.mergeArchived,
        mergedIntoId: accounts.mergedIntoId, parentAccountId: accounts.parentAccountId })
        .from(accounts).where(eq(accounts.orgId, orgId));
    return customerForDeal(orgCustomers, opp, orgAccounts).customer?.taxExempt === true;
}

// ── Approval tiers: the org's (Settings → Quoting → Approval tiers), else the
// defaults the rules module carries. Exported for quote-email.mjs, which applies
// the same "needs approval before it is sent" rule. The defaults are an org that
// stored none: a read that failed throws (state §0.292) — by the defaults a quote the
// org's own rules hold was sent without its approval, and any approving role decided it.
export async function getApprovalTiers(orgId) {
    const rows = await db.select().from(settingsTable).where(eq(settingsTable.orgId, orgId));
    const extra = rows[0]?.extra;
    if (extra?.approvalTiers?.length) return extra.approvalTiers;
    return DEFAULT_QUOTE_APPROVAL_TIERS;
}

// The record the approval numbers read (state §0.156): the audit log's approval-flow
// events in this org over the last `days` days, oldest first — the newest kept if
// there are more than the cap. `by` is the actor's roster name; the Clerk id is not
// sent. A member cannot post a quote event (audit-log.mjs), so these are the server's.
export const APPROVAL_EVENTS_DAYS = 90;
const APPROVAL_EVENTS_MAX = 5000;
const QUOTE_HISTORY_MAX = 200;
const eventOf = (r) => ({ quoteId: r.entityId, action: r.action, at: r.timestamp, by: r.userName || null, detail: r.detail || null });
async function approvalEvents(orgId, days = APPROVAL_EVENTS_DAYS) {
    const since = new Date(Date.now() - days * 86400000);
    const rows = await db.select().from(auditLog)
        .where(and(eq(auditLog.orgId, orgId), eq(auditLog.entityType, 'quote'),
            inArray(auditLog.action, [...APPROVAL_FLOW_ACTIONS]), gte(auditLog.timestamp, since)))
        .orderBy(desc(auditLog.timestamp)).limit(APPROVAL_EVENTS_MAX);
    return rows.reverse().map(eventOf);
}

// What a quote submitted for approval is stamped with: the tier its discount falls
// in, and why — "Discount 25% > 20% Mgr approval tier".
function approvalStamp(quote, tiers) {
    const disc = quoteDiscountPct(quote.lineItems, quote.dealDiscount);
    const tier = approvalTierFor(disc, tiers);
    const prevTier = tiers[tiers.indexOf(tier) - 1];
    const threshold = prevTier ? discountShown(prevTier.maxDiscount * 100) : 0;
    return { approvalTier: tier.label, approvalReason: `Discount ${discountShown(disc)}% > ${threshold}% ${prevTier?.label || 'rep'} tier` };
}

// When a quote is accepted, push its totalValue to the linked opportunity's arr field — a statement of the accept's
// batch (state §0.277), behind its claims: the deal still the caller's or nobody's, the quote as read.
// A quote as every answer hands it out (state §0.280): its columns and its last edit as text — `stamp`, the value a
// screen names back as `ifStamp` on its next press, compared as text exactly as the save's own claim compares it.
const STAMPED = () => ({ ...getTableColumns(quotes), stamp: sql`${quotes.updatedAt}::text` });
// A press from a screen that loaded the quote before another change (state §0.280): refused, nothing written, with the
// quote as it stands so the screen shows it — the save's own claim (missedQuote) answers a change in its window the same.
const changedSince = (quote) => ({ statusCode: 409, headers, body: JSON.stringify({ error: `This quote changed since it was opened — it is ${quote.status || 'Draft'} now. Nothing was saved.`, code: 'stale', quote }) });
// A press that already landed (state §0.280, the review): the quote holds everything it asks AND its last recorded change
// is the caller's — an earlier press of theirs whose answer was lost. Another member's same move (an Admin's approval of
// lines this approver never saw, a send-back over a rep's Withdraw) is a change since: stale, never 'already'.
async function pressLanded(auth, quote, body) {
    if (!quoteHoldsBody(quote, body) || !auth.userId) return false;
    const [last] = await db.select({ userId: auditLog.userId, action: auditLog.action }).from(auditLog)
        .where(and(eq(auditLog.orgId, auth.orgId), eq(auditLog.entityType, 'quote'), eq(auditLog.entityId, quote.id), ne(auditLog.action, 'quote.reminded')))
        .orderBy(desc(auditLog.timestamp)).limit(1);
    // A send-back landed only as the last thing done (state §0.441): the rep's withdrawal since leaves the same Draft and note.
    return !!last && last.userId === auth.userId && (body.sendBack !== true || last.action === 'quote.sentback');
}
const heldAlready = (quote) => ({ statusCode: 409, headers, body: JSON.stringify({ error: `This quote holds that already — it is ${quote.status || 'Draft'}.`, code: 'already' }) });

const syncToOpportunity = (orgId, opportunityId, totalValue) => db.update(opportunities)
    .set({ arr: String(totalValue), updatedAt: new Date() })
    .where(and(eq(opportunities.id, opportunityId), eq(opportunities.orgId, orgId)));

// A quote write that missed its claims (state §0.277): what stands now decides — the quote gone: not found; its deal no
// longer the caller's to change: the deal's refusal; else the quote changed since it was read: said, nothing written. Never
// 'already' on its status alone (state §0.441): a rep's Withdraw inside a send-back was told as the send-back, its note lost.
async function missedQuote(auth, id, forbidden, body) {
    const [now] = await db.select(STAMPED()).from(quotes).where(and(eq(quotes.id, id), eq(quotes.orgId, auth.orgId))).limit(1);
    if (!now) return refuse(404, NOT_FOUND);
    const access = await dealAccess(auth, now.opportunityId);
    if (!access.canRead) return refuse(404, NOT_FOUND);
    if (!access.canWrite) return refuse(403, forbidden);
    // A save sent again whose first send landed in this one's window (state §0.280, the review): done, as the stamp check says it.
    if (await pressLanded(auth, now, body)) return heldAlready(now);
    return changedSince(now);
}

const refuse = (statusCode, error) => ({ statusCode, headers, body: JSON.stringify({ error }) });
// A quote on a deal the caller may not see answers as missing — never "it exists,
// but it is not yours".
const NOT_FOUND = 'Quote not found';
// A quote's lines are a list of product lines (state §0.204 — Jeff, 16 Oct: "Refuse with a 400"). A line that
// is not an object, or lines that are not a list, were taken: a null line was a 500 (calcTotals), any other
// was stored as a line, and a value that is not a list was stored as no lines — on a save, the lines wiped and
// the totals zeroed. An empty value ('' or null) still clears them, as before.
const NOT_LINES = 'Each quote line must be a product line, in a list.';
const linesMalformed = (data) => 'lineItems' in data && data.lineItems != null && data.lineItems !== ''
    && (!Array.isArray(data.lineItems) || data.lineItems.some((l) => !l || typeof l !== 'object' || Array.isArray(l)));

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error, ...(auth.code ? { code: auth.code } : {}) }) };

    const { orgId, userRole } = auth;
    // Shared write gate rather than a local ReadOnly-only const: that const
    // shadowed the imported helper and would have let a Technician write quotes.
    const forbiddenWrite = requireWrite(auth, event, headers);
    if (forbiddenWrite) return forbiddenWrite;

    try {
        // ── GET — the quotes on the deals the caller can see ─────────────────
        if (event.httpMethod === 'GET') {
            const qs = event.queryStringParameters || {};
            // Approval statistics by tier — Settings → Approval tiers reads them. They
            // count every rep's quotes, so they are for the roles that approve. From
            // the RECORD (§0.156): the decisions of the last 90 days and the quotes
            // waiting now. They timed an approval from the row's last update — after
            // it — and counted a 'Declined' status nothing sets.
            if (qs.approvalStats === 'true') {
                if (!canApproveQuotes(userRole)) return refuse(403, 'Forbidden: approval statistics are for an Admin or a Manager');
                const orgQuotes = await db.select({ id: quotes.id, status: quotes.status, approvalTier: quotes.approvalTier })
                    .from(quotes).where(eq(quotes.orgId, orgId));
                const stats = approvalTierStats(await approvalEvents(orgId), orgQuotes, await getApprovalTiers(orgId), { days: APPROVAL_EVENTS_DAYS });
                return { statusCode: 200, headers, body: JSON.stringify({ approvalStats: stats }) };
            }

            // A quote reaches the caller where its DEAL does (dealVisibleTo): a rep
            // her own deals' quotes — and an unassigned deal's where the Admin's
            // switch shows it to her — a Technician none, Admin, Manager and a
            // Dispatcher the org's. Every member used to receive every quote; the
            // Quotes tab then filtered by the creator's NAME (§0.155).
            const ctx = await dealReadContext(auth);
            const deals = await db.select({ id: opportunities.id, ownerId: opportunities.ownerId, salesRep: opportunities.salesRep })
                .from(opportunities).where(eq(opportunities.orgId, orgId));
            const visible = new Set(deals.filter(d => dealVisibleTo(d, ctx)).map(d => d.id));

            // What happened, from the record (§0.156) — for the quotes the caller can
            // see, and no others. With `quoteId`: that quote's whole history (its
            // Activity panel), 404 for one the caller cannot see, as for one that does
            // not exist. Without: the approval flow of the last 90 days (the Approvals
            // tab's cards and decisions).
            if (qs.activity === 'true') {
                if (qs.quoteId) {
                    const [q] = await db.select({ opportunityId: quotes.opportunityId }).from(quotes)
                        .where(and(eq(quotes.id, String(qs.quoteId)), eq(quotes.orgId, orgId))).limit(1);
                    if (!q || !visible.has(q.opportunityId)) return refuse(404, NOT_FOUND);
                    const rows = await db.select().from(auditLog)
                        .where(and(eq(auditLog.orgId, orgId), eq(auditLog.entityType, 'quote'), eq(auditLog.entityId, String(qs.quoteId))))
                        .orderBy(desc(auditLog.timestamp)).limit(QUOTE_HISTORY_MAX + 1);
                    // One more than is shown is read (state §0.441): `more` says an older step was left out.
                    return { statusCode: 200, headers, body: JSON.stringify({ events: rows.slice(0, QUOTE_HISTORY_MAX).reverse().map(eventOf), ...(rows.length > QUOTE_HISTORY_MAX ? { more: true } : {}) }) };
                }
                const seen = new Set((await db.select({ id: quotes.id, opportunityId: quotes.opportunityId }).from(quotes).where(eq(quotes.orgId, orgId)))
                    .filter(q => visible.has(q.opportunityId)).map(q => q.id));
                const events = (await approvalEvents(orgId)).filter(e => seen.has(e.quoteId));
                return { statusCode: 200, headers, body: JSON.stringify({ events, days: APPROVAL_EVENTS_DAYS }) };
            }

            const oppId = qs.opportunityId;
            let rows;
            if (oppId) {
                // All versions for a specific opportunity
                rows = visible.has(oppId)
                    ? await db.select(STAMPED()).from(quotes)
                        .where(and(eq(quotes.orgId, orgId), eq(quotes.opportunityId, oppId)))
                        .orderBy(asc(quotes.quoteNumber), asc(quotes.version))
                    : [];
            } else {
                rows = (await db.select(STAMPED()).from(quotes)
                    .where(eq(quotes.orgId, orgId))
                    .orderBy(desc(quotes.createdAt)))
                    .filter(q => visible.has(q.opportunityId));
            }
            return { statusCode: 200, headers, body: JSON.stringify({ quotes: rows }) };
        }

        // ── POST — create a quote, on a deal the caller may change ───────────
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (!isRecordId(data?.id)) return refuse(400, 'id is required');
            if (!data.opportunityId) return refuse(400, 'opportunityId is required');
            // quoteNumber is no longer required from the client — it is issued here.

            // The deal decides: one this org holds, that the caller sees and may
            // change — a rep her own, or an unassigned one the switch shows her.
            const access = await dealAccess(auth, data.opportunityId);
            if (!access.canRead) return refuse(404, 'Deal not found');
            if (!access.canWrite) return refuse(403, 'Forbidden: you can only quote your own or unassigned deals');

            // A new version named by its quote (state §0.441): what it copies takes the place of anything the body says of it.
            const copied = data.versionOf == null ? null : await versionCopy(orgId, access.deal.id, data.versionOf);
            if (data.versionOf != null && !copied) return refuse(404, NOT_FOUND);
            if (copied) Object.assign(data, copied.copy);

            // Its lines (state §0.204): a list of product lines, each product one of this org's — any, an inactive
            // one too; another org's, or an id that names none, is refused naming the field, and nothing is
            // written. A new quote holds nothing, so every product it names is asked — a new version's copied
            // lines too.
            if (linesMalformed(data)) return { statusCode: 400, headers, body: JSON.stringify({ error: NOT_LINES, field: 'lineItems' }) };
            const lined = await checkLinks(QUOTE_LINES, 'lineItems' in data ? { lineItems: productIdsOf(data.lineItems) } : {}, null, orgId);
            if (lined.error) return { statusCode: lined.status, headers, body: JSON.stringify({ error: lined.error, field: lined.field }) };
            // A new version (state §0.242, the review): what it copies from its source — a quote of this deal with the
            // number it names, in this org, as resolveQuoteNumber verifies it — is the source's, held, never asked
            // again (a restore could land a value out of range, and no screen edits a deal discount).
            const claimedNumber = String(data.quoteNumber || '').trim();
            const versions = copied ? copied.versions : (Number(data.version) || 1) > 1 && claimedNumber
                ? await db.select({ dealDiscount: quotes.dealDiscount, lineItems: quotes.lineItems, billingContact: quotes.billingContact }).from(quotes)
                    .where(and(eq(quotes.orgId, orgId), eq(quotes.opportunityId, access.deal.id), eq(quotes.quoteNumber, claimedNumber)))
                : [];
            const heldLines = versions.flatMap((q) => (Array.isArray(q.lineItems) ? q.lineItems : []));
            const heldDeal = heldDealDiscount(data.dealDiscount, versions);
            const lineDiscount = lineDiscountRefusal(data.lineItems, heldLines);
            if (lineDiscount) return { statusCode: 400, headers, body: JSON.stringify({ error: lineDiscount, field: 'lineItems' }) };
            // A line's quantity (state §0.334): a number above 0, to two places, up to 999,999.99 — a new version's
            // copied lines held, never asked again.
            const lineQuantity = lineQuantityRefusal(data.lineItems, heldLines);
            if (lineQuantity) return { statusCode: 400, headers, body: JSON.stringify({ error: lineQuantity, field: 'lineItems' }) };
            // Its products and prices (state §0.441), each version's lines a list of their own; then what its job could hold.
            // Refused, but its id held in this org: an earlier press of this create landed and a price changed since (as products.mjs).
            const refused = async (body) => (await ownIdTaken(quotes, data.id, orgId)
                ? { statusCode: 409, headers, body: JSON.stringify({ error: 'That quote id is already in use.', code: 'idInUse' }) }
                : { statusCode: 400, headers, body: JSON.stringify(body) });
            const unpriced = await linesRefused(orgId, data.lineItems, versions.map((q) => q.lineItems));
            if (unpriced) return await refused(unpriced);
            const money = lineMoneyRefusal(data, versions);
            if (money?.field === 'lineItems') return await refused({ error: money.words, field: money.field });

            const lineItems = Array.isArray(data.lineItems) ? data.lineItems : [];
            if (taxRateRefused(data)) return { statusCode: 400, headers, body: JSON.stringify({ error: TAX_RATE_REFUSED, field: 'taxRate' }) };
            if (dealDiscountRefused(data, heldDeal)) return { statusCode: 400, headers, body: JSON.stringify({ error: DEAL_DISCOUNT_REFUSED, field: 'dealDiscount' }) };
            if (money) return await refused({ error: money.words, field: money.field });
            const billing = billingContactRefused(data.billingContact, versions.map((q) => q.billingContact));
            if (billing) return { statusCode: 400, headers, body: JSON.stringify({ error: billing, field: 'billingContact' }) };
            const dealDiscount = cleanDealDiscount(data.dealDiscount) ?? heldDeal;
            // Its tax (state §0.241): the rate the body names (a number 0-100, two places; anything else none — a new
            // version copies its source's, none included), else the org's default, stored on the quote from now on;
            // "Tax exempt" as the body names it, else the deal's dispatch customer's. The tax amount is the server's.
            // Its payment terms likewise (state §0.442): as named, none too, else the org's default, else the app's.
            const defaults = 'taxRate' in data && 'paymentTerms' in data ? null : await getQuoteDefaults(orgId);
            const taxRate = 'taxRate' in data ? cleanTaxRate(data.taxRate) : defaultTaxRateOf(defaults);
            const paymentTerms = 'paymentTerms' in data ? data.paymentTerms : defaultTermsOf(defaults) || QUOTE_TERMS_FALLBACK;
            const taxExempt = data.taxExempt != null ? cleanTaxExempt(data.taxExempt) : await dealCustomerExempt(orgId, access.deal.id);
            const totals = calcTotals(lineItems, dealDiscount, taxRate, taxExempt);

            const basePayload = {
                ...sanitize(data),
                orgId,
                opportunityId: access.deal.id,
                lineItems,
                ...totals,
                taxRate: taxRate == null ? null : String(taxRate),
                taxExempt,
                paymentTerms,
                version: Number(data.version) || 1,
                dealDiscount: String(dealDiscount),
                status: 'Draft',
                // A new draft carries no approval stamp — the server writes one when
                // the quote is submitted.
                approvalTier: null, approvalReason: null, approvalNote: null,
                // Who made it (guide §18b125 rule 2): the server's, never the body's — the caller's name from the
                // roster, none when the roster names none. A new version is a create: its maker is whoever made it.
                createdBy: (await getCallerName(auth.userId, orgId, { fresh: true })) || null,
            };

            const misfit = fitRefusal(quotes, basePayload, headers);
            if (misfit) return misfit;
            // Resolved inside the retry so a collision re-reads the maximum. A NEW VERSION
            // reuses its predecessor's number by design, on the unique index (org, number,
            // version): one already taken is the same on every retry, so it is tried once.
            // Only while the deal is still the caller's or nobody's (state §0.277): the insert rides behind the deal's claim —
            // a deal handed to another rep since the check gets no quote of this caller's. None for an Admin or Manager.
            const dealMine = await ownerWriteFilter({ table: opportunities, entity: 'opportunity', orgId, userId: auth.userId, userRole });
            let inserted;
            try {
                [inserted] = await withNumberRetry(async () => {
                    const quoteNumber = await resolveQuoteNumber(orgId, data, requestYear(event));
                    // A taken id — another org's or this org's — writes nothing and is answered 409 (state §0.204 —
                    // Jeff: "Fix these 3"); it was retried as a number collision, then a 500. The arbiter is the id
                    // alone: a number taken is still a unique violation on (org, number, version), retried as before.
                    const claim = ownerClaim(opportunities, access.deal.id, orgId, dealMine);
                    const done = await db.batch([...claim, db.insert(quotes).values({ ...basePayload, quoteNumber }).onConflictDoNothing({ target: quotes.id }).returning(STAMPED())]);
                    return done[claim.length];
                }, { label: 'quote number', tries: versions.length ? 1 : 5 });
            } catch (e) {
                // Another press made this version since the read (state §0.441). A copy is decided again whole, from the read, so it
                // copies what that press made; a create that names its own version can only be told. It was five retries and a 500.
                if (versions.length && [e, e.cause].some((x) => violatesIndex(x, VERSION_INDEX))) {
                    const tries = event.versionTries || 0;
                    if (copied && tries < VERSION_TRIES) return await handler({ ...event, versionTries: tries + 1 });
                    return { statusCode: 409, headers, body: JSON.stringify({ error: `Version ${basePayload.version} of this quote already exists — reload to see it. Nothing was saved.`, code: 'versionTaken' }) };
                }
                if (!claimRefused(e)) throw e;
                const now = await dealAccess(auth, data.opportunityId);
                return now.canRead ? refuse(403, 'Forbidden: you can only quote your own or unassigned deals') : refuse(404, 'Deal not found');
            }
            // Held in THIS org: an earlier press of this create landed (state §0.261, the unknown-save rule's Part 6) — said
            // with code 'idInUse', which the screen reads as landed. Another org's id: the words alone, below.
            if (!inserted && await ownIdTaken(quotes, basePayload.id, orgId)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That quote id is already in use.', code: 'idInUse' }) };
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That quote id is already in use.' }) };
            await auditAs(orgId, auth.userId, {
                action: 'quote.created', entityType: 'quote', entityId: inserted.id, entityName: inserted.name || inserted.quoteNumber,
                detail: `${inserted.quoteNumber} v${inserted.version} · ${lineItems.length} line item${lineItems.length === 1 ? '' : 's'}`,
            });
            return { statusCode: 201, headers, body: JSON.stringify({ quote: inserted }) };
        }

        // ── PUT — change a quote the caller may change, by the rules ─────────
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body || '{}');
            if (!isRecordId(data?.id)) return refuse(400, 'id is required');

            // The stored quote, in this org. A PUT no longer CREATES one: it was an
            // upsert, so a PUT could make a quote in any status and skip the POST's
            // forced Draft. New quotes are POSTed (useQuotes does).
            // Read with its last edit as text (state §0.277): the save's claim asserts the quote is still as read.
            const [read] = await db.select(STAMPED()).from(quotes)
                .where(and(eq(quotes.id, String(data.id)), eq(quotes.orgId, orgId))).limit(1);
            const stamp = read?.stamp;
            const existing = read ? (({ stamp: _stamp, ...row }) => row)(read) : null;
            if (!existing) return refuse(404, NOT_FOUND);
            // Its DEAL decides who may change it — the stored deal, never the body's.
            const access = await dealAccess(auth, existing.opportunityId);
            if (!access.canRead) return refuse(404, NOT_FOUND);
            if (!access.canWrite) return refuse(403, 'Forbidden: you can only change quotes on your own or unassigned deals');

            // The quote as the screen loaded it (state §0.280; OPEN_ITEMS §4.8, §0.277's found (a); Jeff, 21 Nov: "Refuse if
            // changed"): a press names the stamp its copy holds (`ifStamp`); a quote changed since — an approval, a send-back,
            // another tab's lines — is refused with the quote as it stands, nothing written: a stale screen never moves a quote
            // it never saw, nor writes its copy back. One that already holds everything the press asks, its last change the
            // caller's, is an earlier press that landed — 'already' (pressLanded). A body naming no stamp (the public API) is
            // decided as before.
            if ('ifStamp' in data && data.ifStamp !== stamp) {
                if (await pressLanded(auth, existing, data)) return heldAlready(existing);
                return changedSince(read);
            }

            // Its lines (state §0.204), before anything is written — the deal's sync below included: a list of
            // product lines, and a product a line names anew is one of this org's; one the stored lines hold (a
            // set, not by position) is never asked again, so a Draft re-sent as stored stands. A save that sends
            // no lines — a status move — asks nothing.
            if (linesMalformed(data)) return { statusCode: 400, headers, body: JSON.stringify({ error: NOT_LINES, field: 'lineItems' }) };
            const lined = await checkLinks(QUOTE_LINES, 'lineItems' in data ? { lineItems: productIdsOf(data.lineItems) } : {}, { lineItems: productIdsOf(existing.lineItems) }, orgId);
            if (lined.error) return { statusCode: lined.status, headers, body: JSON.stringify({ error: lined.error, field: lined.field }) };
            const lineDiscount = 'lineItems' in data ? lineDiscountRefusal(data.lineItems, existing.lineItems) : null;
            if (lineDiscount) return { statusCode: 400, headers, body: JSON.stringify({ error: lineDiscount, field: 'lineItems' }) };
            // A line's quantity (state §0.334): one the stored lines hold never asked again.
            const lineQuantity = 'lineItems' in data ? lineQuantityRefusal(data.lineItems, existing.lineItems) : null;
            if (lineQuantity) return { statusCode: 400, headers, body: JSON.stringify({ error: lineQuantity, field: 'lineItems' }) };
            // Its products and prices, and what its job could hold (state §0.441), as on a create; a save that names neither asks nothing.
            const unpriced = 'lineItems' in data ? await linesRefused(orgId, data.lineItems, [existing.lineItems]) : null;
            if (unpriced) return { statusCode: 400, headers, body: JSON.stringify(unpriced) };
            const money = 'lineItems' in data || 'dealDiscount' in data ? lineMoneyRefusal({ ...existing, ...data }, [existing]) : null;
            if (money?.field === 'lineItems') return { statusCode: 400, headers, body: JSON.stringify({ error: money.words, field: money.field }) };
            if (taxRateRefused(data)) return { statusCode: 400, headers, body: JSON.stringify({ error: TAX_RATE_REFUSED, field: 'taxRate' }) };
            if (dealDiscountRefused(data, existing.dealDiscount)) return { statusCode: 400, headers, body: JSON.stringify({ error: DEAL_DISCOUNT_REFUSED, field: 'dealDiscount' }) };
            if (money) return { statusCode: 400, headers, body: JSON.stringify({ error: money.words, field: money.field }) };
            const billing = 'billingContact' in data ? billingContactRefused(data.billingContact, [existing.billingContact]) : null;
            if (billing) return { statusCode: 400, headers, body: JSON.stringify({ error: billing, field: 'billingContact' }) };

            // Merged over the stored row: a save names what it changes, and a field it
            // leaves out keeps its value — a PUT without lineItems used to write [] and
            // zero totals. The deal, the version and the author are the stored ones.
            // The approval tier and its reason are the server's stamp — what an
            // approver reads — and the note an approver sent it back with is theirs
            // (§0.156), so a save cannot rewrite any of them.
            const merged = {
                ...existing, ...sanitize(data),
                id: existing.id, opportunityId: existing.opportunityId, version: existing.version, createdBy: existing.createdBy,
                approvalTier: existing.approvalTier, approvalReason: existing.approvalReason, approvalNote: existing.approvalNote,
            };
            // Its tax (state §0.241): a rate or a switch the body names is cleaned as on a create; one it leaves out is
            // the stored one — the org's default is never read again, so a default change never reprices a stored
            // quote. Cleaned BEFORE the terms are compared: the database answers "8.25" where a screen sends 8.25.
            merged.taxRate = 'taxRate' in data ? cleanTaxRate(data.taxRate) : existing.taxRate;
            merged.taxExempt = 'taxExempt' in data ? cleanTaxExempt(data.taxExempt) : existing.taxExempt;
            // Its deal discount (state §0.242): one the body names, cleaned (two places; blank or none is 0) — or, named as
            // stored, the stored one; one it leaves out, the stored one (none reads 0).
            merged.dealDiscount = 'dealDiscount' in data ? (cleanDealDiscount(data.dealDiscount) ?? existing.dealDiscount) : (existing.dealDiscount ?? 0);
            const lineItems = Array.isArray(merged.lineItems) ? merged.lineItems : [];
            const totals = calcTotals(lineItems, merged.dealDiscount ?? 0, merged.taxRate, merged.taxExempt);
            const tiers = await getApprovalTiers(orgId);

            // The rules (src/utils/quoteRules.js — the client's buttons read the same):
            // an edit to a sent or accepted quote's lines or terms is refused, an edit
            // to an approved one returns it to Draft; then the status move, if any.
            const from = existing.status || 'Draft';
            const termsChanged = quoteTermsChanged(existing, merged);
            const edit = quoteEditOutcome({ status: from, termsChanged });
            if (edit.refusal) return refuse(409, edit.refusal);
            // What the customer's copy shows (state §0.442): no term — it clears no approval, and one waiting may change it — but the
            // copy a customer holds is theirs, refused as its lines and terms are.
            const shows = (merged.showDiscounts === true) !== (existing.showDiscounts === true);
            if (shows && quoteIsLocked(from)) return refuse(409, quoteEditOutcome({ status: from, termsChanged: true }).refusal);
            // A SEND-BACK (Jeff, 2 Oct — §0.156): an approver returns a quote waiting
            // for approval to the rep as a Draft, with a note saying what to change —
            // the quote as it is: a quote waiting for approval is HELD, so an edit in
            // the same save was refused above (quoteEditOutcome). A non-approver is 403,
            // a quote not waiting 409, a missing or overlong note 400.
            const sendBack = data.sendBack === true;
            // Sent back already (state §0.271): a Draft holding this very note, the caller's send-back the last thing done to it
            // (§0.441), is an earlier press that landed, its answer lost — code 'already', which the screen reads as done, the
            // quote read again as stored. One submitted and withdrawn since is refused below, as any Draft.
            if (sendBack && from === 'Draft' && await pressLanded(auth, existing, data)) {
                return { statusCode: 409, headers, body: JSON.stringify({ error: 'This quote was already sent back with that note.', code: 'already' }) };
            }
            if (sendBack) {
                const refusal = quoteSendBackRefusal({ from, role: userRole, note: data.sendBackNote });
                if (refusal) return refuse(from !== 'Pending Approval' ? 409 : !canApproveQuotes(userRole) ? 403 : 400, refusal);
            }
            const requested = sendBack ? 'Draft' : (data.status ?? from);
            const to = requested === from ? edit.status : requested;
            const moveRefusal = quoteTransitionRefusal({
                from: edit.status, to, role: userRole,
                needsApproval: quoteNeedsApproval({ lineItems, dealDiscount: merged.dealDiscount }, tiers),
            });
            if (moveRefusal) {
                // A move only an approver makes is a 403; any other refusal is the
                // quote's state (409).
                const approverMove = to === 'Approved' || (to === 'Rejected / Lost' && edit.status === 'Pending Approval');
                return refuse(approverMove && !canApproveQuotes(userRole) ? 403 : 409, moveRefusal);
            }

            const moved = to !== from;

            // WHO decides (Jeff, 2 Oct — §0.157): an approval or a send-back is the
            // tier's approver's or backup's — the role or the person the Admin chose
            // in Settings → Approval tiers — or an Admin's. A tier that names no one
            // is any approving role's, as before. The tier is the quote's discount's:
            // a quote waiting for approval is held (§0.156), so it is the one submitted.
            if (sendBack || (moved && to === 'Approved')) {
                const tier = approvalTierFor(quoteDiscountPct(lineItems, merged.dealDiscount), tiers);
                if (!mayDecideQuote({ tier, role: userRole, userId: await getCallerId(auth.userId, orgId) })) {
                    const ids = [tier.approverUserId, tier.backupUserId].filter(Boolean);
                    const named = ids.length
                        ? await db.select({ id: users.id, name: users.name }).from(users).where(and(eq(users.orgId, orgId), inArray(users.id, ids)))
                        : [];
                    const nameOf = (id) => named.find(r => r.id === id)?.name || null;
                    return refuse(403, `Forbidden: ${tier.label} is decided by ${decidedByWords(tier, nameOf)}.`);
                }
            }

            // No price yet, or no products (state §0.442; Jeff, 23 Dec: "Stop both"): it went out at $0, and its accept set the deal's
            // value to $0. After who may decide: an approver who may not is told that, not a line's price.
            const unpricedMove = movesForward(from, to) ? unpricedRefusal(lineItems) : null;
            if (unpricedMove) return { statusCode: 400, headers, body: JSON.stringify({ error: unpricedMove, field: 'lineItems', code: 'noPrice' }) };

            const stamps = {};
            // Back to Draft from Approved, by an edit or by the move alone (state §0.441): the approval is gone, its stamps too.
            if (edit.approvalCleared || (from === 'Approved' && to === 'Draft')) { stamps.approvedBy = null; stamps.approvedAt = null; }
            if (to === 'Pending Approval' && (moved || termsChanged)) {
                Object.assign(stamps, approvalStamp({ lineItems, dealDiscount: merged.dealDiscount }, tiers));
            }
            if (moved && to === 'Approved') {
                // The approver's NAME — it is what "Recent decisions" shows; the audit
                // row records who, by id. It used to hold the Clerk id.
                stamps.approvedBy = (await getCallerName(auth.userId, orgId, { fresh: true })) || 'Approver';
                stamps.approvedAt = new Date();
                stamps.approvalNote = null;   // the send-back it answered is settled
            }
            if (sendBack) stamps.approvalNote = String(data.sendBackNote).trim();
            if (moved && to === 'Sent to Customer') stamps.sentAt = new Date();
            const accepting = moved && to === 'Accepted';
            if (accepting) {
                stamps.acceptedAt = new Date();
                stamps.syncedToOpp = true;
            }

            const { id: _id, ...fields } = sanitize(merged);
            const payload = {
                ...fields,
                lineItems,
                ...totals,
                taxRate: merged.taxRate == null ? null : String(merged.taxRate),
                taxExempt: merged.taxExempt ?? null,
                dealDiscount: String(merged.dealDiscount ?? 0),
                status: to,
                ...stamps,
                updatedAt: new Date(),
            };
            const misfit = fitRefusal(quotes, payload, headers);
            if (misfit) return misfit;
            // Who hears of it (Jeff, 2 Oct — §0.158): a submission tells the tier's
            // approver(s); an approval or a send-back tells the person who submitted
            // it — instant, by each person's own switch. WHO did it is read before the
            // write (state §0.292): a read that fails refuses the save whole, never a
            // save that lands with nobody told.
            const notice = sendBack ? 'sentBack'
                : moved && to === 'Approved' ? 'approved'
                : moved && to === 'Pending Approval' ? 'submitted' : null;
            const actor = notice ? await resolveCaller(auth.userId, orgId) : null;

            // One batch, all or nothing (state §0.277): the quote as read (its move and terms were decided on that read), its
            // deal still the caller's or nobody's, the accepted value to the deal — the STORED deal, never the body's — and
            // the quote. A deal handed to another rep, or a quote another save changed, since the checks: nothing written.
            const dealMine = await ownerWriteFilter({ table: opportunities, entity: 'opportunity', orgId, userId: auth.userId, userRole });
            const dealClaim = ownerClaim(opportunities, existing.opportunityId, orgId, dealMine);
            let wrote;
            try {
                wrote = await db.batch([
                    rowAsRead(quotes, existing.id, orgId, stamp),   // the quote as read: its move and terms were decided on that read
                    ...dealClaim,
                    ...(accepting ? [syncToOpportunity(orgId, existing.opportunityId, totals.totalValue)] : []),
                    db.update(quotes).set(payload).where(and(eq(quotes.id, existing.id), eq(quotes.orgId, orgId))).returning(STAMPED()),
                ]);
            } catch (e) {
                if (!claimRefused(e)) throw e;
                return await missedQuote(auth, existing.id, 'Forbidden: you can only change quotes on your own or unassigned deals', data);
            }
            const [updated] = wrote[wrote.length - 1];
            // Pending Approval → Draft is a send-back or a withdrawal — the record the
            // approval numbers read tells them apart (§0.156). A send-back's note ends
            // its detail, after SENT_BACK_MARK.
            const action = sendBack ? 'quote.sentback'
                : moved && from === 'Pending Approval' && to === 'Draft' ? 'quote.withdrawn'
                : (moved && QUOTE_STATUS_ACTIONS[to]) || 'quote.updated';
            await auditAs(orgId, auth.userId, {
                action, entityType: 'quote', entityId: updated.id, entityName: updated.name || updated.quoteNumber,
                detail: `${updated.quoteNumber} v${updated.version} · ${moved ? `${from} → ${to}` : (updated.status || 'Draft')}${edit.approvalCleared ? CLEARED_MARK : ''}${shows ? DISCOUNTS_MARK[merged.showDiscounts === true ? 'on' : 'off'] : ''}${stamps.approvalTier ? ' · ' + stamps.approvalTier : ''}${sendBack ? SENT_BACK_MARK + stamps.approvalNote : ''}`,
            });
            // An accepted value is one the deal's score reads (state §0.376): scored again, and the deal's two handed back. After the
            // audit row (state §0.441): a scoring that fails leaves the accept on the record, and a press sent again reads it there.
            const deal = accepting ? withDealScore({ id: existing.opportunityId, arr: String(totals.totalValue) }, await rescoreDeals(orgId, [existing.opportunityId])) : null;
            // After the save and its audit row: a failed send never undoes the change it reports.
            if (notice) {
                try {
                    await sendApprovalNotices({
                        orgId, kind: notice, quote: updated,
                        tier: approvalTierFor(quoteDiscountPct(lineItems, merged.dealDiscount), tiers),
                        actorId: actor.id, actorName: actor.name,
                        note: sendBack ? stamps.approvalNote : null,
                    });
                } catch (e) {
                    console.error('quotes: approval notices failed —', e.message);
                }
            }
            return { statusCode: 200, headers, body: JSON.stringify({ quote: updated, ...(deal ? { deal } : {}) }) };
        }

        // ── DELETE — remove a quote version ──────────────────────────────────
        if (event.httpMethod === 'DELETE') {
            const forbidden = requireRole(auth, ['Admin'], headers);
            if (forbidden) return forbidden;
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id query param required' }) };

            const [gone] = await db.delete(quotes)
                .where(and(eq(quotes.id, id), eq(quotes.orgId, orgId)))
                .returning({ id: quotes.id, name: quotes.name, quoteNumber: quotes.quoteNumber, version: quotes.version });
            if (gone) await auditAs(orgId, auth.userId, { action: 'quote.deleted', entityType: 'quote', entityId: gone.id, entityName: gone.name || gone.quoteNumber, detail: `${gone.quoteNumber} v${gone.version}` });
            return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    } catch (err) {
        console.error('quotes error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'quotes') };
    }
};

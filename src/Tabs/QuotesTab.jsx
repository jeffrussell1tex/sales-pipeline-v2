import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useOrganization } from '@clerk/clerk-react';
import { useLocalLayer } from '../hooks/useLocalLayer';
import { useCloseRequest } from '../hooks/useCloseRequest.js';
import { useRecordGuard } from './settings/shared/useRecordGuard.js';
import { Held } from './settings/shared/Held.jsx';
// Who the quote is from (state §0.234): the org's Company profile, else its name in Clerk — never the app's.
import { orgIdentityOf, profileOfSettings, contactLineOf } from '../utils/orgIdentity.js';
import { useApp } from '../AppContext';
import { canEditCrm, dispatchAccessOf } from '../utils/roles.js';
import { tabOpenTo } from '../utils/tabRule.js';
import { jobStatusLabel } from '../utils/jobChanges.js';
import { dbFetch, requestOrg, stillOrg } from '../utils/storage';
import { quotePdfOf } from '../utils/quotePdfAnswer.js';
import { readRefusal, refusalWords, failureWords, heardRefusal, maybeSaid, PRINT_BLOCKED } from '../utils/refusalWords.js';
import { T } from '../tokens.js';
import { rankMatches } from '../utils/searchMatch.js';
import { todayLocal, calendarDays, earliestFirst } from '../utils/dateLocal';
import { quoteReader } from '../utils/stages.js';
import { probabilityText, countedProbability } from '../utils/dealProbability.js';
import { usableQuoteTemplates, templateLineItems, NO_TEMPLATES_NOTE } from '../utils/quoteTemplates';
import { esc } from '../utils/customerNotifications';
import { printPage, openPrint } from '../utils/printWindow.js';
// Quote → job (state §0.149): which quotes can be accepted, which become work.
import { quoteCanBeAccepted, quoteCanBecomeJob, invoiceStatusLabel, fmtMoney, cleanProductTypes, productTypeLabel, DEFAULT_PRODUCT_TYPES } from '../utils/invoices.js';
// What may happen to a quote (§0.155): the server's one rule — the buttons, the gauge
// and the "needs approval" words read it, so a click is never one the server refuses.
import { quoteDiscountPct, discountShown, approvalTierFor, tierNeedsApproval, quoteNeedsApproval, quoteIsLocked, quoteTermsEditable, quoteMoveAllowed, canApproveQuotes, SEND_BACK_NOTE_MAX, mayDecideQuote, tierApproverWords, quoteTermChanges, quoteIsHeld, DEFAULT_QUOTE_APPROVAL_TIERS } from '../utils/quoteRules.js';
// What the approvals DID (§0.156): the server's record of each submission and
// decision — the Approvals cards, the decisions and a quote's history read it.
import { approvalSummary, formatHours } from '../utils/approvalStats.js';
import { historyLines } from '../utils/quoteHistory.js';
// A quote's money, one copy (state §0.241, docs/design/sales-tax R1): the server stores it, every screen here reads
// it — the deal discount and the tax with it; the totals block's rows and the typed rate (R6, R3).
import { quoteTotals, lineTaxable, pricedQuantity } from '../utils/quoteTotals.js';
// A line's price is the price book's (state §0.441, guide §18b254): the server's own rules, asked here first.
import { bookPriced, openingPrice, pricedLines, linePriceRefusal, repeatedProductRefusal, lineMoneyRefusal, unpricedRefusal, movesForward } from '../utils/quotePrices.js';
import { lineDiscountRefusal, lineQuantityRefusal } from '../utils/quoteTotals.js';
import { productForm, productChanges } from '../utils/productChanges.js';
import { dayOf } from '../utils/reportPeriod';
import { isOpenDeal } from '../utils/stageOrder.js';   // open: the one rule (§0.377)
import { quoteMoneyRows, quoteDocLines, dayWords, untaxedMark, quoteTaxNote, taxRateFromInput, taxRateInputOf, productTaxable } from '../utils/quoteMoneyRows.js';
import { repOf } from '../utils/quoteRep.js';
import { rosterById } from '../utils/recordOwner.js';
import { PAYMENT_TERMS } from '../utils/paymentTerms.js';
// A name the app builds fits its column (state §0.335): a deal's 500-character name and " v1" was refused whole.
import { fitWithTail, COLUMN_MAX } from '../utils/columnFit.js';

// ─── Design tokens ────────────────────────────────────────────

// ─── Helpers ──────────────────────────────────────────────────
const fmt = (n) => {
    const v = parseFloat(n) || 0;
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e4) return '$' + Math.round(v / 1e3) + 'K';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(v).toLocaleString();
};
const pct = (n) => (parseFloat(n) || 0).toFixed(1) + '%';
const eyebrow = (color) => ({ fontSize: 10, fontWeight: 700, color: color || T.inkMuted, letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: T.sans });

const relDate = (iso) => {
    if (!iso) return '—';
    // Signed calendar days (state §0.240): an audit instant counts as the local day it
    // fell on, so last night at 23:00 is "yesterday" this morning, not "today".
    const diff = calendarDays(iso, todayLocal());
    if (diff === null) return '—';
    if (diff === 0) return 'today';
    if (diff === 1) return 'yesterday';
    if (diff < 0) return `in ${Math.abs(diff)}d`;
    if (diff < 7) return `${diff}d ago`;
    if (diff < 30) return `${Math.round(diff / 7)}w ago`;
    return `${Math.round(diff / 30)}mo ago`;
};

function genQuoteId() { return 'q_' + crypto.randomUUID(); }

// ─── Approval tiers ───────────────────────────────────────────
// The org's quote configuration — its approval tiers, its approvers' names, its
// product & service types — for every component in this file, from the org's
// settings through QuotesTab's provider (state §0.173). They lived in
// module-level variables a tab effect kept in step: assigned AFTER the render
// that read them, and kept across an org switch and the tab's unmounts — so the
// tab's first render, and every render until something else re-rendered it,
// drew the LAST org's tiers, approver names and types.
const QuoteConfigContext = React.createContext(null);
const NO_APPROVER_NAMES = new Map();
const useQuoteConfig = () => React.useContext(QuoteConfigContext)
    || { approvalTiers: DEFAULT_TIERS, approverNames: NO_APPROVER_NAMES, productTypes: DEFAULT_PRODUCT_TYPES };

// An org that saved none has the server's own (quoteRules.js, state §0.441): a second list written here could offer a Send the
// server refuses.
function buildApprovalTiers(settingsApprovalTiers) {
    const tiers = Array.isArray(settingsApprovalTiers) && settingsApprovalTiers.length ? settingsApprovalTiers : DEFAULT_QUOTE_APPROVAL_TIERS;
    const colorFallbacks = [T.ok, T.warn, '#b55634', T.danger];
    return tiers.map((t, i) => ({
        maxDiscount: typeof t.maxDiscount === 'number' ? t.maxDiscount : parseFloat(t.maxDiscount) || 1,
        approver:    t.approver || null,
        label:       t.label || `Tier ${i+1}`,
        color:       t.color || colorFallbacks[i] || T.inkMid,
        // Who decides the tier (§0.157) — the Admin's choice, by role or by person.
        approverRole:   t.approverRole   || null,
        backupRole:     t.backupRole     || null,
        approverUserId: t.approverUserId || null,
        backupUserId:   t.backupUserId   || null,
    }));
}
const DEFAULT_TIERS = buildApprovalTiers(null);

// A tier's approver in words, by the roster's names (the quote configuration's
// approverNames). An id it cannot name reads as "a former approver"
// (tierApproverWords).
const approverWordsOf = (tier, approverNames) => tierApproverWords(tier, (id) => approverNames.get(id) || null);

// ─── Quote math ───────────────────────────────────────────────
// A thin wrapper over quoteTotals (state §0.241, R1) — the money the server stores, worked out one way. It kept its
// own copy, which ignored the deal discount: a quote with one showed a Net the server never stored. `terms` is the
// quote (its dealDiscount, taxRate, taxExempt) — left out, no deal discount and no tax, as before. Only what the
// screens add is here: the lines' own discount. `products` is the price book for the line editor alone: a stored quote is
// worked out from itself, as the server and its documents do (state §0.442) — a line stored with no price showed the book's.
function calcLineTotals(lineItems = [], products = [], terms = {}) {
    const catalog = products || [];
    const t = quoteTotals({ lineItems: lineItems || [], products: catalog, dealDiscount: terms?.dealDiscount, taxRate: terms?.taxRate ?? null, taxExempt: terms?.taxExempt });
    const netTotal = t.subtotal;
    const avgDisc  = t.listTotal > 0 ? 1 - netTotal / t.listTotal : 0;
    return { ...t, netTotal, avgDisc, avgDiscPct: avgDisc * 100 };
}

// The totals block's rows (R6) in each block's own shape ({ l, v, bold }) — money to the cent there only.
const moneyRowsOf = (totals, dealDiscount) => quoteMoneyRows(totals, dealDiscount).map(r => ({ l: r.label, v: r.value, bold: !!r.total }));

// The quote's print copy (state §0.246, docs/design/refusal-sweep 7a; Jeff's Q14, Q15): opened only by "Print a copy
// instead" under a PDF not made — a click, so the browser lets the tab open — never on its own. Its lines to the cent,
// as its totals block is (§18b124 rule 2): whole dollars, its rows did not add up to its own Subtotal. Built and opened
// by printWindow.js (state §0.334): every value escaped — a line's Qty the quantity its total was priced at, never the
// stored value, which a save could name as any text — the page holds no script and the window is cut off from the app.
// Null when the browser blocked the window (state §0.363).
// Since §0.442 the lines, columns and words are quoteDocLines' — the PDF's, the email's and the preview's — and it names the
// quote's number and version, its last day and its rep (`rep` the name repOf gives).
const QUOTE_PRINT_STYLE = `body{font-family:system-ui,sans-serif;color:#1c1917;padding:2rem}table{width:100%;border-collapse:collapse;margin-top:1.5rem}th,td{padding:0.5rem 0.75rem;border-bottom:1px solid ${T.border};font-size:0.875rem}th{background:${T.surface2};font-weight:700;text-transform:uppercase;font-size:0.75rem}`;
const DOC_COLUMNS = (showDiscounts) => ['Product', 'Type', 'Qty', ...(showDiscounts ? ['List Price', 'Disc %'] : []), 'Unit Price', 'Total'];
const printQuoteCopy = ({ activeQuote, productTypes, orgIdentity, configuratorOpp, rep }) => {
    const { showDiscounts, lines, totals } = quoteDocLines(activeQuote, { types: productTypes });
    // The print copy's totals block (R6), to the cent; its rows' words escaped as every interpolation is.
    const moneyHtml = quoteMoneyRows(totals, activeQuote.dealDiscount)
        .map(r => r.total ? `<p><strong>${esc(r.label)}: ${esc(r.value)}</strong></p>` : `<p>${esc(r.label)}: ${esc(r.value)}</p>`).join('');
    const headHtml  = DOC_COLUMNS(showDiscounts).map(h => `<th>${esc(h)}</th>`).join('');
    const linesHtml = lines.map(li => {
        const under = [li.unit, li.mark].filter(Boolean).join(' · ');
        const cells = [li.type, li.qty, ...(showDiscounts ? [li.list, li.disc || '—'] : []), li.price, li.total];
        return `<tr><td>${esc(li.name)}${under ? `<br><small>${esc(under)}</small>` : ''}</td>${cells.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`;
    }).join('');
    const factsHtml = [activeQuote.quoteNumber && `Quote ${activeQuote.quoteNumber}`, `Version ${activeQuote.version || 1}`,
        activeQuote.validUntil && `Valid until: ${dayWords(activeQuote.validUntil)}`, rep && `Rep: ${rep}`].filter(Boolean).map(f => esc(f)).join(' · ');
    return openPrint(printPage({
        title: activeQuote.quoteNumber || 'Quote',
        style: QUOTE_PRINT_STYLE,
        body: `${orgIdentity?.name ? `<p style="font-size:0.75rem;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#8a8378;margin:0">${esc(orgIdentity.name)}</p>` : ''}<h1>${esc(activeQuote.name || activeQuote.quoteNumber || 'Quote')}</h1><p>${esc(configuratorOpp?.account || '')}</p><p>${factsHtml}</p><table><thead><tr>${headHtml}</tr></thead><tbody>${linesHtml}</tbody></table>${moneyHtml}${activeQuote.paymentTerms ? `<p>Payment terms: ${esc(activeQuote.paymentTerms)}</p>` : ''}${activeQuote.notes?.trim() ? `<h3 style="font-size:0.75rem;text-transform:uppercase;color:#8a8378;margin-top:1.5rem">Notes</h3><p style="white-space:pre-wrap">${esc(activeQuote.notes.trim())}</p>` : ''}`,
    }));
};

// ─── Status colours ───────────────────────────────────────────
const STATUS_COLORS = {
    'Draft':            { bg: 'rgba(138,131,120,0.12)', fg: '#5a544c', dot: '#8a8378' },
    'Pending Approval': { bg: 'rgba(184,115,51,0.12)',  fg: '#b87333', dot: '#b87333' },
    'Approved':         { bg: 'rgba(77,107,61,0.15)',   fg: '#3a5530', dot: '#4d6b3d' },
    'Sent to Customer': { bg: 'rgba(58,90,122,0.12)',   fg: '#3a5a7a', dot: '#3a5a7a' },
    'Negotiating':      { bg: 'rgba(200,169,120,0.25)', fg: '#7a6a48', dot: '#c8a978' },
    'Accepted':         { bg: 'rgba(77,107,61,0.15)',   fg: '#3a5530', dot: '#4d6b3d' },
    'Rejected / Lost':  { bg: 'rgba(156,58,46,0.12)',   fg: '#9c3a2e', dot: '#9c3a2e' },
    'Superseded':       { bg: 'transparent',            fg: '#8a8378', dot: '#b0a088' },
    'Expired':          { bg: 'rgba(42,38,34,0.08)',    fg: '#8a8378', dot: '#8a8378' },
};

// Approved and still so (state §0.441): an old Draft can hold the approval of lines changed since, and none is good to send on it.
const standsApproved = (q) => (q.status === 'Approved' || (!!q.approvedAt && !['Draft', 'Pending Approval'].includes(q.status || 'Draft')));

const QStatus = ({ status }) => {
    const c = STATUS_COLORS[status] || { bg: 'rgba(138,131,120,0.12)', fg: '#5a544c', dot: '#8a8378' };
    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 7px', borderRadius: 10, fontSize: 9.5, fontWeight: 700, background: c.bg, color: c.fg, whiteSpace: 'nowrap', fontFamily: T.sans }}>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: c.dot }} />{status}
        </span>
    );
};

// ─── Input / label styles ─────────────────────────────────────
const inp = { width: '100%', padding: '0.4rem 0.6rem', border: '1px solid #e5e2db', borderRadius: 6, fontSize: '0.8125rem', fontFamily: 'inherit', background: '#f0ece4', color: '#1c1917', outline: 'none', boxSizing: 'border-box' };
const lbl = { display: 'block', fontSize: '0.6875rem', fontWeight: '600', color: T.inkMid, marginBottom: '0.25rem' };

// ─── Type badge ───────────────────────────────────────────────
const TYPE_COLORS = {
    recurring:  { bg: `${T.info}14`, color: T.info, label: 'Recurring' },
    'one-time': { bg: `${T.warn}18`, color: T.warn, label: 'One-time' },
    one_time:   { bg: `${T.warn}18`, color: T.warn, label: 'One-time' },
    service:    { bg: `${T.info}14`, color: T.info, label: 'Service' },
};
// The org's product & service types (§0.149), from the quote configuration — so a
// badge on a line item deep in the preview names an Admin-defined type without a
// prop chain.
const TypeBadge = ({ type }) => {
    const { productTypes } = useQuoteConfig();
    const c = TYPE_COLORS[type] || { bg: T.surface2, color: T.inkMid, label: productTypeLabel(type, productTypes) };
    return <span style={{ background: c.bg, color: c.color, fontSize: '0.5625rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0.15rem 0.5rem', borderRadius: 999 }}>{c.label}</span>;
};

// ─── Approval gauge ───────────────────────────────────────────
// The org's own bands (§0.157): a mark at each tier's cap, the bar in the colour of
// the tier the discount falls in. It drew 10%, 20% and 30% marks labelled "Rep",
// "Mgr" and "VP" whatever tiers the org had saved.
const ApprovalGauge = ({ discount }) => {
    const { approvalTiers: tiers } = useQuoteConfig();
    const caps = tiers.map(t => Number(t.maxDiscount)).filter(c => c > 0 && c < 1);
    const span = Math.min(1, (caps.length ? Math.max(...caps) : 0.3) + 0.1);
    const pctVal = Math.min(1, discount / span);
    const tier = approvalTierFor(discount * 100, tiers);
    const color = tier?.color || T.inkMid;
    return (
        <div>
            <div style={{ position: 'relative', height: 10, background: T.surface2, borderRadius: 5, overflow: 'hidden' }}>
                {caps.map(c => (
                    <div key={c} title={`${Math.round(c * 100)}% — ${tiers.find(t => Number(t.maxDiscount) === c)?.label || ''}`} style={{ position: 'absolute', left: `${c / span * 100}%`, top: 0, bottom: 0, width: 1, background: 'rgba(0,0,0,0.15)' }} />
                ))}
                <div style={{ width: `${pctVal * 100}%`, height: '100%', background: color, transition: 'width 240ms ease-out' }} />
                <div style={{ position: 'absolute', left: `${pctVal * 100}%`, top: -2, bottom: -2, width: 2, background: T.ink, transform: 'translateX(-1px)' }} />
            </div>
            <div style={{ position: 'relative', height: 12, marginTop: 5, fontSize: 9, color: T.inkMuted, letterSpacing: 0.3, fontFamily: T.sans }}>
                <span style={{ position: 'absolute', left: 0 }}>0%</span>
                {caps.map(c => <span key={c} style={{ position: 'absolute', left: `${c / span * 100}%`, transform: 'translateX(-50%)' }}>{Math.round(c * 100)}%</span>)}
                <span style={{ position: 'absolute', right: 0 }}>{Math.round(span * 100)}%+</span>
            </div>
        </div>
    );
};

// ─── Activity log ─────────────────────────────────────────────
// A quote's history is the RECORD (state §0.156): the server's audit events for this
// quote — who created, saved, submitted, withdrew, sent back, approved, sent and
// accepted it, and when. It used to be invented from the current status: "Submitted
// for approval" whenever the quote was pending, "Accepted" by "Customer", "Applied
// discount" dated at its creation.
const ACTIVITY_META = {
    created:   { color: T.inkMuted, icon: '+' },
    edit:      { color: T.inkMuted, icon: '✎' },
    submitted: { color: T.warn,     icon: '↑' },
    withdrawn: { color: T.inkMuted, icon: '↓' },
    sentback:  { color: T.warn,     icon: '↩' },
    reminded:  { color: T.warn,     icon: '⏱' },
    approved:  { color: T.ok,       icon: '✓' },
    sent:      { color: T.info,     icon: '→' },
    accepted:  { color: T.ok,       icon: '✓' },
    lost:      { color: T.inkMuted, icon: '×' },
    deleted:   { color: T.inkMuted, icon: '×' },
    cleared:   { color: T.warn,     icon: '↩' },
};

const QuoteActivityLog = ({ quote, events, error, more = false }) => {
    const log = historyLines(events);
    return (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ ...eyebrow(T.inkMid), fontSize: 10.5 }}>Activity — v{quote.version || 1}</div>
                {Array.isArray(events) && <span style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>{more ? `the latest ${events.length} shown` : `${log.length} event${log.length === 1 ? '' : 's'}`}</span>}
            </div>
            {error
                ? <div role="alert" style={{ fontSize: 12, color: T.danger, fontFamily: T.sans }}>{error}</div>
                : !Array.isArray(events)
                    ? <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>Reading the record…</div>
                    : log.length === 0
                        ? <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>No recorded activity yet.</div>
                        : (
                            <div style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
                                <div style={{ position: 'absolute', left: 9, top: 6, bottom: 6, width: 1, background: T.border }} />
                                {log.map((e, i) => {
                                    const m = ACTIVITY_META[e.type] || ACTIVITY_META.edit;
                                    return (
                                        <div key={i} style={{ display: 'flex', gap: 12, paddingBottom: i === log.length - 1 ? 0 : 12, position: 'relative' }}>
                                            <div style={{ width: 19, height: 19, borderRadius: 10, background: T.surface, border: `1.5px solid ${m.color}`, color: m.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, flexShrink: 0, zIndex: 1, fontFamily: T.sans }}>{m.icon}</div>
                                            <div style={{ flex: 1, paddingTop: 1 }}>
                                                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                                                    <div style={{ fontSize: 12, color: T.ink, lineHeight: 1.35, fontFamily: T.sans }}>
                                                        <b style={{ fontWeight: 600 }}>{e.actor}</b> <span style={{ color: T.inkMid }}>{e.note}{e.count > 1 ? ` (${e.count} times)` : ''}</span>
                                                    </div>
                                                    <span style={{ fontSize: 10.5, color: T.inkMuted, flexShrink: 0, fontFamily: T.sans }}>{relDate(e.date)}</span>
                                                </div>
                                                {e.detail && <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 2, fontStyle: 'italic', whiteSpace: 'pre-wrap', fontFamily: T.sans }}>“{e.detail}”</div>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )
            }
        </div>
    );
};

// ─── PDF preview ──────────────────────────────────────────────
// `org` is the sending org's identity (src/utils/orgIdentity.js) — what the PDF and the email print too; `rep` the name repOf
// gives (Q89). Its lines and columns are quoteDocLines', the same on every copy: the price after discount, and the list price and
// the percent only where the rep shows discounts on this quote (state §0.442; Jeff, 23 Dec).
const QuotePDFPreview = ({ quote, opp, org, rep }) => {
    const { productTypes } = useQuoteConfig();
    const { showDiscounts, lines, totals } = quoteDocLines(quote, { types: productTypes });
    const columns = DOC_COLUMNS(showDiscounts);
    const orgContact = contactLineOf(org);
    return (
        <div style={{ background: '#fafaf7', padding: '20px 24px 24px', border: `1px solid ${T.border}`, borderRadius: T.r }}>
            <div style={{ background: '#fff', border: `1px solid ${T.border}`, boxShadow: '0 2px 8px rgba(26,22,18,0.06)', padding: '40px 44px', fontFamily: 'Georgia,"Times New Roman",serif', color: '#2a2622', minHeight: 600 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: 18, borderBottom: '2px solid #2a2622', marginBottom: 24 }}>
                    <div>
                        {org?.name && <div style={{ fontFamily: T.sans, fontSize: 11, fontWeight: 700, letterSpacing: 2, color: T.goldInk, marginBottom: 4, textTransform: 'uppercase' }}>{org.name}</div>}
                        {(org?.addressLines?.length > 0 || orgContact) && (
                            <div style={{ fontFamily: T.sans, fontSize: 10.5, color: T.inkMid, lineHeight: 1.55 }}>
                                {[...(org.addressLines || []), orgContact].filter(Boolean).map((l, i) => <div key={i}>{l}</div>)}
                            </div>
                        )}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                        <div style={{ fontFamily: T.sans, fontSize: 11, fontWeight: 700, letterSpacing: 0.5, color: T.inkMuted }}>QUOTE</div>
                        <div style={{ fontFamily: 'ui-monospace,Menlo,monospace', fontSize: 13, fontWeight: 600, color: '#2a2622', marginTop: 2 }}>{quote.quoteNumber || quote.id}</div>
                        <div style={{ fontFamily: T.sans, fontSize: 10.5, color: T.inkMuted, marginTop: 4 }}>Version {quote.version || 1}</div>
                        <div style={{ fontFamily: T.sans, fontSize: 10.5, color: T.inkMuted, marginTop: 2 }}>Valid until: {dayWords(quote.validUntil) || '—'}</div>
                        <div style={{ fontFamily: T.sans, fontSize: 10.5, color: T.inkMuted, marginTop: 2 }}>Rep: {rep || '—'}</div>
                    </div>
                </div>
                <div style={{ marginBottom: 24 }}>
                    <div style={{ fontFamily: T.sans, fontSize: 9.5, fontWeight: 700, letterSpacing: 1, color: T.inkMuted, textTransform: 'uppercase', marginBottom: 6 }}>Bill to</div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: '#2a2622' }}>{opp?.account || '—'}</div>
                    {quote.billingContact && <div style={{ fontFamily: T.sans, fontSize: 12, color: T.inkMid, marginTop: 2 }}>{quote.billingContact}</div>}
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 20, fontFamily: T.sans }}>
                    <thead>
                        <tr style={{ borderBottom: '1.5px solid #2a2622' }}>
                            {columns.map((h, i) => (
                                <th key={i} style={{ padding: '6px 8px 8px', fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, color: T.inkMuted, textAlign: i >= 2 ? 'right' : 'left' }}>{h}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {lines.length === 0 && (
                            <tr>
                                <td colSpan={columns.length} style={{ padding: '22px 8px', textAlign: 'center', fontSize: 12.5,
                                    fontStyle: 'italic', color: T.inkMuted }}>
                                    No products on this quote yet — add them in the builder before sending.
                                </td>
                            </tr>
                        )}
                        {lines.map((li, i) => (
                            <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                                <td style={{ padding: '8px', fontSize: 12.5, color: '#2a2622', fontWeight: 500 }}>
                                    {li.name}
                                    {(li.unit || li.mark) && <div style={{ fontSize: 10.5, fontWeight: 400, color: T.inkMuted, marginTop: 2 }}>{[li.unit, li.mark].filter(Boolean).join(' · ')}</div>}
                                </td>
                                <td style={{ padding: '8px', fontSize: 11.5, color: T.inkMid }}>{li.type}</td>
                                <td style={{ padding: '8px', fontSize: 12.5, textAlign: 'right', color: T.inkMid }}>{li.qty}</td>
                                {showDiscounts && <td style={{ padding: '8px', fontSize: 12.5, textAlign: 'right', color: T.inkMid }}>{li.list}</td>}
                                {showDiscounts && <td style={{ padding: '8px', fontSize: 12.5, textAlign: 'right', color: T.inkMid }}>{li.disc || '—'}</td>}
                                <td style={{ padding: '8px', fontSize: 12.5, textAlign: 'right', fontFamily: T.sans }}>{li.price}</td>
                                <td style={{ padding: '8px', fontSize: 13, textAlign: 'right', fontFamily: T.sans, fontWeight: 600, color: '#2a2622' }}>{li.total}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 24 }}>
                    <div style={{ width: 280 }}>
                        {/* The totals block (R6): to the cent — Subtotal, the deal discount, the tax or "Tax exempt", Total. */}
                        {moneyRowsOf(totals, quote.dealDiscount).map(r => (
                            <div key={r.l} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: r.bold ? '1.5px solid #2a2622' : undefined, marginTop: r.bold ? 4 : 0 }}>
                                <span style={{ fontFamily: T.sans, fontSize: r.bold ? 13 : 11.5, fontWeight: r.bold ? 700 : 400, color: '#2a2622' }}>{r.l}</span>
                                <span style={{ fontFamily: T.sans, fontSize: r.bold ? 14 : 11.5, fontWeight: r.bold ? 700 : 400, color: '#2a2622' }}>{r.v}</span>
                            </div>
                        ))}
                    </div>
                </div>
                {quote.paymentTerms && <div style={{ fontFamily: T.sans, fontSize: 11, color: T.inkMid, marginBottom: quote.notes?.trim() ? 10 : 20 }}>Payment terms: {quote.paymentTerms}</div>}
                {/* The builder's notes reach the customer the way the PDF already carries them (Jeff, 16 Sep: the preview left them out). */}
                {quote.notes?.trim() && (
                    <div style={{ fontFamily: T.sans, marginBottom: 20 }}>
                        <div style={{ fontSize: 10, color: T.inkMuted, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 4 }}>Notes</div>
                        <div style={{ fontSize: 11.5, color: '#2a2622', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{quote.notes.trim()}</div>
                    </div>
                )}
            </div>
        </div>
    );
};

// ─── Show discounts ───────────────────────────────────────────
// The rep's choice for this one quote (state §0.442; Jeff, 23 Dec: "allow a rep to choose to show the discount or not"): off, the
// customer reads the price after discount alone; on, the list price and the percent beside it, line by line. Drawn from the quote
// as stored. Off for a standing reason, it says the reason.
const ShowDiscounts = ({ quote, canEdit, saving, typed, onChange }) => {
    const status = quote.status || 'Draft';
    const locked = quoteIsLocked(status);
    const why = !canEdit ? null : locked ? `This quote is ${status} — use “+ New version” to change what it shows.` : typed ? 'Save or cancel your changes in the builder first.' : null;
    const off = !canEdit || locked || typed || saving;
    return (
        <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.surface, cursor: off ? 'not-allowed' : 'pointer', opacity: off ? 0.6 : 1, padding: '4px 0', fontFamily: T.sans }}>
                <input type="checkbox" checked={quote.showDiscounts === true} disabled={off} onChange={e => onChange(e.target.checked)} style={{ cursor: off ? 'not-allowed' : 'pointer' }} />
                Show discounts to the customer
            </label>
            {why && <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', lineHeight: 1.45, fontFamily: T.sans }}>{why}</div>}
        </div>
    );
};

// ─── Template picker modal ────────────────────────────────────
// The org's saved templates that can START a quote (usableQuoteTemplates —
// state §0.142), or ONE placeholder saying where templates come from. This
// modal drew four invented cards ("SMB Starter" … with made-up win rates) and
// the parent ignored the pick; Jeff: "It looks to me like all the templates
// are fake place holders … remove the fake ones and just add a place holder".
const TemplatePickerModal = ({ opp, templates, onPick, onClose }) => {
    const [selected, setSelected] = useState(null);
    // Escape closes it as × and Cancel do (state §0.230) — a choice, not typed work.
    useLocalLayer(true, { onClose });

    return (
        <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(26,22,18,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }} onClick={onClose}>
            <div onClick={e => e.stopPropagation()} style={{ background: T.surface, borderRadius: 6, width: 820, boxShadow: '0 30px 80px rgba(26,22,18,0.35)', display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
                <div style={{ padding: '18px 24px 14px', borderBottom: `1px solid ${T.border}` }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                        <div>
                            <div style={{ ...eyebrow(T.inkMuted), marginBottom: 4 }}>Start quote · {opp?.account}</div>
                            <div style={{ fontSize: 20, fontFamily: T.serif, fontStyle: 'italic', fontWeight: 300, color: T.ink }}>Pick a template to begin</div>
                            <div style={{ fontSize: 12, color: T.inkMid, marginTop: 2, fontFamily: T.sans }}>{opp?.opportunityName || opp?.account} · {fmt(opp?.arr)} target</div>
                        </div>
                        <button onClick={onClose} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: T.inkMid, fontSize: 18 }}>×</button>
                    </div>
                </div>
                <div style={{ padding: 20, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, overflowY: 'auto' }}>
                    {templates.length === 0 && (
                        <div style={{ gridColumn: '1 / -1', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r + 1, padding: '14px 16px', fontSize: 12, color: T.inkMid, lineHeight: 1.5, fontFamily: T.sans }}>
                            {NO_TEMPLATES_NOTE}
                        </div>
                    )}
                    {templates.map(t => {
                        const isSel = selected === t.id;
                        return (
                            <div key={t.id} onClick={() => setSelected(t.id)} style={{ background: T.surface, border: `1.5px solid ${isSel ? T.ink : T.border}`, borderRadius: T.r + 1, padding: 16, cursor: 'pointer', position: 'relative', transition: 'border-color 120ms' }}>
                                {isSel && <div style={{ position: 'absolute', top: 12, right: 12, width: 18, height: 18, borderRadius: 9, background: T.ink, color: T.surface, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700 }}>✓</div>}
                                <div style={{ fontSize: 14, fontWeight: 600, color: T.ink, marginBottom: 4, fontFamily: T.sans }}>
                                    {t.name}
                                    {t.isDefault && <span style={{ marginLeft: 6, fontSize: 9.5, fontWeight: 700, color: T.inkMid, background: T.surface2, border: `1px solid ${T.border}`, padding: '1px 6px', borderRadius: 10 }}>Default</span>}
                                </div>
                                <div style={{ fontSize: 11.5, color: T.inkMid, lineHeight: 1.45, marginBottom: 12, fontFamily: T.sans }}>{t.desc}</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 12, paddingBottom: 12, borderBottom: `1px solid ${T.border}` }}>
                                    {t.products.slice(0, 4).map(p => (
                                        <div key={p.id} style={{ fontSize: 11, color: T.inkMid, display: 'flex', alignItems: 'center', gap: 6, fontFamily: T.sans }}>
                                            <span style={{ width: 4, height: 4, borderRadius: 2, background: T.inkMuted }} />{p.name}{Number(p.quantity) !== 1 ? ` × ${p.quantity}` : ''}
                                        </div>
                                    ))}
                                    {t.products.length > 4 && <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>… and {t.products.length - 4} more</div>}
                                    {t.missing > 0 && <div style={{ fontSize: 11, color: T.warn, fontFamily: T.sans }}>{t.missing === 1 ? '1 product is' : `${t.missing} products are`} no longer in the price book</div>}
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>
                                    <span style={{ color: T.inkMid, fontWeight: 600 }}>{t.productIds.length} line item{t.productIds.length === 1 ? '' : 's'}</span>
                                </div>
                            </div>
                        );
                    })}
                    <div onClick={() => setSelected('blank')} style={{ background: 'transparent', border: `1.5px dashed ${selected === 'blank' ? T.ink : T.border}`, borderRadius: T.r + 1, padding: 16, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 140, color: T.inkMid, gridColumn: '1 / -1' }}>
                        <div style={{ fontSize: 24, marginBottom: 6 }}>+</div>
                        <div style={{ fontSize: 13, fontWeight: 500, fontFamily: T.sans }}>Start from scratch</div>
                        <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 2, fontFamily: T.sans }}>Blank quote, add line items manually</div>
                    </div>
                </div>
                <div style={{ padding: '14px 20px', borderTop: `1px solid ${T.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>You can edit anything after the quote is created.</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={onClose} style={{ background: 'transparent', color: T.inkMid, border: `1px solid ${T.border}`, padding: '8px 14px', fontSize: 12.5, fontWeight: 500, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>Cancel</button>
                        <button onClick={() => selected && onPick(selected === 'blank' ? 'blank' : templates.find(t => t.id === selected))} disabled={!selected} style={{ background: selected ? T.ink : T.surface2, color: selected ? T.surface : T.inkMuted, border: 'none', padding: '8px 16px', fontSize: 12.5, fontWeight: 600, borderRadius: T.r, cursor: selected ? 'pointer' : 'not-allowed', fontFamily: T.sans }}>
                            Create quote →
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

// ─── Quote column — side-by-side comparator ───────────────────
const QuoteColumn = ({ quote, otherQuote, label, readOnly, editable, products, onEdit, busy }) => {
    const { approvalTiers, approverNames } = useQuoteConfig();
    // Each version's own terms (§0.241): its deal discount, rate and exempt switch. The headline stays pre-tax. The price book
    // only names a line and gives its SKU here (§0.442).
    const totals = calcLineTotals(quote.lineItems || [], [], quote);
    const { lines, listTotal, netTotal, totalValue, avgDisc } = totals;
    const otherResult = otherQuote ? calcLineTotals(otherQuote.lineItems || [], [], otherQuote) : null;
    const otherIds    = new Set((otherQuote?.lineItems || []).map(li => li.productId));
    const myIds       = new Set((quote.lineItems || []).map(li => li.productId));
    // The tier as the server decides it (quoteRules.js) — the chip agrees with a save.
    const tier        = approvalTierFor(quoteDiscountPct(quote.lineItems, quote.dealDiscount), approvalTiers);

    return (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, display: 'flex', flexDirection: 'column', opacity: readOnly ? 0.85 : 1 }}>
            {/* Column header */}
            <div style={{ padding: '12px 16px', borderBottom: `1px solid ${T.border}`, background: readOnly ? T.surface2 : T.surface }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ ...eyebrow(T.inkMid), fontSize: 10.5 }}>{label} · v{quote.version || 1}</span>
                        <QStatus status={quote.status} />
                        {editable && (() => {
                            const color = tierNeedsApproval(tier) ? tier.color : T.ok;
                            const labelText = tierNeedsApproval(tier) ? `Needs ${tier.label}` : 'Within rep authority';
                            return (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 7px', borderRadius: 10, fontSize: 9.5, fontWeight: 700, background: `${color}18`, color, border: `1px solid ${color}40`, fontFamily: T.sans }}>
                                    {tierNeedsApproval(tier) ? '⚠' : '✓'} {labelText}
                                </span>
                            );
                        })()}
                    </div>
                    <span style={{ fontSize: 10, color: T.inkMuted, fontFamily: 'ui-monospace,Menlo,monospace' }}>{quote.quoteNumber}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 }}>
                    <div>
                        <div style={{ fontSize: 20, fontWeight: 600, color: T.ink, letterSpacing: -0.5, fontFamily: T.sans }}>{fmt(totalValue)}</div>
                        <div style={{ fontSize: 11, color: T.inkMid, fontFamily: T.sans }}>{quote.paymentTerms || 'No payment terms'}</div>
                    </div>
                    {otherResult && (
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 11, fontWeight: 600, color: totalValue > otherResult.totalValue ? T.ok : totalValue < otherResult.totalValue ? T.danger : T.inkMuted, fontFamily: T.sans }}>
                                {totalValue > otherResult.totalValue ? '▲' : totalValue < otherResult.totalValue ? '▼' : '–'} {fmt(Math.abs(totalValue - otherResult.totalValue))}
                            </div>
                            <div style={{ fontSize: 10, color: T.inkMuted, fontFamily: T.sans }}>vs prev</div>
                        </div>
                    )}
                </div>
                {/* The sand of Send to customer, not a hairline on the card's own colour — the bar "disappears" otherwise (Jeff, 16 Sep). */}
                {editable && !readOnly && onEdit && (
                    <button onClick={onEdit} style={{ marginTop: 10, width: '100%', background: T.gold, border: `1px solid ${T.goldInk}`, borderRadius: T.r, padding: 8, fontSize: 12, fontWeight: 600, color: T.ink, cursor: busy ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: busy ? 0.6 : 1 }} disabled={busy}>
                        Edit in builder →
                    </button>
                )}
            </div>

            {/* Line items with diff */}
            <div style={{ padding: 4 }}>
                {/* Without this, a quote with no products renders an empty void that
                    looks identical to one whose items failed to load. */}
                {lines.length === 0 && !(otherQuote?.lineItems || []).length && (
                    <div style={{ padding: '18px 12px', textAlign: 'center', fontSize: 11.5, fontStyle: 'italic',
                        color: T.inkMuted, fontFamily: T.sans }}>
                        No products on this quote yet.
                    </div>
                )}
                {lines.map((li, i) => {
                    const otherLi   = (otherQuote?.lineItems || []).find(oli => oli.productId === li.productId);
                    const isNew     = otherQuote && !otherIds.has(li.productId);
                    const discChg   = otherLi && (Number(otherLi.discountPct) || 0) !== (Number(li.discountPct) || 0);
                    // Each version's Qty as it was priced (state §0.334), never as stored.
                    const qtyChg    = otherLi && pricedQuantity(otherLi.quantity) !== li.pricedQty;
                    // A line switched taxable or not between versions is a change too (§0.241).
                    const taxChg    = otherLi && lineTaxable(otherLi) !== li.taxable;
                    const changed   = discChg || qtyChg || taxChg;
                    const p         = (products || []).find(p => p.id === li.productId) || {};
                    return (
                        <div key={li.productId + i} style={{ padding: '8px 12px', display: 'grid', gridTemplateColumns: '1fr 48px 52px 76px', gap: 6, alignItems: 'center', fontSize: 11.5, fontFamily: T.sans, background: isNew ? 'rgba(77,107,61,0.08)' : changed ? 'rgba(200,185,154,0.15)' : 'transparent', borderLeft: isNew ? `2px solid ${T.ok}` : changed ? `2px solid ${T.gold}` : '2px solid transparent', marginBottom: 2 }}>
                            <div>
                                <div style={{ color: T.ink, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 5 }}>
                                    {li.productName || p.name}
                                    {isNew && <span style={{ fontSize: 8.5, fontWeight: 700, color: T.ok, background: `${T.ok}20`, padding: '1px 4px', borderRadius: 999 }}>ADDED</span>}
                                    {untaxedMark(totals, li) && <span style={{ fontSize: 8.5, fontWeight: 700, color: T.inkMid, background: T.surface2, padding: '1px 4px', borderRadius: 999 }}>NOT TAXED</span>}
                                </div>
                                <div style={{ fontSize: 9.5, color: T.inkMuted, fontFamily: 'ui-monospace,Menlo,monospace' }}>{p.sku || ''}</div>
                            </div>
                            <div style={{ textAlign: 'center', color: T.inkMid }}>
                                {li.pricedQty}
                                {qtyChg && <div style={{ fontSize: 9, color: T.inkMuted, textDecoration: 'line-through' }}>{pricedQuantity(otherLi.quantity)}</div>}
                            </div>
                            <div style={{ textAlign: 'center', color: (Number(li.discountPct) || 0) > 10 ? T.warn : T.inkMid, fontWeight: 500 }}>
                                {(Number(li.discountPct) || 0) > 0 ? `-${Number(li.discountPct)}%` : '—'}
                                {discChg && <div style={{ fontSize: 9, color: T.inkMuted, textDecoration: 'line-through' }}>{Number(otherLi.discountPct) || 0}%</div>}
                            </div>
                            <div style={{ textAlign: 'right', color: T.ink, fontWeight: 600, fontFamily: T.sans }}>{fmt(li.lineTotal)}</div>
                        </div>
                    );
                })}
                {/* Removed items */}
                {otherQuote && (otherQuote.lineItems || []).filter(oli => !myIds.has(oli.productId)).map((oli, i) => {
                    const p = (products || []).find(p => p.id === oli.productId) || {};
                    return (
                        <div key={'rm' + i} style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: 0.5, textDecoration: 'line-through', fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                            <span>{oli.productName || p.name}</span><span>removed</span>
                        </div>
                    );
                })}
            </div>

            {/* Footer totals */}
            <div style={{ padding: '12px 16px', borderTop: `1px solid ${T.border}`, background: T.surface2, fontSize: 11.5, fontFamily: T.sans }}>
                {/* The totals block (R6): to the cent — Subtotal, the deal discount, the tax or "Tax exempt", Total. */}
                {[
                    { label: 'List total',              value: fmtMoney(listTotal),                muted: true },
                    { label: `Line discount (${Math.round(avgDisc * 100)}%)`, value: fmtMoney(-(listTotal - netTotal)), color: T.warn },
                    ...moneyRowsOf(totals, quote.dealDiscount).map(r => ({ label: r.l, value: r.v, bold: r.bold })),
                ].map(r => (
                    <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: r.bold ? 12.5 : 11.5, fontWeight: r.bold ? 600 : 400, color: r.color || (r.bold ? T.ink : T.inkMid) }}>
                        <span>{r.label}</span>
                        <span style={{ fontFamily: T.sans }}>{r.value}</span>
                    </div>
                ))}
                <div style={{ marginTop: 8, padding: '6px 8px', background: `${tier.color}12`, border: `1px solid ${tier.color}40`, borderRadius: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: tier.color }} />
                    <span style={{ fontSize: 10.5, color: tier.color, fontWeight: 600, fontFamily: T.sans }}>{tier.label}</span>
                    {tierNeedsApproval(tier) && <span style={{ fontSize: 10.5, color: T.inkMid, marginLeft: 'auto', fontFamily: T.sans }}>{approverWordsOf(tier, approverNames)}</span>}
                </div>
            </div>
        </div>
    );
};

// Whether a line's price is the rep's to type, and the book's price where a line the quote holds is not at it (state §0.441). A
// product this list lacks — one not active, for a rep — is the server's to judge: its price is drawn, or typed where the line says so
// or the quote as opened (`held`) has none for it: "enter one" stood over a line with no box (state §0.442).
const productOfLine = (item, products) => (products || []).find(p => p.id === item.productId) || null;
const noPrice = (li) => li.listPrice == null || String(li.listPrice).trim() === '';
const repPrices = (item, products, held) => {
    const p = productOfLine(item, products);
    return p ? !bookPriced(p) : item.customPrice === true || (held || []).some(li => li.productId === item.productId && noPrice(li));
};
const otherBookPrice = (item, products) => {
    const p = productOfLine(item, products), book = bookPriced(p) ? Number(p.listPrice) || Number(p.price) : null;
    return book === null || fmtMoney(book) === fmtMoney(item.listPrice) ? null : book;
};

// ─── Inline line item editor — opens when "Edit in builder" is clicked ────────
// `onClose` shuts it at once, as a landed save does; `onAskClose` is its ✕ and Cancel, which ask over typed work; `onDirty`
// tells the tab whether there is any (state §0.441).
const LineItemEditor = ({ quote, products, onSave, onClose, saving, onAskClose, onDirty }) => {
    // The quote as this editor opened on it (state §0.280): the stamp its Save names; and the form as it opened — what
    // the Save is measured against. Its terms are the quote's as stored, none too: the editor showed "Net 30 · Annual" over a quote
    // that says something else (state §0.442).
    const [opened] = useState(quote);
    const [openedForm] = useState(() => ({ lineItems: (quote.lineItems || []).map(({ _key, ...li }) => li), paymentTerms: quote.paymentTerms || '',
        validUntil: quote.validUntil || '', notes: quote.notes || '', taxRate: taxRateFromInput(taxRateInputOf(quote.taxRate)).rate, taxExempt: quote.taxExempt === true }));
    const [typedLines,    setLineItems]     = useState(() => (quote.lineItems || []).map((li, i) => ({ ...li, _key: li._key || (Date.now() + i) })));
    const [catalogSearch, setCatalogSearch] = useState('');
    const [paymentTerms,  setPaymentTerms]  = useState(quote.paymentTerms || '');
    const [validUntil,    setValidUntil]    = useState(quote.validUntil || '');
    const [notes,         setNotes]         = useState(quote.notes || '');
    // The quote's own tax (state §0.241): its rate — filled from the org's default when the quote was made, changed
    // here — and its "Tax exempt" switch. Stored on the quote; the server works the tax out from them on every save.
    const [taxRateInput,  setTaxRateInput]  = useState(() => taxRateInputOf(quote.taxRate));
    const [taxExempt,     setTaxExempt]     = useState(quote.taxExempt === true);
    const [error,         setError]         = useState(null);
    const { approvalTiers } = useQuoteConfig();

    // The lines as a Save sends them (state §0.441): one the quote does not hold takes the book's price, unit and type as the
    // book stands now — the price book read again under an open editor moves it, never the quote's own lines.
    const lineItems = pricedLines(typedLines, products, opened.lineItems);
    // The rate as typed; one the rules refuse shows the stored rate's tax until it is fixed (a save says why).
    const typedRate = taxRateFromInput(taxRateInput);
    const totals = calcLineTotals(lineItems, products || [], { dealDiscount: quote.dealDiscount, taxRate: typedRate.error ? quote.taxRate : typedRate.rate, taxExempt });
    const { lines, listTotal, netTotal } = totals;
    // The discount and its tier as the server reads them (quoteRules.js, §0.155).
    const discPct = quoteDiscountPct(lineItems, quote.dealDiscount);
    const tier = approvalTierFor(discPct, approvalTiers);

    // Catalog — grouped by category, filtered
    const catalogGroups = useMemo(() => {
        const groups = {};
        const active = (products || []).filter(p => p.active !== false).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        rankMatches(active, catalogSearch, p => p.name, p => [p.category, p.sku])
            .forEach(p => {
                const cat = p.category || 'Other';
                if (!groups[cat]) groups[cat] = [];
                groups[cat].push(p);
            });
        return groups;
    }, [products, catalogSearch]);

    const addProduct = (prod) => {
        if (lineItems.some(li => li.productId === prod.id)) return; // already added
        const normType = (prod.productType || prod.type || '').replace('_', '-');
        setLineItems(prev => [...prev, {
            _key:        Date.now() + Math.random(),
            productId:   prod.id,
            productName: prod.name,
            productType: normType,
            unit:        prod.unit || 'flat',
            listPrice:   openingPrice(prod),
            quantity:    1,
            discountPct: 0,
            customPrice: prod.customPrice === true,
            // The product's Taxable (Q2) — none is taxable; switched per line below.
            taxable:     productTaxable(prod),
        }]);
    };

    const updateLine = (key, field, val) => {
        setLineItems(prev => prev.map(li => li._key === key ? { ...li, [field]: val } : li));
    };

    const removeLine = (key) => setLineItems(prev => prev.filter(li => li._key !== key));

    // The form as a Save would send it, and whether it holds typed work: what differs from the quote as it opened, or a tax
    // rate typed that no save would take.
    const form = { lineItems: lineItems.map(({ _key, ...li }) => li), paymentTerms, validUntil, notes, taxRate: typedRate.rate, taxExempt };
    const changed = quoteTermChanges({ ...opened, ...openedForm }, { ...opened, ...form });
    // A held line with no price takes the book's the moment the editor opens (state §0.442): a Save sends it, but nobody typed it.
    const openedLines = pricedLines(openedForm.lineItems, products, opened.lineItems);
    const typed = quoteTermChanges({ ...opened, ...openedForm, lineItems: openedLines }, { ...opened, ...form });
    const dirty = typed.length > 0 || (!!typedRate.error && taxRateInput !== taxRateInputOf(opened.taxRate));
    useEffect(() => { onDirty('editor', dirty); return () => onDirty('editor', false); }, [dirty, onDirty]);

    const handleSave = async () => {
        setError(null);
        // Asked in the server's order (state §0.441), so the first thing said here is what a save would hear.
        // A line discount outside 0-100 (state §0.242, Q4 — Jeff, 10 Nov: "Refuse, name the line"): said here
        // in the server's own words naming the line, the typed value kept to fix, nothing sent. A line the quote holds
        // as stored is never asked again — the server's rule, one function.
        const lineRefusal = lineDiscountRefusal(lineItems, quote.lineItems);
        if (lineRefusal) { setError(lineRefusal); return; }
        // A line's quantity likewise (state §0.334; Jeff, 6 Dec: "Show priced qty + refuse"): a number above 0, to two
        // places, up to 999,999.99 — a cleared box (0) said here, never sent; a held one never asked again.
        const quantityRefusal = lineQuantityRefusal(lineItems, quote.lineItems);
        if (quantityRefusal) { setError(quantityRefusal); return; }
        // One line a product, the price the book's, and money the job it may become can hold (state §0.441; Jeff, Q87 A).
        const money = lineMoneyRefusal({ ...form, dealDiscount: opened.dealDiscount }, [opened]);
        const priceRefusal = repeatedProductRefusal(lineItems, [opened.lineItems]) || linePriceRefusal(lineItems, products, opened.lineItems)
            || (money?.field === 'lineItems' ? money.words : null);
        if (priceRefusal) { setError(priceRefusal); return; }
        // A rate the rules refuse is said here, never sent: the server would refuse it (§0.241).
        if (typedRate.error) { setError(typedRate.error); return; }
        if (money) { setError(money.words); return; }   // the deal discount's own
        // Only what changed from the quote as it opened, with the stamp it was loaded with (state §0.280; Jeff, 21 Nov:
        // "Refuse if changed") — never its copy of the rest, nor its status: a quote changed since is refused as stale,
        // the editor kept open with what was typed ("Keep editor open"). Nothing changed sends nothing.
        if (!changed.length) { onClose(); return; }
        const payload = { id: opened.id, ...Object.fromEntries(changed.map(k => [k, form[k]])), ifStamp: opened.stamp };
        try { await onSave(payload, opened); onClose(); }
        catch (err) { setError(failureWords(err)); }
    };

    return (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            {/* Editor header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderBottom: `1px solid ${T.border}`, background: T.ink }}>
                <div style={{ width: 3, height: 22, background: T.gold, borderRadius: 2 }} />
                <div style={{ fontSize: 13, fontWeight: 600, color: T.surface, fontFamily: T.sans }}>
                    Line items — {quote.name || quote.quoteNumber}
                </div>
                <div style={{ flex: 1 }} />
                {tierNeedsApproval(tier) && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: T.warn, background: `${T.warn}25`, border: `1px solid ${T.warn}50`, padding: '2px 8px', borderRadius: 10, fontFamily: T.sans }}>
                        ⚠ {tier.label} — {discountShown(discPct)}% discount
                    </span>
                )}
                <button onClick={() => onAskClose()} style={{ background: 'rgba(255,255,255,0.12)', border: 'none', color: T.surface, borderRadius: T.r, padding: '5px 10px', fontSize: 12, cursor: 'pointer', fontFamily: T.sans }}>✕ Close</button>
            </div>

            <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
                {/* LEFT: Product catalog */}
                <div style={{ width: 240, flexShrink: 0, background: '#1c1917', display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
                    <div style={{ padding: '10px 12px', borderBottom: '1px solid rgba(245,241,235,0.1)' }}>
                        <div style={{ fontSize: '0.625rem', fontWeight: 700, color: T.gold, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>Price Book</div>
                        <input
                            value={catalogSearch}
                            onChange={e => setCatalogSearch(e.target.value)}
                            placeholder="Search products…"
                            style={{ width: '100%', padding: '5px 8px', background: 'rgba(245,241,235,0.08)', border: '1px solid rgba(245,241,235,0.12)', borderRadius: T.r, color: '#f5f1eb', fontSize: 12, fontFamily: T.sans, outline: 'none', boxSizing: 'border-box' }}
                        />
                    </div>
                    <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
                        {Object.keys(catalogGroups).length === 0 && (
                            <div style={{ padding: '1rem', fontSize: 12, color: T.inkMuted, textAlign: 'center', fontFamily: T.sans }}>
                                {!(products || []).some(p => p.active !== false) ? 'No products in the price book yet.' : 'No products match.'}
                            </div>
                        )}
                        {Object.entries(catalogGroups).map(([cat, prods]) => (
                            <div key={cat}>
                                <div style={{ padding: '6px 12px 3px', fontSize: '0.5625rem', fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.1em', fontFamily: T.sans }}>{cat}</div>
                                {prods.map(prod => {
                                    const alreadyAdded = lineItems.some(li => li.productId === prod.id);
                                    return (
                                        <div key={prod.id}
                                            style={{ padding: '6px 12px', cursor: alreadyAdded ? 'default' : 'pointer', opacity: alreadyAdded ? 0.45 : 1, transition: 'background 80ms' }}
                                            onMouseEnter={e => { if (!alreadyAdded) e.currentTarget.style.background = 'rgba(245,241,235,0.06)'; }}
                                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                    <div style={{ fontSize: 12, fontWeight: 600, color: '#f5f1eb', lineHeight: 1.3, fontFamily: T.sans }}>{prod.name}</div>
                                                    <div style={{ fontSize: 10.5, color: T.inkMuted, marginTop: 1, fontFamily: T.sans }}>
                                                        {prod.customPrice ? 'Custom price' : ('$' + Number(prod.listPrice || prod.price || 0).toLocaleString() + (prod.unit === 'month' ? '/mo' : prod.unit === 'year' ? '/yr' : ''))}
                                                    </div>
                                                </div>
                                                {!alreadyAdded && (
                                                    <button onClick={() => addProduct(prod)}
                                                        style={{ background: 'rgba(245,241,235,0.12)', border: '1px solid rgba(245,241,235,0.15)', color: '#f5f1eb', borderRadius: T.r, padding: '2px 7px', fontSize: '0.625rem', fontWeight: 700, cursor: 'pointer', fontFamily: T.sans, flexShrink: 0 }}>
                                                        + Add
                                                    </button>
                                                )}
                                                {alreadyAdded && <span style={{ fontSize: '0.5625rem', color: T.inkMuted, fontFamily: T.sans }}>Added</span>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                </div>

                {/* RIGHT: Line items + meta */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto', padding: '12px 16px', gap: 12 }}>
                    {/* Meta row */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr 1.4fr 96px 104px', gap: 10 }}>
                        <div>
                            <label style={lbl}>Payment Terms</label>
                            <select value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)} style={inp}>
                                <option value="">None</option>
                                {PAYMENT_TERMS.map(t => <option key={t} value={t}>{t}</option>)}
                                {paymentTerms && !PAYMENT_TERMS.includes(paymentTerms) && <option value={paymentTerms} disabled>{paymentTerms} (not in your payment terms)</option>}
                            </select>
                        </div>
                        <div>
                            <label style={lbl}>Valid Until</label>
                            <input type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} style={inp} />
                        </div>
                        <div>
                            <label style={lbl}>Notes</label>
                            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Add notes…" style={inp} />
                        </div>
                        {/* The quote's tax (§0.241): its rate, from the org's default (Settings → Quotes), and its switch. */}
                        <div>
                            <label htmlFor="quote-tax-rate" style={lbl}>Tax rate %</label>
                            {/* A text box, not type="number": a number box hands the code '' for words it cannot read ("8,25"), which would save as no tax without a word. */}
                            <input id="quote-tax-rate" type="text" inputMode="decimal" autoComplete="off" value={taxRateInput}
                                onChange={e => setTaxRateInput(e.target.value)} placeholder="None"
                                style={{ ...inp, textAlign: 'right', borderColor: typedRate.error ? T.warn : undefined }} />
                        </div>
                        <div>
                            <span style={lbl}>Tax exempt</span>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 6, height: 30, fontSize: 12, color: T.ink, cursor: 'pointer', fontFamily: T.sans }}>
                                <input type="checkbox" checked={taxExempt} onChange={e => setTaxExempt(e.target.checked)} style={{ cursor: 'pointer' }} />
                                No tax
                            </label>
                        </div>
                    </div>

                    {/* Line items table */}
                    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                        {/* Column headers */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 72px 88px 72px 72px 56px 28px', gap: 8, padding: '7px 12px', background: T.surface2, borderBottom: `1px solid ${T.border}` }}>
                            {['Product', 'Type', 'Unit Price', 'Qty', 'Disc %', 'Taxable', ''].map((h, i) => (
                                <div key={i} style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, textAlign: i === 5 ? 'center' : i >= 2 ? 'right' : 'left', fontFamily: T.sans }}>{h}</div>
                            ))}
                        </div>
                        {lines.length === 0 ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: T.inkMuted, fontSize: 12.5, fontStyle: 'italic', fontFamily: T.sans }}>
                                ← Add products from the price book on the left
                            </div>
                        ) : (
                            lines.map((item) => (
                                <div key={item._key} style={{ display: 'grid', gridTemplateColumns: '1.8fr 72px 88px 72px 72px 56px 28px', gap: 8, padding: '8px 12px', alignItems: 'center', borderBottom: `1px solid ${T.border}` }}>
                                    <div>
                                        <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{item.productName}</div>
                                        {item.customPrice && <div style={{ fontSize: 10.5, color: T.info, fontFamily: T.sans }}>Custom price — enter below</div>}
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <TypeBadge type={item.productType} />
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        {/* The rep types a price only where the book sets none; a held one that is not the book's now says so. */}
                                        {repPrices(item, products, opened.lineItems) ? (
                                        <input type="number" min="0" value={item.listPrice ?? ''} aria-label={`Unit price — ${item.productName || 'this line'}`}
                                            onChange={e => updateLine(item._key, 'listPrice', e.target.value === '' ? '' : Number(e.target.value))}
                                            style={{ ...inp, width: '100%', textAlign: 'right', padding: '3px 6px', borderColor: item.customPrice ? T.info : undefined, boxShadow: item.customPrice ? '0 0 0 2px rgba(124,58,237,0.1)' : undefined }}
                                            placeholder="Enter $"
                                        />
                                        ) : <div style={{ fontSize: 12.5, color: T.ink, fontFamily: T.sans }}>{fmtMoney(item.listPrice)}</div>}
                                        {otherBookPrice(item, products) !== null && <div style={{ fontSize: 10, color: T.inkMuted, fontFamily: T.sans }}>Price book: {fmtMoney(otherBookPrice(item, products))}</div>}
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <input type="number" min="1" value={item.quantity}
                                            onChange={e => updateLine(item._key, 'quantity', Number(e.target.value))}
                                            style={{ ...inp, width: '100%', textAlign: 'right', padding: '3px 6px' }}
                                        />
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <input type="number" min="0" max="100" value={item.discountPct}
                                            onChange={e => updateLine(item._key, 'discountPct', Number(e.target.value))}
                                            style={{ ...inp, width: '100%', textAlign: 'right', padding: '3px 6px', borderColor: Number(item.discountPct) >= 10 ? T.warn : undefined }}
                                        />
                                    </div>
                                    {/* The line's Taxable (§0.241) — copied from its product when added; a line with none is taxable. */}
                                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                                        <input type="checkbox" checked={item.taxable} aria-label={`Taxable — ${item.productName || 'this line'}`}
                                            onChange={e => updateLine(item._key, 'taxable', e.target.checked)} style={{ cursor: 'pointer' }} />
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                                        <button onClick={() => removeLine(item._key)} style={{ background: 'none', border: 'none', color: T.danger, cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: 0 }}>✕</button>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>

                    {/* Totals + actions */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 20, alignItems: 'flex-start' }}>
                        {/* Totals */}
                        <div style={{ width: 280, background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                            {/* The totals block (R6): to the cent — the lines at list and their discount, then Subtotal,
                                the deal discount, the tax at the rate typed above (or "Tax exempt"), Total. */}
                            {[
                                { l: 'List total',                             v: fmtMoney(listTotal),               muted: true },
                                { l: `Line discount (${Math.round(totals.avgDiscPct)}%)`, v: fmtMoney(-(listTotal - netTotal)), color: totals.avgDiscPct > 0 ? T.warn : T.inkMuted },
                                ...moneyRowsOf(totals, quote.dealDiscount),
                            ].map(r => (
                                <div key={r.l} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 12px', borderBottom: r.bold ? 'none' : `1px solid ${T.border}`, background: r.bold ? T.surface2 : 'transparent' }}>
                                    <span style={{ fontSize: r.bold ? 13 : 11.5, fontWeight: r.bold ? 700 : 400, color: r.color || (r.muted ? T.inkMid : T.ink), fontFamily: T.sans }}>{r.l}</span>
                                    <span style={{ fontSize: r.bold ? 15 : 12, fontWeight: r.bold ? 800 : 600, color: r.color || (r.bold ? T.ink : T.inkMid), fontFamily: T.sans }}>{r.v}</span>
                                </div>
                            ))}
                        </div>
                        {/* Action buttons */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 140 }}>
                            {error && <div style={{ fontSize: 11.5, color: T.danger, fontFamily: T.sans }}>{error}</div>}
                            <button onClick={handleSave} disabled={saving}
                                style={{ background: T.ink, color: T.surface, border: 'none', borderRadius: T.r, padding: '9px 16px', fontSize: 13, fontWeight: 600, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: saving ? 0.6 : 1 }}>
                                {saving ? 'Saving…' : 'Save quote'}
                            </button>
                            <button onClick={() => onAskClose()}
                                style={{ background: 'transparent', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '7px 16px', fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: T.sans }}>
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
// The approver's send-back (state §0.156): a note for the rep is required — the quote
// goes back to her as a Draft, as it is, and she makes the change. Module scope, as
// every sub-component here: one defined inside its parent remounts on each render and
// its textarea loses focus. `tone` follows the card it sits on.
const SendBackForm = ({ onSend, onCancel, saving, tone = 'light' }) => {
    const [note, setNote] = useState('');
    const text = note.trim();
    const ready = !!text && text.length <= SEND_BACK_NOTE_MAX;
    const dark = tone === 'dark';
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={SEND_BACK_NOTE_MAX} autoFocus
                aria-label="What the rep should change"
                placeholder="What should the rep change? For example: bring the discount under 20%."
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: 12.5, lineHeight: 1.45, fontFamily: T.sans, color: T.ink, background: T.surface, border: `1px solid ${dark ? 'rgba(255,255,255,0.25)' : T.border}`, borderRadius: T.r, resize: 'vertical', outline: 'none' }} />
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button onClick={onCancel} disabled={saving}
                    style={{ background: 'transparent', color: dark ? T.surface : T.inkMid, border: `1px solid ${dark ? 'rgba(255,255,255,0.2)' : T.border}`, borderRadius: T.r, padding: '6px 12px', fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: T.sans }}>
                    Cancel
                </button>
                <button onClick={() => { if (ready) onSend(text); }} disabled={!ready || saving}
                    style={{ background: dark ? T.gold : T.ink, color: dark ? T.ink : T.surface, border: 'none', borderRadius: T.r, padding: '6px 14px', fontSize: 12, fontWeight: 600, cursor: !ready || saving ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: !ready || saving ? 0.6 : 1 }}>
                    {saving ? 'Sending…' : 'Send back to rep'}
                </button>
            </div>
        </div>
    );
};

const ConfiguratorPanel = ({ quote, onSubmitApproval, onSendToCustomer, onPreviewPDF, saving,
    onAccept, dispatchEnabled, job, jobLoading, jobBusy, jobError, jobUnread, onCreateJob, onOpenJob, canEdit, userRole, tiers,
    onApprove, onSendBack, onWithdraw, sentBackBy, userId }) => {
    const { approverNames } = useQuoteConfig();
    // The quote's discount, its tier and what it may do next, by the rules the
    // server applies (quoteRules.js, §0.155) — so a button is never refused.
    const discPct = quoteDiscountPct(quote.lineItems, quote.dealDiscount);
    const tier = approvalTierFor(discPct, tiers);
    const needsApproval = tierNeedsApproval(tier);
    const status = quote.status || 'Draft';
    // A real move the rule allows — not "Submit" on a quote already submitted, nor
    // "Send" on one already sent (quoteMoveAllowed).
    const canSend   = !!canEdit && quoteMoveAllowed({ from: status, to: 'Sent to Customer', role: userRole, needsApproval });
    const canSubmit = !!canEdit && needsApproval && quoteMoveAllowed({ from: status, to: 'Pending Approval', role: userRole, needsApproval });
    // A line with no price yet, or no products at all: the server refuses the move (state §0.442; Jeff: "Stop both"), so its button
    // is off and says why. An accept of a quote the customer already holds is never asked.
    const unpriced = unpricedRefusal(quote.lineItems);
    const acceptHeld = movesForward(status, 'Accepted') ? unpriced : null;
    // An approval stamped before §0.155 holds a Clerk id, not a name — not shown.
    const approver  = quote.approvedBy && !/^user_/.test(quote.approvedBy) ? quote.approvedBy : null;
    // A quote waiting for approval (§0.156): an approver decides it here — approve, or
    // send it back with a note; anyone else waits, and its writer may withdraw it.
    // Who decides is the tier's approver or backup, or an Admin (§0.157) — the rule
    // the server applies (mayDecideQuote); anyone else reads who it waits for.
    const decides   = status === 'Pending Approval' && !!canEdit && mayDecideQuote({ tier, role: userRole, userId }) && !!onApprove && !!onSendBack;
    const [sendingBack, setSendingBack] = useState(false);
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '14px 16px' }}>
                <div style={{ ...eyebrow(T.inkMid), fontSize: 10.5, marginBottom: 10 }}>Approval threshold</div>
                <ApprovalGauge discount={discPct / 100} />
                <div style={{ fontSize: 11.5, color: T.inkMid, lineHeight: 1.45, marginTop: 10, fontFamily: T.sans }}>
                    <b style={{ color: T.ink }}>{discountShown(discPct)}% discount.</b>{' '}
                    {!needsApproval
                        ? <>Within your discretion — no approval needed.</>
                        : standsApproved(quote)
                            ? <><b style={{ color: tier.color }}>{tier.label}</b> — approved{approver ? <> by {approver}</> : null}.</>
                            : <>Needs approval before it is sent.</>}
                </div>
            </div>

            {(quote.status === 'Sent to Customer' || quote.status === 'Negotiating' || quote.status === 'Accepted') && (
                <div style={{ background: 'rgba(77,107,61,0.08)', border: `1px solid rgba(77,107,61,0.25)`, borderRadius: T.r, padding: '10px 14px' }}>
                    <div style={{ fontSize: 11, color: T.ok, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 4, fontFamily: T.sans }}>• Customer signal</div>
                    <div style={{ fontSize: 11.5, color: T.inkMid, lineHeight: 1.4, fontFamily: T.sans }}>
                        {/* "Send to customer" marks the status; nothing is emailed yet (§0.155). */}
                        Marked as sent to the customer.{quote.status === 'Accepted' ? ' Customer has accepted.' : ' Awaiting response.'}
                    </div>
                </div>
            )}

            {/* The customer's decision (state §0.149): a sent or approved quote is marked
                accepted here — the server stamps acceptedAt and pushes the value to the deal. */}
            {quoteCanBeAccepted(quote) && onAccept && (
                <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '12px 16px' }}>
                    <div style={{ ...eyebrow(T.inkMid), fontSize: 10.5, marginBottom: 8 }}>Customer decision</div>
                    <button onClick={onAccept} disabled={saving || !!acceptHeld} style={{ width: '100%', background: T.surface2, color: T.ink, border: `1px solid ${T.borderStrong}`, padding: '8px 12px', fontSize: 12, fontWeight: 600, borderRadius: T.r, cursor: saving || acceptHeld ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: acceptHeld ? 0.6 : 1 }}>
                        Customer accepted this quote →
                    </button>
                    {acceptHeld && <div style={{ marginTop: 6, fontSize: 11.5, color: T.warn, lineHeight: 1.45, fontFamily: T.sans }}>{acceptHeld}</div>}
                </div>
            )}

            {/* Quote → job (state §0.149). An accepted quote becomes ONE dispatch job,
                made server-side with the quote's lines; once it exists the card names it. */}
            {quoteCanBecomeJob(quote) && (
                <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '12px 16px' }}>
                    <div style={{ ...eyebrow(T.inkMid), fontSize: 10.5, marginBottom: 8 }}>Dispatch job</div>
                    {!dispatchEnabled ? (
                        <div style={{ fontSize: 11.5, color: T.inkMid, lineHeight: 1.45, fontFamily: T.sans }}>
                            Dispatch is off for this workspace. An Admin turns it on under Settings → Features &amp; AI; an accepted quote then becomes a job from here.
                        </div>
                    ) : jobLoading ? (
                        <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>Looking for a job…</div>
                    ) : job ? (
                        <div style={{ fontSize: 11.5, color: T.inkMid, lineHeight: 1.55, fontFamily: T.sans }}>
                            <div><span style={{ fontFamily: T.mono, color: T.ink }}>{job.jobNumber}</span> · {jobStatusLabel(job.status || 'unscheduled')}{job.scheduledDate ? ` · ${job.scheduledDate}` : ''}</div>
                            <div>{job.invoice
                                ? <>Invoice <span style={{ fontFamily: T.mono, color: T.ink }}>{job.invoice.invoiceNumber}</span> · {invoiceStatusLabel(job.invoice.status)} · {fmtMoney(job.invoice.total)}</>
                                : 'No invoice yet — it is raised from the job under Dispatch → Jobs.'}</div>
                            {onOpenJob && (
                                <button onClick={onOpenJob} style={{ marginTop: 8, width: '100%', background: T.surface2, color: T.ink, border: `1px solid ${T.borderStrong}`, padding: '7px 12px', fontSize: 12, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>Open job →</button>
                            )}
                        </div>
                    ) : jobUnread ? null : onCreateJob ? (
                        <button onClick={onCreateJob} disabled={jobBusy} style={{ width: '100%', background: T.ink, color: T.surface, border: 'none', padding: '8px 12px', fontSize: 12, fontWeight: 600, borderRadius: T.r, cursor: jobBusy ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: jobBusy ? 0.6 : 1 }}>
                            {jobBusy ? 'Creating job…' : 'Create dispatch job →'}
                        </button>
                    ) : (
                        <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>No job yet — whoever runs Dispatch creates it from here.</div>
                    )}
                    {jobError && <div role="alert" style={{ marginTop: 6, fontSize: 11.5, color: T.danger, fontFamily: T.sans }}>{jobError}</div>}
                </div>
            )}

            {/* Sent back (§0.156): the approver's note — on the draft the rep changes,
                and on its resubmission, until it is approved. */}
            {quote.approvalNote && (status === 'Draft' || status === 'Pending Approval') && (
                <div style={{ background: `${T.warn}12`, border: `1px solid ${T.warn}40`, borderRadius: T.r, padding: '10px 14px' }}>
                    <div style={{ fontSize: 11, color: T.warn, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 4, fontFamily: T.sans }}>
                        {status === 'Pending Approval' ? 'Sent back before' : 'Sent back'}{sentBackBy ? ` by ${sentBackBy}` : ''}
                    </div>
                    <div style={{ fontSize: 12, color: T.ink, lineHeight: 1.45, whiteSpace: 'pre-wrap', fontFamily: T.sans }}>{quote.approvalNote}</div>
                    {status === 'Draft' && canEdit && <div style={{ fontSize: 11, color: T.inkMid, marginTop: 6, fontFamily: T.sans }}>Change the quote, then submit it again.</div>}
                </div>
            )}

            <div style={{ background: T.ink, borderRadius: T.r, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {/* The next step the rules allow (quoteRules.js, §0.155): send a quote
                    that is approved or within the rep's discretion, submit one that needs
                    approval, wait on one that is pending. An accepted, sent or closed
                    quote offers none — "+ New version" changes it. A pending one an
                    approver decides here — approve, or send it back with a note — and
                    its writer may withdraw (§0.156). */}
                {(canSend || canSubmit) && (
                    <button onClick={canSend ? onSendToCustomer : onSubmitApproval} disabled={saving || !!unpriced} style={{ background: T.gold, color: T.ink, border: 'none', padding: '10px 14px', fontSize: 13, fontWeight: 600, borderRadius: T.r, cursor: saving || unpriced ? 'not-allowed' : 'pointer', fontFamily: T.sans, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: saving || unpriced ? 0.6 : 1 }}>
                        {saving ? 'Saving…' : canSend ? 'Send to customer' : 'Submit for Approval'} →
                    </button>
                )}
                {status === 'Pending Approval' && (decides ? (
                    sendingBack
                        ? <SendBackForm tone="dark" saving={saving} onCancel={() => setSendingBack(false)}
                            onSend={async (note) => { if (await onSendBack(quote, note)) setSendingBack(false); }} />
                        : (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                                <button onClick={() => setSendingBack(true)} disabled={saving} style={{ background: 'transparent', color: T.surface, border: `1px solid rgba(255,255,255,0.3)`, padding: '10px 12px', fontSize: 12.5, fontWeight: 600, borderRadius: T.r, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: T.sans }}>Send back…</button>
                                <button onClick={() => onApprove(quote)} disabled={saving || !!unpriced} style={{ background: T.ok, color: '#fff', border: 'none', padding: '10px 12px', fontSize: 12.5, fontWeight: 600, borderRadius: T.r, cursor: saving || unpriced ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: saving || unpriced ? 0.6 : 1 }}>{saving ? 'Saving…' : 'Approve'}</button>
                            </div>
                        )
                ) : (
                    <>
                        <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12, textAlign: 'center', padding: '6px 0 0', fontFamily: T.sans }}>Waiting for Approval.</div>
                        <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11, textAlign: 'center', padding: '0 0 6px', fontFamily: T.sans }}>Approver: {approverWordsOf(tier, approverNames)}</div>
                        {canEdit && onWithdraw && (
                            <button onClick={() => onWithdraw(quote)} disabled={saving} style={{ background: 'transparent', color: T.surface, border: `1px solid rgba(255,255,255,0.2)`, padding: '7px 10px', fontSize: 11.5, fontWeight: 500, borderRadius: T.r, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: T.sans }}>Withdraw to make changes</button>
                        )}
                    </>
                ))}
                {unpriced && (canSend || canSubmit || decides) && <div style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11.5, lineHeight: 1.45, fontFamily: T.sans }}>{unpriced}</div>}
                {canEdit && quoteIsLocked(status) && (
                    <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 11.5, lineHeight: 1.45, padding: '4px 0', fontFamily: T.sans }}>
                        {status === 'Accepted' ? 'Accepted — this quote is final.' : `${status} — its lines and terms are final.`} Use “+ New version” to change it.
                    </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6 }}>
                    <button onClick={onPreviewPDF} style={{ background: 'transparent', color: T.surface, border: `1px solid rgba(255,255,255,0.2)`, padding: '7px 10px', fontSize: 11.5, fontWeight: 500, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>Preview PDF</button>
                </div>
            </div>
        </div>
    );
};

// ─── Catalog tab (Price Book with intelligence) ───────────────
// Inline bar cell for the grouped catalog table
const BarCell = ({ value, max, color }) => {
    if (value === null || value === undefined) return <span style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>—</span>;
    const p2 = Math.min(1, max > 0 ? value / max : 0);
    return (
        <div>
            <div style={{ fontSize: 11, fontWeight: 500, color: T.ink, marginBottom: 3, fontFamily: T.sans }}>{Math.round(value * 100)}%</div>
            <div style={{ height: 3, background: T.border, borderRadius: 1, overflow: 'hidden' }}>
                <div style={{ width: `${p2 * 100}%`, height: '100%', background: color }} />
            </div>
        </div>
    );
};

function calcProductIntelligence(products, quotes, opportunities) {
    const total = (quotes || []).length;
    const map   = {};
    (products || []).forEach(p => {
        const containing = (quotes || []).filter(q => (q.lineItems || []).some(li => li.productId === p.id));
        const discs = [];
        (quotes || []).forEach(q => { (q.lineItems || []).filter(li => li.productId === p.id).forEach(li => discs.push(Number(li.discountPct) || 0)); });
        const avgDiscount = discs.length > 0 ? discs.reduce((a, b) => a + b, 0) / discs.length : 0;
        const wins = containing.filter(q => { const opp = (opportunities || []).find(o => o.id === q.opportunityId); return opp?.stage === 'Closed Won'; });
        const oppArrs = containing.map(q => { const opp = (opportunities || []).find(o => o.id === q.opportunityId); return parseFloat(opp?.arr) || 0; }).filter(v => v > 0);
        const avgDealSize = oppArrs.length > 0 ? oppArrs.reduce((a, b) => a + b, 0) / oppArrs.length : 0;
        map[p.id] = { attachRate: total > 0 ? containing.length / total : 0, avgDiscount: avgDiscount / 100, winRate: containing.length > 0 ? wins.length / containing.length : 0, avgDealSize, quoteCount: containing.length };
    });
    return map;
}

function CatalogTab({ products, settings, userRole, quotes, opportunities, onSave, onDirty }) {
    const isAdmin   = userRole === 'Admin';
    const pbCfg     = settings?.priceBookConfig || {};
    const unitOpts  = pbCfg.units      || ['flat', 'month', 'year', 'user', 'hour', 'day'];
    // Product & service types are the Admin's (Settings → Quoting → Product &
    // service types), never a fixed list (§0.149); the value is the type id.
    const typeOpts  = cleanProductTypes(settings?.productTypes);
    const catOpts   = [...new Set([...(pbCfg.categories || ['Platform', 'Add-ons', 'Services', 'Hardware']), ...(products || []).map(p => p.category).filter(Boolean)])].sort();

    const [editing,   setEditing]   = useState(null);
    const [form,      setForm]      = useState({});
    const [openedForm, setOpenedForm] = useState({});   // as it opened: what is typed over it is work the tab's leave guard asks about (state §0.441)
    const [openedProduct, setOpenedProduct] = useState(null);   // the product it opened on: what a save's changes are measured against (state §0.442)
    const [saving,    setSaving]    = useState(false);
    const [error,     setError]     = useState(null);
    const [search,    setSearch]    = useState('');
    const [filterCat, setFilterCat] = useState('');
    const [sortBy,    setSortBy]    = useState('name');

    // Taxable (state §0.241, Q2): on for a new product; a product saved before tax (none) reads taxable.
    const EMPTY = { name: '', category: '', productType: typeOpts[0]?.id || 'recurring', listPrice: '', unit: unitOpts[0] || 'flat', description: '', active: true, customPrice: false, taxable: true };

    const intelligence = useMemo(() => calcProductIntelligence(products, quotes, opportunities), [products, quotes, opportunities]);
    const activeP   = (products || []).filter(p => p.active !== false);
    const topAttach = [...activeP].sort((a, b) => (intelligence[b.id]?.attachRate || 0) - (intelligence[a.id]?.attachRate || 0))[0];
    const mostDisc  = [...activeP].filter(p => (intelligence[p.id]?.quoteCount || 0) > 0).sort((a, b) => (intelligence[b.id]?.avgDiscount || 0) - (intelligence[a.id]?.avgDiscount || 0))[0];
    const bestWin   = [...activeP].filter(p => (intelligence[p.id]?.quoteCount || 0) > 0).sort((a, b) => (intelligence[b.id]?.winRate || 0) - (intelligence[a.id]?.winRate || 0))[0];

    const sorted   = useMemo(() => {
        let list = [...(products || [])];
        if (search.trim()) list = list.filter(p => (p.name || '').toLowerCase().includes(search.toLowerCase()) || (p.category || '').toLowerCase().includes(search.toLowerCase()) || (p.sku || '').toLowerCase().includes(search.toLowerCase()));
        if (filterCat) list = list.filter(p => p.category === filterCat);
        list.sort((a, b) => {
            // One not active after every active one, whatever the order (state §0.442): the server hands them to an Admin alone.
            const retired = (a.active === false) - (b.active === false);
            if (retired) return retired;
            if (sortBy === 'attach')   return (intelligence[b.id]?.attachRate  || 0) - (intelligence[a.id]?.attachRate  || 0);
            if (sortBy === 'discount') return (intelligence[b.id]?.avgDiscount || 0) - (intelligence[a.id]?.avgDiscount || 0);
            if (sortBy === 'winrate')  return (intelligence[b.id]?.winRate     || 0) - (intelligence[a.id]?.winRate     || 0);
            if (sortBy === 'price')    return (Number(b.listPrice || b.price) || 0) - (Number(a.listPrice || a.price) || 0);
            return (a.name || '').localeCompare(b.name || '');
        });
        return list;
    }, [products, search, filterCat, sortBy, intelligence]);
    const filtered = sorted;

    // A new product's id is the form's, one per opening (state §0.261, Part 6): a press after an answer that proved
    // nothing sends the same id, and the hook reads the server's "already in use" as the earlier press landed.
    const newProductId = useRef(null);
    const openNew  = () => { newProductId.current = 'prod_' + crypto.randomUUID(); setForm(EMPTY); setOpenedForm(EMPTY); setOpenedProduct(null); setEditing('new'); setError(null); };
    // The form's first type and unit, shown for a product that holds none (productChanges.js productForm).
    const formDefaults = { typeId: typeOpts[0]?.id || 'recurring', unit: unitOpts[0] || 'flat' };
    const openEdit = (p) => { const f = productForm(p, formDefaults); setForm(f); setOpenedForm(f); setOpenedProduct(p); setEditing(p.id); setError(null); };
    const cancel   = () => { setEditing(null); setError(null); };
    const dirty    = !!editing && JSON.stringify(form) !== JSON.stringify(openedForm);
    // Cancel, another product and a new one ask over what is typed (state §0.441), and do nothing while a save is out: its
    // landing shut whichever product was open by then.
    const askClose = useCloseRequest({ onClose: cancel, dirty: () => dirty, busy: () => saving });
    const askForm  = (go) => (editing ? askClose(go) : go());
    useEffect(() => { onDirty('product', dirty); return () => onDirty('product', false); }, [dirty, onDirty]);

    // A save sends only what changed (state §0.242, productChanges.js): a new product the whole form, an edit the
    // fields that differ from the product the form opened on — an edit that changed nothing sends nothing. A refused save keeps
    // the form open and says why (the server's words) until it is saved or cancelled. Measured against the list as it is now
    // (until §0.442), a price another member changed under the open form went back to the old one with any save of it.
    const handleSave = async () => {
        if (!form.name.trim()) { setError('Product name is required.'); return; }
        if (!form.customPrice && (form.listPrice === '' || isNaN(Number(form.listPrice)))) { setError('A valid list price is required.'); return; }
        const stored = editing === 'new' ? null : (products || []).find(p => p.id === editing) || null;
        if (editing !== 'new' && !stored) { setError('This product is no longer in the Price Book — cancel and reload.'); return; }
        const changes = productChanges(stored && openedProduct, form, formDefaults);
        if (stored && !Object.keys(changes).length) { cancel(); return; }
        setSaving(true);
        try {
            await onSave(stored ? { ...changes, id: stored.id } : { ...changes, id: newProductId.current }, stored);
            cancel();
        } catch (err) { setError(failureWords(err)); }
        finally { setSaving(false); }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {/* Insight cards */}
            {(quotes || []).length > 0 && (topAttach || mostDisc || bestWin) && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '0.625rem' }}>
                    {[
                        { label: 'Highest attach rate',     product: topAttach, metric: 'attachRate',  sub: 'of all quotes include this',       accent: T.info },
                        { label: 'Most-discounted product', product: mostDisc,  metric: 'avgDiscount', sub: 'avg discount — review list price?', accent: T.warn },
                        { label: 'Boosts win rate',         product: bestWin,   metric: 'winRate',     sub: 'win rate when included',           accent: T.ok },
                    ].filter(c => c.product).map(card => {
                        const intel = intelligence[card.product?.id] || {};
                        const val   = intel[card.metric] || 0;
                        return (
                            <div key={card.label} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '0.875rem 1rem', position: 'relative', overflow: 'hidden' }}>
                                <span style={{ position: 'absolute', top: 0, left: 0, bottom: 0, width: 3, background: card.accent }} />
                                <div style={{ fontSize: '0.5625rem', fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '0.375rem', fontFamily: T.sans }}>{card.label}</div>
                                <div style={{ fontSize: '0.875rem', fontWeight: 600, color: T.ink, marginBottom: '0.25rem', lineHeight: 1.3, fontFamily: T.sans }}>{card.product.name}</div>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                                    <span style={{ fontSize: '1.375rem', fontWeight: 700, color: card.accent, letterSpacing: '-0.02em', lineHeight: 1, fontFamily: T.sans }}>{Math.round(val * 100)}%</span>
                                    <span style={{ fontSize: '0.6875rem', color: T.inkMuted, fontFamily: T.sans }}>{card.sub}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Toolbar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                {/* Search */}
                <div style={{ position: 'relative', minWidth: 220, maxWidth: 300 }}>
                    <span style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: T.inkMuted, fontSize: 12, pointerEvents: 'none' }}>🔍</span>
                    <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products, SKUs, categories…"
                        style={{ width: '100%', paddingLeft: '1.875rem', paddingRight: search ? '1.75rem' : '0.6rem', paddingTop: '0.375rem', paddingBottom: '0.375rem', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: '0.8125rem', fontFamily: T.sans, background: T.bg, color: T.ink, outline: 'none', boxSizing: 'border-box' }} />
                    {search && <button onClick={() => setSearch('')} style={{ position: 'absolute', right: '0.5rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: '0.875rem', lineHeight: 1, padding: 0 }}>×</button>}
                </div>
                {/* Category filter */}
                <select value={filterCat} onChange={e => setFilterCat(e.target.value)}
                    style={{ padding: '0.375rem 0.6rem', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: '0.8125rem', fontFamily: T.sans, background: T.bg, color: T.ink, outline: 'none', cursor: 'pointer' }}>
                    <option value="">All categories</option>
                    {catOpts.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                {/* Sort by */}
                <select value={sortBy} onChange={e => setSortBy(e.target.value)}
                    style={{ padding: '0.375rem 0.6rem', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: '0.8125rem', fontFamily: T.sans, background: T.bg, color: T.ink, outline: 'none', cursor: 'pointer' }}>
                    <option value="name">Sort by: Name</option>
                    <option value="attach">Sort by: Attach rate</option>
                    <option value="discount">Sort by: Avg discount</option>
                    <option value="winrate">Sort by: Win rate</option>
                    <option value="price">Sort by: Price</option>
                </select>
                <div style={{ flex: 1 }} />
                {/* Add product — primary button */}
                {isAdmin && (
                    <button onClick={() => askForm(openNew)} disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '0.375rem 0.75rem', background: T.ink, border: 'none', borderRadius: T.r, fontSize: '0.8125rem', fontWeight: 600, color: T.surface, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap', opacity: saving ? 0.6 : 1 }}>
                        + Add product
                    </button>
                )}
            </div>

            {/* Edit form */}
            {isAdmin && editing && (
                <div className="table-container">
                    <div style={{ overflowX: 'auto', padding: '1.25rem' }}>
                    <Held saving={saving}>
                    <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: T.ink, marginBottom: '1rem', fontFamily: T.sans }}>{editing === 'new' ? 'New Product' : 'Edit Product'}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
                        <div><label style={lbl}>Product Name</label><input maxLength={COLUMN_MAX['products.name']} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={inp} placeholder="e.g. Enterprise Platform" /></div>
                        <div><label style={lbl}>Category</label><select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} style={inp}><option value="">— Select —</option>{catOpts.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
                        <div><label style={lbl}>Type</label><select value={form.productType} onChange={e => setForm(f => ({ ...f, productType: e.target.value }))} style={inp}>{typeOpts.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}{!typeOpts.some(t => t.id === form.productType) && form.productType && <option value={form.productType} disabled>{form.productType} (removed type)</option>}</select></div>
                        <div><label style={lbl}>Price ($)</label>{form.customPrice ? <div style={{ ...inp, color: T.inkMuted, fontStyle: 'italic', display: 'flex', alignItems: 'center', fontSize: '0.75rem' }}>Rep enters on quote</div> : <input type="number" min="0" value={form.listPrice} onChange={e => setForm(f => ({ ...f, listPrice: e.target.value }))} style={inp} placeholder="0" />}</div>
                        <div><label style={lbl}>Unit</label><select value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} style={inp}>{unitOpts.map(u => <option key={u} value={u}>{u}</option>)}</select></div>
                    </div>
                    <div style={{ marginBottom: '0.75rem' }}><label style={lbl}>Description</label><input value={form.description || ''} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} style={inp} placeholder="Brief description" /></div>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', background: T.bg, border: '1px solid #e5e2db', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '0.75rem' }}>
                        <input type="checkbox" id="pb-custom" checked={!!form.customPrice} onChange={e => setForm(f => ({ ...f, customPrice: e.target.checked, listPrice: e.target.checked ? '' : f.listPrice }))} style={{ marginTop: 2, cursor: 'pointer' }} />
                        <label htmlFor="pb-custom" style={{ cursor: 'pointer' }}><div style={{ fontSize: '0.8125rem', fontWeight: 600, color: T.ink, fontFamily: T.sans }}>Custom / Variable Price</div><div style={{ fontSize: '0.75rem', color: T.inkMuted, marginTop: 2, fontFamily: T.sans }}>Rep enters price directly on the quote.</div></label>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                        <input type="checkbox" id="prod-active" checked={form.active !== false} onChange={e => setForm(f => ({ ...f, active: e.target.checked }))} />
                        <label htmlFor="prod-active" style={{ fontSize: '0.8125rem', color: T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>Active (visible in quote builder)</label>
                    </div>
                    {/* Taxable (§0.241): copied onto a quote's line when the product is added; the rep can switch the line. */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                        <input type="checkbox" id="prod-taxable" checked={form.taxable !== false} onChange={e => setForm(f => ({ ...f, taxable: e.target.checked }))} />
                        <label htmlFor="prod-taxable" style={{ fontSize: '0.8125rem', color: T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>Taxable (sales tax applies on a quote)</label>
                    </div>
                    {error && <div style={{ color: T.danger, fontSize: '0.8125rem', marginBottom: '0.5rem', fontFamily: T.sans }}>{error}</div>}
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button onClick={() => askClose()} disabled={saving} style={{ background: '#e8e3da', color: T.inkMuted, border: '1px solid #ddd8cf', borderRadius: 8, padding: '0.4rem 1rem', fontSize: '0.75rem', fontWeight: 500, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: T.sans }}>Cancel</button>
                        <button onClick={handleSave} disabled={saving} style={{ background: T.ink, color: T.surface, border: 'none', borderRadius: 8, padding: '0.4rem 1rem', fontSize: '0.75rem', fontWeight: 500, cursor: 'pointer', fontFamily: T.sans, opacity: saving ? 0.6 : 1 }}>{saving ? 'Saving…' : 'Save Product'}</button>
                    </div>
                    </Held>
                    </div>
                </div>
            )}

            {/* Products table — grouped by category */}
            {filtered.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: T.inkMuted, fontSize: '0.875rem', fontStyle: 'italic', fontFamily: T.sans }}>
                    {!(products || []).length
                        ? (isAdmin ? 'No products yet. Click "+ Add product" to build your price book.' : 'Contact your admin to add products.')
                        : search.trim() ? <>No products match <strong>"{search}"</strong>{filterCat ? ` in ${filterCat}` : ''}.</> : `No products in ${filterCat}.`}
                </div>
            ) : (() => {
                // Group filtered products by category, preserving category order
                const catOrder = [...new Set((products || []).map(p => p.category || 'Other'))];
                const activeIn = (cat) => groups[cat].filter(p => p.active !== false).length;
                const groups = {};
                filtered.forEach(p => {
                    const cat = p.category || 'Other';
                    if (!groups[cat]) groups[cat] = [];
                    groups[cat].push(p);
                });
                const colHeader = (label, right) => (
                    <div style={{ fontSize: '0.5625rem', fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.08em', textAlign: right ? 'right' : 'left', fontFamily: T.sans }}>{label}</div>
                );
                return catOrder.filter(cat => groups[cat]).map(cat => (
                    <div key={cat} style={{ marginBottom: 16 }}>
                        {/* Category header */}
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '0 2px 8px' }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{cat}</div>
                            <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{activeIn(cat)} product{activeIn(cat) !== 1 ? 's' : ''}{activeIn(cat) < groups[cat].length ? ` · ${groups[cat].length - activeIn(cat)} inactive` : ''}</div>
                        </div>
                        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                            {/* Column headers */}
                            <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 90px 90px 90px 90px 50px', padding: '7px 14px', gap: 10, background: T.surface2, borderBottom: `1px solid ${T.border}`, alignItems: 'center' }}>
                                {colHeader('SKU')}
                                {colHeader('Name')}
                                {colHeader('List price')}
                                {colHeader('Attach')}
                                {colHeader('Avg disc')}
                                {colHeader('Win rate')}
                                <div style={{ textAlign: 'right', fontSize: '0.5625rem', fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.08em', fontFamily: T.sans }}>Edit</div>
                            </div>
                            {/* Product rows */}
                            {groups[cat].map((prod, i) => {
                                const intel = intelligence[prod.id] || {};
                                const discColor = (intel.avgDiscount || 0) > 0.12 ? T.warn : (intel.avgDiscount || 0) > 0.08 ? T.inkMid : T.ok;
                                // Greyed on its cells, never the row: its Edit is how it comes back (state §0.442).
                                const inactive  = prod.active === false;
                                const dim       = inactive ? { opacity: 0.45 } : null;
                                const hasData   = intel.quoteCount > 0;
                                const isLast    = i === groups[cat].length - 1;
                                const normType  = (prod.productType || prod.type || '').replace('_', '-');
                                const typeLabel = normType === 'recurring' ? 'Recurring' : normType === 'one-time' ? 'One-time' : normType === 'service' ? 'Service' : normType || '';
                                const unitLabel = prod.unit === 'month' ? '/mo' : prod.unit === 'year' ? '/yr' : prod.unit === 'user' ? '/user' : prod.unit ? `/${prod.unit}` : '';
                                return (
                                    <div key={prod.id}
                                        style={{ display: 'grid', gridTemplateColumns: '90px 1fr 90px 90px 90px 90px 50px', padding: '10px 14px', gap: 10, alignItems: 'center', borderBottom: isLast ? 'none' : `1px solid ${T.border}`, background: 'transparent', transition: 'background 80ms' }}
                                        onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                        {/* SKU */}
                                        <div style={{ fontFamily: 'ui-monospace,Menlo,monospace', fontSize: 11, color: T.inkMid, ...dim }}>{prod.sku || '—'}</div>
                                        {/* Name + type subtitle */}
                                        <div style={{ ...dim }}>
                                            <div style={{ fontSize: 12, fontWeight: 500, color: T.ink, fontFamily: T.sans, display: 'flex', alignItems: 'center', gap: 6 }}>
                                                {prod.name}
                                                {inactive && <span style={{ fontSize: 8.5, fontWeight: 700, color: T.inkMid, border: `1px solid ${T.border}`, padding: '0 4px', borderRadius: 2, textTransform: 'uppercase' }}>Inactive</span>}
                                                {prod.customPrice && <span style={{ fontSize: 8.5, fontWeight: 700, color: T.info, background: `${T.info}14`, padding: '1px 4px', borderRadius: 2, textTransform: 'uppercase' }}>Custom</span>}
                                                {!productTaxable(prod) && <span style={{ fontSize: 8.5, fontWeight: 700, color: T.inkMid, border: `1px solid ${T.border}`, padding: '0 4px', borderRadius: 2, textTransform: 'uppercase' }}>Not taxed</span>}
                                                {prod.isNew && <span style={{ fontSize: 8.5, fontWeight: 700, color: T.info, background: `${T.info}18`, padding: '1px 5px', borderRadius: 2, textTransform: 'uppercase' }}>NEW</span>}
                                            </div>
                                            <div style={{ fontSize: 10.5, color: T.inkMuted, marginTop: 1, fontFamily: T.sans }}>{typeLabel}{unitLabel ? ` · ${unitLabel}` : ''}</div>
                                        </div>
                                        {/* List price */}
                                        {/* Money is set in the app's face, like every other tab; only identifiers (quote numbers, SKUs) stay monospace (Jeff, 15 Sep). */}
                                        <div style={{ fontSize: 12, fontWeight: 600, color: prod.customPrice ? T.info : T.ink, fontFamily: T.sans, fontStyle: prod.customPrice ? 'italic' : 'normal', ...dim }}>
                                            {prod.customPrice ? 'Variable' : '$' + Number(prod.listPrice || prod.price || 0).toLocaleString()}
                                        </div>
                                        {/* Attach */}
                                        <div style={{ ...dim }}><BarCell value={hasData ? intel.attachRate : null} max={1} color={T.info} /></div>
                                        {/* Avg disc */}
                                        <div style={{ ...dim }}><BarCell value={hasData ? intel.avgDiscount : null} max={0.3} color={discColor} /></div>
                                        {/* Win rate */}
                                        <div style={{ ...dim }}><BarCell value={hasData ? intel.winRate : null} max={0.7} color={T.ok} /></div>
                                        {/* Edit */}
                                        <div style={{ textAlign: 'right' }}>
                                            {isAdmin && <button onClick={() => askForm(() => openEdit(prod))} disabled={saving} style={{ background: 'none', border: 'none', color: T.info, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.75rem', fontFamily: T.sans, padding: 0, opacity: saving ? 0.6 : 1 }}>Edit</button>}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ));
            })()}
        </div>
    );
}

// ─── Approvals tab ────────────────────────────────────────────
// What waits for approval, and what was decided (state §0.156). The numbers are the
// RECORD — the server's audit events of every submission and decision, read through
// approvalStats.js — and the words say who acts: an approver (an Admin or a Manager)
// approves or sends back; a rep sees her quotes waiting, and the ones sent back to
// her. This tab used to print two fixed sub-labels ("0.7× baseline", "5% error bars
// for my role"), take its approval rate from the first five quotes in a status list,
// count a quote SENT TO THE CUSTOMER as approved, name the VIEWER's role as a
// decision's approver and tell a rep "Pending your approval"; its "Sendback" only
// opened the quote — the send-back handler was passed in and never called.
function ApprovalsTab({ quotes, opportunities, userRole, userId, events, eventsError, saving, onApprove, onSendBack, onOpen }) {
    const { approvalTiers, approverNames } = useQuoteConfig();
    const isApprover = canApproveQuotes(userRole);
    // Which waiting quotes are THIS approver's to decide — the tier's approver or
    // backup, or an Admin (§0.157, the server's mayDecideQuote).
    const tierOf   = (q) => approvalTierFor(quoteDiscountPct(q.lineItems, q.dealDiscount), approvalTiers);
    const mineToDecide = (q) => mayDecideQuote({ tier: tierOf(q), role: userRole, userId });
    const [sendingBackId, setSendingBackId] = useState(null);
    const pending  = useMemo(() => (quotes || []).filter(q => q.status === 'Pending Approval'), [quotes]);
    const sentBack = useMemo(() => (quotes || []).filter(q => q.status === 'Draft' && q.approvalNote), [quotes]);
    const summary  = useMemo(() => approvalSummary(events || [], { days: 30 }), [events]);
    const byId     = useMemo(() => new Map((quotes || []).map(q => [q.id, q])), [quotes]);
    const oppOf    = (q) => (opportunities || []).find(o => o.id === q?.opportunityId);
    const read     = Array.isArray(events);
    const waitingValue = pending.reduce((s, q) => s + (parseFloat(q.totalValue) || 0), 0);
    const count    = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    // A card's sub-line until the record is read, or if it cannot be.
    const recordSub = (text) => (eventsError ? 'the record could not be read' : !read ? 'reading the record…' : text);

    const kpis = [
        { label: 'Waiting for approval', value: pending.length, sub: pending.length ? `${fmt(waitingValue)} in quotes` : 'none waiting' },
        { label: 'Time to decision', value: read ? formatHours(summary.avgHours) : '—',
          sub: recordSub(summary.avgHours !== null ? 'average, submission to decision · 30 days' : summary.total ? 'submitted before the record began' : 'no decisions in 30 days') },
        { label: 'Approval rate', value: read && summary.rate !== null ? `${summary.rate}%` : '—',
          sub: recordSub(summary.total ? `${summary.approved} of ${count(summary.total, 'decision', 'decisions')} approved · 30 days` : 'no decisions in 30 days') },
        isApprover
            ? { label: 'Waiting for you', value: pending.filter(mineToDecide).length, sub: pending.some(mineToDecide) ? 'approve or send back' : 'nothing to decide' }
            : { label: 'Sent back to you', value: sentBack.length, sub: sentBack.length ? 'change and submit again' : 'nothing sent back' },
    ];

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* KPI strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10 }}>
                {kpis.map(kpi => (
                    <div key={kpi.label} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '0.75rem 1rem' }}>
                        <div style={{ fontSize: '0.5625rem', fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '0.25rem', fontFamily: T.sans }}>{kpi.label}</div>
                        <div style={{ fontSize: '1.375rem', fontWeight: 700, color: T.ink, lineHeight: 1, letterSpacing: '-0.02em', fontFamily: T.sans }}>{kpi.value}</div>
                        <div style={{ fontSize: '0.6875rem', color: T.inkMuted, marginTop: '0.25rem', fontFamily: T.sans }}>{kpi.sub}</div>
                    </div>
                ))}
            </div>
            {eventsError && <div role="alert" style={{ fontSize: 12, color: T.danger, fontFamily: T.sans }}>{eventsError}</div>}

            {/* Waiting for approval */}
            <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{isApprover ? 'Waiting for approval' : 'Your quotes waiting for approval'}</div>
                    {pending.length > 0 && (
                        <span style={{ fontSize: 10, fontWeight: 700, color: T.warn, background: `${T.warn}15`, border: `1px solid ${T.warn}40`, padding: '2px 8px', borderRadius: 10, fontFamily: T.sans }}>
                            {pending.length} waiting
                        </span>
                    )}
                </div>

                {pending.length === 0 ? (
                    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '2.5rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontStyle: 'italic', fontFamily: T.sans }}>
                        {isApprover ? 'Nothing is waiting for your approval.' : 'None of your quotes is waiting for approval.'}
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {pending.map(q => {
                            const opp = oppOf(q);
                            // The value stays pre-tax (what the deal's revenue takes); the tax is said beside it (§0.241).
                            const qTotals = calcLineTotals(q.lineItems || [], [], q);
                            const tv = qTotals.totalValue;
                            const taxNote = quoteTaxNote(qTotals);
                            const discPct = quoteDiscountPct(q.lineItems, q.dealDiscount);
                            const tier = approvalTierFor(discPct, approvalTiers);
                            // One submitted before §0.442 holds the old average: worked out again, beside the figure and the tier it decides.
                            const live = `Discount ${discountShown(discPct)}% — ${tierNeedsApproval(tier) ? `exceeds ${Math.round((approvalTiers[approvalTiers.indexOf(tier) - 1]?.maxDiscount || 0) * 100)}% rep tier` : 'within the rep tier now'}`;
                            const reason = q.approvalReason && !q.approvalReason.startsWith('Avg discount') ? q.approvalReason : live;
                            const open = sendingBackId === q.id;
                            const decides = mineToDecide(q);
                            const unpriced = decides ? unpricedRefusal(q.lineItems) : null;   // an approve of it is refused (state §0.442)
                            return (
                                <div key={q.id} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                                    {/* Card header strip */}
                                    <div style={{ padding: '10px 16px', borderBottom: `1px solid ${T.border}`, display: 'flex', alignItems: 'center', gap: 10, background: T.surface2 }}>
                                        <span style={{ fontFamily: 'ui-monospace,Menlo,monospace', fontSize: 10, color: T.inkMuted }}>{q.quoteNumber || q.id}</span>
                                        <span style={{ fontSize: 9.5, fontWeight: 700, color: T.warn, background: `${T.warn}15`, border: `1px solid ${T.warn}40`, padding: '1px 7px', borderRadius: 10, fontFamily: T.sans, letterSpacing: 0.3, textTransform: 'uppercase' }}>Waiting for approval</span>
                                        <div style={{ flex: 1 }} />
                                        <span style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{q.createdBy || '—'}</span>
                                    </div>
                                    {/* Card body */}
                                    <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'flex-start', gap: 16 }}>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{ fontSize: 16, fontWeight: 600, color: T.ink, lineHeight: 1.2, marginBottom: 2, fontFamily: T.sans }}>{opp?.account || '—'}</div>
                                            <div style={{ fontSize: 12, color: T.inkMid, marginBottom: 6, fontFamily: T.sans }}>{opp?.opportunityName || opp?.account || '—'} — {q.name || q.quoteNumber}</div>
                                            <div style={{ fontSize: 11, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>Reason: {reason}</div>
                                            <div style={{ fontSize: 11, color: T.inkMid, marginTop: 2, fontFamily: T.sans }}>{decides ? 'Yours to decide' : <>Waiting for {approverWordsOf(tier, approverNames)}</>}</div>
                                            {q.approvalNote && <div style={{ fontSize: 11, color: T.inkMid, marginTop: 4, fontFamily: T.sans }}>Sent back before: “{q.approvalNote}”</div>}
                                        </div>
                                        {/* Right: value + actions */}
                                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                            <div style={{ fontSize: 18, fontWeight: 700, color: T.ink, letterSpacing: -0.3, fontFamily: T.sans }}>{fmt(q.totalValue || tv || 0)}</div>
                                            {taxNote && <div style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>{taxNote}</div>}
                                            <div style={{ fontSize: 10.5, color: T.inkMuted, marginBottom: 10, fontFamily: T.sans }}>{discountShown(discPct)}% discount · {tier.label}</div>
                                            {unpriced && <div style={{ fontSize: 11, color: T.warn, maxWidth: 260, marginLeft: 'auto', marginBottom: 8, lineHeight: 1.4, fontFamily: T.sans }}>{unpriced}</div>}
                                            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                                                <button onClick={() => onOpen(q)}
                                                    style={{ background: 'transparent', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '6px 12px', fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: T.sans }}>
                                                    Open
                                                </button>
                                                {decides && (
                                                    <button onClick={() => setSendingBackId(open ? null : q.id)} disabled={saving}
                                                        style={{ background: open ? T.surface2 : 'transparent', color: T.ink, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, padding: '6px 12px', fontSize: 12, fontWeight: 500, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: T.sans }}>
                                                        Send back…
                                                    </button>
                                                )}
                                                {decides && (
                                                    <button onClick={() => onApprove(q)} disabled={saving || !!unpriced}
                                                        style={{ background: T.ok, color: '#fff', border: 'none', borderRadius: T.r, padding: '6px 14px', fontSize: 12, fontWeight: 600, cursor: saving || unpriced ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: saving || unpriced ? 0.6 : 1 }}>
                                                        Approve
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    {open && (
                                        <div style={{ padding: '0 16px 14px' }}>
                                            <SendBackForm saving={saving} onCancel={() => setSendingBackId(null)}
                                                onSend={async (note) => { if (await onSendBack(q, note)) setSendingBackId(null); }} />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Recent decisions — the record's, newest first */}
            <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>Recent decisions</div>
                    <span style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>Last 30 days</span>
                </div>
                <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                    {!read || summary.decisions.length === 0 ? (
                        <div style={{ padding: '2rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontStyle: 'italic', fontFamily: T.sans }}>
                            {eventsError ? 'The approval record could not be read.' : !read ? 'Reading the record…' : 'No decisions in the last 30 days.'}
                        </div>
                    ) : (
                        summary.decisions.slice(0, 10).map((d, i, arr) => {
                            const q = byId.get(d.quoteId);
                            const opp = oppOf(q);
                            const approved = d.kind === 'approved';
                            return (
                                <div key={`${d.quoteId}-${d.at}`} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderBottom: i < arr.length - 1 ? `1px solid ${T.border}` : 'none', cursor: q ? 'pointer' : 'default' }}
                                    onMouseEnter={e => { if (q) e.currentTarget.style.background = T.surface2; }}
                                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                                    onClick={() => { if (q) onOpen(q); }}>
                                    <div style={{ width: 72, flexShrink: 0 }}>
                                        <span style={{ fontSize: 9.5, fontWeight: 700, color: approved ? T.ok : T.warn, textTransform: 'uppercase', letterSpacing: 0.6, fontFamily: T.sans }}>{approved ? 'Approved' : 'Sent back'}</span>
                                    </div>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{opp?.account || '—'}</div>
                                        <div style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: 'ui-monospace,Menlo,monospace', marginTop: 1 }}>{q?.quoteNumber || '—'}</div>
                                        {d.note && <div style={{ fontSize: 10.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans, marginTop: 2 }}>“{d.note}”</div>}
                                    </div>
                                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                        <div style={{ fontSize: 14, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>{fmt(q?.totalValue || 0)}</div>
                                        <div style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans, marginTop: 1 }}>{d.by || '—'} · {dayOf(d.at) || '—'}</div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── Main QuotesTab ───────────────────────────────────────────
export default function QuotesTab() {
    const {
        quotes, products, opportunities, settings, currentUserId, userRole,
        handleSaveQuote, handleSaveProduct,
        loadQuotes, quoteModalError, setQuoteModalError,
        quotesDeepLinkOppId, setQuotesDeepLinkOppId, setActiveTab,
    } = useApp();
    // The sending org as the preview draws it — the same rule the PDF and the email read on the server (§0.234).
    const { organization } = useOrganization();
    const orgIdentity = useMemo(() => orgIdentityOf(profileOfSettings(settings), organization?.name),
        [settings, organization?.name]);

    // Who may change CRM records (src/utils/roles.js): Admin, Manager, a rep. A
    // Dispatcher and ReadOnly view; the server's requireWrite is the boundary.
    const canEdit   = canEditCrm(userRole);
    // Creating the job is Dispatch work (§0.152): whoever runs Dispatch — Admin,
    // Manager, a Dispatcher, a rep only where the org opens Dispatch to reps. A rep
    // without it still sees her quote's job and invoice status (the card's GET).
    const canCreateJob = dispatchAccessOf(userRole, settings) === 'full';

    // ── Tab state ─────────────────────────────────────────────
    const [subTab,             setSubTabRaw]        = useState(() => localStorage.getItem('tab:quotes:subTab') || 'deals');
    const [configuratorOppId,  setConfiguratorOppId] = useState(null);
    const [configuratorQId,    setConfiguratorQId]   = useState(null);
    const [editingQuoteId,     setEditingQuoteId]    = useState(null); // line item editor open
    const [viewMode,           setViewMode]          = useState('build');
    const [tplOpp,             setTplOpp]            = useState(null);
    const [saving,             setSaving]            = useState(false);
    const [error,              setError]             = useState(null);
    // Quote → job (state §0.149): the job the active accepted quote became, if any.
    const [linkedJob,          setLinkedJob]        = useState(null);
    const [jobLoading,         setJobLoading]       = useState(false);
    const [jobBusyFor,         setJobBusy]          = useState(null);   // the quote whose Create is out
    const [jobError,           setJobError]         = useState('');
    // The job lookup failed (state §0.249, docs/design/refusal-sweep Part 12): whether a job exists is not known, so the
    // card draws neither "No job yet" nor Create over it — a read that failed is never "none".
    const [jobUnread,          setJobUnread]        = useState(false);
    // The quote PDF (state §0.246, docs/design/refusal-sweep 7a; Jeff's Q14): one request at a time a quote, and a PDF not made
    // said under that quote's Download PDF — { quoteId, words } — kept until its Close, with the print copy a button.
    const [pdfBusyFor,         setPdfBusy]          = useState(null);   // the quote whose PDF is being made (state §0.442)
    const [pdfError,           setPdfError]         = useState(null);
    // The refusal whose print copy the browser blocked (state §0.363): said in its box, gone with it or at the next press.
    const [printBlockedOn,     setPrintBlockedOn]   = useState(null);

    const setTab = (t) => { setSubTabRaw(t); localStorage.setItem('tab:quotes:subTab', t); };

    // Consume deep link from opp modal: taken once, then opened as any deal is — over typed lines it asks (state §0.441).
    useEffect(() => {
        if (!quotesDeepLinkOppId) return;
        setQuotesDeepLinkOppId(null);
        askOpen(quotesDeepLinkOppId);
    }, [quotesDeepLinkOppId]);   // eslint-disable-line react-hooks/exhaustive-deps

    // What is typed and in no save yet (state §0.441): 'editor' — a quote's lines and terms — and 'product', the Price Book's
    // form. The ref is what a press asks; the state draws the preview's line and tells the leave guard.
    const typedRef = useRef([]);
    const [typedIn, setTypedIn] = useState([]);
    const markTyped = useCallback((what, on) => {
        if (typedRef.current.includes(what) === on) return;
        typedRef.current = on ? [...typedRef.current, what] : typedRef.current.filter(w => w !== what);
        setTypedIn(typedRef.current);
    }, []);
    // A sub-tab stays mounted, hidden, once it was opened: a look at the Price Book dropped the lines being typed, and a look
    // back at the quote the product being typed. The configurator is mounted while a deal is picked.
    const visited = useRef({});
    visited.current[subTab] = true;
    const shownIn = (tab) => ({ display: subTab === tab ? undefined : 'none' });

    // ── Visibility filter ─────────────────────────────────────
    // The org's approval tiers from its settings (the defaults when it has none).
    const approvalTiers = useMemo(() => buildApprovalTiers(settings?.approvalTiers), [settings?.approvalTiers]);
    // The approvers' names, for a tier routed to a person (§0.157).
    const approverNames = useMemo(() => new Map((settings?.users || []).map(u => [u.id, u.name])), [settings?.users]);
    const roster        = useMemo(() => rosterById(settings?.users), [settings?.users]);
    const productTypes  = useMemo(() => cleanProductTypes(settings?.productTypes), [settings?.productTypes]);
    // Every component in this file reads them from here, in the render that draws
    // it (QuoteConfigContext, state §0.173).
    const quoteConfig = useMemo(() => ({ approvalTiers, approverNames, productTypes }), [approvalTiers, approverNames, productTypes]);

    // The quotes are what the server sends, for EVERY role: quotes.mjs applies the
    // deals list's own rule (dealVisibleTo) — a rep her own deals' quotes (§0.155),
    // a Dispatcher and an Admin the org's, a Manager the reps Clerk names him and the
    // whole org when it names none, as the Pipeline's isRepVisible does. This tab
    // re-filtered a rep by the creator's NAME (§0.155), and a Manager by a SECOND
    // list, settings.users' managedBy — with none set, a Manager saw no one's quotes
    // and had nothing to approve (caught in the pane as Bob, §0.156).
    const visibleQuotes = useMemo(() => quotes || [], [quotes]);

    // ── Deal summaries ────────────────────────────────────────
    const oppQuoteSummaries = useMemo(() => {
        const oppIds = [...new Set(visibleQuotes.map(q => q.opportunityId).filter(Boolean))];
        return oppIds.map(oid => {
            const opp    = (opportunities || []).find(o => o.id === oid);
            const qs     = visibleQuotes.filter(q => q.opportunityId === oid);
            const active = qs.filter(q => !['Superseded', 'Expired', 'Rejected / Lost'].includes(q.status));
            const latest = [...active].sort((a, b) => (b.version || 1) - (a.version || 1))[0] || qs[0];
            return { opp, quotes: qs, active, latest };
        }).filter(s => s.opp);
    }, [visibleQuotes, opportunities]);

    const quotedOppIds = useMemo(() => new Set(visibleQuotes.map(q => q.opportunityId)), [visibleQuotes]);
    // Any open stage past the org's first (state §0.299): a list written here named two stages no deal is in, and left out three.
    const toQuote = useMemo(() => quoteReader(settings), [settings?.funnelStages]);   // eslint-disable-line react-hooks/exhaustive-deps
    const needsQuote   = useMemo(() => (opportunities || [])
        .filter(o => toQuote(o.stage) && !quotedOppIds.has(o.id))
        .sort((a, b) => earliestFirst(a.forecastedCloseDate, b.forecastedCloseDate)),
    [opportunities, quotedOppIds, toQuote]);

    // ── Configurator state ────────────────────────────────────
    const configuratorOpp    = configuratorOppId ? (opportunities || []).find(o => o.id === configuratorOppId) : null;
    const configuratorQuotes = useMemo(() =>
        visibleQuotes.filter(q => q.opportunityId === configuratorOppId).sort((a, b) => (a.version || 1) - (b.version || 1)),
    [visibleQuotes, configuratorOppId]);
    const activeQuote = useMemo(() =>
        (configuratorQId ? configuratorQuotes.find(q => q.id === configuratorQId) : null) ||
        configuratorQuotes[configuratorQuotes.length - 1] || null,
    [configuratorQuotes, configuratorQId]);
    const prevQuote = useMemo(() => {
        if (!activeQuote) return null;
        const idx = configuratorQuotes.indexOf(activeQuote);
        return idx > 0 ? configuratorQuotes[idx - 1] : null;
    }, [activeQuote, configuratorQuotes]);

    // The rep the customer reads, by the PDF's own rule (quoteRep.js; Q89 A): the deal's owner by their name now, else its Sales
    // Rep as stored, else who made the quote.
    const repName = activeQuote ? repOf(activeQuote, configuratorOpp, roster.get(configuratorOpp?.ownerId) || null) : '';

    const pendingCount = visibleQuotes.filter(q => q.status === 'Pending Approval').length;
    // What the active quote may do next, by the rules the server applies (§0.155).
    const activeCanSend = !!activeQuote && canEdit && quoteMoveAllowed({
        from: activeQuote.status || 'Draft', to: 'Sent to Customer', role: userRole,
        needsApproval: quoteNeedsApproval(activeQuote, approvalTiers),
    });

    // The job an accepted quote became — read when the active quote is accepted
    // and Dispatch is on; cleared on any other quote, status or org (§0.125's rule).
    useEffect(() => {
        let cancelled = false;
        setLinkedJob(null); setJobError(''); setJobUnread(false);
        if (!activeQuote || !quoteCanBecomeJob(activeQuote) || !settings?.dispatchEnabled) { setJobLoading(false); return; }
        setJobLoading(true);
        (async () => {
            try {
                const res  = await dbFetch('/.netlify/functions/quote-to-job?quoteId=' + encodeURIComponent(activeQuote.id));
                // The ok check first, the house words (state §0.249, docs/design/refusal-sweep Part 12): the server's words
                // with their ref, else "The server returned N." — never the bare status, never a lost connection it was not.
                if (!res.ok) throw new Error(await readRefusal(res));
                const data = await res.json();
                if (cancelled) return;
                // quote-to-job.mjs answers { job } — the job, or null when there is none; any other answer is no answer.
                if (!data || typeof data !== 'object' || !('job' in data)) throw new Error('Its answer could not be read.');
                setLinkedJob(data.job || null);
            } catch (e) {
                if (cancelled) return;
                setJobUnread(true);
                setJobError(`Could not look up the job — ${failureWords(e)}`);
            } finally {
                if (!cancelled) setJobLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [activeQuote?.id, activeQuote?.status, settings?.dispatchEnabled]);   // eslint-disable-line react-hooks/exhaustive-deps

    // The approval record (§0.156): the server's events of each submission and
    // decision on the quotes this user can see — read while the Approvals tab is open,
    // and again whenever the quotes change (a decision, a submission, another org's
    // list). Cleared first, so one org's record never shows under another's (§0.125).
    const [approvalEvents,      setApprovalEvents]      = useState(null);
    const [approvalEventsError, setApprovalEventsError] = useState('');
    useEffect(() => {
        let cancelled = false;
        setApprovalEvents(null); setApprovalEventsError('');
        if (subTab !== 'approvals') return;
        (async () => {
            try {
                const res  = await dbFetch('/.netlify/functions/quotes?activity=true');
                // The ok check first, the house words (state §0.249); an answer with no list is no answer — never "No
                // decisions in the last 30 days" over a read that failed.
                if (!res.ok) throw new Error(await readRefusal(res));
                const data = await res.json();
                if (cancelled) return;
                if (!Array.isArray(data?.events)) throw new Error('Its answer could not be read.');
                setApprovalEvents(data.events);
            } catch (e) {
                if (!cancelled) setApprovalEventsError(`Could not read the approval record — ${failureWords(e)}`);
            }
        })();
        return () => { cancelled = true; };
    }, [subTab, quotes]);

    // The active quote's history — its Activity panel (§0.156) — read when the quote,
    // or its last save, changes; cleared first.
    const [quoteHistory, setQuoteHistory] = useState({ events: null, error: '' });
    useEffect(() => {
        let cancelled = false;
        setQuoteHistory({ events: null, error: '' });
        if (!activeQuote?.id || subTab !== 'configurator') return;
        (async () => {
            try {
                const res  = await dbFetch('/.netlify/functions/quotes?activity=true&quoteId=' + encodeURIComponent(activeQuote.id));
                // The ok check first, the house words (state §0.249); an answer with no list is no answer — never "No
                // recorded activity yet" over a read that failed.
                if (!res.ok) throw new Error(await readRefusal(res));
                const data = await res.json();
                if (cancelled) return;
                if (!Array.isArray(data?.events)) throw new Error('Its answer could not be read.');
                setQuoteHistory({ events: data.events, error: '', ...(data.more ? { more: true } : {}) });   // the server handed on the newest alone
            } catch (e) {
                if (!cancelled) setQuoteHistory({ events: null, error: `Could not read this quote's history — ${failureWords(e)}` });
            }
        })();
        return () => { cancelled = true; };
    }, [activeQuote?.id, activeQuote?.updatedAt, subTab]);   // eslint-disable-line react-hooks/exhaustive-deps
    // Who sent the active quote back, from its history — the banner names them.
    const sentBackBy = useMemo(() => [...(quoteHistory.events || [])].reverse().find(e => e.action === 'quote.sentback')?.by || null, [quoteHistory.events]);

    // ── Navigation ────────────────────────────────────────────
    // Whatever takes the line editor off its quote asks first where lines are typed (state §0.441) — another deal or version, a
    // new one, a move of the quote, whose stored lines would go without them. `go` runs once the editor is shut: never on Keep
    // editing, and never while a save is out. A step after a create opens directly: the create's own press asked.
    const closeEditor = () => { setEditingQuoteId(null); setEditorHeld(null); };
    const askCloseEditor = useCloseRequest({ onClose: closeEditor, dirty: () => typedRef.current.includes('editor'), busy: () => saving });
    const leavingEditor = (go) => (editingQuoteId ? askCloseEditor(go) : go());
    const openConfigurator = (oppId, quoteId = null) => {
        setConfiguratorOppId(oppId);
        setConfiguratorQId(quoteId);
        setEditingQuoteId(null);
        setViewMode('build');
        setTab('configurator');
    };
    const askOpen = (oppId, quoteId = null) => {
        // Back to the quote being edited: shown again with its lines as typed, nothing asked.
        if (editingQuoteId && oppId === configuratorOppId && (!quoteId || quoteId === editingQuoteId)) {
            setConfiguratorQId(editingQuoteId); setViewMode('build'); setTab('configurator');
            return;
        }
        leavingEditor(() => openConfigurator(oppId, quoteId));
    };

    // ── Handlers ──────────────────────────────────────────────
    // A new quote or version keeps its id once an answer proved nothing (state §0.261, the unknown-save rule, Part 6):
    // the same quote pressed again — its body as sent, but for the id — sends that id, and the hook reads the server's
    // "already in use" as the earlier press landed. A quote saved, or refused in the server's own words, gives it up.
    const heldQuoteIds = useRef({});
    const createQuote = async (body) => {
        const key = JSON.stringify(body);
        const id = heldQuoteIds.current[key] || genQuoteId();
        let failure = null;
        const saved = await handleSaveQuote({ ...body, id }, null, { onFailure: (f) => { failure = f; } });
        if (!saved && failure?.unknown) heldQuoteIds.current[key] = id;
        else delete heldQuoteIds.current[key];
        return saved ? { saved, id } : null;
    };
    // `template` (§0.142): a usable saved template from the picker seeds the
    // line items; null (Start from scratch, or the old callers) is a blank quote.
    const askNewQuote = (oppId, template = null) => leavingEditor(() => handleNewQuoteForOpp(oppId, template));
    const handleNewQuoteForOpp = async (oppId, template = null) => {
        if (!canEdit) return;
        setSaving(true); setError(null);
        try {
            const opp     = (opportunities || []).find(o => o.id === oppId);
            const payload = {
                // The id is createQuote's (state §0.261): one kept across presses after an answer that proved nothing.
                // No quoteNumber: the server issues it and returns it on the
                // response, which handleSaveQuote writes into state.
                version: 1,
                name: fitWithTail(opp?.opportunityName || opp?.account || 'Quote', ' v1', COLUMN_MAX['quotes.name']),
                opportunityId: oppId,
                lineItems: template ? templateLineItems(template, products) : [],
                status: 'Draft',
                // No createdBy: who made it is the server's (guide §18b125 rule 2); no payment terms: the org's default is (§0.442).
            };
            const made = await createQuote(payload);
            // Refused: the server's own words are on the banner already — handleSaveQuote keeps them in
            // quoteModalError — and no builder opens on a quote that was never made (state §0.243, as
            // handleNewVersion).
            if (made) openConfigurator(oppId, made.saved.id || made.id);
        } catch (err) { setError(`The quote was not created — ${failureWords(err)}`); }
        finally { setSaving(false); }
    };

    const askNewVersion = () => leavingEditor(handleNewVersion);
    const handleNewVersion = async () => {
        if (!activeQuote || !canEdit) return;
        setSaving(true); setError(null);
        try {
            // No cap on versions. A real negotiation can run well past three rounds,
            // and the previous hard limit of 3 was arbitrary, client-only (nothing
            // server-side enforced it), and blocked the rep with no way around it.
            // The version is the server's to make (state §0.441): it copies the deal's HIGHEST version of that number as
            // stored and numbers the new one after it. This screen copied its own list's, so a version another member had
            // made since met a number already taken, or was carried forward without its lines.
            const source = configuratorQuotes.reduce(
                (best, q) => ((q.version || 1) > (best.version || 1) ? q : best), configuratorQuotes[0]);

            const made = await createQuote({ opportunityId: source.opportunityId, versionOf: source.id });
            loadQuotes();   // made, refused or not known: this list may lack versions
            // Refused: the server's own words are on the banner already — handleSaveQuote keeps them
            // in quoteModalError (state §0.204: a copied line naming no product of this org is refused,
            // and the version is not made).
            if (!made) return;
            setConfiguratorQId(made.saved.id || made.id);
        } catch (err) { setError(`The version was not created — ${failureWords(err)}`); }
        finally { setSaving(false); }
    };

    // A move names only the status (§0.156). The server merges over the stored quote,
    // so a body carrying the screen's copy of the lines could write an older copy back
    // — an approver's screen loaded before the rep's last change, approving lines the
    // rep had already replaced. Resolves to the saved quote, or null on a refusal
    // (handleSaveQuote shows it). Since §0.280 with the stamp the screen's copy holds: a quote changed since it
    // loaded — approved, sent back, its lines changed — is refused, nothing moved, and shown as it stands.
    const moveQuote = async (q, status, extra = {}) => {
        if (!q) return null;
        setSaving(true); setError(null);
        try { return await handleSaveQuote({ id: q.id, status, ...extra, ifStamp: q.stamp }, q); }
        catch (err) { setError(failureWords(err)); return null; }
        finally { setSaving(false); }
    };
    // Whether the customer reads this quote's discounts (state §0.442): a choice of how it is shown, so it moves no status and clears
    // no approval. An editor open with nothing typed is shut first: it holds the stamp this save replaces.
    const handleShowDiscounts = (showDiscounts) => leavingEditor(async () => {
        if (!activeQuote) return;
        setSaving(true); setError(null);
        try { await handleSaveQuote({ id: activeQuote.id, showDiscounts, ifStamp: activeQuote.stamp }, activeQuote); }
        catch (err) { setError(failureWords(err)); }
        finally { setSaving(false); }
    });
    const handleSubmitApproval  = () => leavingEditor(() => moveQuote(activeQuote, 'Pending Approval'));
    const handleSendToCustomer  = () => leavingEditor(() => moveQuote(activeQuote, 'Sent to Customer'));
    // Save draft is gone (state §0.280; Jeff, 21 Nov: "Remove the button"): it changed nothing of its own and sent the
    // screen's whole copy back — a stale tab's undid an approval. The line editor's Save saves the lines and terms.
    // The customer's decision (state §0.149): the server stamps acceptedAt and syncs the deal.
    const handleAccept          = () => leavingEditor(() => moveQuote(activeQuote, 'Accepted'));
    // Quote → job: written server-side first, the server's job adopted; a refusal
    // is shown on the card, never logged (§18b32). A 409 means the job already
    // exists — that job is adopted, which is what the user wanted to see.
    // The ok check first (state §0.249, docs/design/refusal-sweep Part 12): a refusal read once — a 409 naming the job
    // adopts it, any other said in the server's words with their ref, else "The server returned N."; a thrown failure in
    // plain words. A job made whose answer cannot be read is said as made (the server numbers it, so it cannot be shown)
    // and Create is not offered again over it. An answer after an org switch says nothing — nor one after another quote was
    // picked (state §0.441): it drew one quote's job, and now would open it, from another's card.
    const quoteShown = useRef(null);
    quoteShown.current = activeQuote?.id || null;
    const jobBusy = !!activeQuote && jobBusyFor === activeQuote.id;
    const openJob = tabOpenTo('dispatch', userRole, settings) && linkedJob?.id ? () => setActiveTab('dispatch', { job: linkedJob.id }) : null;
    const handleCreateJob = async () => {
        if (!activeQuote) return;
        const askedOrg = requestOrg(), asked = activeQuote.id;
        const stillHere = () => stillOrg(askedOrg) && quoteShown.current === asked;
        setJobBusy(asked); setJobError('');
        try {
            const res  = await dbFetch('/.netlify/functions/quote-to-job', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quoteId: activeQuote.id }) });
            if (!res.ok) {
                const refused = await res.json().catch(() => null);
                if (!stillHere()) return;
                if (res.status === 409 && refused?.job) { setLinkedJob(refused.job); setJobUnread(false); return; }
                // Only the server's own refusal is "not created" (state §0.261, the unknown-save rule — Jeff's Q1): any
                // other answer may have made it. A second press is safe — the server answers the job already made (409).
                setJobError(heardRefusal(res.status, refused) ? `The job was not created — ${refusalWords(res, refused)}` : maybeSaid('The job', 'created', refusalWords(res, refused)));
                return;
            }
            const data = await res.json().catch(() => null);
            if (!stillHere()) return;
            if (!data?.job) { setJobUnread(true); setJobError('The job was created. Its answer could not be read — reload the page to see it.'); return; }
            setLinkedJob(data.job); setJobUnread(false);
        } catch (e) {
            if (!stillHere()) return;
            setJobError(maybeSaid('The job', 'created', failureWords(e)));
        } finally {
            setJobBusy(was => (was === asked ? null : was));
        }
    };
    // handleSaveQuote RETURNS NULL on a failed save rather than throwing, so the
    // editor's catch never fired: it closed on a rejected write and the quote came
    // back empty with no error anywhere. Convert the null into a throw so the
    // editor stays open and shows why — in the hook's words (state §0.261, the unknown-save rule): the server's own
    // refusal "Not saved", any other failure that it may have been saved. It said "nothing was written" for both.
    // A save refused as stale (state §0.280) keeps the editor open on what was typed — even over a quote now held or
    // sent, which would close it — until its Close; the quote beside it shows as stored.
    const [editorHeld, setEditorHeld] = useState(null);
    // Let go whenever the editor leaves its quote by any path — Compare versions, a deal opened, a deep link (the review).
    useEffect(() => { setEditorHeld(null); }, [editingQuoteId]);
    // The editor says why its own save failed (state §0.441); the banner does only where the editor is not on screen — another
    // sub-tab, the preview, the tab left. Both said it, and the banner's stayed once the editor was shut.
    const editQuote = editingQuoteId ? configuratorQuotes.find(q => q.id === editingQuoteId) || null : null;
    const editorOpen = !!editQuote && (quoteTermsEditable(editQuote.status) || editorHeld === editQuote.id);
    const editorSeen = useRef(false);
    editorSeen.current = editorOpen && subTab === 'configurator' && viewMode === 'build';
    useEffect(() => () => { editorSeen.current = false; }, []);
    // Leaving the tab asks over either form (guide §18b225): the one call, since what is typed is told in one place.
    const productTyped = typedIn.includes('product') ? 'product' : null;
    const [productOut, setProductOut] = useState(false);   // its save on its way: neither saved nor not
    const noteToGuard = useRecordGuard([[editorOpen ? editingQuoteId : null, typedIn.includes('editor'), saving], [productTyped, !!productTyped, productOut]]);
    const handleSaveLineItems   = async (payload, opened) => {
        setSaving(true); setError(null);
        try {
            let failure = null;
            const saved = await handleSaveQuote(payload, opened, { onFailure: (f) => { failure = f; return editorSeen.current; } });
            if (!saved) noteToGuard(failure?.unknown ? 'unknown' : true, opened.id);
            if (!saved && failure?.stale) {
                setEditorHeld(opened.id);
                // What the rep can do next, by where the quote stands now (the review): open it again while its lines may
                // change; a quote now waiting for approval is withdrawn first; a sent or closed one changes by a new version.
                const now = failure.quote?.status || 'Draft';
                const next = quoteTermsEditable(now) ? 'Close the editor and open it again to edit the quote as it stands.'
                    : quoteIsHeld(now) ? 'Close the editor; withdraw the quote to change it.' : 'Close the editor; use “+ New version” to change it.';
                throw new Error(`Not saved — ${failure.words} ${next}`);
            }
            if (!saved) throw new Error(!failure ? 'The quote was not saved.' : failure.unknown ? failure.words : `Not saved — ${failure.words}`);
            return saved;
        } finally { setSaving(false); }
    };
    const handleApprove         = (q) => moveQuote(q, 'Approved');
    // The approver's send-back (§0.156): to Draft, with the note — true once saved.
    const handleSendBack        = async (q, note) => !!(await moveQuote(q, 'Draft', { sendBack: true, sendBackNote: note }));
    // The rep takes her quote back out of the queue, to change it.
    const handleWithdraw        = (q) => moveQuote(q, 'Draft');
    // A refused product save is said (state §0.242): the server's words, thrown so the Price Book form stays open and
    // draws them; an answer for an org switched away from is quiet.
    // Its form draws them where it is on screen; from another sub-tab, or with the tab left, the banner says them (state §0.441).
    const catalogSeen = useRef(false);
    catalogSeen.current = subTab === 'catalog';
    useEffect(() => () => { catalogSeen.current = false; }, []);
    const handleSaveProductLocal  = async (data, stored) => {
        setError(null); setQuoteModalError(null);
        setProductOut(true);
        const result = await handleSaveProduct(data, stored);
        setProductOut(false);
        if (!result?.ok && !result?.quiet) noteToGuard(result?.unknown ? 'unknown' : true, 'product');
        if (!result?.ok && !result?.quiet && !catalogSeen.current) {
            const named = `"${data.name || stored?.name || 'The product'}"`;
            setQuoteModalError(result?.unknown ? `Price Book, ${named}: ${result.error}` : `${named} was not saved in the Price Book — ${result?.error || 'no reason was given.'}`);
        }
        if (!result?.ok && !result?.quiet) throw new Error(result?.error || 'The product was not saved.');
    };

    // The quote PDF (state §0.246, docs/design/refusal-sweep 7a; Jeff's Q14): a PDF not made is said under Download PDF in
    // the house words (quotePdfOf: the server's words with their ref, else "The server returned N.", or "The server could
    // not be reached."), kept until its Close, with "Print a copy instead" a button — the copy is never opened on its own.
    // One request at a time a quote; an answer after an org switch downloads and says nothing; the words name their quote, drawn
    // only while it is the one shown. A PDF for a quote no longer on screen — another picked, a new version made, the tab left — is
    // dropped (state §0.442; Jeff, Q90 A): it was saved under a screen that showed another customer's. Another quote's may be asked
    // for meanwhile, and only the last press's answer counts.
    const pdfShown = useRef(null);
    pdfShown.current = configuratorOpp && subTab === 'configurator' ? activeQuote?.id || null : null;
    useEffect(() => () => { pdfShown.current = null; }, []);
    const pdfPress = useRef(0);
    const pdfBusy  = !!activeQuote && pdfBusyFor === activeQuote.id;
    const handleExportPDF = async () => {
        if (!activeQuote || pdfBusy) return;
        const quoteId  = activeQuote.id, press = ++pdfPress.current;
        const fileName = (activeQuote.quoteNumber || 'quote') + '-v' + (activeQuote.version || 1) + '.pdf';
        const askedOrg = requestOrg();
        setPdfError(null); setPdfBusy(quoteId);
        // The stored quote by its id (state §0.241): the server reads it in this org, its deal's access checked, and prints its own figures.
        const answer = await quotePdfOf(() => dbFetch('/.netlify/functions/quote-pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quoteId: activeQuote.id }) }));
        if (!stillOrg(askedOrg) || pdfPress.current !== press) return;
        setPdfBusy(null);
        if (answer.error) { setPdfError({ quoteId, words: `The PDF was not made — ${answer.error}` }); return; }
        if (pdfShown.current !== quoteId) return;
        const url  = URL.createObjectURL(answer.blob);
        const a    = document.createElement('a'); a.href = url; a.download = fileName; a.click(); URL.revokeObjectURL(url);
    };

    // ── Stage colour map ──────────────────────────────────────
    const stageColors = { 'Prospecting': '#b0a088', 'Qualification': '#c8a978', 'Discovery': '#b07a55', 'Proposal': '#b87333', 'Negotiation': '#7a5a3c', 'Closing': '#4d6b3d', 'Closed Won': '#3a5530', 'Closed Lost': '#9c3a2e' };

    // ── RENDER ────────────────────────────────────────────────
    return (
        <QuoteConfigContext.Provider value={quoteConfig}>
        <div className="tab-page" style={{ fontFamily: T.sans }}>

            {/* Page header */}
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20, paddingBottom: 12 }}>
                <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 28, fontFamily: T.serif, fontStyle: 'italic', fontWeight: 300, letterSpacing: -0.8, color: T.ink, lineHeight: 1, marginBottom: 5 }}>Quotes</div>
                    <div style={{ fontSize: 12, color: T.inkMuted }}>
                        <span style={{ fontWeight: 600, color: T.ink }}>{oppQuoteSummaries.length}</span> deals with quotes
                        {needsQuote.length > 0 && <><span style={{ margin: '0 6px', color: T.border }}>·</span><span style={{ color: T.warn, fontWeight: 600 }}>{needsQuote.length}</span> need a quote</>}
                        {pendingCount > 0 && <><span style={{ margin: '0 6px', color: T.border }}>·</span><span style={{ color: T.warn, fontWeight: 600 }}>{pendingCount}</span> pending approval</>}
                    </div>
                </div>
                {canEdit && (
                    <button onClick={() => leavingEditor(() => { setConfiguratorOppId(null); setTab('configurator'); })} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: T.ink, border: 'none', color: T.surface, borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                        + New Quote
                    </button>
                )}
            </div>

            {/* Sub-tabs */}
            <div style={{ display: 'flex', alignItems: 'center', borderBottom: `1px solid ${T.border}`, marginBottom: 12 }}>
                {[
                    { id: 'deals',        label: 'Deals' },
                    { id: 'configurator', label: 'Configurator' },
                    // The product catalog quotes draw from IS the price book (Jeff, 16 Sep:
                    // "the catalog (change the name to Price Book) that feed the quotes should
                    // stay"). The id keeps the stored sub-tab preference.
                    { id: 'catalog',      label: 'Price Book' },
                    { id: 'approvals',    label: 'Approvals', badge: pendingCount > 0 ? pendingCount : null },
                ].map(v => {
                    const active = subTab === v.id;
                    return (
                        <button key={v.id} onClick={() => setTab(v.id)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 16px', border: 'none', borderBottom: active ? `2px solid ${T.ink}` : '2px solid transparent', background: 'transparent', color: active ? T.ink : T.inkMuted, fontSize: 12, fontWeight: active ? 600 : 400, cursor: 'pointer', fontFamily: T.sans, transition: 'color 120ms, border-color 120ms', whiteSpace: 'nowrap', marginBottom: -1 }}
                            onMouseEnter={e => { if (!active) e.currentTarget.style.color = T.inkMid; }}
                            onMouseLeave={e => { if (!active) e.currentTarget.style.color = T.inkMuted; }}>
                            {v.label}
                            {v.badge && <span style={{ background: T.warn, color: '#fff', borderRadius: '999px', fontSize: '0.5rem', fontWeight: 800, minWidth: 14, height: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px' }}>{v.badge}</span>}
                        </button>
                    );
                })}
            </div>

            {/* A save the server refused says why — handleSaveQuote keeps the reason in
                quoteModalError, and a refused Send used to do nothing on screen (§0.155). Kept until its ✕. */}
            {(error || quoteModalError) && <div style={{ background: `${T.danger}14`, border: `1px solid ${T.danger}33`, borderRadius: 8, padding: '0.625rem 0.875rem', fontSize: '0.8125rem', color: T.danger, marginBottom: 12, fontFamily: T.sans, display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <span role="alert" style={{ flex: 1 }}>{error || quoteModalError}</span>
                <button onClick={() => { setError(null); setQuoteModalError(null); }} aria-label="Dismiss" style={{ background: 'none', border: 'none', color: T.danger, cursor: 'pointer', fontSize: 14, lineHeight: 1.2, padding: 0, fontFamily: T.sans }}>✕</button>
            </div>}

            {/* ── DEALS ──────────────────────────────────────── */}
            {subTab === 'deals' && (
                <div>
                    {/* KPI strip */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 18 }}>
                        {[
                            { label: 'Deals with quotes', value: oppQuoteSummaries.length, sub: `of ${(opportunities || []).filter(isOpenDeal).length} active opps` },
                            { label: 'Need a quote',      value: needsQuote.length,         sub: `${fmt(needsQuote.reduce((s, o) => s + (parseFloat(o.arr) || 0), 0))} in open revenue` },
                            { label: 'Total quoted',      value: fmt(oppQuoteSummaries.reduce((s, x) => s + (parseFloat(x.latest?.totalValue) || 0), 0)), sub: 'across active quotes' },
                            { label: 'Pending approval',  value: pendingCount,              sub: pendingCount > 0 ? 'waiting for approval' : 'all clear' },
                        ].map(kpi => (
                            <div key={kpi.label} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '0.75rem 1rem' }}>
                                <div style={{ fontSize: '0.5625rem', fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '0.25rem', fontFamily: T.sans }}>{kpi.label}</div>
                                <div style={{ fontSize: '1.5rem', fontWeight: 800, color: T.ink, lineHeight: 1, letterSpacing: '-0.02em', fontFamily: T.sans }}>{kpi.value}</div>
                                <div style={{ fontSize: '0.6875rem', color: T.inkMid, marginTop: '0.2rem', fontFamily: T.sans }}>{kpi.sub}</div>
                            </div>
                        ))}
                    </div>

                    {/* Needs a quote */}
                    {needsQuote.length > 0 && (
                        <div style={{ marginBottom: 22 }}>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10 }}>
                                <div style={{ ...eyebrow(T.warn) }}>Needs a quote</div>
                                <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{needsQuote.length} opportunit{needsQuote.length === 1 ? 'y' : 'ies'} in advanced stages with no quote</div>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px,1fr))', gap: 10 }}>
                                {needsQuote.map(opp => {
                                    const stageColor = stageColors[opp.stage] || T.inkMid;
                                    // Signed calendar days (state §0.240): closes today on the day, overdue from the next morning.
                                    const closeIn    = opp.forecastedCloseDate ? calendarDays(todayLocal(), opp.forecastedCloseDate) : null;
                                    const urgent     = closeIn !== null && closeIn >= 0 && closeIn <= 14;
                                    const overdue    = closeIn !== null && closeIn < 0;
                                    return (
                                        <div key={opp.id} onClick={() => canEdit && setTplOpp(opp)}
                                            style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '14px 16px', cursor: canEdit ? 'pointer' : 'default', position: 'relative', display: 'flex', flexDirection: 'column', gap: 10, transition: 'border-color 120ms' }}
                                            onMouseEnter={e => { e.currentTarget.style.borderColor = T.borderStrong; }}
                                            onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; }}>
                                            <span style={{ position: 'absolute', top: 0, left: 0, bottom: 0, width: 3, background: overdue ? T.danger : urgent ? T.warn : T.gold, borderRadius: `${T.r}px 0 0 ${T.r}px` }} />
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <span style={{ width: 6, height: 6, borderRadius: '50%', background: stageColor }} />
                                                <span style={{ fontSize: 10.5, color: T.inkMuted, letterSpacing: 0.4, textTransform: 'uppercase', fontWeight: 600, fontFamily: T.sans }}>{opp.stage}</span>
                                                {closeIn !== null && <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 600, color: overdue ? T.danger : urgent ? T.warn : T.inkMuted, fontFamily: T.sans }}>{overdue ? `${Math.abs(closeIn)}d overdue` : closeIn === 0 ? 'closes today' : `closes in ${closeIn}d`}</span>}
                                            </div>
                                            <div>
                                                <div style={{ fontSize: 14, fontWeight: 600, color: T.ink, lineHeight: 1.25, fontFamily: T.sans }}>{opp.account}</div>
                                                <div style={{ fontSize: 11.5, color: T.inkMid, marginTop: 2, lineHeight: 1.35, fontFamily: T.sans }}>{opp.opportunityName || opp.account}</div>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
                                                <div>
                                                    <div style={{ fontSize: 16, fontWeight: 600, color: T.ink, letterSpacing: -0.3, fontFamily: T.sans }}>{fmt(opp.arr)}</div>
                                                    <div style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>Revenue · {probabilityText(countedProbability(opp, settings?.funnelStages))} probability</div>
                                                </div>
                                                {canEdit && <button style={{ background: T.ink, color: T.surface, border: 'none', padding: '6px 12px', fontSize: 11.5, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>Start quote →</button>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Quotes in flight */}
                    {oppQuoteSummaries.length > 0 && (
                        <div>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10 }}>
                                <div style={{ ...eyebrow(T.inkMid) }}>Quotes in flight</div>
                                <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{oppQuoteSummaries.length} deal{oppQuoteSummaries.length === 1 ? '' : 's'} with active quote versions</div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                {oppQuoteSummaries.map(s => {
                                    const { opp, quotes: qs, latest } = s;
                                    // The latest version's own terms (§0.241): its value pre-tax, its tax said beside it.
                                    const latestTotals = calcLineTotals(latest?.lineItems || [], [], latest);
                                    const { totalValue } = latestTotals;
                                    const taxNote = quoteTaxNote(latestTotals);
                                    const sc = stageColors[opp.stage] || T.inkMid;
                                    return (
                                        <div key={opp.id} onClick={() => askOpen(opp.id, latest?.id)}
                                            style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '14px 18px', display: 'grid', gridTemplateColumns: '1.5fr 1fr auto', gap: 20, alignItems: 'center', cursor: 'pointer', transition: 'border-color 120ms' }}
                                            onMouseEnter={e => e.currentTarget.style.borderColor = T.borderStrong}
                                            onMouseLeave={e => e.currentTarget.style.borderColor = T.border}>
                                            <div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: sc }} />
                                                    <span style={{ fontSize: 10.5, color: T.inkMuted, fontWeight: 600, letterSpacing: 0.4, textTransform: 'uppercase', fontFamily: T.sans }}>{opp.stage}</span>
                                                    {opp.forecastedCloseDate && <span style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>· closes {opp.forecastedCloseDate}</span>}
                                                </div>
                                                <div style={{ fontSize: 14, fontWeight: 600, color: T.ink, marginBottom: 2, fontFamily: T.sans }}>{opp.account}</div>
                                                <div style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans }}>{opp.opportunityName || opp.account}</div>
                                            </div>
                                            {/* Version timeline */}
                                            <div>
                                                <div style={{ ...eyebrow(T.inkMuted), fontSize: 10.5, marginBottom: 6 }}>Quote history · {qs.length} version{qs.length !== 1 ? 's' : ''}</div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                                    {[...qs].sort((a, b) => (a.version || 1) - (b.version || 1)).map((q, i, arr) => {
                                                        const sc2 = STATUS_COLORS[q.status] || { bg: 'rgba(138,131,120,0.12)', fg: '#5a544c', dot: '#8a8378' };
                                                        const isLatest = q.id === latest?.id;
                                                        const faded    = ['Superseded', 'Expired', 'Rejected / Lost'].includes(q.status);
                                                        return (
                                                            <React.Fragment key={q.id}>
                                                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, opacity: faded ? 0.5 : 1 }}>
                                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 13, background: isLatest ? sc2.dot : T.bg, border: `1.5px solid ${sc2.dot}`, color: isLatest ? '#fff' : sc2.fg, fontSize: 10, fontWeight: 700, letterSpacing: 0.3, fontFamily: T.sans }}>v{q.version || 1}</div>
                                                                    <div style={{ fontSize: 9.5, color: T.inkMuted, letterSpacing: 0.3, fontFamily: T.sans }}>{dayOf(q.updatedAt || q.createdAt).slice(5, 10)}</div>
                                                                </div>
                                                                {i < arr.length - 1 && <div style={{ width: 12, height: 1, background: T.border }} />}
                                                            </React.Fragment>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                            <div style={{ textAlign: 'right' }}>
                                                <div style={{ fontSize: 10.5, color: T.inkMuted, marginBottom: 2, fontFamily: T.sans }}>latest quote</div>
                                                <div style={{ fontSize: 18, fontWeight: 600, color: T.ink, letterSpacing: -0.3, fontFamily: T.sans }}>{fmt(latest?.totalValue || totalValue || 0)}</div>
                                                {taxNote && <div style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>{taxNote}</div>}
                                                <div style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>{discountShown(quoteDiscountPct(latest?.lineItems, latest?.dealDiscount))}% off list</div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {oppQuoteSummaries.length === 0 && needsQuote.length === 0 && (
                        <div style={{ padding: '4rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>No quotes yet. Start by opening a deal from the Pipeline tab.</div>
                    )}
                </div>
            )}

            {/* ── CONFIGURATOR ───────────────────────────────── */}
            {(subTab === 'configurator' || configuratorOpp) && (
                <div style={shownIn('configurator')}>
                    {!configuratorOpp ? (
                        <div>
                            <div style={{ marginBottom: 14 }}>
                                <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, marginBottom: 4, fontFamily: T.sans }}>Select a deal to quote</div>
                                <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>Pick an open opportunity below to open the CPQ workspace.</div>
                            </div>
                            {/* Active opps that don't yet have a quote — shown first */}
                            {(() => {
                                const quotedIds = new Set((visibleQuotes || []).map(q => q.opportunityId));
                                const openOpps = (opportunities || [])
                                    .filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost')
                                    .sort((a, b) => {
                                        const aHasQ = quotedIds.has(a.id) ? 1 : 0;
                                        const bHasQ = quotedIds.has(b.id) ? 1 : 0;
                                        return aHasQ - bHasQ || (parseFloat(b.arr) || 0) - (parseFloat(a.arr) || 0);
                                    });
                                if (openOpps.length === 0) return (
                                    <div style={{ padding: '3rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>
                                        No open opportunities yet. Create a deal in the Pipeline tab first.
                                    </div>
                                );
                                return (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                        {openOpps.map(opp => {
                                            const oppQuotes = (visibleQuotes || []).filter(q => q.opportunityId === opp.id);
                                            const latestQ   = oppQuotes.sort((a, b) => (b.version || 1) - (a.version || 1))[0];
                                            const hasQuote  = oppQuotes.length > 0;
                                            return (
                                                <div key={opp.id}
                                                    onClick={() => askOpen(opp.id, latestQ?.id)}
                                                    style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, cursor: 'pointer', transition: 'border-color 120ms, background 120ms' }}
                                                    onMouseEnter={e => { e.currentTarget.style.borderColor = T.borderStrong; e.currentTarget.style.background = T.surface2; }}
                                                    onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.background = T.surface; }}>
                                                    <div style={{ flex: 1, minWidth: 0 }}>
                                                        <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opp.opportunityName || opp.account}</div>
                                                        <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 2, fontFamily: T.sans }}>{opp.account} · {opp.stage}</div>
                                                    </div>
                                                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                                        <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{fmt(opp.arr)}</div>
                                                        <div style={{ fontSize: 11, color: hasQuote ? T.ok : T.inkMuted, fontFamily: T.sans, marginTop: 2 }}>
                                                            {hasQuote ? `${oppQuotes.length} quote${oppQuotes.length > 1 ? 's' : ''}` : 'No quotes yet'}
                                                        </div>
                                                    </div>
                                                    <div style={{ color: T.inkMuted, fontSize: 16, flexShrink: 0 }}>›</div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                );
                            })()}
                        </div>
                    ) : (
                        <div>
                            {/* Opp context bar */}
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '14px 18px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 16 }}>
                                <button onClick={() => setTab('deals')} style={{ background: 'transparent', border: 'none', color: T.inkMid, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, padding: 0, fontSize: 12, fontFamily: T.sans }}>← All deals</button>
                                <div style={{ width: 1, height: 24, background: T.border }} />
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontSize: 11, color: T.inkMuted, marginBottom: 2, fontFamily: T.sans }}>{configuratorOpp.stage} · closes {configuratorOpp.forecastedCloseDate || '—'}</div>
                                    <div style={{ fontSize: 16, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{configuratorOpp.account}</div>
                                    <div style={{ fontSize: 12, color: T.inkMid, marginTop: 2, fontFamily: T.sans }}>{configuratorOpp.opportunityName || configuratorOpp.account}</div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                    <div style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>opp revenue target</div>
                                    <div style={{ fontSize: 18, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{fmt(configuratorOpp.arr)}</div>
                                </div>
                            </div>

                            {/* Version switcher + Build/Preview toggle.
                                Hidden entirely when the deal has no quotes: every control in
                                this row acts on a quote, so with none they render at full
                                contrast and silently do nothing when clicked — the Build and
                                Customer preview modes below are both gated on
                                `configuratorQuotes.length > 0`, and "+ New version" would be
                                versioning nothing. That left "Create one →" competing with
                                three dead controls for attention. */}
                            {configuratorQuotes.length > 0 && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
                                <div style={{ ...eyebrow(T.inkMid), fontSize: 11 }}>Compare versions</div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                    {configuratorQuotes.map(q => (
                                        <button key={q.id} onClick={() => (q.id === editingQuoteId ? setConfiguratorQId(q.id) : leavingEditor(() => { setConfiguratorQId(q.id); setEditingQuoteId(null); }))}
                                            style={{ padding: '6px 12px', background: q.id === activeQuote?.id ? T.ink : T.surface, color: q.id === activeQuote?.id ? T.surface : T.ink, border: `1px solid ${q.id === activeQuote?.id ? T.ink : T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: T.sans, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                            v{q.version || 1}<span style={{ fontSize: 10, opacity: 0.7 }}>· {q.status}</span>
                                        </button>
                                    ))}
                                    {canEdit && (
                                        <button onClick={askNewVersion} disabled={saving}
                                            style={{ padding: '6px 12px', background: 'transparent', color: T.inkMid, border: `1px dashed ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: T.sans, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                            + New version
                                        </button>
                                    )}
                                </div>
                                <div style={{ flex: 1 }} />
                                <div style={{ display: 'inline-flex', border: `1px solid ${T.border}`, borderRadius: T.r, background: T.surface, padding: 2 }}>
                                    {[{ id: 'build', label: 'Build' }, { id: 'preview', label: 'Customer preview' }].map(opt => (
                                        <button key={opt.id} onClick={() => setViewMode(opt.id)}
                                            style={{ padding: '5px 12px', fontSize: 11.5, fontWeight: 500, background: viewMode === opt.id ? T.ink : 'transparent', color: viewMode === opt.id ? T.surface : T.inkMid, border: 'none', borderRadius: T.r - 1, cursor: 'pointer', fontFamily: T.sans }}>
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            )}

                            {configuratorQuotes.length === 0 && (
                                <div style={{ padding: '3rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>
                                    No quotes for this deal yet.{canEdit && <> <button onClick={() => setTplOpp(configuratorOpp)} style={{ background: 'none', border: 'none', color: T.info, cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: T.sans }}>Create one →</button></>}
                                </div>
                            )}

                            {/* Build mode — hidden, never unmounted, under the preview (state §0.441): the lines being typed, and a
                                send-back's note, were gone on the way back. */}
                            {configuratorQuotes.length > 0 && (
                                <div style={{ display: viewMode === 'build' ? undefined : 'none' }}>
                                    {/* Inline line item editor — shown when "Edit in builder" is clicked */}
                                    {editingQuoteId && (() => {
                                        const editQ = configuratorQuotes.find(q => q.id === editingQuoteId);
                                        // An editor left open closes once the quote is held or sent (§0.156).
                                        if (!editQ || (!quoteTermsEditable(editQ.status) && editorHeld !== editQ.id)) return null;
                                        return (
                                            <div style={{ marginBottom: 14 }}>
                                                <LineItemEditor
                                                    key={editQ.id}
                                                    quote={editQ}
                                                    products={products || []}
                                                    onSave={handleSaveLineItems}
                                                    onClose={() => { setEditingQuoteId(null); setEditorHeld(null); }}
                                                    saving={saving}
                                                    onAskClose={askCloseEditor}
                                                    onDirty={markTyped}
                                                />
                                            </div>
                                        );
                                    })()}

                                    {/* Side-by-side columns — always visible, editor is above */}
                                    <div style={{ display: 'grid', gridTemplateColumns: prevQuote ? '1fr 1fr 280px' : '1fr 280px', gap: 10, alignItems: 'flex-start' }}>
                                        {prevQuote && <QuoteColumn quote={prevQuote} otherQuote={activeQuote} label="Previous" readOnly products={products || []} />}
                                        {activeQuote && (
                                            <QuoteColumn
                                                quote={activeQuote}
                                                otherQuote={prevQuote}
                                                label={prevQuote ? 'Current' : 'Active'}
                                                editable={canEdit && quoteTermsEditable(activeQuote.status)}
                                                products={products || []}
                                                busy={saving}
                                                onEdit={() => { if (!saving && editingQuoteId !== activeQuote.id) leavingEditor(() => setEditingQuoteId(activeQuote.id)); }}
                                            />
                                        )}
                                        {activeQuote && <ConfiguratorPanel key={activeQuote.id} quote={activeQuote} onSubmitApproval={handleSubmitApproval} onSendToCustomer={handleSendToCustomer} onPreviewPDF={() => setViewMode('preview')} saving={saving}
                                            onAccept={canEdit ? handleAccept : null} dispatchEnabled={!!settings?.dispatchEnabled} canEdit={canEdit} userRole={userRole} tiers={approvalTiers}
                                            onApprove={handleApprove} onSendBack={handleSendBack} onWithdraw={canEdit ? handleWithdraw : null} sentBackBy={sentBackBy} userId={currentUserId}
                                            onOpenJob={openJob} job={linkedJob} jobLoading={jobLoading} jobBusy={jobBusy} jobError={jobError} jobUnread={jobUnread} onCreateJob={canCreateJob ? handleCreateJob : null} />}
                                    </div>
                                    {activeQuote && <div style={{ marginTop: 14 }}><QuoteActivityLog quote={activeQuote} events={quoteHistory.events} error={quoteHistory.error} more={quoteHistory.more} /></div>}
                                </div>
                            )}

                            {/* Preview mode */}
                            {configuratorQuotes.length > 0 && viewMode === 'preview' && activeQuote && (
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 10, alignItems: 'flex-start' }}>
                                    <QuotePDFPreview quote={activeQuote} opp={configuratorOpp} org={orgIdentity} rep={repName} />
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '14px 16px' }}>
                                            <div style={{ ...eyebrow(T.inkMid), fontSize: 10.5, marginBottom: 10 }}>Customer preview</div>
                                            <div style={{ fontSize: 12, color: T.inkMid, lineHeight: 1.5, marginBottom: 12, fontFamily: T.sans }}>
                                                This is what the customer sees when you send v{activeQuote.version || 1}. Approval details are never shown.
                                            </div>
                                            {typedIn.includes('editor') && <div role="status" style={{ fontSize: 11.5, color: T.warn, fontWeight: 600, lineHeight: 1.45, marginBottom: 10, fontFamily: T.sans }}>What you changed in the builder is not saved yet, so it is not in this preview or its PDF.</div>}
                                            {(() => {
                                                // The server's rules: a line with no price, or no products, goes nowhere (quotePrices.js, §0.442); then
                                                // approved, or within the rep's discretion (quoteRules.js).
                                                const unpriced = quoteIsLocked(activeQuote.status) ? null : unpricedRefusal(activeQuote.lineItems);
                                                if (unpriced) return <div role="status" style={{ fontSize: 11, color: T.warn, fontWeight: 600, lineHeight: 1.45, fontFamily: T.sans }}>⚠ {unpriced}</div>;
                                                const tier = approvalTierFor(quoteDiscountPct(activeQuote.lineItems, activeQuote.dealDiscount), approvalTiers);
                                                return tierNeedsApproval(tier) && !standsApproved(activeQuote)
                                                    ? <div style={{ fontSize: 11, color: tier.color, fontWeight: 600, fontFamily: T.sans }}>⚠ Needs approval before it is sent.</div>
                                                    : <div style={{ fontSize: 11, color: T.ok, fontWeight: 600, fontFamily: T.sans }}>✓ Good to send — within rep authority.</div>;
                                            })()}
                                        </div>
                                        <div style={{ background: T.ink, borderRadius: T.r, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                                            {activeCanSend && <button onClick={handleSendToCustomer} disabled={saving || !!unpricedRefusal(activeQuote.lineItems)} style={{ background: T.gold, color: T.ink, border: 'none', padding: '10px 14px', fontSize: 13, fontWeight: 600, borderRadius: T.r, cursor: saving || unpricedRefusal(activeQuote.lineItems) ? 'not-allowed' : 'pointer', fontFamily: T.sans, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: saving || unpricedRefusal(activeQuote.lineItems) ? 0.6 : 1 }}>Send to customer →</button>}
                                            <ShowDiscounts quote={activeQuote} canEdit={canEdit} saving={saving} typed={typedIn.includes('editor')} onChange={handleShowDiscounts} />
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                                                <button onClick={handleExportPDF} disabled={pdfBusy || saving} style={{ background: 'transparent', color: T.surface, border: `1px solid rgba(255,255,255,0.2)`, padding: '7px 10px', fontSize: 11.5, fontWeight: 500, borderRadius: T.r, cursor: pdfBusy ? 'default' : 'pointer', fontFamily: T.sans, opacity: pdfBusy ? 0.6 : 1 }}>{pdfBusy ? 'Making PDF…' : 'Download PDF'}</button>
                                                <button onClick={() => setViewMode('build')} style={{ background: 'transparent', color: T.surface, border: `1px solid rgba(255,255,255,0.2)`, padding: '7px 10px', fontSize: 11.5, fontWeight: 500, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>← Back to build</button>
                                            </div>
                                            {pdfError && pdfError.quoteId === activeQuote.id && (
                                                <div role="alert" style={{ background: T.surface, border: `1px solid ${T.danger}`, borderRadius: T.r, padding: '8px 10px', fontFamily: T.sans }}>
                                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                                                        <span style={{ flex: 1, fontSize: 11.5, fontWeight: 600, color: T.danger, lineHeight: 1.45 }}>⚠ {pdfError.words}</span>
                                                        <button onClick={() => setPdfError(null)} style={{ background: 'none', border: 'none', color: T.inkMid, cursor: 'pointer', fontSize: 11.5, fontWeight: 600, fontFamily: T.sans, padding: 0 }}>Close</button>
                                                    </div>
                                                    <button onClick={() => setPrintBlockedOn(printQuoteCopy({ activeQuote, productTypes, orgIdentity, configuratorOpp, rep: repName }) ? null : pdfError)} style={{ marginTop: 6, background: 'transparent', color: T.ink, border: `1px solid ${T.borderStrong}`, padding: '5px 10px', fontSize: 11.5, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>Print a copy instead</button>
                                                    {printBlockedOn === pdfError && <div role="alert" style={{ marginTop: 6, fontSize: 11.5, fontWeight: 600, color: T.danger, lineHeight: 1.45 }}>⚠ {PRINT_BLOCKED}</div>}
                                                </div>
                                            )}
                                        </div>
                                        <QuoteActivityLog quote={activeQuote} events={quoteHistory.events} error={quoteHistory.error} more={quoteHistory.more} />
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* ── CATALOG ────────────────────────────────────── */}
            {visited.current.catalog && (
                <div style={shownIn('catalog')}>
                <CatalogTab
                    products={products}
                    settings={settings}
                    userRole={userRole}
                    quotes={quotes}
                    opportunities={opportunities}
                    onSave={handleSaveProductLocal}
                    onDirty={markTyped}
                />
                </div>
            )}

            {/* ── APPROVALS ──────────────────────────────────── */}
            {visited.current.approvals && (
                <div style={shownIn('approvals')}>
                <ApprovalsTab
                    quotes={visibleQuotes}
                    opportunities={opportunities}
                    userRole={userRole}
                    userId={currentUserId}
                    events={approvalEvents}
                    eventsError={approvalEventsError}
                    saving={saving}
                    onApprove={handleApprove}
                    onSendBack={handleSendBack}
                    onOpen={(q) => askOpen(q.opportunityId, q.id)}
                />
                </div>
            )}

            {/* Template picker */}
            {tplOpp && (
                <TemplatePickerModal
                    opp={tplOpp}
                    templates={usableQuoteTemplates(settings?.quoteTemplates, products, userRole)}
                    onClose={() => setTplOpp(null)}
                    onPick={(pick) => { setTplOpp(null); askNewQuote(tplOpp.id, pick === 'blank' ? null : pick); }}
                />
            )}
        </div>
        </QuoteConfigContext.Provider>
    );
}

// src/utils/quoteHistory.js — a quote's history as lines, from the server's record of it (state §0.156; moved here in §0.441 so
// it can be run). Pure. Every action quotes.mjs, quote-email.mjs and the reminder job write for a quote has its words here; one
// it does not know is a line of its own. Only a run of plain saves by one person folds, never a step.
import { sendBackNoteOf, CLEARED_MARK } from './approvalStats.js';

// What a save that turned "Show discounts to the customer" on or off says in the record (state §0.442) — quotes.mjs writes it.
export const DISCOUNTS_MARK = Object.freeze({ on: ' · Discounts shown to the customer', off: ' · Discounts hidden from the customer' });

export const HISTORY_WORDS = {
    'quote.created':   ['created',   'created this version'],
    'quote.updated':   ['edit',      'saved changes'],
    'quote.submitted': ['submitted', 'submitted it for approval'],
    'quote.withdrawn': ['withdrawn', 'withdrew it from approval'],
    'quote.sentback':  ['sentback',  'sent it back'],
    'quote.reminded':  ['reminded',  'sent a reminder'],   // the SLA reminder (§0.158)
    'quote.approved':  ['approved',  'approved it'],
    'quote.sent':      ['sent',      'marked it sent to the customer'],
    'quote.emailed':   ['sent',      'emailed it to the customer'],
    'quote.accepted':  ['accepted',  'marked it accepted by the customer'],
    'quote.rejected':  ['lost',      'marked it lost'],
    'quote.deleted':   ['deleted',   'deleted this version'],   // before a restore brought it back
};

const discountsOf = (detail) => Object.values(DISCOUNTS_MARK).find((m) => detail.includes(m)) || null;

// The words of one event: an edit that took the quote out of Approved is a step, not a save.
const wordsOf = (e) => {
    const detail = String(e.detail || '');
    if (e.action === 'quote.updated' && detail.includes(CLEARED_MARK)) return ['cleared', 'changed it, which cleared the approval'];
    if (e.action === 'quote.updated' && detail.includes(' · Approved → Draft')) return ['cleared', 'moved it back to draft'];
    if (e.action === 'quote.updated' && discountsOf(detail)) return ['copy', 'changed the customer’s copy'];
    return HISTORY_WORDS[e.action] || ['other', String(e.action || '').replace(/^quote\./, '') || 'changed it'];
};

// The record, oldest first, as lines — a run of saves by one person is one line.
export function historyLines(events) {
    const out = [];
    for (const e of Array.isArray(events) ? events : []) {
        const [type, note] = wordsOf(e);
        const actor = e.by || 'A member';
        const prev = out[out.length - 1];
        if (type === 'edit' && prev && prev.type === 'edit' && prev.actor === actor) { prev.count += 1; prev.date = e.at; continue; }
        // A send-back's note; a reminder's recipients — the tail of its detail (§0.158).
        const remindedTo = e.action === 'quote.reminded' ? String(e.detail || '').split(' · to ')[1] : null;
        out.push({ type, note, actor, date: e.at, count: 1, detail: e.action === 'quote.sentback' ? sendBackNoteOf(e.detail) : remindedTo ? `to ${remindedTo}`
            : type === 'copy' ? discountsOf(String(e.detail)).replace(' · ', '') : null });
    }
    return out;
}
